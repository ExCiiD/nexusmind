import { describe, expect, it } from 'vitest'
import {
  bracketToImport, canonicalNames, isRoundTitle, matchKnown, parseText, parseTokens, scoreOf, sectionOf, similarity, stageOfRound,
  withCanonicalNames, type ParsedBracket, type TextToken,
} from '../../src/lib/bracketTextCore'
import { planImport } from '../../src/lib/bracketImportCore'

// ── A page as the extension's generic mode sends it: every text with its box ─────────────────────────────────────

/** One match box: two rows, a name on the left (split in words), its score at the box's right edge. */
function box(x: number, y: number, a: string, sa: string | null, b: string, sb: string | null, width = 190): TextToken[] {
  const row = (yy: number, name: string, s: string | null): TextToken[] => {
    let cx = x
    const words = name.split(' ').map((w) => { const t = { text: w, x: cx, y: yy, w: w.length * 7, h: 12 }; cx += w.length * 7 + 4; return t })
    return s === null ? words : [...words, { text: s, x: x + width - 8, y: yy, w: 8, h: 12 }]
  }
  return [...row(y, a, sa), ...row(y + 32, b, sb)]
}
const title = (x: number, y: number, text: string): TextToken => ({ text, x, y, w: text.length * 7, h: 12 })

/** 8 teams, single elimination (the Leamateur / Toornament look): quarters, semis, final. */
const SINGLE8: TextToken[] = [
  title(30, 15, 'Quarter-finals'), title(290, 15, 'Semi-finals'), title(550, 15, 'Final'),
  ...box(30, 60, 'Ascend Esport', '2', 'Iron Wolves', '0'), ...box(30, 150, 'Valkyr', '1', 'Mistral', '2'),
  ...box(30, 240, 'Kitsune GG', '2', 'Aurora Five', '1'), ...box(30, 330, 'Nova Prime', '0', 'Black Lotus', '2'),
  ...box(290, 105, 'Ascend Esport', '2', 'Mistral', '1'), ...box(290, 285, 'Kitsune GG', '2', 'Black Lotus', '0'),
  ...box(550, 195, 'Ascend Esport', '3', 'Kitsune GG', '2'),
]

describe('positioned text (the extension\'s generic mode)', () => {
  it('rebuilds an 8-team single elimination: columns are rounds, stacked pairs are matches, numbers are scores', () => {
    const p = parseTokens(SINGLE8)
    expect(p.sections).toHaveLength(1)
    expect(p.sections[0].kind).toBe('single')
    expect(p.sections[0].rounds.map((r) => [r.title, r.matches.length])).toEqual([['Quarter-finals', 4], ['Semi-finals', 2], ['Final', 1]])
    expect(p.sections[0].rounds[0].matches[0]).toEqual({ a: { name: 'Ascend Esport', score: 2 }, b: { name: 'Iron Wolves', score: 0 } })
    expect(p.sections[0].rounds[2].matches[0]).toEqual({ a: { name: 'Ascend Esport', score: 3 }, b: { name: 'Kitsune GG', score: 2 } })
  })

  it('the order of the tokens does not matter; a team with a number in its name keeps it', () => {
    const shuffled = [...SINGLE8].reverse()
    expect(parseTokens(shuffled)).toEqual(parseTokens(SINGLE8))
    const p = parseTokens([...box(30, 60, 'Expedition 60', '2', 'SoS Orion', '1')])
    expect(p.sections[0].rounds[0].matches[0]).toEqual({ a: { name: 'Expedition 60', score: 2 }, b: { name: 'SoS Orion', score: 1 } })
  })

  it('a match not played yet has no scores; a team alone with a score (a bye) stays, a text alone with none does not', () => {
    const p = parseTokens([
      ...box(30, 60, 'Ascend Esport', null, 'Valkyr', null),
      { text: 'Mistral', x: 30, y: 200, w: 49, h: 12 }, { text: '0', x: 212, y: 200, w: 8, h: 12 },
      { text: 'Terms & policies', x: 30, y: 400, w: 100, h: 12 },
      ...box(260, 100, 'Kitsune GG', '-', 'Nova', '-'),
    ])
    expect(p.sections[0].rounds[0].matches).toEqual([
      { a: { name: 'Ascend Esport', score: null }, b: { name: 'Valkyr', score: null } },
      { a: { name: 'Mistral', score: 0 }, b: null },
    ])
    expect(p.sections[0].rounds[1].matches[0]).toEqual({ a: { name: 'Kitsune GG', score: null }, b: { name: 'Nova', score: null } })
  })

  it('a double elimination: the winner / loser bracket titles split the page; a « Grand final » column is the grand final', () => {
    const p = parseTokens([
      title(30, 10, 'Winner Bracket'),
      title(30, 35, 'Round 1'), title(290, 35, 'Round 2'), title(550, 35, 'Grand Final'),
      ...box(30, 70, 'A Team', '2', 'B Team', '0'), ...box(30, 160, 'C Team', '2', 'D Team', '1'),
      ...box(290, 115, 'A Team', '2', 'C Team', '1'),
      ...box(550, 115, 'A Team', '3', 'C Team', '1'),
      title(30, 300, 'Loser Bracket'),
      title(30, 325, 'Round 1'), title(290, 325, 'Round 2'),
      ...box(30, 360, 'B Team', '1', 'D Team', '2'),
      ...box(290, 360, 'C Team', '2', 'D Team', '0'),
    ])
    expect(p.sections.map((s) => [s.kind, s.rounds.length, s.rounds.map((r) => r.matches.length)])).toEqual([
      ['upper', 2, [2, 1]], ['lower', 2, [1, 1]], ['grand_final', 1, [1]],
    ])
    expect(p.sections[1].rounds[0].matches[0]).toEqual({ a: { name: 'B Team', score: 1 }, b: { name: 'D Team', score: 2 } })
  })

  it('a name starting with a result-like word stays whole (« D Team », « 4 Boys 1 Mommy », « V Gaming »)', () => {
    const p = parseTokens([...box(30, 60, 'D Team', 'V', '4 Boys 1 Mommy', 'D'), ...box(30, 150, 'V Gaming', '2', 'L Esports', '0')])
    expect(p.sections[0].rounds[0].matches).toEqual([
      { a: { name: 'D Team', score: 1 }, b: { name: '4 Boys 1 Mommy', score: 0 } },
      { a: { name: 'V Gaming', score: 2 }, b: { name: 'L Esports', score: 0 } },
    ])
  })

  it('ignores empty, invalid and oversized input', () => {
    expect(parseTokens([])).toEqual({ sections: [] })
    expect(parseTokens([{ text: ' ', x: 0, y: 0, w: 1, h: 10 }, { text: 'A', x: NaN, y: 0, w: 1, h: 10 }, { text: 'B', x: 0, y: 0, w: 1, h: 0 }])).toEqual({ sections: [] })
    const many = Array.from({ length: 5000 }, (_, i) => ({ text: `Team ${i}`, x: 0, y: i * 40, w: 50, h: 12 }))
    const p = parseTokens(many)
    expect(p.sections[0].rounds[0].matches.length).toBeLessThanOrEqual(3000)
  })
})

// ── Pasted text ──────────────────────────────────────────────────────────────────────────────────────────────────

describe('pasted text', () => {
  it('round titles, one team a line with its score after a tab', () => {
    const p = parseText('Quarter-finals\nAscend Esport\t2\nIron Wolves\t0\nValkyr\t1\nMistral\t2\n\nSemi-finals\nAscend Esport\t2\nMistral\t1\n\nFinal\nAscend Esport\t3\nKitsune GG\t2\n')
    expect(p.sections[0].rounds.map((r) => [r.title, r.matches.length])).toEqual([['Quarter-finals', 2], ['Semi-finals', 1], ['Final', 1]])
    expect(p.sections[0].rounds[0].matches[1]).toEqual({ a: { name: 'Valkyr', score: 1 }, b: { name: 'Mistral', score: 2 } })
  })
  it('the score on its own line (a web page copied cell by cell)', () => {
    const p = parseText('Round 1\nAscend Esport\n2\nIron Wolves\n0\nValkyr\n\nMistral\n')
    expect(p.sections[0].rounds[0].matches).toEqual([
      { a: { name: 'Ascend Esport', score: 2 }, b: { name: 'Iron Wolves', score: 0 } },
      { a: { name: 'Valkyr', score: null }, b: { name: 'Mistral', score: null } },
    ])
  })
  it('« A 2-1 B » and « A vs B » lines; a trailing digit is a score unless the whole line is a known team', () => {
    const p = parseText('Ascend Esport 2-1 Valkyr\nMistral vs Kitsune GG\nExpedition 60\nSoS Orion 1\n', ['Expedition 60'])
    expect(p.sections[0].rounds[0].matches).toEqual([
      { a: { name: 'Ascend Esport', score: 2 }, b: { name: 'Valkyr', score: 1 } },
      { a: { name: 'Mistral', score: null }, b: { name: 'Kitsune GG', score: null } },
      { a: { name: 'Expedition 60', score: null }, b: { name: 'SoS Orion', score: 1 } },
    ])
  })
  it('winner / loser bracket and grand final sections', () => {
    const p = parseText('Winner bracket\nRound 1\nA\t2\nB\t0\nC\t2\nD\t1\nRound 2\nA\t2\nC\t0\nLoser bracket\nRound 1\nB\t2\nD\t0\nGrand final\nA\t3\nB\t1')
    expect(p.sections.map((s) => [s.kind, s.rounds.length])).toEqual([['upper', 2], ['lower', 1], ['grand_final', 1]])
  })
  it('« WB Round 1 » / « LB Round 1 » lines: rounds of their bracket, titles kept', () => {
    const p = parseText('WB Round 1\nA\t2\nB\t0\nC\t2\nD\t1\nWB Final\nA\t2\nC\t1\nLB Round 1\nB\t2\nD\t0\nGrand Final\nA\t3\nB\t1\n')
    expect(p.sections.map((s) => [s.kind, s.rounds.map((r) => r.title)])).toEqual([['upper', ['WB Round 1', 'WB Final']], ['lower', ['LB Round 1']], ['grand_final', ['Grand Final']]])
  })
  it('nothing to read: no sections', () => {
    expect(parseText('')).toEqual({ sections: [] })
    expect(parseText('---\n***\n')).toEqual({ sections: [] })
  })
})

// ── Words, names ─────────────────────────────────────────────────────────────────────────────────────────────────

describe('words and names', () => {
  it('titles and scores', () => {
    expect(['Quarter-finals', 'Demi-finale', 'Round 3', 'Tour 2', 'Finale', '1/8 de finale', 'Huitièmes', 'RO16'].every(isRoundTitle)).toBe(true)
    expect(['Final Boss Esport', 'Ascend', 'Rounders United Gaming Club of France'].some(isRoundTitle)).toBe(false)
    expect(['Winner Bracket', 'Loser bracket', 'Grand Final', 'Grande finale', 'Upper', 'Lower Bracket'].map(sectionOf)).toEqual(['upper', 'lower', 'grand_final', 'grand_final', 'upper', 'lower'])
    expect(sectionOf('Winners Esport Academy of the North League')).toBeNull()
    expect([scoreOf('2'), scoreOf('W'), scoreOf('FF'), scoreOf('-'), scoreOf('Two')]).toEqual([{ score: 2 }, { score: 1 }, { score: 0, forfeit: true }, { score: null }, null])
  })
  it('loose matching: accents, case, a typo, a short form', () => {
    expect(similarity('Arès Heart', 'ARES HEART')).toBe(1)
    expect(similarity('Kitsune GG', 'Kitsun GG')).toBeGreaterThan(0.85)
    expect(matchKnown('Ascend', ['Ascend Esport', 'Valkyr'])).toBe('Ascend Esport')
    expect(matchKnown('Mistral', ['Ascend Esport', 'Valkyr'])).toBeNull()
  })
  it('one spelling per team: the known one, else the most frequent', () => {
    const p: ParsedBracket = { sections: [{ kind: 'single', title: null, rounds: [
      { title: null, matches: [{ a: { name: 'ares heart', score: 2 }, b: { name: 'Kitsune GG', score: 0 } }, { a: { name: 'Kitsune GG', score: 1 }, b: { name: 'Kitsun GG', score: 2 } }] },
    ] }] }
    const names = canonicalNames(p, ['Arès Heart'])
    expect(names.get('ares heart')).toBe('Arès Heart')
    expect(names.get('Kitsun GG')).toBe('Kitsune GG')
    expect(withCanonicalNames(p, ['Arès Heart']).sections[0].rounds[0].matches[1].b?.name).toBe('Kitsune GG')
  })
})

// ── To the import ────────────────────────────────────────────────────────────────────────────────────────────────

describe('to the import', () => {
  it('stages from the end, scores, done; byes and same-team rows left out', () => {
    const imp = bracketToImport(parseTokens(SINGLE8), { name: 'Nova Open' })
    expect(imp).toMatchObject({ provider: 'manual', format: 'single_elim', teamCount: 8, name: 'Nova Open' })
    expect(imp.teams).toHaveLength(8)
    expect(imp.matches.map((m) => m.stage)).toEqual([
      ...Array(4).fill({ phase: 'single', roundFromEnd: 2 }), ...Array(2).fill({ phase: 'single', roundFromEnd: 1 }), { phase: 'single', roundFromEnd: 0 },
    ])
    expect(imp.matches[6]).toMatchObject({ scoreA: 3, scoreB: 2, done: true })
    expect(stageOfRound('lower', 0, 4)).toEqual({ phase: 'lower', roundFromEnd: 3 })
    expect(stageOfRound('grand_final', 1, 2)).toEqual({ phase: 'grand_final', fromLower: false, reset: true })
    const one = bracketToImport({ sections: [{ kind: 'single', title: null, rounds: [{ title: null, matches: [{ a: { name: 'A', score: null }, b: null }, { a: { name: 'B', score: 1 }, b: { name: 'b', score: 0 } }] }] }] })
    expect(one.matches).toEqual([])
  })
  it('a double elimination becomes upper / lower / grand final; planImport takes it as it is', () => {
    const imp = bracketToImport(parseText('Winner bracket\nRound 1\nA\t2\nB\t0\nC\t2\nD\t1\nFinal\nA\t2\nC\t0\nLoser bracket\nRound 1\nB\t2\nD\t0\nGrand final\nA\t3\nB\t1'))
    expect(imp.format).toBe('double_elim')
    expect(imp.matches.map((m) => m.stage.phase)).toEqual(['upper', 'upper', 'upper', 'lower', 'grand_final'])
    const plan = planImport({ teams: [], matches: [], others: [] }, imp, 'a')
    expect(plan.ourMatches).toHaveLength(3)
    expect(plan.otherMatches).toHaveLength(2)
  })
})

// ── Real pages (read on 06/12/2026 by the extension's reader, .harness/_extreader.mts) ──────────────────────────────

import leamateurTokens from './fixtures/bracket-leamateur-s22-tokens.json'
import leamateurDedicated from './fixtures/bracket-leamateur-s22.json'
import toornamentTokens from './fixtures/bracket-toornament-playins-tokens.json'
import toornamentDedicated from './fixtures/bracket-toornament-playins.json'

describe('real pages: the generic mode finds what the dedicated readers find', () => {
  const pairs = (p: ParsedBracket) => p.sections.flatMap((s) => s.rounds.flatMap((r) => r.matches.filter((m) => m.a && m.b).map((m) => `${s.kind}|${m.a!.name}:${m.a!.score}|${m.b!.name}:${m.b!.score}`))).sort()
  it('Leamateur, OUATventure Saison 22 Division 1 (page header, pickers, dates, repeated round headers, a minimap)', () => {
    const g = parseTokens(leamateurTokens as TextToken[])
    expect(g.sections.map((s) => s.rounds.map((r) => r.matches.length))).toEqual([[8, 4, 2, 1]])
    expect(pairs(g)).toEqual(pairs(leamateurDedicated as ParsedBracket))
    // The final, as the Leamateur API has it: ARK AKABU 2-1 Origins Nebula. A long name keeps its score apart.
    expect(g.sections[0].rounds[3].matches[0]).toEqual({ a: { name: 'Origins Nebula', score: 1 }, b: { name: 'ARK AKABU', score: 2 } })
    expect(JSON.stringify(g)).toContain('"name":"FOR VICTORY TEAM ESPORT","score":2')
  })
  it('Toornament, poLANd.tf 2027 « Qualification Play-ins » (the site menu and footer around it)', () => {
    const g = parseTokens(toornamentTokens as TextToken[])
    expect(g.sections.map((s) => [s.kind, s.rounds.map((r) => [r.title, r.matches.length])])).toEqual([['upper', [['WB Round 1', 5]]]])
    expect(pairs(g)).toEqual(pairs(toornamentDedicated as ParsedBracket))
  })
})
