import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Hourglass, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/data-state'
import { useToast } from '@/hooks/useToast'
import type { DraftLogEntry, DraftLogInput } from '@/lib/analyst'
import type { Team } from '@/lib/ipc'
import { DraftLogView, type DraftLogState } from './DraftLogView'
import { DraftManualDialog } from './DraftManualDialog'
import { DraftSeriesJournal } from './DraftSeriesJournal'
import { DraftStatsSection } from './DraftStatsSection'
import { DraftAnswersSection } from './DraftAnswersSection'
import { DraftCompositionsSection } from './DraftCompositionsSection'
import { Segmented } from './shared'
import { analystErrorText, isMissingTableError } from './analystErrors'
import { useAnalystCanEdit } from './useAnalystAccess'
import { fmtDate } from '@/lib/format'
import { freePlanFromDraft } from '@/lib/draftPrepCore'

/**
 * #40 · 2/3, Coaching → Draft Sim: the « Préparation » (the Draft Sim, unchanged) and « Journal » sub-tabs, the
 * choice kept in the URL (?draftView=journal). The journal adds the group's team games not logged yet (staff, once
 * per opening), reads the log, and saves the analyst's notes.
 */
export function DraftSimSection({ groupId, groupName, preparation, withTeam }: {
  groupId: string
  /** Named in the confirmation of « Enregistrer dans le journal » and in the exports. */
  groupName?: string
  /** The Draft Sim; `openDraftId` opens a draft copied by « Ouvrir dans Préparation ». `actionsSlot`: the right end of
   *  the sub-tabs row, where Préparation puts « Pools de champions » and « Sauvegarder » (lot 11). */
  preparation: (openDraftId: string | null, actionsSlot: HTMLElement | null) => ReactNode
  /** Drafter lot 7: gives Réponses and Compositions the group's team (its players' pools feed the suggestions). */
  withTeam?: (render: (team: Team | null) => ReactNode) => ReactNode
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const draftView = params.get('draftView')
  type View = 'prep' | 'answers' | 'comps' | 'journal' | 'stats'
  const view: View = draftView === 'journal' || draftView === 'stats' || draftView === 'answers' || draftView === 'comps' ? draftView : 'prep'
  const [openDraftId, setOpenDraftId] = useState<string | null>(null)
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null)
  const setView = (v: View) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    if (v !== 'prep') next.set('draftView', v); else next.delete('draftView')
    return next
  })
  return (
    <div className={view === 'prep' || view === 'answers' || view === 'comps' ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
      <Segmented label={t('analyst.draftLog.subTabs.label')} value={view} onChange={setView}
        options={[{ id: 'prep', label: t('analyst.draftLog.subTabs.prep') }, { id: 'answers', label: t('draftLibrary.subTabs.answers') }, { id: 'comps', label: t('draftLibrary.subTabs.comps') }, { id: 'journal', label: t('analyst.draftLog.subTabs.journal') }, { id: 'stats', label: t('draftStats.subTab') }]} />
      {view === 'prep' && <div ref={setActionsSlot} />}
      </div>
      {view === 'prep'
        ? <div key={openDraftId ?? 'prep'} className="flex min-h-0 flex-1 flex-col">{preparation(openDraftId, actionsSlot)}</div>
        : view === 'answers' || view === 'comps'
          ? (withTeam ?? ((r: (team: Team | null) => ReactNode) => r(null)))((team) => (view === 'answers' ? <DraftAnswersSection groupId={groupId} team={team} /> : <DraftCompositionsSection groupId={groupId} team={team} />))
        : view === 'stats'
          ? <DraftStatsSection groupId={groupId} />
          : <DraftJournal groupId={groupId} groupName={groupName ?? ''} onOpenedInPrep={(id) => { setOpenDraftId(id); setView('prep') }} />}
    </div>
  )
}

function DraftJournal({ groupId, groupName, onOpenedInPrep }: { groupId: string; groupName: string; onOpenedInPrep: (draftId: string) => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [mode, setMode] = useState<'series' | 'list'>('series')
  const canEdit = useAnalystCanEdit(groupId)
  const [state, setState] = useState<DraftLogState>({ kind: 'loading' })
  const [missingTable, setMissingTable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [manualOpen, setManualOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      // Staff: the team games played since the last opening join the log first.
      if (canEdit) await window.api.draftLogSyncFromGames(groupId).catch((err) => { if (isMissingTableError(err)) throw err })
      setState({ kind: 'ready', entries: await window.api.draftLogList(groupId) })
    } catch (err) {
      setMissingTable(isMissingTableError(err))
      setState({ kind: 'error', cause: analystErrorText(err, t) })
    }
  }, [groupId, canEdit, t])

  useEffect(() => { setState({ kind: 'loading' }); void load() }, [load, attempt])

  const replace = (e: DraftLogEntry) => setState((s) => (s.kind === 'ready' ? { kind: 'ready', entries: s.entries.map((x) => (x.id === e.id ? e : x)) } : s))
  const failed = (err: unknown) => toast({ title: t('analyst.draftLog.actionFailed'), description: analystErrorText(err, t), variant: 'destructive' })

  const addManual = async (input: DraftLogInput) => {
    try {
      const created = await window.api.draftLogCreate(groupId, input)
      setState((s) => (s.kind === 'ready' ? { kind: 'ready', entries: [created, ...s.entries] } : { kind: 'ready', entries: [created] }))
    } catch (err) { failed(err); throw err }
  }
  // « Ouvrir dans Préparation »: a new Draft Sim draft with the same picks and bans, on our side.
  // Lot 11: a shared preparation, inactive (it reaches no room until the staff turns it on), one free plan.
  const openInPrep = async (e: DraftLogEntry) => {
    try {
      const name = t('analyst.draftLog.copyName', { name: e.opponentName ?? t('analyst.common.unknownOpponent'), date: fmtDate(e.playedAt, { day: 'numeric', month: 'short', year: 'numeric' }) }).slice(0, 80)
      const created = await window.api.draftPrepCreate(groupId, {
        name, note: e.notes?.slice(0, 4000) ?? null, opponentName: e.opponentName ?? null, opponentKey: e.opponentKey ?? null, eventId: null, active: false,
        threats: [], switch: null, scenarios: [freePlanFromDraft({ side: e.side, ourPicks: e.ourPicks, theirPicks: e.theirPicks, ourBans: e.ourBans ?? null, theirBans: e.theirBans ?? null }, t('draftPrep.mode.free'))],
      })
      onOpenedInPrep(created.id)
    } catch (err) { failed(err) }
  }
  const openOpponent = (key: string) => setParams((prev) => {
    const next = new URLSearchParams(prev)
    next.set('tab', 'scouting'); next.set('dossier', key); next.delete('draftView')
    return next
  })

  if (missingTable) return <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('analyst.common.notDeployed')} />
  return (
    <div className="space-y-3">
      {canEdit && state.kind === 'ready' && state.entries.length > 0 && !(mode === 'series' || params.has('series') || params.has('draft')) && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setManualOpen(true)}><Plus className="h-3.5 w-3.5" />{t('analyst.draftLog.empty.addManual')}</Button>
        </div>
      )}
      {state.kind === 'ready' && (mode === 'series' || params.has('series') || params.has('draft')) ? (
        <DraftSeriesJournal groupId={groupId} groupName={groupName || t('draftJournal.thisGroup')} entries={state.entries} canEdit={canEdit} onImported={() => setAttempt((n) => n + 1)}
          leading={<Segmented label={t('draftJournal.mode.label')} value={mode} onChange={setMode} options={[{ id: 'series', label: t('draftJournal.mode.series') }, { id: 'list', label: t('draftJournal.mode.list') }]} />}
          trailing={canEdit ? <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setManualOpen(true)}><Plus className="h-3.5 w-3.5" />{t('analyst.draftLog.empty.addManual')}</Button> : undefined} />
      ) : (
      <>
      {state.kind === 'ready' && <Segmented label={t('draftJournal.mode.label')} value={mode} onChange={setMode} options={[{ id: 'series', label: t('draftJournal.mode.series') }, { id: 'list', label: t('draftJournal.mode.list') }]} />}
      <DraftLogView
        state={state}
        canEdit={canEdit}
        onRetry={() => setAttempt((n) => n + 1)}
        onAddManual={() => setManualOpen(true)}
        onOpenOpponent={openOpponent}
        onSaveNotes={(id, notes) => { window.api.draftLogUpdate(id, { notes }).then(replace, failed) }}
        onSavePickOrder={(id, pickOrder) => {
          window.api.draftLogUpdate(id, { pickOrder }).then((e) => { replace(e); toast({ title: t(pickOrder ? 'analyst.draftLog.pickOrder.saved' : 'analyst.draftLog.pickOrder.cleared') }) }, failed)
        }}
        onOpenInPrep={(e) => { void openInPrep(e) }}
      />
      </>
      )}
      <DraftManualDialog open={manualOpen} onOpenChange={setManualOpen} onSubmit={addManual} />
    </div>
  )
}

