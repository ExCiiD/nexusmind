import type { GroupRole } from '@/lib/collab'

/**
 * 11/12 (DECISIONS, Revue UX point 7): Coaching opens on « Rapport hebdo » for a coach and on « Suivi d'équipe »
 * for an analyst; the other roles keep the first tab of their list. Several roles: the coach wins (one rule, the
 * first match in this order), and the wanted tab must be in the visible list, else the first tab.
 */
export function coachingDefaultTab<T extends string>(roles: readonly GroupRole[], visible: readonly T[], reports: T, followup: T): T | undefined {
  const wanted = roles.includes('coach') ? reports : roles.includes('analyst') ? followup : undefined
  return wanted && visible.includes(wanted) ? wanted : visible[0]
}
