/**
 * Dashboard › « Conseils du coach » (Lot 19, mock-up v2/45-joueur-dashboard-conseils): what the player sees of the
 * team follow-up (lib/teamFollowupCore, read through the RLS: only what players may see). Pure.
 * - the points to work on: open ones (to do, in progress), the nearest deadline first, at most 2;
 * - the next session whose agenda is visible to the players (« Ordre du jour de la séance de ce soir »).
 */
import type { FollowupPoint, FollowupSession } from './teamFollowup'

export const ADVICE_POINTS = 2

/** The open points, nearest deadline first (no deadline last, then the most recently changed). */
export function advicePoints(points: readonly FollowupPoint[], max = ADVICE_POINTS): FollowupPoint[] {
  const seen = new Set<string>()
  return points
    // Each point once (the player's groups are read one by one).
    .filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)))
    .filter((p) => p.status === 'todo' || p.status === 'in_progress')
    .sort((a, b) => (a.dueOn ?? '9999-99-99').localeCompare(b.dueOn ?? '9999-99-99') || Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, max)
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** The next session (not over yet) with an agenda the players can see; `today` when it starts today (local time). */
export function nextVisibleAgenda(sessions: readonly FollowupSession[], now: Date = new Date()): { session: FollowupSession; today: boolean } | null {
  const next = sessions
    .filter((s) => s.agendaId && s.agendaState === 'ready' && Date.parse(s.endsAt) >= now.getTime())
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0]
  return next ? { session: next, today: sameDay(new Date(next.startsAt), now) } : null
}

/** « 10/12 » from a YYYY-MM-DD deadline. */
export const dueLabel = (dueOn: string) => `${dueOn.slice(8, 10)}/${dueOn.slice(5, 7)}`
