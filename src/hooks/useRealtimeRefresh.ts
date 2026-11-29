import { useEffect, useRef, useState } from 'react'
import { useVisiblePolling } from './useVisiblePolling'
import { createRefreshTrigger, type RealtimeStatus, type RealtimeTopic } from '@/lib/realtimeCore'

/** While Realtime is live, the screen's own poll only backs it up. */
export const REALTIME_BACKUP_POLL_MS = 15 * 60_000

/**
 * Drop-in for `useVisiblePolling` on screens that show Realtime tables (docs/contracts/realtime.md):
 * - runs `fn` about 1 s after a change of one of `topics` (several changes in a burst: one run) ;
 * - with `groupId`, only for that group's changes (POLL catch-ups of the user channel always count) ;
 * - keeps polling every `intervalMs` while Realtime is down or unavailable (older app, no window.api support),
 *   every 15 min while it is live.
 */
export function useRealtimeRefresh(topics: RealtimeTopic[], fn: () => unknown, intervalMs: number, opts: { enabled?: boolean; groupId?: string | null; /** false when the screen already loads on mount (no double load). */ immediate?: boolean } = {}): RealtimeStatus {
  const enabled = opts.enabled ?? true
  const [status, setStatus] = useState<RealtimeStatus>('stopped')
  const fnRef = useRef(fn)
  fnRef.current = fn
  const key = topics.join(',')

  useEffect(() => {
    const api = (window as unknown as { api?: Record<string, any> }).api
    if (!enabled || !api?.onCloudRealtime) return
    // Topic and group filter, one run per burst (realtimeCore, tested).
    const trigger = createRefreshTrigger({ topics: key.split(',') as RealtimeTopic[], groupId: opts.groupId, run: () => { void fnRef.current() } })
    const offEvent = api.onCloudRealtime((e: { topic: RealtimeTopic; groupId: string | null }) => trigger.onEvent(e))
    const offStatus = api.onCloudRealtimeStatus?.((s: RealtimeStatus) => setStatus(s))
    void api.cloudRealtimeStatus?.().then((s: RealtimeStatus) => setStatus(s)).catch(() => {})
    return () => {
      trigger.dispose()
      offEvent?.()
      offStatus?.()
    }
  }, [enabled, key, opts.groupId])

  useVisiblePolling(fn, status === 'live' ? Math.max(intervalMs, REALTIME_BACKUP_POLL_MS) : intervalMs, enabled, opts.immediate ?? true)
  return status
}

/** The fallback poll of the team screens while Realtime is not live (29/11): their data never waits 5 min. */
export const SHARED_SCREEN_POLL_MS = 2 * 60_000

/**
 * 29/11 ("le lobby d'équipe ne change pas") : a team screen that loads on mount reloads when another member changes
 * what it shows (a Realtime event of `topics`, of `groupId` when given, ~1 s after a burst), when the window comes
 * back (30 s apart at most), and every 2 min while Realtime is not live (15 min once it is). `load` must keep what
 * the screen shows while it reloads (no spinner, no reset of what the user is typing).
 */
export function useSharedDataRefresh(topics: RealtimeTopic[], load: () => unknown, opts: { groupId?: string | null; enabled?: boolean } = {}): RealtimeStatus {
  return useRealtimeRefresh(topics, load, SHARED_SCREEN_POLL_MS, { groupId: opts.groupId, enabled: opts.enabled, immediate: false })
}
