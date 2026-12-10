import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bracketToImport, parseText, parseTokens, withCanonicalNames, type ParsedBracket, type TextToken } from '../../src/lib/bracketTextCore'
import { nextStage, type BracketConfig, type Stage } from '../../src/lib/bracketCore'
import { bracketConfig } from '../../src/lib/tournamentView'
import { planImport, type ImportedBracket } from '../../src/lib/bracketImportCore'

/**
 * The two real Toornament double eliminations the user sent (06/12/2026), read by the extension (dedicated reader and
 * generic mode) and copied whole (select all, copy): .harness/_toornamentreal.mts saved them as fixtures.
 *  (1) Romanian Championship Series · Saturday Showdown #2, « 2 - BO3 - Final Bracket », 4 slots.
 *  (2) Gamers Assembly 2026 · League of Legends, « 3 - Arbre Elite », 32 slots, results as V / D in most matches.
 */
const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const read = (n: string) => ({
  dedicated: { sections: JSON.parse(fx(`bracket-toornament-${n}.json`)) } as ParsedBracket,
  generic: parseTokens(JSON.parse(fx(`bracket-toornament-${n}-tokens.json`)) as TextToken[]),
  paste: parseText(fx(`bracket-toornament-${n}-copy.txt`)),
})
const shape = (p: ParsedBracket) => p.sections.map((s) => [s.kind, s.rounds.map((r) => [r.title, r.matches.length])])
const matches = (p: ParsedBracket) => p.sections.flatMap((s) => s.rounds.flatMap((r) => r.matches.map((m) => `${s.kind}|${r.title}|${m.a?.name}:${m.a?.score}|${m.b?.name}:${m.b?.score}`)))

/**
 * Every team's path through the bracket engine: from its first winner-bracket match, each result must lead (nextStage)
 * to the stage of its next match, until it is out or champion. Returns the places.
 */
function places(imp: ImportedBracket, cfg: BracketConfig): Map<string, string> {
  const name = new Map(imp.teams.map((t) => [t.key, t.name]))
  const out = new Map<string, string>()
  const same = (a: Stage, b: Stage) => JSON.stringify(a) === JSON.stringify(b)
  for (const t of imp.teams) {
    const mine = imp.matches.filter((m) => m.teamA === t.key || m.teamB === t.key)
    const firstUpper = mine.filter((m) => m.stage.phase === 'upper').sort((a, b) => (b.stage as { roundFromEnd: number }).roundFromEnd - (a.stage as { roundFromEnd: number }).roundFromEnd)[0]
    let stage: Stage = firstUpper.stage
    const used = new Set<string>()
    for (let step = 0; step < 32; step++) {
      // The grand final's « fromLower » is ours to say: the engine's stage for the team that came through the lower bracket.
      const m = mine.find((x) => !used.has(x.key) && (same(x.stage, stage) || (x.stage.phase === 'grand_final' && stage.phase === 'grand_final' && x.stage.reset === stage.reset)))
      expect(m, `${name.get(t.key)}: no match at ${JSON.stringify(stage)}`).toBeTruthy()
      used.add(m!.key)
      const weA = m!.teamA === t.key
      const win = (weA ? m!.scoreA! : m!.scoreB!) > (weA ? m!.scoreB! : m!.scoreA!)
      const next = nextStage(cfg, stage, win ? 'win' : 'loss')
      if (next.kind === 'champion') { out.set(name.get(t.key)!, '1'); break }
      if (next.kind === 'out') { out.set(name.get(t.key)!, next.placeFrom === next.placeTo ? `${next.placeFrom}` : `${next.placeFrom}-${next.placeTo}`); break }
      stage = next.stage
    }
    // Every match of the team is on the path the engine walked.
    expect(used.size, `${name.get(t.key)}: ${mine.length - used.size} match(es) off the path`).toBe(mine.length)
  }
  return out
}
const cfgOf = (imp: ImportedBracket) => bracketConfig({ format: imp.format, bracketSize: null, teamCount: imp.teamCount, grandFinalReset: false, thirdPlaceMatch: false })

describe('real Toornament (1): « 2 - BO3 - Final Bracket », 4 slots', () => {
  const r = read('final4')
  it('the dedicated reader, the generic mode and a whole-page copy give the same bracket', () => {
    const expected = [['upper', [['WB Round 1', 2], ['WB Round 2', 1]]], ['lower', [['LB Round 1', 1], ['LB Round 2', 1]]], ['grand_final', [['GF Round 1', 1]]]]
    for (const p of [r.dedicated, r.generic, r.paste]) expect(shape(p)).toEqual(expected)
    expect(matches(r.generic)).toEqual(matches(r.dedicated))
    expect(matches(r.paste)).toEqual(matches(r.dedicated))
  })
  it('the results the user gave', () => {
    expect(matches(r.dedicated)).toEqual([
      'upper|WB Round 1|Cookie Combo:2|Oxygen In Space:0', 'upper|WB Round 1|Team Poro:0|WPN:2', 'upper|WB Round 2|Cookie Combo:2|WPN:0',
      'lower|LB Round 1|Team Poro:0|Oxygen In Space:2', 'lower|LB Round 2|WPN:0|Oxygen In Space:2', 'grand_final|GF Round 1|Cookie Combo:1|Oxygen In Space:2',
    ])
  })
  it('a BO3 double elimination of 4; the engine places Oxygen In Space 1st (from the loser bracket), Cookie Combo 2nd, WPN 3rd, Team Poro 4th', () => {
    const imp = bracketToImport(withCanonicalNames(r.dedicated, []))
    expect(imp).toMatchObject({ format: 'double_elim', teamCount: 4, boByPhase: { bracket: 'bo3', final: 'bo3', grand_final: 'bo3' } })
    expect(imp.matches.map((m) => m.stage)).toEqual([
      { phase: 'upper', roundFromEnd: 1 }, { phase: 'upper', roundFromEnd: 1 }, { phase: 'upper', roundFromEnd: 0 },
      { phase: 'lower', roundFromEnd: 1 }, { phase: 'lower', roundFromEnd: 0 }, { phase: 'grand_final', fromLower: false, reset: false },
    ])
    expect(Object.fromEntries(places(imp, cfgOf(imp)))).toEqual({ 'Oxygen In Space': '1', 'Cookie Combo': '2', WPN: '3', 'Team Poro': '4' })
  })
  it('as our team (Oxygen In Space): our path of 4 matches with their results, the 2 others in the full bracket', () => {
    const imp = bracketToImport(withCanonicalNames(r.paste, []))
    const plan = planImport({ teams: [], matches: [], others: [] }, imp, imp.teams.find((t) => t.name === 'Oxygen In Space')!.key)
    expect(plan.ourMatches.map((m) => m.result?.result)).toEqual(['loss', 'win', 'win', 'win'])
    expect(plan.otherMatches).toHaveLength(2)
    expect(plan.teams.map((t) => t.input.name).sort()).toEqual(['Cookie Combo', 'Team Poro', 'WPN'])
  })
})

describe('real Toornament (2): « 3 - Arbre Elite », 32 slots, V / D results', () => {
  const r = read('elite32')
  it('the dedicated reader, the generic mode and a whole-page copy give the same bracket', () => {
    const expected = [
      ['upper', [['WB Round 1', 16], ['WB Round 2', 8], ['WB Round 3', 4], ['WB Round 4', 2], ['WB Round 5', 1]]],
      ['lower', [['LB Round 1', 8], ['LB Round 2', 8], ['LB Round 3', 4], ['LB Round 4', 4], ['LB Round 5', 2], ['LB Round 6', 2], ['LB Round 7', 1], ['LB Round 8', 1]]],
      ['grand_final', [['GF Round 1', 1]]],
    ]
    for (const p of [r.dedicated, r.generic, r.paste]) expect(shape(p)).toEqual(expected)
    expect(matches(r.generic)).toEqual(matches(r.dedicated))
    expect(matches(r.paste)).toEqual(matches(r.dedicated))
  })
  it('V / D read as a win / loss (1 / 0); real scores where shown; names kept whole (Ligue 2, 4 Boys 1 Mommy, MG ICEBÄR)', () => {
    const all = matches(r.dedicated).join('\n')
    expect(all).toContain('upper|WB Round 1|Censoria ACA:1|last minute:0')
    expect(all).toContain('lower|LB Round 8|Scald eSports:2|Censoria ACA:1')
    expect(all).toContain('grand_final|GF Round 1|Surprise Esport:0|Scald eSports:2')
    for (const n of ['Ligue 2:0', '4 Boys 1 Mommy', 'MG ICEBÄR', "Pixel D'espoir", "G2gDansl'100"]) expect(all).toContain(n)
    // Every match is decided.
    expect(r.dedicated.sections.flatMap((s) => s.rounds.flatMap((rd) => rd.matches)).every((m) => m.a && m.b && m.a.score !== null && m.b.score !== null && m.a.score !== m.b.score)).toBe(true)
  })
  it('32 teams, no bye; BO3 only where a real score shows it; the engine places Scald eSports 1st (from the loser bracket), Surprise Esport 2nd, Censoria ACA 3rd', () => {
    const imp = bracketToImport(withCanonicalNames(r.paste, []))
    expect(imp).toMatchObject({ format: 'double_elim', teamCount: 32 })
    expect(imp.teams).toHaveLength(32)
    expect(imp.matches).toHaveLength(62)
    expect(imp.boByPhase).toEqual({ final: 'bo3', bracket: 'bo3', grand_final: 'bo3' })
    const p = places(imp, cfgOf(imp))
    expect([p.get('Scald eSports'), p.get('Surprise Esport'), p.get('Censoria ACA'), p.get('Qui pour Five')]).toEqual(['1', '2', '3', '4'])
    // Every place from 1 to 32, shared as the engine shares them (5-6, 7-8, 9-12, 13-16, 17-24, 25-32).
    const counts = new Map<string, number>()
    for (const v of p.values()) counts.set(v, (counts.get(v) ?? 0) + 1)
    expect(Object.fromEntries(counts)).toEqual({ 1: 1, 2: 1, 3: 1, 4: 1, '5-6': 2, '7-8': 2, '9-12': 4, '13-16': 4, '17-24': 8, '25-32': 8 })
  })
})

describe('real Toornament: the extension\'s links for these pages pass the app\'s checks', () => {
  it('both payloads (dedicated sections, generic tokens) are valid and fit in a link', async () => {
    const { buildDeepLink, deepLinkData, fromBase64Url, parsePayload } = await import('../../src/lib/bracketDeepLinkCore')
    const { deflateRawSync, inflateRawSync } = await import('node:zlib')
    for (const n of ['final4', 'elite32']) {
      const url = n === 'final4' ? 'https://play.toornament.com/fr/tournaments/2617888772711739391/stages/2619048091184291839' : 'https://play.toornament.com/fr/tournaments/2399602823406704639/stages/2422608828394612735'
      for (const payload of [
        { v: 1 as const, site: 'toornament' as const, url, sections: JSON.parse(fx(`bracket-toornament-${n}.json`)) },
        { v: 1 as const, site: 'generic' as const, url, tokens: JSON.parse(fx(`bracket-toornament-${n}-tokens.json`)) },
      ]) {
        const link = await buildDeepLink(payload, async (b) => new Uint8Array(deflateRawSync(b)))
        expect(link, `${n} ${payload.site}`).not.toBeNull()
        const back = parsePayload(inflateRawSync(Buffer.from(fromBase64Url(deepLinkData(link!)!))).toString('utf8'))
        expect(back, `${n} ${payload.site}`).not.toBeNull()
      }
    }
  })
})
