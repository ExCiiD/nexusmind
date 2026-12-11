// Drafter lot 8: the pure core of the help bubbles (spec 6.3, 6.5, 6.8 and the end criterion of line 8 of the lots table).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  activePlan, banPhaseOf, candidateComps, computeHelp, evalComposition, incompatible, matchPreps, planAlive, planItems, plannedActions,
  rankPossible, retainedPrep, switchTarget, viewOfSnapshot,
} from '../../web/src/draft/draftHelpCore'
import type { AnswerEntry, CompLane, Composition, DraftView, HelpInput, Prep, Scenario, SnapshotLike } from '../../web/src/draft/draftHelpCore'

// Steps of the draft (SEQUENCE): 0-5 ban phase 1, 6-11 picks (B1 R1 R2 B2 B3 R3), 12-15 ban phase 2, 16-19 picks (R4 B4 B5 R5).
const view = (o: Partial<DraftView> = {}): DraftView => ({
  game: 1, ourSide: 'blue', step: 6, ourPicks: [], theirPicks: [], ourBans: [], theirBans: [], burnedUs: new Set(), burnedThem: new Set(), ...o,
})

const NO_RESULT = { dismissed: new Set<string>(), rotation: 0, manualPlan: null, comps: [], opponentKeys: [] as string[], answers: [] as AnswerEntry[], prep: null }
const help = (o: Partial<HelpInput> & { view: DraftView }) => computeHelp({ ...NO_RESULT, ...o })
const ids = (r: ReturnType<typeof computeHelp>) => r.shown.map((b) => b.id)

const sc = (id: string, o: Partial<Scenario> = {}): Scenario => ({ id, name: `Plan ${id}`, side: 'any', mode: 'free', ...o })
const prep = (o: Partial<Prep> = {}): Prep => ({
  id: 'p1', name: 'KC', position: 0, opponentKey: 'kc', eventId: null, active: true, updatedAt: '2026-12-11T10:00:00Z', threats: [], scenarios: [], switch: null, ...o,
})

// ---------------------------------------------------------------- matching a preparation

describe('matchPreps / retainedPrep (6.8 rapprochement)', () => {
  const link = { eventId: 'ev1', eventOpponentKey: 'kc', teamBKey: 'karmine' }
  it('by the event first', () => {
    const a = prep({ id: 'a', eventId: 'ev1', opponentKey: null })
    const b = prep({ id: 'b', opponentKey: 'kc' })
    expect(matchPreps([b, a], link).map((p) => p.id)).toEqual(['a'])
  })
  it('then by the opponent of the event', () => {
    expect(matchPreps([prep({ id: 'b', opponentKey: 'kc' }), prep({ id: 'c', opponentKey: 'karmine' })], link).map((p) => p.id)).toEqual(['b'])
  })
  it('then by the name of team B', () => {
    expect(matchPreps([prep({ id: 'c', opponentKey: 'karmine' })], { ...link, eventId: null, eventOpponentKey: null }).map((p) => p.id)).toEqual(['c'])
  })
  it('none: no preparation at all', () => {
    expect(matchPreps([prep({ opponentKey: 'other' })], link)).toEqual([])
    expect(retainedPrep([], null)).toBeNull()
  })
  it('only the active ones are candidates', () => {
    expect(matchPreps([prep({ id: 'off', active: false, eventId: 'ev1' })], link)).toEqual([])
  })
  it('a tie goes to the most recently modified, then to the smallest position', () => {
    const old = prep({ id: 'old', updatedAt: '2026-12-01T00:00:00Z', position: 0 })
    const fresh = prep({ id: 'fresh', updatedAt: '2026-12-10T00:00:00Z', position: 5 })
    const same1 = prep({ id: 's1', updatedAt: '2026-12-10T00:00:00Z', position: 1 })
    expect(matchPreps([old, fresh], link).map((p) => p.id)).toEqual(['fresh', 'old'])
    expect(matchPreps([fresh, same1], link).map((p) => p.id)).toEqual(['s1', 'fresh'])
  })
  it('the local choice wins among the candidates; an unknown choice falls back to the default', () => {
    const c = matchPreps([prep({ id: 'x', updatedAt: 2 }), prep({ id: 'y', updatedAt: 1 })], link)
    expect(retainedPrep(c, 'y')?.id).toBe('y')
    expect(retainedPrep(c, 'zzz')?.id).toBe('x')
    expect(retainedPrep(c, null)?.id).toBe('x')
  })
})

// ---------------------------------------------------------------- threats and answers

const library: AnswerEntry[] = [
  { champion: 'Azir', answers: [{ champion: 'Orianna', kind: 'counter', synergies: [{ champion: 'Jarvan' }, { champion: 'Sejuani' }] }, { champion: 'Zed', kind: 'counter', synergies: [] }, { champion: 'Sylas', kind: 'ban', synergies: [] }] },
  { champion: 'Renekton', answers: [{ champion: 'Jax', kind: 'counter', synergies: [] }] },
  { champion: 'Viego', answers: [{ champion: 'Lee Sin', kind: 'counter', synergies: [] }] },
]

describe('threats (6.3)', () => {
  const p = prep({ threats: [{ champion: 'Azir', priority: 1 }, { champion: 'Kai\'Sa', priority: 2 }, { champion: 'Rell', priority: 3 }] })
  it('ban phase: « Menaces libres » comes from the retained preparation', () => {
    const r = help({ view: view({ step: 1 }), prep: p })
    expect(r.shown).toHaveLength(1)
    expect(r.shown[0]).toMatchObject({ id: 'threats', champions: ['Azir', "Kai'Sa", 'Rell'] })
  })
  it('without a preparation there is no threat: no general list', () => {
    expect(help({ view: view({ step: 1 }), prep: null }).shown).toEqual([])
  })
  it('a banned threat is hidden; so is one taken by us, taken by them, or burned for them (fearless)', () => {
    const v = view({ step: 12, theirBans: ['Azir'], ourPicks: ['Rell'], burnedThem: new Set(['Kai\'Sa']) })
    expect(help({ view: v, prep: p }).shown).toEqual([])
    const v2 = view({ step: 12, ourBans: ['Azir'] })
    expect(help({ view: v2, prep: p }).shown[0]).toMatchObject({ champions: ["Kai'Sa", 'Rell'] })
    const v3 = view({ step: 12, theirPicks: ['Azir'] })
    expect((help({ view: v3, prep: p }).shown[0] as { champions: string[] }).champions).toEqual(["Kai'Sa", 'Rell'])
  })
  it('a threat burned for us (not for them) stays a threat', () => {
    expect((help({ view: view({ step: 12, burnedUs: new Set(['Azir']) }), prep: p }).shown[0] as { champions: string[] }).champions).toContain('Azir')
  })
  it('no « Menaces libres » in the pick phase', () => {
    expect(ids(help({ view: view({ step: 6 }), prep: p }))).toEqual([])
  })
})

describe('answers from the library (6.3)', () => {
  it('a reply only after its threat was PICKED by the enemy, and only for a known threat', () => {
    const p = prep({ threats: [{ champion: 'Azir' }] })
    expect(help({ view: view({ step: 9 }), prep: p, answers: library }).shown).toEqual([])
    const r = help({ view: view({ step: 9, theirPicks: ['Azir'] }), prep: p, answers: library })
    expect(r.shown[0]).toMatchObject({ id: 'replies:Azir', subject: 'Azir' })
    expect((r.shown[0] as { champions: string[] }).champions).toEqual(['Orianna', 'Zed', 'Sylas'])
  })
  it('an enemy pick that is in no source triggers no bubble, even with library answers', () => {
    const r = help({ view: view({ step: 9, theirPicks: ['Renekton'] }), prep: prep({ threats: [{ champion: 'Azir' }] }), answers: library })
    expect(r.shown).toEqual([])
  })
  it('the source can be a composition (its possible threats)', () => {
    const comp = mkComp({ threats: [{ champion: 'Renekton' }] })
    const r = help({ view: view({ step: 9, theirPicks: ['Renekton'] }), comps: [comp], opponentKeys: [], answers: library })
    expect(ids(r)).toContain('replies:Renekton')
  })
  it('the source can be a pick the active plan expects in front', () => {
    const plan = sc('A', { mode: 'free', their_picks: [{ champion: 'Viego' }] })
    const r = help({ view: view({ step: 9, theirPicks: ['Viego'] }), prep: prep({ scenarios: [plan] }), answers: library })
    expect(ids(r)).toContain('replies:Viego')
  })
  it('the answers of the LAST validated threat are shown; a banned or enemy-taken answer leaves; ours stays, marked taken', () => {
    const p = prep({ threats: [{ champion: 'Azir' }, { champion: 'Renekton' }] })
    const v = view({ step: 10, theirPicks: ['Azir', 'Renekton'] })
    expect(ids(help({ view: v, prep: p, answers: library }))).toEqual(['replies:Renekton'])
    const v2 = view({ step: 10, theirPicks: ['Azir'], theirBans: ['Zed'], ourBans: ['Sylas'], ourPicks: ['Orianna'] })
    const b = help({ view: v2, prep: p, answers: library }).shown.find((x) => x.id === 'replies:Azir')!
    expect((b as { items: { champion: string; taken: boolean }[] }).items).toEqual([{ champion: 'Orianna', kind: 'counter', taken: true }])
    // every answer gone: the bubble disappears
    const v3 = view({ step: 10, theirPicks: ['Azir'], theirBans: ['Zed', 'Sylas', 'Orianna'] })
    expect(ids(help({ view: v3, prep: p, answers: library }))).not.toContain('replies:Azir')
  })
  it('a burned answer (fearless) leaves', () => {
    const v = view({ step: 10, theirPicks: ['Azir'], burnedUs: new Set(['Zed']) })
    const b = help({ view: v, prep: prep({ threats: [{ champion: 'Azir' }] }), answers: library }).shown[0]
    expect((b as { champions: string[] }).champions).toEqual(['Orianna', 'Sylas'])
  })
  it('synergies only once the answer was picked by us; unavailable ones leave', () => {
    const p = prep({ threats: [{ champion: 'Azir' }] })
    const before = help({ view: view({ step: 10, theirPicks: ['Azir'] }), prep: p, answers: library })
    expect(ids(before)).not.toContain('syn:Orianna')
    const v = view({ step: 12 + 4, theirPicks: ['Azir'], ourPicks: ['Orianna'], theirBans: ['Sejuani'] })
    const syn = help({ view: v, prep: p, answers: library }).shown.find((b) => b.id === 'syn:Orianna')!
    expect(syn).toMatchObject({ subject: 'Orianna', champions: ['Jarvan'] })
  })
  it('the library of another threat is ignored', () => {
    const v = view({ step: 9, theirPicks: ['Azir'], ourPicks: ['Jax'] })
    expect(ids(help({ view: v, prep: prep({ threats: [{ champion: 'Azir' }] }), answers: library }))).not.toContain('syn:Jax')
  })
  it('hovering has no effect: only validated actions enter the view', () => {
    const snap: SnapshotLike & { hover: { A: string | null; B: string | null } } = {
      phase: 'draft', game: 1, step: 8, sides: { A: 'blue', B: 'red' }, hover: { A: 'Zed', B: 'Azir' },
      games: [{ n: 1, sideA: 'blue', actions: [null, null, null, null, null, null, { kind: 'lock', champion: 'Ornn' }, null, null, null, null, null, null, null, null, null, null, null, null, null] }],
      unplayable: { A: [], B: [] },
    }
    const v = viewOfSnapshot(snap)!
    expect(v.theirPicks).toEqual([])
    expect(v.ourPicks).toEqual(['Ornn'])
    expect(ids(help({ view: v, prep: prep({ threats: [{ champion: 'Azir' }] }), answers: library }))).toEqual([])
  })
})

describe('a room with no preparation (any event, no opponent, no scouting)', () => {
  it('shows nothing, whatever the library holds and whatever the opponent picks', () => {
    for (const step of [1, 6, 9, 12, 17]) {
      const v = view({ step, theirPicks: ['Azir', 'Renekton'], ourPicks: ['Orianna'] })
      const r = help({ view: v, prep: null, answers: library, comps: [] })
      expect(r.shown).toEqual([])
      expect(r.pending).toBe(0)
      expect(r.highlights.size).toBe(0)
      expect(r.plan).toBeNull()
    }
  })
  it('the help menu only exists once there is a preparation or a composition', () => {
    const code = readFileSync(new URL('../../web/src/draft/useHelp.ts', import.meta.url), 'utf8')
    expect(code).toMatch(/hasData = data\.preps\.length > 0 \|\| data\.comps\.length > 0/)
    expect(readFileSync(new URL('../../web/src/draft/HelpBubbles.tsx', import.meta.url), 'utf8')).toMatch(/!api \|\| !api\.hasData/)
  })
})

describe('viewOfSnapshot', () => {
  const acts = (m: Record<number, { kind: string; champion: string | null }>) => Array.from({ length: 20 }, (_, i) => m[i] ?? null)
  it('splits the actions by our side, ignores penalties, only in the draft phase', () => {
    const snap: SnapshotLike = {
      phase: 'draft', game: 2, step: 10, sides: { A: 'red', B: 'blue' },
      games: [{ n: 1, sideA: 'blue', actions: acts({}) }, { n: 2, sideA: 'red', actions: acts({ 0: { kind: 'lock', champion: 'Aatrox' }, 1: { kind: 'penalty', champion: null }, 6: { kind: 'lock', champion: 'Ahri' }, 7: { kind: 'auto', champion: 'Brand' } }) }],
      unplayable: { A: [{ champion: 'Zed' }], B: [{ champion: 'Jax' }] },
    }
    const v = viewOfSnapshot(snap)!
    expect(v).toMatchObject({ ourSide: 'red', theirBans: ['Aatrox'], ourBans: [], theirPicks: ['Ahri'], ourPicks: ['Brand'] })
    expect([...v.burnedUs]).toEqual(['Zed'])
    expect([...v.burnedThem]).toEqual(['Jax'])
    expect(viewOfSnapshot({ ...snap, phase: 'lanes' })).toBeNull()
  })
})

// ---------------------------------------------------------------- plans

const simBlue: Scenario = sc('A', {
  side: 'blue', mode: 'simulation',
  actions: [
    { step: 6, kind: 'pick', team: 'us', champion: 'Ornn' }, // B1
    { step: 7, kind: 'pick', team: 'them', champion: 'Azir' },
    { step: 8, kind: 'pick', team: 'them', champion: 'Viego' },
    { step: 9, kind: 'pick', team: 'us', champion: 'Orianna' }, // B2
    { step: 10, kind: 'pick', team: 'us', champion: 'Jinx' }, // B3
  ],
})

describe('active plan (6.8)', () => {
  const planB = sc('B', { side: 'red', mode: 'free', our_picks: [{ champion: 'Sion' }] })
  const planC = sc('C', { side: 'any', mode: 'free', our_picks: [{ champion: 'Gnar' }] })
  const sw = { at: { team: 'them' as const, kind: 'pick' as const, index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'B' }, { champion: 'Viego', scenario_id: 'C' }], otherwise: 'A' }
  it('at the start: the first plan of our side, or `any`', () => {
    const p = prep({ scenarios: [planB, simBlue, planC] })
    expect(activePlan(p, view({ ourSide: 'blue' }), null)?.id).toBe('A')
    expect(activePlan(p, view({ ourSide: 'red' }), null)?.id).toBe('B')
    expect(activePlan(prep({ scenarios: [planB] }), view({ ourSide: 'blue' }), null)).toBeNull()
  })
  it('automatic switch at the designated action, by case', () => {
    const p = prep({ scenarios: [simBlue, planB, planC], switch: sw })
    expect(activePlan(p, view({ theirPicks: ['Azir'] }), null)?.id).toBe('A') // 2nd pick not validated yet
    expect(activePlan(p, view({ theirPicks: ['Azir', 'Viego'] }), null)?.id).toBe('C')
    expect(activePlan(p, view({ theirPicks: ['Viego', 'Azir'] }), null)?.id).toBe('B')
  })
  it('branch « autre » (otherwise); a null `otherwise` keeps the current plan', () => {
    const p = prep({ scenarios: [simBlue, planB, planC], switch: { ...sw, otherwise: 'C' } })
    expect(activePlan(p, view({ theirPicks: ['Ahri', 'Zed'] }), null)?.id).toBe('C')
    const q = prep({ scenarios: [simBlue, planB, planC], switch: { ...sw, otherwise: null } })
    expect(activePlan(q, view({ theirPicks: ['Ahri', 'Zed'] }), null)?.id).toBe('A')
    expect(switchTarget(q, view({ theirPicks: ['Ahri', 'Zed'] }))).toEqual({ fired: true, scenarioId: null })
  })
  it('a switch pointing to a plan that does not exist changes nothing', () => {
    const p = prep({ scenarios: [simBlue], switch: { ...sw, otherwise: 'ghost' } })
    expect(activePlan(p, view({ theirPicks: ['Ahri', 'Zed'] }), null)?.id).toBe('A')
  })
  it('manual switch is local and holds until the next automatic switch, or the next game', () => {
    const p = prep({ scenarios: [simBlue, planB, planC], switch: sw })
    const manual = { game: 1, scenarioId: 'C', switched: false }
    expect(activePlan(p, view({ theirPicks: ['Azir'] }), manual)?.id).toBe('C')
    // the automatic switch fires afterwards: it replaces the manual choice
    expect(activePlan(p, view({ theirPicks: ['Azir', 'Viego'] }), manual)?.id).toBe('C') // the switch designates C itself
    expect(activePlan(p, view({ theirPicks: ['Viego', 'Azir'] }), manual)?.id).toBe('B')
    // a manual choice made after the automatic switch holds
    expect(activePlan(p, view({ theirPicks: ['Viego', 'Azir'] }), { game: 1, scenarioId: 'A', switched: true })?.id).toBe('A')
    // next game: the manual choice is forgotten
    expect(activePlan(p, view({ game: 2 }), manual)?.id).toBe('A')
  })
  it('plan set aside when none of our planned picks is available any more', () => {
    expect(planAlive(simBlue, view())).toBe(true)
    const gone = view({ theirBans: ['Ornn', 'Orianna'], theirPicks: ['Jinx'] })
    expect(planAlive(simBlue, gone)).toBe(false)
    const r = help({ view: gone, prep: prep({ scenarios: [simBlue] }) })
    expect(ids(r).some((i) => i.startsWith('plan:'))).toBe(false)
    // one pick left is enough
    expect(planAlive(simBlue, view({ theirBans: ['Ornn', 'Orianna'] }))).toBe(true)
  })
  it('simulation: the action of the current step, then the next; an unavailable one is skipped', () => {
    expect(planItems(simBlue, view({ step: 6 })).map((i) => [i.champion, i.label, i.current])).toEqual([['Ornn', 'B1', true], ['Orianna', 'B2', false]])
    expect(planItems(simBlue, view({ step: 7 })).map((i) => i.champion)).toEqual(['Orianna', 'Jinx'])
    expect(planItems(simBlue, view({ step: 6, theirBans: ['Ornn'] })).map((i) => i.champion)).toEqual(['Orianna', 'Jinx'])
    expect(planItems(simBlue, view({ step: 9 })).map((i) => [i.champion, i.current])).toEqual([['Orianna', true], ['Jinx', false]])
  })
  it('a plan written for blue serves the red side by rank (R1…R5 labels)', () => {
    const items = planItems(simBlue, view({ ourSide: 'red', step: 7 }))
    expect(items.map((i) => [i.champion, i.label, i.current])).toEqual([['Ornn', 'R1', true], ['Orianna', 'R2', false]])
    expect(plannedActions(simBlue, 'red').find((a) => a.champion === 'Ornn')?.realStep).toBe(7)
  })
  it('free draft: our planned picks or bans still available, by phase', () => {
    const f = sc('F', { mode: 'free', our_picks: [{ champion: 'Ornn' }, { champion: 'Jinx' }], our_bans: ['Azir', 'Zed'] })
    expect(planItems(f, view({ step: 6 })).map((i) => i.champion)).toEqual(['Ornn', 'Jinx'])
    expect(planItems(f, view({ step: 0 })).map((i) => i.champion)).toEqual(['Azir', 'Zed'])
    expect(planItems(f, view({ step: 0, theirBans: ['Azir'] })).map((i) => i.champion)).toEqual(['Zed'])
  })
  it('free draft has no order: a planned pick whose rank passed is still proposed, with its lane and no B/R label', () => {
    const f = sc('F', { mode: 'free', our_picks: [{ champion: 'Sion', lane: 'TOP' }, { champion: 'Gnar' }] })
    expect(planItems(f, view({ step: 9 }))).toEqual([
      { champion: 'Sion', kind: 'pick', label: '', current: false, lane: 'TOP' },
      { champion: 'Gnar', kind: 'pick', label: '', current: false },
    ])
  })
  it('a plan bubble in the help, one at most, with the plan name', () => {
    const r = help({ view: view({ step: 6 }), prep: prep({ scenarios: [simBlue] }) })
    expect(r.shown[0]).toMatchObject({ id: 'plan:A', name: 'Plan A', champions: ['Ornn', 'Orianna'] })
    expect(r.plan?.id).toBe('A')
  })
  it('« Menaces libres » gets the enemy picks the active plan expects, in the ban phases', () => {
    const p = prep({ scenarios: [simBlue], threats: [{ champion: 'Zed' }] })
    const r = help({ view: view({ step: 12 }), prep: p })
    expect((r.shown.find((b) => b.id === 'threats') as { champions: string[] }).champions).toEqual(['Zed', 'Azir', 'Viego'])
  })
  it('an empty slot of a free draft leaves a hole: the rank of the next pick is kept', () => {
    const f = sc('F', { our_picks: [null, { champion: 'Gnar' }] })
    expect(plannedActions(f, 'blue').map((a) => [a.champion, a.rank])).toEqual([['Gnar', 2]])
  })
  it('suggestions of players are never an input: the core reads preparation rows only', () => {
    const p = { ...prep({ threats: [{ champion: 'Azir' }] }), suggestions: [{ kind: 'threat', champion: 'Zed' }] } as Prep
    expect((help({ view: view({ step: 12 }), prep: p }).shown[0] as { champions: string[] }).champions).toEqual(['Azir'])
  })
})

// ---------------------------------------------------------------- compositions

const lane = (l: CompLane['lane'], champion: string, o: Partial<CompLane> = {}): CompLane => ({ lane: l, champion, kind: 'flex', links: [], irreplaceable: false, alternatives: [], ...o })
function mkComp(o: Partial<Composition> = {}): Composition {
  return {
    id: 'c1', name: 'Engage Orianna', opponentKey: null, active: true, position: 0,
    champions: [
      lane('TOP', 'Ornn', { irreplaceable: true }),
      lane('JUNGLE', 'Sejuani'),
      lane('MID', 'Orianna', { irreplaceable: true }),
      lane('ADC', 'Jinx', { kind: 'situational', links: ['Braum', 'Alistar'], alternatives: [{ champion: "Kai'Sa", kind: 'situational', links: ['Alistar', 'Nautilus'] }, { champion: 'Ezreal', kind: 'flex', links: [] }] }),
      lane('SUPPORT', 'Braum', { kind: 'situational', alternatives: [{ champion: 'Alistar', kind: 'situational', links: [] }, { champion: 'Nautilus', kind: 'situational', links: [] }] }),
    ],
    priorityBans: [{ champion: 'Azir' }, { champion: 'Zed' }],
    threats: [{ champion: 'Renekton' }],
    ...o,
  }
}
const opts = (e: ReturnType<typeof evalComposition>, l: string) => e.lanes.find((x) => x.lane === l)!.options.map((o) => (o.mention ? `${o.champion}${o.mention.kind === 'with' ? ` avec ${o.mention.partner}` : o.mention.partners.length ? ` si ${o.mention.partners.join('+')}` : ' si'}` : o.champion))

describe('compositions (6.5)', () => {
  const comp = mkComp()
  it('viable while every irreplaceable is available or ours; possible once they are all ours', () => {
    expect(evalComposition(comp, view()).state).toBe('viable')
    expect(evalComposition(comp, view({ ourPicks: ['Ornn'] })).state).toBe('viable')
    expect(evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna'] })).state).toBe('possible')
  })
  it('impossible when an irreplaceable is banned, taken by the enemy, or burned for us', () => {
    for (const o of [{ theirBans: ['Ornn'] }, { ourBans: ['Orianna'] }, { theirPicks: ['Ornn'] }, { burnedUs: new Set(['Orianna']) }]) {
      expect(evalComposition(comp, view(o)).state).toBe('impossible')
    }
  })
  it('a burned irreplaceable that is ours already is not available but is taken: still possible', () => {
    expect(evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna'], burnedUs: new Set(['Ornn']) })).state).toBe('possible')
  })
  it('a non-irreplaceable that becomes unavailable is replaced by an alternative, else the comp is impossible', () => {
    const base = view({ ourPicks: ['Ornn', 'Orianna'] })
    expect(evalComposition(comp, { ...base, theirBans: ['Sejuani'] }).state).toBe('impossible') // no alternative on JUNGLE
    const withAlt = mkComp({ champions: comp.champions.map((l) => (l.lane === 'JUNGLE' ? { ...l, alternatives: [{ champion: 'Vi', kind: 'flex' as const, links: [] }] } : l)) })
    const e = evalComposition(withAlt, { ...base, theirBans: ['Sejuani'] })
    expect(e.state).toBe('possible')
    expect(opts(e, 'JUNGLE')).toEqual(['Vi'])
    expect(e.lanes.find((l) => l.lane === 'JUNGLE')!.onlyAlternative).toBe(true)
  })
  it('example of the spec: Jinx picked → Alistar and Braum « avec Jinx », Nautilus gone', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Jinx'] }))
    expect(opts(e, 'SUPPORT')).toEqual(['Braum avec Jinx', 'Alistar avec Jinx'])
  })
  it('example of the spec: Nautilus picked first → Kai\'Sa « avec Nautilus », Jinx gone (both ways), Ezreal stays', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Nautilus'] }))
    expect(opts(e, 'ADC')).toEqual(["Kai'Sa avec Nautilus", 'Ezreal'])
  })
  it('example of the spec: Ezreal picked → every support stays compatible, no mention; a flex never makes a comp impossible', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Ezreal'] }))
    expect(e.state).toBe('possible')
    expect(opts(e, 'SUPPORT')).toEqual(['Braum', 'Alistar', 'Nautilus'])
  })
  it('waiting picks: « si X » names only the ticked partners, and the partner must still be pickable', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna'] }))
    // nothing placed on the ADC/SUPPORT lanes yet: Jinx waits for Braum or Alistar, Ezreal is flex
    expect(opts(e, 'ADC')).toEqual(['Ezreal', 'Jinx si Braum+Alistar', "Kai'Sa si Alistar+Nautilus"])
    // Alistar and Nautilus banned: Kai'Sa has no partner left, Jinx waits for Braum only
    const e2 = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna'], theirBans: ['Alistar', 'Nautilus'] }))
    expect(opts(e2, 'ADC')).toEqual(['Ezreal', 'Jinx si Braum'])
    // the partner became impossible (banned too): the situational pick is incompatible, only the flex stays
    const e3 = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna'], theirBans: ['Alistar', 'Nautilus', 'Braum'] }))
    expect(opts(e3, 'ADC')).toEqual(['Ezreal'])
  })
  it('a partner on a lane we already filled with something else does not count (lane taken by us)', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Ezreal'] }))
    expect(opts(e, 'ADC')).toEqual([]) // the lane is filled: nothing to propose there
    expect(e.lanes.find((l) => l.lane === 'ADC')!.picked).toBe('Ezreal')
  })
  it('a flex pick of ours on a linked lane makes the situational champion compatible without mention', () => {
    const c = mkComp({ champions: comp.champions.map((l) => (l.lane === 'SUPPORT' ? { ...l, kind: 'flex' as const, alternatives: [] } : l)) })
    // Jinx links Braum (SUPPORT, now flex → the validator would refuse the link; we only check the flex branch of the rules)
    const e = evalComposition({ ...c, champions: c.champions.map((l) => (l.lane === 'ADC' ? { ...l, links: [] } : l)) }, view({ ourPicks: ['Ornn', 'Orianna', 'Braum'] }))
    expect(opts(e, 'ADC')).toContain('Ezreal')
  })
  it('incompatible pair: neither is flex, the lane of one is a linked lane of the other, the pair is not ticked; the link works both ways', () => {
    const all = [
      { champion: 'Jinx', kind: 'situational' as const, links: ['Braum'], lane: 'ADC' as const, irreplaceable: false, alternative: false },
      { champion: 'Braum', kind: 'situational' as const, links: [], lane: 'SUPPORT' as const, irreplaceable: false, alternative: false },
      { champion: 'Nautilus', kind: 'situational' as const, links: [], lane: 'SUPPORT' as const, irreplaceable: false, alternative: true },
      { champion: 'Ezreal', kind: 'flex' as const, links: [], lane: 'ADC' as const, irreplaceable: false, alternative: true },
    ]
    const [jinx, braum, naut, ez] = all
    expect(incompatible(jinx, braum, all)).toBe(false)
    expect(incompatible(braum, jinx, all)).toBe(false)
    expect(incompatible(jinx, naut, all)).toBe(true)
    expect(incompatible(naut, jinx, all)).toBe(true)
    expect(incompatible(ez, naut, all)).toBe(false)
  })
  it('two of our picks that disagree make the comp impossible; a lane left with no compatible champion too', () => {
    expect(evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Jinx', 'Nautilus'] })).state).toBe('impossible')
    // Kai'Sa picked while SUPPORT only has Braum (the case 7 of the spec)
    const only = mkComp({ champions: comp.champions.map((l) => (l.lane === 'SUPPORT' ? { ...l, alternatives: [] } : l)) })
    expect(evalComposition(only, view({ ourPicks: ['Ornn', 'Orianna', "Kai'Sa"] })).state).toBe('impossible')
  })
  it('a champion of the comp picked on another lane than planned still counts, with its links', () => {
    const e = evalComposition(comp, view({ ourPicks: ['Ornn', 'Orianna', 'Jinx'] })) // lane of a pick is the comp lane, whatever the room says
    expect(e.have).toBe(3)
  })
  it('candidateComps: active ones, general or for this opponent, in the coach order', () => {
    const list = [mkComp({ id: 'a', position: 2 }), mkComp({ id: 'b', position: 1, opponentKey: 'kc' }), mkComp({ id: 'c', opponentKey: 'other' }), mkComp({ id: 'd', active: false })]
    expect(candidateComps(list, ['kc']).map((c) => c.id)).toEqual(['b', 'a'])
    expect(candidateComps(list, []).map((c) => c.id)).toEqual(['a'])
  })
  it('ranking: most picked, then fewest lanes resting on an alternative, then the coach order', () => {
    const mk = (id: string, have: number, fragile: number, position: number) => ({ comp: mkComp({ id, position }), state: 'possible' as const, have, lanes: [], fragile, open: [] })
    expect(rankPossible([mk('a', 2, 0, 0), mk('b', 3, 2, 1), mk('c', 3, 1, 2), mk('d', 3, 1, 0)]).map((e) => e.comp.id)).toEqual(['d', 'c', 'b', 'a'])
  })
})

describe('compo bubbles (6.5)', () => {
  const picks = ['Ornn', 'Orianna']
  it('« Bans prioritaires »: phase 1 from the viable comps, in the comp order, minus banned or taken', () => {
    const r = help({ view: view({ step: 2, theirBans: ['Zed'] }), comps: [mkComp()] })
    expect(r.shown[0]).toMatchObject({ id: 'bans', tone: 'comp', champions: ['Azir'] })
    expect(help({ view: view({ step: 2, theirBans: ['Zed', 'Azir'] }), comps: [mkComp()] }).shown).toEqual([])
  })
  it('phase 2 uses only the possible comps; none possible: the still viable ones', () => {
    const viable = mkComp({ id: 'v', priorityBans: [{ champion: 'Zed' }] })
    const possible = mkComp({ id: 'p', priorityBans: [{ champion: 'Azir' }] })
    const v = view({ step: 12, ourPicks: picks })
    // `viable` and `possible` have the same irreplaceables: both possible here → both
    expect((help({ view: v, comps: [viable, possible] }).shown[0] as { champions: string[] }).champions).toEqual(['Zed', 'Azir'])
    // make `viable` not possible: its irreplaceable is only Jax, still free
    const notYet = mkComp({ id: 'v', priorityBans: [{ champion: 'Zed' }], champions: viable.champions.map((l) => (l.lane === 'TOP' ? { ...l, champion: 'Jax' } : l)) })
    expect((help({ view: v, comps: [notYet, possible] }).shown[0] as { champions: string[] }).champions).toEqual(['Azir'])
    expect((help({ view: view({ step: 12 }), comps: [notYet] }).shown[0] as { champions: string[] }).champions).toEqual(['Zed'])
  })
  it('no ban of a comp that became impossible', () => {
    expect(help({ view: view({ step: 2, theirBans: ['Ornn'] }), comps: [mkComp()] }).shown).toEqual([])
  })
  it('the compo bubble appears when a comp becomes possible, in the pick phase, orange, with at most 2 comps shown', () => {
    expect(help({ view: view({ step: 9, ourPicks: ['Ornn'] }), comps: [mkComp()] }).shown).toEqual([])
    const r = help({ view: view({ step: 9, ourPicks: picks }), comps: [mkComp({ id: 'a' }), mkComp({ id: 'b', position: 1 }), mkComp({ id: 'c', position: 2 })] })
    const b = r.shown[0] as { id: string; tone: string; comps: { id: string }[]; shown: number }
    expect(b.id).toBe('comps')
    expect(b.tone).toBe('comp')
    expect(b.shown).toBe(2)
    expect(b.comps.map((c) => c.id)).toEqual(['a', 'b', 'c']) // the third one unfolds inside the bubble
    expect(r.shown).toHaveLength(1) // one compo bubble only, whatever the number of comps
  })
  it('the compatible champions still to take get the orange border; unavailable ones do not appear', () => {
    const r = help({ view: view({ step: 9, ourPicks: picks, theirBans: ['Nautilus'] }), comps: [mkComp()] })
    expect(r.highlights.get('Braum')).toBe('comp')
    expect(r.highlights.get('Ezreal')).toBe('comp')
    expect(r.highlights.has('Nautilus')).toBe(false)
    expect(r.highlights.has('Ornn')).toBe(false) // already ours
  })
  it('gone when the comp becomes impossible or when our five picks are done', () => {
    expect(help({ view: view({ step: 9, ourPicks: picks, theirBans: ['Sejuani'] }), comps: [mkComp()] }).shown.some((b) => b.id === 'comps')).toBe(false)
    expect(help({ view: view({ step: 19, ourPicks: ['Ornn', 'Orianna', 'Sejuani', 'Ezreal', 'Braum'] }), comps: [mkComp()] }).shown.some((b) => b.id === 'comps')).toBe(false)
  })
  it('compos of another opponent or inactive: no bubble', () => {
    const v = view({ step: 9, ourPicks: picks })
    expect(help({ view: v, comps: [mkComp({ opponentKey: 'other' })], opponentKeys: ['kc'] }).shown).toEqual([])
    expect(help({ view: v, comps: [mkComp({ active: false })] }).shown).toEqual([])
  })
  it('« Menaces libres » takes the possible threats of the possible comps in the 2nd ban phase only', () => {
    const p = prep({ threats: [{ champion: 'Azir' }] })
    const phase1 = help({ view: view({ step: 2, ourPicks: picks }), prep: p, comps: [mkComp()] })
    expect((phase1.shown.find((b) => b.id === 'threats') as { champions: string[] }).champions).toEqual(['Azir'])
    const phase2 = help({ view: view({ step: 12, ourPicks: picks }), prep: p, comps: [mkComp()], dismissed: new Set(['bans']) })
    expect((phase2.shown.find((b) => b.id === 'threats') as { champions: string[] }).champions).toEqual(['Azir', 'Renekton'])
  })
})

// ---------------------------------------------------------------- choice of the bubbles

describe('choice, priority, counter and border (6.3 rules 1, 4, 5)', () => {
  const p = prep({ scenarios: [simBlue], threats: [{ champion: 'Azir' }] })
  const pickState = view({ step: 9, theirPicks: ['Azir'], ourPicks: ['Ornn', 'Orianna'] })
  const input = { view: pickState, prep: p, answers: library, comps: [mkComp()] }

  it('never more than 2 bubbles; the rest is counted as « +N aides »', () => {
    const r = help(input)
    expect(r.shown.length).toBeLessThanOrEqual(2)
    expect(r.shown.length + r.pending).toBeGreaterThan(2)
  })
  it('pick phase priority: comp, then plan, then replies, then synergies', () => {
    const r = help(input)
    expect(ids(r)).toEqual(['comps', 'plan:A'])
    expect(r.pending).toBe(2) // replies to Azir and synergies of Orianna
  })
  it('ban phase priority: priority bans, then plan, then free threats', () => {
    const r = help({ view: view({ step: 2 }), prep: p, comps: [mkComp()] })
    expect(ids(r)).toEqual(['bans', 'plan:A'])
    expect(r.pending).toBe(1)
  })
  it('a click on « +N aides » rotates the bubbles', () => {
    const first = ids(help(input))
    const second = ids(help({ ...input, rotation: 2 }))
    expect(second).toEqual(['replies:Azir', 'syn:Orianna'])
    expect(second).not.toEqual(first)
    expect(ids(help({ ...input, rotation: 4 }))).toEqual(first) // a full turn
    expect(ids(help({ ...input, rotation: -1 }))).toEqual(['syn:Orianna', 'comps'])
  })
  it('the « × » hides a bubble for the game: the next candidate takes its place', () => {
    const r = help({ ...input, dismissed: new Set(['comps']) })
    expect(ids(r)).toEqual(['plan:A', 'replies:Azir'])
    expect(r.pending).toBe(1)
  })
  it('« Masquer l\'aide » removes every bubble and every border', () => {
    const r = help({ ...input, hidden: true })
    expect(r.shown).toEqual([])
    expect(r.pending).toBe(0)
    expect(r.highlights.size).toBe(0)
  })
  it('only the champions of the SHOWN bubbles get a border; a champion in two shown bubbles keeps the first one', () => {
    const r = help(input)
    expect(r.highlights.get('Braum')).toBe('comp')
    expect(r.highlights.has('Zed')).toBe(false) // in a pending bubble (replies to Azir)
    // Jinx is in the comp bubble and in the plan bubble (shown after it): the orange border wins
    const both = help({ view: view({ step: 9, theirPicks: [], ourPicks: ['Ornn', 'Orianna'] }), prep: p, comps: [mkComp()] })
    expect(both.highlights.get('Jinx')).toBe('comp')
    // rotate so that the plan comes first: the plan border wins
    expect(help({ view: view({ step: 9, ourPicks: ['Ornn', 'Orianna'] }), prep: p, comps: [mkComp()], rotation: 1 }).highlights.get('Jinx')).toBe('plan')
  })
  it('a champion that is not available never gets a border or a place in a bubble', () => {
    const r = help({ ...input, view: { ...pickState, theirBans: ['Zed', 'Braum'] } })
    expect(r.highlights.has('Zed')).toBe(false)
    expect(r.highlights.has('Braum')).toBe(false)
  })
  it('nothing outside the draft phase: no view, no bubble', () => {
    expect(viewOfSnapshot({ phase: 'grace', game: 1, step: 19, sides: { A: 'blue', B: 'red' }, games: [], unplayable: { A: [], B: [] } })).toBeNull()
  })
  it('fearless: a champion burned for us leaves every bubble, one burned for them leaves the threats', () => {
    const v = view({ step: 12, burnedUs: new Set(['Jinx']), burnedThem: new Set(['Azir']) })
    const r = help({ view: v, prep: prep({ threats: [{ champion: 'Azir' }, { champion: 'Zed' }] }), comps: [] })
    expect((r.shown[0] as { champions: string[] }).champions).toEqual(['Zed'])
    const plan = help({ view: view({ step: 6, burnedUs: new Set(['Ornn']) }), prep: prep({ scenarios: [simBlue] }) })
    expect((plan.shown[0] as { champions: string[] }).champions).toEqual(['Orianna', 'Jinx'])
  })
  it('the phase of a ban step', () => {
    expect([banPhaseOf(0), banPhaseOf(5), banPhaseOf(6), banPhaseOf(12), banPhaseOf(15), banPhaseOf(16)]).toEqual([1, 1, null, 2, 2, null])
  })
})

// ---------------------------------------------------------------- non-leak guards (spec 4.1)

describe('the help never reaches the server (4.1)', () => {
  const src = (f: string) => readFileSync(new URL(`../../web/src/draft/${f}`, import.meta.url), 'utf8')
  const code = (f: string) => src(f).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  it('only a click sends something, and it is a plain hover of the closed protocol', () => {
    for (const f of ['draftHelpCore.ts', 'HelpBubbles.tsx', 'useHelp.ts', 'helpData.ts']) {
      const sends = [...code(f).matchAll(/send\(\{ type: '(\w+)'/g)].map((m) => m[1])
      expect(sends.every((t) => t === 'hover'), f + ': ' + sends.join(',')).toBe(true)
    }
    expect(code('draftHelpCore.ts')).not.toMatch(/WebSocket|fetch\(|\.send\(/)
  })
  it('the suggestions of the players are never read by the room', () => {
    for (const f of ['draftHelpCore.ts', 'HelpBubbles.tsx', 'useHelp.ts', 'helpData.ts']) {
      expect(code(f), f).not.toMatch(/draft_prep_suggestions|listSuggestions|draftPrepSuggestions|PrepSuggestion/)
    }
  })
  it('the rows are read for the holder only, and only active preparations reach the core', () => {
    expect(code('useHelp.ts')).toMatch(/useHelpData\(seriesId, holder/)
    expect(code('helpData.ts')).toMatch(/preps\.filter\(\(p\) => p\.active\)/)
    expect(code('helpData.ts')).toMatch(/if \(!enabled\)/)
  })
  it('the development fixture is never read by a production build', () => {
    expect(code('helpData.ts')).toMatch(/if \(!import\.meta\.env\.DEV\) return null/)
  })
})
