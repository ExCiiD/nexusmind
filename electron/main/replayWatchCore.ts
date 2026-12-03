/**
 * 03/12/2026 · launch League's replay player from an imported .rofl (piste 3 of docs/prod/RAPPORT_REPLAYS_COACH_03-12.md,
 * Cyber RP1-RP6, docs/AUDIT_SECURITE.md 03/12). Pure rules, no IO: the orchestration is replayWatch.ts.
 */
import { findDuplicateCustomGame, matchIdOfSourceFile } from '../../src/lib/sessionCustomGames'
import { participantsFromRofl, roflDurationSec } from './customGameImportCore'
import type { RoflMetadata } from './roflCore'

/** Why the replay cannot be launched (or 'ok'). Only these codes reach the renderer (Cyber RP5: no path, no secret). */
export type ReplayWatchCode =
  | 'ok' | 'pick'
  | 'no-file-name' | 'client-closed' | 'in-game' | 'patching' | 'old-patch' | 'no-replay-dir'
  | 'canceled' | 'mismatch' | 'bad-file' | 'exists' | 'busy' | 'too-soon' | 'refused' | 'failed'

export interface ReplayTarget { platform: string; gameId: number; fileName: string }

/**
 * The replay a game's stored file name points at (Cyber RP1). `sourceFile` comes from the cloud for a team game (written
 * by another member): only its number is reused, through the closed parser (platform whitelist, 6-13 digits), and the
 * file name is rebuilt here, never taken from it.
 */
export function replayTargetOf(sourceFile: string | null | undefined): ReplayTarget | null {
  const matchId = matchIdOfSourceFile(sourceFile)
  if (!matchId) return null
  const [platform, digits] = matchId.split('_')
  const gameId = Number(digits)
  if (!Number.isSafeInteger(gameId) || gameId < 10_000) return null
  return { platform, gameId, fileName: `${platform}-${gameId}.rofl` }
}

/** The client accepts a replay only of its own patch: same major.minor (« 16.23.735.1234 » vs « 16.23.738.1 »). */
export function samePatch(roflVersion: string | null | undefined, clientVersion: string | null | undefined): boolean {
  const mm = (v: string | null | undefined) => /^(\d{1,3})\.(\d{1,3})/.exec(v ?? '')?.slice(1, 3).join('.') ?? null
  const a = mm(roflVersion), b = mm(clientVersion)
  return !!a && a === b
}

/** Outside a game and its queue: the client's home (None) or a lobby. */
export function phaseAllowsWatch(phase: string | null): boolean {
  return phase === 'None' || phase === 'Lobby'
}

/** The replay is the imported game: same 10 champions with their K/D/A, same length within 2 s (the import's rule). */
export function scoreboardMatches(meta: RoflMetadata, game: { durationSec: number; participantsJson: string }): boolean {
  const candidate = { durationSec: roflDurationSec(meta), participantsJson: JSON.stringify(participantsFromRofl(meta)) }
  return findDuplicateCustomGame(candidate, [game]) !== null
}
