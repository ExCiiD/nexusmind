/**
 * 05/12 review (docs/moteur/RAPPORT_REVUE_MOTEUR_05-12.md § 3.2): in the prio tallies « sure » is the proven reading
 * only. « Probable » agreed with the minimap 24 times out of 46: it counts as ours, as an estimate.
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { OBJECTIVE_RULES_SPEC, objectiveRules } from '../../src/lib/microReview/objectiveRules'
import { ruleCountsOf, type PrioTally } from '../../src/lib/objectiveRuleFigures'

/** Every prio tally found in the counts, summed. */
function tallies(v: unknown, out = { ours: 0, oursProven: 0 }): { ours: number; oursProven: number } {
  if (!v || typeof v !== 'object') return out
  const t = v as Partial<PrioTally>
  if (typeof t.ours === 'number' && typeof t.oursProven === 'number') { out.ours += t.ours; out.oursProven += t.oursProven; return out }
  for (const x of Object.values(v as Record<string, unknown>)) tallies(x, out)
  return out
}

describe('prio tallies: « sure » = proven only', () => {
  const block = objectiveRules((fixture as any).match, (fixture as any).timeline, 100)!
  const withProof = (proof: 'proven' | 'probable' | 'suggested') => ({
    ...block,
    objectives: block.objectives.map((o) => ({
      ...o, refSec: Math.min(o.refSec, OBJECTIVE_RULES_SPEC.prio.untilSec), window: o.window ?? ([o.refSec - 60, o.refSec] as [number, number]),
      mid: { ...o.mid, state: 'ours' as const, proof, signal: 'L7' as const }, sideLane: { ...o.sideLane, state: 'ours' as const, proof, signal: 'L7' as const },
    })),
  })
  it('a proven prio counts as ours and as sure', () => {
    const t = tallies(ruleCountsOf(withProof('proven'), null))
    expect(t.ours).toBeGreaterThan(0)
    expect(t.oursProven).toBe(t.ours)
  })
  it('a probable or suggested prio counts as ours, never as sure', () => {
    for (const proof of ['probable', 'suggested'] as const) {
      const t = tallies(ruleCountsOf(withProof(proof), null))
      expect(t.ours).toBeGreaterThan(0)
      expect(t.oursProven).toBe(0)
    }
  })
})
