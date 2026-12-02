/**
 * 02/12 (user report, Chief): the scrim / tournament games of the team sessions count in the team's stats and show in
 * « Imports scrim », marked « capté automatiquement ». Pure, shared by the desktop (electron/main/ipc/team.ipc.ts) and
 * the web (web/src/teamStatsWeb.ts).
 *
 * A team session game (team_session_games: its match read by the LCU custom read or Riot, `match_json`) is the same game
 * as an imported one (team_custom_games, a ReplayBook CSV or a .rofl) when:
 *  - the replay's file name carries its match id (EUW1-8061943314.rofl ↔ EUW1_8061943314), or
 *  - the scoreboard is the same: the 10 champions with their K/D/A, and the length within 2 s
 *    (findDuplicateCustomGame, the rule the import already used, moved here so both sides share it).
 * The imported copy wins (it is the staff's); it takes the session game's date when it has none. A session game with no
 * imported copy is added as an auto-captured game. Flex session games are not custom games: Stats collectives counts
 * them as flex (collectiveStatsData.ts).
 */
import type { GameSource } from './collectiveStatsCore'

type GameLike = { durationSec: number; participantsJson: string | unknown[] }

/** What identifies one game whatever file it came from: each side's champions and their K/D/A. */
export function scoreboardKey(participants: unknown): string | null {
  if (!Array.isArray(participants) || participants.length === 0) return null
  const rows = participants.map((p: any) => {
    const champ = String(p?.championName ?? '').replace(/[^A-Za-z0-9]/g, '').toLowerCase()
    return `${Number(p?.teamId) === 200 ? 200 : 100}:${champ}:${Number(p?.kills) || 0}/${Number(p?.deaths) || 0}/${Number(p?.assists) || 0}`
  })
  return rows.sort().join('|')
}

const parseParticipants = (g: GameLike): unknown => {
  if (typeof g.participantsJson !== 'string') return g.participantsJson
  try { return JSON.parse(g.participantsJson) } catch { return null }
}

/**
 * The already imported game this one repeats (same scoreboard, same length within 2 s), or null. A scrim game exported
 * twice (CSV then .rofl, or the same file again, or a teammate's copy shared to the group) is the same 10 champions
 * with the same K/D/A; the length is TIME_PLAYED (CSV, whole seconds) or gameLength (replay, ms), hence the slack.
 */
export function findDuplicateCustomGame<T extends GameLike>(candidate: GameLike, existing: readonly T[]): T | null {
  const key = scoreboardKey(parseParticipants(candidate))
  if (!key) return null
  return existing.find((g) => Math.abs((g.durationSec ?? 0) - candidate.durationSec) <= 2 && scoreboardKey(parseParticipants(g)) === key) ?? null
}

const PLATFORMS = new Set(['BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2'])

/** The match id in a replay's file name (« EUW1-8061943314.rofl » → EUW1_8061943314), null otherwise (same rule as roflCore). */
export function matchIdOfSourceFile(fileName: string | null | undefined): string | null {
  if (!fileName) return null
  const base = fileName.replace(/^.*[\\/]/, '')
  const m = /^([A-Z]{2,4}\d?)[-_](\d{6,13})(?:\s*\(\d{1,3}\))?\.rofl$/i.exec(base)
  if (!m) return null
  const platform = m[1].toUpperCase()
  return PLATFORMS.has(platform) ? `${platform}_${m[2]}` : null
}

/** A team session game as the merge reads it (readSessionGameRows). */
export interface SessionGameRow {
  id: string
  sessionId: string
  matchId: string
  /** ms, the game's end (else start, else when it was stored). */
  playedAt: number | null
  source: GameSource
  matchJson: any
  ourTeamId: 100 | 200 | null
}

/** A custom game as the stats and the imports list read it (local CustomGame or a group game). */
export interface CustomGameRowLike {
  id: string
  gameType: string
  gameDate: Date | string | null
  durationSec: number
  participantsJson: string
  sourceFile: string | null
  importedAt?: Date | string | null
}

/** A session game with no imported copy, in the custom game shape. */
export interface AutoCapturedGame {
  id: string
  teamId: string
  gameType: 'scrim' | 'tournament'
  gameDate: string | null
  durationSec: number
  win: boolean | null
  participantsJson: string
  sourceFile: null
  notes: null
  importedAt: string
  /** « capté automatiquement »: from a team session, not deletable from the imports list. */
  source: 'session'
  autoCaptured: true
  sessionId: string
  localId: null
}

const iso = (ms: number | null): string | null => (ms == null ? null : new Date(ms).toISOString())
const sessionPart = (s: SessionGameRow) => ({ durationSec: Number(s.matchJson?.info?.gameDuration) || 0, participantsJson: (s.matchJson?.info?.participants ?? []) as unknown[] })

/**
 * The imported games plus the team session games not imported, deduplicated. `gameType` keeps one type (the list's
 * filter); flex session games are left out. An imported game with no date takes its session game's date, else its import
 * date, so it counts in the 7 j / 30 j windows. Idempotent: a game already merged is not added twice.
 */
export function mergeSessionGames<C extends CustomGameRowLike>(
  customs: readonly C[], sessions: readonly SessionGameRow[], teamId: string, gameType?: 'scrim' | 'tournament',
): Array<C | AutoCapturedGame> {
  const pool = sessions.filter((s) => s.source !== 'flex' && (!gameType || s.source === gameType))
  const present = new Set(customs.map((c) => c.id))
  const used = new Set<string>()
  const out: Array<C | AutoCapturedGame> = customs.map((c) => {
    const byId = matchIdOfSourceFile(c.sourceFile)
    const twin = pool.find((s) => !used.has(s.id) && ((byId && s.matchId === byId)
      || (Math.abs(sessionPart(s).durationSec - c.durationSec) <= 2 && !!findDuplicateCustomGame(sessionPart(s), [c]))))
    if (twin) used.add(twin.id)
    if (c.gameDate) return c
    const date = iso(twin?.playedAt ?? null) ?? (c.importedAt ? (c.importedAt instanceof Date ? c.importedAt.toISOString() : c.importedAt) : null)
    return date ? { ...c, gameDate: date } : c
  })
  for (const s of pool) {
    if (used.has(s.id) || present.has(`session:${s.id}`)) continue
    const part = sessionPart(s)
    if (!part.durationSec || part.participantsJson.length === 0) continue
    const ours = s.ourTeamId ? (part.participantsJson as any[]).find((p) => Number(p?.teamId) === s.ourTeamId) : null
    out.push({
      id: `session:${s.id}`, teamId, gameType: s.source as 'scrim' | 'tournament', gameDate: iso(s.playedAt), durationSec: part.durationSec,
      win: ours ? !!ours.win : null, participantsJson: JSON.stringify(part.participantsJson), sourceFile: null, notes: null,
      importedAt: iso(s.playedAt) ?? new Date(0).toISOString(), source: 'session', autoCaptured: true, sessionId: s.sessionId, localId: null,
    })
  }
  return out
}
