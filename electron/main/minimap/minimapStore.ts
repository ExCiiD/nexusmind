/**
 * Local storage of the minimap readings (02/12). A DERIVED table, machine-local, never synced: positions only (no image,
 * no path to the video). Registered in the engine's registry (positionTrack.setMinimapPoints) so that every ledger of a
 * read game uses them.
 */
import { gzipSync, gunzipSync } from 'node:zlib'
import { getPrisma } from '../database'
import { setMinimapPoints } from '../../../src/lib/microReview/positionTrack'
import { MINIMAP_SPEC, type MinimapTrack } from './minimapCore'

export type MinimapStatus = 'ok' | 'no-video' | 'no-minimap' | 'no-icons' | 'no-match' | 'not-aligned' | 'ffmpeg-error'

let ready = false
export async function ensureMinimapTables(): Promise<void> {
  if (ready) return
  const prisma = getPrisma()
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "MinimapTrack" ("matchId" TEXT PRIMARY KEY, "v" INTEGER NOT NULL, "status" TEXT NOT NULL, "detail" TEXT, "offsetSec" REAL, "medianErr" INTEGER, "points" TEXT, "readAt" TEXT NOT NULL)')
  await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "MinimapMeta" ("key" TEXT PRIMARY KEY, "value" TEXT)')
  ready = true
}

export async function metaGet(key: string): Promise<string | null> {
  await ensureMinimapTables()
  const rows = await getPrisma().$queryRawUnsafe<Array<{ value: string | null }>>('SELECT value FROM "MinimapMeta" WHERE key = ?', key)
  return rows[0]?.value ?? null
}
export async function metaSet(key: string, value: string | null): Promise<void> {
  await ensureMinimapTables()
  await getPrisma().$executeRawUnsafe('INSERT OR REPLACE INTO "MinimapMeta" (key, value) VALUES (?, ?)', key, value)
}

/** Flat Int32 arrays per participant: [second, x, y, score, …] (about 160 KB a game in memory). */
const pack = (t: MinimapTrack): Record<number, Int32Array> =>
  Object.fromEntries(Object.entries(t.points).map(([pid, list]) => [Number(pid), Int32Array.from(list.flat())]))

export async function saveTrack(matchId: string, track: MinimapTrack | null, status: MinimapStatus, detail: string): Promise<void> {
  await ensureMinimapTables()
  const prisma = getPrisma()
  const points = track ? 'gz1:' + gzipSync(Buffer.from(JSON.stringify(track.points))).toString('base64') : null
  await prisma.$executeRawUnsafe('INSERT OR REPLACE INTO "MinimapTrack" (matchId, v, status, detail, offsetSec, medianErr, points, readAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    matchId, MINIMAP_SPEC.version, status, detail.slice(0, 500), track?.offsetSec ?? null, track?.medianErr ?? null, points, new Date().toISOString())
  if (track) {
    setMinimapPoints(matchId, pack(track))
    // The stored severities of that game's mistakes were read without the minimap: recompute them on next read.
    await prisma.$executeRawUnsafe('DELETE FROM "MistakeTierCache" WHERE gameId IN (SELECT id FROM "Game" WHERE matchId = ?)', matchId).catch(() => undefined)
  }
}

export async function trackRows(): Promise<Array<{ matchId: string; v: number; status: string; detail: string | null; readAt: string }>> {
  await ensureMinimapTables()
  return getPrisma().$queryRawUnsafe('SELECT matchId, v, status, detail, readAt FROM "MinimapTrack"')
}

/** Puts the most recent readings in the engine's registry (the oldest stay on disk: their games use the timeline). */
export async function loadRegistry(max = 200): Promise<number> {
  await ensureMinimapTables()
  const rows = await getPrisma().$queryRawUnsafe<Array<{ matchId: string; offsetSec: number; medianErr: number; points: string }>>(
    'SELECT matchId, offsetSec, medianErr, points FROM "MinimapTrack" WHERE status = \'ok\' AND v = ? AND points IS NOT NULL ORDER BY readAt DESC LIMIT ?', MINIMAP_SPEC.version, max)
  for (const r of rows) {
    try {
      const json = gunzipSync(Buffer.from(r.points.slice(4), 'base64')).toString('utf-8')
      setMinimapPoints(r.matchId, pack({ v: MINIMAP_SPEC.version, matchId: r.matchId, offsetSec: r.offsetSec, medianErr: r.medianErr, unitsPerPx: 0, points: JSON.parse(json) }))
    } catch { /* a bad row is skipped */ }
  }
  return rows.length
}
