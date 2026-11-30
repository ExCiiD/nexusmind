/** Engine overnight calibration (30/11, docs/moteur/engine-reports/2026-11-30-upgrade-nuit.md): lane @10/@15, recalls, vision before objectives. Read-only on a COPY of the MatchCache; nothing sent to Riot. Usage: npx tsx scripts/calibrate-engine-night.ts <db copy> */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'

const path = process.argv[2]
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN }
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)
// point-biserial correlation with win
const corr = (xs: Array<[number, boolean]>) => {
  const v = xs.map((x) => x[0]), w = xs.map((x) => (x[1] ? 1 : 0)); const mv = mean(v), mw = mean(w)
  let c = 0, sv = 0, sw = 0; for (let i = 0; i < v.length; i++) { c += (v[i] - mv) * (w[i] - mw); sv += (v[i] - mv) ** 2; sw += (w[i] - mw) ** 2 }
  return c / Math.sqrt(sv * sw)
}
const lane: Record<string, Array<[number, boolean]>> = {}
const push = (k: string, v: number, w: boolean) => (lane[k] ??= []).push([v, w])
interface Back { t: number; spent: number; cgBefore: number; death: boolean }
const firstBack: Array<{ t: number; spent: number; win: boolean; role: string }> = []
const backsBefore14: Array<[number, boolean]> = []
const spentAll: number[] = []
const bigUnspent: Array<[number, boolean]> = []
const vision: Array<{ diff: number; ctrl: number; ours: boolean; kind: string; mineWards: number; role?: string }> = []
let games = 0, pgames = 0
for (const g of cachedCurrentGames(path)) {
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  games++
  const frames = g.timeline.info.frames
  const pf = (i: number, id: number) => frames[Math.min(i, frames.length - 1)]?.participantFrames?.[String(id)]
  const parts = g.match.info.participants
  const events = frames.flatMap((f: any) => f.events)
  for (const p of parts) {
    const opp = parts.find((x: any) => x.teamId !== p.teamId && x.teamPosition === p.teamPosition)
    if (!opp || !p.teamPosition) continue
    pgames++
    for (const m of [10, 15]) {
      if (frames.length <= m) continue
      const a = pf(m, p.participantId), b = pf(m, opp.participantId)
      if (!a || !b) continue
      push(`gold${m}`, a.totalGold - b.totalGold, p.win); push(`xp${m}`, a.xp - b.xp, p.win)
      push(`cs${m}`, a.minionsKilled + a.jungleMinionsKilled - b.minionsKilled - b.jungleMinionsKilled, p.win)
      push(`lvl${m}`, a.level - b.level, p.win)
    }
    // recalls: purchase clusters (20 s), from 1:30; a shop within 20 s after a respawn = death shop
    const buys = events.filter((e: any) => e.type === 'ITEM_PURCHASED' && e.participantId === p.participantId && e.timestamp > 90000).map((e: any) => e.timestamp)
    const clusters: number[] = []
    for (const t of buys) if (!clusters.length || t - clusters[clusters.length - 1] > 20000) clusters.push(t)
    const lives = tr.lives.get(p.participantId) ?? []
    const backs: Back[] = clusters.map((t) => {
      const death = lives.some((l) => t >= l.ts && t <= l.respawn + 20000)
      const i0 = Math.floor(t / 60000), i1 = i0 + 1
      const f0 = pf(i0, p.participantId), f1 = pf(i1, p.participantId)
      const spent = f0 && f1 ? f0.currentGold + (f1.totalGold - f0.totalGold) - f1.currentGold : NaN
      return { t, spent, cgBefore: f0?.currentGold ?? NaN, death }
    })
    const recalls = backs.filter((b) => !b.death && Number.isFinite(b.spent))
    const fb = recalls[0]
    if (fb) firstBack.push({ t: fb.t / 1000, spent: fb.spent, win: p.win, role: p.teamPosition })
    backsBefore14.push([backs.filter((b) => b.t < 840000).length, p.win])
    for (const b of recalls) spentAll.push(b.spent)
    // gold in pocket at death (frame before) ≥ 1500, deaths before 20:00
    const deaths = tr.kills.filter((k: any) => k.victimId === p.participantId && k.timestamp < 1200000)
    bigUnspent.push([deaths.filter((k: any) => (pf(Math.floor(k.timestamp / 60000), p.participantId)?.currentGold ?? 0) >= 1500).length, p.win])
  }
  // vision before objectives (both teams as "ours")
  for (const team of [100, 200] as const) {
    const block = objectiveRules(g.match, g.timeline, team, tr)
    if (!block) continue
    for (const o of block.objectives) {
      if (o.kind === 'grubs') continue
      const from = (o.atSec - 90) * 1000, to = o.atSec * 1000
      const placed = events.filter((e: any) => e.type === 'WARD_PLACED' && e.timestamp >= from && e.timestamp <= to && e.wardType !== 'UNDEFINED')
      const ourW = placed.filter((e: any) => tr.teamOf(e.creatorId) === team)
      const theirW = placed.filter((e: any) => tr.teamOf(e.creatorId) !== team)
      const killed = events.filter((e: any) => e.type === 'WARD_KILL' && e.timestamp >= from && e.timestamp <= to)
      const ourK = killed.filter((e: any) => tr.teamOf(e.killerId) === team).length
      const theirK = killed.length - ourK
      vision.push({ diff: (ourW.length + ourK) - (theirW.length + theirK), ctrl: ourW.filter((e: any) => e.wardType === 'CONTROL_WARD').length - theirW.filter((e: any) => e.wardType === 'CONTROL_WARD').length, ours: o.ours, kind: o.kind, mineWards: ourW.length })
    }
  }
}
console.log(`games ${games}, player-games with opponent ${pgames}`)
console.log('\n== lane diffs vs direct opponent: correlation with win, win rate by bucket')
for (const [k, xs] of Object.entries(lane)) {
  const step = k.startsWith('gold') ? 500 : k.startsWith('xp') ? 500 : k.startsWith('cs') ? 10 : 1
  const b = (lo: number, hi: number) => { const ys = xs.filter(([v]) => v >= lo && v < hi); return `${pct(ys.filter(([, w]) => w).length, ys.length)} n=${ys.length}` }
  console.log(`  ${k.padEnd(6)} n=${xs.length} r=${corr(xs).toFixed(3)} p25 ${q(xs.map((x) => x[0]), 0.25)} p75 ${q(xs.map((x) => x[0]), 0.75)} | ≤-2s ${b(-1e9, -2 * step)} | -2s..-s ${b(-2 * step, -step)} | ±s ${b(-step, step)} | s..2s ${b(step, 2 * step)} | ≥2s ${b(2 * step, 1e9)}`)
}
console.log('\n== recalls')
console.log(`  first recall: median ${q(firstBack.map((x) => x.t), 0.5)}s p25 ${q(firstBack.map((x) => x.t), 0.25)} p75 ${q(firstBack.map((x) => x.t), 0.75)}; spent median ${q(firstBack.map((x) => x.spent), 0.5)} p25 ${q(firstBack.map((x) => x.spent), 0.25)} p75 ${q(firstBack.map((x) => x.spent), 0.75)}`)
for (const role of ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']) { const xs = firstBack.filter((x) => x.role === role); console.log(`   ${role.padEnd(8)} first recall median ${q(xs.map((x) => x.t), 0.5)}s spent ${q(xs.map((x) => x.spent), 0.5)}`) }
for (const [lo, hi] of [[-1e9, 600], [600, 1000], [1000, 1400], [1400, 1e9]]) { const xs = firstBack.filter((x) => x.role !== 'UTILITY' && x.spent >= lo && x.spent < hi); console.log(`   first recall spent ${lo}..${hi}: won ${pct(xs.filter((x) => x.win).length, xs.length)} n=${xs.length}`) }
for (const [lo, hi] of [[0, 240], [240, 330], [330, 420], [420, 1e9]]) { const xs = firstBack.filter((x) => x.role !== 'UTILITY' && x.t >= lo && x.t < hi); console.log(`   first recall at ${lo}..${hi}s: won ${pct(xs.filter((x) => x.win).length, xs.length)} n=${xs.length}`) }
console.log(`  all recalls spent: median ${q(spentAll, 0.5)} p25 ${q(spentAll, 0.25)} p75 ${q(spentAll, 0.75)}; < 500 g: ${pct(spentAll.filter((x) => x < 500).length, spentAll.length)}`)
console.log(`  shops before 14:00 r=${corr(backsBefore14).toFixed(3)} median ${q(backsBefore14.map((x) => x[0]), 0.5)}`)
console.log(`  deaths before 20:00 with ≥1500 g in pocket: r=${corr(bigUnspent).toFixed(3)} games with ≥1 ${pct(bigUnspent.filter(([n]) => n > 0).length, bigUnspent.length)}, won ${pct(bigUnspent.filter(([n, w]) => n > 0 && w).length, bigUnspent.filter(([n]) => n > 0).length)} vs none ${pct(bigUnspent.filter(([n, w]) => n === 0 && w).length, bigUnspent.filter(([n]) => n === 0).length)}`)
console.log('\n== vision in the 90 s before an objective (wards placed + wards killed, ours − theirs)')
for (const [lo, hi] of [[-1e9, -3], [-3, 0], [0, 1], [1, 4], [4, 1e9]]) { const xs = vision.filter((v) => v.diff >= lo && v.diff < hi); console.log(`   diff ${lo}..${hi}: taken ${pct(xs.filter((v) => v.ours).length, xs.length)} n=${xs.length}`) }
for (const c of [-1, 0, 1]) { const xs = vision.filter((v) => (c < 0 ? v.ctrl < 0 : c > 0 ? v.ctrl > 0 : v.ctrl === 0)); console.log(`   control wards ${c < 0 ? 'fewer' : c > 0 ? 'more' : 'equal'}: taken ${pct(xs.filter((v) => v.ours).length, xs.length)} n=${xs.length}`) }
console.log(`   our wards placed: median ${q(vision.map((v) => v.mineWards), 0.5)}, zero ${pct(vision.filter((v) => v.mineWards === 0).length, vision.length)}`)
