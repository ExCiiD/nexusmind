import { ipcMain } from 'electron'
import { getPrisma } from '../database'
import { reviewLevelOfRow } from '../reviewProgress'
import { OFF_SESSION_OBJECTIVE_ID } from '../offSessionGames'
import { loadSessionUnits, sessionSummaryOf } from '../sessionUnits'
import { summarizeSessionUnits } from '../../../src/lib/sessionUnitsCore'
import { FUNDAMENTALS } from '../../../src/lib/constants/fundamentals'
import { outcomeCounts } from '../../../src/lib/gameResult'

function includeInAnalytics(game: { reviewStatus?: string | null }) {
  return game.reviewStatus !== 'to_be_reviewed'
}

export function registerAnalyticsHandlers() {
  ipcMain.handle('analytics:get-progress', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []

    const assessments = await prisma.assessment.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'asc' },
      include: { scores: true },
    })

    return assessments.flatMap((a) =>
      a.scores.map((s) => ({
        date: a.createdAt.toISOString(),
        fundamentalId: s.fundamentalId,
        subcategoryId: s.subcategoryId,
        score: s.score,
      })),
    )
  })

  ipcMain.handle('analytics:get-session-stats', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return null

    // 30/11 (sessionUnitsCore.ts): the games played outside any session form day sessions that count like the others.
    const [sessions, units] = await Promise.all([
      prisma.session.findMany({
        where: { userId: user.id, OR: [{ status: 'completed' }, { objectiveId: OFF_SESSION_OBJECTIVE_ID }] },
        include: {
          games: { include: { review: true } },
        },
      }),
      loadSessionUnits(user.id),
    ])

    const allGames = sessions.flatMap((s) => s.games).filter(includeInAnalytics)
    // The objective rate reads the real sessions only: a day session has no objective to keep.
    const allReviews = sessions.filter((s) => s.objectiveId !== OFF_SESSION_OBJECTIVE_ID)
      .flatMap((s) => s.games).filter(includeInAnalytics).filter((g) => g.review).map((g) => g.review!)

    const totalGames = allGames.length
    // 11/12: a custom Riot never returned (`live_`, placeholder `win: false`) and a remake are neither wins nor losses.
    const { wins, losses } = outcomeCounts(allGames)
    const totalKills = allGames.reduce((sum, g) => sum + g.kills, 0)
    const totalDeaths = allGames.reduce((sum, g) => sum + g.deaths, 0)
    const totalAssists = allGames.reduce((sum, g) => sum + g.assists, 0)
    const totalCS = allGames.reduce((sum, g) => sum + g.cs, 0)
    const totalDuration = allGames.reduce((sum, g) => sum + g.duration, 0)
    const totalVision = allGames.reduce((sum, g) => sum + g.visionScore, 0)
    const objectiveRespected = allReviews.filter((r) => r.objectiveRespected).length

    return {
      totalGames,
      wins,
      losses,
      avgKDA: totalDeaths === 0 ? totalKills + totalAssists : Number(((totalKills + totalAssists) / totalDeaths).toFixed(2)),
      avgCSPerMin: totalDuration > 0 ? Number((totalCS / (totalDuration / 60)).toFixed(1)) : 0,
      avgVisionScore: totalGames > 0 ? Number((totalVision / totalGames).toFixed(1)) : 0,
      objectiveSuccessRate: allReviews.length > 0 ? Number((objectiveRespected / allReviews.length * 100).toFixed(0)) : 0,
      sessionsCompleted: summarizeSessionUnits(units).completed,
    }
  })

  /** 30/11: the sessions as they count everywhere (real ones and day sessions): counts, review rate, weeks in a row. */
  ipcMain.handle('sessions:summary', async () => {
    const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
    return user ? sessionSummaryOf(user.id) : null
  })

  ipcMain.handle('sessions:list', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []

    const accounts = await prisma.account.findMany({ where: { userId: user.id } })

    const sessions = await prisma.session.findMany({
      // Exclude the system "review-only" container — it groups backfilled
      // games from outside any real session and would clutter session lists.
      where: { userId: user.id, objectiveId: { not: OFF_SESSION_OBJECTIVE_ID } },
      orderBy: { date: 'desc' },
      include: {
        games: {
          include: { review: true },
          orderBy: { gameEndAt: 'asc' },
        },
      },
    })

    // Batch-load match caches to resolve account names without N+1 queries
    const allMatchIds = sessions.flatMap((s) => s.games.map((g) => g.matchId)).filter(Boolean)
    const caches = await prisma.matchCache.findMany({
      where: { matchId: { in: allMatchIds } },
      select: { matchId: true, matchJson: true },
    })
    const cacheByMatchId = new Map(caches.map((c) => [c.matchId, c.matchJson]))

    const allPuuids = [user.puuid, ...accounts.map((a) => a.puuid)]

    const resolveGameAccountInfo = (matchId: string | null): { accountName: string; accountProfileIconId: number } => {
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

    return sessions.map((s) => {
      const games = s.games
      const countedGames = games.filter(includeInAnalytics)
      const reviews = countedGames.filter((g) => g.review)
      const { wins, losses } = outcomeCounts(countedGames)
      const respected = reviews.filter((g) => g.review!.objectiveRespected).length
      const totalDuration = countedGames.reduce((sum, g) => sum + g.duration, 0)
      const totalCS = countedGames.reduce((sum, g) => sum + g.cs, 0)
      const totalKills = countedGames.reduce((sum, g) => sum + g.kills, 0)
      const totalDeaths = countedGames.reduce((sum, g) => sum + g.deaths, 0)
      const totalAssists = countedGames.reduce((sum, g) => sum + g.assists, 0)

      return {
        id: s.id,
        objectiveId: s.objectiveId,
        subObjective: s.subObjective,
        customNote: s.customNote,
        status: s.status,
        date: s.date.toISOString(),
        aiSummary: s.aiSummary,
        sessionConclusion: s.sessionConclusion ?? null,
        // 10/12: the unplanned team session it was turned into (Historique edit, src/lib/unplannedTeamSessionCore.ts).
        teamSessionId: s.teamSessionId ?? null,
        gamesPlayed: countedGames.length,
        reviewsCompleted: reviews.length,
        wins,
        losses,
        objectiveSuccessRate: reviews.length > 0 ? Math.round((respected / reviews.length) * 100) : null,
        avgKDA: totalDeaths === 0
          ? totalKills + totalAssists
          : Number(((totalKills + totalAssists) / totalDeaths).toFixed(2)),
        avgCSPerMin: totalDuration > 0
          ? Number((totalCS / (totalDuration / 60)).toFixed(1))
          : 0,
        games: games.map((g) => ({
          id: g.id,
          matchId: g.matchId,
          champion: g.champion,
          opponentChampion: g.opponentChampion,
          reviewStatus: g.reviewStatus,
          // 29/11/2026 « Review partielle / complète » (docs/contracts/review-progress.md)
          reviewLevel: reviewLevelOfRow(g),
          watchedSec: g.watchedSec,
          role: g.role,
          kills: g.kills,
          deaths: g.deaths,
          assists: g.assists,
          cs: g.cs,
          visionScore: g.visionScore,
          duration: g.duration,
          win: g.win,
          gameEndAt: g.gameEndAt.toISOString(),
          ...resolveGameAccountInfo(g.matchId),
          review: g.review ? {
            id: g.review.id,
            timelineNotes: g.review.timelineNotes,
            kpiScores: g.review.kpiScores,
            freeText: g.review.freeText,
            aiSummary: g.review.aiSummary,
            objectiveRespected: g.review.objectiveRespected,
          } : null,
        })),
      }
    })
  })

  /** Sidebar badges: two COUNT queries on the local DB, cheap enough to
   *  refresh on every navigation. */
  ipcMain.handle('nav:badges', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return { toReview: 0, mistakes30d: 0 }
    const ownGame = { session: { userId: user.id } }
    const [toReview, mistakes30d] = await Promise.all([
      prisma.game.count({ where: { ...ownGame, reviewStatus: 'to_be_reviewed' } }),
      prisma.mistake.count({ where: { game: ownGame, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) }, ...(user.selfTagMistakes ? { autoDetected: false } : {}) } }),
    ])
    return { toReview, mistakes30d }
  })

  ipcMain.handle('analytics:get-game-history', async (_event, limit = 20) => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []

    const sessions = await prisma.session.findMany({
      where: { userId: user.id },
      include: {
        games: {
          include: { review: true },
          orderBy: { gameEndAt: 'desc' },
          take: limit,
        },
      },
      orderBy: { date: 'desc' },
    })

    // Games played outside a session sit in the off-session container (offSessionGames.ts): listed too, flagged
    // offSession. Newest first across sessions (the container's date says nothing about its games).
    return sessions.flatMap((s) =>
      s.games.map((g) => ({
        ...g,
        reviewLevel: reviewLevelOfRow(g),
        objectiveId: s.objectiveId,
        subObjective: s.subObjective,
        offSession: s.objectiveId === OFF_SESSION_OBJECTIVE_ID,
      })),
    ).sort((a, b) => new Date(b.gameEndAt).getTime() - new Date(a.gameEndAt).getTime()).slice(0, limit)
  })

  /**
   * Build a lookup: KPI id -> parent fundamental id.
   * Used to split review scores per objective.
   */
  const kpiToFundamental = new Map<string, string>()
  for (const cat of FUNDAMENTALS) {
    for (const f of cat.fundamentals) {
      for (const k of f.kpis) kpiToFundamental.set(k.id, f.id)
      for (const sub of f.subcategories ?? []) {
        for (const k of sub.kpis) kpiToFundamental.set(k.id, f.id)
      }
    }
  }

  /**
   * Returns session-based KPI score trends over time.
   * Emits one data point per objective per session so multi-objective sessions
   * contribute to every selected fundamental on the charts.
   */
  ipcMain.handle('analytics:get-kpi-timeline', async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return []

    const sessions = await prisma.session.findMany({
      where: { userId: user.id, status: 'completed' },
      orderBy: { date: 'asc' },
      include: {
        games: { include: { review: true } },
      },
    })

    const points: Array<{ date: string; objectiveId: string; avgScore: number; gamesReviewed: number }> = []

    for (const session of sessions) {
      if (!session.objectiveId) continue

      let objectives: string[]
      try {
        const parsed = JSON.parse(session.objectiveIds ?? '[]')
        objectives = Array.isArray(parsed) && parsed.length > 0 ? parsed : [session.objectiveId]
      } catch {
        objectives = [session.objectiveId]
      }

      const scoresByObjective = new Map<string, number[]>()
      for (const objId of objectives) scoresByObjective.set(objId, [])

      for (const game of session.games) {
        if (!game.review?.kpiScores) continue
        try {
          const kpiMap: Record<string, number> = JSON.parse(game.review.kpiScores)
          for (const [kpiId, score] of Object.entries(kpiMap)) {
            if (typeof score !== 'number' || score < 0) continue
            const parentFundamental = kpiToFundamental.get(kpiId)
            if (parentFundamental && scoresByObjective.has(parentFundamental)) {
              scoresByObjective.get(parentFundamental)!.push(score)
            }
          }
        } catch { /* ignore malformed JSON */ }
      }

      const gamesReviewed = session.games.filter((g) => g.review !== null).length

      for (const [objId, scores] of scoresByObjective) {
        if (scores.length === 0) continue
        const avg = scores.reduce((a, b) => a + b, 0) / scores.length
        points.push({
          date: session.date.toISOString(),
          objectiveId: objId,
          avgScore: Number(avg.toFixed(2)),
          gamesReviewed,
        })
      }
    }

    return points
  })
}

