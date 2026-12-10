import { describe, expect, it } from 'vitest'
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { buildDeepLink, deepLinkData, EMAIL_PATTERN, fromBase64Url, LINK_COOLDOWN_MS, linkDecision, looksPersonal, MAX_LINK_CHARS, parsePayload, payloadBracket, PHONE_PATTERN, type BracketPayload } from '../../src/lib/bracketDeepLinkCore'
import { parseTokens } from '../../src/lib/bracketTextCore'

const deflate = async (b: Uint8Array) => new Uint8Array(deflateRawSync(b))
/** What the main process does with a link (electron/main/bracketDeepLink.readBracketLink, without Electron). */
const read = (link: string) => {
  const d = deepLinkData(link)
  if (!d) return null
  try { return parsePayload(inflateRawSync(Buffer.from(fromBase64Url(d)), { maxOutputLength: 1_000_000 }).toString('utf8')) } catch { return null }
}
const sections: BracketPayload = { v: 1, site: 'toornament', url: 'https://play.toornament.com/en_US/tournaments/1/stages/', title: 'Cup',
  sections: [{ kind: 'upper', title: null, rounds: [{ title: 'WB Round 1', matches: [{ a: { name: 'A', score: 2 }, b: { name: 'B', score: 0 } }] }] }] }

describe('ascend://bracket-import links', () => {
  it('round trip: the extension builds it, the app reads it back', async () => {
    const link = await buildDeepLink(sections, deflate)
    expect(link).toMatch(/^ascend:\/\/bracket-import\?d=[A-Za-z0-9_-]+$/)
    expect(read(link!)).toEqual(sections)
    const tokens: BracketPayload = { v: 1, site: 'generic', url: 'https://example.org/b', tokens: [{ text: 'Alpha', x: 0, y: 0, w: 30, h: 12 }, { text: 'Bravo', x: 0, y: 30, w: 30, h: 12 }] }
    const back = read((await buildDeepLink(tokens, deflate))!)
    expect(payloadBracket(back!, parseTokens).sections[0].rounds[0].matches[0]).toEqual({ a: { name: 'Alpha', score: null }, b: { name: 'Bravo', score: null } })
  })
  it('refuses another scheme, host, path, parameter or alphabet', () => {
    for (const bad of ['https://bracket-import?d=abc', 'ascend://other?d=abc', 'ascend://bracket-import/x?d=abc', 'ascend://bracket-import?d=abc&e=1',
      'ascend://bracket-import?x=abc', 'ascend://bracket-import?d=ab+c', 'ascend://bracket-import?d=', 'not a link', `ascend://bracket-import?d=${'a'.repeat(MAX_LINK_CHARS + 1)}`]) {
      expect(deepLinkData(bad), bad).toBeNull()
    }
  })
  it('refuses a payload that is not ours: unknown fields, both or neither part, http, sizes', () => {
    const j = (o: unknown) => parsePayload(JSON.stringify(o))
    expect(j({ ...sections, extra: 1 })).toBeNull()
    expect(j({ ...sections, tokens: [] })).toBeNull()
    expect(j({ v: 1, site: 'generic', url: 'https://x.org' })).toBeNull()
    expect(j({ ...sections, url: 'http://x.org' })).toBeNull()
    expect(j({ ...sections, url: 'javascript:alert(1)' })).toBeNull()
    expect(j({ ...sections, v: 2 })).toBeNull()
    expect(j({ ...sections, sections: [{ ...sections.sections![0], rounds: [{ title: null, matches: [{ a: { name: 'x'.repeat(81), score: 1 }, b: null }] }] }] })).toBeNull()
    expect(j({ v: 1, site: 'generic', url: 'https://x.org', tokens: Array.from({ length: 3001 }, () => ({ text: 'a', x: 0, y: 0, w: 1, h: 1 })) })).toBeNull()
    expect(parsePayload('{')).toBeNull()
    expect(parsePayload(' '.repeat(1_000_001))).toBeNull()
    // Control characters are stripped from names.
    expect(j({ ...sections, sections: [{ kind: 'single', title: null, rounds: [{ title: null, matches: [{ a: { name: 'A\u0007B', score: 1 }, b: null }] }] }] })!.sections![0].rounds[0].matches[0].a!.name).toBe('A B')
  })
  it('a payload that inflates past 1 MB (a zip bomb) is refused', () => {
    const bomb = deflateRawSync(Buffer.alloc(5_000_000, 0x20))
    const d = Buffer.from(bomb).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(read(`ascend://bracket-import?d=${d}`)).toBeNull()
  })
  it('a link too long for the command line is not built', async () => {
    const big: BracketPayload = { v: 1, site: 'generic', url: 'https://x.org', tokens: Array.from({ length: 3000 }, (_, i) => ({ text: `${i}-${Math.random().toString(36).slice(2, 14)}`, x: i, y: i * 3, w: 50, h: 12 })) }
    expect(await buildDeepLink(big, deflate)).toBeNull()
  })
})

describe('Cyber DL2, DL3', () => {
  it('DL2: a link within 5 s of the last is ignored; one replacing a waiting link does not take the focus', () => {
    expect(linkDecision(10_000, null, false)).toBe('show')
    expect(linkDecision(10_000 + LINK_COOLDOWN_MS - 1, 10_000, true)).toBe('ignore')
    expect(linkDecision(10_000 + LINK_COOLDOWN_MS, 10_000, true)).toBe('quiet')
    expect(linkDecision(10_000 + LINK_COOLDOWN_MS, 10_000, false)).toBe('show')
  })
  it('DL3: e-mails and phone numbers are recognised; team names, Riot IDs, scores and dates are not', () => {
    for (const s of ['captain@team.gg', 'contact: a.b-c@mail.example.org', '+33 6 12 34 56 78', '06.12.34.56.78', '0033612345678', '(555) 123-4567 ext']) expect(looksPersonal(s), s).toBe(true)
    for (const s of ['Ascend Esport', 'Expedition 60', 'Kaito#EUW', 'ORI Sheep#ORI', '2', '24/08/2026 - 02:00', 'Round 1', 'Top 128', 'Nova Open #5']) expect(looksPersonal(s), s).toBe(false)
  })
  it('DL3: the engine drops them too', () => {
    const p = parseTokens([{ text: 'Ascend Esport', x: 0, y: 0, w: 90, h: 12 }, { text: 'captain@team.gg', x: 0, y: 32, w: 90, h: 12 }, { text: 'Valkyr', x: 0, y: 64, w: 50, h: 12 }])
    expect(JSON.stringify(p)).not.toContain('@')
    expect(p.sections[0].rounds[0].matches[0]).toEqual({ a: { name: 'Ascend Esport', score: null }, b: { name: 'Valkyr', score: null } })
  })
  it('DL3: the extension\'s reader carries the same patterns', () => {
    const reader = readFileSync(new URL('../../browser-extension/reader.js', import.meta.url), 'utf8')
    expect(reader).toContain(`const EMAIL_PATTERN = ${EMAIL_PATTERN.toString()}`)
    expect(reader).toContain(`const PHONE_PATTERN = ${PHONE_PATTERN.toString()}`)
    expect(reader).toContain('looksPersonal(text)) continue')
  })
})
