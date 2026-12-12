import { describe, expect, it } from 'vitest'
import { criterionLabel, gridFor, summarize } from '@/lib/tryoutsGrid'
import type { TrialEvaluation } from '@/lib/trials'

const ev = (criterion: string, score: number, createdAt = '2026-12-01T10:00:00Z'): TrialEvaluation =>
  ({ id: criterion + createdAt, candidateId: 'c', criterion, score, note: null, createdBy: null, createdAt })

describe('tryouts grid', () => {
  it('has fourteen criteria per lane in four families, with the lane label', () => {
    for (const r of ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const) {
      expect(gridFor(r)).toHaveLength(14)
      expect(gridFor(r).filter((g) => g.family === 'communication').map((g) => g.label)).toEqual(['Connaissance théorique', 'Communication des connaissances in game', "Flux d'informations (infos utiles / clarté / débit)", "Prise vocale d'initiative / shotcalling"])
      // 12/12: shotcalling and communication live only in the Communication family
      expect(gridFor(r).filter((g) => g.family !== 'communication' && /shotcalling|communication/i.test(g.label))).toEqual([])
    }
    expect(gridFor(null)[0].label).toBe('Mechanics (spacing, reaction time)')
    expect(criterionLabel('technical.abilities', 'JUNGLE')).toBe('Smite & objective control')
    expect(criterionLabel('Macro', 'JUNGLE')).toBe('Macro')
  })
  it('averages by family and overall, the latest note replacing an earlier one, a free criterion left out', () => {
    const s = summarize([ev('technical.mechanics', 2, '2026-12-01T09:00:00Z'), ev('technical.mechanics', 4), ev('technical.abilities', 3), ev('tactical.tempo', 5), ev('mental.focus', 3), ev('Macro', 1)])
    expect(s.byFamily).toEqual({ technical: 3.5, tactical: 5, mental: 3, communication: null })
    expect(s.overall).toBe(3.8)
    expect(s.weakest).toEqual({ key: 'technical.abilities', score: 3 })
    expect(s.free).toHaveLength(1)
    expect(s.rated).toBe(4)
  })
  it('has no average without a rating', () => {
    expect(summarize([]).overall).toBeNull()
  })
})

describe('tryouts grid, several staff members', () => {
  const by = (author: string, criterion: string, score: number, at = '2026-12-01T10:00:00Z') => ({ ...ev(criterion, score, at), id: author + criterion + at, createdBy: author })
  it('averages the whole staff, each member counting once with their latest score', () => {
    const s = summarize([by('a', 'technical.mechanics', 2, '2026-11-01T10:00:00Z'), by('a', 'technical.mechanics', 4), by('b', 'technical.mechanics', 2)])
    expect(s.byFamily.technical).toBe(3)
  })
  it('starts from my own scores and lists the others for the tooltip', async () => {
    const { mineByCriterion, othersOn } = await import('@/lib/tryoutsGrid')
    const evals = [by('a', 'mental.focus', 3), by('b', 'mental.focus', 5)]
    expect(mineByCriterion(evals, 'b').get('mental.focus')?.score).toBe(5)
    expect(mineByCriterion(evals, 'c').size).toBe(0)
    expect(othersOn(evals, 'mental.focus', 'b').map((e) => e.score)).toEqual([3])
  })
})
