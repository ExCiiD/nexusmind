import { ipcMain } from 'electron'
import { getPrisma } from '../database'
import { sessionSummaryOf } from '../sessionUnits'
import { z } from 'zod'
import { validatedHandle, id } from './validate'
import { markShortReview } from '../shortReview'
import {
  assertHasObjective, fundamentalIdsOf, MAX_CUSTOM_OBJECTIVES, normalizeCustomObjectives, parseCustomObjectives,
  type CustomObjective, type CustomObjectiveInput,
} from '../../../src/lib/sessionObjectives'
import { setAssignmentStatus } from '../../../src/lib/collabCore'
import { getSessionUserId, getSupabase, isCloudConfigured } from '../cloud/supabase'
import { saveTimeline } from '../matchStore'
import { parseStoredTimeline } from '../matchStoreCore'
import { platformOfMatchId } from '../gameCatchUpCore'
import { tryUnlockBadge } from '../badgeUnlock'
import { bumpStreak } from '../streak'
import { needsObjectivePrompt } from '../../../src/lib/autoSession'
import { getMatchIds, getMatch, getMatchTimeline, extractPlayerStats } from '../riotClient'
import { forgetIgnoredMatches, rememberDeletedMatches } from '../ignoredMatches'
import { pickNewest, PICK_CONCURRENCY, PICK_DEADLINE_MS } from '../matchHistoryPickCore'
import { isOffSessionSession } from '../offSessionGames'
import { liveTeamSessions } from '../teamRoutingCore'
import { soloSessionPlayerStats } from '../soloPlayerStats'
import { personalReviewSessionGoals } from './personalReview.ipc'

/**
 * Completes a session: status, optional conclusion/summary, XP, session-count
 * badges. Shared by the manual `session:end` handler and the S3 auto-close
 * (sessionAutoClose.ts) so both paths award the same XP and badges.
 */
export async function endSessionCore(id: string, manualSummary?: string, sessionConclusion?: string, opts: { completedAssignmentIds?: string[] } = {}) {
  const prisma = getPrisma()

  // 10/12: a session turned into an unplanned team session ends it too (never blocks the local end).
  void import('../unplannedTeamSession').then((m) => m.endLinkedTeamSession(id)).catch(() => {})
  const session = await prisma.session.update({
    where: { id },
    data: {
      status: 'completed',
      ...(sessionConclusion !== undefined ? { sessionConclusion } : manualSummary ? { aiSummary: manualSummary } : {}),
    },
    include: {
      games: { include: { review: true } },
    },
  })

  const user = await prisma.user.findFirst({ where: { isActive: true } })
  if (user) {
    const gamesPlayed = session.games.length
    const reviewsCompleted = session.games.filter((g) => g.review).length
    const xpGained = gamesPlayed * 25 + reviewsCompleted * 50
    await prisma.user.update({
      where: { id: user.id },
      data: { xp: user.xp + xpGained },
    })

    // Badges: sessions_10, sessions_50
    // 30/11: day sessions count like completed ones (sessionUnitsCore.ts).
    const completedCount = (await sessionSummaryOf(user.id)).completed
    if (completedCount >= 10) await tryUnlockBadge(user.id, 'sessions_10')
    if (completedCount >= 50) await tryUnlockBadge(user.id, 'sessions_50')
  }

  // A coach objective the player says they reached (21/11/2026): its assignment goes to 'done'. Only the ones of
  // this session, only when the player ticks them (never automatic).
  const assignmentsDone = await completeAssignments(parseCustomObjectives(session.customObjectives), opts.completedAssignmentIds ?? [])
  return { ...session, assignmentsDone }
}

/** Sets to 'done' the coach assignments the player ticked among this session's objectives. Returns how many. */
async function completeAssignments(objectives: CustomObjective[], ticked: string[]): Promise<number> {
  const ids = [...new Set(ticked)].filter((a) => objectives.some((o) => o.assignmentId === a))
  if (ids.length === 0 || !isCloudConfigured() || !(await getSessionUserId())) return 0
  let done = 0
  for (const a of ids) {
    try { await setAssignmentStatus(getSupabase(), a, 'done'); done++ } catch (err) {
      console.warn('[session] could not complete an assignment:', (err as Error)?.message)
    }
  }
  return done
}

const customObjectiveInput = z.object({
  id: z.string().max(64).optional(),
  text: z.string().max(400),
  source: z.enum(['player', 'coach']),
  assignmentId: z.string().max(64).nullable().optional(),
  fundamentalIds: z.array(z.string().max(80)).max(10).optional(),
}).strict()

/**
 * A game just started (any queue, whether the recording is on or not): when no session is active, one is created with
 * no objective, so the games that follow are counted in it. Does nothing when a session is already active (the
 * player's own, or one started earlier by this function: back-to-back games share it). Never throws.
 */
export async function startAutoSession(): Promise<{ id: string; created: boolean } | null> {
  try {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null
    const active = await prisma.session.findFirst({ where: { userId: user.id, status: 'active' }, select: { id: true } })
    if (active) return { id: active.id, created: false }
    // 01/12/2026: a team session is live: the game belongs to it, no solo session in parallel.
    if ((await liveTeamSessions()).length > 0) {
      console.log('[session] team session live: no automatic solo session')
      return null
    }
    // 10/12/2026 (« Faire mon propre bilan »): the latest finished personal review gives the session its objectives,
    // the fundamentals and KPIs of the plan running today and the free KPIs of its focus.
    const goals = await personalReviewSessionGoals(user.id).catch(() => null)
    const created = await prisma.session.create({
      data: {
        userId: user.id, objectiveId: '', autoStarted: true,
        ...(goals ? {
          objectiveId: goals.objectiveIds[0] ?? '',
          objectiveIds: JSON.stringify(goals.objectiveIds),
          selectedKpiIds: JSON.stringify(goals.selectedKpiIds),
          customObjectives: JSON.stringify(normalizeCustomObjectives(goals.customObjectives)),
          personalReviewId: goals.reviewId,
        } : {}),
      },
    })
    console.log(`[session] started automatically (${created.id})`)
    return { id: created.id, created: true }
  } catch (err) {
    console.warn('[session] automatic start failed:', (err as Error)?.message ?? err)
    return null
  }
}

/** Deletes a session and what hangs off its games (shared by session:delete and the auto-close of an empty session). */
export async function deleteSessionCore(id: string): Promise<void> {
  const prisma = getPrisma()
  const games = await prisma.game.findMany({ where: { sessionId: id }, select: { id: true, matchId: true } })
  const gameIds = games.map((g) => g.id)
  // Deleted on purpose: the start-up catch-up must not bring them back (ignoredMatches.ts).
  await rememberDeletedMatches(games.map((g) => g.matchId))
  if (gameIds.length > 0) {
    await prisma.recording.updateMany({ where: { gameId: { in: gameIds } }, data: { gameId: null } })
    await prisma.gameDetailedStats.deleteMany({ where: { gameId: { in: gameIds } } })
    await prisma.review.deleteMany({ where: { gameId: { in: gameIds } } })
    await prisma.game.deleteMany({ where: { sessionId: id } })
  }
  await prisma.session.delete({ where: { id } })
}

export function registerSessionHandlers() {
  // Individual stats of the signed-in player for a solo session (null = the active one). Local data only, no Riot call.
  validatedHandle('solo-session:player-stats', z.tuple([id.nullable().optional()]), (_e, sessionId) => soloSessionPlayerStats(sessionId ?? null))

  ipcMain.handle('session:create', async (_event, data: { objectiveId?: string; objectiveIds?: string[]; selectedKpiIds?: string[]; subObjective?: string; customNote?: string; date?: string; isRetroactive?: boolean; customObjectives?: CustomObjectiveInput[] }) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) throw new Error('No user found')

    // Only block active session creation for live sessions; retroactive can always be created
    let adopted: { id: string } | null = null
    if (!data.isRetroactive) {
      const existing = await prisma.session.findFirst({
        where: { userId: user.id, status: 'active' },
      })
      // A session Ascend started by itself becomes the player's own: it keeps its games and takes the objectives.
      if (existing?.autoStarted) adopted = existing
      else if (existing) throw new Error('An active session already exists')
    }

    // 21/11/2026: fundamentals, written objectives, or both; at least one of them.
    const ids = (data.objectiveIds ?? (data.objectiveId ? [data.objectiveId] : [])).filter((x) => typeof x === 'string' && x.length > 0)
    const parsedCustom = z.array(customObjectiveInput).max(MAX_CUSTOM_OBJECTIVES).safeParse(data.customObjectives ?? [])
    if (!parsedCustom.success) throw new Error('BAD_OBJECTIVE')
    const custom = normalizeCustomObjectives(parsedCustom.data)
    assertHasObjective(ids, custom)
    const sessionDate = data.date ? new Date(data.date) : new Date()

    const sessionFields = {
        objectiveId: ids[0] ?? '',
        objectiveIds: JSON.stringify(ids),
        customObjectives: JSON.stringify(custom),
        selectedKpiIds: JSON.stringify(data.selectedKpiIds ?? []),
        subObjective: data.subObjective,
        customNote: data.customNote,
    }
    const include = { games: { include: { review: true } } }
    const session = adopted
      ? await prisma.session.update({ where: { id: adopted.id }, data: { ...sessionFields, autoStarted: false, personalReviewId: null }, include })
      : await prisma.session.create({
        data: {
          userId: user.id,
          ...sessionFields,
          date: sessionDate,
          // Retroactive sessions are immediately completed
          status: data.isRetroactive ? 'completed' : 'active',
        },
        include,
      })

    await bumpStreak(user.id)

    return session
  })

  ipcMain.handle('session:get-active', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null

    const session = await prisma.session.findFirst({
      where: { userId: user.id, status: 'active' },
      include: {
        games: {
          include: { review: true },
          orderBy: { gameEndAt: 'desc' },
        },
      },
    })

    if (!session) return null

    const accounts = await prisma.account.findMany({ where: { userId: user.id } })
    const matchIds = session.games.map((g) => g.matchId).filter(Boolean)
    const caches = await prisma.matchCache.findMany({
      where: { matchId: { in: matchIds } },
      select: { matchId: true, matchJson: true },
    })
    const cacheByMatchId = new Map(caches.map((c) => [c.matchId, c.matchJson]))
    const allPuuids = [user.puuid, ...accounts.map((a) => a.puuid)]

    const resolveAccountInfo = (matchId: string | null): { accountName: string; accountProfileIconId: number } => {
      const defaultName = user.displayName || user.summonerName
      const defaultIconId = user.profileIconId ?? 0
      if (!matchId) return { accountName: defaultName, accountProfileIconId: defaultIconId }
      const raw = cacheByMatchId.get(matchId)
      if (!raw) return { accountName: defaultName, accountProfileIconId: defaultIconId }
      try {
        const matchData = JSON.parse(raw)
        const participants: any[] = matchData.info?.participants ?? []
        const matchedPuuid = allPuuids.find((p) => participants.some((pp: any) => pp.puuid === p))
        if (!matchedPuuid || matchedPuuid === user.puuid) return { accountName: defaultName, accountProfileIconId: defaultIconId }
        const acc = accounts.find((a) => a.puuid === matchedPuuid)
        return {
          accountName: acc?.gameName ?? defaultName,
          accountProfileIconId: acc?.profileIconId ?? 0,
        }
      } catch {
        return { accountName: defaultName, accountProfileIconId: defaultIconId }
      }
    }

    return {
      ...session,
      // The bubble "add an objective": an active session with neither objective nor KPI, not dismissed yet.
      needsObjective: needsObjectivePrompt(session),
      games: session.games.map((g) => ({
        ...g,
        ...resolveAccountInfo(g.matchId),
      })),
    }
  })

  // The player closed the bubble: not shown again for this session (it comes back with the next one).
  validatedHandle('session:dismiss-objective-prompt', z.tuple([id]), async (_e, sessionId) => {
    await getPrisma().session.update({ where: { id: sessionId }, data: { objectivePromptDismissed: true } })
    return { success: true }
  })

  // Beta.16: the picker of "Importer depuis l'historique". The `count` newest games of all accounts, read from the
  // local cache first, at most 4 Riot reads at a time, and what is ready after 20 s rather than nothing
  // (matchHistoryPickCore.ts). It used to read every listed match of every account at once, without the cache.
  ipcMain.handle('riot:fetch-match-history', async (_event, count = 10) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) throw new Error('No user found')

    const accounts = await prisma.account.findMany({ where: { userId: user.id } })
    const queueFilter = (user.queueFilter ?? 'both') as 'soloq' | 'flex' | 'both'
    const parsed = Number(count)
    const clampedCount = Number.isFinite(parsed) ? Math.max(1, Math.min(parsed, 100)) : 10
    const deadlineAt = Date.now() + PICK_DEADLINE_MS

    const owners = [
      { puuid: user.puuid, region: user.region, name: user.displayName || user.summonerName },
      ...accounts.map((a) => ({ puuid: a.puuid, region: a.region, name: a.gameName ?? (user.displayName || user.summonerName) })),
    ].filter((a) => a.puuid)

    // The lists, on each account's own server (riotRegionCore.ts), within the same deadline.
    const lists = await Promise.race([
      Promise.all(owners.map(async (owner) => ({
        tag: owner,
        ids: await getMatchIds(owner.puuid, owner.region, clampedCount, 0, queueFilter).catch(() => [] as string[]),
      }))),
      new Promise<null>((r) => setTimeout(() => r(null), PICK_DEADLINE_MS)),
    ])
    if (!lists) return []

    const load = async (matchId: string, owner: (typeof owners)[number]) => {
      let matchData: any = null
      const cached = await prisma.matchCache.findUnique({ where: { matchId }, select: { matchJson: true } }).catch(() => null)
      if (cached?.matchJson) {
        try { matchData = JSON.parse(cached.matchJson) } catch { matchData = null }
      }
      if (!matchData) {
        // The match id names its server; the account's region is only the fallback.
        matchData = await getMatch(matchId, owner.region)
        await prisma.matchCache.upsert({
          where: { matchId },
          create: { matchId, matchJson: JSON.stringify(matchData) },
          update: {},
        }).catch(() => {})
      }
      const at = Number(matchData?.info?.gameEndTimestamp ?? matchData?.info?.gameStartTimestamp ?? matchData?.info?.gameCreation ?? 0)
      return at ? { at, data: matchData } : null
    }

    const picked = await pickNewest(lists, clampedCount, load, { concurrency: PICK_CONCURRENCY, deadlineAt })
    // A game in the off-session container (played with no session, found by the detector or the catch-up) is not
    // "already imported": the player can still add it to the session, and session:import-games moves it there.
    const existing = await prisma.game.findMany({
      where: { matchId: { in: picked.map((p) => p.id) } },
      select: { matchId: true, session: { select: { objectiveId: true } } },
    })
    const inSession = new Set(existing.filter((g) => !isOffSessionSession(g.session)).map((g) => g.matchId))
    const offSession = new Set(existing.filter((g) => isOffSessionSession(g.session)).map((g) => g.matchId))

    return picked
      .map((p) => {
        const stats = extractPlayerStats(p.data, p.tag.puuid)
        return stats
          ? { ...stats, alreadyImported: inSession.has(p.id), offSession: offSession.has(p.id), accountName: p.tag.name }
          : null
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a: any, b: any) => new Date(b.gameEndAt).getTime() - new Date(a.gameEndAt).getTime())
  })

  ipcMain.handle('session:import-games', async (_event, matchIds: string[]) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) throw new Error('No user found')

    const activeSession = await prisma.session.findFirst({
      where: { userId: user.id, status: 'active' },
    })
    if (!activeSession) throw new Error('No active session. Start a session first.')

    // Gather all linked account puuids for multi-account support
    const linkedAccounts = await prisma.account.findMany({ where: { userId: user.id } })
    const allPuuids = [user.puuid, ...linkedAccounts.map((a) => a.puuid)]

    const imported: any[] = []
    for (const matchId of matchIds) {
      const existing = await prisma.game.findUnique({ where: { matchId }, include: { session: { select: { userId: true, objectiveId: true } } } })
      if (existing) {
        // Off-session game of this profile: moved into the session with its recording, review and mistakes
        // (they hang off the Game), and counted in the session since the player picked it.
        if (isOffSessionSession(existing.session) && existing.session.userId === user.id) {
          const { session: _s, ...moved } = await prisma.game.update({
            where: { id: existing.id },
            data: { sessionId: activeSession.id, isSessionEligible: true },
            include: { session: { select: { userId: true, objectiveId: true } } },
          })
          imported.push(moved)
        }
        continue
      }

      try {
        // Check cache first — avoids redundant API calls and cross-region issues
        let matchData: any = null
        const cached = await prisma.matchCache.findUnique({ where: { matchId } })
        if (cached) {
          matchData = JSON.parse(cached.matchJson)
        } else {
          // getMatch now derives the correct routing from the matchId prefix (EUW1_, NA1_, etc.)
          matchData = await getMatch(matchId, user.region)
          await prisma.matchCache.upsert({
            where: { matchId },
            create: { matchId, matchJson: JSON.stringify(matchData) },
            update: { matchJson: JSON.stringify(matchData) },
          })
        }

        // Resolve which account played this match across all linked puuids
        const participants: any[] = matchData.info?.participants ?? []
        const resolvedPuuid =
          allPuuids.find((puuid) => participants.some((pp: any) => pp.puuid === puuid)) ?? null

        if (!resolvedPuuid) {
          console.warn(`[import] No matching puuid found for ${matchId}`)
          continue
        }
        const stats = extractPlayerStats(matchData, resolvedPuuid)
        if (!stats) {
          console.warn(`[import] Could not extract stats for ${matchId} — player not found among known puuids`)
          continue
        }

        // AUDIT_PERF_2 gains 2 and 6: compressed timelines (matchStore), the match id names its server.
        let timelineData: any = cached ? parseStoredTimeline(cached.timelineJson) : null
        if (!timelineData) {
          try {
            timelineData = await getMatchTimeline(matchId, platformOfMatchId(matchId) || user.region)
            if (timelineData) await saveTimeline(prisma, matchId, timelineData, JSON.stringify(matchData))
          } catch {
            // Timeline is optional
          }
        }

        const game = await prisma.game.create({
          data: {
            sessionId: activeSession.id,
            matchId: stats.matchId,
            champion: stats.champion,
            opponentChampion: stats.opponentChampion ?? null,
            reviewStatus: 'pending',
            role: stats.role,
            kills: stats.kills,
            deaths: stats.deaths,
            assists: stats.assists,
            cs: stats.cs,
            visionScore: stats.visionScore,
            duration: stats.duration,
            win: stats.win,
            gameEndAt: stats.gameEndAt,
            // Same source as the post-game detector; without it imported games
            // stayed 'unknown'. isSessionEligible keeps its default: the player
            // picked these games for the session themselves.
            queueType: stats.queueType ?? 'unknown',
          },
        })
        imported.push(game)
        // Imported on purpose: a game deleted earlier is no longer hidden from the catch-up.
        await forgetIgnoredMatches([game.matchId])
      } catch (err: any) {
        console.error(`[import] Failed to import match ${matchId}:`, err)
      }
    }

    return imported
  })

  // « Review courte » (20/11/2026, electron/main/shortReview.ts): 60 s of the recording watched, or one moment answered.
  validatedHandle('game:mark-short-review', z.tuple([id, z.enum(['player', 'microReview'])]), (_e, gameId, source) => markShortReview(gameId, source))

  ipcMain.handle('session:set-review-status', async (_event, gameId: string, reviewStatus: string) => {
    const prisma = getPrisma()

    if (!['pending', 'to_be_reviewed'].includes(reviewStatus)) {
      throw new Error('Invalid review status')
    }

    const game = await prisma.game.findUnique({
      where: { id: gameId },
      include: { review: true },
    })

    if (!game) throw new Error('Game not found')
    if (game.review) throw new Error('Reviewed games cannot be postponed')

    return prisma.game.update({
      where: { id: gameId },
      data: { reviewStatus },
      include: { review: true },
    })
  })

  /**
   * Returns all completed sessions (most recent first) with just the objective/KPI arrays.
   * The frontend uses this to build a per-objective KPI memory map without needing
   * to know the KPI→objective mapping on the backend side.
   */
  ipcMain.handle('session:get-kpi-history', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []
    const sessions = await prisma.session.findMany({
      where: { userId: user.id, status: 'completed' },
      orderBy: { date: 'desc' },
      select: { objectiveIds: true, selectedKpiIds: true },
    })
    return sessions.map((s) => ({
      objectiveIds:   JSON.parse(s.objectiveIds  ?? '[]') as string[],
      selectedKpiIds: JSON.parse(s.selectedKpiIds ?? '[]') as string[],
    }))
  })

  ipcMain.handle('session:get-last-config', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null
    const last = await prisma.session.findFirst({
      where: { userId: user.id, status: 'completed' },
      orderBy: { date: 'desc' },
    })
    if (!last) return null
    return {
      objectiveIds:   fundamentalIdsOf(last),
      selectedKpiIds: JSON.parse(last.selectedKpiIds ?? '[]'),
      customNote:     last.customNote ?? '',
      date:           last.date.toISOString(),
      // Written objectives come back without their coach link: an assignment is used for one session (21/11/2026).
      customObjectives: parseCustomObjectives(last.customObjectives).filter((o) => o.source === 'player'),
    }
  })

  ipcMain.handle('session:end', async (_event, id: string, manualSummary?: string, sessionConclusion?: string, opts?: { completedAssignmentIds?: string[] }) =>
    endSessionCore(id, manualSummary, sessionConclusion, {
      completedAssignmentIds: Array.isArray(opts?.completedAssignmentIds) ? opts!.completedAssignmentIds.filter((a) => typeof a === 'string').slice(0, MAX_CUSTOM_OBJECTIVES) : [],
    }),
  )

  ipcMain.handle('session:delete', async (_event, id: string) => {
    await deleteSessionCore(id)
    return { success: true }
  })

  ipcMain.handle('session:bulk-delete', async (_event, ids: string[]) => {
    const prisma = getPrisma()

    const games = await prisma.game.findMany({
      where: { sessionId: { in: ids } },
      select: { id: true, matchId: true },
    })
    const gameIds = games.map((g) => g.id)
    await rememberDeletedMatches(games.map((g) => g.matchId))

    if (gameIds.length > 0) {
      await prisma.recording.updateMany({ where: { gameId: { in: gameIds } }, data: { gameId: null } })
      await prisma.gameDetailedStats.deleteMany({ where: { gameId: { in: gameIds } } })
      await prisma.review.deleteMany({ where: { gameId: { in: gameIds } } })
      await prisma.game.deleteMany({ where: { sessionId: { in: ids } } })
    }

    await prisma.session.deleteMany({ where: { id: { in: ids } } })
    return { success: true, deleted: ids.length }
  })

  ipcMain.handle('session:cancel', async (_event, id: string) => {
    const prisma = getPrisma()

    const games = await prisma.game.findMany({
      where: { sessionId: id },
      select: { id: true },
    })
    const gameIds = games.map((g) => g.id)

    if (gameIds.length > 0) {
      await prisma.recording.updateMany({ where: { gameId: { in: gameIds } }, data: { gameId: null } })
      await prisma.gameDetailedStats.deleteMany({ where: { gameId: { in: gameIds } } })
      await prisma.review.deleteMany({ where: { gameId: { in: gameIds } } })
      await prisma.game.deleteMany({ where: { sessionId: id } })
    }

    await prisma.session.delete({ where: { id } })
    return { success: true }
  })

  ipcMain.handle('session:update', async (_event, id: string, data: { objectiveIds?: string[]; selectedKpiIds?: string[]; customNote?: string; customObjectives?: CustomObjectiveInput[] }) => {
    const prisma = getPrisma()

    const updateData: Record<string, unknown> = {}
    const current = await prisma.session.findUnique({ where: { id }, select: { objectiveId: true, objectiveIds: true, customObjectives: true, autoStarted: true } })
    if (!current) throw new Error('Session not found')
    const nextIds = data.objectiveIds !== undefined ? data.objectiveIds.filter((x) => typeof x === 'string' && x.length > 0) : fundamentalIdsOf(current)
    let nextCustom = parseCustomObjectives(current.customObjectives)
    if (data.customObjectives !== undefined) {
      const parsed = z.array(customObjectiveInput).max(MAX_CUSTOM_OBJECTIVES).safeParse(data.customObjectives)
      if (!parsed.success) throw new Error('BAD_OBJECTIVE')
      nextCustom = normalizeCustomObjectives(parsed.data)
      updateData.customObjectives = JSON.stringify(nextCustom)
    }
    // Still at least one objective of some kind (21/11/2026), except in a session Ascend started by itself.
    if (!current.autoStarted) assertHasObjective(nextIds, nextCustom)
    if (data.objectiveIds !== undefined) {
      updateData.objectiveId = nextIds[0] ?? ''
      updateData.objectiveIds = JSON.stringify(nextIds)
    }
    if (data.selectedKpiIds !== undefined) {
      updateData.selectedKpiIds = JSON.stringify(data.selectedKpiIds)
    }
    if (data.customNote !== undefined) {
      updateData.customNote = data.customNote || null
    }
    // 10/12/2026: the player changed the objectives the personal review gave: they are his own now.
    if (data.objectiveIds !== undefined || data.customObjectives !== undefined || data.selectedKpiIds !== undefined) {
      updateData.personalReviewId = null
    }

    const session = await prisma.session.update({
      where: { id },
      data: updateData,
      include: { games: { include: { review: true } } },
    })

    return session
  })

  ipcMain.handle('game:delete', async (_event, gameId: string) => {
    const prisma = getPrisma()
    // Deleted on purpose: neither the start-up catch-up nor the orphan backfill brings it back (ignoredMatches.ts).
    const game = await prisma.game.findUnique({ where: { id: gameId }, select: { matchId: true } })
    await rememberDeletedMatches([game?.matchId])
    await prisma.recording.updateMany({ where: { gameId }, data: { gameId: null } })
    await prisma.gameDetailedStats.deleteMany({ where: { gameId } })
    await prisma.review.deleteMany({ where: { gameId } })
    await prisma.game.delete({ where: { id: gameId } })
    return { success: true }
  })
}

