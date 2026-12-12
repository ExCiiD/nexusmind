import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { TrialRole, TrialEvaluation } from '@/lib/trials'
import { EVAL_TREND_NET, currentByCriterion, laneGrid, monthlyHistory, summarizeGrid, workOn, type TeamGrid } from '@/lib/teamEval'

const fmt = (x: number | null | undefined, lang: string) => (x == null ? '—' : x.toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }))
const sgn = (d: number | null, lang: string) => (d == null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`)

/** The figures of a player's grid: current values, the months before, the criteria to work on. */
export function useEvalFigures(evals: readonly TrialEvaluation[], grid: TeamGrid, lane: TrialRole | null, months: number) {
  return useMemo(() => {
    const g = laneGrid(grid, lane)
    const keys = new Set(g.criteria.map((c) => c.key))
    const onGrid = evals.filter((e) => keys.has(e.criterion))
    const current = summarizeGrid(currentByCriterion(onGrid), g)
    const history = monthlyHistory(onGrid, Date.now(), months).map((m) => ({ month: m.month, sum: m.values ? summarizeGrid(m.values, g) : null }))
    return { lane: g, current, history, work: workOn(current.byCriterion, g) }
  }, [evals, grid, lane, months])
}

/**
 * The team-play grid of one player (12/12, mock-ups docs/notes/eval-joueurs/): overall, families and criteria; the
 * months before, the current staff average with its bar, the change since last month (marked from 0,5 point). The
 * lowest criteria in orange. Shared by the staff's Évaluation tab and the player's « Mon évaluation ».
 */
export function EvalGridTable({ figures, label, rowMin = 22 }: { figures: ReturnType<typeof useEvalFigures>; label: string; rowMin?: number }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { lane, current, history, work } = figures
  const low = new Set(work.map((w) => w.key))
  const monthName = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString(lang, { month: 'short' }).replace('.', '')
  const last = history[history.length - 1]
  const rows: Array<{ kind: 'overall' | 'family' | 'criterion'; key: string; label: string }> = [{ kind: 'overall', key: '', label: t('teamEval.overall') }]
  for (const f of lane.families) {
    rows.push({ kind: 'family', key: f.key, label: f.label })
    for (const c of lane.criteria.filter((x) => x.family === f.key)) rows.push({ kind: 'criterion', key: c.key, label: c.label })
  }
  const valueOf = (sum: ReturnType<typeof summarizeGrid> | null | undefined, r: (typeof rows)[number]) =>
    !sum ? null : r.kind === 'overall' ? sum.overall : r.kind === 'family' ? sum.byFamily.get(r.key) ?? null : sum.byCriterion.get(r.key) ?? null

  return (
    <div role="table" aria-label={label} className="relative grid min-h-0 flex-1 overflow-auto border-t border-rule"
      style={{ gridTemplateColumns: `minmax(0,1fr) ${history.map(() => '56px').join(' ')} 112px 76px`, gridTemplateRows: `minmax(36px,auto) repeat(${rows.length}, minmax(${rowMin}px, 1fr))` }}>
      <div role="columnheader" className="flex items-end border-b border-rule px-2.5 pb-1.5 text-[11px] text-ink-low">{label}</div>
      {history.map((h) => <div key={h.month} role="columnheader" className="flex items-end justify-end border-b border-rule px-2.5 pb-1.5 text-[11px] capitalize text-ink-low">{monthName(h.month)}</div>)}
      <div role="columnheader" className="flex items-end border-b border-rule px-2.5 pb-1.5 text-[11px] text-ink-low">{t('teamEval.current')}</div>
      <div role="columnheader" className="flex items-end justify-end border-b border-rule px-2.5 pb-1.5 text-[11px] text-ink-low">{last ? t('teamEval.vs', { month: monthName(last.month) }) : ''}</div>
      {rows.map((r, i) => {
        const band = r.kind === 'overall' ? 'bg-[#141824] font-bold text-ink-hi' : r.kind === 'family' ? 'bg-surface font-bold text-ink-hi' : ''
        const cur = valueOf(current, r)
        const prev = valueOf(last?.sum, r)
        const d = cur != null && prev != null ? Math.round((cur - prev) * 10) / 10 : null
        const weak = r.kind === 'criterion' && low.has(r.key)
        const cell = 'flex items-center border-b border-rule/50 px-2.5 text-[13px] tabular-nums'
        return (
          <div key={i} role="row" className="contents">
            <div role="rowheader" title={r.label} className={cn(cell, 'min-w-0', band, r.kind === 'criterion' && 'pl-6 text-ink')}><span className="truncate">{r.label}</span></div>
            {history.map((h) => <div key={h.month} role="cell" className={cn(cell, 'justify-end text-ink-low', band)}>{fmt(valueOf(h.sum, r), lang)}</div>)}
            <div role="cell" className={cn(cell, 'gap-2', band)}>
              <span className={cn('min-w-[1.6rem]', weak && 'font-bold text-[#F0A35E]')}>{fmt(cur, lang)}</span>
              {cur != null && <span aria-hidden className="h-1 w-11 overflow-hidden rounded-sm bg-[#232838]"><span className={cn('block h-full', weak ? 'bg-[#F0A35E]' : 'bg-[#6B7591]')} style={{ width: `${(cur / 5) * 100}%` }} /></span>}
              {weak && <span className="sr-only">{t('teamEval.toWorkOn')}</span>}
            </div>
            <div role="cell" className={cn(cell, 'justify-end', band, d != null && d >= EVAL_TREND_NET ? 'font-bold text-[#5FC98A]' : d != null && d <= -EVAL_TREND_NET ? 'font-bold text-[#E5766B]' : 'text-ink-low')}>{sgn(d, lang)}</div>
          </div>
        )
      })}
    </div>
  )
}
