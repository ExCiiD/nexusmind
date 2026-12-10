/**
 * 01/12/2026 (docs/audits/BUG_SESSION_EQUIPE_CUSTOMS_01-12.md): while a team session is live, the games are team
 * context (DECISIONS 20/11): no automatic solo session, the game goes to the team session. Pure rules + the provider
 * of the live team sessions (set by index.ts from the sync service, so this module imports nothing heavy).
 */
export interface LiveTeamSessionLite { id: string; status?: string; queueFilter?: string | null; unplanned?: boolean }

let provider: (() => Promise<LiveTeamSessionLite[]>) | null = null

/** index.ts: the live team sessions of the signed-in user (sync service cache). */
export function setLiveTeamSessionsProvider(fn: (() => Promise<LiveTeamSessionLite[]>) | null): void {
  provider = fn
}

/** The live team sessions now; none when signed out, offline or not wired. Never throws. */
export async function liveTeamSessions(): Promise<LiveTeamSessionLite[]> {
  if (!provider) return []
  try {
    // 10/12: an unplanned team session takes only its own players' linked sessions (unplannedTeamSession.ts): it
    // neither pulls games out of a solo session nor collects the customs of the group.
    return (await provider()).filter((s) => (!s.status || s.status === 'live') && !s.unplanned)
  } catch {
    return []
  }
}

/** Where a game that just ended goes, given the active local session and whether a team session is live. */
export function routeNewGame(active: { id: string; autoStarted: boolean } | null, teamLive: boolean): 'active' | 'off-session' {
  if (!active) return 'off-session'
  // A team session wins over a solo session Ascend started by itself; one the player started is kept.
  if (teamLive && active.autoStarted) return 'off-session'
  return 'active'
}

/** The live sessions a custom game belongs to (match-v5 never serves customs: reported from the game log's id). */
export function sessionsTakingCustoms<T extends LiveTeamSessionLite>(sessions: readonly T[]): T[] {
  return sessions.filter((s) => !s.unplanned && (!s.queueFilter || s.queueFilter === 'scrim' || s.queueFilter === 'all'))
}

/** After this many Riot lookups with nothing (~30 s after the game), a game-log id is treated as a custom. */
export const RIOT_SILENT_AFTER_TRIES = 5
