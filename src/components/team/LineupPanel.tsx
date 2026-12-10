import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { RoleBadges, RolesPicker } from '@/components/team/RolesPicker'
import { useToast } from '@/hooks/useToast'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import { gamesInPeriod } from '@/lib/tryoutsLogic'
import type { Group } from '@/lib/collab'
import type { RosterEntry, TrialCandidate } from '@/lib/trials'
import type { TeamMember } from '@/lib/ipc'
import { sortByRole } from '@/lib/roleOrder'
import { cn } from '@/lib/utils'

/** The lines' columns, the same in every section: name, « Externe » badge, lane + group role, status, the Rôles button. */
const LINE_GRID = 'grid grid-cols-[minmax(7rem,12rem)_4.75rem_minmax(6rem,12rem)_minmax(0,1fr)_3.75rem] gap-x-3'

/** One section of the tab: a framed panel at its content's height (none: its empty line). */
function LineupCard({ title, lines, empty, children, className }: { title: ReactNode; lines: number; empty: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={typeof title === 'string' ? title : undefined}
      className={cn('flex flex-col rounded-lg border border-rule bg-surface px-3 pb-2 pt-2.5', className)}>
      <h3 className="pb-1.5 text-xs font-semibold uppercase tracking-wider text-ink-low">{title}</h3>
      {lines > 0 ? children : <p className="border-t border-rule/50 py-2 text-sm text-ink-low">{empty}</p>}
    </section>
  )
}

/**
 * Lobby › Subs & essais (tryouts-4): the subs, the tryouts and the staff (members and guests), and the trials in progress.
 * The staff (owner, coach, manager) change a line's role on the spot; players see it without the control.
 * Counter-audit 10/12: framed sections at their content's height in two balanced columns (no stretched empty frames).
 */
export function LineupPanel({ group, roster, trials, canEdit, onChanged, teamMembers }: {
  group: Group
  roster: RosterEntry[]
  /** The published team roster: a member's lane, for the lane order (DECISIONS 02/12). */
  teamMembers?: TeamMember[]
  /** Trials in progress; empty for someone who cannot read them. */
  trials: TrialCandidate[]
  canEdit: boolean
  onChanged: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  // Every list in lane order, members before guests (DECISIONS 02/12). A member's lane is in the team roster.
  const laneOf = (r: RosterEntry) => r.lane ?? teamMembers?.find((m) => (r.puuid && m.puuid === r.puuid) || (r.riotId && m.ign && `${m.ign}#${m.tagLine ?? ''}`.toLowerCase() === r.riotId.toLowerCase()))?.role ?? null
  const ordered = (list: RosterEntry[]) => sortByRole(list, { roleOf: laneOf, isGuest: (r) => r.kind === 'guest' })
  const subs = ordered(roster.filter((r) => r.lineup === 'sub'))
  // 30/11 (docs/contracts/roster.md): everyone shown holds a role. Besides the starters (the cards): subs, tryouts, then the staff who do not play.
  const tryouts = ordered(roster.filter((r) => r.lineup !== 'sub' && r.roles.includes('tryout')))
  const staff = ordered(roster.filter((r) => !r.plays))
  const nameOf = (userId: string | null) => group.members.find((m) => m.userId === userId)?.displayName ?? null
  const relaunch = async (r: RosterEntry) => {
    setBusy(r.guestId)
    try { await window.api.guestResolve(r.guestId!); onChanged() } catch (err) { toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' }) } finally { setBusy(null) }
  }

  if (subs.length === 0 && tryouts.length === 0 && staff.length === 0 && trials.length === 0) return null
  const control = (r: RosterEntry) => canEdit && busy === null && <RolesPicker group={group} entry={r} onChanged={onChanged} />
  const showTrials = trials.length > 0 || canEdit
  const twoCol = showTrials
  const line = (r: RosterEntry) => {
    const trial = r.kind === 'guest'
    const declarer = r.mergeCandidateUserId ? nameOf(r.mergeCandidateUserId) : null
    const hint = trial && r.mergeCandidateUserId ? <Link to="/management?tab=trials" className="text-xs text-brand hover:text-ink-hi">{declarer ? t('lineup.declares', { name: declarer }) : t('lineup.declaresUnknown')} · {t('lineup.verify')} ›</Link>
      : trial && !r.puuid ? <span className="text-xs text-brand">{t('lineup.notVerified')}{canEdit && <> · <button className="underline" onClick={() => { void relaunch(r) }}>{t('tryouts.relaunch')}</button> ›</>}</span> : null
    return (
      // One column grid for every section (LINE_GRID): name, badge, lane + group role (one column: no staggered roles), status, Rôles.
      <li key={r.key ?? r.displayName} className={`${LINE_GRID} items-center border-t border-rule/50 py-1.5`}>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-ink-hi" title={r.displayName}>{r.displayName}</span>
          {r.riotId && r.riotId !== r.displayName && <span className="truncate text-[11px] text-ink-low" title={r.riotId}>{r.riotId}</span>}
        </span>
        <span>{trial && <span className="rounded border border-rule px-1.5 text-xs text-ink-low">{t('tryouts.guestBadge')}</span>}</span>
        <span className="flex min-w-0 items-center gap-2">
          {r.lane && <span className="text-xs text-ink-low">{t(`tryouts.roles.${r.lane}`)}</span>}
          <RoleBadges roles={r.roles} skip={['sub', 'tryout']} />
        </span>
        {/* Two columns between 1280 and 1536 px: too narrow for the status beside the lane, it goes on its own line under the row. */}
        <span className={cn('min-w-0 text-right', hint && twoCol && 'xl:order-last xl:col-span-full xl:pb-0.5 xl:text-left 2xl:order-none 2xl:col-span-1 2xl:pb-0 2xl:text-right')}>{hint}</span>
        <span className="col-start-5 flex justify-end">{control(r)}</span>
      </li>
    )
  }
  const list = (rows: RosterEntry[]) => <ul>{rows.map(line)}</ul>
  const subsCard = <LineupCard title={t('lineup.subs', { count: subs.length })} lines={subs.length} empty={t('lineup.emptySubs')}>{list(subs)}</LineupCard>
  const tryoutsCard = <LineupCard title={t('lineup.tryouts', { count: tryouts.length })} lines={tryouts.length} empty={t('lineup.emptyTryouts')}>{list(tryouts)}</LineupCard>
  const staffCard = <LineupCard title={t('lineup.staff', { count: staff.length })} lines={staff.length} empty={t('lineup.emptyStaff')}>{list(staff)}</LineupCard>
  return (
    // Counter-audit 10/12 (stretched panels refused): every section at its content's height, in two balanced columns
    // from 1280 px — Subs and Staff on the left, the tryouts beside the trials in progress on the right. One column below.
    <div className={cn('grid items-start gap-3', showTrials && 'xl:grid-cols-2')}>
        <div className="flex min-w-0 flex-col gap-3">
          {subsCard}
          {showTrials ? staffCard : <>{tryoutsCard}{staffCard}</>}
          {canEdit && <p className="text-xs text-ink-low">{t('lineup.staffNote')}</p>}
        </div>
        {showTrials && (
        <div className="flex min-w-0 flex-col gap-3">
        {tryoutsCard}
        <section aria-label={t('lineup.trials')} className="flex flex-col rounded-lg border border-rule bg-surface px-3 pb-2 pt-2.5">
          <div className="flex items-baseline justify-between pb-1.5 text-xs">
            <h3 className="font-semibold uppercase tracking-wider text-ink-low">{t('lineup.trials')}</h3>
            <Link to="/management?tab=trials" className="font-semibold text-brand hover:text-ink-hi">{t('lineup.trialsPage')} ›</Link>
          </div>
          {trials.length === 0 ? (
            <p className="border-t border-rule/50 py-2 text-sm text-ink-low">{t('lineup.emptyTrials')}</p>
          ) : (
            <ul>{sortByRole(trials).map((c) => {
              const n = gamesInPeriod(c.games, c.periodStart, c.periodEnd).length
              return (
                <li key={c.id} className="border-t border-rule/50 py-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-ink-hi">{c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName}</span>
                    <span className="shrink-0 text-xs text-ink-low">{t(`tryouts.roles.${c.role}`)}</span>
                  </div>
                  {(c.periodStart || c.periodEnd) && (
                    <p className="mt-0.5 text-xs tabular-nums text-ink-low">{[c.periodStart, c.periodEnd].map((d) => (d ? new Date(d).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : '…')).join(' → ')}</p>
                  )}
                  <div className="mt-0.5 flex items-center justify-between gap-3 text-xs">
                    <span className="text-ink-low">{c.guest && !c.guest.puuid ? t('lineup.notVerifiedShort') : t('lineup.games', { count: n })}</span>
                    <Link to={`/trial/${encodeURIComponent(group.id)}/${encodeURIComponent(c.id)}`} className="font-semibold text-link hover:underline">{t('lineup.trialSheet')} ›</Link>
                  </div>
                </li>
              )
            })}</ul>
          )}
        </section>
        </div>
        )}
    </div>
  )
}
