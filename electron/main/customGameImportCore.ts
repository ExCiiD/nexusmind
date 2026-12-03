/**
 * 01/12/2026: Team › Scrim/Tournament stats import a .rofl replay as well as a ReplayBook CSV. Pure: no IO.
 *
 * The renderer never sends the whole replay (10-25 MB): only two bounded slices of the file, its first 64 bytes and its
 * last ≤ 4 MB + 4 bytes (where the metadata JSON sits), plus its size. They are parsed here with the same roflCore code
 * as the app's own .rofl import; nothing else of the replay is read, decompressed or run.
 */
import { inferCustomPositions } from '../../src/lib/customPositionsCore'
import {
  ROFL_HEAD_BYTES, ROFL_MAX_FILE_BYTES, ROFL_MAX_META_BYTES, RoflParseError, parseRoflHeader, parseRoflMetadata,
  roflMetadataSpan, type RoflHeader, type RoflMetadata,
} from './roflCore'

/** How many bytes of the end of the file the renderer sends: the largest metadata block plus its u32 length. */
export const ROFL_TAIL_BYTES = ROFL_MAX_META_BYTES + 4

/** The replay's header and metadata from its two slices. Throws RoflParseError on anything unexpected. */
export function parseRoflSlices(head: Uint8Array, tail: Uint8Array, size: number): { header: RoflHeader; meta: RoflMetadata } {
  if (!Number.isInteger(size) || size < ROFL_HEAD_BYTES + 6) throw new RoflParseError('too-small')
  if (size > ROFL_MAX_FILE_BYTES) throw new RoflParseError('too-large')
  if (!(head instanceof Uint8Array) || head.length !== ROFL_HEAD_BYTES) throw new RoflParseError('bad-magic')
  if (!(tail instanceof Uint8Array) || tail.length !== Math.min(size, ROFL_TAIL_BYTES)) throw new RoflParseError('bad-metadata-length')
  const header = parseRoflHeader(head)
  const n = tail.length
  const metaLength = (tail[n - 4] | (tail[n - 3] << 8) | (tail[n - 2] << 16)) + tail[n - 1] * 0x1000000
  const span = roflMetadataSpan(size, metaLength)
  const tailStart = size - n
  if (span.offset < tailStart) throw new RoflParseError('bad-metadata-length')
  const block = tail.subarray(span.offset - tailStart, span.offset - tailStart + span.length)
  return { header, meta: parseRoflMetadata(new TextDecoder('utf-8').decode(block)) }
}

/** One participant of a custom game, the shape the CSV import stores in participantsJson. */
export interface CustomGameParticipant {
  playerName: string
  riotTagLine?: string
  championName: string
  teamId: 100 | 200
  teamPosition: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  totalDamageDealtToChampions: number
  totalDamageTaken: number
  goldEarned: number
  totalMinionsKilled: number
  neutralMinionsKilled: number
  visionScore: number
  wardsPlaced: number
  wardsKilled: number
  detectorWardsPurchased: number
  timeCCingOthers: number
  champExperience: number
}

/**
 * The replay's players → the same participant rows a ReplayBook CSV of the same game gives (same source columns).
 * 03/12: a scrim / tournament replay is a custom game: its TEAM_POSITION is the client's guess, so the positions are
 * deduced from the players' spells, items and CS, the roster role last (customPositionsCore).
 */
export function participantsFromRofl(meta: RoflMetadata, rosterRoleOf?: (gameName: string | null, tagLine: string | null) => string | null | undefined): CustomGameParticipant[] {
  const positions = inferCustomPositions(meta.players.map((p) => ({ ...p.stats, teamId: p.teamId, teamPosition: p.teamPosition || p.individualPosition, riotIdGameName: p.riotIdGameName, riotIdTagline: p.riotIdTagline })), null,
    (p) => rosterRoleOf?.(p.riotIdGameName, p.riotIdTagline))
  return meta.players.map((p, i) => {
    const s = p.stats
    const v = (k: string) => s[k] ?? 0
    return {
      playerName: p.riotIdGameName ?? '',
      ...(p.riotIdTagline ? { riotTagLine: p.riotIdTagline } : {}),
      championName: p.championName,
      teamId: p.teamId,
      teamPosition: positions[i].position,
      win: p.win,
      kills: v('kills'),
      deaths: v('deaths'),
      assists: v('assists'),
      totalDamageDealtToChampions: v('totalDamageDealtToChampions'),
      totalDamageTaken: v('totalDamageTaken'),
      goldEarned: v('goldEarned'),
      totalMinionsKilled: v('totalMinionsKilled'),
      neutralMinionsKilled: v('neutralMinionsKilled'),
      visionScore: v('visionScore'),
      wardsPlaced: v('wardsPlaced'),
      wardsKilled: v('wardsKilled'),
      detectorWardsPurchased: v('visionWardsBoughtInGame'),
      timeCCingOthers: s.timeCCingOthers ?? s.totalTimeCCDealt ?? 0,
      champExperience: v('champExperience'),
    }
  })
}

/** The game length (s) of a replay. */
export const roflDurationSec = (meta: RoflMetadata): number => Math.round(meta.gameLengthMs / 1000)

/** 02/12: the rule moved to src/lib/sessionCustomGames.ts, shared with the team session games (desktop and web). */
export { findDuplicateCustomGame } from '../../src/lib/sessionCustomGames'

/** A replay file's last-modified time as the game's end, when it is a plausible one (else now). */
export function gameEndFromFileTime(lastModifiedMs: unknown, nowMs: number): Date {
  const t = typeof lastModifiedMs === 'number' && Number.isFinite(lastModifiedMs) ? lastModifiedMs : NaN
  return t > nowMs - 2 * 365 * 86_400_000 && t <= nowMs + 60_000 ? new Date(t) : new Date(nowMs)
}
