/**
 * 05/12/2026 (report docs/notes/RAPPORT_SERIE_SCRIMS_05-12.md, validated; a tie is NEUTRAL, the user's decision): the
 * team's streak of scrims won in a row, which drives the electric aura of the Lobby cards. Pure, no I/O. It reads the
 * Team sessions history rows (TeamSessionHistoryRow fits), the same server rows on every PC, so every member sees the
 * same streak.
 *
 *  - A scrim = a session of kind 'scrim' (its Planning slot's kind). Flex, tournaments, meetings are left out.
 *  - Won: more games won than lost; lost: more games lost; a tie neither adds nor breaks the streak.
 *  - A scrim with no counted game (cancelled, games not fetched yet) and a session still running (`ended: false`) are
 *    left out until they have a result.
 *  - The streak runs from the most recent scrim back to the last lost one.
 */

export interface ScrimSessionLike {
  kind: string
  /** ISO start of the session (its slot). */
  startsAt: string
  wins: number
  losses: number
  /** false while the session runs (left out); absent = finished (the history lists finished sessions). */
  ended?: boolean
}

export interface ScrimStreak {
  /** Scrims won in a row (0: none, or the last decided scrim was lost). */
  count: number
  /** Start of the oldest scrim of the streak (null when count is 0). */
  since: string | null
  /** Start of the most recent decided scrim (won or lost), null when there is none. */
  lastDecidedAt: string | null
}

export type ScrimOutcome = 'won' | 'lost' | 'tie' | 'none'

/** A scrim session's outcome from its games (a tie is neutral; no game: none). */
export function scrimOutcome(s: Pick<ScrimSessionLike, 'wins' | 'losses'>): ScrimOutcome {
  const w = Math.max(0, s.wins || 0)
  const l = Math.max(0, s.losses || 0)
  if (w + l === 0) return 'none'
  return w > l ? 'won' : l > w ? 'lost' : 'tie'
}

// ── The team's fire aura (DECISIONS 05/12) ──────────────────────────────────
// The electric aura is dropped; the fire aura becomes the team's, driven by scrim and tournament results (instead of the
// MVP / Grinder / Addicted frames and the weeks). From the oldest session to the most recent, starting at 0:
//  - scrim won: +1, the loss streak back to 0;
//  - scrim lost: the loss streak +1, and the level drops by that much (−1, then −2, −3… in a row); never under 0;
//  - tie, no counted game, session still running: neutral;
//  - tournament session lost: level ÷ 2 (rounded down); won: level × 1.5 (rounded), at least +1. Neither touches the
//    scrim loss streak. A Lot 26 match result (tournament_matches.result, forfeits included) wins over the session's
//    games when the caller passes it (`tournamentResult`).

/** The level from which each tier (1 … 6) shows: gray, white, blue, red, purple, purple+ (0 = no aura). */
export const AURA_TIER_THRESHOLDS = [1, 2, 3, 5, 8, 12] as const

export interface AuraSessionLike extends ScrimSessionLike {
  /** A tournament session's result from Lot 26 (tournament_matches.result), preferred to its games when given. */
  tournamentResult?: 'win' | 'loss' | 'forfeit_win' | 'forfeit_loss' | null
}

export interface AuraStep {
  startsAt: string
  kind: 'scrim' | 'tournament'
  outcome: 'won' | 'lost'
  level: number
}

export interface TeamAura {
  level: number
  /** 0 (no aura) … 6, from AURA_TIER_THRESHOLDS. */
  tier: number
  /** Scrims lost in a row now (the next one costs lossStreak + 1). */
  lossStreak: number
  /** The sessions that moved the level, oldest first (neutral ones left out). */
  history: AuraStep[]
}

/** The aura tier of a level: how many thresholds it reaches. */
export function auraTier(level: number): number {
  return AURA_TIER_THRESHOLDS.filter((t) => level >= t).length
}

function tournamentOutcome(s: AuraSessionLike): 'won' | 'lost' | null {
  if (s.tournamentResult === 'win' || s.tournamentResult === 'forfeit_win') return 'won'
  if (s.tournamentResult === 'loss' || s.tournamentResult === 'forfeit_loss') return 'lost'
  const o = scrimOutcome(s)
  return o === 'won' ? 'won' : o === 'lost' ? 'lost' : null
}

/** The team's fire aura from its sessions (scrims and tournaments), in any order. */
export function teamAuraLevel(sessions: readonly AuraSessionLike[]): TeamAura {
  const steps = sessions
    .filter((s) => (s.kind === 'scrim' || s.kind === 'tournament') && s.ended !== false && Number.isFinite(Date.parse(s.startsAt)))
    .slice()
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  let level = 0
  let lossStreak = 0
  const history: AuraStep[] = []
  for (const s of steps) {
    if (s.kind === 'scrim') {
      const o = scrimOutcome(s)
      if (o === 'won') { level += 1; lossStreak = 0 } else if (o === 'lost') { lossStreak += 1; level = Math.max(0, level - lossStreak) } else continue
      history.push({ startsAt: s.startsAt, kind: 'scrim', outcome: o, level })
    } else {
      const o = tournamentOutcome(s)
      if (o === null) continue
      level = o === 'lost' ? Math.floor(level / 2) : Math.max(level + 1, Math.round(level * 1.5))
      history.push({ startsAt: s.startsAt, kind: 'tournament', outcome: o, level })
    }
  }
  return { level, tier: auraTier(level), lossStreak, history }
}

/** The team's current streak of scrims won, from its sessions in any order. */
export function scrimStreak(sessions: readonly ScrimSessionLike[]): ScrimStreak {
  const scrims = sessions
    .filter((s) => s.kind === 'scrim' && s.ended !== false && Number.isFinite(Date.parse(s.startsAt)))
    .slice()
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
  let count = 0
  let since: string | null = null
  let lastDecidedAt: string | null = null
  for (const s of scrims) {
    const outcome = scrimOutcome(s)
    if (outcome === 'none' || outcome === 'tie') continue
    lastDecidedAt ??= s.startsAt
    if (outcome === 'lost') break
    count++
    since = s.startsAt
  }
  return { count, since, lastDecidedAt }
}
