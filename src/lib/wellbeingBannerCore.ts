import type { AppNotification } from './notifications'

/** localStorage: low-state suggestions put off with « Plus tard » ({ notificationId: until, ms }). */
export const wellbeingSnoozeKey = 'ascend:wellbeing-banner-snooze'
/** « Plus tard » puts a suggestion off for 4 hours. */
export const SNOOZE_MS = 4 * 3_600_000
/** A suggestion speaks of « aujourd'hui »: shown for 20 hours at most (the server sends one a day at most). */
export const LOW_SUGGESTION_TTL_MS = 20 * 3_600_000

/**
 * The low-state suggestions the Planning banner shows (pure, tested): this group's, less than 20 h old, not put off,
 * not about an event already started, the newest per player, 3 at most.
 */
export function lowSuggestionsToShow(notes: AppNotification[], groupId: string, snoozes: Record<string, number>, now: number): AppNotification[] {
  const seen = new Set<string>()
  return notes
    .filter((n) => n.type === 'wellbeing_low_suggestion' && n.data.groupId === groupId)
    .filter((n) => now - new Date(n.createdAt).getTime() < LOW_SUGGESTION_TTL_MS)
    .filter((n) => !(snoozes[n.id] && snoozes[n.id] > now))
    .filter((n) => typeof n.data.scheduledAt !== 'string' || new Date(n.data.scheduledAt).getTime() > now)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((n) => { const p = String(n.data.playerId ?? n.id); if (seen.has(p)) return false; seen.add(p); return true })
    .slice(0, 3)
}
