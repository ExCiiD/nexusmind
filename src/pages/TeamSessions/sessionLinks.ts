import { isWebApp } from '@/lib/isWebApp'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'

/** A row's page: by its slot, or by its id when the slot was deleted after the session started. */
export const sessionHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>): string =>
  row.eventDeleted || !row.calendarEventId ? `/team-sessions/${encodeURIComponent(row.sessionId)}` : `/team-session/${encodeURIComponent(row.calendarEventId)}`

/**
 * A session's page from its live list entry (banner, end-of-game prompt): by its slot, or by its id when it has none
 * (an unplanned team session, 10/12: calendarEventId is null there, « /team-session/null » opened the Dashboard).
 */
export const teamSessionPageHref = (s: { id: string; calendarEventId?: string | null }): string =>
  s.calendarEventId ? `/team-session/${encodeURIComponent(s.calendarEventId)}` : `/team-sessions/${encodeURIComponent(s.id)}`

/**
 * A player's sheet of a session: under its slot's page, or under the session's id when it has no slot (deleted slot,
 * unplanned team session). Both routes open PlayerSheetPage (App.tsx); `game`: the 1-based game index.
 */
export const playerSheetHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>, memberId: string, game?: number | null): string =>
  `${sessionHref(row)}/player/${encodeURIComponent(memberId)}${game != null ? `?game=${game}` : ''}`

/** My sheet of a session (« Ta fiche › »): by its slot, or by the session's id when it has none. */
export const mySheetHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>, me: string | null): string | null =>
  me ? playerSheetHref(row, me) : null

/**
 * A player's team sheet (« Voir sa fiche d'équipe détaillée › »): since 03/12 the « Fiche joueur » tab of Stats collectives
 * (it was Sessions d'équipe › Fiche individuelle). `memberId`: the player's user id, or guest:<id>.
 */
export const individualHref = (memberId?: string | null): string =>
  memberId ? `${statsHref()}?tab=player&player=${encodeURIComponent(memberId)}` : `${statsHref()}?tab=player`

/** Stats collectives: /team on the desktop, /team-stats on the web. */
export const statsHref = (): string => (isWebApp() ? '/team-stats' : '/team')
