import { describe, expect, it } from 'vitest'
import { pickLabel, type DraftPrep, type DraftPrepInput, type PrepScenario } from '@/lib/draftPrep'
import {
  currentStep, emptyActions, expectedTheirPicks, initialPlan, matchPrepForRoom, newScenario, nextPlanId, planAfterAction,
  planCondition, planDropped, plannedForUs, playStep, prepProblems, setFreeSlot, slotOfStep, slotPickLabel, slotsOf,
  stepOfSlot, stepsFor, suggestionSlot, usedChampions, withMode, withSide, withoutPlan,
} from '@/lib/draftPrepCore'

const prep = (over: Partial<DraftPrep> = {}): DraftPrep => ({
  id: 'p1', groupId: 'g', name: 'Karmine', note: null, position: 0, opponentKey: 'karmine academy', opponentName: 'Karmine Academy',
  eventId: null, active: true, threats: [], scenarios: [], switch: null, legacy: false, updatedBy: null,
  updatedAt: '2026-12-10T10:00:00Z', createdAt: '2026-12-01T10:00:00Z', ...over,
})
const input = (over: Partial<DraftPrepInput> = {}): DraftPrepInput => ({
  name: 'Karmine', note: null, opponentKey: null, opponentName: null, eventId: null, active: true, threats: [], scenarios: [], switch: null, ...over,
})

describe('simulation steps (sequence.ts of lot 1)', () => {
  it('blue: our first action is the first ban, our first pick is step 7', () => {
    const s = stepsFor('blue')
    expect(s).toHaveLength(20)
    expect(s[0]).toMatchObject({ step: 0, kind: 'ban', team: 'us' })
    expect(s[6]).toMatchObject({ kind: 'pick', team: 'us', index: 0 })
    expect(s[7]).toMatchObject({ kind: 'pick', team: 'them', index: 0 })
    expect(s.filter((x) => x.team === 'us' && x.kind === 'pick').map((x) => x.step)).toEqual([6, 9, 10, 17, 18])
  })
  it('red: the same steps with the teams swapped', () => {
    const s = stepsFor('red')
    expect(s[0].team).toBe('them')
    expect(s.filter((x) => x.team === 'us' && x.kind === 'pick').map((x) => x.step)).toEqual([7, 8, 11, 16, 19])
  })
  it('any reads as blue', () => expect(stepsFor('any')).toEqual(stepsFor('blue')))

  it('« Valider » fills the step and the turn moves on, on both sides', () => {
    for (const side of ['blue', 'red'] as const) {
      let s = newScenario('A', 'Plan A', 'simulation', side)
      expect(currentStep(s)).toBe(0)
      s = playStep(s, 0, 'Zed')
      expect(currentStep(s)).toBe(1)
      for (let i = 1; i < 20; i++) s = playStep(s, i, `C${i}`)
      expect(currentStep(s)).toBe(20)
      expect(prepProblems(input({ scenarios: [s] }))).toEqual([])
    }
  })
  it('a champion played again leaves its first step', () => {
    let s = playStep(newScenario('A', 'A', 'simulation', 'blue'), 0, 'Zed')
    s = playStep(s, 6, 'Zed')
    expect(s.actions![0].champion).toBeNull()
    expect(s.actions![6].champion).toBe('Zed')
  })
})

describe('side and mode keep the champions', () => {
  it('our 1st pick stays our 1st pick when the side changes', () => {
    const blue = playStep(playStep(newScenario('A', 'A', 'simulation', 'blue'), 6, 'Orianna'), 7, 'Azir')
    const red = withSide(blue, 'red')
    expect(red.actions![7]).toMatchObject({ team: 'us', champion: 'Orianna' })
    expect(red.actions![6]).toMatchObject({ team: 'them', champion: 'Azir' })
    expect(prepProblems(input({ scenarios: [red] }))).toEqual([])
  })
  it('simulation ⇄ free draft', () => {
    const sim = playStep(playStep(newScenario('A', 'A', 'simulation', 'red'), 1, 'Zed'), 7, 'Ahri')
    const free = withMode(sim, 'free')
    expect(free.actions).toBeUndefined()
    expect(free.our_bans).toEqual(['Zed'])
    expect(free.our_picks).toEqual([{ champion: 'Ahri' }])
    expect(withMode(free, 'simulation').actions![7].champion).toBe('Ahri')
  })
  it('free slots: set, move, lanes kept', () => {
    let s = newScenario('F', 'F', 'free', 'any')
    s = setFreeSlot(s, 'our_picks', 2, 'Ahri')
    expect(s.our_picks).toEqual([null, null, { champion: 'Ahri' }])
    s = setFreeSlot(s, 'their_bans', 0, 'Ahri')
    expect(s.our_picks).toEqual([])
    expect(slotsOf(s).their_bans).toEqual(['Ahri', null, null, null, null])
    expect(usedChampions(s)).toEqual(new Set(['Ahri']))
  })
})

describe('labels B1…B5 / R1…R5', () => {
  it('by side and pick rank', () => {
    expect(pickLabel('blue', 0)).toBe('B1')
    expect(pickLabel('red', 4)).toBe('R5')
    const red = newScenario('A', 'A', 'simulation', 'red')
    expect(slotPickLabel(red, 'us', 0)).toBe('R1')
    expect(slotPickLabel(red, 'them', 1)).toBe('B2')
    expect(slotPickLabel(newScenario('A', 'A', 'free', 'any'), 'us', 2)).toBe('B3')
  })
  it('slot ⇄ step', () => {
    const red = newScenario('A', 'A', 'simulation', 'red')
    expect(stepOfSlot(red, 'our_picks', 0)).toBe(7)
    expect(slotOfStep(red, 9)).toEqual({ list: 'their_picks', index: 1 })
  })
})

describe('checks mirror the validators', () => {
  const A = newScenario('A', 'Plan A', 'simulation', 'blue')
  it('steps out of order', () => {
    const bad: PrepScenario = { ...A, actions: [A.actions![1], A.actions![0], ...A.actions!.slice(2)] }
    expect(prepProblems(input({ scenarios: [bad] }))).toContain('steps')
    const red: PrepScenario = { ...A, side: 'red' }
    expect(prepProblems(input({ scenarios: [red] }))).toContain('steps')
  })
  it('a champion twice', () => {
    const s = { ...A, actions: A.actions!.map((a, i) => (i === 0 || i === 6 ? { ...a, champion: 'Zed' } : a)) }
    expect(prepProblems(input({ scenarios: [s] }))).toContain('championTwice')
  })
  it('a switch towards a missing plan', () => {
    const sw = { at: { team: 'them' as const, kind: 'pick' as const, index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'B' }], otherwise: null }
    expect(prepProblems(input({ scenarios: [A], switch: sw }))).toContain('switchPlan')
    expect(prepProblems(input({ scenarios: [A, newScenario('B', 'Plan B', 'free', 'any')], switch: sw }))).toEqual([])
  })
  it('sizes', () => {
    const nine = [...'ABCDEFGHI'].map((c) => newScenario(c, `Plan ${c}`, 'free', 'any'))
    expect(prepProblems(input({ scenarios: nine }))).toContain('tooManyPlans')
    expect(prepProblems(input({ threats: [...'ABCDEFGHIJK'].map((c) => ({ champion: `C${c}`, priority: 1 as const })) }))).toContain('tooManyThreats')
    expect(prepProblems(input({ scenarios: [{ ...A, name: 'x'.repeat(61) }] }))).toContain('planName')
    expect(prepProblems(input({ name: ' ' }))).toContain('name')
    expect(prepProblems(input({ scenarios: [{ ...newScenario('F', 'F', 'free', 'any'), our_bans: ['A', 'B', 'C', 'D', 'E', 'F'] }] }))).toContain('steps')
  })
  it('removing a plan cleans the switch', () => {
    const sw = { at: { team: 'them' as const, kind: 'pick' as const, index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'A' }, { champion: 'Viego', scenario_id: 'B' }], otherwise: 'C' }
    const three = ['A', 'B', 'C'].map((c) => newScenario(c, c, 'free', 'any'))
    const out = withoutPlan(input({ scenarios: three, switch: sw }), 'C')
    expect(out.switch).toEqual({ ...sw, otherwise: null })
    expect(prepProblems(out)).toEqual([])
    expect(withoutPlan(out, 'B').switch).toBeNull()
  })
  it('next plan id', () => {
    expect(nextPlanId([])).toBe('A')
    expect(nextPlanId([newScenario('A', 'A', 'free', 'any'), newScenario('C', 'C', 'free', 'any')])).toBe('B')
  })
  it('plan condition for the tabs', () => {
    const sw = { at: { team: 'them' as const, kind: 'pick' as const, index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'A' }], otherwise: 'C' }
    expect(planCondition(sw, 'A')).toEqual({ kind: 'case', champions: ['Azir'] })
    expect(planCondition(sw, 'C')).toEqual({ kind: 'otherwise' })
    expect(planCondition(sw, 'B')).toBeNull()
  })
  it('a pick suggestion finds its slot in both modes', () => {
    const p = prep({ scenarios: [newScenario('A', 'A', 'simulation', 'red'), newScenario('B', 'B', 'free', 'any')] })
    expect(suggestionSlot(p, { scenario_id: 'A', step: 7 })).toEqual({ scenarioId: 'A', list: 'our_picks', index: 0 })
    expect(suggestionSlot(p, { scenario_id: 'B', list: 'their_bans', index: 3 })).toEqual({ scenarioId: 'B', list: 'their_bans', index: 3 })
    expect(suggestionSlot(p, { scenario_id: 'Z', step: 1 })).toBeNull()
  })
})

describe('lot 8: the room', () => {
  const ev = 'e1'
  const a = prep({ id: 'a', eventId: ev, updatedAt: '2026-12-10T10:00:00Z' })
  const b = prep({ id: 'b', eventId: ev, updatedAt: '2026-12-11T10:00:00Z' })
  const off = prep({ id: 'off', eventId: ev, active: false, updatedAt: '2026-12-12T10:00:00Z' })
  const byName = prep({ id: 'n', opponentKey: 'rivals fc' })

  it('by the event first, the most recent wins, inactive never', () => {
    const m = matchPrepForRoom([a, b, off, byName], { eventId: ev, teamBKey: 'rivals fc' })
    expect(m?.level).toBe('event')
    expect(m?.chosen.id).toBe('b')
    expect(m?.candidates.map((p) => p.id)).toEqual(['b', 'a'])
  })
  it('the local choice of the selector, if it is a candidate', () => {
    expect(matchPrepForRoom([a, b], { eventId: ev }, 'a')?.chosen.id).toBe('a')
    expect(matchPrepForRoom([a, b], { eventId: ev }, 'zzz')?.chosen.id).toBe('b')
  })
  it('ties on the date are broken by position', () => {
    const x = prep({ id: 'x', eventId: ev, position: 3 }), y = prep({ id: 'y', eventId: ev, position: 1 })
    expect(matchPrepForRoom([x, y], { eventId: ev })?.chosen.id).toBe('y')
  })
  it('then the event opponent, then team B, else nothing', () => {
    expect(matchPrepForRoom([byName], { eventId: 'other', eventOpponentKey: 'rivals fc' })?.level).toBe('eventOpponent')
    expect(matchPrepForRoom([byName], { teamBKey: 'rivals fc' })?.level).toBe('teamB')
    expect(matchPrepForRoom([byName, off], { teamBKey: 'nobody', eventId: ev })).toBeNull()
  })

  const A = { ...playStep(newScenario('A', 'Plan A', 'simulation', 'blue'), 6, 'Orianna'), side: 'blue' as const }
  const B = { ...newScenario('B', 'Plan B', 'free', 'red'), our_picks: [{ champion: 'Sylas' }] }
  const C = { ...newScenario('C', 'Plan C', 'free', 'any'), our_picks: [{ champion: 'Taliyah' }], their_picks: [{ champion: 'Azir' }] }
  const sw = { at: { team: 'them' as const, kind: 'pick' as const, index: 2 }, cases: [{ champion: 'Azir', scenario_id: 'A' }, { champion: 'Viego', scenario_id: 'B' }], otherwise: 'C' }
  const p = prep({ scenarios: [A, B, C], switch: sw })

  it('initial plan by side', () => {
    expect(initialPlan(p, 'blue')?.id).toBe('A')
    expect(initialPlan(p, 'red')?.id).toBe('B')
    expect(initialPlan(prep({ scenarios: [A] }), 'red')).toBeNull()
  })
  it('automatic switch at their pick 2, the « other » branch, other actions keep the manual choice', () => {
    expect(planAfterAction(p, 'C', { team: 'them', kind: 'pick', index: 2, champion: 'Viego' })).toBe('B')
    expect(planAfterAction(p, 'A', { team: 'them', kind: 'pick', index: 2, champion: 'Ahri' })).toBe('C')
    expect(planAfterAction(p, 'B', { team: 'them', kind: 'pick', index: 1, champion: 'Azir' })).toBe('B')
    expect(planAfterAction(p, 'B', { team: 'us', kind: 'pick', index: 2, champion: 'Azir' })).toBe('B')
  })
  it('planned for us, dropped plan, expected picks', () => {
    expect(plannedForUs(A, 'pick', new Set())).toEqual(['Orianna'])
    expect(plannedForUs(A, 'pick', new Set(), 7)).toEqual([])
    expect(planDropped(A, new Set(['Orianna']))).toBe(true)
    expect(plannedForUs(C, 'pick', new Set())).toEqual(['Taliyah'])
    expect(expectedTheirPicks(C)).toEqual(['Azir'])
    expect(emptyActions('red')[0].team).toBe('them')
  })
})

describe('a preparation is always optional (decision 11/12)', () => {
  it('a quick one with a free opponent name and a few threats, no plan, no event, no scouting, is valid', () => {
    expect(prepProblems(input({ opponentName: 'Les Voisins', opponentKey: 'les voisins', threats: [{ champion: 'Azir', priority: 1 }, { champion: 'Viego', priority: 2 }] }))).toEqual([])
  })
  it('the room gets « no preparation », never an error, when nothing matches or nothing exists', () => {
    expect(matchPrepForRoom([], {})).toBeNull()
    expect(matchPrepForRoom([], { eventId: null, eventOpponentKey: null, teamBKey: null })).toBeNull()
    expect(matchPrepForRoom([prep({ scenarios: [] })], { teamBKey: 'nobody' })).toBeNull()
    expect(initialPlan(prep({ scenarios: [] }), 'blue')).toBeNull()
  })
})
