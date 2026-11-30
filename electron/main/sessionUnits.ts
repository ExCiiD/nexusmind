/**
 * The player's sessions as they count everywhere (src/lib/sessionUnitsCore.ts, decision of 30/11): real sessions plus
 * one session per day for the games played outside any session. Read from the local database, two queries.
 */
import { getPrisma } from './database'
import { buildSessionUnits, summarizeSessionUnits, type SessionUnit, type SessionUnitSummary } from '../../src/lib/sessionUnitsCore'

export async function loadSessionUnits(userId: string, tzOffsetMin = new Date().getTimezoneOffset()): Promise<SessionUnit[]> {
  const prisma = getPrisma()
  const [sessions, games] = await Promise.all([
    prisma.session.findMany({ where: { userId }, select: { id: true, objectiveId: true, date: true, status: true } }),
    prisma.game.findMany({
      where: { session: { userId } },
      select: { id: true, sessionId: true, gameEndAt: true, reviewActionAt: true, review: { select: { id: true } } },
    }),
  ])
  return buildSessionUnits(
    sessions,
    games.map((g) => ({ id: g.id, sessionId: g.sessionId, gameEndAt: g.gameEndAt, reviewed: !!g.reviewActionAt || !!g.review })),
    tzOffsetMin,
  )
}

export async function sessionSummaryOf(userId: string): Promise<SessionUnitSummary> {
  const tz = new Date().getTimezoneOffset()
  return summarizeSessionUnits(await loadSessionUnits(userId, tz), { tzOffsetMin: tz })
}
