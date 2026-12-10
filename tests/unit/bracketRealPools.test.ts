import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bracketToImport, mergeParsed, parseText, parseTokens, type ParsedBracket, type TextToken } from '../../src/lib/bracketTextCore'
import { planImport } from '../../src/lib/bracketImportCore'
import { parsePayload } from '../../src/lib/bracketDeepLinkCore'

/**
 * Pools (« il y a aussi les phases de poules qui sont à lire », 06/12/2026): real public pool pages read by the
 * extension's dedicated reader and generic mode, and copied whole (select all, copy). .harness/_poolsreal.mts saved them.
 *  - poLANd.tf 2027 (Toornament): « Qualification Group Stage », Group 1's standings and its Round 1; the « Matchs » list
 *    (groups and a winner bracket, « phase / group / round » labels).
 *  - Gamers Assembly 2026 (Toornament): « Amateur groupe 1 » standings (9 teams, J V N D F SP SC +/- Pts) and its Round 4
 *    (V / D, a BYE); the « Matchs » list (three brackets, no pool).
 *  - Leamateur, OUATventure Saison 22, Division 1, pool 1A: Fixtures (Week 1–5, « 0 - 2 ») and Ranking (Team Wins Losses).
 */
const fx = (name: string) => readFileSync(new URL(`./fixtures/bracket-pools-${name}`, import.meta.url), 'utf8')
const read = (n: string) => ({
  dedicated: JSON.parse(fx(`${n}.json`)) as ParsedBracket,
  generic: parseTokens(JSON.parse(fx(`${n}-tokens.json`)) as TextToken[]),
  paste: parseText(fx(`${n}-copy.txt`)),
})
const NAMES = ['pl-group1-standings', 'pl-group1-round1', 'pl-matches', 'ga-groupe1-standings', 'ga-groupe1-rounds', 'ga-matches', 'lea-1a-fixtures', 'lea-1a-ranking']
const entry = (e: { name: string; score: number | null } | null) => (e ? `${e.name}:${e.score}` : '-')
/** Everything read; `tabs` blanks the names a page's tab bar alone gives (which group / round is shown is not said). */
const flat = (p: ParsedBracket, tabs = false) => [
  ...(p.pools ?? []).flatMap((x) => [
    ...x.standings.map((s) => `${tabs ? '?' : x.name}|st|${s.rank}|${s.name}|${s.wins}|${s.losses}|${s.points}`),
    ...x.rounds.flatMap((r) => r.matches.map((m) => `${tabs ? '?' : x.name}|${tabs && /^Round \d$/.test(r.title ?? '') ? null : r.title}|${entry(m.a)}|${entry(m.b)}`)),
  ]),
  ...p.sections.flatMap((s) => s.rounds.flatMap((r) => r.matches.map((m) => `${s.kind}|${r.title}|${entry(m.a)}|${entry(m.b)}`))),
]
/** A group's own view: Toornament's tabs, not text, say which group and which round. */
const TABBED = new Set(['pl-group1-standings', 'pl-group1-round1', 'ga-groupe1-standings', 'ga-groupe1-rounds'])

describe('real pool pages: the dedicated reader, the generic mode and a whole-page copy agree', () => {
  for (const n of NAMES) {
    it(n, () => {
      const r = read(n)
      const tabs = TABBED.has(n)
      expect(flat(r.dedicated).length).toBeGreaterThan(0)
      expect(flat(r.generic, tabs)).toEqual(flat(r.dedicated, tabs))
      expect(flat(r.paste, tabs)).toEqual(flat(r.dedicated, tabs))
      if (tabs) for (const p of [r.generic, r.paste]) expect(p.pools?.map((x) => x.name)).toEqual(['Poule'])
    })
  }
})

describe('what the pages hold', () => {
  it('Leamateur 1A: six teams, five weeks of three matches, the standings match the results', () => {
    const fixtures = read('lea-1a-fixtures').paste
    const ranking = read('lea-1a-ranking').generic
    expect(fixtures.pools!.map((x) => [x.name, x.rounds.map((r) => [r.title, r.matches.length])])).toEqual([
      ['1A', [['Week 1', 3], ['Week 2', 3], ['Week 3', 3], ['Week 4', 3], ['Week 5', 3]]],
    ])
    expect(fixtures.pools![0].rounds[0].matches[0]).toEqual({ a: { name: 'Expedition 60', score: 0 }, b: { name: 'GENESIS PULSAR', score: 2 } })
    expect(ranking.pools![0].standings.slice(0, 2)).toEqual([
      { name: 'Origins Nebula', rank: 1, wins: 5, losses: 0, points: null },
      { name: 'Vieux rouillés', rank: 2, wins: 3, losses: 2, points: null },
    ])
    // Each team's wins in the fixtures are its wins in the ranking.
    const wins = new Map<string, number>()
    for (const m of fixtures.pools![0].rounds.flatMap((r) => r.matches)) {
      const w = m.a!.score! > m.b!.score! ? m.a! : m.b!
      wins.set(w.name, (wins.get(w.name) ?? 0) + 1)
    }
    for (const s of ranking.pools![0].standings) expect(wins.get(s.name) ?? 0).toBe(s.wins)
  })

  it('Gamers Assembly « Amateur groupe 1 »: J V N D F SP SC +/- Pts, ties keep their rank, a BYE is no team', () => {
    const st = read('ga-groupe1-standings').dedicated.pools![0].standings
    expect(st).toHaveLength(9)
    expect(st[0]).toEqual({ name: 'HEXAFORCE ESPORT', rank: 1, wins: 4, losses: 0, points: 8 })
    expect(st.filter((s) => s.rank === 5).map((s) => s.name)).toEqual(["EDF (Envie D'en Finir)", 'Les Dogos'])
    const round = read('ga-groupe1-rounds').generic.pools![0].rounds[0]
    expect(round.matches).toHaveLength(5)
    expect(round.matches[4]).toEqual({ a: { name: 'BYZ ESPORT', score: 1 }, b: null })
    expect(round.matches.flatMap((m) => [m.a?.name, m.b?.name])).not.toContain('BYE')
  })

  it('the « Matchs » list: group matches go to their group, bracket matches to their bracket (WB, LB, GF)', () => {
    const pl = read('pl-matches').paste
    expect(pl.pools!.map((x) => [x.name, x.rounds.map((r) => r.title)])).toEqual([['Group 1', ['Round 1', 'Round 3']], ['Group 2', ['Round 2']]])
    expect(pl.sections.map((s) => [s.kind, s.rounds.map((r) => [r.title, r.matches.length])])).toEqual([['upper', [['WB Round 1', 5]]]])
    const ga = read('ga-matches').generic
    expect(ga.pools).toBeUndefined()
    expect(ga.sections.map((s) => s.kind)).toEqual(['single', 'lower', 'grand_final'])
    // Several bracket phases on one list: each round says its phase.
    expect(ga.sections[2].rounds.map((r) => r.title)).toEqual(['Arbre Elite · GF Round 1', 'Arbre Intermédiaire · GF Round 1'])
  })
})

describe('into the app', () => {
  it('two pages of one pool join (fixtures + ranking), then import as pool matches with the teams in their pool', () => {
    const joined = mergeParsed([read('lea-1a-fixtures').generic, read('lea-1a-ranking').paste])
    expect(joined.pools!.map((x) => [x.name, x.standings.length, x.rounds.length])).toEqual([['1A', 6, 5]])
    const imp = bracketToImport(joined)
    expect(imp.format).toBe('league')
    expect(imp.teams).toHaveLength(6)
    expect(imp.teams.every((t) => t.pool === '1A')).toBe(true)
    expect(imp.matches).toHaveLength(15)
    expect(imp.matches.every((m) => m.stage.phase === 'pool' && m.stage.pool === '1A')).toBe(true)
    const nebula = imp.teams.find((t) => t.name === 'Origins Nebula')!.key
    const plan = planImport({ teams: [], matches: [], others: [] }, imp, nebula)
    expect(plan.ourMatches.map((m) => m.result?.result)).toEqual(['win', 'win', 'win', 'win', 'win'])
    expect(plan.teams.map((t) => t.input.poolName)).toEqual(Array(5).fill('1A'))
  })

  it('a pool the staff already set stays; an empty one is filled', () => {
    const imp = bracketToImport(read('lea-1a-ranking').dedicated)
    const team = (name: string, poolName: string | null) => ({ id: name, name, poolName, players: [], opponentKey: null, opggUrl: null, seed: null })
    const plan = planImport({ teams: [team('Looney Clowns', 'B'), team('Expedition 60', null)] as never, matches: [], others: [] }, imp, null)
    expect(plan.teams.find((t) => t.input.name === 'Expedition 60')!.input.poolName).toBe('1A')
    expect(plan.teams.find((t) => t.input.name === 'Looney Clowns')).toBeUndefined()
  })

  it('the groups and a bracket of one tournament import as pools then a bracket', () => {
    const imp = bracketToImport(read('pl-matches').dedicated)
    // The play-ins' « wb » group: a double elimination.
    expect(imp.format).toBe('pools_double')
    expect(imp.matches.filter((m) => m.stage.phase === 'pool').map((m) => (m.stage as { pool: string }).pool)).toEqual(['Group 1', 'Group 1', 'Group 2'])
    expect(imp.teams.find((t) => t.name === 'LEGO')!.pool).toBe('Group 2')
    expect(imp.teams.find((t) => t.name === 'PIGSPORTS')!.pool).toBeNull()
  })

  it("the extension's payloads with pools are valid links (dedicated pools; generic tokens)", () => {
    for (const n of NAMES) {
      const d = read(n).dedicated
      const payload = { v: 1, site: n.startsWith('lea') ? 'leamateur' : 'toornament', url: 'https://example.org/x', ...(d.sections.length ? { sections: d.sections } : {}), ...(d.pools?.length ? { pools: d.pools } : {}) }
      expect(parsePayload(JSON.stringify(payload)), n).not.toBeNull()
      const tokens = JSON.parse(fx(`${n}-tokens.json`))
      expect(parsePayload(JSON.stringify({ v: 1, site: 'generic', url: 'https://example.org/x', tokens })), n).not.toBeNull()
    }
  })
})
