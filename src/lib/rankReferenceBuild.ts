/**
 * Building the rank reference (scripts/build-rank-reference.ts; rules in rankReferenceCore.ts): the metrics of one
 * participant and the table builder. Separate from rankReferenceCore.ts so the app's renderer never loads the engine.
 */
import { buildLedgerTrack } from './microReview/ledgerCore'
import { objectiveRules, type ObjectiveRulesBlock } from './microReview/objectiveRules'
import { CHALLENGE_KEYS, FIGURE_METRICS, figureValues, timelineFigures, type TimelineFigures } from './microReview/timelineFigures'
import {
  MIN_REFERENCE_DURATION_SEC, RANK_REFERENCE_VERSION, REFERENCE_META, REFERENCE_PERCENTILES, REFERENCE_ROLES,
  type MetricReference, type RankReferenceTable, type ReferenceMetric, type ReferenceRole, type ReferenceSource,
} from './rankReferenceCore'

// ── Metrics of one participant ───────────────────────────────────────────────────────────────────────────────────

const frameAt = (timeline: any, pid: number, ms: number): any | null => {
  const frames: any[] = timeline?.info?.frames ?? []
  let best: any = null
  for (const f of frames) { if ((f.timestamp ?? 0) <= ms + 1000) best = f; else break }
  return best?.participantFrames?.[String(pid)] ?? null
}

/** Lane opponent: same teamPosition on the other team. */
const opponentOf = (match: any, p: any): any | null =>
  (p?.teamPosition ? match?.info?.participants?.find((x: any) => x.teamId !== p.teamId && x.teamPosition === p.teamPosition) : null) ?? null

/** The reference metrics of participant `p` in `match` (with `timeline` for the @15 ones). Null values are not counted. */
export function participantMetrics(match: any, timeline: any | null, p: any, figures?: TimelineFigures | null): Partial<Record<ReferenceMetric, number>> {
  const dur = Number(match?.info?.gameDuration ?? 0)
  const min = dur / 60
  if (!(min > 0)) return {}
  const team = (match.info.participants as any[]).filter((x) => x.teamId === p.teamId)
  const teamKills = team.reduce((s, x) => s + (x.kills ?? 0), 0)
  const opp = opponentOf(match, p)
  const out: Partial<Record<ReferenceMetric, number>> = {
    kda: ((p.kills ?? 0) + (p.assists ?? 0)) / Math.max(1, p.deaths ?? 0),
    csm: ((p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0)) / min,
    goldm: (p.goldEarned ?? 0) / min,
    dmgm: (p.totalDamageDealtToChampions ?? 0) / min,
    kp: teamKills > 0 ? (100 * ((p.kills ?? 0) + (p.assists ?? 0))) / teamKills : 0,
    fb: p.firstBloodKill || p.firstBloodAssist ? 1 : 0,
    deaths: p.deaths ?? 0,
    vspm: (p.visionScore ?? 0) / min,
    pinks: p.visionWardsBoughtInGame ?? 0,
    wardkill: p.wardsKilled ?? 0,
    impact: ((p.totalHealsOnTeammates ?? 0) + (p.totalDamageShieldedOnTeammates ?? 0) + (p.totalDamageDealtToChampions ?? 0) + 0.4 * (p.damageSelfMitigated ?? 0)) / min,
    cc: (p.timeCCingOthers ?? 0) / min,
  }
  // Riot challenges counters: match only, every game (not just the ones with a timeline).
  for (const k of CHALLENGE_KEYS) { const v = p.challenges?.[k]; if (typeof v === 'number' && Number.isFinite(v)) out[k] = v }
  if (opp) out.vsdiff = (p.visionScore ?? 0) - (opp.visionScore ?? 0)
  if (timeline && dur >= 900) {
    const f = frameAt(timeline, p.participantId, 900_000)
    if (f) {
      out.gold15 = f.totalGold ?? 0
      out.xp15 = f.xp ?? 0
      const cs15 = (f.minionsKilled ?? 0) + (f.jungleMinionsKilled ?? 0)
      out.cs15 = cs15
      const o = opp ? frameAt(timeline, opp.participantId, 900_000) : null
      if (o) {
        out.goldDiff15 = (f.totalGold ?? 0) - (o.totalGold ?? 0)
        out.xpDiff15 = (f.xp ?? 0) - (o.xp ?? 0)
        out.csDiff15 = cs15 - ((o.minionsKilled ?? 0) + (o.jungleMinionsKilled ?? 0))
      }
    }
    let d = 0
    for (const fr of timeline?.info?.frames ?? []) for (const e of fr.events ?? []) if (e.type === 'CHAMPION_KILL' && e.victimId === p.participantId && e.timestamp < 900_000) d++
    out.deathsBefore15 = d
  }
  // The timeline figures (lane at 10:00, recalls, vision before objectives), when the caller read them.
  if (figures) {
    const fv = figureValues(figures)
    for (const k of FIGURE_METRICS) {
      if (k === 'xpDiff15' || k === 'csDiff15') continue // already read above, same definition
      const v = fv[k]
      if (v != null) out[k] = v
    }
  }
  return out
}

// ── Building a table ────────────────────────────────────────────────────────────────────────────────────────────

/** Value at percentile `p` (0-100) of sorted values, linear between ranks. */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return NaN
  const r = (p / 100) * (sorted.length - 1)
  const lo = Math.floor(r), hi = Math.ceil(r)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (r - lo)
}

const round = (x: number) => (Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 100) / 100)

/** Collects samples per role and metric, then freezes them into a table. */
/** One game's metric rows, the unit the app stores per match (02/12) and the builder adds. */
export interface GameSamples { patch: string; rows: Array<{ role: ReferenceRole; m: Partial<Record<ReferenceMetric, number>> }> }

/** The samples of a ranked solo game of `season` (≥ 15 min), null when it does not count. */
export function gameSamples(match: any, timeline: any | null, season: number): GameSamples | null {
  const info = match?.info
  if (info?.queueId !== 420 || !(Number(info.gameDuration) >= MIN_REFERENCE_DURATION_SEC)) return null
  if (seasonYear(info) !== season) return null
  const patch = String(info.gameVersion ?? '').split('.').slice(0, 2).join('.')
  // One track and one objective read per team for the timeline figures.
  const tr = timeline ? buildLedgerTrack(match, timeline) : null
  const rules = new Map<number, ObjectiveRulesBlock | null>()
  const rulesOf = (team: number) => {
    if (!rules.has(team)) { try { rules.set(team, tr ? objectiveRules(match, timeline, team as 100 | 200, tr) : null) } catch { rules.set(team, null) } }
    return rules.get(team) ?? null
  }
  const rows: GameSamples['rows'] = []
  for (const p of info.participants ?? []) {
    const role = p.teamPosition as ReferenceRole
    if (!REFERENCE_ROLES.includes(role)) continue
    const figures = tr ? timelineFigures(match, timeline, p.participantId, { track: tr, rules: rulesOf(p.teamId) }) : null
    rows.push({ role, m: participantMetrics(match, timeline, p, figures) })
  }
  return { patch, rows }
}

export class ReferenceBuilder {
  private samples = new Map<ReferenceRole, Map<ReferenceMetric, number[]>>()
  private patches = new Set<string>()
  games = 0

  /** Adds every participant of a ranked solo game of the current season (≥ 15 min); returns false when it is skipped. */
  addGame(match: any, timeline: any | null, season: number): boolean {
    const s = gameSamples(match, timeline, season)
    if (!s) return false
    this.addSamples(s)
    return true
  }

  /** Adds one game's samples (from gameSamples, possibly stored and read back: the app's local reference, 02/12). */
  addSamples(s: GameSamples): void {
    this.patches.add(s.patch)
    this.games++
    for (const { role, m } of s.rows) {
      const byRole = this.samples.get(role) ?? new Map<ReferenceMetric, number[]>()
      for (const [k, v] of Object.entries(m) as Array<[ReferenceMetric, number]>) if (Number.isFinite(v)) (byRole.get(k) ?? byRole.set(k, []).get(k)!).push(v)
      this.samples.set(role, byRole)
    }
  }

  build(source: ReferenceSource, season: number, builtAt = new Date().toISOString()): RankReferenceTable {
    const roles: RankReferenceTable['roles'] = {}
    for (const role of REFERENCE_ROLES) {
      const byRole = this.samples.get(role)
      if (!byRole) continue
      const out: Partial<Record<ReferenceMetric, MetricReference>> = {}
      for (const [k, xs] of byRole) {
        const s = [...xs].sort((a, b) => a - b)
        const mean = s.reduce((a, b) => a + b, 0) / s.length
        out[k] = { n: s.length, mean: round(mean), ...(REFERENCE_META[k].rate ? {} : { q: REFERENCE_PERCENTILES.map((p) => round(quantile(s, p))) }) }
      }
      roles[role] = out
    }
    return {
      v: RANK_REFERENCE_VERSION, source, labelKey: `refonte.reference.${source}`, season,
      patches: [...this.patches].sort((a, b) => b.localeCompare(a, undefined, { numeric: true })), builtAt,
      games: this.games, queueId: 420, minDurationSec: MIN_REFERENCE_DURATION_SEC, roles,
    }
  }
}

/** Season of a game: its year of creation (UTC), the convention of the « current season » filters. */
export function seasonYear(info: any): number {
  const ts = Number(info?.gameCreation ?? info?.gameStartTimestamp ?? info?.gameEndTimestamp ?? 0)
  return ts > 0 ? new Date(ts).getUTCFullYear() : 0
}
