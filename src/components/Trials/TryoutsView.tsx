import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Columns3, Hourglass, Loader2, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChamferBox } from '@/components/ui/chamfer-box'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useCollab } from '@/hooks/useCollab'
import { EmptyState, ErrorState } from '@/components/ui/data-state'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTryouts } from '@/lib/groupQueries'
import type { Group } from '@/lib/collab'
import type { SharedRosterMember } from '@/lib/team'
import type { GuestAddResult, TrialCandidate, TrialStatus } from '@/lib/trials'
import { canWriteTryouts, groupByStatus, LIST_ORDER, periodFigures } from '@/lib/tryoutsView'
import { isServerNotReadyError } from '@/lib/matchEventView'
import { AddCandidatePanel } from './AddCandidatePanel'
import { CandidateDetail } from './CandidateDetail'
import { EvaluationGrid } from './EvaluationGrid'
import { CompareView } from './CompareView'
import { useTeamGrid } from '@/hooks/useTeamGrid'
import { useGroupRoster } from '@/hooks/useGroupRoster'
import { useGroupTeam } from '@/components/team/GroupTeamGate'
import { rosterForCompare } from '@/lib/rosterCore'

type Pane = { kind: 'detail' } | { kind: 'add' } | { kind: 'edit' } | { kind: 'evaluate' } | { kind: 'compare'; from: string | null }
type Notice = { id: string; title: string; body?: string; tone: 'ok' | 'warn' }

/**
 * The Essais page (docs/contracts/tryouts.md, mock-ups tryouts-1…6): candidates by status on the left, the selected
 * file / the add form / the evaluation grid on the right. Owner, coach and manager write; the analyst reads.
 */
export function TryoutsView({ group }: { group: Group }) {
  const { t, i18n } = useTranslation()
  const groupId = group.id
  const { myUserId } = useCollab()
  const nameOf = (userId: string | null) => group.members.find((m) => m.userId === userId)?.displayName ?? '—'
  // Unsaved work (a started grid, a filled form): leaving asks first.
  const [dirty, setDirty] = useState(0)
  const [leave, setLeave] = useState<(() => void) | null>(null)
  const guarded = (go: () => void) => { if (dirty > 0) setLeave(() => go); else go() }
  const canWrite = canWriteTryouts(group.myRole, group.myStaffRoles, group.myCoachLevel)
  // 12/12: the group's team-play grid (shared with Coaching › Joueurs).
  const { grid } = useTeamGrid(groupId)
  const q = useCachedResource<{ list: TrialCandidate[]; roster: SharedRosterMember[] }>(groupKey(groupId, 'trials'), async () => {
    const [list, shared] = await Promise.all([window.api.trialsList(groupId), window.api.teamGetShared(groupId).catch(() => ({ roster: [] as SharedRosterMember[] }))])
    return { list, roster: shared.roster }
  })
  const list = q.data?.list ?? null
  // Audit beta.5: the lane's starter and subs as every other screen shows them (rosterCore); team_rosters stays the stats target.
  const { team: groupTeam } = useGroupTeam(groupId)
  const groupRoster = useGroupRoster(groupId, groupTeam?.members)
  const roster = useMemo(() => rosterForCompare(q.data?.roster ?? [], groupRoster), [q.data?.roster, groupRoster])
  // Lot 11: « Fiche d'essai › » from Coaching › Champion Pool opens that file (?candidate=id).
  const [params] = useSearchParams()
  const [selected, setSelected] = useState<string | null>(() => params.get('candidate'))
  const [pane, setPane] = useState<Pane>({ kind: 'detail' })
  const [notice, setNotice] = useState<Notice | null>(null)
  const [showRejected, setShowRejected] = useState(false)
  const [lastSearch, setLastSearch] = useState<number | null>(null)
  const [searching, setSearching] = useState(false)
  const detected = useRef<string | null>(null)

  // Games the guests played with the group, found in the matches already on this PC (0 Riot request); desktop only.
  useEffect(() => {
    if (!list || detected.current === groupId || !window.api.guestDetectGames) return
    detected.current = groupId
    setSearching(true)
    window.api.guestDetectGames(groupId).then((r) => { setLastSearch(Date.now()); if (r.recorded > 0) { invalidateGroupTryouts(groupId); void q.load() } }).catch(() => undefined).finally(() => setSearching(false))
  }, [list, groupId, q])

  const groups = useMemo(() => groupByStatus(list ?? []), [list])
  const current = list?.find((c) => c.id === selected) ?? null
  useEffect(() => { if (list && !current && pane.kind === 'detail') setSelected(LIST_ORDER.map((s) => groups[s][0]).find(Boolean)?.id ?? null) }, [list, current, groups, pane.kind])

  const reload = () => { invalidateGroupTryouts(groupId); return q.load() }
  const starterOfRole = current ? roster.find((m) => m.role === current.role && m.status === 'starter')?.displayName ?? null : null
  const counts = { trialing: groups.trialing.length, invited: groups.invited.length, kept: groups.kept.length }
  const state: 'loading' | 'ready' | 'error' | 'unavailable' = list ? 'ready' : q.failed ? (isServerNotReadyError(q.error) ? 'unavailable' : 'error') : 'loading'

  const onAdded = async ({ candidateId, result }: { candidateId: string; result: GuestAddResult | null }) => {
    await reload()
    setSelected(candidateId); setPane({ kind: 'detail' })
    if (!result) { setNotice(null); return }
    const id = `${result.guest.gameName}#${result.guest.tagLine}`
    setNotice(result.resolve === 'pending'
      ? { id: candidateId, tone: 'warn', title: t('tryouts.added.pending', { id }), body: t('tryouts.states.pendingHint') }
      : result.resolve === 'not_found'
        ? { id: candidateId, tone: 'warn', title: t('tryouts.added.notFound', { id, region: result.guest.platform.replace(/\d+$/, '') }) }
        : result.resolve === 'conflict'
          ? { id: candidateId, tone: 'warn', title: t('tryouts.errors.conflict') }
          : { id: candidateId, tone: 'ok', title: t('tryouts.added.ok', { id }), body: t('tryouts.added.found', { count: result.gamesFound }) })
  }

  const row = (c: TrialCandidate) => {
    const f = periodFigures(c)
    const label = c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName
    const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : '…')
    const sub = c.status === 'kept' ? t('tryouts.list.kept', { role: t(`tryouts.roles.${c.role}`), date: dayOf(c.decidedAt), lineup: c.guest?.lineup ? ` · ${t(`tryouts.lineup.${c.guest.lineup}`).toLowerCase()}` : '' })
      : c.status === 'invited' ? t('tryouts.list.invited', { role: t(`tryouts.roles.${c.role}`), date: dayOf(c.createdAt) })
        : t('tryouts.list.period', { role: t(`tryouts.roles.${c.role}`), start: dayOf(c.periodStart), end: dayOf(c.periodEnd) })
    return (
      <li key={c.id}>
        {/* 07/12 (user: « boîtes avec coin biseauté également ici »): each candidate in the staff dashboard's box; the
            selected one is the box's active state. */}
        <ChamferBox onClick={() => guarded(() => { setSelected(c.id); setPane({ kind: 'detail' }); setNotice((n) => (n?.id === c.id ? n : null)) })}
          aria-current={selected === c.id} active={selected === c.id && pane.kind !== 'add'} tone={c.status === 'rejected' ? 'muted' : 'default'}
          innerClassName="flex w-full items-center justify-between gap-3 py-2 pl-4 pr-5 text-left">
          <span className="min-w-0">
            <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-ink-hi">{label}</span>{c.guestId && <span className="shrink-0 rounded border border-rule px-1.5 text-[10px] text-ink-low">{t('tryouts.guestBadge')}</span>}</span>
            <span className="block truncate text-xs text-ink-low">{sub}</span>
          </span>
          <span className="shrink-0 text-xs text-ink">{!c.guestId ? '' : f.games.length === 0 ? t('tryouts.list.noGame') : `${t('tryouts.list.games', { count: f.games.length })}${f.winRate != null ? ` · ${Math.round(f.winRate * 100)} %` : ''}`}</span>
        </ChamferBox>
      </li>
    )
  }

  const openCompare = (from: string | null) => guarded(() => { setPane({ kind: 'compare', from }); setNotice(null) })

  // 12/12 (Essais › Comparer): the comparison takes the whole area, « ‹ Fiches » comes back.
  if (pane.kind === 'compare' && list) {
    return (
      <div className="h-full min-h-0">
        <CompareView groupId={groupId} grid={grid} candidates={list} roster={roster} from={pane.from ?? selected} onBack={() => setPane({ kind: 'detail' })} />
      </div>
    )
  }

  return (
    // 12/12 (no page scroll at 1024×768): the page fits its area; the list and the file scroll on their own.
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink">{[t('tryouts.sub.trialing', { count: counts.trialing }), t('tryouts.sub.invited', { count: counts.invited }), t('tryouts.sub.kept', { count: counts.kept }), t('tryouts.sub.tail')].join(' · ')}</p>
        <div className="flex items-center gap-2">
          {(list ?? []).length > 0 && <Button variant="outline" onClick={() => openCompare(selected)} data-testid="trials-compare-open"><Columns3 className="mr-1.5 h-4 w-4" />{t('tryouts.compare.open')}</Button>}
          {canWrite && <Button onClick={() => guarded(() => { setPane({ kind: 'add' }); setNotice(null) })}><UserPlus className="mr-1.5 h-4 w-4" />{t('tryouts.addButton')}</Button>}
        </div>
      </div>

      {state === 'loading' ? <Loader2 className="h-5 w-5 animate-spin text-brand" aria-label={t('tryouts.loading')} />
        : state === 'unavailable' ? <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('teamSessions.notDeployed')} />
          : state === 'error' ? <ErrorState title={t('tryouts.errors.loadFailed')} cause={t('teamSessions.loadFailedCause')} onRetry={() => { void q.load() }} />
            : (list ?? []).length === 0 && pane.kind !== 'add' ? (
              <div className="rounded-lg border border-rule bg-surface/40 p-8">
                <h2 className="font-display text-xl font-bold text-ink-hi">{t('tryouts.empty.title')}</h2>
                <p className="mt-2 max-w-xl text-sm text-ink">{t('tryouts.empty.hint')}</p>
                {canWrite && <Button className="mt-4" onClick={() => setPane({ kind: 'add' })}>{t('tryouts.addButton')}</Button>}
              </div>
            ) : (
              // Layout audit 02/12: the list sticks and scrolls on its own at the screen height, the candidate's sheet beside it.
              <div className="grid min-h-0 flex-1 items-start gap-3 lg:grid-cols-[minmax(0,22rem)_1fr]">
                <div className="relative space-y-3 lg:max-h-full lg:overflow-y-auto lg:pr-1">
                  {LIST_ORDER.filter((s) => s !== 'rejected').map((s: TrialStatus) => groups[s].length > 0 && (
                    <section key={s} aria-label={t(`tryouts.status.${s}`)}>
                      <h2 className="px-3 pb-1 text-xs normal-case text-ink-low">{t(`tryouts.group.${s}`, { count: groups[s].length })}</h2>
                      <ul className="space-y-2">{groups[s].map(row)}</ul>
                    </section>
                  ))}
                  {groups.rejected.length > 0 && (
                    <section aria-label={t('tryouts.status.rejected')}>
                      <button type="button" aria-expanded={showRejected} className="px-3 pb-1 text-xs text-ink-low hover:text-ink" onClick={() => setShowRejected((v) => !v)}>{t('tryouts.group.rejected', { count: groups.rejected.length })} {showRejected ? '⌃' : '›'}</button>
                      {showRejected && <ul className="space-y-2">{groups.rejected.map(row)}</ul>}
                    </section>
                  )}
                  <p className="px-3 text-[11px] leading-relaxed text-ink-low">
                    {t('tryouts.footnote')}{' '}
                    {searching ? t('tryouts.searching') : lastSearch ? (Date.now() - lastSearch < 60000 ? t('tryouts.lastSearchNow') : t('tryouts.lastSearch', { minutes: Math.round((Date.now() - lastSearch) / 60000) })) : ''}
                  </p>
                </div>
                <div className="relative min-w-0 border-rule lg:max-h-full lg:overflow-y-auto lg:border-l lg:pl-4 lg:pr-1">
                  {pane.kind === 'add' && canWrite ? <AddCandidatePanel groupId={groupId} onDirty={(d) => setDirty(d ? 1 : 0)} onDone={(r) => { void onAdded(r) }} onCancel={() => guarded(() => setPane({ kind: 'detail' }))} />
                    : current && pane.kind === 'edit' && canWrite ? <AddCandidatePanel groupId={groupId} editing={current} onDirty={(d) => setDirty(d ? 1 : 0)} onDone={() => { void reload(); setPane({ kind: 'detail' }) }} onCancel={() => guarded(() => setPane({ kind: 'detail' }))} />
                      : current && pane.kind === 'evaluate' && canWrite ? <EvaluationGrid candidate={current} grid={grid} myUserId={myUserId} nameOf={nameOf} locale={i18n.language} onDirty={setDirty} onDone={() => { void reload(); setPane({ kind: 'detail' }) }} onCancel={() => guarded(() => setPane({ kind: 'detail' }))} />
                        : current ? <CandidateDetail key={current.id} candidate={current} group={group} canWrite={canWrite} locale={i18n.language} notice={notice?.id === current.id ? notice : null} starterOfRole={starterOfRole} grid={grid}
                          onChanged={() => { void reload() }} onEvaluate={() => setPane({ kind: 'evaluate' })} onEdit={() => setPane({ kind: 'edit' })} onRemoved={() => { setSelected(null); void reload() }} onRejected={() => setShowRejected(true)} />
                          : null}
                </div>
              </div>
            )}
      <ConfirmDialog open={leave !== null} onOpenChange={(o) => { if (!o) setLeave(null) }} destructive title={t('tryouts.leave.title')} description={dirty > 1 ? t('tryouts.leave.descMany', { count: dirty }) : t('tryouts.leave.desc')} confirmLabel={t('tryouts.leave.confirm')}
        onConfirm={() => { const go = leave; setDirty(0); setLeave(null); go?.() }} />
    </div>
  )
}
