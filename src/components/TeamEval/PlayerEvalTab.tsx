import { useMemo, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildEvalSource } from '@/lib/statsExport/sources/screens'
import { evalExportInput } from '@/components/StatsExport/evalExport'
import { useTranslation } from 'react-i18next'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useMinWidth } from '@/hooks/useMinWidth'
import { useTeamGrid } from '@/hooks/useTeamGrid'
import { useToast } from '@/hooks/useToast'
import { groupKey } from '@/lib/groupQueries'
import { invalidateCached } from '@/lib/queryCache'
import { canManageRoster, canManageTrials, isHeadCoach } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { TrialRole } from '@/lib/trials'
import { labelOf, roundSummary, roundsAsEvaluations, type EvalRound } from '@/lib/teamEval'
import { EvalGridTable, useEvalFigures } from './EvalGridTable'
import { EvalRoundForm } from './EvalRoundForm'
import { TeamGridEditor } from './TeamGridEditor'
import { teamEvalErrorKey } from './teamEvalErrors'

type View = { kind: 'grid' } | { kind: 'form'; round: EvalRound | null } | { kind: 'editor' }

/**
 * Coaching › Joueurs › Évaluation (12/12, mock-ups docs/notes/eval-joueurs/staff-*): the player's team-play grid
 * (months before, current staff average, change), the staff's evaluations with their visibility, the criteria to work
 * on, and the group's grid editor. Team play only: tags, reviews, personal reviews and fundamentals stay apart.
 */
export function PlayerEvalTab({ group, player, lane, myUserId, nameOf }: {
  group: Group
  player: { userId: string; name: string }
  lane: TrialRole | null
  myUserId: string
  nameOf: (userId: string | null) => string
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const wide = useMinWidth(1280)
  const groupId = group.id
  const { grid, reload: reloadGrid } = useTeamGrid(groupId)
  const key = groupKey(groupId, `player-evals:${player.userId}`)
  const q = useCachedResource<EvalRound[]>(key, () => window.api.playerEvalsList(groupId, [player.userId]))
  const rounds = useMemo(() => q.data ?? [], [q.data])
  const [view, setView] = useState<View>({ kind: 'grid' })
  const [side, setSide] = useState<'grid' | 'rounds'>('grid')
  const [toDelete, setToDelete] = useState<EvalRound | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const canWrite = canManageTrials(group.myRole, group.myStaffRoles, group.myCoachLevel)
  const canManage = canManageRoster(group.myRole, group.myStaffRoles, group.myCoachLevel)
  const canEditGrid = group.myRole === 'owner' || isHeadCoach(group.myRole, group.myStaffRoles, group.myCoachLevel)
  const evals = useMemo(() => roundsAsEvaluations(rounds), [rounds])
  const figures = useEvalFigures(evals, grid, lane, wide ? 2 : 1)
  // Export des stats (12/12): the VISIBLE rounds only (an export may reach the player or the public), no author, no image.
  const visibleRounds = useMemo(() => rounds.filter((r) => r.visible), [rounds])
  const visibleFigures = useEvalFigures(useMemo(() => roundsAsEvaluations(visibleRounds), [visibleRounds]), grid, lane, 1)
  const exportSource = useMemo(() => (visibleRounds.length ? buildEvalSource(evalExportInput(visibleFigures, visibleRounds, player.name, lane ? t(`tryouts.roles.${lane}`) : t('teamEval.anyLane'), t('tryouts.compare.overall'), false), t, exportLang(i18n.language)) : null), [visibleFigures, visibleRounds, player.name, lane, t, i18n.language])
  const refresh = () => { invalidateCached(groupKey(groupId, 'player-evals:')); void q.load() }
  const day = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
  const laneName = lane ? t(`tryouts.roles.${lane}`) : t('teamEval.anyLane')

  if (view.kind === 'editor') {
    return <TeamGridEditor groupId={groupId} grid={grid} canEdit={canEditGrid} onClose={() => { setView({ kind: 'grid' }); void reloadGrid() }} />
  }
  if (view.kind === 'form') {
    return <EvalRoundForm groupId={groupId} grid={grid} player={player} defaultLane={lane} round={view.round} onCancel={() => setView({ kind: 'grid' })} onDone={() => { setView({ kind: 'grid' }); refresh() }} />
  }

  const toggle = async (r: EvalRound) => {
    setBusy(r.id)
    try { await window.api.playerEvalUpdate(r.id, { visible: !r.visible }); refresh() }
    catch (err) { toast({ title: t(teamEvalErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(null) }
  }
  const remove = async (r: EvalRound) => {
    try { await window.api.playerEvalDelete(r.id); refresh() }
    catch (err) { toast({ title: t(teamEvalErrorKey(err)), variant: 'destructive' }) }
  }

  const roundsPanel = (
    <section aria-label={t('teamEval.rounds', { count: rounds.length })} className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[10px] border border-rule bg-[#0B0D13]">
      <div className="flex items-center gap-2 px-3.5 pb-2 pt-2.5">
        <h3 className="font-display text-[15px] font-bold normal-case text-ink-hi">{t('teamEval.rounds', { count: rounds.length })}</h3>
        <span className="mr-auto" title={t('teamEval.roundsHint')} />
        {canWrite && <Button size="sm" className="h-7 shrink-0 px-2.5" onClick={() => setView({ kind: 'form', round: null })} data-testid="eval-new"><Plus className="mr-1 h-3.5 w-3.5" />{t('teamEval.new')}</Button>}
      </div>
      {/* The rows share the panel's height (up to 76 px each): a short list reads airy, a long one scrolls. */}
      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {rounds.length === 0 && <li className="border-t border-rule/50 px-3.5 py-3 text-[13px] text-ink-low">{t('teamEval.noRound', { name: player.name })}</li>}
        {rounds.map((r) => {
          const s = roundSummary(r)
          const mine = r.createdBy === myUserId
          const canToggle = canWrite && (mine || canManage)
          return (
            <li key={r.id} className="flex max-h-[76px] min-h-[52px] flex-1 items-center gap-2.5 border-t border-rule/50 px-3.5 py-2 text-[13px]">
              <span className="w-10 shrink-0 text-ink-low">{day(r.createdAt)}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate"><b className="font-semibold text-ink-hi">{nameOf(r.createdBy)}</b>{r.lane && <span className="text-ink-low"> · {t(`tryouts.roles.${r.lane}`)}</span>}</span>
                <span className="truncate text-xs text-ink-low" title={s.lowest ? labelOf(grid, s.lowest, r.lane) : undefined}>
                  {s.mean != null ? t('teamEval.roundLine', { mean: s.mean.toLocaleString(i18n.language, { minimumFractionDigits: 1 }), lowest: s.lowest ? labelOf(grid, s.lowest, r.lane) : '—' }) : r.note ? `« ${r.note} »` : t('teamEval.roundEmpty')}
                </span>
              </span>
              {/* One pill: the visibility, and the switch for whoever may change it (the author or a roster manager). */}
              <button type="button" role="switch" aria-checked={r.visible} disabled={!canToggle || busy === r.id} onClick={() => { void toggle(r) }}
                title={canToggle ? t('teamEval.toggleHint') : t('teamEval.toggleNotAllowed')}
                className={cn('flex w-[7.25rem] shrink-0 items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] disabled:cursor-default', r.visible ? 'border-[#5FC98A]/45 text-[#5FC98A]' : 'border-rule text-ink-low', canToggle && 'hover:border-ink-low')}>
                <span aria-hidden className={cn('h-1.5 w-1.5 shrink-0 rounded-full', r.visible ? 'bg-[#5FC98A]' : 'bg-[#8A94AD]')} />
                <span className="truncate">{r.visible ? t('teamEval.visibleShort', { name: player.name }) : t('teamEval.staffOnly')}</span>
              </button>
              {mine && canWrite && <button type="button" aria-label={t('teamEval.edit')} title={t('teamEval.edit')} onClick={() => setView({ kind: 'form', round: r })} className="shrink-0 text-ink-low hover:text-ink-hi"><Pencil className="h-3.5 w-3.5" /></button>}
              {canWrite && (mine || canManage) && <button type="button" aria-label={t('teamEval.delete')} title={t('teamEval.delete')} onClick={() => setToDelete(r)} className="shrink-0 text-ink-low hover:text-fatale"><Trash2 className="h-3.5 w-3.5" /></button>}
            </li>
          )
        })}
      </ul>
      {/* Under 1280 px the grid tab shows the lowest in orange: the list keeps the room. */}
      {wide && figures.work.length > 0 && (
        <div className="flex flex-col gap-1 border-t border-rule px-3.5 py-2.5">
          <span className="text-xs font-bold text-ink-hi">{t('teamEval.workOnTitle', { count: figures.work.length })}</span>
          {figures.work.map((w) => (
            <div key={w.key} className="flex items-baseline gap-2.5 text-[13px]">
              <span className="w-7 shrink-0 font-bold tabular-nums text-[#F0A35E]">{w.value.toLocaleString(i18n.language, { minimumFractionDigits: 1 })}</span>
              <span className="truncate" title={w.label}>{w.label}</span>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1 border-t border-rule px-3.5 py-2.5">
        <button type="button" onClick={() => setView({ kind: 'editor' })} className="self-start text-[13px] font-semibold text-brand hover:text-ink-hi" data-testid="team-grid-open">{canEditGrid ? t('teamEval.customize') : t('teamEval.seeGrid')} ›</button>
        <span className="text-xs text-ink-low">{t('teamEval.customizeHint')}</span>
      </div>
    </section>
  )

  const table = (
    <section aria-label={t('teamEval.gridTitle')} className="flex min-h-0 min-w-0 flex-1 flex-col rounded-[10px] border border-rule bg-[#0B0D13]">
      {q.data === undefined && !q.failed ? <Loader2 className="m-4 h-5 w-5 animate-spin text-ink-low" />
        : <EvalGridTable figures={figures} label={t('teamEval.tableLabel')} rowMin={wide ? 22 : 19} />}
    </section>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5" data-testid="player-eval">
      <div className="flex items-center gap-3">
        <p className="min-w-0 truncate text-[13px]"><b className="font-semibold text-ink-hi">{t('teamEval.title', { name: player.name })}</b> <span className="text-ink-low">· {laneName} · {t('teamEval.teamPlay')}{wide ? ` · ${t('teamEval.averageRule')}` : ''}</span></p>
        {!wide && (
          <div role="tablist" className="ml-auto flex shrink-0 gap-0.5 rounded-md border border-rule p-[3px]">
            {(['grid', 'rounds'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={side === k} onClick={() => setSide(k)}
                className={cn('rounded px-2.5 py-1 text-[13px]', side === k ? 'bg-[#1E2330] font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>
                {k === 'grid' ? t('teamEval.gridTab') : t('teamEval.rounds', { count: rounds.length })}
              </button>
            ))}
          </div>
        )}
        <ExportMenu source={exportSource} className={wide ? 'ml-auto' : undefined} />
      </div>
      {wide
        ? <div className="grid min-h-0 flex-1 gap-3" style={{ gridTemplateColumns: 'minmax(0,1fr) clamp(384px, 26vw, 440px)' }}>{table}{roundsPanel}</div>
        : side === 'grid' ? table : roundsPanel}
      <p className="flex flex-wrap gap-x-4 text-[11.5px] text-ink-low">
        <span>{t('teamEval.legendCurrent')}</span><span>{t('teamEval.legendLow')}</span><span>{t('teamEval.legendTrend')}</span>
      </p>
      <ConfirmDialog open={toDelete !== null} onOpenChange={(o) => { if (!o) setToDelete(null) }} destructive title={t('teamEval.deleteTitle')} description={t('teamEval.deleteDesc')} confirmLabel={t('teamEval.delete')}
        onConfirm={() => { const r = toDelete; setToDelete(null); if (r) void remove(r) }} />
    </div>
  )
}
