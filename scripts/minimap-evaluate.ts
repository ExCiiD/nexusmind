/**
 * Evaluation of the minimap readings (02/12, RAPPORT_02-12_precision_positions.md § 8), offline, from the raw readings
 * saved by minimap-validate.ts (--out). Usage: npx tsx scripts/minimap-evaluate.ts <db copy> <tracks dir>
 * 1. Accuracy against exact timeline anchors never used by the alignment (kill victims, multikill killers, epic monster
 *    killers), by correlation score band, before and after the cleaning: the anchor radius per band.
 * 2. Coverage: share of game seconds with a reading, allies / enemies of the recording player.
 * 3. Before / after: share of ward placements and of prio-window positions whose confidence radius is ≤ 1 470 / 3 700,
 *    on these games, without and with the readings.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanReadings, type MinimapTrack } from '../electron/main/minimap/minimapCore'
import { setMinimapPoints } from '../src/lib/microReview/positionTrack'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'
import { wardReads } from '../src/lib/microReview/wardReads'

const [dbPath, dir] = process.argv.slice(2)
if (!dbPath || !dir) throw new Error('usage: minimap-evaluate.ts <db copy> <tracks dir>')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : NaN }
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const dec = (s: string | null) => (s && s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString() : s)
const db = new DatabaseSync(dbPath, { readOnly: true })
const rows = db.prepare('SELECT r.filePath, g.matchId, g.champion FROM Recording r JOIN Game g ON g.id = r.gameId WHERE r.filePath IS NOT NULL').all() as Array<{ matchId: string; champion: string }>

const BANDS = [[90, 101], [85, 90], [80, 85], [75, 80], [70, 75], [0, 70]] as const
const band = (s: number) => BANDS.findIndex(([a, b]) => s >= a && s < b)
const errRaw = BANDS.map(() => [] as number[]), errClean = BANDS.map(() => [] as number[])
const cover = { ally: [0, 0], enemy: [0, 0] }
const share = { wardOld: [] as number[], wardNew: [] as number[], prioOld: [] as number[], prioNew: [] as number[] }
let games = 0
for (const r of rows) {
  const f = join(dir, `${r.matchId}.raw.json`)
  if (!existsSync(f)) continue
  const raw = JSON.parse(readFileSync(f, 'utf-8')) as MinimapTrack
  const row = db.prepare('SELECT matchJson, timelineJson FROM MatchCache WHERE matchId = ?').get(r.matchId) as any
  const match = JSON.parse(dec(row.matchJson)!), timeline = JSON.parse(dec(row.timelineJson)!)
  games++
  const clean: Record<number, Array<[number, number, number, number]>> = {}
  for (const [pid, list] of Object.entries(raw.points)) clean[Number(pid)] = cleanReadings(list)
  // 1. accuracy against exact anchors
  const at = (pts: Array<[number, number, number, number]> | undefined, sec: number) => pts?.find((p) => p[0] === sec) ?? pts?.find((p) => Math.abs(p[0] - sec) <= 1) ?? null
  const ev = timeline.info.frames.flatMap((fr: any) => fr.events ?? [])
  const check = (pid: number, ms: number, pos: any) => {
    if (!pos) return
    const sec = Math.round(ms / 1000) - 1
    for (const [src, out] of [[raw.points, errRaw], [clean, errClean]] as const) {
      const p = at((src as any)[pid], sec)
      if (p) out[band(p[3])].push(Math.hypot(p[1] - pos.x, p[2] - pos.y))
    }
  }
  for (const e of ev) {
    if (e.type === 'CHAMPION_KILL') check(e.victimId, e.timestamp, e.position)
    if (e.type === 'CHAMPION_SPECIAL_KILL' && e.killerId > 0) check(e.killerId, e.timestamp, e.position)
    if (e.type === 'ELITE_MONSTER_KILL' && e.killerId > 0) check(e.killerId, e.timestamp, e.position)
  }
  // 2. coverage
  const me = match.info.participants.find((p: any) => p.championName === r.champion)
  const dur = Math.round(match.info.gameDuration)
  for (const p of match.info.participants) {
    const k = p.teamId === me?.teamId ? 'ally' : 'enemy'
    cover[k][0] += clean[p.participantId]?.length ?? 0; cover[k][1] += dur
  }
  // 3. before / after on wards and prio windows
  for (const withMm of [false, true]) {
    setMinimapPoints(r.matchId, withMm ? Object.fromEntries(Object.entries(clean).map(([pid, l]) => [Number(pid), l.flat()])) : null)
    const tr = buildLedgerTrack(match, timeline)!
    const w = withMm ? share.wardNew : share.wardOld, pr = withMm ? share.prioNew : share.prioOld
    for (const e of tr.events) if (e.type === 'WARD_PLACED' && e.creatorId > 0 && e.wardType !== 'UNDEFINED') { const i = tr.posInfoAt(e.creatorId, e.timestamp); if (i && i.kind !== 'dead') w.push(i.radius) }
    for (const o of objectiveRules(match, timeline, 100, tr)?.objectives ?? []) {
      if (!o.window) continue
      for (let t = o.window[0]; t <= o.window[1]; t += 5) for (const p of tr.parts) { const i = tr.posInfoAt(p.participantId, t * 1000); if (i && i.kind !== 'dead') pr.push(i.radius) }
    }
    if (withMm) void wardReads(match, timeline, { track: tr })
  }
  setMinimapPoints(r.matchId, null)
}
console.log(`games with readings: ${games}`)
console.log('1. error against exact anchors (kill victims, multikill killers, monster killers), by score band')
BANDS.forEach(([a, b], i) => console.log(`   score ${a}-${b - 1}: raw n=${errRaw[i].length} p50 ${q(errRaw[i], 0.5)} p90 ${q(errRaw[i], 0.9)} | cleaned n=${errClean[i].length} p50 ${q(errClean[i], 0.5)} p90 ${q(errClean[i], 0.9)}`))
const all = errClean.flat()
console.log(`   cleaned, all bands: n=${all.length} p50 ${q(all, 0.5)} p75 ${q(all, 0.75)} p90 ${q(all, 0.9)} p95 ${q(all, 0.95)}`)
console.log(`2. coverage (share of game seconds with a reading): allies ${pct(cover.ally[0], cover.ally[1])}, enemies ${pct(cover.enemy[0], cover.enemy[1])}`)
const sh = (xs: number[]) => `<=1470 ${pct(xs.filter((x) => x <= 1470).length, xs.length)}, <=3700 ${pct(xs.filter((x) => x <= 3700).length, xs.length)} (n=${xs.length})`
console.log(`3. wards: timeline only ${sh(share.wardOld)} | with the minimap ${sh(share.wardNew)}`)
console.log(`   prio windows: timeline only ${sh(share.prioOld)} | with the minimap ${sh(share.prioNew)}`)
