/**
 * 01/12/2026, user decision « Oui, lecture LCU » (docs/audits/BUG_SESSION_EQUIPE_CUSTOMS_01-12.md): custom games are
 * never served by Riot's match-v5, but the League client keeps them in its own match history, READ-ONLY over its local
 * API (127.0.0.1, the port and password of its lockfile):
 *   GET /lol-match-history/v1/games/{gameId}           the game: 10 participants, ~118 stats each, identities, teams
 *   GET /lol-match-history/v1/game-timelines/{gameId}  the timeline: one frame a minute (gold, XP, level, CS,
 *       position per player) and events (CHAMPION_KILL, ELITE_MONSTER_KILL, BUILDING_KILL with positions)
 * Checked on the user's 30/11 customs (16.23). This is the older (match-v4 style) format: mapped here to the match-v5
 * shape the app reads, flagged `metadata.source = 'lcu'`. Not in it vs Riot: item/ward/level-up/skill events,
 * challenges, per-frame damage stats. Pure, no IO; the input is treated as untrusted (bounded numbers, whitelists).
 *
 * 03/12: a CUSTOM game has no role select, so the client's lane / role is its own guess, often wrong (EUW1_8062676277:
 * Jax, top with TP, read « UTILITY »; Nautilus, support item, read « TOP »). For a custom game the positions are deduced
 * from what the players did (src/lib/customPositionsCore.ts): here without the timeline, then again with it by the
 * caller (lcuImport.ts). Other games keep the client's lane / role (normalizeTeamPositions).
 */
import { applyCustomPositions } from '../../src/lib/customPositionsCore'

export interface Lockfile { port: number; password: string; protocol: 'https' }

/** "LeagueClient:pid:port:password:https" → port + password; null when malformed. */
export function parseLockfile(text: string): Lockfile | null {
  const parts = text.trim().split(':')
  if (parts.length !== 5) return null
  const port = Number(parts[2])
  const password = parts[3]
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(password)) return null
  if (parts[4] !== 'https') return null
  return { port, password, protocol: 'https' }
}

const MAX = 10_000_000
const int = (v: unknown, max = MAX): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : null)
const coord = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= -1000 && v <= 20000 ? v : null)
const shortStr = (v: unknown, max: number, re: RegExp): string | null => {
  if (typeof v !== 'string') return null
  const s = v.trim()
  if (!s || s.length > max || !re.test(s)) return null
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x20 || c === 0x7f || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069)) return null
  }
  return s
}
const NAME_RE = /^[^<>]+$/
const ENUM_RE = /^[A-Z0-9_]{1,40}$/

/** Client stat (v4 name) → match-v5 participant field. Kept as whole numbers 0..10 000 000. */
export const LCU_STAT_FIELDS: Readonly<Record<string, string>> = {
  kills: 'kills', deaths: 'deaths', assists: 'assists', champLevel: 'champLevel',
  goldEarned: 'goldEarned', goldSpent: 'goldSpent', totalMinionsKilled: 'totalMinionsKilled', neutralMinionsKilled: 'neutralMinionsKilled',
  item0: 'item0', item1: 'item1', item2: 'item2', item3: 'item3', item4: 'item4', item5: 'item5', item6: 'item6',
  totalDamageDealt: 'totalDamageDealt', totalDamageDealtToChampions: 'totalDamageDealtToChampions',
  physicalDamageDealtToChampions: 'physicalDamageDealtToChampions', magicDamageDealtToChampions: 'magicDamageDealtToChampions',
  trueDamageDealtToChampions: 'trueDamageDealtToChampions', totalDamageTaken: 'totalDamageTaken',
  physicalDamageTaken: 'physicalDamageTaken', magicalDamageTaken: 'magicDamageTaken', trueDamageTaken: 'trueDamageTaken',
  damageSelfMitigated: 'damageSelfMitigated', damageDealtToObjectives: 'damageDealtToObjectives', damageDealtToTurrets: 'damageDealtToTurrets',
  totalHeal: 'totalHeal', totalUnitsHealed: 'totalUnitsHealed', timeCCingOthers: 'timeCCingOthers', totalTimeCrowdControlDealt: 'totalTimeCCDealt',
  longestTimeSpentLiving: 'longestTimeSpentLiving', largestKillingSpree: 'largestKillingSpree', largestMultiKill: 'largestMultiKill',
  killingSprees: 'killingSprees', doubleKills: 'doubleKills', tripleKills: 'tripleKills', quadraKills: 'quadraKills', pentaKills: 'pentaKills',
  largestCriticalStrike: 'largestCriticalStrike', turretKills: 'turretKills', inhibitorKills: 'inhibitorKills',
  visionScore: 'visionScore', wardsPlaced: 'wardsPlaced', wardsKilled: 'wardsKilled',
  visionWardsBoughtInGame: 'visionWardsBoughtInGame', sightWardsBoughtInGame: 'sightWardsBoughtInGame',
  perkPrimaryStyle: 'perkPrimaryStyle', perkSubStyle: 'perkSubStyle',
}
const BOOL_FIELDS = ['firstBloodKill', 'firstBloodAssist', 'firstTowerKill', 'firstTowerAssist', 'gameEndedInSurrender', 'gameEndedInEarlySurrender'] as const

/** The client's lane/role → match-v5 teamPosition (custom games may leave it empty). */
export function teamPositionOf(lane: unknown, role: unknown): string {
  const l = typeof lane === 'string' ? lane.toUpperCase() : ''
  const r = typeof role === 'string' ? role.toUpperCase() : ''
  if (l === 'TOP') return 'TOP'
  if (l === 'JUNGLE') return 'JUNGLE'
  if (l === 'MIDDLE' || l === 'MID') return 'MIDDLE'
  if (l === 'BOTTOM' || l === 'BOT') return r === 'DUO_SUPPORT' || r === 'SUPPORT' ? 'UTILITY' : 'BOTTOM'
  return ''
}

const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
/**
 * Custom games give the client little to place players with (checked on 30/11: two "JUNGLE" on one side, the top laner
 * among them). Per team: on a duplicate the most fitting player keeps the role (JUNGLE: most jungle camps; BOTTOM vs
 * UTILITY: most lane CS), the others are unplaced; then a single unplaced player takes the single free role.
 */
export function normalizeTeamPositions<P extends { teamId: number; teamPosition: string; neutralMinionsKilled?: unknown; totalMinionsKilled?: unknown }>(participants: P[]): P[] {
  const n = (v: unknown) => (typeof v === 'number' ? v : 0)
  for (const team of [100, 200]) {
    const side = participants.filter((p) => p.teamId === team)
    // Two "BOTTOM" with no support named: the lower lane CS is the support.
    const bots = side.filter((p) => p.teamPosition === 'BOTTOM')
    if (bots.length === 2 && !side.some((p) => p.teamPosition === 'UTILITY')) {
      const [low] = [...bots].sort((a, b) => n(a.totalMinionsKilled) - n(b.totalMinionsKilled))
      low.teamPosition = 'UTILITY'
    }
    for (const role of ROLES) {
      const holders = side.filter((p) => p.teamPosition === role)
      if (holders.length < 2) continue
      const score = (p: P) => (role === 'JUNGLE' ? n(p.neutralMinionsKilled) : n(p.totalMinionsKilled))
      const keep = [...holders].sort((a, b) => score(b) - score(a))[0]
      for (const p of holders) if (p !== keep) p.teamPosition = ''
    }
    const free = ROLES.filter((r) => !side.some((p) => p.teamPosition === r))
    const unplaced = side.filter((p) => !p.teamPosition)
    if (free.length === 1 && unplaced.length === 1) unplaced[0].teamPosition = free[0]
  }
  for (const p of participants) Object.assign(p, { individualPosition: p.teamPosition, lane: p.teamPosition })
  return participants
}

/** Platform ids a match id may start with (match-v5). */
const PLATFORMS = new Set(['BR1', 'EUN1', 'EUW1', 'JP1', 'KR', 'LA1', 'LA2', 'ME1', 'NA1', 'OC1', 'PH2', 'RU', 'SG2', 'TH2', 'TR1', 'TW2', 'VN2'])
export function matchIdOfLcuGame(game: any): string | null {
  const platform = typeof game?.platformId === 'string' ? game.platformId.toUpperCase() : ''
  const id = int(game?.gameId, 9_999_999_999_999)
  return PLATFORMS.has(platform) && id ? `${platform}_${id}` : null
}

export class LcuShapeError extends Error {
  constructor(public readonly code: 'not-a-game' | 'bad-participants' | 'bad-timeline') { super(code); this.name = 'LcuShapeError' }
}

/** "Game Name#TAG" normalised like Riot compares them (case and spaces ignored). */
export const riotIdKey = (gameName: unknown, tagLine: unknown): string =>
  `${String(gameName ?? '').replace(/\s+/g, '').toLowerCase()}#${String(tagLine ?? '').replace(/\s+/g, '').toLowerCase()}`

/**
 * The client's game → match-v5 shaped body. `championKeys` = Data Dragon id → internal name (MonkeyKing…).
 * `appPuuids` (riotIdKey → puuid): the client gives Riot's raw puuids, the app knows players by app ones (its accounts,
 * its rosters): a participant whose Riot ID is known gets the app's puuid, so History, summaries and team stats find them.
 */
export function lcuGameToMatch(game: any, championKeys: Readonly<Record<number, string>>, appPuuids?: ReadonlyMap<string, string>): any {
  const matchId = matchIdOfLcuGame(game)
  const duration = int(game?.gameDuration, 4 * 3600)
  const creation = int(game?.gameCreation, 4_102_444_800_000)
  if (!matchId || !duration || !creation) throw new LcuShapeError('not-a-game')
  const parts: any[] = Array.isArray(game?.participants) ? game.participants : []
  const ids: any[] = Array.isArray(game?.participantIdentities) ? game.participantIdentities : []
  if (parts.length < 1 || parts.length > 16) throw new LcuShapeError('bad-participants')
  const teams: any[] = Array.isArray(game?.teams) ? game.teams : []
  const teamWin = new Map(teams.map((t) => [int(t?.teamId), t?.win === 'Win']))
  const custom = game?.gameType === 'CUSTOM_GAME'
  const participants = parts.map((p) => {
    const pid = int(p?.participantId, 16)
    const teamId = int(p?.teamId)
    const champ = championKeys[int(p?.championId, 10_000) ?? -1]
    if (!pid || (teamId !== 100 && teamId !== 200) || !champ || !/^[A-Za-z0-9]{1,30}$/.test(champ)) throw new LcuShapeError('bad-participants')
    const player = ids.find((x) => x?.participantId === pid)?.player ?? {}
    const stats: Record<string, number | boolean> = {}
    for (const [k, field] of Object.entries(LCU_STAT_FIELDS)) {
      const n = int(p?.stats?.[k])
      if (n !== null) stats[field] = n
    }
    for (const k of BOOL_FIELDS) if (typeof p?.stats?.[k] === 'boolean') stats[k] = p.stats[k]
    // Custom game: the client's lane / role is only a tie-break of the deduction below (applyCustomPositions).
    const position = teamPositionOf(p?.timeline?.lane, p?.timeline?.role)
    return {
      participantId: pid,
      // Cyber M1 (01/12/2026): the client's raw puuid is an identifier the Riot API never exposes; it is never kept nor
      // shared (match_json goes to the team): a player the app does not know is lcu-unknown-<participantId>.
      puuid: appPuuids?.get(riotIdKey(player.gameName, player.tagLine)) ?? `lcu-unknown-${pid}`,
      riotIdGameName: shortStr(player.gameName, 32, NAME_RE) ?? '',
      riotIdTagline: shortStr(player.tagLine, 8, NAME_RE) ?? '',
      summonerName: shortStr(player.summonerName, 32, NAME_RE) ?? '',
      championId: int(p?.championId, 10_000),
      championName: champ,
      teamId,
      win: typeof p?.stats?.win === 'boolean' ? p.stats.win : !!teamWin.get(teamId),
      teamPosition: position,
      individualPosition: position,
      lane: position,
      summoner1Id: int(p?.spell1Id, 100_000) ?? 0,
      summoner2Id: int(p?.spell2Id, 100_000) ?? 0,
      ...stats,
    }
  }).sort((a, b) => a.participantId - b.participantId)
  if (!custom) normalizeTeamPositions(participants)
  const objective = (t: any, k: string) => int(t?.[k]) ?? 0
  const match = {
    metadata: { matchId, dataVersion: 'lcu', source: 'lcu', participants: participants.map((p) => p.puuid) },
    info: {
      gameId: Number(matchId.split('_')[1]),
      platformId: matchId.split('_')[0],
      gameVersion: shortStr(game?.gameVersion, 32, /^\d{1,3}(\.\d{1,6}){1,3}$/) ?? '',
      gameMode: shortStr(game?.gameMode, 40, ENUM_RE) ?? 'CLASSIC',
      gameType: shortStr(game?.gameType, 40, ENUM_RE) ?? 'CUSTOM_GAME',
      mapId: int(game?.mapId, 100) ?? 11,
      // match-v5 gives custom games queue 0 (the client says 3100): the app reads 0 as « custom » everywhere.
      queueId: game?.gameType === 'CUSTOM_GAME' ? 0 : int(game?.queueId, 100_000) ?? 0,
      gameCreation: creation,
      gameStartTimestamp: creation,
      gameEndTimestamp: creation + duration * 1000,
      gameDuration: duration,
      participants,
      teams: [100, 200].map((teamId) => {
        const t = teams.find((x) => int(x?.teamId) === teamId) ?? {}
        return {
          teamId, win: t.win === 'Win',
          objectives: {
            baron: { kills: objective(t, 'baronKills') }, dragon: { kills: objective(t, 'dragonKills') },
            riftHerald: { kills: objective(t, 'riftHeraldKills') }, tower: { kills: objective(t, 'towerKills') },
            inhibitor: { kills: objective(t, 'inhibitorKills') }, horde: { kills: objective(t, 'hordeKills') },
            champion: { kills: participants.filter((p) => p.teamId === teamId).reduce((s, p) => s + (typeof (p as any).kills === 'number' ? (p as any).kills : 0), 0) },
          },
        }
      }),
    },
  }
  if (custom) applyCustomPositions(match)
  return match
}

const EVENT_TYPES = new Set(['CHAMPION_KILL', 'ELITE_MONSTER_KILL', 'BUILDING_KILL', 'TURRET_PLATE_DESTROYED', 'WARD_PLACED', 'WARD_KILL', 'ITEM_PURCHASED', 'LEVEL_UP', 'SKILL_LEVEL_UP'])
const pos = (p: any) => (coord(p?.x) !== null && coord(p?.y) !== null ? { x: p.x, y: p.y } : undefined)

/** The client's timeline → match-v5 shaped timeline (same participant ids as lcuGameToMatch). */
/**
 * The client's end-of-game stats have no total XP (match-v5 `champExperience`), so XP/min read 0 for every custom
 * (user report 02/12). The timeline's last frame carries each player's XP: copy it when the field is missing.
 */
export function fillChampExperience(match: any, timelineV5: any): void {
  const frames: any[] = timelineV5?.info?.frames ?? timelineV5?.frames ?? []
  const last = frames[frames.length - 1]?.participantFrames
  if (!last) return
  for (const p of match?.info?.participants ?? []) {
    if (typeof p.champExperience === 'number' && p.champExperience > 0) continue
    const xp = last[String(p.participantId)]?.xp
    if (typeof xp === 'number' && xp > 0) p.champExperience = xp
  }
}

export function lcuTimelineToV5(timeline: any, match: any): any {
  const frames: any[] = Array.isArray(timeline?.frames) ? timeline.frames : []
  if (frames.length < 1 || frames.length > 400) throw new LcuShapeError('bad-timeline')
  const teamOf = new Map<number, number>(match.info.participants.map((p: any) => [p.participantId, p.teamId]))
  const outFrames = frames.map((f) => {
    const participantFrames: Record<string, any> = {}
    for (const pf of Object.values(f?.participantFrames ?? {}) as any[]) {
      const pid = int(pf?.participantId, 16)
      if (!pid || !teamOf.has(pid)) continue
      participantFrames[String(pid)] = {
        participantId: pid,
        currentGold: int(pf.currentGold) ?? 0,
        totalGold: int(pf.totalGold) ?? 0,
        xp: int(pf.xp) ?? 0,
        level: int(pf.level, 30) ?? 1,
        minionsKilled: int(pf.minionsKilled) ?? 0,
        jungleMinionsKilled: int(pf.jungleMinionsKilled) ?? 0,
        position: pos(pf.position) ?? { x: 0, y: 0 },
      }
    }
    const events = (Array.isArray(f?.events) ? f.events : []).filter((e: any) => EVENT_TYPES.has(e?.type)).slice(0, 2000).map((e: any) => {
      const out: Record<string, unknown> = { type: e.type, timestamp: int(e.timestamp, 4 * 3600_000) ?? 0 }
      for (const k of ['killerId', 'victimId', 'participantId', 'creatorId', 'itemId', 'skillSlot', 'level']) {
        const n = int(e[k], 1_000_000)
        if (n !== null) out[k] = n
      }
      for (const k of ['monsterType', 'monsterSubType', 'buildingType', 'laneType', 'towerType', 'wardType', 'levelUpType']) {
        const s = shortStr(e[k], 40, ENUM_RE)
        if (s) out[k] = s
      }
      if (Array.isArray(e.assistingParticipantIds)) out.assistingParticipantIds = e.assistingParticipantIds.filter((x: unknown) => int(x, 16)).slice(0, 10)
      const team = int(e.teamId)
      if (team === 100 || team === 200) out.teamId = team
      const p = pos(e.position)
      if (p) out.position = p
      // match-v5 names the killer's team on objectives; the client does not.
      if (e.type === 'ELITE_MONSTER_KILL' && typeof out.killerId === 'number') out.killerTeamId = teamOf.get(out.killerId as number) ?? 0
      return out
    })
    return { timestamp: int(f?.timestamp, 4 * 3600_000) ?? 0, participantFrames, events }
  })
  return {
    metadata: { matchId: match.metadata.matchId, dataVersion: 'lcu', participants: match.metadata.participants },
    info: { frameInterval: 60_000, frames: outFrames, participants: match.info.participants.map((p: any) => ({ participantId: p.participantId, puuid: p.puuid })) },
  }
}

/** A match body read from the League client (object or JSON text). */
export function isLcuMatch(match: unknown): boolean {
  if (typeof match === 'string') return /"dataVersion":"lcu"/.test(match)
  return (match as any)?.metadata?.dataVersion === 'lcu'
}
