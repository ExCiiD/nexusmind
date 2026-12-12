import { describe, expect, it } from 'vitest'
import { emptyContent, type MatchupRow, type RunePageRow } from '../../src/lib/matchupBoardCore'
import { boardCsv, boardHtml, csvCell, esc, exportRows, runeLine, type BoardExport } from '../../src/lib/matchupExportCore'

const page: RunePageRow = {
  id: 'p1', name: 'Conq', champion: 'Aatrox', lane: 'top', primaryStyleId: 8000, subStyleId: 8400,
  perkIds: [8010, 9111, 9104, 8299, 8446, 8444, 5008, 5008, 5011], keystoneId: 8010, note: '', updatedAt: '2026-12-01T00:00:00.000Z',
}
const row = (o: Partial<MatchupRow>): MatchupRow => ({
  id: 'm', champion: 'Aatrox', lane: 'top', opponent: 'Darius', verdict: null, runePageId: null, content: emptyContent(), updatedAt: '2026-12-02T09:00:00.000Z', ...o,
})
const perkNames: Record<number, string> = { 8010: 'Conquérant', 9111: 'Triomphe', 9104: 'Légende : alacrité', 8299: 'Baroud d’honneur', 8446: 'Démolition', 8444: 'Second souffle', 5008: 'Force adaptative', 5011: 'PV' }

const board = (o: Partial<BoardExport> = {}): BoardExport => ({
  champion: 'Aatrox', lane: 'top', lang: 'fr', at: Date.UTC(2026, 11, 10), perkNames, pages: [page], names: { MonkeyKing: 'Wukong' },
  rows: [
    row({ id: 'a', opponent: 'Teemo', verdict: 'favorable' }),
    row({
      id: 'b', opponent: 'Darius', verdict: 'counter', runePageId: 'p1',
      content: { ...emptyContent(), recap: 'Respect lvl 2', earlyPrio: 'me', lvl6: 'them', lvl6Note: 'R all-in', general: 'Play around jungler', trades: 'Short trades\nthen back', timings: [{ at: '6', kind: 'level', who: 'them', note: 'All-in R', level: 6, itemId: null, endLevel: null }], spells: [{ slot: 'E', cd: '24s', note: 'Pull' }] },
    }),
    row({ id: 'c', opponent: 'MonkeyKing' }),
    row({ id: 'd', opponent: 'Garen', lane: 'mid' }),
    row({ id: 'e', opponent: 'Garen', champion: 'Riven' }),
  ],
  ...o,
})

describe('exportRows', () => {
  it('keeps only the champion and lane, counter first, then by name', () => {
    expect(exportRows(board()).map((r) => r.opponent)).toEqual(['Darius', 'Teemo', 'MonkeyKing'])
  })
})

describe('runeLine', () => {
  it('writes the page out with names', () => {
    expect(runeLine(page, perkNames)).toBe('Conq — Conquérant · Triomphe · Légende : alacrité · Baroud d’honneur / Démolition · Second souffle / Force adaptative · Force adaptative · PV')
    expect(runeLine(undefined, perkNames)).toBe('')
  })
})

describe('CSV', () => {
  it('neutralises formulas and quotes', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1')).toBe(`"'+1"`)
    expect(csvCell('-cmd')).toBe(`"'-cmd"`)
    expect(csvCell('@a')).toBe(`"'@a"`)
    expect(csvCell('ok')).toBe('"ok"')
    // Cyber B5-2: a negative number stays a number; a formula after a minus is still neutralised.
    expect(csvCell(-3)).toBe('"-3"')
    expect(csvCell('-1,5')).toBe('"-1,5"')
    expect(csvCell('-1+cmd')).toBe(`"'-1+cmd"`)
  })
  it('has a BOM, a header and one CRLF line per matchup, ; in French', () => {
    const csv = boardCsv(board())
    expect(csv.startsWith('﻿"Champion";"Lane";"Adversaire"')).toBe(true)
    const lines = csv.slice(1).trimEnd().split('\r\n')
    expect(lines).toHaveLength(4)
    expect(lines[1]).toContain('"Darius";"Counter";"Respect lvl 2";"moi";"lui — R all-in"')
    expect(lines[1]).toContain('"Play around jungler"')
    expect(lines[1]).toContain('"Conquérant"')
    expect(lines[1]).toContain('6 (niveau, lui) : All-in R')
    expect(lines[1]).toContain('"E 24s : Pull"')
    expect(lines[3]).toContain('"Wukong"')
  })
  it('uses , and English labels in English', () => {
    const csv = boardCsv(board({ lang: 'en' }))
    expect(csv).toContain('"Champion","Lane","Opponent"')
    expect(csv).toContain('6 (level, them)')
  })
})

describe('PDF HTML', () => {
  it('escapes everything the player wrote', () => {
    const html = boardHtml(board({ rows: [row({ opponent: 'Darius', content: { ...emptyContent(), recap: '<img src=x onerror=alert(1)>' } })] }))
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(esc(`"'&`)).toBe('&quot;&#39;&amp;')
  })
  it('loads nothing from the network and holds one card per matchup', () => {
    const html = boardHtml(board())
    expect(html).not.toMatch(/<img|<script|<link|url\(/i)
    expect(html.match(/<section class="card"/g)).toHaveLength(3)
    expect(html).toContain('Aatrox · Top')
    expect(html).toContain('Counter 1')
    expect(html).toContain('Short trades<br>then back')
    expect(html).toContain('Prio early : <b>moi</b>')
    expect(html).toContain('Niveau 6 : <b>lui</b> R all-in')
  })
})

describe('variants in exports', () => {
  it('marks a variant and names its base', () => {
    const v: RunePageRow = { ...page, id: 'v1', name: 'Conq vs Darius', baseId: 'p1', opponent: 'Darius', perkIds: [8010, 9111, 9104, 8299, 8446, 8444, 5008, 5008, 5013] }
    expect(runeLine(v, perkNames, [page, v])).toMatch(/^Conq vs Darius \[variante de Conq\] — /)
    expect(runeLine(v, perkNames, [page, v], 'en')).toMatch(/^Conq vs Darius \[variant of Conq\] — /)
    const csv = boardCsv(board({ pages: [page, v], rows: [row({ id: 'a', opponent: 'Darius', verdict: 'hard', runePageId: 'v1' })] }))
    expect(csv).toContain('[variante de Conq]')
  })
})
