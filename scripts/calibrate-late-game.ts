/**
 * Calibration of the late-game organisation (docs/moteur/engine-reports/2026-11-29-phase2-late-game.md), read-only, on a
 * COPY of the MatchCache. Nothing is sent to Riot.
 * Usage: npx tsx scripts/calibrate-late-game.ts <copy of nexusmind.db> [--list] [--limit=N]
 * Every cached 16.x game, both teams (each side read as "ours"). Reads `ObjectiveRuleEntry.late` (objectiveRules.ts) and
 * prints, for each reading of the ADC, the support and the top: how often, how often the objective was taken by us, how
 * often the game was won, and the same split by team ahead / behind in gold at the reference (to rule out "the team was
 * already losing"). --list prints examples (gameId + time) for the video review.
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { LATE_BOTLANE_FLAGS, LATE_TOP_FLAGS, OBJECTIVE_RULES_SPEC, objectiveRules, type ObjectiveRuleEntry } from '../src/lib/microReview/objectiveRules'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-late-game.ts <db copy> [--list] [--limit=N]')
const list = process.argv.includes('--list')
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.slice(8)) || Infinity

const t = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)} %` : 'n/a')

interface Row { matchId: string; team: number; win: boolean; ahead: boolean; o: ObjectiveRuleEntry }
const rows: Row[] = []
let games = 0, late = 0, ms = 0
for (const g of cachedCurrentGames(path, limit)) {
  games++
  if ((g.match?.info?.gameDuration ?? 0) > OBJECTIVE_RULES_SPEC.late.fromSec) late++
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  for (const team of [100, 200] as const) {
    const t0 = performance.now()
    const block = objectiveRules(g.match, g.timeline, team, tr)
    ms += performance.now() - t0
    if (!block) continue
    const win = !!g.match.info.participants.find((p: any) => p.teamId === team)?.win
    for (const o of block.objectives) {
      if (!o.late) continue
      const i = Math.min(tr.frames.length - 1, Math.floor(o.refSec / 60))
      const gap = tr.parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * tr.goldOf(i, p.participantId), 0)
      rows.push({ matchId: g.matchId, team, win, ahead: gap >= 0, o })
    }
  }
}
console.log(`games 16.x: ${games}, past ${t(OBJECTIVE_RULES_SPEC.late.fromSec)}: ${late}; late objectives read (team views, out of garbage time): ${rows.length}; ${(ms / Math.max(1, games * 2)).toFixed(1)} ms per team view`)

type Get = (r: Row) => string | null
function section(name: string, get: Get, flags: readonly string[]) {
  const judged = rows.filter((r) => { const v = get(r); return v != null && v !== 'away' })
  const keys = [...new Set(judged.map((r) => get(r)!))]
  console.log(`\n== ${name}: judged ${judged.length}`)
  for (const k of keys.sort((a, b) => judged.filter((r) => get(r) === b).length - judged.filter((r) => get(r) === a).length)) {
    const xs = judged.filter((r) => get(r) === k)
    console.log(`   ${k.padEnd(22)} n=${String(xs.length).padStart(4)} (${pct(xs.length, judged.length)})  taken by us ${pct(xs.filter((r) => r.o.ours).length, xs.length)}  game won ${pct(xs.filter((r) => r.win).length, xs.length)}${flags.includes(k) ? '  [tag]' : ''}`)
  }
  const fl = judged.filter((r) => flags.includes(get(r)!)), ok = judged.filter((r) => !flags.includes(get(r)!))
  const tk = (xs: Row[]) => pct(xs.filter((r) => r.o.ours).length, xs.length)
  console.log(`   tagged ${fl.length} (${pct(fl.length, judged.length)}): taken ${tk(fl)} vs ${tk(ok)}; won ${pct(fl.filter((r) => r.win).length, fl.length)} vs ${pct(ok.filter((r) => r.win).length, ok.length)}`)
  for (const a of [true, false]) {
    const f2 = fl.filter((r) => r.ahead === a), k2 = ok.filter((r) => r.ahead === a)
    console.log(`   team ${a ? 'ahead ' : 'behind'}: tagged ${f2.length} taken ${tk(f2)} | others ${k2.length} taken ${tk(k2)}`)
  }
  if (list) for (const r of fl.slice(0, 20)) console.log(`     ${r.matchId} team ${r.team} ${r.win ? 'WIN ' : 'LOSS'} ${r.o.kind} ref ${t(r.o.refSec)} taken ${t(r.o.atSec)} ${r.o.ours ? 'ours' : 'theirs'} | ${get(r)}`)
}
section('ADC', (r) => r.o.late!.botlane.find((b) => b.role === 'BOTTOM')?.read ?? null, LATE_BOTLANE_FLAGS)
section('Support', (r) => r.o.late!.botlane.find((b) => b.role === 'UTILITY')?.read ?? null, LATE_BOTLANE_FLAGS)
section('Top (non-tank)', (r) => (r.o.late!.top && !r.o.late!.top.tank ? r.o.late!.top.read : null), LATE_TOP_FLAGS)
section('Top (tank)', (r) => (r.o.late!.top?.tank ? r.o.late!.top.read : null), LATE_TOP_FLAGS)

console.log('\n== Mid prio at the climax after 20:00 (reference = minute before the take): state/proof, n, taken by us')
const mid = new Map<string, { n: number; ours: number }>()
for (const r of rows) { const k = `${r.o.mid.state}/${r.o.mid.proof ?? '-'}`; const m = mid.get(k) ?? { n: 0, ours: 0 }; m.n++; if (r.o.ours) m.ours++; mid.set(k, m) }
console.log('  ', [...mid].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${k}: ${v.n}, ${pct(v.ours, v.n)}`).join(' | '))
