import { z } from 'zod'
import { getPrisma } from '../database'
import { validatedHandle, id } from './validate'
import { readMyRank } from './lft.ipc'
import { reassessmentStatus, requestReassessment, snoozeReassessment } from '../reassessment'
import { seasonStartMs } from '../../../src/lib/lobbyFormCore'
import { ladderScore, type QueueRank } from '../../../src/lib/rankCore'
import {
  autoSessionGoals, canFinish, lpSinceLastReview, mergedAssessment, parseContent, retroSignals, serializeContent,
  type AutoSessionGoals, type PersonalReviewContent, type PersonalReviewContext, type PersonalReviewRow, type RankReadingLite, type RetroSignal,
} from '../../../src/lib/personalReviewCore'

/**
 * « Faire mon propre bilan » (Mon plan, 10/12/2026). Stored locally (PersonalReview), synced like the rest of Mon plan
 * (sync/syncSchema.ts). The pure rules live in src/lib/personalReviewCore.ts; this file reads the rank, the personal
 * assessment and the rows.
 */

type Row = Awaited<ReturnType<ReturnType<typeof getPrisma>['personalReview']['findFirst']>>

function toRow(r: NonNullable<Row>): PersonalReviewRow {
  return {
    id: r.id,
    status: r.status === 'done' ? 'done' : 'draft',
    content: parseContent(r),
    rank: r.rankTier && r.rankLp != null ? { tier: r.rankTier, division: r.rankDivision, lp: r.rankLp } : null,
    lpDelta: r.lpDelta,
    lpFrom: r.lpFrom === 'review' || r.lpFrom === 'season' ? r.lpFrom : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    completedAt: r.completedAt?.toISOString() ?? null,
  }
}

async function activeUser() {
  return getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true, puuid: true } })
}

/** Solo/Duo now: a fresh read (cached by the Riot layer), else the last reading this PC stored. */
async function currentSolo(puuid: string | null): Promise<(QueueRank & { at: number }) | null> {
  const live = await readMyRank(false).catch(() => null)
  if (live && live.status === 'ok' && live.ranks.solo && !live.ranks.solo.lpUnknown) return { ...live.ranks.solo, at: live.fetchedAt }
  if (!puuid) return null
  const last = await getPrisma().rankSnapshot.findFirst({ where: { puuid, queue: 'solo' }, orderBy: { seenAt: 'desc' } })
  return last ? { queue: 'solo', tier: last.tier as QueueRank['tier'], division: last.division as QueueRank['division'], lp: last.lp, wins: last.wins, losses: last.losses, at: last.seenAt.getTime() } : null
}

async function buildContext(userId: string, puuid: string | null, excludeId?: string): Promise<{ ctx: PersonalReviewContext; current: (QueueRank & { at: number }) | null }> {
  const prisma = getPrisma()
  const [current, previous, seasonFirst, assessment] = await Promise.all([
    currentSolo(puuid),
    prisma.personalReview.findFirst({
      where: { userId, status: 'done', rankLadder: { not: null }, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      orderBy: { completedAt: 'desc' },
    }),
    puuid ? prisma.rankSnapshot.findFirst({ where: { puuid, queue: 'solo', takenAt: { gte: new Date(seasonStartMs()) } }, orderBy: { takenAt: 'asc' } }) : null,
    prisma.assessment.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' }, include: { scores: true } }),
  ])
  const prev: RankReadingLite | null = previous && previous.rankLadder != null
    ? { ladder: previous.rankLadder, wins: previous.rankWins ?? 0, losses: previous.rankLosses ?? 0, at: (previous.completedAt ?? previous.updatedAt).getTime() }
    : null
  const first: RankReadingLite | null = seasonFirst ? { ladder: seasonFirst.ladder, wins: seasonFirst.wins, losses: seasonFirst.losses, at: seasonFirst.takenAt.getTime() } : null
  const now: RankReadingLite | null = current ? { ladder: ladderScore(current), wins: current.wins, losses: current.losses, at: current.at } : null
  const scores: Record<string, number> = {}
  for (const s of assessment?.scores ?? []) if (!s.subcategoryId) scores[s.fundamentalId] = s.score
  const since = previous?.completedAt?.getTime() ?? seasonStartMs()
  const signals = await periodSignals(userId, since).catch(() => [])
  return {
    current,
    ctx: {
      lp: lpSinceLastReview(prev, first, now),
      current: current ? { tier: current.tier, division: current.division, lp: current.lp } : null,
      assessment: scores,
      assessedAt: assessment?.createdAt.toISOString() ?? null,
      signals,
    },
  }
}

/**
 * Revue UX (DECISIONS 11/12): the Rétrospection chips, read from the Solo/Duo games since `since` (the previous review,
 * else the season start), compared to as many games just before, and the mistake tags of the period.
 */
async function periodSignals(userId: string, since: number): Promise<RetroSignal[]> {
  const prisma = getPrisma()
  const select = { win: true, deaths: true, cs: true, visionScore: true, duration: true, gameEndAt: true } as const
  const base = { session: { userId }, queueType: 'soloq', duration: { gte: 300 } }
  const period = await prisma.game.findMany({ where: { ...base, gameEndAt: { gte: new Date(since) } }, select, orderBy: { gameEndAt: 'asc' }, take: 200 })
  if (period.length < 5) return []
  const before = await prisma.game.findMany({ where: { ...base, gameEndAt: { lt: new Date(since) } }, select, orderBy: { gameEndAt: 'desc' }, take: Math.min(period.length, 30) })
  const grouped = await prisma.mistake.groupBy({
    by: ['tagId'],
    where: { game: { ...base, gameEndAt: { gte: new Date(since) } } },
    _count: { _all: true },
  })
  const tags = grouped.length ? await prisma.mistakeTag.findMany({ where: { id: { in: grouped.map((g) => g.tagId) } }, select: { id: true, slug: true, label: true } }) : []
  const byId = new Map(tags.map((tg) => [tg.id, tg]))
  const mistakes = grouped.flatMap((g) => {
    const tg = byId.get(g.tagId)
    return tg ? [{ slug: tg.slug, label: tg.label, count: g._count._all }] : []
  })
  const lite = (g: { win: boolean; deaths: number; cs: number; visionScore: number; duration: number; gameEndAt: Date }) =>
    ({ win: g.win, deaths: g.deaths, cs: g.cs, visionScore: g.visionScore, duration: g.duration, endAt: g.gameEndAt.getTime() })
  return retroSignals(period.map(lite), before.map(lite), mistakes)
}

/** Local YYYY-MM-DD. */
function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * The objectives an automatic session takes from the latest finished review (null: no review, or nothing to work on).
 * Used by session.ipc.ts startAutoSession.
 */
export async function personalReviewSessionGoals(userId: string): Promise<(AutoSessionGoals & { reviewId: string }) | null> {
  const latest = await getPrisma().personalReview.findFirst({ where: { userId, status: 'done' }, orderBy: { completedAt: 'desc' } })
  if (!latest) return null
  const goals = autoSessionGoals(parseContent(latest), today())
  return goals ? { ...goals, reviewId: latest.id } : null
}

export function registerPersonalReviewHandlers() {
  validatedHandle('personal-review:list', z.tuple([]), async (): Promise<PersonalReviewRow[]> => {
    const user = await activeUser()
    if (!user) return []
    const rows = await getPrisma().personalReview.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 60 })
    return rows.map(toRow)
  })

  validatedHandle('personal-review:context', z.tuple([id.nullable().optional()]), async (_e, reviewId): Promise<PersonalReviewContext | null> => {
    const user = await activeUser()
    if (!user) return null
    return (await buildContext(user.id, user.puuid, reviewId ?? undefined)).ctx
  })

  // content is re-parsed by serializeContent (bad entries dropped, lengths capped): only its size is checked here.
  const content = z.unknown().refine((v) => JSON.stringify(v ?? null).length <= 200_000, 'too large')
  validatedHandle(
    'personal-review:save',
    z.tuple([z.object({ id: id.nullable().optional(), content, finish: z.boolean().optional() }).strict()]),
    async (_e, input): Promise<PersonalReviewRow> => {
      const user = await activeUser()
      if (!user) throw new Error('No user found')
      const prisma = getPrisma()
      const data = serializeContent((input.content ?? {}) as PersonalReviewContent)
      const existing = input.id ? await prisma.personalReview.findFirst({ where: { id: input.id, userId: user.id } }) : null
      if (input.id && !existing) throw new Error('NOT_FOUND')
      let frozen = {}
      if (input.finish && existing?.status !== 'done') {
        if (!canFinish(parseContent(data))) throw new Error('INCOMPLETE')
        const { ctx, current } = await buildContext(user.id, user.puuid, existing?.id)
        frozen = {
          status: 'done',
          completedAt: new Date(),
          rankTier: current?.tier ?? null,
          rankDivision: current?.division ?? null,
          rankLp: current?.lp ?? null,
          rankLadder: current ? ladderScore(current) : null,
          rankWins: current?.wins ?? null,
          rankLosses: current?.losses ?? null,
          lpDelta: ctx.lp.delta,
          lpFrom: ctx.lp.from,
        }
        // « Où en es-tu ? » (DECISIONS 10/12): the re-scored fundamentals join the last assessment as a new complete one
        // (never a partial one: the radar and the engine read the latest assessment whole). No XP: not a full reassessment.
        const rescored = parseContent(data).assessment
        if (Object.keys(rescored).length > 0) {
          const last = await prisma.assessment.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { scores: true } })
          // Subcategory scores of the last assessment are carried over as they were.
          const subScores = (last?.scores ?? []).filter((s) => s.subcategoryId).map((s) => ({ fundamentalId: s.fundamentalId, subcategoryId: s.subcategoryId, score: s.score }))
          const scores = mergedAssessment(ctx.assessment, rescored)
          await prisma.assessment.create({
            data: { userId: user.id, partial: true, scores: { create: [...Object.entries(scores).map(([fundamentalId, score]) => ({ fundamentalId, subcategoryId: null, score })), ...subScores] } },
          })
        }
      }
      // A finished review keeps every edit complete: it gives the sessions their objectives.
      if (existing?.status === 'done' && !canFinish(parseContent(data))) throw new Error('INCOMPLETE')
      const row = existing
        ? await prisma.personalReview.update({ where: { id: existing.id }, data: { ...data, ...frozen } })
        : await prisma.personalReview.create({ data: { userId: user.id, ...data, ...frozen } })
      return toRow(row)
    },
  )

  // DECISIONS 10/12 « Réévaluation des fondamentaux »: the full reassessment's reminder and the coaches' requests.
  validatedHandle('reassessment:status', z.tuple([]), () => reassessmentStatus())
  validatedHandle('reassessment:snooze', z.tuple([]), () => snoozeReassessment())
  validatedHandle('reassessment:request', z.tuple([z.string().uuid(), z.string().uuid(), z.string().max(10)]), (_e, groupId, playerId, lang) => requestReassessment(groupId, playerId, lang))

  validatedHandle('personal-review:delete', z.tuple([id]), async (_e, reviewId): Promise<boolean> => {
    const user = await activeUser()
    if (!user) return false
    const { count } = await getPrisma().personalReview.deleteMany({ where: { id: reviewId, userId: user.id } })
    return count > 0
  })
}
