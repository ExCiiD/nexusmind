import { describe, expect, it } from 'vitest'
import { emptyContent, type MatchupRow } from '../../src/lib/matchupBoardCore'
import { boardCsv } from '../../src/lib/matchupExportCore'
import { fieldOfHeader, googleSheetCsvUrl, parseCsv, parseEdge, parseVerdict, planImport, readImportTable, resolveChampion } from '../../src/lib/matchupImportCore'

const CHAMPS = [
  { key: 'Jax', name: 'Jax' }, { key: 'Aatrox', name: 'Aatrox' }, { key: 'Garen', name: 'Garen' }, { key: 'Gwen', name: 'Gwen' },
  { key: 'KSante', name: "K'Sante" }, { key: 'DrMundo', name: 'Dr. Mundo' }, { key: 'MonkeyKing', name: 'Wukong' }, { key: 'TahmKench', name: 'Tahm Kench' },
  { key: 'Darius', name: 'Darius' }, { key: 'Kaisa', name: "Kai'Sa" },
]
const row = (o: Partial<MatchupRow>): MatchupRow => ({ id: 'm', champion: 'Jax', lane: 'top', opponent: 'Darius', verdict: null, runePageId: null, content: emptyContent(), updatedAt: '2026-12-01T00:00:00.000Z', ...o })

describe('parseCsv', () => {
  it('reads quotes, doubled quotes, newlines in cells, and guesses the separator', () => {
    expect(parseCsv('a;b\n"x;1";"say ""hi""\nthere"\n')).toEqual([['a', 'b'], ['x;1', 'say "hi"\nthere']])
    expect(parseCsv('﻿a,b,c\r\n1,2,3')).toEqual([['a', 'b', 'c'], ['1', '2', '3']])
    expect(parseCsv('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it("undoes our own formula neutralising (« '=x » → « =x »)", () => {
    expect(parseCsv("a;b\n'=1+1;'-cmd")[1]).toEqual(['=1+1', '-cmd'])
  })
})

describe('headers, verdicts, edges, names', () => {
  it('maps the user sheet and Ascend export headers', () => {
    expect(['MATCHUP', 'EARLY PRIO ?', 'LVL 6 ?', 'TRADING PATERN', 'RUNES', 'GENERAL THOUGHTS ABOUT THE LANING PHASE'].map(fieldOfHeader))
      .toEqual(['opponent', 'earlyPrio', 'lvl6', 'trades', 'runes', 'general'])
    expect(['Champion', 'Adversaire', 'Build départ', 'Build core', 'Build situationnel', 'Timings clés', 'À ne jamais faire', 'Mis à jour'].map(fieldOfHeader))
      .toEqual(['mine', 'opponent', 'buildStart', 'buildCore', 'buildSituational', 'timings', 'never', 'ignore'])
  })
  it('reads verdict words', () => {
    expect(['WIN', 'SKILL', 'LOSE', 'Counter', 'Free lane', 'Difficile', 'PROXY'].map(parseVerdict)).toEqual(['favorable', 'skill', 'hard', 'counter', 'free', 'hard', null])
  })
  it('reads who has the edge, keeps the rest as the note', () => {
    expect(parseEdge('yes', 'Jax', 'Aatrox')).toEqual({ edge: 'me', note: '' })
    expect(parseEdge('no', 'Jax', 'Garen').edge).toBe('them')
    expect(parseEdge('yes Jax advantage', 'Jax', 'KSante')).toEqual({ edge: 'me', note: 'Jax advantage' })
    expect(parseEdge('garen advantage, have to be more carefull', 'Jax', 'Garen').edge).toBe('them')
    expect(parseEdge('lui — R all-in', 'Jax', 'Darius')).toEqual({ edge: 'them', note: 'R all-in' })
    expect(parseEdge('makes the matchup more even if he hits everything', 'Jax', 'Gwen').edge).toBe('even')
  })
  it('resolves names to Data Dragon keys', () => {
    expect(['AATROX', 'ksante', "K'Sante", 'Mundo', 'Wukong', 'TAHMKENCH', 'kai sa'].map((n) => resolveChampion(n, CHAMPS))).toEqual(['Aatrox', 'KSante', 'KSante', 'DrMundo', 'MonkeyKing', 'TahmKench', 'Kaisa'])
    expect(resolveChampion('Ga', CHAMPS)).toBeNull()
    expect(resolveChampion('Nobody', CHAMPS)).toBeNull()
    // One typo is forgiven when a single champion matches.
    expect(resolveChampion('Gwenn', CHAMPS)).toBe('Gwen')
    expect(resolveChampion('Dariuss', CHAMPS)).toBe('Darius')
  })
})

describe('readImportTable', () => {
  // Shaped like the user's « JAX MATCHUPS » sheet: a title row, the header repeated, the verdict in its own column.
  const sheet = [
    ['JAX', '', 'Mobility AD', 'FULL AP', 'SHORT TRADE'],
    ['MATCHUP', '', 'EARLY PRIO ?', 'LVL 6 ?', 'TRADING PATERN', 'RUNES', 'GENERAL THOUGHTS ABOUT THE LANING PHASE'],
    ['AATROX', 'SKILL', 'yes', 'Fleet help to keep up with his R ms so it should be jax advantage', 'Play around his CDs', 'Grasp', 'BUY TABI FIRST'],
    ['GAREN', 'SKILL', 'no', 'garen advantage, have to be more carefull', 'poke with Q', '', ''],
    ['MATCHUP', '', 'EARLY PRIO ?', 'LVL 6 ?', 'TRADING PATERN', 'RUNES', 'GENERAL THOUGHTS ABOUT THE LANING PHASE'],
    ['GWENN', 'WIN', 'yes', '', 'short trade based matchup', '', 'start doran shield'],
    ['MUNDO', 'WIN', 'yes', '', '', '', ''],
  ]
  const t = readImportTable(sheet, CHAMPS, 'Jax')!
  it('finds the header under the title, skips repeated headers, reads the unlabelled verdict column', () => {
    expect(t.cards.map((c) => [c.rawName, c.opponent, c.verdict])).toEqual([
      ['AATROX', 'Aatrox', 'skill'], ['GAREN', 'Garen', 'skill'], ['GWENN', 'Gwen', 'favorable'], ['MUNDO', 'DrMundo', 'favorable'],
    ])
    expect(t.skipped).toBe(1)
    expect(t.columns[1].field).toBe('verdict')
  })
  it('fills the card fields', () => {
    const a = t.cards[0].content
    expect(a).toMatchObject({ earlyPrio: 'me', lvl6: 'me', trades: 'Play around his CDs' })
    expect(a.general).toContain('BUY TABI FIRST')
    expect(a.general).toContain('Runes : Grasp')
    expect(t.cards[1].content).toMatchObject({ earlyPrio: 'them', lvl6: 'them' })
  })
  it('returns null without a header row', () => {
    expect(readImportTable([['a', 'b'], ['1', '2']], CHAMPS, 'Jax')).toBeNull()
  })
  it("round-trips Ascend's own CSV export", () => {
    const src = [row({ id: 'a', opponent: 'Darius', verdict: 'counter', content: { ...emptyContent(), recap: 'Respect lvl 2', earlyPrio: 'me', lvl6: 'them', lvl6Note: 'R all-in', trades: 'Short trades\nthen back', never: '=never', timings: [{ at: 'lvl 6', kind: 'level', who: 'them', note: 'All-in R', level: 6, itemId: null, endLevel: null }], spells: [{ slot: 'E', cd: '24s', note: 'Pull' }] } })]
    const csv = boardCsv({ champion: 'Jax', lane: 'top', rows: src, pages: [], perkNames: {}, lang: 'fr', at: 0 })
    const back = readImportTable(parseCsv(csv), CHAMPS, 'Jax')!
    const c = back.cards[0]
    expect([c.opponent, c.champion, c.lane, c.verdict]).toEqual(['Darius', 'Jax', 'top', 'counter'])
    expect(c.content).toMatchObject({ recap: 'Respect lvl 2', earlyPrio: 'me', lvl6: 'them', lvl6Note: 'R all-in', trades: 'Short trades\nthen back', never: '=never' })
    expect(c.content.timings[0]).toMatchObject({ at: 'lvl 6', kind: 'level', who: 'them', level: 6, note: 'All-in R' })
    expect(c.content.spells[0]).toEqual({ slot: 'E', cd: '24s', note: 'Pull' })
  })
})

describe('planImport', () => {
  const t = readImportTable([
    ['Adversaire', 'Récap', 'Trades'],
    ['Darius', 'New recap', 'New trades'],
    ['Garen', 'Garen recap', ''],
    ['Nobody', 'x', ''],
    ['Aatrox', '', ''],
  ], CHAMPS, 'Jax')!
  const existing = [row({ opponent: 'Darius', verdict: 'hard', content: { ...emptyContent(), recap: 'Mine', trades: '' } })]
  it('fill: only new opponents; unknown names and empty rows are never written', () => {
    expect(planImport(t.cards, existing, 'Jax', 'top', 'fill').map((p) => [p.opponent, p.action])).toEqual([['Aatrox', 'skip'], ['Darius', 'skip'], ['Garen', 'create']])
  })
  it('merge: keeps what the player wrote, fills the empty fields', () => {
    const d = planImport(t.cards, existing, 'Jax', 'top', 'merge').find((p) => p.opponent === 'Darius')!
    expect([d.action, d.verdict, d.content.recap, d.content.trades]).toEqual(['update', 'hard', 'Mine', 'New trades'])
  })
  it('replace: the file wins', () => {
    const d = planImport(t.cards, existing, 'Jax', 'top', 'replace').find((p) => p.opponent === 'Darius')!
    expect([d.content.recap, d.content.trades]).toEqual(['New recap', 'New trades'])
  })
  it("leaves out rows of another champion or lane (Ascend's export of several boards)", () => {
    const cards = [{ ...t.cards[0], champion: 'Garen' }, { ...t.cards[1], lane: 'mid' as const }]
    expect(planImport(cards, [], 'Jax', 'top', 'fill')).toEqual([])
  })
})

describe('googleSheetCsvUrl', () => {
  it('turns a share link into the CSV export of its tab', () => {
    expect(googleSheetCsvUrl('https://docs.google.com/spreadsheets/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM/edit?gid=0#gid=0'))
      .toBe('https://docs.google.com/spreadsheets/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM/export?format=csv&gid=0')
    expect(googleSheetCsvUrl('https://docs.google.com/spreadsheets/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM/edit#gid=123'))
      .toContain('gid=123')
  })
  it('refuses anything else', () => {
    expect(googleSheetCsvUrl('http://docs.google.com/spreadsheets/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM')).toBeNull()
    expect(googleSheetCsvUrl('https://docs.google.com.evil.io/spreadsheets/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM')).toBeNull()
    expect(googleSheetCsvUrl('https://docs.google.com/document/d/1TcJD6PMujqocPgiLj1FQ7YApA4VbL5BIJBdeGqp35BM')).toBeNull()
    expect(googleSheetCsvUrl('https://www.mobafire.com/league-of-legends/build/x')).toBeNull()
    expect(googleSheetCsvUrl('not a url')).toBeNull()
  })
})

describe('skill order and guides through CSV', () => {
  it('round-trips both through our export', () => {
    const order = ['Q', 'E', 'W', 'Q', 'Q', 'R'] as const
    const src = [row({ opponent: 'Darius', verdict: 'hard', content: { ...emptyContent(), skillOrder: [...order], guides: ['https://www.mobafire.com/league-of-legends/build/jax'] } })]
    const csv = boardCsv({ champion: 'Jax', lane: 'top', rows: src, pages: [], perkNames: {}, lang: 'fr', at: 0 })
    expect(csv).toContain('"Q > E > W · Q E W Q Q R"')
    const c = readImportTable(parseCsv(csv), CHAMPS, 'Jax')!.cards[0]
    expect(c.content.skillOrder).toEqual([...order])
    expect(c.content.guides).toEqual(['https://www.mobafire.com/league-of-legends/build/jax'])
  })
  it('reads a « Skill order » column from a spreadsheet', () => {
    const t = readImportTable([['Matchup', 'Skill order', 'Guide'], ['Darius', 'Q E Q W Q R', 'https://u.gg/x'], ['Garen', 'Q Q E', '']], CHAMPS, 'Jax')!
    expect(t.cards[0].content.skillOrder).toEqual(['Q', 'E', 'Q', 'W', 'Q', 'R'])
    // Q twice at levels 1-2 is impossible: the order stops there.
    expect(t.cards[1].content.skillOrder).toEqual(['Q'])
    expect(t.cards[0].content.guides).toEqual(['https://u.gg/x'])
  })
})
