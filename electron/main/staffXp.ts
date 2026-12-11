/**
 * Staff XP in the main process (DECISIONS 06/12 « XP du staff : toutes les actions », « XP du staff sur le serveur »;
 * table: src/lib/staffXpCore.ts).
 *
 * installStaffXpHook() wraps `ipcMain.handle` once, before the handlers are registered. After a handler has resolved
 * without a failure result:
 *   - a LOCAL action's channel (STAFF_XP_CHANNELS) is paid here, in the local ledger (Prisma StaffXpEntry) and the
 *     local XP (User.xp), like a game or a review;
 *   - a SERVER action's channel (STAFF_XP_SERVER_CHANNELS) was already paid by Supabase (a trigger on the table the
 *     action wrote, migration 20261206180000_staff_xp_server.sql): the desktop re-reads its new ledger rows (toasts) and
 *     its staff total (level).
 * The sender window gets `xp:gained` for each « +N XP · action » toast. XP never blocks nor changes the handler's answer:
 * any error is logged and dropped.
 *
 * Level (desktop and web): local XP + server staff XP. The desktop shows User.xp + the last staff total it read (cached
 * in userData, so offline it does not drop), and publishes its local XP (public.set_my_local_xp) for the web.
 * Once per cloud account, the staff XP a dev build paid locally for server actions moves to the server
 * (public.import_local_staff_xp) and leaves the local XP.
 */
import { app, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { getPrisma } from './database'
import { getSupabase, getSessionUserId } from './cloud/supabase'
import { validatedHandle } from './ipc/validate'
import { z } from 'zod'
import {
  STAFF_XP_ACTIONS, STAFF_XP_CHANNELS, STAFF_XP_SERVER_CHANNELS, decideAwards, decideRevokes, isFailedResult, startOfLocalDay,
  type StaffXpActionId, type StaffXpGrant, type StaffXpGained as StaffXpGainedEvent, type StaffXpHistoryRow,
  isStaffXpServerMissing,
} from '../../src/lib/staffXpCore'

let installed = false
/** The XP writes still running after their IPC answer (the hook does not make the renderer wait for them). */
const settling = new Set<Promise<unknown>>()

/** Resolves once every XP write started by the hook is done: tests wait on this instead of a fixed delay. */
export async function staffXpIdle(): Promise<void> {
  while (settling.size > 0) await Promise.allSettled([...settling])
}
const SERVER_CHANNELS = new Set(STAFF_XP_SERVER_CHANNELS)

/** Wraps ipcMain.handle so the listed channels pay XP after success. Call before any register*Handlers(). */
export function installStaffXpHook(): void {
  if (installed) return
  installed = true
  const original = ipcMain.handle.bind(ipcMain)
  ipcMain.handle = ((channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) => {
    const local = STAFF_XP_CHANNELS[channel]
    const server = SERVER_CHANNELS.has(channel)
    if (!local && !server) return original(channel, listener)
    return original(channel, async (event, ...args) => {
      const result = await listener(event, ...args)
      if (!isFailedResult(result)) {
        if (local) {
          const p = settleStaffXp(channel, args, result, event.sender)
          settling.add(p)
          void p.finally(() => settling.delete(p))
        }
        else scheduleServerSync(event.sender)
      }
      return result
    })
  }) as typeof ipcMain.handle
}

async function activeUser(): Promise<{ id: string; xp: number } | null> {
  return getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true, xp: true } })
}

// ── Local actions ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Pays or takes back what one successful call of a LOCAL channel is worth. Exported for tests. */
export async function settleStaffXp(channel: string, args: readonly unknown[], result: unknown, sender?: WebContents | null, now = new Date()): Promise<StaffXpGainedEvent[]> {
  const rule = STAFF_XP_CHANNELS[channel]
  if (!rule) return []
  try {
    const user = await activeUser()
    if (!user) return []
    const revoke = rule.revoke?.(args, result)
    if (revoke && revoke.objectIds.length > 0) await revokeEntries(user.id, revoke.actions, revoke.objectIds, now)
    const grant = rule.earn?.(args, result)
    if (!grant || grant.objectIds.length === 0 || STAFF_XP_ACTIONS[grant.action]?.where !== 'local') return []
    const gained = await award(user.id, grant, now)
    if (sender && !sender.isDestroyed()) for (const g of gained) sender.send('xp:gained', { ...g, total: g.total + cachedStaffXp(user.id) })
    if (gained.length > 0) schedulePublishLocalXp()
    return gained
  } catch (err) {
    console.warn('[staffXp]', channel, err instanceof Error ? err.message : err)
    return []
  }
}

async function award(userId: string, grant: StaffXpGrant, now: Date): Promise<StaffXpGainedEvent[]> {
  const prisma = getPrisma()
  const [existing, today] = await Promise.all([
    prisma.staffXpEntry.findMany({ where: { userId, action: grant.action, objectId: { in: grant.objectIds } } }),
    prisma.staffXpEntry.findMany({ where: { userId, createdAt: { gte: startOfLocalDay(now) } } }),
  ])
  const decisions = decideAwards(grant, existing, today)
  const out: StaffXpGainedEvent[] = []
  for (const d of decisions) {
    try {
      const total = await prisma.$transaction(async (tx) => {
        await tx.staffXpEntry.create({ data: { userId, action: d.action, objectId: d.objectId, xp: d.xp, createdAt: now } })
        const u = await tx.user.update({ where: { id: userId }, data: { xp: { increment: d.xp } }, select: { xp: true } })
        return u.xp
      })
      out.push({ action: d.action, xp: d.xp, total })
    } catch (err) {
      // P2002: another call paid the same object a moment ago (double click): nothing more.
      if ((err as { code?: string }).code !== 'P2002') throw err
    }
  }
  return out
}

async function revokeEntries(userId: string, actions: StaffXpActionId[], objectIds: string[], now: Date): Promise<void> {
  const prisma = getPrisma()
  const rows = await prisma.staffXpEntry.findMany({ where: { userId, action: { in: actions }, objectId: { in: objectIds } } })
  for (const r of decideRevokes(rows, now)) {
    await prisma.$transaction(async (tx) => {
      const done = await tx.staffXpEntry.updateMany({ where: { id: r.id, revokedAt: null }, data: { revokedAt: now } })
      if (done.count === 0) return
      const u = await tx.user.findUnique({ where: { id: userId }, select: { xp: true } })
      await tx.user.update({ where: { id: userId }, data: { xp: Math.max(0, (u?.xp ?? 0) - r.xp) } })
    })
  }
}

// ── Server actions: cached total, toasts, published local XP ──────────────────────────────────────────────────────

interface StaffXpCache { localUserId: string; cloudUserId: string; staffXp: number; lastSeen: string | null; imported: boolean }
let cache: StaffXpCache | null = null
const cacheFile = () => join(app.getPath('userData'), 'staff-xp.json')

function loadCache(): StaffXpCache | null {
  if (cache) return cache
  try {
    if (existsSync(cacheFile())) cache = JSON.parse(readFileSync(cacheFile(), 'utf8')) as StaffXpCache
  } catch { cache = null }
  return cache
}
function saveCache(c: StaffXpCache): void {
  cache = c
  try { writeFileSync(cacheFile(), JSON.stringify(c)) } catch { /* the cache is only a convenience */ }
}

/** The last server staff total this PC read for this local profile (0 when never read). Sync; used by user:get. */
export function cachedStaffXp(localUserId: string): number {
  const c = loadCache()
  return c && c.localUserId === localUserId ? c.staffXp : 0
}

interface LedgerRowDb { action: string; xp: number; created_at: string; revoked_at: string | null }

/** Counter-audit N20: the server has no staff XP (migration not applied): not asked again before this. */
const SERVER_MISSING_RETRY_MS = 60 * 60_000
let serverMissingUntil = 0
/** Windows already told this session that group actions pay nothing yet. */
const toldPending = new WeakSet<WebContents>()
function tellPending(senders: readonly WebContents[]): void {
  for (const s of senders) {
    if (s.isDestroyed() || toldPending.has(s)) continue
    toldPending.add(s)
    s.send('xp:pending')
  }
}
/** For the tests. */
export function resetStaffXpServerForTests(): void { serverMissingUntil = 0 }

let syncTimer: ReturnType<typeof setTimeout> | null = null
const pendingSenders = new Set<WebContents>()
/** A burst of actions (a bracket import, a roster edit) becomes one read, 600 ms after the last one. */
export function scheduleServerSync(sender?: WebContents | null): void {
  if (sender) pendingSenders.add(sender)
  if (syncTimer) clearTimeout(syncTimer)
  syncTimer = setTimeout(() => {
    syncTimer = null
    const senders = [...pendingSenders]
    pendingSenders.clear()
    if (Date.now() < serverMissingUntil) { tellPending(senders); return }
    void syncServerXp(senders).catch((err) => {
      // Counter-audit N20: no staff XP on the server yet: said once (no warning after each action), asked again in an hour.
      if (isStaffXpServerMissing(err)) { serverMissingUntil = Date.now() + SERVER_MISSING_RETRY_MS; tellPending(senders); return }
      console.warn('[staffXp] sync', err instanceof Error ? err.message : err)
    })
  }, 600)
}

/**
 * Reads the staff XP the server paid since the last read (toasts to `senders`), the staff total, publishes the local
 * XP, and — once per cloud account — moves the local ledger's server actions to the server. Returns the new rows.
 */
export async function syncServerXp(senders: readonly WebContents[] = []): Promise<StaffXpGainedEvent[]> {
  const [cloudUid, user] = await Promise.all([getSessionUserId(), activeUser()])
  if (!cloudUid || !user) return []
  const sb = getSupabase()
  let c = loadCache()
  if (!c || c.cloudUserId !== cloudUid || c.localUserId !== user.id) c = { localUserId: user.id, cloudUserId: cloudUid, staffXp: 0, lastSeen: null, imported: false }

  if (!c.imported) c = { ...c, imported: await importLocalLedger(user.id) }
  const local = await activeUser()

  const fresh: LedgerRowDb[] = []
  if (c.lastSeen) {
    const { data, error } = await sb.from('staff_xp_ledger').select('action, xp, created_at, revoked_at')
      .eq('user_id', cloudUid).gt('created_at', c.lastSeen).is('revoked_at', null).order('created_at', { ascending: true }).limit(50)
    if (error) throw error
    fresh.push(...((data ?? []) as LedgerRowDb[]))
  }
  const [{ data: totals, error: e2 }] = await Promise.all([
    sb.rpc('my_xp'),
    sb.rpc('set_my_local_xp', { p_xp: Math.max(0, Math.min(10_000_000, local?.xp ?? 0)) }),
  ])
  if (e2) throw e2
  const row = (Array.isArray(totals) ? totals[0] : totals) as { staff_xp?: number } | null
  const staffXp = Number(row?.staff_xp ?? c.staffXp)
  let lastSeen = c.lastSeen
  if (!lastSeen) {
    // First read: start from the newest row, without toasting the past.
    const { data } = await sb.from('staff_xp_ledger').select('created_at').eq('user_id', cloudUid).order('created_at', { ascending: false }).limit(1)
    lastSeen = (data?.[0] as { created_at?: string } | undefined)?.created_at ?? new Date(0).toISOString()
  }
  if (fresh.length > 0) lastSeen = fresh[fresh.length - 1].created_at
  saveCache({ ...c, staffXp, lastSeen })

  const total = (local?.xp ?? 0) + staffXp
  const events = fresh.map((r) => ({ action: r.action as StaffXpActionId, xp: r.xp, total }))
  for (const s of senders) if (!s.isDestroyed()) for (const e of events) s.send('xp:gained', e)
  return events
}

/** Once per cloud account: the local ledger's SERVER actions (dev builds of 06/12) move to the server. */
async function importLocalLedger(localUserId: string): Promise<boolean> {
  const prisma = getPrisma()
  const serverActions = Object.entries(STAFF_XP_ACTIONS).filter(([, a]) => a.where === 'server').map(([id]) => id)
  const rows = await prisma.staffXpEntry.findMany({ where: { userId: localUserId, action: { in: serverActions }, revokedAt: null } })
  if (rows.length === 0) return true
  const { data, error } = await getSupabase().rpc('import_local_staff_xp', {
    p_rows: rows.slice(0, 500).map((r) => ({ action: r.action, objectId: r.objectId, createdAt: r.createdAt.toISOString() })),
  })
  // ALREADY_IMPORTED: done from another run; the local rows go, the XP they carried stays local (rare, dev builds only).
  if (error && !/ALREADY_IMPORTED/.test(error.message)) throw error
  const accepted = error ? 0 : Number(data ?? 0)
  await prisma.$transaction(async (tx) => {
    if (accepted > 0) {
      const u = await tx.user.findUnique({ where: { id: localUserId }, select: { xp: true } })
      await tx.user.update({ where: { id: localUserId }, data: { xp: Math.max(0, (u?.xp ?? 0) - accepted) } })
    }
    await tx.staffXpEntry.deleteMany({ where: { userId: localUserId, action: { in: serverActions } } })
  })
  return true
}

let publishTimer: ReturnType<typeof setTimeout> | null = null
/** The local XP changed (a game, a review, a local action): the web shows it after the next publish (≤ 1 per minute). */
export function schedulePublishLocalXp(): void {
  if (publishTimer) return
  publishTimer = setTimeout(() => { publishTimer = null; scheduleServerSync() }, 60_000)
}

// ── History ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The profile's XP history: the latest staff actions paid (server and local), newest first, taken-back rows marked. */
export async function staffXpHistory(limit = 30): Promise<StaffXpHistoryRow[]> {
  const user = await activeUser()
  if (!user) return []
  const local = (await getPrisma().staffXpEntry.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: limit }))
    .map((r) => ({ action: r.action, xp: r.xp, createdAt: r.createdAt.toISOString(), revoked: r.revokedAt != null }))
  let server: StaffXpHistoryRow[] = []
  const cloudUid = await getSessionUserId().catch(() => null)
  if (cloudUid) {
    const { data } = await getSupabase().from('staff_xp_ledger').select('action, xp, created_at, revoked_at')
      .eq('user_id', cloudUid).order('created_at', { ascending: false }).limit(limit)
    server = ((data ?? []) as LedgerRowDb[]).map((r) => ({ action: r.action, xp: r.xp, createdAt: r.created_at, revoked: r.revoked_at != null }))
  }
  return [...server, ...local].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, limit)
}

export function registerStaffXpHandlers(): void {
  validatedHandle('xp:history', z.tuple([z.number().int().min(1).max(100).optional()]), (_e, limit) => staffXpHistory(limit ?? 30))
  validatedHandle('xp:totals', z.tuple([]), async () => {
    const user = await activeUser()
    if (!user) return null
    const staffXp = cachedStaffXp(user.id)
    return { localXp: user.xp, staffXp, totalXp: user.xp + staffXp }
  })
}

/** At start-up and after signing in: first read of the server XP (no toast), import, publish. */
export function startStaffXpSync(): void {
  setTimeout(() => scheduleServerSync(), 20_000)
}
