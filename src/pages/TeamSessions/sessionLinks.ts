import { isWebApp } from '@/lib/isWebApp'
import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'

/** A row's page: by its slot, or by its id when the slot was deleted after the session started. */
export const sessionHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>): string =>
  row.eventDeleted || !row.calendarEventId ? `/team-sessions/${encodeURIComponent(row.sessionId)}` : `/team-session/${encodeURIComponent(row.calendarEventId)}`

/** My sheet of a session (« Ta fiche › »), on its slot's page; null when the slot is gone. */
export const mySheetHref = (row: Pick<TeamSessionHistoryRow, 'calendarEventId' | 'eventDeleted'>, me: string | null): string | null =>
  !me || row.eventDeleted || !row.calendarEventId ? null : `/team-session/${encodeURIComponent(row.calendarEventId)}/player/${encodeURIComponent(me)}`

/**
 * A player's team sheet (« Voir sa fiche d'équipe détaillée › »): since 03/12 the « Fiche joueur » tab of Stats collectives
 * (it was Sessions d'équipe › Fiche individuelle). `memberId`: the player's user id, or guest:<id>.
 */
export const individualHref = (memberId?: string | null): string =>
  memberId ? `${statsHref()}?tab=player&player=${encodeURIComponent(memberId)}` : `${statsHref()}?tab=player`

/** Stats collectives: /team on the desktop, /team-stats on the web. */
export const statsHref = (): string => (isWebApp() ? '/team-stats' : '/team')
