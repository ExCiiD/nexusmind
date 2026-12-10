import { getPrisma } from './database'
import { getSessionUserId, getSupabase, isCloudConfigured } from './cloud/supabase'
import { seasonStartMs } from '../../src/lib/lobbyFormCore'
import {
  isReassessmentTask, REASSESSMENT_PAYLOAD, reassessmentDue, reassessmentTaskTitle, snoozeUntil, type ReassessmentReason,
} from '../../src/lib/reassessmentCore'

/**
 * The full reassessment's reminder and the coaches' requests (DECISIONS 10/12 « Réévaluation des fondamentaux »).
 * Rules in src/lib/reassessmentCore.ts. A coach's request is a plain group task (kind null) whose payload says
 * { request: 'reassessment' }: the tasks table and its guard already accept it, no server migration. It is closed here
 * once the player has saved a full reassessment.
 */

const SNOOZE_KEY = 'reassessment.snoozedUntil'

export interface ReassessmentStatus {
  reason: ReassessmentReason | null
  lastFullAt: string | null
  /** Open requests from coaches (task id, group). */
  requests: Array<{ taskId: string; groupId: string }>
}

/** Start of the current split. The engine has no split dates yet: the season start (as collectiveStatsCore.splitStartMs). */
function currentSplitStart(now: number): number {
  return seasonStartMs(now)
}

/** My open reassessment requests; none offline, signed out or before the tasks payload column (migration 20261205170000). */
async function myRequests(): Promise<Array<{ taskId: string; groupId: string }>> {
  if (!isCloudConfigured()) return []
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return []
  const { data, error } = await getSupabase().from('tasks').select('id, group_id, payload').eq('assignee_id', uid).eq('status', 'open').not('payload', 'is', null)
  if (error) return []
  return ((data ?? []) as Array<{ id: string; group_id: string; payload: unknown }>)
    .filter((r) => isReassessmentTask(r.payload))
    .map((r) => ({ taskId: r.id, groupId: r.group_id }))
}

export async function reassessmentStatus(now = Date.now()): Promise<ReassessmentStatus | null> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return null
  const [last, snooze, requests] = await Promise.all([
    prisma.assessment.findFirst({ where: { userId: user.id, partial: false }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.userPreference.findUnique({ where: { userId_key: { userId: user.id, key: SNOOZE_KEY } }, select: { value: true } }),
    myRequests().catch(() => []),
  ])
  const snoozedUntil = snooze ? Number(snooze.value) : null
  const reason = reassessmentDue({
    lastFullAt: last?.createdAt.getTime() ?? null,
    splitStart: currentSplitStart(now),
    now,
    coachRequests: requests.length,
    snoozedUntil: Number.isFinite(snoozedUntil) ? snoozedUntil : null,
  })
  return { reason, lastFullAt: last?.createdAt.toISOString() ?? null, requests }
}

/** « Plus tard »: the split / 6-week offer comes back in a week (a coach's request stays). */
export async function snoozeReassessment(now = Date.now()): Promise<boolean> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return false
  const value = String(snoozeUntil(now))
  await prisma.userPreference.upsert({
    where: { userId_key: { userId: user.id, key: SNOOZE_KEY } },
    create: { userId: user.id, key: SNOOZE_KEY, value },
    update: { value },
  })
  return true
}

/** A coach asks a player of the group for a full reassessment: a task in the player's list. Returns the task id. */
export async function requestReassessment(groupId: string, playerId: string, lang: string): Promise<string> {
  const { data, error } = await getSupabase().from('tasks').insert({
    group_id: groupId, title: reassessmentTaskTitle(lang), assignee_id: playerId, payload: REASSESSMENT_PAYLOAD,
  }).select('id').single()
  if (error) throw new Error(error.message || 'request reassessment')
  return (data as { id: string }).id
}

/** After a full reassessment: the coaches' open requests are done. Never throws (offline: they close next time). */
export async function closeReassessmentRequests(): Promise<number> {
  try {
    const requests = await myRequests()
    if (requests.length === 0) return 0
    const { error } = await getSupabase().from('tasks').update({ status: 'done' }).in('id', requests.map((r) => r.taskId))
    if (error) { console.warn('[reassessment] closing requests failed:', error.message); return 0 }
    return requests.length
  } catch (err) {
    console.warn('[reassessment] closing requests failed:', (err as Error)?.message ?? err)
    return 0
  }
}
