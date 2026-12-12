import { describe, expect, it } from 'vitest'
import {
  currentByCriterion, defaultTeamGrid, gridProblems, labelOf, laneGrid, laneOf, latestNote, monthlyHistory, newCriterionKey, newFamilyKey,
  roundSummary, roundsAsEvaluations, summarizeGrid, summarizeTrial, workOn, type EvalRound, type TeamGrid,
} from '../../src/lib/teamEval'
import { gridFor } from '../../src/lib/tryoutsGrid'
import type { TrialEvaluation } from '../../src/lib/trials'

const ev = (criterion: string, score: number, by: string | null, at: string): TrialEvaluation => ({ id: `${criterion}${by}${at}`, candidateId: 'c', criterion, score, note: null, createdBy: by, createdAt: at })
const round = (id: string, by: string | null, at: string, scores: Array<[string, number, string?]>, visible = true): EvalRound =>
  ({ id, groupId: 'g', playerId: 'p', lane: 'ADC', visible, note: null, createdBy: by, createdAt: at, scores: scores.map(([criterion, score, note]) => ({ criterion, score, note: note ?? null })) })

describe('defaultTeamGrid', () => {
  it('is the built-in grid with the same keys, the lanes keep their own labels', () => {
    const g = defaultTeamGrid()
    expect(g.custom).toBe(false)
    expect(g.families.map((f) => f.key)).toEqual(['technical', 'tactical', 'mental', 'communication'])
    expect(g.criteria).toHaveLength(14)
    for (const lane of ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const) {
      expect(laneGrid(g, lane).criteria.map((c) => [c.key, c.label])).toEqual(gridFor(lane).map((c) => [c.key, c.label]))
    }
  })
})

describe('laneGrid on a custom grid', () => {
  const g: TeamGrid = {
    custom: true,
    families: [{ key: 'tactical', label: 'Macro', position: 1, archived: false }, { key: 'technical', label: 'Méca', position: 0, archived: false }, { key: 'f_old', label: 'Old', position: 2, archived: true }],
    criteria: [
      { key: 'tactical.tempo', family: 'tactical', label: 'Tempo', laneLabels: { JUNGLE: 'Objective setup' }, lanes: null, position: 0, archived: false },
      { key: 'technical.smite', family: 'technical', label: 'Smite', laneLabels: null, lanes: ['JUNGLE'], position: 0, archived: false },
      { key: 'technical.mechanics', family: 'technical', label: 'Mechanics', laneLabels: null, lanes: null, position: 1, archived: false },
      { key: 'technical.gone', family: 'technical', label: 'Retiré', laneLabels: null, lanes: null, position: 2, archived: true },
      { key: 'f_old.x', family: 'f_old', label: 'In an archived family', laneLabels: null, lanes: null, position: 0, archived: false },
    ],
  }
  it('orders families and criteria, keeps the lane\'s labels and criteria, leaves the archived out', () => {
    expect(laneGrid(g, 'JUNGLE').criteria.map((c) => c.label)).toEqual(['Smite', 'Mechanics', 'Objective setup'])
    expect(laneGrid(g, 'MID').criteria.map((c) => c.key)).toEqual(['technical.mechanics', 'tactical.tempo'])
    expect(laneGrid(g, 'MID').families.map((f) => f.label)).toEqual(['Méca', 'Macro'])
  })
  it('an archived criterion keeps its label for the history', () => {
    expect(labelOf(g, 'technical.gone')).toBe('Retiré')
    expect(labelOf(g, 'tactical.tempo', 'JUNGLE')).toBe('Objective setup')
    expect(labelOf(g, 'free text')).toBe('free text')
  })
  it('summarizeTrial: families of the group\'s grid, free criteria = keys outside the grid', () => {
    const s = summarizeTrial([ev('technical.mechanics', 4, 'a', '2026-12-01'), ev('tactical.tempo', 2, 'a', '2026-12-01'), ev('Disponibilité', 3, 'a', '2026-12-01')], g, 'MID')
    expect(s.families).toEqual([{ key: 'technical', label: 'Méca', value: 4 }, { key: 'tactical', label: 'Macro', value: 2 }])
    expect(s.overall).toBe(3)
    expect(s.weakest).toMatchObject({ key: 'tactical.tempo', score: 2 })
    expect(s.free.map((e) => e.criterion)).toEqual(['Disponibilité'])
    expect(s.rated).toBe(2)
  })
})

describe('staff average and history', () => {
  const evals = roundsAsEvaluations([
    round('r1', 'a', '2026-10-10T10:00:00Z', [['technical.mechanics', 2]]),
    round('r2', 'a', '2026-11-20T10:00:00Z', [['technical.mechanics', 4]]),
    round('r3', 'b', '2026-12-05T10:00:00Z', [['technical.mechanics', 5, 'Bon spacing']]),
  ])
  it('current: each author\'s latest score, averaged', () => {
    expect(currentByCriterion(evals).get('technical.mechanics')).toBe(4.5)
  })
  it('the months before: the average as it stood at the end of each month', () => {
    const h = monthlyHistory(evals, Date.UTC(2026, 11, 12), 2)
    expect(h.map((m) => m.month)).toEqual(['2026-10', '2026-11'])
    expect(h[0].values?.get('technical.mechanics')).toBe(2)
    expect(h[1].values?.get('technical.mechanics')).toBe(4)
    expect(monthlyHistory(evals, Date.UTC(2026, 9, 2), 1)[0].values).toBeNull()
  })
  it('the player\'s anonymous view: each round counts as its own voice', () => {
    const anon = roundsAsEvaluations([round('x', null, '2026-12-01', [['technical.mechanics', 2]]), round('y', null, '2026-12-02', [['technical.mechanics', 4]])])
    expect(currentByCriterion(anon).get('technical.mechanics')).toBe(3)
  })
  it('workOn: the lowest criteria; latestNote: the newest staff word', () => {
    const g = laneGrid(defaultTeamGrid(), 'ADC')
    const values = new Map([['technical.mechanics', 4], ['tactical.vision', 2], ['mental.low', 2], ['communication.flow', 3]])
    expect(workOn(values, g).map((w) => w.key)).toEqual(['tactical.vision', 'mental.low', 'communication.flow'])
    expect(summarizeGrid(values, g).byFamily.get('technical')).toBe(4)
    expect(latestNote([round('r1', 'a', '2026-11-01', [['technical.mechanics', 3, 'vieux']]), round('r2', 'a', '2026-12-01', [['technical.mechanics', 4, 'récent']])], 'technical.mechanics')).toBe('récent')
  })
  it('roundSummary: mean and lowest criterion', () => {
    expect(roundSummary(round('r', 'a', '2026-12-01', [['a.b', 2], ['a.c', 4]]))).toEqual({ mean: 3, lowest: 'a.b' })
  })
})

describe('grid editing', () => {
  it('new keys match the server\'s format and stay unique', () => {
    const used = new Set(['tactical.prise_d_initiative'])
    const k = newCriterionKey('tactical', 'Prise d’initiative', used)
    expect(k).toMatch(/^[a-z][a-z0-9_]{1,31}\.[a-z0-9_]{1,32}$/)
    expect(k).not.toBe('tactical.prise_d_initiative')
    expect(newFamilyKey('Vision & macro', new Set())).toMatch(/^[a-z][a-z0-9_]{1,31}$/)
  })
  it('gridProblems: empty labels, caps, no criterion', () => {
    const g = defaultTeamGrid()
    expect(gridProblems(g)).toEqual([])
    expect(gridProblems({ ...g, criteria: g.criteria.map((c, i) => (i ? c : { ...c, label: ' ' })) })).toContain('emptyLabel')
    expect(gridProblems({ ...g, criteria: g.criteria.map((c) => ({ ...c, archived: true })) })).toContain('noCriterion')
  })
  it('laneOf reads match roles', () => {
    expect([laneOf('BOTTOM'), laneOf('UTILITY'), laneOf('mid'), laneOf('JUNGLE'), laneOf(null)]).toEqual(['ADC', 'SUPPORT', 'MID', 'JUNGLE', null])
  })
})
