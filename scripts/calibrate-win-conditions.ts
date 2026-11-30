/**
 * Calibration of the win conditions (docs/moteur/engine-reports/2026-11-29-phase3-win-conditions.md), read-only, on a COPY
 * of the MatchCache. Nothing is sent to Riot.
 * Usage: npx tsx scripts/calibrate-win-conditions.ts <copy of nexusmind.db> [--list] [--limit=N] [--enter=3000] [--exit=1500] [--far=5000]
 * Every cached 16.x game, both teams. Reads `ObjectiveRulesBlock.wincon` (winCondition.ts through objectiveRules.ts) and
 * prints: how many win conditions, how many leaders; the deaths around them and what followed (objective / tower lost in
 * 60 s, team gold gap −1 min → +2 min, game won, split team ahead / behind); the fights of our win conditions; the enemy
 * win condition; the phase 2 exemption; the side to play from 14:00.
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { LATE_TOP_FLAGS, OBJECTIVE_RULES_SPEC, objectiveRules } from '../src/lib/microReview/objectiveRules'
import { buildLedgerTrack, type LedgerTrack } from '../src/lib/microReview/ledgerCore'
import { WINCON_SPEC, winconBlock, type WinconDeathKind } from '../src/lib/microReview/winCondition'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-win-conditions.ts <db copy> [--list] [--limit=N] [--enter=N] [--exit=N] [--far=N]')
const arg = (k: string) => { const v = process.argv.find((a) => a.startsWith(`--${k}=`)); return v ? Number(v.split('=')[1]) : undefined }
const list = process.argv.includes('--list')
const limit = arg('limit') ?? Infinity
const spec = { ...WINCON_SPEC, enter: arg('enter') ?? WINCON_SPEC.enter, exit: arg('exit') ?? WINCON_SPEC.exit, farRadius: arg('far') ?? WINCON_SPEC.farRadius }

const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)} %` : 'n/a')
const avg = (xs: number[]) => (xs.length ? (xs.reduce((s, x) => s + x, 0) / xs.length).toFixed(0) : 'n/a')
const t = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

interface D { kind: WinconDeathKind; tagged: boolean; lost: boolean; gap: number; win: boolean; ahead: boolean; matchId: string; team: number; tSec: number }
const deaths: D[] = []
let teamViews = 0, withWc = 0, players = 0, leaders = 0, ms = 0, games = 0
const fights = { none: [0, 0], one: [0, 0], more: [0, 0] }
const enemy = { fights: 0, died: 0, early: 0, ourDeaths: 0, caused: 0 }
const exemption = { wc: [0, 0], not: [0, 0] }
const side = { on: [0, 0], off: [0, 0] }

const gapAt = (tr: LedgerTrack, team: number, sec: number) => {
  const i = Math.max(0, Math.min(tr.frames.length - 1, Math.floor(sec / 60)))
  return tr.parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * tr.goldOf(i, p.participantId), 0)
}
for (const g of cachedCurrentGames(path, limit)) {
  games++
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  for (const team of [100, 200] as const) {
    const them = team === 100 ? 200 : 100
    const t0 = performance.now()
    const block = objectiveRules(g.match, g.timeline, team, tr)
    // The block uses the shipped spec; a variant of the thresholds is read straight from winCondition.ts.
    const w = spec === WINCON_SPEC || (spec.enter === WINCON_SPEC.enter && spec.exit === WINCON_SPEC.exit && spec.farRadius === WINCON_SPEC.farRadius) ? block?.wincon : winconBlock(tr, team, spec)
    ms += performance.now() - t0
    if (!block || !w) continue
    teamViews++
    const win = !!g.match.info.participants.find((p: any) => p.teamId === team)?.win
    if (w.ours.length) withWc++
    players += 5; leaders += new Set(w.ours.map((s) => s.pid)).size
    for (const d of w.deaths) {
      const lost = tr.events.some((e) => e.timestamp > d.tSec * 1000 && e.timestamp <= (d.tSec + 60) * 1000
        && ((e.type === 'ELITE_MONSTER_KILL' && (e.killerTeamId === them || tr.teamOf(e.killerId) === them)) || (e.type === 'BUILDING_KILL' && e.teamId === team)))
      deaths.push({ kind: d.kind, tagged: !!d.tag, lost, gap: gapAt(tr, team, d.tSec + 120) - gapAt(tr, team, d.tSec - 60), win, ahead: gapAt(tr, team, d.tSec - 60) >= 0, matchId: g.matchId, team, tSec: d.tSec })
    }
    for (const f of w.fights) { const k = f.missing.length === 0 ? 'none' : f.missing.length === 1 ? 'one' : 'more'; fights[k][0]++; if (f.lost) fights[k][1]++ }
    enemy.fights += w.enemy.fights; enemy.died += w.enemy.died; enemy.early += w.enemy.diedEarly; enemy.ourDeaths += w.enemy.ourDeaths
    enemy.caused += w.enemy.caused.reduce((s, x) => s + x.n, 0)
    for (const o of block.objectives) {
      const top = o.late?.top
      if (top && !top.tank && LATE_TOP_FLAGS.includes(top.read)) { const b = top.winCondition ? exemption.wc : exemption.not; b[0]++; if (o.ours) b[1]++ }
      if (o.edge.winconSide && o.blocked !== 'garbage') { const b = o.edge.winconSide === o.side ? side.on : side.off; b[0]++; if (o.ours) b[1]++ }
    }
  }
}
console.log(`games 16.x ${games}; team views ${teamViews}; ${(ms / Math.max(1, teamViews)).toFixed(1)} ms per block; thresholds enter ${spec.enter} / exit ${spec.exit}, far ${spec.farRadius} (shipped: ${WINCON_SPEC.enter} / ${WINCON_SPEC.exit}, ${WINCON_SPEC.farRadius}); block v${OBJECTIVE_RULES_SPEC.version}`)
console.log(`teams with a win condition ${pct(withWc, teamViews)}; player-games as a win condition (leader, ×2) ${pct(leaders, players)}`)
console.log('\n== Deaths from 14:00 (garbage after 20:00 and trades excluded)')
for (const kind of ['far-alone', 'near-alone', 'not-alone', 'to-enemy-wincon-alone'] as const) {
  const xs = deaths.filter((d) => d.kind === kind)
  console.log(`   ${kind.padEnd(22)} n=${String(xs.length).padStart(5)} (${(100 * xs.length / Math.max(1, players)).toFixed(1)} per 100 player-games), tagged ${xs.filter((d) => d.tagged).length}  objective/tower lost ${pct(xs.filter((d) => d.lost).length, xs.length)}  gold gap ${avg(xs.map((d) => d.gap))}  won ${pct(xs.filter((d) => d.win).length, xs.length)}`)
  for (const a of [true, false]) { const ys = xs.filter((d) => d.ahead === a); console.log(`      team ${a ? 'ahead ' : 'behind'} n=${ys.length} lost ${pct(ys.filter((d) => d.lost).length, ys.length)} gap ${avg(ys.map((d) => d.gap))}`) }
  if (list) for (const d of xs.filter((x) => x.tagged).slice(0, 20)) console.log(`        ${d.matchId} team ${d.team} ${t(d.tSec)} ${d.win ? 'WIN' : 'LOSS'}`)
}
console.log(`\n== Fights of our win conditions: none missing ${fights.none[0]} lost ${pct(fights.none[1], fights.none[0])} | 1 missing ${fights.one[0]} lost ${pct(fights.one[1], fights.one[0])} | 2+ missing ${fights.more[0]} lost ${pct(fights.more[1], fights.more[0])}`)
console.log(`== Enemy win condition: fights ${enemy.fights}, died ${pct(enemy.died, enemy.fights)}, died 1st/2nd ${pct(enemy.early, enemy.fights)}; our deaths while it exists ${enemy.ourDeaths}, caused by it ${pct(enemy.caused, enemy.ourDeaths)}`)
console.log(`== Phase 2 exemption (clear top cases, non-tank): top is a win condition ${exemption.wc[0]} (taken ${pct(exemption.wc[1], exemption.wc[0])}) | not ${exemption.not[0]} (taken ${pct(exemption.not[1], exemption.not[0])}, still tagged)`)
console.log(`== Side to play from 14:00: objective on the win condition's side ${side.on[0]} taken ${pct(side.on[1], side.on[0])} | opposite ${side.off[0]} taken ${pct(side.off[1], side.off[0])}`)
