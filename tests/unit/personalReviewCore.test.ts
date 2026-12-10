import { describe, it, expect } from 'vitest'
import {
  assessTargets, autoSessionGoals, canFinish, emptyContent, mergedAssessment, prefillAssessment, ENGINE_MEASURED_FUNDAMENTALS, familyIndex, kpiIdsOf, labelIndex, lpSinceLastReview,
  normalizeText, nuanceHints, parseContent, planDeadline, planPhase, serializeContent, stepIssues, suggestFundamentals,
  SUGGESTION_RULES, workPoints, type FactGroup, type PersonalReviewContent,
} from '../../src/lib/personalReviewCore'
import { FUNDAMENTALS } from '../../src/lib/constants/fundamentals'
import { FUNDAMENTALS_FR } from '../../src/lib/constants/fundamentals.fr'
import { PROBLEMS } from '../../electron/main/assistant/problems'

const familyOf = familyIndex(FUNDAMENTALS)
const labels = labelIndex(FUNDAMENTALS_FR, FUNDAMENTALS)
const top = (text: string, heading = '') => suggestFundamentals(text, { heading, familyOf, labels }).map((s) => s.fundamentalId)

describe('personal review: engine suggestions', () => {
  it('every rule points at real fundamentals and KPIs of that fundamental', () => {
    for (const rule of SUGGESTION_RULES) {
      for (const link of rule.links) {
        const kpis = kpiIdsOf(FUNDAMENTALS, link.f)
        expect(kpis.length, link.f).toBeGreaterThan(0)
        for (const k of link.kpis) expect(kpis, `${link.f}/${k}`).toContain(k)
      }
    }
  })

  it('the French and English lists have the same fundamentals and KPIs', () => {
    const shape = (c: typeof FUNDAMENTALS) => c.flatMap((x) => x.fundamentals.map((f) => `${f.id}:${kpiIdsOf(c, f.id).join(',')}`))
    expect(shape(FUNDAMENTALS_FR)).toEqual(shape(FUNDAMENTALS))
  })

  it('reads the user’s own example (laning phase)', () => {
    expect(top('Je meurs beaucoup en lane', 'LANING PHASE')).toEqual(expect.arrayContaining(['trades', 'aggression_calibration', 'tempo']))
    expect(top('trading pattern approximatif', 'LANING PHASE')[0]).toBe('trades')
    expect(suggestFundamentals('trading pattern approximatif', { familyOf })[0].kpiIds).toContain('trade_pattern')
    expect(top('meurs principalement de ganks', 'LANING PHASE')[0]).toBe('jungle_tracking')
    expect(top('wave management approximatif', 'LANING PHASE')[0]).toBe('wave_management')
  })

  it('reads the user’s own example (lack of impact)', () => {
    const heading = 'TRÈS GROS MANQUE D’IMPACT DEPUIS LE FALL DOWN'
    expect(top('tempo approximative (souvent late aux objectifs)', heading)[0]).toBe('tempo')
    const assignment = top('lane assignment approximatif (mal à définir quand je dois être là first ou pressure side, je TP trop late avant le fight)', heading)
    expect(assignment[0]).toBe('lane_assignment')
    expect(assignment).toContain('summoner_spells')
    const waves = suggestFundamentals('je rate pas mal de waves (je pourrais optimiser mes gold / xp provenant des waves)', { heading, familyOf })
    expect(waves[0].fundamentalId).toBe('csing_pathing')
    expect(waves[0].kpiIds).toContain('wave_catch_rate')
  })

  it('the heading leans toward its family, a weak self-assessment nudges up', () => {
    const plain = suggestFundamentals('je meurs', { familyOf })
    const laning = suggestFundamentals('je meurs', { familyOf, heading: 'Laning phase' })
    const s = (list: typeof plain, id: string) => list.find((x) => x.fundamentalId === id)?.score ?? 0
    expect(s(laning, 'trades')).toBe(s(plain, 'trades') + 1)
    const assessed = suggestFundamentals('je meurs', { familyOf, assessment: { positioning: 1 } })
    expect(s(assessed, 'positioning')).toBe(s(plain, 'positioning') + 0.5)
  })

  it('nothing recognised: no suggestion, and words inside other words do not match', () => {
    expect(top('je joue avec mes amis le soir')).toEqual([])
    expect(top('c’est intéressant, il fallait voir')).toEqual([])
    expect(normalizeText('Meurs de GANKS !')).toBe(' meurs de ganks ')
  })

  it('a fact that names a fundamental scores it higher', () => {
    const named = suggestFundamentals('mon tempo est approximatif', { familyOf, labels }).find((x) => x.fundamentalId === 'tempo')
    const plain = suggestFundamentals('mon tempo est approximatif', { familyOf }).find((x) => x.fundamentalId === 'tempo')
    expect(named!.score).toBe(plain!.score + 2)
    expect(top('ma gestion des waves')).toContain('wave_management')
  })

  it('suggestions are capped (4 by default)', () => {
    expect(suggestFundamentals('je meurs de ganks en lane, trades, waves, tempo, objectifs, vision, tp, teamfight', { familyOf }).length).toBe(4)
  })

  it('the engine-measured fundamentals are the ones problems.ts measures', () => {
    const measured = PROBLEMS.filter((p) => p.driverMetric && p.fundamentalId).map((p) => p.fundamentalId)
    for (const f of ENGINE_MEASURED_FUNDAMENTALS) expect(measured).toContain(f)
  })
})

describe('personal review: LP since the last review', () => {
  const r = (ladder: number, wins: number, losses: number, at = 1) => ({ ladder, wins, losses, at })
  it('from the previous review', () => {
    expect(lpSinceLastReview(r(1200, 50, 40, 10), r(1000, 10, 10), r(1137, 60, 52))).toEqual({ delta: -63, from: 'review', since: 10, games: 22, wins: 10, losses: 12 })
  })
  it('first review: from the season’s first reading', () => {
    expect(lpSinceLastReview(null, r(1000, 10, 10, 5), r(1180, 30, 20))).toMatchObject({ delta: 180, from: 'season', since: 5, games: 30 })
  })
  it('unknown ends, and counters reset by a new season', () => {
    expect(lpSinceLastReview(null, null, r(1000, 1, 1)).delta).toBeNull()
    expect(lpSinceLastReview(r(1000, 1, 1), null, null)).toMatchObject({ delta: null, from: 'review' })
    expect(lpSinceLastReview(r(1000, 80, 70), null, r(900, 3, 4))).toMatchObject({ delta: -100, games: null })
  })
})

describe('personal review: retrospective nuance', () => {
  it('asks for both sides, never only « not my fault »', () => {
    expect(nuanceHints({ wentWell: '', costMe: '', outsideControl: '' })).toEqual([])
    expect(nuanceHints({ wentWell: '', costMe: '', outsideControl: 'mes mates int' })).toEqual(['onlyOutside'])
    expect(nuanceHints({ wentWell: '', costMe: 'je meurs en lane', outsideControl: '' })).toEqual(['addWentWell'])
    expect(nuanceHints({ wentWell: 'bon farm', costMe: '', outsideControl: '' })).toEqual(['addCostMe'])
    expect(nuanceHints({ wentWell: 'bon farm', costMe: 'je meurs en lane', outsideControl: '' })).toEqual([])
  })
})

function sample(): PersonalReviewContent {
  return {
    retrospective: { wentWell: 'farm', costMe: 'morts en lane', outsideControl: '' },
    groups: [{ id: 'g1', title: 'LANING PHASE', facts: [
      { id: 'f1', text: 'meurs principalement de ganks', fundamentalIds: ['jungle_tracking', 'vision_setup'] },
      { id: 'f2', text: 'trading pattern approximatif', fundamentalIds: ['trades'] },
      { id: 'f3', text: 'je meurs beaucoup', fundamentalIds: ['jungle_tracking'] },
    ] }],
    assessment: { jungle_tracking: 3, vision_setup: 5, trades: 4 },
    focus: [
      { id: 'k1', fundamentalId: 'jungle_tracking', kpiId: 'jungler_prediction', text: null, judge: 'self' },
      { id: 'k2', fundamentalId: 'trades', kpiId: 'trade_pattern', text: null, judge: 'ascend' },
      { id: 'k3', fundamentalId: 'prefight_positioning', kpiId: null, text: 'Comment aborder un teamfight', judge: 'coach' },
    ],
    plan: [
      { id: 'p1', fundamentalId: 'jungle_tracking', kpiIds: ['jungler_prediction'], focusIds: [], startOn: '2026-12-10', weeks: 2, note: '' },
      { id: 'p2', fundamentalId: 'prefight_positioning', kpiIds: [], focusIds: ['k3'], startOn: '2026-12-24', weeks: 3, note: '' },
    ],
  }
}

describe('personal review: work points', () => {
  it('only the player’s links count, most linked first', () => {
    const groups: FactGroup[] = sample().groups
    const points = workPoints(groups, (f, g) => suggestFundamentals(f.text, { heading: g.title, familyOf }))
    expect(points.map((p) => p.fundamentalId)).toEqual(['jungle_tracking', 'trades', 'vision_setup'])
    expect(points[0].factIds).toEqual(['f1', 'f3'])
    expect(points[0].kpiIds[0]).toBe('jungler_prediction')
    expect(points.find((p) => p.fundamentalId === 'trades')?.kpiIds).toContain('trade_pattern')
  })
})

describe('personal review: plan and steps', () => {
  it('deadline and phase', () => {
    expect(planDeadline('2026-12-10', 2)).toBe('2026-12-23')
    expect(planDeadline('2026-12-28', 1)).toBe('2027-01-03')
    expect(planDeadline('', 2)).toBe('')
    const p = { startOn: '2026-12-10', weeks: 2 }
    expect(planPhase(p, '2026-12-09')).toBe('upcoming')
    expect(planPhase(p, '2026-12-23')).toBe('current')
    expect(planPhase(p, '2026-12-24')).toBe('past')
  })

  it('each step says what blocks it; finishing needs all five', () => {
    const empty = emptyContent()
    expect(stepIssues('retro', empty)).toEqual(['retroEmpty'])
    expect(stepIssues('facts', empty)).toEqual(['noFact'])
    expect(stepIssues('points', empty)).toEqual(['noLink'])
    expect(stepIssues('focus', empty)).toEqual(['noFocus'])
    expect(stepIssues('plan', empty)).toEqual(['noPlan'])
    expect(stepIssues('assess', empty)).toEqual(['noLink'])
    const unscored = sample(); unscored.assessment = { jungle_tracking: 3 }
    expect(stepIssues('assess', unscored)).toEqual(['notAssessed'])
    expect(canFinish(sample())).toBe(true)
    const noStart = sample(); noStart.plan[0].startOn = ''
    expect(stepIssues('plan', noStart)).toEqual(['noStart'])
  })

  it('storage round-trip drops bad entries and caps lengths', () => {
    const row = serializeContent(sample())
    expect(parseContent(row)).toEqual(sample())
    const bad = parseContent({
      retrospective: '{"wentWell": 3}',
      facts: JSON.stringify([{ id: 'ok', title: 'x', facts: [{ id: 'f', text: 'a'.repeat(999), fundamentalIds: ['tempo', 'tempo', 'bad id!'] }] }, { id: 'no id!' }]),
      focus: JSON.stringify([{ id: 'a', kpiId: null, text: '  ' }, { id: 'b', fundamentalId: 'tempo', kpiId: 'reset_timing', judge: 'weird' }]),
      plan: 'not json',
    })
    expect(bad.retrospective.wentWell).toBe('')
    expect(bad.groups).toHaveLength(1)
    expect(bad.groups[0].facts[0].text).toHaveLength(300)
    expect(bad.groups[0].facts[0].fundamentalIds).toEqual(['tempo'])
    expect(bad.focus).toEqual([{ id: 'b', fundamentalId: 'tempo', kpiId: 'reset_timing', text: null, judge: 'self' }])
    expect(bad.plan).toEqual([])
  })
})

describe('personal review: goals of an automatic session', () => {
  it('the plan items running today, with their KPIs', () => {
    expect(autoSessionGoals(sample(), '2026-12-15')).toEqual({ objectiveIds: ['jungle_tracking'], selectedKpiIds: ['jungler_prediction'], customObjectives: [] })
  })
  it('a free KPI judged by a coach becomes a written objective tied to its fundamental', () => {
    expect(autoSessionGoals(sample(), '2026-12-26')).toEqual({
      objectiveIds: ['prefight_positioning'], selectedKpiIds: [],
      customObjectives: [{ id: 'pr-k3', text: 'Comment aborder un teamfight', source: 'player', fundamentalIds: ['prefight_positioning'] }],
    })
  })
  it('before the plan starts: the first items to come; after it ended: the whole plan', () => {
    expect(autoSessionGoals(sample(), '2026-12-01')?.objectiveIds).toEqual(['jungle_tracking'])
    expect(autoSessionGoals(sample(), '2027-02-01')?.objectiveIds).toEqual(['jungle_tracking', 'prefight_positioning'])
  })
  it('no plan: the focus; nothing at all: null', () => {
    const c = sample(); c.plan = []
    expect(autoSessionGoals(c, '2026-12-15')).toMatchObject({ objectiveIds: ['jungle_tracking', 'trades', 'prefight_positioning'], selectedKpiIds: ['jungler_prediction', 'trade_pattern'] })
    expect(autoSessionGoals(emptyContent(), '2026-12-15')).toBeNull()
  })
})

describe('personal review: « Où en es-tu ? »', () => {
  it('re-scores only the linked fundamentals, most linked first, 6 at most', () => {
    expect(assessTargets(sample().groups)).toEqual(['jungle_tracking', 'trades', 'vision_setup'])
    const many: FactGroup[] = [{ id: 'g', title: '', facts: [{ id: 'f', text: 'x', fundamentalIds: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'] }, { id: 'h', text: 'y', fundamentalIds: ['a7', 'a6'] }] }]
    expect(assessTargets(many)).toEqual(['a6', 'a1', 'a2', 'a3', 'a4', 'a5'])
    // A fact with no text does not count.
    expect(assessTargets([{ id: 'g', title: '', facts: [{ id: 'f', text: ' ', fundamentalIds: ['tempo'] }] }])).toEqual([])
  })
  it('at least 3: under 3 linked, the fundamentals already scored here, then the suggestions', () => {
    const one: FactGroup[] = [{ id: 'g', title: '', facts: [{ id: 'f', text: 'x', fundamentalIds: ['tempo'] }] }]
    expect(assessTargets(one, ['trades', 'tempo', 'vision_control', 'wave_management'])).toEqual(['tempo', 'trades', 'vision_control'])
    expect(assessTargets(one, ['trades', 'vision_control'], { csing_pathing: 5 })).toEqual(['tempo', 'csing_pathing', 'trades'])
    const c = emptyContent(); c.groups = one; c.assessment = { tempo: 4 }
    expect(stepIssues('assess', c)).toEqual(['tooFewAssessed'])
    c.assessment = { tempo: 4, trades: 5, vision_control: 6 }
    expect(stepIssues('assess', c)).toEqual([])
  })
  it('pre-fills from the stats, else the last assessment; a score already given stays', () => {
    expect(prefillAssessment(['a', 'b', 'c', 'd'], { a: 9 }, { a: 2, b: 6.6 }, { b: 3, c: 4 })).toEqual({ a: 9, b: 7, c: 4 })
  })
  it('the stored assessment stays complete: the last one with the re-scored fundamentals', () => {
    expect(mergedAssessment({ tempo: 5, trades: 6 }, { trades: 3, jungle_tracking: 4 })).toEqual({ tempo: 5, trades: 3, jungle_tracking: 4 })
  })
  it('scores are kept within 1-10 and 6 fundamentals when read back', () => {
    const c = parseContent({ assessment: JSON.stringify({ a: 0, b: 14, c: 5.4, 'bad id!': 3, d: 'x', e: 1, f: 2, g: 3, h: 4 }) })
    expect(c.assessment).toEqual({ a: 1, b: 10, c: 5, e: 1, f: 2, g: 3 })
  })
})
