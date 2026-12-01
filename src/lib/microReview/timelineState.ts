/**
 * Level, gold and XP of a champion at any millisecond, and who is ahead, with the error they carry (02/12,
 * docs/moteur/RAPPORT_02-12_precision_positions.md § 7). Riot gives them once a minute; the engine used to read the last
 * snapshot, up to 60 s old.
 * - Level: exact, from the LEVEL_UP events (the snapshot before a death was wrong for 23 % of deaths, the respawn timer
 *   then off by 3-5 s).
 * - Gold: the straight line between the two snapshots around the time, with the killer's bounty added at the exact
 *   time of each kill (`bounty` + `shutdownBounty`). Holdout 60 s from both snapshots, per player: last snapshot p50 341,
 *   line 80, line + kills 56.
 * - XP: the straight line (last snapshot p50 478, line 127).
 * - Team state (who is ahead by a threshold): the team gold gap with a margin; inside the margin of the threshold the
 *   call is « uncertain », never ahead / behind by default.
 */
import type { FrameClock } from './winProbability'

export const TIMELINE_STATE_SPEC = {
  version: 1,
  /** Team gold gap error, p90, 60 s from both snapshots (line + kill steps, calibrate-engine-estimates.ts). */
  teamGapP90At60s: 780,
} as const

export type TeamCall = 'ahead' | 'behind' | 'even' | 'uncertain'

export interface TimelineState {
  levelAt: (id: number, ms: number) => number
  goldAt: (id: number, ms: number) => number
  xpAt: (id: number, ms: number) => number
  /** Gold gap of `team` (sum of its champions minus the others') at `ms`, and its error margin (p90). */
  teamGapAt: (team: number, ms: number) => { gap: number; margin: number }
}

export function buildTimelineState(frames: any[], clock: FrameClock, events: any[], parts: any[]): TimelineState {
  const frameTs = clock.ts, last = clock.last, indexAt = clock.indexAt
  const pf = (i: number, id: number) => frames[Math.max(0, Math.min(frames.length - 1, i))]?.participantFrames?.[String(id)]
  const ups = new Map<number, number[]>()
  const bounties = new Map<number, Array<[number, number]>>()
  for (const e of events) {
    if (e.type === 'LEVEL_UP' && e.participantId > 0) ups.set(e.participantId, [...(ups.get(e.participantId) ?? []), e.timestamp])
    if (e.type === 'CHAMPION_KILL' && e.killerId > 0) bounties.set(e.killerId, [...(bounties.get(e.killerId) ?? []), [e.timestamp, (Number(e.bounty) || 0) + (Number(e.shutdownBounty) || 0)]])
  }
  const levelAt = (id: number, ms: number): number => {
    const snap = Number(pf(indexAt(ms), id)?.level) || 1
    const list = ups.get(id)
    // The events are exact; the snapshot before is a floor (and the only source when a timeline has no LEVEL_UP).
    return list ? Math.max(snap, 1 + list.filter((t) => t <= ms).length) : snap
  }
  const between = (ms: number) => {
    const i = indexAt(ms)
    const j = Math.min(last, i + 1)
    const t0 = frameTs(i), t1 = frameTs(j)
    const f = j > i && t1 > t0 ? Math.max(0, Math.min(1, (ms - t0) / (t1 - t0))) : 0
    return { i, j, t0, t1, f }
  }
  const goldAt = (id: number, ms: number): number => {
    const { i, j, t0, t1, f } = between(ms)
    const a = Number(pf(i, id)?.totalGold) || 0, b = Number(pf(j, id)?.totalGold) || 0
    if (j === i) return a
    const ks = (bounties.get(id) ?? []).filter(([t]) => t > t0 && t <= t1)
    const known = ks.reduce((s, [, v]) => s + v, 0)
    const passive = Math.max(0, b - a - known)
    return a + passive * f + ks.filter(([t]) => t <= ms).reduce((s, [, v]) => s + v, 0)
  }
  const xpAt = (id: number, ms: number): number => {
    const { i, j, f } = between(ms)
    const a = Number(pf(i, id)?.xp) || 0, b = Number(pf(j, id)?.xp) || 0
    return a + (b - a) * f
  }
  const teamGapAt = (team: number, ms: number) => {
    const gap = parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * goldAt(p.participantId, ms), 0)
    const { t0, t1 } = between(ms)
    // Error of a bridge between two exact ends: grows with sqrt((t − t0)(t1 − t)/(t1 − t0)); 30 s = the holdout's centre.
    const tau = t1 > t0 ? ((ms - t0) * (t1 - ms)) / (t1 - t0) / 1000 : 0
    return { gap: Math.round(gap), margin: Math.round(TIMELINE_STATE_SPEC.teamGapP90At60s * Math.sqrt(Math.max(0, tau) / 30)) }
  }
  return { levelAt, goldAt, xpAt, teamGapAt }
}

/**
 * Who is ahead by `threshold`: ahead / behind beyond it, even inside it, and « uncertain » when the margin straddles
 * either edge (the error is larger than the decision needs).
 */
export function teamCall(gap: number, margin: number, threshold: number): TeamCall {
  if (gap - margin >= threshold) return 'ahead'
  if (gap + margin <= -threshold) return 'behind'
  if (Math.abs(gap) + margin < threshold) return 'even'
  return 'uncertain'
}
