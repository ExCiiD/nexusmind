/**
 * v2 redesign data (docs/contracts/refonte-v2-data.md). Read-only: the handlers validate the shapes, the data is the
 * player's own (local database, own accounts) or read under RLS (group calendar).
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import * as data from '../refonteData'
import { getPrisma } from '../database'
import { isSignedOutError, sameRiotId } from './quietSignedOut'

const progressQuery = z.object({
  puuid: z.string().regex(/^[A-Za-z0-9_-]{30,100}$/).nullable().optional(),
  queue: z.enum(['soloq', 'flex', 'both']).optional(),
  role: z.enum(['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']).nullable().optional(),
  patch: z.string().regex(/^\d{1,3}\.\d{1,3}$/).nullable().optional(),
  champion: z.string().regex(/^[A-Za-z0-9_]{1,30}$/).nullable().optional(),
  window: z.number().int().min(10).max(50).optional(),
}).strict()

const nightQuery = progressQuery.omit({ window: true }).extend({ groupId: z.string().uuid().nullable().optional() }).strict()

/** One of this PC's own Riot accounts (the active profile or a linked account). */
async function isOwnRiotId(gameName: string, tagLine: string): Promise<boolean> {
  try {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true, summonerName: true, tagLine: true } })
    if (!user) return false
    if (sameRiotId({ gameName, tagLine }, { gameName: user.summonerName, tagLine: user.tagLine })) return true
    const accounts = await prisma.account.findMany({ where: { userId: user.id }, select: { gameName: true, tagLine: true } })
    return accounts.some((a) => sameRiotId({ gameName, tagLine }, a))
  } catch {
    return false
  }
}

const riotName = z.string().trim().min(1).max(32)
const riotTag = z.string().trim().min(1).max(8)
const region = z.string().trim().min(2).max(5)

export function registerRefonteDataHandlers() {
  validatedHandle('progress:get', z.tuple([progressQuery.optional()]), (_e, query) => data.progressGet(query ?? {}))
  validatedHandle('dashboard:next-scrim', z.tuple([z.string().uuid()]), (_e, groupId) => data.dashboardNextScrim(groupId))
  validatedHandle('lobby:form', z.tuple([z.string().uuid(), z.object({ refresh: z.boolean().optional() }).strict().optional()]), (_e, groupId, opts) => data.lobbyFormGet(groupId, opts ?? {}))
  validatedHandle('team-home:get', z.tuple([z.string().uuid(), z.object({ refresh: z.boolean().optional() }).strict().optional()]), (_e, groupId, opts) => data.teamHomeGet(groupId, opts ?? {}))
  validatedHandle('stats:night', z.tuple([nightQuery.optional()]), (_e, query) => data.statsNightGet(query ?? {}))
  validatedHandle('dashboard:review-streak', z.tuple([]), () => data.reviewStreakGet())
  // 30/11/2026: signed out, the sidebar's own rank is just unknown (null, quietly). Any other Riot ID (the onboarding's
  // preview) still gets the error, so it never reads "account not found" when Riot was simply not reachable.
  validatedHandle('riot:lookup-account', z.tuple([riotName, riotTag, region]), async (_e, gameName, tagLine, reg) => {
    try {
      return await data.lookupRiotAccount(gameName, tagLine, reg)
    } catch (err) {
      if (isSignedOutError(err) && await isOwnRiotId(gameName, tagLine)) return null
      throw err
    }
  })
}
