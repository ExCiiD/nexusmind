import { useTranslation } from 'react-i18next'
import { AlertTriangle, Info, Loader2, LayoutDashboard } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { DashboardAlert, PlayerDashboardRow } from '@/lib/staffDashboard'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useVisiblePolling } from '@/hooks/useVisiblePolling'
import { REALTIME_BACKUP_POLL_MS } from '@/hooks/useRealtimeRefresh'
import { fetchStaffDashboard, staffDashboardKey } from '@/lib/staffQueries'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTryouts } from '@/lib/groupQueries'
import { nf } from '@/lib/format'
import { problemLabel } from '@/lib/problemLabel'
import { RoleBadges, RolesPicker } from '@/components/team/RolesPicker'
import type { RosterEntry } from '@/lib/trials'
import { canManageRoster } from '@/lib/permissions'
import { ChamferBox } from '@/components/ui/chamfer-box'
import { useDevAdminStore } from '@/lib/devadminStore'
import { PlayerAccountsButton, canLinkAccounts } from '@/components/team/StaffLinkedAccounts'
import { useCollab } from '@/hooks/useCollab'
import './StaffDashboardSection.css'

/** A column title whose computation is explained on hover (and on keyboard focus). */
function HelpHeader({ label, help }: { label: string; help: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex cursor-help items-center gap-1 uppercase tracking-wide underline decoration-hextech-text-dim/60 decoration-dotted underline-offset-4 hover:text-hextech-text-bright focus-visible:text-hextech-text-bright focus-visible:outline-none"
        >
          {label}
          <Info className="h-3 w-3 shrink-0" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="max-w-xs px-3 py-2 text-xs font-normal leading-relaxed">
        {help}
      </TooltipContent>
    </Tooltip>
  )
}

/** E2 (docs/PLAN_GESTION_EQUIPE.md): one box per player (06/12), shared by desktop + web. */
export function StaffDashboardSection({ staffGroups }: { staffGroups: Group[] }) {
  const { t } = useTranslation()
  // Audit beta.2: in the DevAdmin view the mood column stays empty on purpose (no wellbeing, Cyber DA1): say why.
  const devAdminOn = useDevAdminStore((st) => st.session !== null)
  const groupId = staffGroups[0]?.id ?? null
  // Cached (useCachedQuery): back on the dashboard, the rows show at once and refresh behind.
  const q = useCachedQuery<PlayerDashboardRow[]>(groupId ? staffDashboardKey(groupId) : null, () => fetchStaffDashboard(groupId!))
  const rows: PlayerDashboardRow[] | null = q.data ?? (q.error ? [] : null)
  // 30/11 (docs/contracts/roster.md): the same list as the Lobby (everyone officially in the group with a role). Someone without an
  // account or without data has a line too, saying so.
  const group = staffGroups[0]
  const rosterQ = useCachedResource<RosterEntry[]>(groupId ? groupKey(groupId, 'roster-all') : null, () => (window.api.groupRosterList ?? window.api.rosterList)(groupId!))
  const roster = rosterQ.data ?? []
  // Lot 25 (P4): the roster roles are a roster decision, the assistant coach does not take them (canManageRoster).
  const canEdit = !!group && canManageRoster(group.myRole, group.myStaffRoles, group.myCoachLevel)
  // 12/12: « Comptes » (comptes reliés par le staff), for the staff who may link (owner, coach, manager, analyst).
  const canLink = canLinkAccounts(group)
  const { nameOf } = useCollab()
  const byUser = new Map((rows ?? []).map((r) => [r.playerId, r]))
  const lines = roster.length > 0
    ? [...roster.map((e) => ({ entry: e as RosterEntry | null, row: e.userId ? byUser.get(e.userId) ?? null : null, id: e.userId ?? e.guestId ?? e.displayName, name: e.displayName })),
      ...(rows ?? []).filter((r) => !roster.some((e) => e.userId === r.playerId)).map((r) => ({ entry: null, row: r, id: r.playerId, name: r.displayName }))]
    : (rows ?? []).map((r) => ({ entry: null, row: r as PlayerDashboardRow | null, id: r.playerId, name: r.displayName }))
  // 29/11: the players' figures come from their own sync (not Realtime): read again when the window comes back
  // (30 s apart at most) and every 15 min while it stays open, never on a timer while hidden.
  const reload = q.reload
  useVisiblePolling(() => reload().catch(() => undefined), REALTIME_BACKUP_POLL_MS, !!groupId, false)

  if (staffGroups.length === 0) return null

  const alertLabel = (a: DashboardAlert) => t(`team.dashboard.alerts.${a}`)

  // 06/12 (user: « au lieu de mettre juste un tableau avec des lignes, faire une boîte par joueur »): one box a player,
  // all the same height, the columns aligned on one grid (the header row above the boxes), a chamfered corner. A line
  // without figures says why (in trial, staff, no linked account) instead of a bare « Pas de données ».
  const emptyReason = (entry: RosterEntry | null) => {
    if (entry && !entry.userId) return t('team.dashboard.empty.noAccount')
    if (entry?.roles.includes('tryout')) return t('team.dashboard.empty.tryout')
    if (entry && !entry.roles.some((r) => r === 'starter' || r === 'sub')) return t('team.dashboard.empty.staff')
    return t('team.dashboard.empty.noGames')
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <LayoutDashboard className="h-5 w-5 text-hextech-gold" />
            {t('team.dashboard.title', { defaultValue: 'Staff dashboard' })}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {rows === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
        ) : lines.length === 0 ? (
          <p className="text-sm text-hextech-text-dim">{t('team.dashboard.noPlayers', { defaultValue: 'No players in this group yet.' })}</p>
        ) : (
          <TooltipProvider delayDuration={150}>
          <div className="sd-wrap pb-1">
            <div className="sd-grid text-[13px]" role="table" aria-label={t('team.dashboard.title', { defaultValue: 'Staff dashboard' })}>
              <div className="sd-row sd-head" role="row">
                <span role="columnheader">{t('team.dashboard.col.player', { defaultValue: 'Player' })}</span>
                <span role="columnheader"><HelpHeader label={t('team.dashboard.col.form', { defaultValue: 'Form (10)' })} help={t('team.dashboard.colHelp.form')} /></span>
                <span role="columnheader">{devAdminOn
                  ? <HelpHeader label={t('team.dashboard.col.mood', { defaultValue: 'Mood' })} help={t('devAdmin.noWellbeingShort')} />
                  : t('team.dashboard.col.mood', { defaultValue: 'Mood' })}</span>
                <span role="columnheader"><HelpHeader label={t('team.dashboard.col.perfIndex', { defaultValue: 'Perf index' })} help={t('team.dashboard.colHelp.perfIndex')} /></span>
                <span role="columnheader">{t('team.dashboard.col.week', { defaultValue: 'This week' })}</span>
                <span role="columnheader">{t('team.dashboard.col.reviews', { defaultValue: 'Reviews' })}</span>
                <span role="columnheader">{t('team.dashboard.col.mistake', { defaultValue: 'Dominant mistake' })}</span>
                <span role="columnheader">{t('team.dashboard.col.objective', { defaultValue: 'Objective' })}</span>
                <span role="columnheader">{t('team.dashboard.col.alerts', { defaultValue: 'Alerts' })}</span>
              </div>
              {lines.map(({ entry, row: r, id, name }) => (
                <ChamferBox key={id} role="row" data-testid="staff-box" tone={!r ? 'muted' : r.alerts.length > 0 ? 'alert' : 'default'} innerClassName="sd-row sd-in">
                    <span role="cell" className="flex min-w-0 items-center gap-x-2 whitespace-nowrap">
                      <span className="truncate font-semibold text-ink-hi">{name}</span>
                      {entry && <RoleBadges roles={entry.roles} className="truncate" />}
                      {entry && canEdit && group && <RolesPicker group={group} entry={entry} onChanged={() => { invalidateGroupTryouts(group.id); void rosterQ.load() }} />}
                      {entry && r && canLink && group && <PlayerAccountsButton compact group={group} entry={entry} nameOf={nameOf} />}
                    </span>
                    {!r ? (
                      <span role="cell" className="sd-empty">
                        <span className="sd-empty-mark" aria-hidden />
                        {emptyReason(entry)}
                        {entry && canLink && group && <PlayerAccountsButton group={group} entry={entry} nameOf={nameOf} />}
                      </span>
                    ) : <>
                    <span role="cell" className="tabular-nums text-ink">
                      {r.winrateLast10 === null ? '—' : <span className="sd-num">{r.winrateLast10}%</span>}
                      {r.winrateVsTeamAvg !== null && r.winrateVsTeamAvg !== 0 && (
                        <span className={cn('ml-1 whitespace-nowrap text-[11px]', r.winrateVsTeamAvg > 0 ? 'text-win' : 'text-grave')} title={t('team.dashboard.vsTeam', { defaultValue: 'vs team' })}>
                          {r.winrateVsTeamAvg > 0 ? '+' : ''}{r.winrateVsTeamAvg}
                        </span>
                      )}
                    </span>
                    <span role="cell" className="tabular-nums text-ink" title={devAdminOn ? t('devAdmin.noWellbeingShort') : undefined}>{r.recentMood === null ? '—' : nf(r.recentMood, 1)}</span>
                    <span role="cell" className="flex items-center gap-2 text-ink">
                      {r.perfIndex === null ? '—' : <>
                        <span className="sd-num w-6 tabular-nums">{r.perfIndex}</span>
                        <span className="sd-bar" aria-hidden><i style={{ width: `${Math.max(0, Math.min(100, r.perfIndex))}%` }} /></span>
                      </>}
                    </span>
                    <span role="cell" className="whitespace-nowrap text-ink">{t('team.dashboard.games', { count: r.gamesThisWeek })}</span>
                    <span role="cell" className="whitespace-nowrap tabular-nums text-ink">
                      {r.reviewsDone}/{r.reviewsDone + r.reviewsPending}
                      {r.reviewsPending > 0 && <span className="ml-1 text-brand" title={`${r.reviewsPending} ${t('team.dashboard.pending', { defaultValue: 'pending' })}`}>({r.reviewsPending})</span>}
                    </span>
                    <span role="cell" data-col="mistake" data-label={t('team.dashboard.col.mistake', { defaultValue: 'Dominant mistake' })} className="sd-clamp text-ink" title={r.dominantMistake ? `${r.dominantMistake.label} (${r.dominantMistake.count})` : undefined}>
                      {r.dominantMistake ? <>{r.dominantMistake.label} <span className="text-ink-low">({r.dominantMistake.count})</span></> : <span className="text-ink-low">—</span>}
                    </span>
                    <span role="cell" data-col="objective" data-label={t('team.dashboard.col.objective', { defaultValue: 'Objective' })} className="sd-clamp text-ink" title={r.currentObjective ? problemLabel(t, r.currentObjective.problemId) : undefined}>
                      {r.currentObjective
                        ? `${problemLabel(t, r.currentObjective.problemId)}${r.currentObjective.verdict ? ` · ${t(`team.dashboard.verdict.${r.currentObjective.verdict}`)}` : ` · ${t('team.dashboard.verdict.active')}`}`
                        : <span className="text-ink-low">—</span>}
                    </span>
                    <span role="cell" data-col="alerts" data-label={t('team.dashboard.col.alerts', { defaultValue: 'Alerts' })} className="flex min-w-0 flex-wrap items-center gap-0.5">
                      {r.alerts.length === 0 ? <span className="text-ink-low">—</span> : r.alerts.map((a) => (
                        <span key={a} className="flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold bg-grave/10 text-grave">
                          <AlertTriangle className="h-3 w-3" aria-hidden />{alertLabel(a)}
                        </span>
                      ))}
                    </span>
                    </>}
                </ChamferBox>
              ))}
            </div>
          </div>
          </TooltipProvider>
        )}
      </CardContent>
    </Card>
  )
}
