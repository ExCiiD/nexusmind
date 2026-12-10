/**
 * Staff XP on the web (DECISIONS 06/12 « XP du staff sur le serveur »). The server pays every group action by itself
 * (a trigger on the table the action writes, supabase/migrations/20261206180000_staff_xp_server.sql), so the web only
 * reads: the total (public.my_xp: local XP published by the desktop + staff XP), the history, and — after each of its
 * own writes — the rows paid since the last read, for the « +N XP · action » toast.
 */
import { sb, currentUserId } from './supabase'
import { isStaffXpServerMissing, type StaffXpApi, type StaffXpActionId, type StaffXpGained, type StaffXpHistoryRow } from '@/lib/staffXpCore'

interface LedgerRow { action: string; xp: number; created_at: string; revoked_at: string | null }

const listeners = new Set<(e: StaffXpGained) => void>()
/** Counter-audit N20: told once when a write pays nothing because the server has no staff XP yet. */
const pendingListeners = new Set<() => void>()
let pendingTold = false
let lastSeen: string | null = null
let timer: ReturnType<typeof setTimeout> | null = null

async function totals(): Promise<{ localXp: number; staffXp: number; totalXp: number } | null> {
  const { data, error } = await sb.rpc('my_xp')
  if (error) return null
  const r = (Array.isArray(data) ? data[0] : data) as { local_xp?: number; staff_xp?: number; total_xp?: number } | null
  return r ? { localXp: Number(r.local_xp ?? 0), staffXp: Number(r.staff_xp ?? 0), totalXp: Number(r.total_xp ?? 0) } : null
}

async function readNew(): Promise<void> {
  const uid = await currentUserId().catch(() => null)
  if (!uid) return
  if (!lastSeen) {
    const { data, error: first } = await sb.from('staff_xp_ledger').select('created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(1)
    if (first && isStaffXpServerMissing(first)) {
      if (!pendingTold && listeners.size > 0) { pendingTold = true; for (const l of pendingListeners) l() }
      return
    }
    lastSeen = (data?.[0] as { created_at?: string } | undefined)?.created_at ?? new Date(0).toISOString()
    return
  }
  if (listeners.size === 0) return
  const { data, error } = await sb.from('staff_xp_ledger').select('action, xp, created_at, revoked_at')
    .eq('user_id', uid).gt('created_at', lastSeen).is('revoked_at', null).order('created_at', { ascending: true }).limit(50)
  if (error && isStaffXpServerMissing(error)) {
    if (!pendingTold) { pendingTold = true; for (const l of pendingListeners) l() }
    return
  }
  if (error || !data || data.length === 0) return
  const rows = data as LedgerRow[]
  lastSeen = rows[rows.length - 1].created_at
  const total = (await totals())?.totalXp ?? 0
  for (const r of rows) for (const l of listeners) l({ action: r.action as StaffXpActionId, xp: r.xp, total })
}

/** Called after each write the web app makes (web/src/api.ts): one read, 800 ms after the last write of a burst. */
export function noteWebWrite(): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { timer = null; void readNew().catch(() => {}) }, 800)
}

/** Method names that write (domain prefix + verb): after them, the web looks for new XP. */
export const WEB_WRITE_METHOD = /(Create|Save|Add|Set|Update|Delete|Remove|Dismiss|Schedule|Decline|Cancel|Respond|Assign|Resolve|Invite|Attach|Reorder|Remind|Publish|Import|Finish|Start|End|Link|Merge|Submit|Request|Clear|Refresh|Upload|Join)(?![a-z])/

export const staffXpWebApi: StaffXpApi = {
  xpTotals: totals,
  xpHistory: async (limit = 30) => {
    const uid = await currentUserId().catch(() => null)
    if (!uid) return []
    const { data, error } = await sb.from('staff_xp_ledger').select('action, xp, created_at, revoked_at')
      .eq('user_id', uid).order('created_at', { ascending: false }).limit(limit)
    if (error) return []
    return (data as LedgerRow[]).map((r): StaffXpHistoryRow => ({ action: r.action, xp: r.xp, createdAt: r.created_at, revoked: r.revoked_at != null }))
  },
  onXpPending: (cb) => {
    pendingListeners.add(cb)
    return () => { pendingListeners.delete(cb) }
  },
  onXpGained: (cb) => {
    listeners.add(cb)
    if (!lastSeen) void readNew().catch(() => {})
    return () => { listeners.delete(cb) }
  },
}
