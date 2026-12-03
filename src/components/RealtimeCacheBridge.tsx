import { useEffect, useRef } from 'react'
import { useCollab } from '@/hooks/useCollab'
import { groupKey, invalidateGroupCalendar, invalidateGroupRoles, invalidateGroupTasks, userKey } from '@/lib/groupQueries'
import { invalidateCached } from '@/lib/queryCache'
import type { RealtimeEvent } from '@/lib/realtimeCore'

/**
 * Realtime → page cache (Audit, beta.19 review): a change made by someone else marks the cached data it touches as
 * stale, so an open page refetches at once (still showing the old data meanwhile) and a page opened later does too.
 * Without it, a cached screen kept another member's change until its 30 s were up and it was opened again.
 *
 * Events of an `rls` table carry no group: every group of mine is refreshed for that topic. Bursts are debounced
 * (one pass per topic and group, 500 ms after the first event). The `POLL` catch-ups (Realtime back after a drop)
 * count like changes. Renders nothing. Mounted by the desktop (App.tsx) and the web (WebLayout.tsx).
 *
 * 29/11 (shared team data): a `members` change (the group, its members, roles, looks) reloads the group list every
 * screen reads (useCollab): the Lobby's roster then re-syncs (GroupTeamGate), and the player cards' looks refetch.
 */
const DEBOUNCE_MS = 500

export interface RealtimeCacheEffects {
  /** Reload the group list (useCollab): roles, members, names, logos. */
  reloadGroups: boolean
}

/** Pure, tested: what an event marks stale, and whether the group list must be read again. */
export function invalidateForRealtime(e: Pick<RealtimeEvent, 'topic' | 'groupId'>, myGroupIds: string[], myUserId: string | null = null): RealtimeCacheEffects {
  const groups = e.groupId ? [e.groupId] : myGroupIds
  let reloadGroups = false
  if (e.topic === 'members') {
    reloadGroups = true
    if (myUserId) invalidateCached(userKey(myUserId, 'member-looks'))
  }
  for (const gid of groups) {
    switch (e.topic) {
      case 'calendar':
        invalidateGroupCalendar(gid)
        break
      case 'team_sessions':
      case 'team_session_reviews':
        invalidateCached(groupKey(gid, 'sessions'))
        break
      case 'announcements':
        invalidateCached(groupKey(gid, 'announcements'))
        break
      case 'coaching':
        invalidateGroupTasks(gid)
        invalidateCached(groupKey(gid, 'trials'))
        break
      case 'members':
        // 03/12: a member's roles changed elsewhere (the Lobby on another device): the Planning's starters refetch.
        invalidateGroupRoles(gid)
        break
      default:
        // notifications: not in the page cache. members: the group list above. team: the Lobby and the team tabs
        // read local or uncached data and listen for it themselves (GroupTeamGate, useRealtimeRefresh).
        break
    }
  }
  return { reloadGroups }
}

export function RealtimeCacheBridge() {
  const { groups, myUserId, reload } = useCollab()
  const groupIdsRef = useRef<string[]>([])
  groupIdsRef.current = groups.map((g) => g.id)
  const userRef = useRef<string | null>(null)
  userRef.current = myUserId
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  useEffect(() => {
    const api = (window as unknown as { api?: { onCloudRealtime?: (cb: (e: RealtimeEvent) => void) => () => void } }).api
    if (!api?.onCloudRealtime) return
    const pending = new Map<string, Pick<RealtimeEvent, 'topic' | 'groupId'>>()
    let timer: ReturnType<typeof setTimeout> | null = null
    const off = api.onCloudRealtime((e) => {
      pending.set(`${e.topic}|${e.groupId ?? ''}`, { topic: e.topic, groupId: e.groupId })
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        let reloadGroups = false
        for (const ev of pending.values()) reloadGroups = invalidateForRealtime(ev, groupIdsRef.current, userRef.current).reloadGroups || reloadGroups
        pending.clear()
        if (reloadGroups) void reloadRef.current()
      }, DEBOUNCE_MS)
    })
    return () => {
      if (timer) clearTimeout(timer)
      off?.()
    }
  }, [])

  return null
}
