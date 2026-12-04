import { app, BrowserWindow, clipboard, ClipboardItem, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { getPrisma } from '../database'
import { getAccountByRiotId, getLeagueEntriesByPuuid } from '../riotClient'
import { RiotAuthError } from '../riotTransport'
import { renderPoster } from '../lftPoster'
import { recordRankSnapshots } from '../weeklyAwards'
import { validatedHandle, id } from './validate'
import { parseLeagueEntries, peakFromReadings, type MemberRankResult, type PlayerPeaks, type PlayerRanks } from '../../../src/lib/rankCore'
import { seasonStartMs } from '../../../src/lib/lobbyFormCore'
import { mergeSeasonPeaks, type StoredSeasonPeak } from '../../../src/lib/seasonPeakCore'
import { mySeasonPeak, sharedSeasonPeaks } from '../seasonPeak'
import { isLftSize, soloPoolFromGames, soloRole, type SoloLftMember } from '../../../src/lib/lftCore'

/**
 * Looking-for-team announcements (Espace d'équipe):
 *  - team:member-ranks — Solo/Duo and Flex rank of each roster member
 *    (league-v4 by PUUID; the PUUID is resolved from the Riot ID and kept
 *    when missing, as auto-fill and scouting do). Short in-memory cache.
 *  - lft:export-png — renders the announcement off screen at its exact size
 *    (lftPoster.ts), then saves it (save dialog) and/or copies it.
 */

const RANK_TTL_MS = 5 * 60_000
const rankCache = new Map<string, { at: number; ranks: PlayerRanks }>()
const inFlight = new Map<string, Promise<PlayerRanks>>()

/** `fresh`: this call read Riot (not the cache, not another caller's read). */
async function ranksOf(puuid: string, region: string, force: boolean): Promise<{ ranks: PlayerRanks; at: number; fresh: boolean }> {
  const key = `${region}|${puuid}`
  const hit = rankCache.get(key)
  if (!force && hit && Date.now() - hit.at < RANK_TTL_MS) return { ranks: hit.ranks, at: hit.at, fresh: false }
  let pending = inFlight.get(key)
  const mine = !pending
  if (!pending) {
    pending = getLeagueEntriesByPuuid(puuid, region).then(parseLeagueEntries)
    inFlight.set(key, pending)
  }
  try {
    const ranks = await pending
    const at = Date.now()
    rankCache.set(key, { at, ranks })
    return { ranks, at, fresh: mine }
  } finally {
    inFlight.delete(key)
  }
}

/** A reading that came from Riot, for whoever keeps a rank history. */
export interface FreshRank {
  memberId: string
  puuid: string
  ranks: PlayerRanks
  /** When it was read (ms). */
  at: number
}

function errorResult(memberId: string, err: unknown): MemberRankResult {
  const message = err instanceof Error ? err.message : String(err)
  const code = err instanceof RiotAuthError
    ? (err.code === 'LOGIN_REQUIRED' ? 'login' : 'not-configured')
    : /\b404\b/.test(message) ? 'not-found' : 'unknown'
  return { memberId, status: 'error', code, message }
}

type RosterMember = { id: string; ign: string | null; tagLine: string | null; region: string | null; puuid: string | null }

async function memberRank(m: RosterMember, force: boolean): Promise<{ result: MemberRankResult; fresh: FreshRank | null }> {
  const ign = m.ign?.trim()
  const tag = m.tagLine?.trim()
  if (!ign || !tag || !m.region) return { result: { memberId: m.id, status: 'no-riot-id' }, fresh: null }
  try {
    let puuid = m.puuid
    if (!puuid) {
      const acct = await getAccountByRiotId(ign, tag, m.region)
      if (!acct?.puuid) throw new Error('Could not resolve Riot account (404)')
      puuid = acct.puuid
      await getPrisma().teamMember.update({ where: { id: m.id }, data: { puuid } })
    }
    const { ranks, at, fresh } = await ranksOf(puuid, m.region, force)
    return { result: { memberId: m.id, status: 'ok', ranks, fetchedAt: at }, fresh: fresh ? { memberId: m.id, puuid, ranks, at } : null }
  } catch (err) {
    console.warn('[lft] rank lookup failed for member', m.id, (err as Error)?.message)
    return { result: errorResult(m.id, err), fresh: null }
  }
}

/** Ranks of a team's roster. `fresh`: the readings that came from Riot on
 *  this call (the 5-minute cache left out); they also go to the weekly rank
 *  history (Grinder award), which never throws. */
export async function readTeamRanks(teamId: string, force: boolean): Promise<{ results: MemberRankResult[]; fresh: FreshRank[] }> {
  const team = await getPrisma().team.findUnique({ where: { id: teamId }, include: { members: true } })
  if (!team) throw new Error('Team not found')
  const read = await Promise.all(team.members.map((m: RosterMember) => memberRank(m, force)))
  const fresh = read.flatMap((r) => (r.fresh ? [r.fresh] : []))
  if (fresh.length) void recordRankSnapshots(fresh)
  return { results: read.map((r) => r.result), fresh }
}

const exportInput = z.object({
  markup: z.string().min(1).max(2_000_000),
  css: z.string().max(3_000_000),
  width: z.number().int(),
  height: z.number().int(),
  fileName: z.string().max(120).regex(/^[A-Za-z0-9._-]+\.png$/, 'invalid file name'),
  action: z.enum(['save', 'copy']),
}).refine((v) => isLftSize(v.width, v.height), 'unknown announcement size')

/** How many of the player's latest games make their solo pool (same order of size as a scouted pool). */
const SOLO_GAMES = 100

/**
 * Solo LFT for a player without a group (§ 18.2): the poster's roster member built from the active user (Riot ID,
 * role, pool from their own games) and their rank, read like a roster member's.
 */
export async function readMySoloLft(force: boolean): Promise<{ member: SoloLftMember; rank: MemberRankResult } | null> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true } })
  if (!user) return null
  const games = await prisma.game.findMany({
    where: { session: { userId: user.id } },
    orderBy: { gameEndAt: 'desc' },
    take: SOLO_GAMES,
    select: { champion: true, role: true, win: true },
  })
  const role = soloRole(user.mainRole, games) ?? 'MID'
  const member: SoloLftMember = {
    id: 'me', teamId: '', displayName: user.summonerName, ign: user.summonerName, tagLine: user.tagLine || null,
    region: user.region, role, puuid: user.puuid,
    champPool: soloPoolFromGames(games, 'me'),
  }
  const ign = user.summonerName?.trim()
  if (!ign || !user.tagLine || !user.region) return { member, rank: { memberId: 'me', status: 'no-riot-id' } }
  try {
    const { ranks, at } = await ranksOf(user.puuid, user.region, force)
    return { member, rank: { memberId: 'me', status: 'ok', ranks, fetchedAt: at } }
  } catch (err) {
    return { member, rank: errorResult('me', err) }
  }
}

/**
 * The active user's own Solo/Duo and Flex rank (dashboard « Rang SoloQ », Lot 14): the same league-v4 read and
 * 5-minute cache as the roster, without the solo-pool scan of `lft:my-solo`.
 */
export async function readMyRank(force: boolean): Promise<MemberRankResult | null> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true } })
  if (!user) return null
  if (!user.puuid || !user.region) return { memberId: 'me', status: 'no-riot-id' }
  try {
    const { ranks, at } = await ranksOf(user.puuid, user.region, force)
    return { memberId: 'me', status: 'ok', ranks, fetchedAt: at }
  } catch (err) {
    return errorResult('me', err)
  }
}

/**
 * Lot 22 (DECISIONS 03/12): the peak of the season of each player, from the rank readings this PC stored
 * (RankSnapshot, recorded whenever the app reads ranks). A player never read this season has no peak.
 * 05/12 (DECISIONS 05/12): merged with the season peak of the League client: the player's own (read here, their
 * account only) and the teammates' (shared by their apps). The higher one shows; a client peak has no LP.
 */
export async function readPeakRanks(puuids: string[]): Promise<Record<string, PlayerPeaks>> {
  const ids = [...new Set(puuids.filter(Boolean))]
  if (!ids.length) return {}
  const season = seasonStartMs()
  const me = await getPrisma().user.findFirst({ where: { isActive: true }, select: { puuid: true } })
  const myPuuid = me?.puuid && ids.includes(me.puuid) ? me.puuid : null
  const [rows, mine, shared] = await Promise.all([
    getPrisma().rankSnapshot.findMany({
      where: { puuid: { in: ids }, takenAt: { gte: new Date(season) } },
      select: { puuid: true, queue: true, tier: true, division: true, lp: true, wins: true, losses: true, takenAt: true },
    }),
    myPuuid ? mySeasonPeak().catch(() => null) : Promise.resolve(null),
    sharedSeasonPeaks(ids.filter((p) => p !== myPuuid)).catch((): Record<string, StoredSeasonPeak> => ({})),
  ])
  const out: Record<string, PlayerPeaks> = {}
  for (const id of ids) {
    const readings = peakFromReadings(rows.filter((r) => r.puuid === id).map((r) => ({ ...r, takenAt: r.takenAt.getTime() })), season)
    const client = id === myPuuid ? mine : shared[id] ?? null
    out[id] = mergeSeasonPeaks(readings, client, client?.readAt ?? 0)
  }
  return out
}

export function registerLftHandlers(): void {
  validatedHandle('lft:peak-ranks', z.tuple([z.array(z.string().min(1).max(100)).max(20)]), (_e, puuids) => readPeakRanks(puuids))
  validatedHandle('lft:my-solo', z.tuple([z.object({ force: z.boolean().optional() }).optional()]), (_e, opts) => readMySoloLft(!!opts?.force))
  validatedHandle('rank:mine', z.tuple([z.object({ force: z.boolean().optional() }).optional()]), (_e, opts) => readMyRank(!!opts?.force))

  validatedHandle(
    'team:member-ranks',
    z.tuple([id, z.object({ force: z.boolean().optional() }).optional()]),
    async (_e, teamId, opts): Promise<MemberRankResult[]> => {
      const { results } = await readTeamRanks(teamId, !!opts?.force)
      return results
    },
  )

  validatedHandle('lft:export-png', z.tuple([exportInput]), async (event, req) => {
    // The page is rendered as if it lived where the app is loaded from, so
    // the app's own fonts and logo load; never a place the renderer names.
    const baseUrl = new URL('.', event.sender.getURL()).href
    const image = await renderPoster({ markup: req.markup, css: req.css, width: req.width, height: req.height, baseUrl })
    // Electron 45: the clipboard API is async and W3C-shaped (writeImage was removed).
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' }) })])
    if (req.action === 'copy') return { copied: true as const, filePath: null }

    const parent = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('pictures'), req.fileName),
      filters: [{ name: 'PNG', extensions: ['png'] }],
    }
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return { copied: true as const, filePath: null }
    const filePath = /\.png$/i.test(result.filePath) ? result.filePath : `${result.filePath}.png`
    await writeFile(filePath, image.toPNG())
    return { copied: true as const, filePath }
  })
}
