import { describe, it, expect, vi } from 'vitest'

// Item I (19/11/2026): Supabase budget of ≤ 3 requests a minute at rest. The sync service sends 2 per cycle.
vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] }, app: { on: () => {}, getPath: () => '' } }))
vi.mock('../../electron/main/database', () => ({ getPrisma: () => { throw new Error('not used') } }))
vi.mock('../../electron/main/cloud/supabase', () => ({ getSupabase: () => ({}), isCloudConfigured: () => false, getSessionUserId: async () => null }))

const { nextSyncDelay, syncOnFocus, FOCUS_SYNC_MIN_GAP_MS } = await import('../../electron/main/sync/syncService')

describe('sync cadence', () => {
  it('Realtime live: team sessions come as events, the pull slows to 1 min (live session) or 5 min', () => {
    expect(nextSyncDelay(true, false, true)).toBe(5 * 60_000)
    expect(nextSyncDelay(true, true, true)).toBe(60_000)
    expect(nextSyncDelay(false, false, true)).toBe(5 * 60_000)
  })

  it('60 s at rest, 15 s while a team session is live', () => {
    expect(nextSyncDelay(true, false)).toBe(60_000)
    expect(nextSyncDelay(true, true)).toBe(15_000)
  })
  it('window hidden: 5 min, or 60 s while a team session is live (end-of-game flow)', () => {
    expect(nextSyncDelay(false, false)).toBe(5 * 60_000)
    expect(nextSyncDelay(false, true)).toBe(60_000)
  })
  it('at rest, visible: 2 requests per cycle stay within 3 a minute', () => {
    const perMinute = (2 * 60_000) / nextSyncDelay(true, false)
    expect(perMinute).toBeLessThanOrEqual(3)
  })

  it('29/11: a window coming back syncs now when the last cycle is a minute old, even with Realtime live (5 min wait)', () => {
    const visible = nextSyncDelay(true, false, true)
    expect(syncOnFocus(FOCUS_SYNC_MIN_GAP_MS, 5 * 60_000, visible)).toBe(true)
    expect(syncOnFocus(10_000, 5 * 60_000, visible)).toBe(false) // switching windows: no burst
    // Hidden mode (5 min) back to visible (60 s): at once, as before.
    expect(syncOnFocus(5_000, 5 * 60_000, nextSyncDelay(true, false))).toBe(true)
  })
})
