import { useState } from 'react'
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

/** The lines' columns, the same in every section: name, « Externe » badge, lane, group role, status, the Rôles button. */
const LINE_GRID = 'grid grid-cols-[minmax(7rem,12rem)_4.75rem_5.5rem_minmax(5.5rem,8rem)_minmax(0,1fr)_3.75rem] gap-x-3'

/**
 * Under the starters' cards (tryouts-4): the subs, the players with no role yet (members and guests), and the trials
 * in progress. The staff (owner, coach, manager) change a line's role on the spot; players see it without the control.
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
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  // Every list in lane order, members before guests (DECISIONS 02/12). A member's lane is in the team roster.
  const laneOf = (r: RosterEntry) => r.lane ?? teamMembers?.find((m) => (r.puuid && m.puuid === r.puuid) || (r.riotId && m.ign && `${m.ign}#${m.tagLine ?? ''}`.toLowerCase() === r.riotId.toLowerCase()))?.role ?? null
  const ordered = (list: RosterEntry[]) => sortByRole(list, { roleOf: laneOf, isGuest: (r) => r.kind === 'guest' })
  const subs = ordered(roster.filter((r) => r.lineup === 'sub'))
  // 30/11 (docs/contracts/roster.md): everyone shown holds a role. Besides the starters (the cards): subs, tryouts, then the staff who do not play.
  const tryouts = ordered(roster.filter((r) => r.lineup !== 'sub' && r.roles.includes('tryout')))
  const staff = ordered(roster.filter((r) => !r.plays))
  const nameOf = (userId: string | null) => group.members.find((m) => m.userId === userId)?.displayName ?? '—'
  const relaunch = async (r: RosterEntry) => {
    setBusy(r.guestId)
    try { await window.api.guestResolve(r.guestId!); onChanged() } catch (err) { toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' }) } finally { setBusy(null) }
  }

  if (subs.length === 0 && tryouts.length === 0 && staff.length === 0 && trials.length === 0) return null
  const control = (r: RosterEntry) => canEdit && busy === null && <RolesPicker group={group} entry={r} onChanged={onChanged} />
  const line = (r: RosterEntry) => {
    const trial = r.kind === 'guest'
    const hint = trial && r.mergeCandidateUserId ? <Link to="/management?tab=trials" className="text-xs text-brand hover:text-ink-hi">{t('lineup.declares', { name: nameOf(r.mergeCandidateUserId) })} · {t('lineup.verify')} ›</Link>
      : trial && !r.puuid ? <span className="text-xs text-brand">{t('lineup.notVerified')}{canEdit && <> · <button className="underline" onClick={() => { void relaunch(r) }}>{t('tryouts.relaunch')}</button> ›</>}</span> : null
    return (
      // One column grid for every section (Subs, En essai, Staff: LINE_GRID): name, badge, lane, group role, status, Rôles.
      <li key={r.key ?? r.displayName} className={`${LINE_GRID} items-center border-t border-rule/50 py-1.5`}>
        <span className="truncate text-sm font-semibold text-ink-hi" title={r.displayName}>{r.displayName}</span>
        <span>{trial && <span className="rounded border border-rule px-1.5 text-xs text-ink-low">{t('tryouts.guestBadge')}</span>}</span>
        <span className="text-xs text-ink-low">{r.lane ? t(`tryouts.roles.${r.lane}`) : ''}</span>
        <span><RoleBadges roles={r.roles} skip={['sub', 'tryout']} /></span>
        <span className="min-w-0 text-right">{hint}</span>
        <span className="flex justify-end">{control(r)}</span>
      </li>
    )
  }
  return (
    // The trials beside the lines from 1280 px; under them below, so the lines' grid keeps room for the status.
    <div className="grid gap-6 border-t border-rule pt-4 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        {subs.length > 0 && <section aria-label={t('lineup.subs', { count: subs.length })}><h3 className="pb-1 text-xs text-ink-low">{t('lineup.subs', { count: subs.length })}</h3><ul>{subs.map(line)}</ul></section>}
        {tryouts.length > 0 && <section aria-label={t('lineup.tryouts', { count: tryouts.length })}><h3 className="pb-1 text-xs text-ink-low">{t('lineup.tryouts', { count: tryouts.length })}</h3><ul>{tryouts.map(line)}</ul></section>}
        {staff.length > 0 && <section aria-label={t('lineup.staff', { count: staff.length })}><h3 className="pb-1 text-xs text-ink-low">{t('lineup.staff', { count: staff.length })}</h3><ul>{staff.map(line)}</ul></section>}
        {canEdit && <p className="text-xs text-ink-low">{t('lineup.staffNote')}</p>}
      </div>
      {trials.length > 0 && (
        <section aria-label={t('lineup.trials')}>
          <div className="flex items-baseline justify-between pb-1 text-xs text-ink-low"><h3>{t('lineup.trials')}</h3><Link to="/management?tab=trials" className="font-semibold text-brand hover:text-ink-hi">{t('lineup.trialsPage')} ›</Link></div>
          <ul>{sortByRole(trials).map((c) => {
            const n = gamesInPeriod(c.games, c.periodStart, c.periodEnd).length
            return <li key={c.id} className="flex items-center justify-between gap-3 border-t border-rule/50 py-1.5 text-sm"><span className="font-semibold text-ink-hi">{c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName}</span><span className="text-xs text-ink-low">{t(`tryouts.roles.${c.role}`)} · {c.guest && !c.guest.puuid ? t('lineup.notVerifiedShort') : t('lineup.games', { count: n })}</span></li>
          })}</ul>
        </section>
      )}
    </div>
  )
}
