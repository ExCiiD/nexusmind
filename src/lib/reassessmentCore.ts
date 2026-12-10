/**
 * The full reassessment (`/assessment`, the 38 fundamentals), DECISIONS 10/12 « Réévaluation des fondamentaux »:
 *   · offered at the start of each split, or after 6 weeks without one;
 *   · a coach can ask for one through a task, which closes itself once the player has done it;
 *   · always reachable from the Profil, beside the mastered fundamentals.
 * The personal review's « Où en es-tu ? » re-scores a few fundamentals only (Assessment.partial): it never counts as a
 * full reassessment here. Pure: no database, no network.
 */

const DAY = 86_400_000

/** A full reassessment is offered once this long has passed since the last one. */
export const REASSESS_EVERY_DAYS = 42

export type ReassessmentReason = 'coach' | 'split' | 'sixWeeks' | 'never'

export interface ReassessmentInput {
  /** When the last full assessment was saved (epoch ms); null: never. */
  lastFullAt: number | null
  /** Start of the current split (epoch ms). */
  splitStart: number
  now: number
  /** Open « réévaluation » tasks from the player's coaches. */
  coachRequests: number
  /** The player put the offer off until then (epoch ms). A coach's request is never put off. */
  snoozedUntil?: number | null
}

/** Why a full reassessment is offered now, or null. A coach's request comes first; then a new split; then 6 weeks. */
export function reassessmentDue(i: ReassessmentInput): ReassessmentReason | null {
  if (i.coachRequests > 0) return 'coach'
  if (i.snoozedUntil != null && i.now < i.snoozedUntil) return null
  if (i.lastFullAt == null) return 'never'
  if (i.now >= i.splitStart && i.lastFullAt < i.splitStart) return 'split'
  if (i.now - i.lastFullAt >= REASSESS_EVERY_DAYS * DAY) return 'sixWeeks'
  return null
}

/** « Plus tard »: the offer comes back a week later. */
export const SNOOZE_DAYS = 7
export function snoozeUntil(now: number): number {
  return now + SNOOZE_DAYS * DAY
}

/** What a reassessment request carries in tasks.payload (a plain task, kind null: no server migration needed). */
export const REASSESSMENT_PAYLOAD = { request: 'reassessment' } as const

export function isReassessmentTask(payload: unknown): boolean {
  return !!payload && typeof payload === 'object' && (payload as { request?: unknown }).request === 'reassessment'
}

/** The task the coach puts in the player's list. */
export function reassessmentTaskTitle(lang = 'fr'): string {
  return lang.startsWith('fr')
    ? 'Refaire la réévaluation complète de tes fondamentaux (Profil › Réévaluer mes fondamentaux)'
    : 'Redo the full reassessment of your fundamentals (Profile › Reassess my fundamentals)'
}
