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

/** E2 (docs/PLAN_GESTION_EQUIPE.md): one row per player, shared by desktop + web. */
export function StaffDashboardSection({ staffGroups }: { staffGroups: Group[] }) {
  const { t } = useTranslation()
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
          <div className="overflow-x-auto">
            {/* Layout audit 02/12: 13 px, one line a player (the « vs team » and « pending » words in the tooltip). */}
            <table className="w-full text-[13px] [&_td]:py-1 [&_th]:py-1.5">
              <thead>
                <tr className="border-b border-hextech-border-dim text-left text-xs uppercase tracking-wide text-hextech-text-dim">
                  <th className="py-2 pr-3">{t('team.dashboard.col.player', { defaultValue: 'Player' })}</th>
                  <th className="py-2 pr-3">
                    <HelpHeader label={t('team.dashboard.col.form', { defaultValue: 'Form (10)' })} help={t('team.dashboard.colHelp.form')} />
                  </th>
                  <th className="py-2 pr-3">{t('team.dashboard.col.mood', { defaultValue: 'Mood' })}</th>
                  <th className="py-2 pr-3">
                    <HelpHeader label={t('team.dashboard.col.perfIndex', { defaultValue: 'Perf index' })} help={t('team.dashboard.colHelp.perfIndex')} />
                  </th>
                  <th className="py-2 pr-3">{t('team.dashboard.col.week', { defaultValue: 'This week' })}</th>
                  <th className="py-2 pr-3">{t('team.dashboard.col.reviews', { defaultValue: 'Reviews' })}</th>
                  <th className="py-2 pr-3">{t('team.dashboard.col.mistake', { defaultValue: 'Dominant mistake' })}</th>
                  <th className="py-2 pr-3">{t('team.dashboard.col.objective', { defaultValue: 'Objective' })}</th>
                  <th className="py-2">{t('team.dashboard.col.alerts', { defaultValue: 'Alerts' })}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map(({ entry, row: r, id, name }) => (
                  <tr key={id} className="border-b border-hextech-border-dim/50">
                    <td className="py-2 pr-3 font-medium text-hextech-text-bright">
                      <span className="flex items-center gap-x-2 whitespace-nowrap">{name}{entry && <RoleBadges roles={entry.roles} />}{entry && canEdit && group && <RolesPicker group={group} entry={entry} onChanged={() => { invalidateGroupTryouts(group.id); void rosterQ.load() }} />}</span>
                    </td>
                    {!r ? <td colSpan={8} className="py-2 text-ink-low">{t('rosterRoles.noData')}</td> : <>
                    <td className="py-2 pr-3 text-hextech-text">
                      {r.winrateLast10 === null ? '—' : `${r.winrateLast10}%`}
                      {r.winrateVsTeamAvg !== null && r.winrateVsTeamAvg !== 0 && (
                        <span className={cn('ml-1 whitespace-nowrap text-[11px]', r.winrateVsTeamAvg > 0 ? 'text-hextech-green' : 'text-[#E24C3A]')} title={t('team.dashboard.vsTeam', { defaultValue: 'vs team' })}>
                          {r.winrateVsTeamAvg > 0 ? '+' : ''}{r.winrateVsTeamAvg}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-hextech-text">
                      {r.recentMood === null ? '—' : nf(r.recentMood, 1)}
                    </td>
                    <td className="py-2 pr-3 text-hextech-text">
                      {r.perfIndex === null ? '—' : r.perfIndex}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-3 text-hextech-text">{t('team.dashboard.games', { count: r.gamesThisWeek })}</td>
                    <td className="py-2 pr-3 text-hextech-text">
                      {r.reviewsDone}/{r.reviewsDone + r.reviewsPending}
                      {r.reviewsPending > 0 && <span className="ml-1 whitespace-nowrap text-hextech-gold" title={`${r.reviewsPending} ${t('team.dashboard.pending', { defaultValue: 'pending' })}`}>({r.reviewsPending})</span>}
                    </td>
                    <td className="max-w-[12rem] truncate py-2 pr-3 text-hextech-text" title={r.dominantMistake ? `${r.dominantMistake.label} (${r.dominantMistake.count})` : undefined}>
                      {r.dominantMistake ? `${r.dominantMistake.label} (${r.dominantMistake.count})` : '—'}
                    </td>
                    <td className="max-w-[13rem] truncate py-2 pr-3 text-hextech-text">
                      {r.currentObjective
                        ? `${problemLabel(t, r.currentObjective.problemId)}${r.currentObjective.verdict ? ` · ${t(`team.dashboard.verdict.${r.currentObjective.verdict}`)}` : ` · ${t('team.dashboard.verdict.active')}`}`
                        : '—'}
                    </td>
                    <td className="py-2">
                      {r.alerts.length === 0 ? (
                        <span className="text-hextech-text-dim">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {r.alerts.map((a) => (
                            <span key={a} className={cn('flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium', 'bg-[#E24C3A]/10 text-[#E24C3A]')}>
                              <AlertTriangle className="h-3 w-3" />{alertLabel(a)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    </>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </TooltipProvider>
        )}
      </CardContent>
    </Card>
  )
}
