/**
 * Which respawn timers does 16.x use? (30/11, docs/moteur/engine-reports/2026-11-30-croisement-antigravity.md § 2)
 * Patch 26.1 notes: « Death timers by level: 10s - 52.5s ⇒ 10s - 40s; no longer scale with game time until 25:00, up to
 * +50 % by 27:30 ». The wiki « Death » page (read 30/11) still gives the old table, which gameClock.ts uses.
 * A dead champion cannot place a ward: the first ward after a death bounds the real
 * respawn from above. Read-only on a COPY of nexusmind.db. Usage: npx tsx scripts/calibrate-respawn-timers.ts <db copy>
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { deathTimerSec } from '../src/lib/microReview/gameClock'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-respawn-timers.ts <db copy>')
// Earliest action after each death, by level band and game time: the observed upper bound of the respawn.
const rows: Array<{ level: number; min: number; gap: number; old: number }> = []
for (const g of cachedCurrentGames(path)) {
  const frames = g.timeline.info.frames
  const ev = frames.flatMap((f: any) => f.events ?? [])
  for (const k of ev) {
    if (k.type !== 'CHAMPION_KILL') continue
    const v = k.victimId, t = k.timestamp
    const f = frames[Math.floor(t / 60000)]?.participantFrames?.[String(v)]
    if (!f) continue
    // Wards only: kill credit can reach a dead champion (assists from earlier damage, projectiles in flight).
    const next = ev.find((e: any) => e.timestamp > t && e.type === 'WARD_PLACED' && e.creatorId === v && e.wardType !== 'UNDEFINED')
    if (!next) continue
    rows.push({ level: f.level, min: t / 60000, gap: (next.timestamp - t) / 1000, old: deathTimerSec(f.level, t / 60000) })
  }
}
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
console.log(`deaths with a later action: ${rows.length}`)
for (const [lo, hi] of [[1, 6], [6, 11], [11, 14], [14, 17], [17, 21]]) {
  for (const [a, b] of [[0, 15], [15, 25], [25, 99]]) {
    const xs = rows.filter((r) => r.level >= lo && r.level < hi && r.min >= a && r.min < b)
    if (xs.length < 20) continue
    const s = xs.map((x) => x.gap).sort((p, q) => p - q)
    console.log(`  level ${lo}-${hi - 1}, ${a}-${b} min: n=${xs.length}, fastest action after death p1 ${s[Math.floor(s.length * 0.01)].toFixed(1)}s p5 ${s[Math.floor(s.length * 0.05)].toFixed(1)}s; acted before the old timer ran out: ${pct(xs.filter((x) => x.gap < x.old).length, xs.length)} (old timer median ${xs.map((x) => x.old).sort((p, q) => p - q)[Math.floor(xs.length / 2)].toFixed(1)}s)`)
  }
}
