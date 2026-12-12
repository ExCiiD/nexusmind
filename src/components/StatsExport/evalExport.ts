/**
 * Export des stats › Évaluation: the eval figures of the screen as the export's input. Called with the VISIBLE rounds
 * only (Essais session's rule, 12/12): an export may end up with the player or in public. The author never travels.
 */
import type { EvalRound } from '@/lib/teamEval'
import type { EvalInput } from '@/lib/statsExport/sources/screens'
import type { useEvalFigures } from '@/components/TeamEval/EvalGridTable'

type Figures = ReturnType<typeof useEvalFigures>

export function evalExportInput(figures: Figures, visibleRounds: readonly EvalRound[], playerName: string, laneLabel: string, overallLabel: string, withCard: boolean): EvalInput {
  const { lane, current, work } = figures
  const labelOf = new Map(lane.criteria.map((c) => [c.key, c.label]))
  const rows: EvalInput['current'] = [{ label: overallLabel, level: 'overall', value: current.overall }]
  for (const f of lane.families) {
    rows.push({ label: f.label, level: 'family', value: current.byFamily.get(f.key) ?? null })
    for (const c of lane.criteria.filter((x) => x.family === f.key)) rows.push({ label: c.label, level: 'criterion', value: current.byCriterion.get(c.key) ?? null })
  }
  return {
    playerName, laneLabel, current: rows, withCard,
    rounds: visibleRounds.filter((r) => r.visible).map((r) => ({ date: r.createdAt, note: r.note, scores: r.scores.map((s) => ({ criterion: labelOf.get(s.criterion) ?? s.criterion, score: s.score, note: s.note })) })),
    work: work.map((w) => ({ label: w.label, value: w.value })),
  }
}
