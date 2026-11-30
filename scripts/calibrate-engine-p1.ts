/** Phase 1 calibration (30/11, docs/moteur/engine-reports/2026-11-30-upgrade-nuit.md): crossmap value against the objective conceded, duo deaths before / after 14:00. Read-only on a COPY of the MatchCache. Usage: npx tsx scripts/calibrate-engine-p1.ts <db copy> */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack, plateGold } from '../src/lib/microReview/ledgerCore'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'
import { objectiveGoldEq } from '../src/lib/microReview/mistakeTiers'
import { OBJECTIVE_WEIGHT } from '../src/lib/microReview/winProbability'

const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : NaN)
const cross: Array<{ ratio: number; delta: number; win: boolean; verdict: string; t: number }> = []
const duo: Array<{ after: boolean; fault: string; delta: number; lost: boolean; win: boolean }> = []
for (const g of cachedCurrentGames(process.argv[2])) {
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  for (const team of [100, 200] as const) {
    const b = objectiveRules(g.match, g.timeline, team, tr)
    if (!b) continue
    const win = !!g.match.info.participants.find((p: any) => p.teamId === team)?.win
    const gap = (sec: number) => { const i = Math.max(0, Math.min(tr.frames.length - 1, Math.floor(sec / 60))); return tr.parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * tr.goldOf(i, p.participantId), 0) }
    for (const o of b.objectives) {
      if (o.ours || o.contested || !o.crossmap || o.blocked === 'garbage') continue
      const r = o.crossmap.resources, m = o.atSec / 60
      const eq = objectiveGoldEq(OBJECTIVE_WEIGHT[o.kind === 'elder' ? 'elder' : o.kind], m)
      const val = r.plates * plateGold(m) + r.towers * 300 + r.kills * 300 + (r.objective ? eq : 0)
      cross.push({ ratio: val / Math.max(1, eq), delta: gap(o.atSec + 120) - gap(o.atSec - 60), win, verdict: o.crossmap.verdict, t: o.atSec })
    }
    for (const d of b.duo.deaths) {
      const lost = tr.events.some((e: any) => e.timestamp > d.tSec * 1000 && e.timestamp <= (d.tSec + 60) * 1000 && ((e.type === 'ELITE_MONSTER_KILL' && tr.teamOf(e.killerId) !== team) || (e.type === 'BUILDING_KILL' && e.teamId === team)))
      duo.push({ after: d.tSec >= 840, fault: d.fault, delta: gap(d.tSec + 120) - gap(d.tSec - 60), lost, win })
    }
  }
}
console.log(`uncontested enemy objectives with a crossmap read: ${cross.length}`)
for (const [lo, hi] of [[0, 0.001], [0.001, 0.25], [0.25, 0.5], [0.5, 1], [1, 1e9]]) {
  const xs = cross.filter((c) => c.ratio >= lo && c.ratio < hi)
  console.log(`  crossmap value / objective value ${lo}..${hi}: n=${xs.length} (${pct(xs.length, cross.length)}), team gold −1→+2 min ${avg(xs.map((x) => x.delta))}, won ${pct(xs.filter((x) => x.win).length, xs.length)}, verdicts ${JSON.stringify(xs.reduce((a: any, x) => ((a[x.verdict] = (a[x.verdict] ?? 0) + 1), a), {}))}`)
}
for (const after of [false, true]) for (const f of ['none', 'adc', 'support', 'shared']) {
  const xs = duo.filter((d) => d.after === after && d.fault === f)
  console.log(`  duo death ${after ? 'after ' : 'before'} 14:00 fault ${f.padEnd(7)} n=${String(xs.length).padStart(4)} gold −1→+2 ${avg(xs.map((x) => x.delta))} objective/tower lost 60 s ${pct(xs.filter((x) => x.lost).length, xs.length)} won ${pct(xs.filter((x) => x.win).length, xs.length)}`)
}
