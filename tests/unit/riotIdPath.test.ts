/**
 * 03/12 · Riot IDs in any script (Chief: Njörd's card was empty in the Lobby). The account-v1 path puts each part in
 * NFC before percent-encoding it: « Njörd » typed as NFD (o + combining diaeresis) and as NFC give the same request.
 */
import { describe, it, expect } from 'vitest'
import { accountByRiotIdPath, riotIdUrlPart, sameRiotId } from '../../src/lib/riotIdPathCore'

const NFD = (s: string) => s.normalize('NFD')

describe('Riot ID in the account-v1 path', () => {
  it('ö, é, ñ: NFC then UTF-8 percent-encoding, the same for an NFD input', () => {
    expect(riotIdUrlPart('Njörd')).toBe('Nj%C3%B6rd')
    expect(riotIdUrlPart(NFD('Njörd'))).toBe('Nj%C3%B6rd')
    expect(riotIdUrlPart(NFD('Élise'))).toBe('%C3%89lise')
    expect(riotIdUrlPart(NFD('Peña'))).toBe('Pe%C3%B1a')
  })

  it('CJK names and tags are encoded as UTF-8 too', () => {
    expect(riotIdUrlPart('めいい')).toBe('%E3%82%81%E3%81%84%E3%81%84')
    expect(accountByRiotIdPath('めいい', 'JP1')).toBe('/riot/account/v1/accounts/by-riot-id/%E3%82%81%E3%81%84%E3%81%84/JP1')
    expect(decodeURIComponent(riotIdUrlPart('페이커'))).toBe('페이커')
  })

  it('spaces inside a name are kept (encoded), around it trimmed; a slash or # never breaks the path', () => {
    expect(riotIdUrlPart('  Hide on bush ')).toBe('Hide%20on%20bush')
    expect(riotIdUrlPart('a/b#c?')).toBe('a%2Fb%23c%3F')
    expect(accountByRiotIdPath(NFD('Njörd'), ' 6969 ')).toBe('/riot/account/v1/accounts/by-riot-id/Nj%C3%B6rd/6969')
  })

  it('the proxy route accepts the encoded path (one segment per part)', () => {
    const route = /^\/riot\/account\/v1\/accounts\/by-riot-id\/[^/]{1,200}\/[^/]{1,64}$/
    for (const [n, t] of [['Njörd', '6969'], ['めいい', 'JP1'], ['Peña', 'LAS'], ['a/b', 'x/y']]) expect(accountByRiotIdPath(n, t)).toMatch(route)
  })

  it('Cyber RI1: an empty part, « . » or « .. » is refused (fetch would resolve it as a path segment)', () => {
    for (const bad of ['', '   ', '.', '..', ' .. ']) expect(() => riotIdUrlPart(bad), JSON.stringify(bad)).toThrow('INVALID_RIOT_ID')
    expect(() => accountByRiotIdPath('..', 'x')).toThrow('INVALID_RIOT_ID')
    expect(riotIdUrlPart('...')).toBe('...')
    expect(riotIdUrlPart('a.b')).toBe('a.b')
  })

  it('sameRiotId: NFC and case do not matter, the tag does', () => {
    expect(sameRiotId('Njörd#6969', NFD('njörd#6969'))).toBe(true)
    expect(sameRiotId('Njörd#6969', 'Njord#6969')).toBe(false)
    expect(sameRiotId(null, 'x#1')).toBe(false)
  })
})
