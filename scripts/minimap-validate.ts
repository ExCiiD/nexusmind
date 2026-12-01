/**
 * Validation of the minimap reading (02/12, RAPPORT_02-12_precision_positions.md § 8) on the user's recordings. READ
 * ONLY: the videos are only ever ffmpeg inputs; the database is a COPY.
 * Usage: npx tsx scripts/minimap-validate.ts <db copy> <icons dir> [--only=<matchId>] [--limit=N] [--out=<dir>]
 * For each recording linked to a cached game: read the minimap, then compare with exact timeline anchors (victims at
 * their kill, multikill killers, epic monster killers) never used by the alignment.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { readMinimap } from '../electron/main/minimap/minimapRead'
import type { MinimapTrack } from '../electron/main/minimap/minimapCore'

const [dbPath, iconsDir] = process.argv.slice(2)
if (!dbPath || !iconsDir) throw new Error('usage: minimap-validate.ts <db copy> <icons dir>')
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7)
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.slice(8)) || Infinity
const outDir = process.argv.find((a) => a.startsWith('--out='))?.slice(6)
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : NaN }
const dec = (s: string | null) => (s && s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString() : s)

const db = new DatabaseSync(dbPath, { readOnly: true })
const rows = db.prepare("SELECT r.filePath, g.matchId FROM Recording r JOIN Game g ON g.id = r.gameId WHERE r.filePath IS NOT NULL").all() as Array<{ filePath: string; matchId: string }>

/** Position of a participant at a game second from the track (nearest reading within 1 s). */
export function trackAt(t: MinimapTrack, pid: number, sec: number): { x: number; y: number } | null {
  const list = t.points[pid] ?? []
  let best: [number, number, number, number] | null = null
  for (const p of list) if (Math.abs(p[0] - sec) <= 1 && (!best || Math.abs(p[0] - sec) < Math.abs(best[0] - sec))) best = p
  return best ? { x: best[1], y: best[2] } : null
}

const allErr: Record<string, number[]> = { victim: [], special: [], monster: [] }
let n = 0
async function main(): Promise<void> {
for (const r of rows) {
  if (only && r.matchId !== only) continue
  if (n >= limit) break
  if (!existsSync(r.filePath)) { console.log(`${r.matchId}: video missing`); continue }
  const row = db.prepare('SELECT matchJson, timelineJson FROM MatchCache WHERE matchId = ?').get(r.matchId) as any
  if (!row?.timelineJson) { console.log(`${r.matchId}: no timeline`); continue }
  n++
  const match = JSON.parse(dec(row.matchJson)!), timeline = JSON.parse(dec(row.timelineJson)!)
  const stamp = r.filePath.match(/lol_(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/)
  const fileStart = stamp ? Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}Z`) : NaN
  const guess = Number.isFinite(fileStart) ? (match.info.gameStartTimestamp - fileStart) / 1000 : 60
  const res = await readMinimap({
    ffmpeg: ffmpegPath as unknown as string, file: r.filePath, matchId: r.matchId, match, timeline, offsetGuessSec: guess,
    iconOf: async (name) => { const f = join(iconsDir, `${name}.png`); return existsSync(f) ? f : null }, hwaccel: true,
  })
  const s = res.stats
  if (!res.track) { console.log(`${r.matchId}: FAILED ${res.failure} (${res.detail}) frames ${s.frames} in ${s.seconds}s`); continue }
  const t = res.track
  if (outDir) { mkdirSync(outDir, { recursive: true }); writeFileSync(join(outDir, `${r.matchId}.json`), JSON.stringify(t)); writeFileSync(join(outDir, `${r.matchId}.raw.json`), JSON.stringify(res.raw)) }
  // Exact anchors never used by the alignment.
  const ev = timeline.info.frames.flatMap((f: any) => f.events ?? [])
  const err: Record<string, number[]> = { victim: [], special: [], monster: [] }
  const push = (k: string, pid: number, ms: number, pos: any) => { const p = trackAt(t, pid, Math.round(ms / 1000) - 1); if (p && pos) { const e = Math.hypot(p.x - pos.x, p.y - pos.y); err[k].push(e); allErr[k].push(e) } }
  for (const e of ev) {
    if (e.type === 'CHAMPION_KILL') push('victim', e.victimId, e.timestamp, e.position)
    if (e.type === 'CHAMPION_SPECIAL_KILL' && e.killerId > 0) push('special', e.killerId, e.timestamp, e.position)
    if (e.type === 'ELITE_MONSTER_KILL' && e.killerId > 0) push('monster', e.killerId, e.timestamp, e.position)
  }


  const gameSec = Math.round(match.info.gameDuration)
  const cover = (team: number) => { const ids = match.info.participants.filter((p: any) => p.teamId === team).map((p: any) => p.participantId); return Math.round(100 * ids.reduce((s2: number, id: number) => s2 + (t.points[id]?.length ?? 0), 0) / (ids.length * gameSec)) }
  console.log(`${r.matchId}: offset ${t.offsetSec}s (guess ${Math.round(guess)}), snapshots median ${t.medianErr}, ${t.unitsPerPx} u/px, r=${s.iconRadius} size=${s.size} ${s.corner}; coverage blue ${cover(100)}% red ${cover(200)}%; kill victims p50 ${q(err.victim, 0.5)} p90 ${q(err.victim, 0.9)} (n ${err.victim.length}); ${s.frames} frames in ${s.seconds}s`)
}
}
void main().then(() => console.log(`\nALL: victims p50 ${q(allErr.victim, 0.5)} p75 ${q(allErr.victim, 0.75)} p90 ${q(allErr.victim, 0.9)} (n ${allErr.victim.length}); multikill killers p50 ${q(allErr.special, 0.5)} p90 ${q(allErr.special, 0.9)} (n ${allErr.special.length}); epic monster killers p50 ${q(allErr.monster, 0.5)} p90 ${q(allErr.monster, 0.9)} (n ${allErr.monster.length})`))
