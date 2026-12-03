import type { TeamSessionHistoryRow } from '@/lib/teamSessionHistory'

/** A row's page: by its slot, or by its id when the slot was deleted after the session started. */
export const sessionHref = (row: Pick<TeamSessionHistoryRow, 'sessionId' | 'calendarEventId' | 'eventDeleted'>): string =>
  row.eventDeleted || !row.calendarEventId ? `/team-sessions/${encodeURIComponent(row.sessionId)}` : `/team-session/${encodeURIComponent(row.calendarEventId)}`

/** My sheet of a session (« Ta fiche › »), on its slot's page; null when the slot is gone. */
export const mySheetHref = (row: Pick<TeamSessionHistoryRow, 'calendarEventId' | 'eventDeleted'>, me: string | null): string | null =>
  !me || row.eventDeleted || !row.calendarEventId ? null : `/team-session/${encodeURIComponent(row.calendarEventId)}/player/${encodeURIComponent(me)}`

/** Lot 20 rév. 2: « Sessions d'équipe › Fiche individuelle » on a player (the target of Stats collectives' « Voir sa fiche d'équipe détaillée › »). */
export const individualHref = (memberId?: string | null): string =>
  memberId ? `/team-sessions/individuel/${encodeURIComponent(memberId)}` : '/team-sessions/individuel'
