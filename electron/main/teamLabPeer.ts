/**
 * 11/12/2026 · Team Lab, the whole roster (DECISIONS 10/12, migration 20261211120000_team_lab_peer_detection.sql).
 *
 * The mistake detectors are pure functions of the Riot match + timeline, which this PC holds for every game its player
 * played. For a team game, they run here for a teammate too (another roster player on my side who allows it), and the
 * result goes up as the same minimal lines as my own (src/lib/teamMistakeLabCore.ts teamLabPayload): auto-detected
 * lines only, no note, no video. The server re-checks everything (submit_team_lab_peer_game) and keeps the teammate's
 * own line when their app sent one.
 */
import { detectMistakes, participantIdOf } from './mistakeDetector'
import { computeTiers } from '../../src/lib/microReview/mistakeTiers'
import { isGarbageTime, winProbAt, winProbabilityCurve } from '../../src/lib/microReview/winProbability'
import type { MistakeOccurrence } from '../../src/lib/mistakeInsights'

/** What teamLabPayload reads of an occurrence. */
export type PeerOccurrence = Pick<MistakeOccurrence, 'tag' | 'gameTimeSec' | 'severity' | 'tier' | 'gold' | 'garbageTime' | 'autoDetected' | 'recordingId'>

export interface PeerTag { id: string; slug: string; label: string; category: string; color: string | null }

/**
 * A teammate's auto-detected mistakes in one game, shaped as occurrences: the same detectors, tiers and garbage time
 * as for my own games. Empty when the teammate is not found in the match or nothing is detected.
 */
export function peerOccurrences(
  match: any, timeline: any, targetPuuids: readonly string[], teamContext: boolean, tagOf: (slug: string) => PeerTag | undefined,
): PeerOccurrence[] {
  const selector = { puuids: [...targetPuuids], teamContext }
  const pid = participantIdOf(match, selector)
  if (pid == null) return []
  const candidates = detectMistakes(timeline, match, selector)
  if (candidates.length === 0) return []
  const tiers = computeTiers(match, timeline, pid, candidates.map((c, i) => ({ key: String(i), tagSlug: c.tagSlug, tSec: c.gameTimeSec, autoDetected: true })))
  const participants: any[] = match?.info?.participants ?? []
  const teamOfPid = new Map<number, number>(participants.map((p) => [p.participantId, p.teamId]))
  const team = teamOfPid.get(pid)
  const curve = team ? winProbabilityCurve(timeline?.info?.frames ?? [], (id) => teamOfPid.get(id), team) : []
  const out: PeerOccurrence[] = []
  candidates.forEach((c, i) => {
    const tag = tagOf(c.tagSlug)
    if (!tag) return
    const t = tiers?.get(String(i))
    out.push({
      tag: { id: tag.id, slug: tag.slug, label: tag.label, category: tag.category, color: tag.color ?? '' } as MistakeOccurrence['tag'],
      gameTimeSec: Math.max(0, Math.floor(c.gameTimeSec)),
      severity: Math.min(3, Math.max(1, c.severity ?? 2)),
      tier: t?.tier ?? null,
      gold: t?.gold ?? null,
      garbageTime: isGarbageTime(winProbAt(curve, c.gameTimeSec * 1000)),
      autoDetected: true,
      recordingId: null,
    })
  })
  return out
}
