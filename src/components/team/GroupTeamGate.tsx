import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Users } from 'lucide-react'
import { Card } from '@/components/ui/card'
import type { Group } from '@/lib/collab'
import type { Team } from '@/lib/ipc'
import { isLegacyStaff } from '@/lib/permissions'
import { riotIdKey } from '@/lib/playerCard'
import { guestSyncInputs, teamSyncMembers } from '@/lib/tryoutsLogic'
import { planGroupTeamSync } from '@/lib/groupTeamSyncCore'
import { laneOf } from '@/lib/roleOrder'
import { useUserStore } from '@/store/useUserStore'
import { useCachedResource } from '@/hooks/useCachedResource'
import { OWN_TEAMS_KEY, groupKey } from '@/lib/groupQueries'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
const NO_TEAMS: Team[] = []

/** The group's team guests (decision 1), the full guest list on an older build without teamGuestsList. */
async function teamGuestsOf(groupId: string) {
  const api = window.api
  return await (api.teamGuestsList ?? api.guestsList)?.(groupId).catch(() => []) ?? []
}

/** This device's own teams, and the one that is the roster of `groupId`. */
export function useGroupTeam(groupId: string | null) {
  // Perf gain 3: this device's teams through the shared cache, so the Lobby shows the roster at once when it comes
  // back (the gate below still syncs it with the group, then reloads). Local data: emptied on a profile change.
  const q = useCachedResource<Team[]>(OWN_TEAMS_KEY, () => window.api.listTeams({ isOpponent: false }))
  const teams = q.data ?? (q.failed ? NO_TEAMS : null)
  const reloadTeams = q.load
  const reload = useCallback(async () => { await reloadTeams() }, [reloadTeams])
  const team = groupId ? teams?.find((t) => t.groupId === groupId) ?? null : null
  return { teams, team, loading: teams === null, reload }
}

/**
 * Makes this device's team for `group` match the group's players: created
 * (named after the group) and linked the first time, then players who
 * joined are added and members who left are removed. Returns the team.
 */
const inFlight = new Map<string, Promise<Team>>()
function syncGroupTeam(group: Group): Promise<Team> {
  // One sync per group at a time: two gates mounting together (or React's
  // dev double effect) must not create the team twice.
  const running = inFlight.get(group.id)
  if (running) return running
  const p = doSync(group).finally(() => inFlight.delete(group.id))
  inFlight.set(group.id, p)
  return p
}

async function doSync(group: Group): Promise<Team> {
  const teams = await window.api.listTeams({ isOpponent: false })
  let team = teams.find((x) => x.groupId === group.id) ?? null
  if (!team) {
    const created = await window.api.createTeam({ name: group.name, isOpponent: false })
    const linked = await window.api.linkTeamToGroup(created.id, group.id)
    team = linked ?? { ...created, groupId: group.id }
  }
  // The lanes the staff set on the roster the group published, if any.
  const shared = await window.api.teamGetShared?.(group.id).catch(() => null)
  const lanes = new Map<string, string>()
  for (const m of shared?.roster ?? []) {
    const key = riotIdKey(m.ign, m.tagLine)
    if (key) lanes.set(key, m.role)
  }
  const current = team.members ?? []
  const region = current.find((m) => m.region)?.region ?? 'EUW1'
  // 29/11: the lanes the staff published win over this device's (a lane changed on another device shows here).
  // 29/11 tryouts: the group's guests (no Ascend account) are team members too, listed FIRST so that a member who
  // declares a guest's Riot account cannot take the guest's place before the staff confirms the merge (Cyber B1).
  // 30/11 (decision 1): only the guests that count as players of the team (starter, sub, trial in progress).
  const guests = await teamGuestsOf(group.id)
  const g = guestSyncInputs(guests)
  // 02/12: a guest's lane (a trial's target role) wins over the published roster, which an older sync could have
  // filled with another lane (« Gridouu · Top » while trying Support).
  // 12/12 (DECISIONS « Un seul roster partout », rosterCore rule 2): a player the staff set no lane for takes the lane of
  // their profile (this device knows its own), not the first free lane (« ExCiiD · Top » while his profile says jungle).
  const me = useUserStore.getState().user
  const myKey = me ? riotIdKey(me.summonerName, me.tagLine) : null
  const myLane = laneOf(me?.mainRole)
  const plan = planGroupTeamSync(teamSyncMembers(group.members, guests), current, (k) => g.lanes.get(k) ?? lanes.get(k) ?? (myKey && k === myKey ? myLane : null), { adoptPublishedLanes: true })
  for (const id of plan.remove) await window.api.removeTeamMember(id)
  for (const m of plan.add) await window.api.addTeamMember(team.id, { ...m, region: g.platforms.get(riotIdKey(m.ign, m.tagLine) ?? '') ?? region })
  // #38: a player who renamed their Riot account (same puuid) keeps their team
  // member (history, pool, stats) — updated in place, not removed and re-added.
  for (const { id, ...change } of plan.update) await window.api.updateTeamMember(id, change)
  // A lane taken from the published roster is already published: no publish back for it alone. A guest's lane that
  // corrects the published one is published back, so the web and the other devices show it too.
  const keyOfMember = new Map(current.map((m) => [m.id, riotIdKey(m.ign, m.tagLine)]))
  const correctsPublished = plan.update.some((u) => {
    const k = keyOfMember.get(u.id)
    return !!u.role && !!k && g.lanes.has(k) && lanes.get(k) !== u.role
  })
  const ownChange = plan.add.length || plan.remove.length || correctsPublished
    || plan.update.some(({ id: _id, role: _role, ...rest }) => Object.keys(rest).length > 0)
  if (ownChange && isLegacyStaff(group.myRole, group.myStaffRoles)) {
    window.api.teamPublishToGroup?.(group.id, team.id).catch(() => { /* retried on the next change */ })
  }
  return team
}

/**
 * What the group-scoped team tabs render through (Stats collectives,
 * Espace d'équipe, Champion Pool, Draft Sim): the group's team, built from
 * the players who joined the group with their Riot account (19/11/2026 —
 * no team to pick or link by hand any more). Synced each time it mounts.
 *
 * 29/11 ("le lobby d'équipe ne change pas") : synced again when another member changes the group (its members,
 * roles or Riot IDs: the group list reloads, see RealtimeCacheBridge) or the team the staff published (a Realtime
 * `team` event: lanes), when the window comes back (30 s apart at most), and every 2 min while Realtime is down.
 */
export function GroupTeamGate({ group, children }: {
  group: Group
  children: (team: Team, reload: () => Promise<void>) => ReactNode
}) {
  const { t } = useTranslation()
  const { team, reload } = useGroupTeam(group.id)
  const [state, setState] = useState<'syncing' | 'ready' | 'failed'>('syncing')
  const [error, setError] = useState<string | null>(null)
  const guestsQ = useCachedResource<string>(groupKey(group.id, 'guestsKey'), async () => (await teamGuestsOf(group.id)).map((x) => `${x.id}:${x.puuid ?? ''}:${x.lane ?? ''}:${x.mergedUserId ?? ''}`).join('|'))
  const membersKey = (guestsQ.data ?? '') + '#' + group.members.map((m) => `${m.userId}:${m.role}:${m.riotId ?? ''}:${m.puuid ?? ''}:${m.alsoPlays ? 1 : 0}`).join('|')
  const run = useRef(0)
  const groupRef = useRef(group)
  groupRef.current = group

  const resync = useCallback((quiet: boolean) => {
    const id = ++run.current
    // A background re-sync keeps the roster on screen (no spinner); the first one shows the spinner.
    if (!quiet) setState('syncing')
    return syncGroupTeam(groupRef.current)
      .then(async () => { await reload(); if (id === run.current) setState('ready') })
      .catch((err: Error) => { if (id === run.current && !quiet) { setError(err.message); setState('failed') } })
  }, [reload])

  useEffect(() => {
    void resync(false)
    // group.id and membersKey are the triggers: the sync reads the group through groupRef.
  }, [group.id, membersKey, resync])

  // The staff's published team (lanes) changed elsewhere, or the window came back.
  useRealtimeRefresh(['team'], () => resync(true), 2 * 60_000, { groupId: group.id, immediate: false })

  if (state === 'syncing' && !team) return <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
  if (state === 'failed' && !team) {
    return <Card className="p-5 text-sm text-hextech-red">{t('team.sync.failed')}{error ? ` (${error})` : ''}</Card>
  }
  if (!team) return null
  if ((team.members ?? []).length === 0) {
    return (
      <Card className="flex items-start gap-3 p-5">
        <Users className="mt-0.5 h-5 w-5 shrink-0 text-hextech-gold" />
        <div>
          <h3 className="text-base text-hextech-text-bright">{t('team.sync.emptyTitle', { name: group.name })}</h3>
          <p className="mt-1 max-w-2xl text-sm text-hextech-text">{t('team.sync.emptyDesc')}</p>
        </div>
      </Card>
    )
  }
  return <>{children(team, reload)}</>
}
