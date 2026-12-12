import { useMemo } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildEvalSource } from '@/lib/statsExport/sources/screens'
import { evalExportInput } from '@/components/StatsExport/evalExport'
import { useUserStore } from '@/store/useUserStore'
import { useTranslation } from 'react-i18next'
import { ClipboardCheck, Loader2 } from 'lucide-react'
import { EmptyState } from '@/components/ui/data-state'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useMinWidth } from '@/hooks/useMinWidth'
import { useTeamGrid } from '@/hooks/useTeamGrid'
import { groupKey } from '@/lib/groupQueries'
import { latestNote, roundsAsEvaluations, type EvalRound } from '@/lib/teamEval'
import { EvalGridTable, useEvalFigures } from './EvalGridTable'

/**
 * Coaching › Mon évaluation (12/12, mock-ups docs/notes/eval-joueurs/player-*): the evaluations the staff chose to
 * show the player, signed « le staff » (the server leaves the author out). The 3 lowest criteria with the staff's
 * word, then the grid and its progress. Team play only: the individual bases stay in Mon plan.
 */
export function MyEvalTab({ groupId }: { groupId: string }) {
  const { t, i18n } = useTranslation()
  const wide = useMinWidth(1280)
  const { grid } = useTeamGrid(groupId)
  const q = useCachedResource<EvalRound[]>(groupKey(groupId, 'my-team-evals'), () => window.api.myTeamEvals(groupId))
  const rounds = useMemo(() => q.data ?? [], [q.data])
  const lane = rounds[0]?.lane ?? null
  const figures = useEvalFigures(useMemo(() => roundsAsEvaluations(rounds), [rounds]), grid, lane, wide ? 2 : 1)
  const myName = useUserStore((s) => s.user?.summonerName || s.user?.displayName || '')
  // Export des stats (12/12): the player's own visible evaluations (the server sends only those), a card allowed.
  const exportSource = useMemo(() => (rounds.length ? buildEvalSource(evalExportInput(figures, rounds, myName, lane ? t(`tryouts.roles.${lane}`) : t('teamEval.anyLane'), t('tryouts.compare.overall'), true), t, exportLang(i18n.language)) : null), [figures, rounds, myName, lane, t, i18n.language])
  const fmt = (x: number) => x.toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  // 12/12: a visible evaluation may be only a word from the staff (no score): the latest one shows under the title.
  const word = rounds.find((r) => r.note)
  const last = rounds[0] ? new Date(rounds[0].createdAt).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : ''

  if (q.data === undefined && !q.failed) return <Loader2 className="h-5 w-5 animate-spin text-ink-low" />
  if (rounds.length === 0) {
    return <EmptyState icon={ClipboardCheck} title={t('teamEval.mine.emptyTitle')} description={t('teamEval.mine.empty')} />
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5" data-testid="my-eval">
      <div className="flex items-center gap-3">
        <p className="min-w-0 truncate text-[13px]"><b className="font-semibold text-ink-hi">{t('teamEval.mine.title')}</b> <span className="text-ink-low">· {lane ? t(`tryouts.roles.${lane}`) : t('teamEval.anyLane')} · {t('teamEval.mine.sub', { count: rounds.length, date: last })}</span></p>
        <ExportMenu source={exportSource} className="ml-auto" />
      </div>
      {word && <p className="truncate text-[13px] text-ink" title={word.note ?? undefined} data-testid="my-eval-word"><span className="text-ink-low">{t('teamEval.mine.word', { date: new Date(word.createdAt).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) })}</span> « {word.note} »</p>}
      {figures.work.length > 0 && (
        <>
          <p className="flex items-baseline gap-3"><span className="font-display text-sm font-bold normal-case text-ink-hi">{t('teamEval.mine.workOn')}</span><span className="text-xs text-ink-low">{t('teamEval.mine.workOnHint', { count: figures.work.length })}</span></p>
          <div className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(${figures.work.length}, minmax(0,1fr))` }}>
            {figures.work.map((w) => {
              const note = latestNote(rounds, w.key)
              return (
                <div key={w.key} className="flex min-w-0 flex-col gap-0.5 rounded-lg border border-l-[3px] border-rule border-l-[#F0A35E] bg-[#0B0D13] px-3 py-2">
                  <div className="flex justify-between gap-2 text-[13px] font-bold text-ink-hi"><span className="min-w-0">{w.label}</span><span className="text-[#F0A35E] tabular-nums">{fmt(w.value)}</span></div>
                  <span className="truncate text-xs text-ink-low" title={note ?? undefined}>{note ? `« ${note} »` : t('teamEval.mine.noNote')}</span>
                </div>
              )
            })}
          </div>
        </>
      )}
      <section aria-label={t('teamEval.gridTitle')} className="flex min-h-0 flex-1 flex-col rounded-[10px] border border-rule bg-[#0B0D13]">
        <EvalGridTable figures={figures} label={t('teamEval.mine.tableLabel')} rowMin={wide ? 22 : 20} />
      </section>
      <p className="text-[11.5px] text-ink-low">{t('teamEval.mine.footer')}</p>
    </div>
  )
}
