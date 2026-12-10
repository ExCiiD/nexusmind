/**
 * 10/12/2026 · Team .rofl replays (DECISIONS 10/12 « Replays .rofl d'équipe », report docs/prod/RAPPORT_ROFL_EQUIPE_10-12.md).
 * Pure rules, no IO (the orchestration is teamRofl.ts):
 *  - which games of my team sessions the responsible's app still has to download, within Riot's download cap;
 *  - the patch of a replay against the client's: playable, old patch (never plays again), purge;
 *  - the file uploaded untouched (Cyber RF2, 10/12: never modified), checked before upload and after download;
 *  - the checks a downloaded file passes before the coach's game opens it (size, header, hash, same game).
 */
import { createHash } from 'node:crypto'
import { parseRoflHeader, roflMetadataSpan, ROFL_HEAD_BYTES, type RoflMetadata } from './roflCore'

/** A Summoner's Rift replay is 10-25 MB (0.65 MB per minute measured on 7 real files): 60 MB is a 90-minute game. */
export const TEAM_ROFL_MAX_BYTES = 60 * 1024 * 1024
export const TEAM_ROFL_MIN_BYTES = 256 * 1024
/** Riot's cap since patch 26.21: 10 replay downloads per hour per account. Ascend keeps a margin for the player's own clicks. */
export const DOWNLOADS_PER_HOUR = 8
export const DOWNLOADS_PER_DAY = 40
/** A session game is looked for during 3 days, 3 tries at most (the replay is on Riot's servers a few minutes after the game). */
export const LOOKUP_WINDOW_MS = 3 * 24 * 3600_000
export const MAX_TRIES = 3
/** Fallback purge when no client ever reports a newer patch: a replay is never kept beyond 30 days. */
export const MAX_AGE_MS = 30 * 24 * 3600_000

/** « 16.24.812.3456 » → « 16.24 » (the client plays a replay of its own major.minor only). */
export function patchOf(version: string | null | undefined): string | null {
  const m = /^(\d{1,3})\.(\d{1,3})(?:\.|$)/.exec(version ?? '')
  return m ? `${Number(m[1])}.${Number(m[2])}` : null
}

/** Compares two « major.minor » patches: < 0 when a is older. Null when one is unknown. */
export function comparePatch(a: string | null, b: string | null): number | null {
  const pa = patchOf(a), pb = patchOf(b)
  if (!pa || !pb) return null
  const [a1, a2] = pa.split('.').map(Number)
  const [b1, b2] = pb.split('.').map(Number)
  return a1 !== b1 ? a1 - b1 : a2 - b2
}

/** What the session sheet shows for one stored replay. */
export type RoflPlayState = 'playable' | 'old-patch' | 'unknown-client'

export function playStateOf(roflPatch: string, clientVersion: string | null): RoflPlayState {
  const c = comparePatch(roflPatch, clientVersion)
  if (c === null) return 'unknown-client'
  return c === 0 ? 'playable' : 'old-patch'
}

/** A stored replay is deleted once a client of a NEWER patch has been seen, or after 30 days whatever happens. */
export function shouldPurge(row: { patch: string; createdAt: string }, clientVersion: string | null, now: number): boolean {
  const c = comparePatch(row.patch, clientVersion)
  if (c !== null && c < 0) return true
  const created = Date.parse(row.createdAt)
  return Number.isFinite(created) && now - created > MAX_AGE_MS
}

/** Riot's match id « EUW1_7920335665 » → the replay's game number and the file name the client gives it. */
export function replayOfMatchId(matchId: string | null | undefined): { platform: string; gameId: number; fileName: string } | null {
  const m = /^([A-Z0-9]{2,6})_(\d{6,13})$/.exec(matchId ?? '')
  if (!m) return null
  const gameId = Number(m[2])
  if (!Number.isSafeInteger(gameId)) return null
  return { platform: m[1], gameId, fileName: `${m[1]}-${gameId}.rofl` }
}

/** The object's path in the private bucket: one file per session game, under its group (the policies read both). */
export function storagePathOf(groupId: string, sessionGameId: string): string {
  return `${groupId.toLowerCase()}/${sessionGameId.toLowerCase()}.rofl`
}

// ── What to download ─────────────────────────────────────────────────────────────────────────────────────────────

export interface CandidateGame { sessionGameId: string; sessionId: string; groupId: string; matchId: string; createdAt: string }
export interface DownloadAttempt { sessionGameId: string; at: number }

/** How many downloads the cap still allows now (rolling hour and day of this PC's own tries). */
export function downloadBudget(history: number[], now: number): number {
  const hour = history.filter((t) => now - t < 3600_000).length
  const day = history.filter((t) => now - t < 24 * 3600_000).length
  return Math.max(0, Math.min(DOWNLOADS_PER_HOUR - hour, DOWNLOADS_PER_DAY - day))
}

/**
 * The session games this responsible's app downloads now: recent, a valid match id, no replay stored yet, fewer than
 * MAX_TRIES tries (the last one at least 10 minutes ago), oldest first, within the budget.
 */
export function gamesToDownload(games: CandidateGame[], stored: Set<string>, attempts: DownloadAttempt[], budget: number, now: number): CandidateGame[] {
  const out: CandidateGame[] = []
  for (const g of [...games].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (out.length >= budget) break
    if (stored.has(g.sessionGameId) || !replayOfMatchId(g.matchId)) continue
    const created = Date.parse(g.createdAt)
    if (!Number.isFinite(created) || now - created > LOOKUP_WINDOW_MS) continue
    const mine = attempts.filter((a) => a.sessionGameId === g.sessionGameId)
    if (mine.length >= MAX_TRIES) continue
    if (mine.some((a) => now - a.at < 10 * 60_000)) continue
    out.push(g)
  }
  return out
}

/** The client's replay state for a game (GET /lol-replays/v1/metadata/{gameId}): what the downloader does with it. */
export type ReplayAvailability = 'on-disk' | 'downloadable' | 'downloading' | 'gone' | 'unknown'

export function availabilityOf(meta: unknown): ReplayAvailability {
  const state = meta && typeof meta === 'object' ? (meta as { state?: unknown }).state : null
  switch (state) {
    case 'watch': return 'on-disk'
    case 'download': case 'retryDownload': return 'downloadable'
    case 'downloading': case 'checking': return 'downloading'
    case 'incompatible': case 'lost': case 'missingOrExpired': case 'unsupported': case 'error': return 'gone'
    default: return 'unknown'
  }
}

// ── The file that leaves the PC ──────────────────────────────────────────────────────────────────────────────────

export type RoflFileError = 'too-small' | 'too-large' | 'bad-file'

export class TeamRoflError extends Error {
  constructor(public readonly code: RoflFileError) { super(code); this.name = 'TeamRoflError' }
}

/**
 * Cyber RF2 (10/12): the replay is uploaded AS IT IS, never modified (Riot's terms forbid changing game files, and the
 * client could refuse a changed one). This only checks it is a current-season replay of a sane size and reads its
 * version. The players' puuids it holds are already in the session game's match_json, readable by the group; the file
 * is only readable by the staff and the session's responsibles. Throws a TeamRoflError when it is not a replay.
 */
export function checkRoflForUpload(file: Uint8Array): { gameVersion: string } {
  if (file.length < TEAM_ROFL_MIN_BYTES) throw new TeamRoflError('too-small')
  if (file.length > TEAM_ROFL_MAX_BYTES) throw new TeamRoflError('too-large')
  const buf = Buffer.from(file.buffer, file.byteOffset, file.byteLength)
  try {
    const header = parseRoflHeader(buf.subarray(0, ROFL_HEAD_BYTES))
    const span = roflMetadataSpan(buf.length, buf.readUInt32LE(buf.length - 4))
    const meta = JSON.parse(buf.subarray(span.offset, span.offset + span.length).toString('utf8'))
    if (!Array.isArray(JSON.parse(String(meta?.statsJson)))) throw new Error('players')
    return { gameVersion: header.gameVersion }
  } catch { throw new TeamRoflError('bad-file') }
}

export const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')

/**
 * The downloaded replay is the session game's: the same 10 champions, and the same length within 3 s when the team
 * copy of the match is there (custom games may have none yet: the hash and the path tie the file to the game then).
 */
export function roflMatchesMatchJson(meta: RoflMetadata, match: unknown): boolean {
  const info = (match as { info?: { gameDuration?: unknown; participants?: unknown } } | null)?.info
  const parts = Array.isArray(info?.participants) ? (info!.participants as Array<{ championName?: unknown }>) : null
  if (!parts || parts.length === 0) return true
  const champs = (list: unknown[]) => list.map((c) => String(c ?? '').toLowerCase()).sort().join('|')
  if (champs(parts.map((p) => p.championName)) !== champs(meta.players.map((p) => p.championName))) return false
  const dur = typeof info?.gameDuration === 'number' ? info.gameDuration : null
  // match-v5 gives seconds (milliseconds before 11.20, never in the current season).
  return dur === null || Math.abs(dur - Math.round(meta.gameLengthMs / 1000)) <= 3
}

/** What a stored replay row must hold to be trusted by the coach's app. */
export interface StoredRofl { sessionGameId: string; matchId: string; patch: string; gameVersion: string; sizeBytes: number; sha256: string; createdAt: string; uploadedBy: string | null }

export function downloadedFileProblem(bytes: Uint8Array, row: StoredRofl): 'ok' | 'size' | 'hash' | 'bad-file' | 'version' {
  if (bytes.length !== row.sizeBytes || bytes.length > TEAM_ROFL_MAX_BYTES) return 'size'
  if (sha256Hex(bytes) !== row.sha256) return 'hash'
  try {
    const header = parseRoflHeader(bytes.subarray(0, ROFL_HEAD_BYTES))
    return header.gameVersion === row.gameVersion ? 'ok' : 'version'
  } catch { return 'bad-file' }
}
