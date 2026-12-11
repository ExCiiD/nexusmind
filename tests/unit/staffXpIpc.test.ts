/**
 * Integration: electron/main/staffXp.ts on a throw-away SQLite database (every migration applied), for the LOCAL
 * actions (local teams, drafts, imports…). The ipcMain.handle hook pays after success only, once per object, takes back
 * on a delete within 24 h, and sends `xp:gained` to the window that made the call. Server actions are paid by Supabase
 * (scripts/test-staff-xp-server.mjs); here a server channel only asks for a sync, which is a no-op signed out.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { rmSync } from 'fs'
import { join } from 'path'

const h = vi.hoisted(() => {
  const { mkdtempSync } = require('fs') as typeof import('fs')
  const { tmpdir } = require('os') as typeof import('os')
  const { join } = require('path') as typeof import('path')
  const root = mkdtempSync(join(tmpdir(), 'nxm-staffxp-'))
  process.env.NEXUSMIND_DB_PATH = join(root, 'data', 'test.db')
  return { root, handlers: new Map<string, (...args: unknown[]) => unknown>() }
})

vi.mock('electron', () => {
  const ipcMain = { handle: (channel: string, fn: (...args: unknown[]) => unknown) => { h.handlers.set(channel, fn) }, on: () => {} }
  return {
    app: { isPackaged: false, getPath: () => join(h.root, 'userData'), getAppPath: () => process.cwd(), getVersion: () => '0.0.0-test' },
    ipcMain,
  }
})

vi.mock('../../electron/main/cloud/supabase', () => ({ getSessionUserId: async () => null, getSupabase: () => { throw new Error('no cloud in tests') } }))

import { ipcMain } from 'electron'
import { initDatabase, closeDatabase, getPrisma } from '../../electron/main/database'
import { installStaffXpHook, registerStaffXpHandlers, settleStaffXp, staffXpIdle } from '../../electron/main/staffXp'

const sent: Array<[string, unknown]> = []
const sender = { isDestroyed: () => false, send: (c: string, d: unknown) => { sent.push([c, d]) } }
const call = async (channel: string, ...args: unknown[]) => {
  const r = await h.handlers.get(channel)!({ sender }, ...args)
  await staffXpIdle() // the ledger write runs after the answer: wait for it, not for a fixed delay (flaky under load)
  return r
}
let userId = ''
const xp = async () => (await getPrisma().user.findUniqueOrThrow({ where: { id: userId } })).xp

beforeAll(async () => {
  await initDatabase()
  installStaffXpHook()
  registerStaffXpHandlers()
  // Stand-ins for real handlers (the hook only looks at the channel name and the outcome).
  ipcMain.handle('team:create', async (_e: unknown, input: { fail?: boolean; id: string }) => {
    if (input.fail) throw new Error('db')
    return { id: input.id }
  })
  ipcMain.handle('team:delete', async () => undefined)
  ipcMain.handle('tasks:create', async () => 'server-task')
  ipcMain.handle('replay:import-rofl', async (_e: unknown, ok: boolean) => (ok ? { ok: true, gameId: 'g', matchId: 'EUW1_9' } : { ok: false, reason: 'not-found' }))
  ipcMain.handle('tasks:list', async () => [])
  const u = await getPrisma().user.create({ data: { summonerName: 'Coach', puuid: 'puuid-coach', region: 'EUW1', nextAssessmentAt: new Date(), xp: 100 } })
  userId = u.id
})

afterAll(async () => {
  await closeDatabase()
  try { rmSync(h.root, { recursive: true, force: true }) } catch { /* Windows may hold the file */ }
})

describe('staff XP hook', () => {
  it('pays once after success, with a toast event, and never twice for the same object', async () => {
    expect(await call('team:create', { id: 't1' })).toEqual({ id: 't1' })
    expect(await xp()).toBe(115)
    expect(sent.at(-1)).toEqual(['xp:gained', { action: 'team_create', xp: 15, total: 115 }])
    await call('team:create', { id: 't1' })
    expect(await xp()).toBe(115)
  })

  it('pays nothing when the handler throws or reports a failure', async () => {
    await expect(call('team:create', { id: 't2', fail: true })).rejects.toThrow('db')
    await call('replay:import-rofl', false)
    expect(await xp()).toBe(115)
    await call('replay:import-rofl', true)
    expect(await xp()).toBe(123)
  })

  it('a delete within 24 h takes the XP back, and recreating the same object pays nothing', async () => {
    await call('team:delete', 't1')
    expect(await xp()).toBe(108)
    await call('team:create', { id: 't1' })
    expect(await xp()).toBe(108)
    const rows = await getPrisma().staffXpEntry.findMany({ where: { userId, action: 'team_create' } })
    expect(rows).toHaveLength(1)
    expect(rows[0].revokedAt).not.toBeNull()
  })

  it('channels outside the table are untouched; a server channel pays nothing locally', async () => {
    await call('tasks:list')
    expect(await xp()).toBe(108)
    expect(await call('tasks:create', 'g', { title: 'x' })).toBe('server-task')
    await new Promise((res) => setTimeout(res, 700)) // the debounced server sync runs, signed out: nothing
    expect(await xp()).toBe(108)
  })

  it('the daily cap holds across calls', async () => {
    const now = new Date()
    for (let i = 0; i < 15; i++) await settleStaffXp('team:create', [{}], { id: `cap-${i}` }, null, now)
    const today = await getPrisma().staffXpEntry.count({ where: { userId, action: 'team_create' } })
    expect(today).toBe(2) // t1 (taken back, still counted) + 1 more: team_create pays 2 a day
  })

  it('xp:history lists the newest first, taken-back rows marked', async () => {
    const rows = (await call('xp:history', 50)) as Array<{ action: string; revoked: boolean }>
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.some((r) => r.action === 'team_create' && r.revoked)).toBe(true)
  })
})
