/**
 * 30/11/2026: import a game from its .rofl replay (roflCore.ts has the format and what a replay does / does not give).
 * The file is read with bounded reads only: its size is checked first, then the first 64 bytes, the last 4 and the
 * metadata block. The replay chunks are never decompressed nor run.
 */
import { app } from 'electron'
import { closeSync, existsSync, fstatSync, lstatSync, openSync, readFileSync, readSync } from 'fs'
import { basename, extname, join } from 'path'
import { getPrisma } from './database'
import { readMatch, saveMatch } from './matchStore'
import { knownRosterRoles } from './appPuuids'
import { riotIdKey } from './lcuCore'
import { extractPlayerStats, isQueueSessionEligible } from './riotClient'
import { isOffSessionSession } from './offSessionGames'
import { leagueDirsFromInstalls } from './gameLogCore'
import { CSV_MAX_BYTES, matchIdFromCsvName, replaybookCsvToMetadata } from './replaybookCsvCore'
import {
  ROFL_HEAD_BYTES, ROFL_MAX_FILE_BYTES, RoflParseError, buildMatchFromRofl, findRoflPlayer, isRoflMatch, ownPuuidFor,
  matchIdFromRoflName, parseRoflHeader, parseRoflMetadata, roflMetadataSpan, type RoflHeader, type RoflMetadata,
} from './roflCore'

export const ROFL_QUEUES = ['soloq', 'flex', 'normal', 'aram', 'custom'] as const
export type RoflQueue = typeof ROFL_QUEUES[number]

export type RoflImportResult =
  | { ok: true; gameId: string; matchId: string; source: 'rofl' | 'riot'; champion: string; win: boolean }
  | { ok: false; reason: 'not-found' | 'renamed' | 'other-game' | 'already-imported' | 'player-not-found' | 'not-a-file' | `parse:${string}`; otherGameId?: string; matchId?: string }

/** The replay's header and metadata. Throws RoflParseError (or 'not-a-file'). */
export function readRoflFile(filePath: string): { header: RoflHeader; meta: RoflMetadata; size: number } {
  if (extname(filePath).toLowerCase() !== '.rofl') throw new RoflParseError('bad-magic')
  const ls = lstatSync(filePath)
  if (!ls.isFile()) throw new Error('not-a-file')
  if (ls.size < ROFL_HEAD_BYTES + 6) throw new RoflParseError('too-small')
  if (ls.size > ROFL_MAX_FILE_BYTES) throw new RoflParseError('too-large')
  const fd = openSync(filePath, 'r')
  try {
    const size = fstatSync(fd).size
    if (size !== ls.size) throw new Error('not-a-file')
    const head = Buffer.alloc(ROFL_HEAD_BYTES)
    readSync(fd, head, 0, ROFL_HEAD_BYTES, 0)
    const header = parseRoflHeader(head)
    const tail = Buffer.alloc(4)
    readSync(fd, tail, 0, 4, size - 4)
    const span = roflMetadataSpan(size, tail.readUInt32LE(0))
    const block = Buffer.alloc(span.length)
    if (readSync(fd, block, 0, span.length, span.offset) !== span.length) throw new RoflParseError('bad-metadata-length')
    return { header, meta: parseRoflMetadata(block.toString('utf8')), size }
  } finally {
    closeSync(fd)
  }
}

/**
 * Where the client saves replays: a custom folder set in the client (lol-replays block of LCULocalPreferences.yaml,
 * read as text, never parsed as YAML code), else <Documents>/League of Legends/Replays. Null when none exists.
 */
export function defaultReplayDir(): string | null {
  try {
    const installs = 'C:/ProgramData/Riot Games/RiotClientInstalls.json'
    const dirs = existsSync(installs) ? leagueDirsFromInstalls(JSON.parse(readFileSync(installs, 'utf-8'))) : []
    for (const dir of [...dirs, 'C:/Riot Games/League of Legends']) {
      const prefs = join(dir, 'Config', 'LCULocalPreferences.yaml')
      if (!existsSync(prefs) || lstatSync(prefs).size > 2_000_000) continue
      const text = readFileSync(prefs, 'utf-8')
      const block = /lol-replays:\s*\n((?:[ \t]+.*\n?)*)/.exec(text)?.[1] ?? ''
      const custom = /[A-Za-z-]*(?:folder|path)[A-Za-z-]*:\s*["']?([A-Za-z]:[\\/][^"'\n]{1,240})["']?/i.exec(block)?.[1]?.trim()
      if (custom && existsSync(custom)) return custom
    }
  } catch { /* the default below */ }
  try {
    const d = join(app.getPath('documents'), 'League of Legends', 'Replays')
    return existsSync(d) ? d : null
  } catch {
    return null
  }
}

/**
 * Cyber R4 (30/11/2026): once Riot's own body replaces a replay body (ensureMatchCache), the game row is resynced from
 * it too, so no replay-derived figure stays behind. Never throws: the body itself is already saved.
 */
export async function resyncGameFromMatch(matchId: string, matchData: any): Promise<boolean> {
  try {
    const prisma = getPrisma()
    const game = await prisma.game.findFirst({ where: { matchId }, include: { session: { select: { userId: true, objectiveId: true } } } })
    if (!game) return false
    const user = await prisma.user.findUnique({ where: { id: game.session.userId } })
    const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
    const puuids = [user?.puuid, ...accounts.map((a) => a.puuid)].filter((p): p is string => !!p)
    const puuid = (matchData?.info?.participants ?? []).find((p: any) => puuids.includes(p.puuid))?.puuid
    const stats = puuid ? extractPlayerStats(matchData, puuid) : null
    if (!stats) return false
    const queue = stats.queueType ?? game.queueType
    // The detailed stats computed from the replay body are stale now: recomputed from Riot's on the next open.
    await prisma.gameDetailedStats.deleteMany({ where: { gameId: game.id } }).catch(() => {})
    await prisma.game.update({
      where: { id: game.id },
      data: {
        champion: stats.champion, role: stats.role, kills: stats.kills, deaths: stats.deaths, assists: stats.assists,
        cs: stats.cs, visionScore: stats.visionScore, duration: stats.duration, win: stats.win, gameEndAt: stats.gameEndAt,
        queueType: queue, isSessionEligible: isQueueSessionEligible(queue) && !isOffSessionSession(game.session),
        opponentChampion: stats.opponentChampion ?? null,
      },
    })
    return true
  } catch (err) {
    console.warn('[rofl] resync from the Riot body failed:', (err as Error)?.message ?? err)
    return false
  }
}

/** Imports the replay into a game Riot did not return. */
export async function importRoflForGame(gameId: string, filePath: string, queueType: RoflQueue): Promise<RoflImportResult> {
  const matchId = matchIdFromRoflName(basename(filePath))
  if (!matchId) return { ok: false, reason: 'renamed' }
  return importParsed(gameId, matchId, queueType, () => readRoflFile(filePath))
}

/** A ReplayBook CSV export (replaybookCsvCore.ts): the same end-of-game data, mapped the same way. */
export async function importReplaybookCsvForGame(gameId: string, filePath: string, queueType: RoflQueue): Promise<RoflImportResult> {
  const matchId = matchIdFromCsvName(basename(filePath))
  if (!matchId) return { ok: false, reason: 'renamed' }
  return importParsed(gameId, matchId, queueType, () => readCsvFile(filePath))
}

/** The CSV text, bounded (regular .csv file, ≤ 2 MB), as the same parsed shape as a replay. */
export function readCsvFile(filePath: string): { header: RoflHeader; meta: RoflMetadata } {
  if (extname(filePath).toLowerCase() !== '.csv') throw new RoflParseError('bad-magic')
  const ls = lstatSync(filePath)
  if (!ls.isFile()) throw new Error('not-a-file')
  if (ls.size > CSV_MAX_BYTES) throw new RoflParseError('too-large')
  // Cyber CSV1: same pattern as readRoflFile: the open file's own size must be the checked one, then one bounded read.
  const fd = openSync(filePath, 'r')
  let text: string
  try {
    const size = fstatSync(fd).size
    if (size !== ls.size || size > CSV_MAX_BYTES) throw new Error('not-a-file')
    const buf = Buffer.alloc(size)
    if (readSync(fd, buf, 0, size, 0) !== size) throw new Error('not-a-file')
    text = buf.toString('utf8')
  } finally {
    closeSync(fd)
  }
  const meta = replaybookCsvToMetadata(text)
  // A CSV carries no game version: the replay's own season rules apply (current season).
  return { header: { format: 0, gameVersion: 'replaybook-csv' }, meta }
}

async function importParsed(gameId: string, matchId: string, queueType: RoflQueue, read: () => { header: RoflHeader; meta: RoflMetadata }): Promise<RoflImportResult> {
  const prisma = getPrisma()
  const game = await prisma.game.findUnique({ where: { id: gameId }, include: { session: { select: { userId: true, objectiveId: true } } } })
  if (!game) return { ok: false, reason: 'not-found' }

  // A game that already has its real id only takes ITS replay.
  if (!game.matchId.startsWith('live_') && game.matchId !== matchId) return { ok: false, reason: 'other-game', matchId: game.matchId }
  const other = await prisma.game.findFirst({ where: { matchId, NOT: { id: gameId } }, select: { id: true } })
  if (other) return { ok: false, reason: 'already-imported', otherGameId: other.id, matchId }

  let parsed: { header: RoflHeader; meta: RoflMetadata }
  try {
    parsed = read()
  } catch (err) {
    if (err instanceof RoflParseError) return { ok: false, reason: `parse:${err.code}` }
    return { ok: false, reason: 'not-a-file' }
  }

  const user = await prisma.user.findUnique({ where: { id: game.session.userId } })
  const accounts = user ? await prisma.account.findMany({ where: { userId: user.id } }) : []
  const puuids = [user?.puuid, ...accounts.map((a) => a.puuid)].filter((p): p is string => !!p)
  const riotIds = [
    ...(user ? [{ gameName: user.summonerName, tagLine: user.tagLine }] : []),
    ...accounts.map((a) => ({ gameName: a.gameName ?? '', tagLine: a.tagLine ?? '' })),
  ]
  const idx = findRoflPlayer(parsed.meta.players, { puuids, riotIds, champion: game.champion })
  if (idx < 0) return { ok: false, reason: 'player-not-found', matchId }

  // Riot's own body when it is already cached (then the replay only gave the id); else the replay's.
  const cached = await readMatch(prisma, matchId)
  const fromRiot = cached && !isRoflMatch(cached)
  // The player is stamped with the puuid the app knows their account by (the replay holds Riot's raw one).
  const ownAccounts = [
    ...(user ? [{ puuid: user.puuid, gameName: user.summonerName, tagLine: user.tagLine }] : []),
    ...accounts.map((a) => ({ puuid: a.puuid, gameName: a.gameName ?? '', tagLine: a.tagLine ?? '' })),
  ]
  const selfPuuid = ownPuuidFor(parsed.meta.players[idx], ownAccounts) ?? user?.puuid ?? null
  // 03/12: a custom replay's positions are deduced (customPositionsCore), this PC's roster roles as the last resort.
  const roles = !fromRiot && queueType === 'custom' ? await knownRosterRoles() : null
  const match = fromRiot ? cached : buildMatchFromRofl({
    matchId, gameVersion: parsed.header.gameVersion, meta: parsed.meta, gameEndAt: game.gameEndAt, queueType,
    ...(selfPuuid ? { self: { index: idx, puuid: selfPuuid } } : {}),
    rosterRoleOf: (g, t) => roles?.get(riotIdKey(g, t)),
  })
  const puuid = fromRiot
    ? (match.info.participants.find((p: any) => puuids.includes(p.puuid))?.puuid ?? match.info.participants[idx]?.puuid)
    : match.info.participants[idx].puuid
  const stats = extractPlayerStats(match, puuid)
  if (!stats) return { ok: false, reason: 'player-not-found', matchId }
  if (!fromRiot) await saveMatch(prisma, matchId, match, { overwrite: false })

  const queue = fromRiot ? (stats.queueType ?? queueType) : queueType
  await prisma.game.update({
    where: { id: gameId },
    data: {
      matchId,
      champion: stats.champion,
      role: stats.role,
      kills: stats.kills,
      deaths: stats.deaths,
      assists: stats.assists,
      cs: stats.cs,
      visionScore: stats.visionScore,
      duration: stats.duration,
      win: stats.win,
      queueType: queue,
      isSessionEligible: isQueueSessionEligible(queue) && !isOffSessionSession(game.session),
      opponentChampion: stats.opponentChampion ?? null,
      ...(fromRiot ? { gameEndAt: stats.gameEndAt } : {}),
    },
  })
  console.log(`[rofl] game ${gameId} ← ${matchId} (${fromRiot ? 'riot body cached' : 'replay ' + parsed.header.gameVersion}, ${stats.champion}, queue ${queue})`)
  return { ok: true, gameId, matchId, source: fromRiot ? 'riot' : 'rofl', champion: stats.champion, win: stats.win }
}
