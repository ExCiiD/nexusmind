/**
 * Cross-check of the Antigravity research (docs/notes/antigravity/2026-11-30_recherche-moteur-coaching-s16.md) on the cache,
 * read-only, on a COPY of nexusmind.db (docs/moteur/engine-reports/2026-11-30-croisement-antigravity.md). Nothing sent to Riot.
 * Usage: npx tsx scripts/calibrate-antigravity-crosscheck.ts <db copy>
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { objectiveRules } from '../src/lib/microReview/objectiveRules'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-antigravity-crosscheck.ts <db copy>')
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)}%` : 'n/a')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN }
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)
const corr = (xs: Array<[number, boolean]>) => {
  const v = xs.map((x) => x[0]), w = xs.map((x) => (x[1] ? 1 : 0)); const mv = mean(v), mw = mean(w)
  let c = 0, sv = 0, sw = 0; for (let i = 0; i < v.length; i++) { c += (v[i] - mv) * (w[i] - mw); sv += (v[i] - mv) ** 2; sw += (w[i] - mw) ** 2 }
  return sv && sw ? c / Math.sqrt(sv * sw) : NaN
}
const decode = (s: string | null) => (!s ? null : s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString() : s)
const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']

// ── 1. challenges keys, ranked solo 16.x ≥ 15 min (match only) ──
const KEYS = ['initialCrabCount', 'scuttleCrabKills', 'jungleCsBefore10Minutes', 'laneMinionsFirst10Minutes', 'wardTakedownsBefore20M', 'wardTakedownsBefore20Minutes',
  'enemyJungleMonsterKills', 'teamDamagePercentage', 'soloKills', 'bountyGold', 'buffsStolen', 'epicMonsterSteals', 'twoWardsOneSweeperCount', 'controlWardsPlaced', 'skillshotsHit', 'effectiveHealAndShielding']
const vals = new Map<string, Map<string, Array<[number, boolean]>>>()
const conv: Record<string, Array<[number, boolean]>> = {}
let n420 = 0
const db = new DatabaseSync(path, { readOnly: true })
for (const row of db.prepare('SELECT matchJson FROM MatchCache').iterate() as Iterable<{ matchJson: string | null }>) {
  let m: any; try { m = JSON.parse(decode(row.matchJson) ?? '') } catch { continue }
  if (m?.info?.queueId !== 420 || !String(m.info.gameVersion).startsWith('16.') || m.info.gameDuration < 900) continue
  n420++
  for (const p of m.info.participants) {
    if (!ROLES.includes(p.teamPosition)) continue
    for (const k of KEYS) {
      const v = p.challenges?.[k]
      if (typeof v !== 'number') continue
      const byRole = vals.get(k) ?? new Map(); (byRole.get(p.teamPosition) ?? byRole.set(p.teamPosition, []).get(p.teamPosition)!).push([v, p.win]); vals.set(k, byRole)
    }
    // R1.2: damage share − gold share
    const team = m.info.participants.filter((x: any) => x.teamId === p.teamId)
    const gs = p.goldEarned / team.reduce((s: number, x: any) => s + x.goldEarned, 0)
    const ds = p.totalDamageDealtToChampions / Math.max(1, team.reduce((s: number, x: any) => s + x.totalDamageDealtToChampions, 0))
    ;(conv[p.teamPosition] ??= []).push([ds - gs, p.win])
  }
}
db.close()
console.log(`ranked solo 16.x ≥ 15 min: ${n420}`)
console.log('\n== 1. challenges keys: presence, per-role median, r with win')
for (const k of KEYS) {
  const byRole = vals.get(k)
  if (!byRole) { console.log(`  ${k}: ABSENT`); continue }
  console.log(`  ${k}: ` + ROLES.map((r) => { const xs = byRole.get(r) ?? []; return `${r} n=${xs.length} med ${q(xs.map((x) => x[0]), 0.5)} r=${corr(xs).toFixed(2)}` }).join(' | '))
}
console.log('  R1.2 damage share − gold share: ' + ROLES.map((r) => { const xs = conv[r] ?? []; const lo = xs.filter(([v]) => v <= -0.06); return `${r} med ${q(xs.map((x) => x[0]), 0.5).toFixed(3)} r=${corr(xs).toFixed(2)} ≤−0.06: ${pct(lo.length, xs.length)} won ${pct(lo.filter(([, w]) => w).length, lo.length)}` }).join(' | '))

// ── 2. timeline claims ──
const jg3: number[] = [], lvl2: Record<string, number[]> = {}, bpp: Array<[number, boolean]> = [], bounty: any[] = []
let maxLvl19 = 0, players = 0, games = 0
const l6: { n: number; won: number } = { n: 0, won: 0 }, gank: { n: 0, won: 0 } = { n: 0, won: 0 }
const pocket: Array<{ gold: number; taken: boolean }> = []
for (const g of cachedCurrentGames(path)) {
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  games++
  const frames = g.timeline.info.frames, parts = g.match.info.participants, ev = tr.events
  for (const e of ev) if (e.type === 'OBJECTIVE_BOUNTY_PRESTART' || e.type === 'OBJECTIVE_BOUNTY_FINISH') bounty.push(e)
  for (const p of parts) {
    players++
    const pid = p.participantId
    if (frames.some((f: any) => (f.participantFrames?.[String(pid)]?.level ?? 0) >= 19)) maxLvl19++
    if (p.teamPosition === 'JUNGLE' && frames[3]) jg3.push(frames[3].participantFrames[String(pid)].jungleMinionsKilled)
    const up2 = ev.find((e: any) => e.type === 'LEVEL_UP' && e.participantId === pid && e.level === 2)
    if (up2 && p.teamPosition !== 'JUNGLE') (lvl2[p.teamPosition] ??= []).push(up2.timestamp / 1000)
    // R2.2: killed within 25 s of the lane opponent's level 6, while level 4-5, 4:30-8:00
    const opp = parts.find((x: any) => x.teamId !== p.teamId && x.teamPosition === p.teamPosition)
    if (opp && p.teamPosition !== 'JUNGLE') {
      const o6 = ev.find((e: any) => e.type === 'LEVEL_UP' && e.participantId === opp.participantId && e.level === 6)
      const m6 = ev.find((e: any) => e.type === 'LEVEL_UP' && e.participantId === pid && e.level === 6)
      if (o6) {
        const d = tr.kills.find((k: any) => k.victimId === pid && k.timestamp >= o6.timestamp && k.timestamp <= o6.timestamp + 25000 && (!m6 || k.timestamp < m6.timestamp)
          && (k.killerId === opp.participantId || (k.assistingParticipantIds ?? []).includes(opp.participantId)) && k.timestamp >= 270000 && k.timestamp <= 480000)
        if (d) { l6.n++; if (p.win) l6.won++ }
      }
    }
    // R2.4: death to the enemy jungler 2:35-3:30
    const ejg = parts.find((x: any) => x.teamId !== p.teamId && x.teamPosition === 'JUNGLE')
    if (ejg && p.teamPosition !== 'JUNGLE' && tr.kills.some((k: any) => k.victimId === pid && k.timestamp >= 155000 && k.timestamp <= 210000 && (k.killerId === ejg.participantId || (k.assistingParticipantIds ?? []).includes(ejg.participantId)))) { gank.n++; if (p.win) gank.won++ }
  }
  for (const team of [100, 200] as const) {
    const gap = (i: number) => tr.parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * tr.goldOf(Math.min(i, tr.frames.length - 1), p.participantId), 0)
    const win = !!parts.find((p: any) => p.teamId === team)?.win
    for (const e of ev) if (e.type === 'ELITE_MONSTER_KILL' && e.monsterType === 'BARON_NASHOR' && tr.teamOf(e.killerId) === team) {
      const i = Math.floor(e.timestamp / 60000); if (i + 3 < tr.frames.length) bpp.push([gap(i + 3) - gap(i), win])
    }
    // R3.3: jungler gold in pocket at the frame before an objective
    const rules = objectiveRules(g.match, g.timeline, team, tr)
    const jg = parts.find((p: any) => p.teamId === team && p.teamPosition === 'JUNGLE')
    if (rules && jg) for (const o of rules.objectives) {
      if (o.kind === 'grubs' || o.blocked === 'garbage') continue
      const f = frames[Math.floor((o.atSec - 45) / 60)]?.participantFrames?.[String(jg.participantId)]
      if (f) pocket.push({ gold: f.currentGold ?? 0, taken: o.ours })
    }
  }
}
console.log(`\n== 2. timeline (${games} games, ${players} player-games)`)
console.log(`  jungle CS at 3:00: p10 ${q(jg3, 0.1)} p25 ${q(jg3, 0.25)} median ${q(jg3, 0.5)} p75 ${q(jg3, 0.75)} p90 ${q(jg3, 0.9)}; ≥ 24: ${pct(jg3.filter((x) => x >= 24).length, jg3.length)}`)
for (const r of ['TOP', 'MIDDLE', 'BOTTOM', 'UTILITY']) console.log(`  level 2 ${r}: p25 ${q(lvl2[r] ?? [], 0.25)?.toFixed(0)}s median ${q(lvl2[r] ?? [], 0.5)?.toFixed(0)}s p75 ${q(lvl2[r] ?? [], 0.75)?.toFixed(0)}s`)
console.log(`  level ≥ 19 reached: ${pct(maxLvl19, players)} of player-games`)
console.log(`  R2.2 level-6 spike deaths: ${(l6.n / players * 100).toFixed(2)} per 100 player-games, won ${pct(l6.won, l6.n)} (n=${l6.n})`)
console.log(`  R2.4 deaths to the enemy jungler 2:35-3:30: ${(gank.n / players * 100).toFixed(2)} per 100 player-games, won ${pct(gank.won, gank.n)} (n=${gank.n})`)
console.log(`  R4.1 Baron power play (team gold, 3 min): n=${bpp.length} p25 ${q(bpp.map((x) => x[0]), 0.25)} median ${q(bpp.map((x) => x[0]), 0.5)} p75 ${q(bpp.map((x) => x[0]), 0.75)}; ≤ 0: ${pct(bpp.filter(([v]) => v <= 0).length, bpp.length)} won ${pct(bpp.filter(([v, w]) => v <= 0 && w).length, bpp.filter(([v]) => v <= 0).length)} vs > 0 won ${pct(bpp.filter(([v, w]) => v > 0 && w).length, bpp.filter(([v]) => v > 0).length)}`)
console.log(`  R4.2 objective bounty events: ${bounty.length} in ${games} games; fields ${bounty[0] ? Object.keys(bounty[0]).join(',') : '-'}; types ${JSON.stringify(bounty.reduce((a: any, e: any) => ((a[e.type] = (a[e.type] ?? 0) + 1), a), {}))}`)
for (const [lo, hi] of [[0, 800], [800, 1300], [1300, 1e9]]) { const xs = pocket.filter((x) => x.gold >= lo && x.gold < hi); console.log(`  R3.3 jungler gold at T−45 s ${lo}..${hi}: n=${xs.length} objective taken ${pct(xs.filter((x) => x.taken).length, xs.length)}`) }
