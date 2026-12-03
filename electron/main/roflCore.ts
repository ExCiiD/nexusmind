/**
 * 30/11/2026 (DECISIONS): import a game from its .rofl replay when Riot does not return it (app bug or API gap).
 * Pure: no IO. The file is untrusted input: nothing in it is ever executed, only bounded bytes are read and parsed as
 * JSON, and only a whitelist of fields is kept, converted to numbers or short strings.
 *
 * Current-season format (checked on 7 real replays, patches 16.12 to 16.15, 2026):
 *   0   "RIOT"            magic (4 bytes)
 *   4   u16 LE = 2        format version (format 1 was the pre-2024 layout: not the current season, refused)
 *   6   8 bytes           (signature / ids, unused)
 *   14  u8 n              length of the game version string
 *   15  n bytes ASCII     game version, e.g. "16.15.802.4387"
 *   …                     zstd-compressed game chunks (the replay itself: positions, events; NOT read)
 *   end-4-L … end-4       metadata JSON (UTF-8): { gameLength (ms), lastGameChunkId, lastKeyFrameId, statsJson }
 *   end-4 … end           u32 LE L = metadata length
 * statsJson is a JSON string: one object per player, ~240 end-of-game counters as strings (PUUID, RIOT_ID_GAME_NAME,
 * SKIN = champion, TEAM, WIN, CHAMPIONS_KILLED, NUM_DEATHS, ASSISTS, MINIONS_KILLED, GOLD_EARNED, ITEM0-6, damage,
 * VISION_SCORE, wards, TEAM_POSITION…).
 *
 * What a .rofl gives: the end-of-game scoreboard of the 10 players and the game length and version.
 * What it does NOT give: the match id (it is in the file NAME, EUW1-1234567890.rofl), the queue, the date, and the
 * timeline (frames, kills with times, objectives): that needs the replay played back in the client, so the engine's
 * timeline detectors (mistakes, tiers, micro-review, lane phase, objective rules) cannot run on a .rofl alone.
 */

import { applyCustomPositions } from '../../src/lib/customPositionsCore'

export const ROFL_MAGIC = 'RIOT'
export const ROFL_FORMAT = 2
/** A ranked SR replay is 10-25 MB; anything far above is not a replay. */
export const ROFL_MAX_FILE_BYTES = 300 * 1024 * 1024
/** The metadata block is ~120 KB for 10 players. */
export const ROFL_MAX_META_BYTES = 4 * 1024 * 1024
export const ROFL_HEAD_BYTES = 64
export const ROFL_MAX_PLAYERS = 16

export type RoflError =
  | 'too-small' | 'too-large' | 'bad-magic' | 'unsupported-format' | 'bad-version'
  | 'bad-metadata-length' | 'bad-metadata' | 'no-players'

export class RoflParseError extends Error {
  constructor(public readonly code: RoflError) {
    super(code)
    this.name = 'RoflParseError'
  }
}

export interface RoflHeader { format: number; gameVersion: string }

/** The first bytes of the file. */
export function parseRoflHeader(head: Uint8Array): RoflHeader {
  if (head.length < 16) throw new RoflParseError('too-small')
  const magic = String.fromCharCode(head[0], head[1], head[2], head[3])
  if (magic !== ROFL_MAGIC) throw new RoflParseError('bad-magic')
  const format = head[4] | (head[5] << 8)
  if (format !== ROFL_FORMAT) throw new RoflParseError('unsupported-format')
  const n = head[14]
  if (n < 5 || n > 32 || 15 + n > head.length) throw new RoflParseError('bad-version')
  let gameVersion = ''
  for (let i = 15; i < 15 + n; i++) gameVersion += String.fromCharCode(head[i])
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,5}\.\d{1,6}$/.test(gameVersion)) throw new RoflParseError('bad-version')
  return { format, gameVersion }
}

/** Where the metadata JSON sits, from the file size and the last 4 bytes (u32 LE). */
export function roflMetadataSpan(fileSize: number, metaLength: number): { offset: number; length: number } {
  if (!Number.isInteger(metaLength) || metaLength < 2 || metaLength > ROFL_MAX_META_BYTES) throw new RoflParseError('bad-metadata-length')
  const offset = fileSize - 4 - metaLength
  if (offset < ROFL_HEAD_BYTES) throw new RoflParseError('bad-metadata-length')
  return { offset, length: metaLength }
}

/** One player's end-of-game line, typed and whitelisted. */
export interface RoflPlayer {
  puuid: string | null
  riotIdGameName: string | null
  riotIdTagline: string | null
  championName: string
  teamId: 100 | 200
  win: boolean
  teamPosition: string
  individualPosition: string
  /** Riot match-v5 participant field → number (only fields present in the replay). */
  stats: Record<string, number>
}

export interface RoflMetadata { gameLengthMs: number; players: RoflPlayer[] }

/** .rofl counter → match-v5 participant field. */
export const ROFL_STAT_FIELDS: Readonly<Record<string, string>> = {
  CHAMPIONS_KILLED: 'kills', NUM_DEATHS: 'deaths', ASSISTS: 'assists',
  MINIONS_KILLED: 'totalMinionsKilled', NEUTRAL_MINIONS_KILLED: 'neutralMinionsKilled',
  GOLD_EARNED: 'goldEarned', GOLD_SPENT: 'goldSpent', LEVEL: 'champLevel', EXP: 'champExperience',
  ITEM0: 'item0', ITEM1: 'item1', ITEM2: 'item2', ITEM3: 'item3', ITEM4: 'item4', ITEM5: 'item5', ITEM6: 'item6',
  SUMMONER_SPELL_1: 'summoner1Id', SUMMONER_SPELL_2: 'summoner2Id',
  TOTAL_DAMAGE_DEALT: 'totalDamageDealt', TOTAL_DAMAGE_DEALT_TO_CHAMPIONS: 'totalDamageDealtToChampions',
  PHYSICAL_DAMAGE_DEALT_TO_CHAMPIONS: 'physicalDamageDealtToChampions', MAGIC_DAMAGE_DEALT_TO_CHAMPIONS: 'magicDamageDealtToChampions',
  TRUE_DAMAGE_DEALT_TO_CHAMPIONS: 'trueDamageDealtToChampions', TOTAL_DAMAGE_TAKEN: 'totalDamageTaken',
  TOTAL_DAMAGE_SELF_MITIGATED: 'damageSelfMitigated', TOTAL_DAMAGE_DEALT_TO_BUILDINGS: 'damageDealtToBuildings',
  TOTAL_DAMAGE_DEALT_TO_TURRETS: 'damageDealtToTurrets', TOTAL_DAMAGE_DEALT_TO_OBJECTIVES: 'damageDealtToObjectives',
  TOTAL_DAMAGE_DEALT_TO_EPIC_MONSTERS: 'damageDealtToEpicMonsters',
  TOTAL_HEAL: 'totalHeal', TOTAL_HEAL_ON_TEAMMATES: 'totalHealsOnTeammates', TOTAL_DAMAGE_SHIELDED_ON_TEAMMATES: 'totalDamageShieldedOnTeammates',
  TIME_CCING_OTHERS: 'timeCCingOthers', TOTAL_TIME_CROWD_CONTROL_DEALT: 'totalTimeCCDealt',
  TOTAL_TIME_SPENT_DEAD: 'totalTimeSpentDead', LONGEST_TIME_SPENT_LIVING: 'longestTimeSpentLiving', TIME_PLAYED: 'timePlayed',
  VISION_SCORE: 'visionScore', WARD_PLACED: 'wardsPlaced', WARD_KILLED: 'wardsKilled',
  WARD_PLACED_DETECTOR: 'detectorWardsPlaced', VISION_WARDS_BOUGHT_IN_GAME: 'visionWardsBoughtInGame',
  SIGHT_WARDS_BOUGHT_IN_GAME: 'sightWardsBoughtInGame',
  DOUBLE_KILLS: 'doubleKills', TRIPLE_KILLS: 'tripleKills', QUADRA_KILLS: 'quadraKills', PENTA_KILLS: 'pentaKills',
  LARGEST_KILLING_SPREE: 'largestKillingSpree', LARGEST_MULTI_KILL: 'largestMultiKill', KILLING_SPREES: 'killingSprees',
  TURRETS_KILLED: 'turretKills', TURRET_TAKEDOWNS: 'turretTakedowns', BARRACKS_KILLED: 'inhibitorKills',
  BARRACKS_TAKEDOWNS: 'inhibitorTakedowns', BARON_KILLS: 'baronKills', DRAGON_KILLS: 'dragonKills',
  OBJECTIVES_STOLEN: 'objectivesStolen', OBJECTIVES_STOLEN_ASSISTS: 'objectivesStolenAssists',
}

const POSITIONS = new Set(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY', ''])
/**
 * Characters a name never holds: C0 controls, DEL, zero-width and bidi controls (U+200B-200F, U+2028-202E,
 * U+2066-2069): the same set as cloudflare/shared/accessRequest.ts (Cyber R3, 30/11/2026).
 */
const isUnsafeChar = (c: number): boolean =>
  c < 0x20 || c === 0x7f || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)
/** A short printable string, or null (names, tags, ids: never markup, control, zero-width or bidi characters). */
const str = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s || s.length > max || /[<>]/.test(s)) return null
  for (let i = 0; i < s.length; i++) if (isUnsafeChar(s.charCodeAt(i))) return null
  return s
}
/**
 * A counter is a whole number from 0 to this (Cyber R1: a Prisma Int write throws past 2^31, and on a decimal: every
 * whitelisted counter and the game length are integers in the real replays, checked on all 7).
 */
export const ROFL_MAX_COUNTER = 10_000_000
const num = (v: unknown, max = ROFL_MAX_COUNTER): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,12}$/.test(v.trim()) ? Number(v) : NaN
  return Number.isInteger(n) && n >= 0 && n <= max ? n : null
}

/** The metadata JSON text → game length and players. Throws RoflParseError on anything unexpected. */
export function parseRoflMetadata(text: string): RoflMetadata {
  if (text.length > ROFL_MAX_META_BYTES) throw new RoflParseError('bad-metadata')
  let meta: unknown
  try { meta = JSON.parse(text) } catch { throw new RoflParseError('bad-metadata') }
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new RoflParseError('bad-metadata')
  const m = meta as Record<string, unknown>
  const gameLengthMs = num(m.gameLength, 4 * 3600_000)
  if (gameLengthMs === null || gameLengthMs <= 0 || gameLengthMs > 4 * 3600_000) throw new RoflParseError('bad-metadata')
  if (typeof m.statsJson !== 'string') throw new RoflParseError('bad-metadata')
  let rows: unknown
  try { rows = JSON.parse(m.statsJson) } catch { throw new RoflParseError('bad-metadata') }
  if (!Array.isArray(rows) || rows.length === 0) throw new RoflParseError('no-players')
  if (rows.length > ROFL_MAX_PLAYERS) throw new RoflParseError('bad-metadata')
  const players = rows.map((row) => playerFromStatsRow(row))
  return { gameLengthMs, players }
}

/**
 * One player's line (the replay's own attribute names, as in statsJson and in a ReplayBook CSV export) → typed,
 * whitelisted player. Throws RoflParseError('bad-metadata') when the champion or the team is not valid.
 */
export function playerFromStatsRow(row: unknown): RoflPlayer {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new RoflParseError('bad-metadata')
  const r = row as Record<string, unknown>
  const championName = str(r.SKIN, 40)
  const team = num(r.TEAM)
  // Riot's internal champion name (MonkeyKing, XinZhao, KSante): it ends up in a Data Dragon URL (Cyber R2).
  if (!championName || !/^[A-Za-z0-9]{1,30}$/.test(championName) || (team !== 100 && team !== 200)) throw new RoflParseError('bad-metadata')
  const stats: Record<string, number> = {}
  for (const [k, field] of Object.entries(ROFL_STAT_FIELDS)) {
    const n = num(r[k])
    if (n !== null) stats[field] = n
  }
  const pos = (v: unknown) => { const p = str(v, 10)?.toUpperCase() ?? ''; return POSITIONS.has(p) ? p : '' }
  const puuid = str(r.PUUID, 100)
  return {
    puuid: puuid && /^[A-Za-z0-9_-]{20,100}$/.test(puuid) ? puuid : null,
    riotIdGameName: str(r.RIOT_ID_GAME_NAME, 32),
    riotIdTagline: str(r.RIOT_ID_TAG_LINE, 8),
    championName,
    teamId: team,
    win: r.WIN === 'Win',
    teamPosition: pos(r.TEAM_POSITION),
    individualPosition: pos(r.INDIVIDUAL_POSITION),
    stats,
  }
}

/** Platform prefixes of match ids (match-v5). */
const PLATFORMS = new Set(['BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2'])

/** "EUW1-7942041499.rofl" (also "… (1).rofl" from a second download) → "EUW1_7942041499"; null when renamed. */
export function matchIdFromRoflName(fileName: string): string | null {
  const base = fileName.replace(/^.*[\\/]/, '')
  const m = /^([A-Z]{2,4}\d?)[-_](\d{6,13})(?:\s*\(\d{1,3}\))?\.rofl$/i.exec(base)
  if (!m) return null
  const platform = m[1].toUpperCase()
  return PLATFORMS.has(platform) ? `${platform}_${m[2]}` : null
}

/** The account (its app puuid) whose Riot ID is this replay player's, if any. */
export function ownPuuidFor(player: RoflPlayer, accounts: Array<{ puuid: string; gameName: string; tagLine: string }>): string | null {
  if (player.puuid && accounts.some((a) => a.puuid === player.puuid)) return player.puuid
  const n = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()
  return accounts.find((a) => n(a.gameName) === n(player.riotIdGameName) && n(a.tagLine) === n(player.riotIdTagline))?.puuid ?? null
}

/** The player of this PC in the replay: by puuid, then by Riot ID (case/spaces ignored), then by the champion played. */
export function findRoflPlayer(
  players: RoflPlayer[],
  me: { puuids: string[]; riotIds: Array<{ gameName: string; tagLine: string }>; champion?: string | null },
): number {
  const byPuuid = players.findIndex((p) => p.puuid && me.puuids.includes(p.puuid))
  if (byPuuid >= 0) return byPuuid
  const n = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()
  const byId = players.findIndex((p) => me.riotIds.some((r) => n(r.gameName) === n(p.riotIdGameName) && n(r.tagLine) === n(p.riotIdTagline)))
  if (byId >= 0) return byId
  if (me.champion) {
    const same = players.map((p, i) => (n(p.championName) === n(me.champion) ? i : -1)).filter((i) => i >= 0)
    if (same.length === 1) return same[0]
  }
  return -1
}

/**
 * 03/12/2026: the team objectives of a replay, summed from its players' end-of-game counters (match-v5
 * info.teams[].objectives, read by the session sheets). Dragons and barons are always last-hit by a champion; towers
 * and inhibitors count those a champion destroyed (one taken by minions only is in no counter: a lower bound). No first
 * flags (a replay has none), and no herald or grubs counters: those stay absent.
 */
export function teamObjectives(players: readonly RoflPlayer[], teamId: 100 | 200): Record<string, { kills: number }> {
  const side = players.filter((p) => p.teamId === teamId)
  const sum = (field: string) => side.reduce((n, p) => n + (p.stats[field] ?? 0), 0)
  return {
    champion: { kills: sum('kills') }, dragon: { kills: sum('dragonKills') }, baron: { kills: sum('baronKills') },
    tower: { kills: sum('turretKills') }, inhibitor: { kills: sum('inhibitorKills') },
  }
}

export const QUEUE_IDS: Readonly<Record<string, number>> = { soloq: 420, flex: 440, normal: 400, aram: 450, custom: 0 }

/**
 * A match-v5 shaped body from the replay, so History, Stats and the session figures read it like any match. Flagged
 * `metadata.source = 'rofl'`: no timeline, no challenges, no runes; the participant order follows the replay (team 100
 * then 200), which is not guaranteed to be Riot's participantId order, so a Riot timeline must never be read against it.
 */
export function buildMatchFromRofl(input: {
  matchId: string
  gameVersion: string
  meta: RoflMetadata
  gameEndAt: Date
  queueType: string
  /**
   * The player of this PC and the puuid the app knows their account by. A replay holds Riot's raw puuid, the API
   * (hence the app) an app-encrypted one: without this, History and the per-account summaries never find the player.
   */
  self?: { index: number; puuid: string }
  /**
   * For a copy shared with a team (Cyber M1, 01/12/2026): the app puuids by riotIdKey; every other player is
   * rofl-unknown-<n>, never the replay's raw puuid.
   */
  shared?: { appPuuids: ReadonlyMap<string, string>; riotIdKey: (gameName: string | null, tagLine: string | null) => string }
  /** 03/12: a custom game's positions are deduced (customPositionsCore); the roster role of a known player is the last resort. */
  rosterRoleOf?: (gameName: string | null, tagLine: string | null) => string | null | undefined
}): any {
  const durationSec = Math.round(input.meta.gameLengthMs / 1000)
  const end = input.gameEndAt.getTime()
  const otherPuuid = (p: RoflPlayer, i: number): string => input.shared
    ? input.shared.appPuuids.get(input.shared.riotIdKey(p.riotIdGameName, p.riotIdTagline)) ?? `rofl-unknown-${i + 1}`
    : p.puuid ?? `rofl-unknown-${i + 1}`
  const participants = input.meta.players.map((p, i) => ({
    participantId: i + 1,
    puuid: input.self?.index === i ? input.self.puuid : otherPuuid(p, i),
    riotIdGameName: p.riotIdGameName ?? '',
    riotIdTagline: p.riotIdTagline ?? '',
    championName: p.championName,
    teamId: p.teamId,
    win: p.win,
    teamPosition: p.teamPosition,
    individualPosition: p.individualPosition,
    lane: p.teamPosition,
    ...p.stats,
  }))
  const teamWin = (team: 100 | 200) => input.meta.players.some((p) => p.teamId === team && p.win)
  const match = {
    metadata: { matchId: input.matchId, dataVersion: 'rofl', source: 'rofl', participants: participants.map((p) => p.puuid) },
    info: {
      gameId: Number(input.matchId.split('_')[1]) || 0,
      platformId: input.matchId.split('_')[0],
      gameVersion: input.gameVersion,
      gameMode: input.queueType === 'aram' ? 'ARAM' : 'CLASSIC',
      mapId: input.queueType === 'aram' ? 12 : 11,
      queueId: QUEUE_IDS[input.queueType] ?? 0,
      gameDuration: durationSec,
      gameEndTimestamp: end,
      gameStartTimestamp: end - durationSec * 1000,
      gameCreation: end - durationSec * 1000,
      participants,
      teams: ([100, 200] as const).map((teamId) => ({ teamId, win: teamWin(teamId), objectives: teamObjectives(input.meta.players, teamId) })),
    },
  }
  // 03/12: a custom game has no role select: the replay's TEAM_POSITION is the client's guess, not trusted. No timeline
  // in a replay: Smite, the support item, CS, spells, then the roster role.
  if (input.queueType === 'custom') {
    applyCustomPositions(match, null, (p: any) => input.rosterRoleOf?.(p.riotIdGameName || null, p.riotIdTagline || null))
  }
  return match
}

/** A match body built from a replay (object or JSON text): partial, no timeline. */
export function isRoflMatch(match: unknown): boolean {
  if (typeof match === 'string') return match.includes('"source":"rofl"') && /"dataVersion":"rofl"/.test(match)
  return (match as any)?.metadata?.source === 'rofl'
}
