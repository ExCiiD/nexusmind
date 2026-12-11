// Drafter lot 10: the order of a logged draft, the .ascdraft file (export, strict import, fingerprint), the exports, the series.
import { describe, expect, it } from 'vitest'
import { draftOrder, parseActions, ORDER } from '../../src/lib/draftOrderCore'
import { buildDraftFile, draftFileSchema, parseDraftFile, swapPerspective, toJournalRows, canonicalJson, DRAFT_FILE_MAX_BYTES, type ExportGameInput } from '../../src/lib/draftFileCore'
import { pickSlots, seriesCsv, seriesHtml } from '../../src/lib/draftExportCore'
import { fileGamesOf, fileToEntries, groupSeries, planImport, seriesExportOf } from '../../src/lib/draftSeriesCore'
import type { DraftLogEntry } from '../../src/lib/analyst'

const C = (n: number) => `Champ${String(n).padStart(2, '0')}`
const picks = (from: number) => ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'].map((role, i) => ({ champion: C(from + i), role: role as never }))
const entry = (over: Partial<DraftLogEntry> = {}): DraftLogEntry => ({
  id: 'e1', groupId: 'g', matchId: 'EUW1_1', source: 'scrim', playedAt: '2026-12-10T19:00:00Z', patch: '16.24', opponentName: 'KCA', opponentKey: 'kca', side: 'blue', win: true, durationSec: 1800,
  ourPicks: picks(10), theirPicks: picks(20), ourBans: [C(1), C(2), C(3), C(4), C(5)], theirBans: [C(6), C(7), C(8), C(9), C(30)],
  pickOrder: null, notes: 'a note', createdBy: 'u', createdAt: '2026-12-10T21:00:00Z', updatedAt: '2026-12-10T21:00:00Z', ...over,
})
// B1 R1 R2 B2 B3 R3 R4 B4 B5 R5 for blue = us
const order10 = (e: DraftLogEntry) => { const o = e.ourPicks.map((p) => p.champion); const t = e.theirPicks.map((p) => p.champion); return [o[0], t[0], t[1], o[1], o[2], t[2], t[3], o[3], o[4], t[4]] }
const resolve = (c: string) => (/^Champ\d{2}$/.test(c) ? c : null)

describe('order of a logged draft', () => {
  it('has the 20 steps of the game', () => {
    expect(ORDER).toHaveLength(20)
    expect(ORDER.filter((s) => s.kind === 'ban')).toHaveLength(10)
    expect(ORDER.slice(0, 6).every((s) => s.kind === 'ban' && s.phase === 1)).toBe(true)
    expect(ORDER.slice(12, 16).every((s) => s.kind === 'ban' && s.phase === 2)).toBe(true)
  })

  it('is unknown for picks without a typed order, with the bans in order', () => {
    const v = draftOrder(entry())
    expect(v.quality).toBe('picksUnknown')
    expect(v.bans.us).toEqual([C(1), C(2), C(3), C(4), C(5)])
    expect(v.picks.us).toHaveLength(5)
    expect(v.steps.filter((s) => s.kind === 'pick').every((s) => s.champion === null)).toBe(true)
  })

  it('is rebuilt from a typed pick order and complete bans, on either side', () => {
    const e = entry(); e.pickOrder = order10(e)
    const v = draftOrder(e)
    expect(v.quality).toBe('rebuilt')
    expect(v.steps[6]).toMatchObject({ kind: 'pick', team: 'us', champion: C(10) }) // B1
    expect(v.steps[7]).toMatchObject({ team: 'them', champion: C(20) }) // R1
    expect(v.picks.them[1]).toBe(C(21))
    // we are red: the same list read from the other side gives different teams, and a list that does not match falls back
    const red = entry({ side: 'red' })
    expect(draftOrder({ ...red, pickOrder: order10(entry()) }).quality).toBe('picksUnknown')
  })

  it('marks the bans as uncertain when a side has fewer than 5', () => {
    const e = entry({ ourBans: [C(1), C(2), C(3)] }); e.pickOrder = order10(e)
    const v = draftOrder(e)
    expect(v.quality).toBe('bansPartial')
    expect(v.bansUncertain).toBe(true)
  })

  it('reads the Drafter record exactly, as an array or with events, and refuses a sequence that is not the pro order', () => {
    const steps = ORDER.map((s, i) => ({ step: i + 1, kind: s.kind, team: s.side === 'blue' ? 'us' : 'them', side: s.side, champion: C(i), auto: i === 4 }))
    const raw = { steps, events: [{ after_step: 7, type: 'undo', team: 'them', champion: C(7) }, { after_step: 99, type: 'undo', team: 'us' }] }
    const v = draftOrder(entry({ actions: raw } as never))
    expect(v.quality).toBe('exact')
    expect(v.steps[4].auto).toBe(true)
    expect(v.events).toEqual([{ afterStep: 7, type: 'undo', team: 'them', champion: C(7) }])
    expect(parseActions(steps)).not.toBeNull()
    expect(parseActions(steps.slice(1))).toBeNull()
    expect(parseActions(steps.map((s, i) => (i === 0 ? { ...s, kind: 'pick' } : s)))).toBeNull()
  })
})

const gameInput = (over: Partial<ExportGameInput> = {}): ExportGameInput => ({
  number: 1, matchId: 'EUW1_1', playedAt: '2026-12-10T19:00:00Z', patch: '16.24', side: 'blue', win: true,
  ourPicks: picks(10), theirPicks: picks(20), ourBans: [C(1), C(2)], theirBans: [C(6)], pickOrder: null, actions: null, events: null, orderQuality: 'picksUnknown', notes: 'secret note', ...over,
})
const build = (o: { includeNotes?: boolean; games?: ExportGameInput[] } = {}) =>
  buildDraftFile({ usName: 'Ascend', opponentName: 'KCA', format: 'bo3', fearless: 'complet', games: o.games ?? [gameInput()], includeNotes: o.includeNotes ?? false, appVersion: '2.0.0', now: new Date('2026-12-12T10:00:00Z') })

describe('.ascdraft file', () => {
  it('round-trips and carries no group, user, token or note by default', async () => {
    const f = await build()
    const text = JSON.stringify(f)
    expect(text).not.toMatch(/secret note|group|token|user/i)
    const r = await parseDraftFile(text, resolve)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.file.games[0].our_picks[0]).toEqual({ champion: C(10), lane: 'TOP' })
    const withNotes = await build({ includeNotes: true })
    expect(JSON.stringify(withNotes)).toContain('secret note')
  })

  it('refuses a damaged file, a newer version, a big file, bad JSON and strange shapes, each with one short reason', async () => {
    const f = await build()
    const bad = { ...f, games: [{ ...f.games[0], win: false }] }
    expect(await parseDraftFile(JSON.stringify(bad), resolve)).toEqual({ ok: false, reason: 'damaged' })
    expect(await parseDraftFile(JSON.stringify({ ...f, version: 2 }), resolve)).toEqual({ ok: false, reason: 'newer' })
    expect(await parseDraftFile('x'.repeat(DRAFT_FILE_MAX_BYTES + 1), resolve)).toEqual({ ok: false, reason: 'tooBig' })
    expect(await parseDraftFile('{nope', resolve)).toEqual({ ok: false, reason: 'notJson' })
    expect(await parseDraftFile('[]', resolve)).toEqual({ ok: false, reason: 'invalid' })
    expect(await parseDraftFile(JSON.stringify({ ...f, extra: 1 }), resolve)).toEqual({ ok: false, reason: 'invalid' })
    expect(await parseDraftFile(JSON.stringify({ ...f, format: 'other' }), resolve)).toEqual({ ok: false, reason: 'invalid' })
    // an unknown champion
    expect(await parseDraftFile(JSON.stringify(f), (c) => (c === C(10) ? null : resolve(c)))).toEqual({ ok: false, reason: 'unknownChampion' })
  })

  it('refuses the keys __proto__, constructor and prototype, and any URL field', async () => {
    const f = await build()
    const proto = JSON.stringify(f).replace('"series":{', '"series":{"__proto__":{"x":1},')
    expect((await parseDraftFile(proto, resolve)).ok).toBe(false)
    const ctor = JSON.stringify({ ...f, series: { ...f.series, constructor: 'x' } })
    expect((await parseDraftFile(ctor, resolve)).ok).toBe(false)
    expect(draftFileSchema.safeParse({ ...f, series: { ...f.series, url: 'https://evil' } }).success).toBe(false)
    expect(draftFileSchema.safeParse({ ...f, games: [{ ...f.games[0], image: 'https://evil/x.png' }] }).success).toBe(false)
  })

  it('bounds the games, the steps and the events, and cuts the notes', async () => {
    const eight = await build({ games: Array.from({ length: 8 }, (_, i) => gameInput({ number: Math.min(i + 1, 7) })) })
    expect(eight.games).toHaveLength(7)
    const f = await build({ includeNotes: true, games: [gameInput({ notes: 'n'.repeat(9000) })] })
    expect(f.games[0].notes).toHaveLength(4000)
  })

  it('has a stable fingerprint, whatever the key order', async () => {
    expect(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonicalJson({ a: [2, { c: 2, d: 1 }], b: 1 }))
    const a = await build(); const b = await build()
    expect(a.sha256).toBe(b.sha256)
  })

  it('swaps the whole perspective: camps, sides, result and names', async () => {
    const f = swapPerspective(await build())
    expect(f.series.us_name).toBe('KCA')
    expect(f.games[0]).toMatchObject({ our_side: 'red', win: false })
    expect(f.games[0].our_picks[0].champion).toBe(C(20))
    expect(f.games[0].our_bans).toEqual([C(6)])
  })

  it('makes journal rows: manual source, the file fingerprint, a refused date, notes only when asked', async () => {
    const f = await build({ includeNotes: true, games: [gameInput(), gameInput({ number: 2, playedAt: '2001-01-01T00:00:00Z', matchId: 'EUW1_2' })] })
    const { rows, refused } = toJournalRows(f, { importNotes: false, now: new Date('2026-12-12T10:00:00Z') })
    expect(refused).toEqual([2])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'manual', importRef: f.sha256, gameNumber: 1, matchId: 'EUW1_1', notes: null, opponentName: 'KCA' })
    expect(toJournalRows(f, { importNotes: true, now: new Date('2026-12-12T10:00:00Z') }).rows[0].notes).toBe('secret note')
    // tomorrow is the limit
    const future = await build({ games: [gameInput({ playedAt: '2026-12-15T00:00:00Z' })] })
    expect(toJournalRows(future, { importNotes: false, now: new Date('2026-12-12T10:00:00Z') }).refused).toEqual([1])
  })
})

describe('series and exports', () => {
  const g = (id: string, over: Partial<DraftLogEntry>) => entry({ id, ...over })
  it('gathers by series, then file, then opponent and day, and leaves a lone game alone', () => {
    const list = [
      g('a', { seriesId: 's1', gameNumber: 2 }), g('b', { seriesId: 's1', gameNumber: 1 }),
      g('c', { importRef: 'h1', gameNumber: 1 }), g('d', {}), g('e', { playedAt: '2026-12-10T21:00:00Z' }),
      g('f', { opponentKey: 'vit', opponentName: 'VIT', playedAt: '2026-12-09T19:00:00Z' }),
    ]
    const s = groupSeries(list)
    const kinds = Object.fromEntries(s.map((x) => [x.key.split(':')[0] + ':' + (x.key.split(':')[1] ?? ''), x.kind]))
    expect(s.find((x) => x.key === 'series:s1')!.games.map((x) => x.id)).toEqual(['b', 'a'])
    expect(s.find((x) => x.key === 'import:h1')!.kind).toBe('import')
    expect(s.find((x) => x.key.startsWith('day:kca'))!.games).toHaveLength(2)
    expect(s.find((x) => x.key.startsWith('day:vit'))!.kind).toBe('single')
    expect(kinds).toBeTruthy()
  })

  it('exports a CSV that is safe: BOM, CRLF, the separator of the language, no formula', () => {
    const s = groupSeries([entry({ opponentName: '=cmd|x', notes: '@evil', pickOrder: null })])[0]
    const ex = (lang: 'fr' | 'en') => seriesExportOf(s, { lang, usName: 'Ascend', names: {}, includeNotes: false, now: 0, format: 'bo1', fearless: null })
    const fr = seriesCsv(ex('fr'))
    expect(fr.startsWith('﻿"series";"game"')).toBe(true)
    expect(fr).toContain('\r\n')
    expect(fr).not.toContain('"=cmd')
    expect(fr).toContain("\"'=cmd|x\"")
    expect(seriesCsv(ex('en')).startsWith('﻿"series","game"')).toBe(true)
    expect(fr).toContain('"lane"')
    expect(fr.split('\r\n').filter((l) => l.includes('"lane"') && l.includes('"us"'))).toHaveLength(5)
    expect(fr).not.toContain('@evil')
  })

  it('prints a page set with everything escaped, no image, notes only when asked', () => {
    const s = groupSeries([entry({ opponentName: '<img src=x onerror=1>', notes: '<b>SECRETNOTE</b>' })])[0]
    const base = { lang: 'fr' as const, usName: 'A&B', names: {}, now: 0, format: 'bo1', fearless: 'complet' }
    const html = seriesHtml(seriesExportOf(s, { ...base, includeNotes: false }))
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=1&gt;')
    expect(html).toContain('A&amp;B')
    expect(html).not.toContain('SECRETNOTE')
    expect(seriesHtml(seriesExportOf(s, { ...base, includeNotes: true }))).toContain('&lt;b&gt;SECRETNOTE&lt;/b&gt;')
    expect(html).toContain('ordre des picks inconnu')
  })

  it('turns a series into file games, with the exact record only for a Drafter game', () => {
    const steps = ORDER.map((o, i) => ({ step: i + 1, kind: o.kind, team: o.side === 'blue' ? 'us' : 'them', side: o.side, champion: C(i), auto: false }))
    const s = groupSeries([entry({ actions: { steps, events: [] } } as never)])[0]
    const games = fileGamesOf(s)
    expect(games[0].actions).toHaveLength(20)
    expect(games[0].orderQuality).toBe('exact')
    expect(fileGamesOf(groupSeries([entry()])[0])[0].actions).toBeNull()
  })
})

describe('opening a file and saving it', () => {
  it('shows the file as one imported series, and plans each game against the journal', async () => {
    const f = await build({ games: [gameInput(), gameInput({ number: 2, matchId: null, ourBans: [C(1), C(2), C(3), C(4), C(5)], theirBans: [C(6), C(7), C(8), C(9), C(30)] }), gameInput({ number: 3, matchId: null, playedAt: '2026-12-11T19:00:00Z', ourBans: [C(40)] })] })
    const entries = fileToEntries(f)
    expect(groupSeries(entries)).toHaveLength(1)
    expect(groupSeries(entries)[0].kind).toBe('import')
    const rows = toJournalRows(f, { importNotes: false, now: new Date('2026-12-12T10:00:00Z') }).rows
    const journal = [entry({ matchId: 'EUW1_1', id: 'old1' }), entry({ id: 'old2', matchId: null, importRef: f.sha256, gameNumber: 3, playedAt: '2026-12-11T19:00:00Z' })]
    expect(planImport(rows, journal)).toEqual(['matchKnown', 'looksKnown', 'fileKnown'])
    expect(planImport(rows, [])).toEqual(['new', 'new', 'new'])
  })
})

describe('pick labels by side', () => {
  it('B1…B5 for blue and R1…R5 for red along the pick order', () => {
    const steps = ORDER.map((o) => ({ kind: o.kind, side: o.side }))
    expect(pickSlots(steps).filter(Boolean)).toEqual(['B1', 'R1', 'R2', 'B2', 'B3', 'R3', 'R4', 'B4', 'B5', 'R5'])
  })
})
