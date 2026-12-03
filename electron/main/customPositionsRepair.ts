/**
 * 03/12/2026 · local repair of the custom games stored before the position inference (customPositionsRepairCore.ts).
 * Runs once per PC at start-up, in the background, without network: the cached bodies of custom games (client read or
 * replay) get their positions deduced again with their stored timeline (when there is one) and this PC's roster roles,
 * then the games of the PC's accounts get their role (and lane opponent) again, and their detailed stats are computed
 * again on the next read. Ranked and normal games are never touched. The flag and the counts are kept in
 * `<userData>/local-repairs.json`. Never throws.
 */
import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPrisma } from './database'
import { ownPuuids, readTimeline, saveMatch } from './matchStore'
import { extractPlayerStats } from './riotClient'
import { knownRosterRoles } from './appPuuids'
import { riotIdKey } from './lcuCore'
import { CUSTOM_POSITIONS_REPAIR_KEY, ownRole, repairCustomBody } from './customPositionsRepairCore'

type Flags = Record<string, { at: string; [k: string]: unknown }>

const flagsFile = () => join(app.getPath('userData'), 'local-repairs.json')

function readFlags(): Flags {
  try {
    if (!existsSync(flagsFile())) return {}
    const raw = JSON.parse(readFileSync(flagsFile(), 'utf8'))
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch { return {} }
}

function writeFlag(key: string, value: Record<string, unknown>): void {
  try {
    const tmp = flagsFile() + '.tmp'
    writeFileSync(tmp, JSON.stringify({ ...readFlags(), [key]: { at: new Date().toISOString(), ...value } }, null, 2))
    renameSync(tmp, flagsFile())
  } catch (err) {
    console.warn('[repair] flag not saved:', (err as Error)?.message)
  }
}

export interface CustomPositionsRepairResult { bodies: number; games: number; scanned: number }

/** The repair itself; null when it already ran on this PC. */
export async function repairLocalCustomPositions(): Promise<CustomPositionsRepairResult | null> {
  if (readFlags()[CUSTOM_POSITIONS_REPAIR_KEY]) return null
  const prisma = getPrisma()
  // Custom bodies only: a client read, a replay, or Riot's CUSTOM_GAME. The rule checks again (isCustomGame).
  const rows = await prisma.$queryRawUnsafe<Array<{ matchId: string }>>(
    `SELECT "matchId" FROM "MatchCache" WHERE instr("matchJson", '"gameType":"CUSTOM_GAME"') > 0 OR instr("matchJson", '"dataVersion":"lcu"') > 0 OR instr("matchJson", '"dataVersion":"rofl"') > 0`,
  )
  const [roles, own] = await Promise.all([knownRosterRoles(), ownPuuids(prisma)])
  const rosterRoleOf = (p: any) => roles.get(riotIdKey(p?.riotIdGameName, p?.riotIdTagline))
  let bodies = 0
  let games = 0
  for (const { matchId } of rows) {
    try {
      const row = await prisma.matchCache.findUnique({ where: { matchId }, select: { matchJson: true } })
      if (!row?.matchJson) continue
      const match = JSON.parse(row.matchJson)
      const timeline = await readTimeline(prisma, matchId).catch(() => null)
      const fixed = repairCustomBody(match, timeline?.info?.frames ?? null, rosterRoleOf)
      if (fixed.changed) {
        // The History / Dashboard summaries are written again with the body; the detailed stats on the next read.
        await saveMatch(prisma, matchId, fixed.match)
        await prisma.detailedStatsMemo.deleteMany({ where: { matchId } }).catch(() => {})
        bodies++
      }
      // The PC's games of this match (also when the body was already right but the game kept the old role).
      const role = ownRole(fixed.match, own)
      if (!role) continue
      const puuid = own.find((id) => (fixed.match.info.participants as any[]).some((p) => p?.puuid === id))!
      const stats = extractPlayerStats(fixed.match, puuid)
      const rowsOfGame = await prisma.game.findMany({ where: { matchId }, select: { id: true, role: true, opponentChampion: true } })
      for (const g of rowsOfGame) {
        const opponentChampion = stats?.opponentChampion ?? null
        if (g.role === role && (g.opponentChampion ?? null) === opponentChampion) continue
        await prisma.game.update({ where: { id: g.id }, data: { role, opponentChampion } })
        await prisma.gameDetailedStats.deleteMany({ where: { gameId: g.id } }).catch(() => {})
        games++
      }
    } catch (err) {
      console.warn(`[repair] custom positions: ${matchId} left as it is:`, (err as Error)?.message)
    }
  }
  const result = { bodies, games, scanned: rows.length }
  writeFlag(CUSTOM_POSITIONS_REPAIR_KEY, result)
  console.log(`[repair] custom positions: ${games} game(s) and ${bodies} match copy(ies) corrected, ${rows.length} custom match(es) read`)
  return result
}
