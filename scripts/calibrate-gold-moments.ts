/**
 * Calibration of the refonte v2 gold severity and game moments (docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md),
 * read-only, on a COPY of the MatchCache. Nothing is sent to Riot.
 * Usage: npx tsx scripts/calibrate-gold-moments.ts <copy of nexusmind.db> [--limit=N]
 * Every cached 16.x game, every player: the detected mistakes (mistakeDetector) through computeTiers, then gameMoments.
 * Prints the severity shares (after garbage / after-fatal / chains / snowball), games won per severity, the gold lost per
 * game, the good moments and missed opportunities per game, and the time per game.
 */
import { cachedCurrentGames } from './lib/cacheReadOnly'
import { detectMistakes } from '../electron/main/mistakeDetector'
import { buildLedgerTrack } from '../src/lib/microReview/ledgerCore'
import { SEVERITY_OF_TIER, computeTiers, type MistakeTier } from '../src/lib/microReview/mistakeTiers'
import { gameMoments } from '../src/lib/microReview/gameMoments'

const path = process.argv[2]
if (!path) throw new Error('usage: calibrate-gold-moments.ts <db copy> [--limit=N]')
const limit = Number(process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1] ?? Infinity)
const pct = (a: number, b: number) => (b ? `${(100 * a / b).toFixed(1)} %` : 'n/a')
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN }

const sev: Record<MistakeTier, { n: number; won: number }> = { fatal: { n: 0, won: 0 }, critical: { n: 0, won: 0 }, medium: { n: 0, won: 0 }, trivial: { n: 0, won: 0 } }
const lost: number[] = [], lostWin: number[] = [], lostLoss: number[] = []
let pg = 0, goods = 0, noGood = 0, goodWon = 0, goodGames = 0, missed = 0, missedFree = 0, ms = 0, games = 0
for (const g of cachedCurrentGames(path, limit)) {
  const tr = buildLedgerTrack(g.match, g.timeline)
  if (!tr) continue
  games++
  for (const p of g.match.info.participants) {
    if (!p.puuid) continue
    const t0 = performance.now()
    const cands = detectMistakes(g.timeline, g.match, { puuids: [p.puuid] })
    const mk = cands.map((x: any, i: number) => ({ key: String(i), tagSlug: x.tagSlug, tSec: x.gameTimeSec, autoDetected: true }))
    const tiers = computeTiers(g.match, g.timeline, p.participantId, mk, undefined, tr)
    const b = gameMoments(g.match, g.timeline, p.participantId, mk.map((m) => ({ ...m, tier: tiers?.get(m.key) ?? null })), { track: tr })
    ms += performance.now() - t0
    if (!b || !tiers) continue
    pg++
    for (const r of tiers.values()) { sev[r.tier].n++; if (p.win) sev[r.tier].won++ }
    lost.push(b.goldLost); (p.win ? lostWin : lostLoss).push(b.goldLost)
    const gd = b.moments.filter((m) => m.kind === 'good').length
    goods += gd; if (!gd) noGood++; else { goodGames++; if (p.win) goodWon++ }
    const mi = b.moments.filter((m) => m.kind === 'missed')
    missed += mi.length; missedFree += mi.filter((m) => m.tagSlug === 'objective-free').length
  }
}
const total = Object.values(sev).reduce((s, x) => s + x.n, 0)
console.log(`games 16.x ${games}; player-games ${pg}; mistakes ${total}; ${(ms / Math.max(1, pg)).toFixed(1)} ms per player-game (tiers + moments)`)
for (const k of ['fatal', 'critical', 'medium', 'trivial'] as const) console.log(`  ${SEVERITY_OF_TIER[k].padEnd(8)} ${pct(sev[k].n, total)} (n=${sev[k].n}), games won ${pct(sev[k].won, sev[k].n)}`)
console.log(`gold lost per game: median ${q(lost, 0.5)} (p25 ${q(lost, 0.25)}, p75 ${q(lost, 0.75)}); wins ${q(lostWin, 0.5)}, losses ${q(lostLoss, 0.5)}`)
console.log(`good moments: ${(goods / Math.max(1, pg)).toFixed(2)} per game, games with none ${pct(noGood, pg)}, won when ≥ 1 ${pct(goodWon, goodGames)}`)
console.log(`missed opportunities: ${(missed / Math.max(1, pg)).toFixed(2)} per game (objective-free ${(missedFree / Math.max(1, pg)).toFixed(2)}, no-trade ${((missed - missedFree) / Math.max(1, pg)).toFixed(2)})`)
