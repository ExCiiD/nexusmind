/** Renderer-side mirror of the `notifications` table (W5). */

export type NotificationType =
  | 'review_comment'
  | 'objective_assigned'
  | 'scrim_created'
  | 'scrim_updated'
  | 'scrim_reminder_24h'
  | 'scrim_reminder_1h'
  | 'player_inactive'
  | 'task_assigned'
  | 'objective_overdue'
  | 'wellbeing_alert'
  | 'mention'
  | 'review_pending'
  | 'scrim_low_availability'
  | 'scrim_availability_missing'
  | 'dev_plan_period_ending'
  | 'weekly_load_alert'
  | 'calendar_event_request'
  | 'event_declined'
  | 'event_confirmed'
  /** § 18.1: a manager's « Relancer » (calendarRemindResponses). */
  | 'event_response_reminder'
  /** Lot 25: the requester's request was placed in the planning / refused (data: eventName, startsAt or reason). */
  | 'event_request_accepted'
  | 'event_request_declined'
  /** Lot 26: « Match de [name] cette semaine ? » (data: tournamentId, name, weekKey, gamesPerWeek, bo). */
  | 'tournament_week_reminder'
  /** Lot 26: « La game de tournoi a-t-elle été gagnée ? » (data: tournamentId, matchId, name, opponent, startsAt). */
  | 'tournament_result_question'
  /** 07/12 (Bien-être : alertes sur le planning, 20261207120000): data groupId, playerId, playerName, eventId, eventTitle,
   *  eventKind, scheduledAt, alertId; « states » ([{ state, value }]) only when the player shares wellbeing. */
  | 'wellbeing_low_suggestion'
  | 'wellbeing_event_at_risk'
  /** To the player: « Tu vas mieux ? » (deadlineAt). */
  | 'wellbeing_recovery_check'
  /** cancelAt: when the scrim will be cancelled without an answer. */
  | 'wellbeing_scrim_cancel_planned'
  /** reason: not_better | unsure | no_answer. */
  | 'wellbeing_sub_needed'
  | 'wellbeing_event_cleared'
  | 'wellbeing_scrim_auto_cancelled'
  /** 10/12 (20261210214500): a player sent a review (data: groupId, sharedReviewId, title, senderName, taskTitle). */
  | 'review_shared'
  /** 10/12: the coach annotated my shared review (data: groupId, sharedReviewId, title, coachName, count). */
  | 'review_coach_note'
  /** 12/12 (20261222100000): the staff linked a Riot account to me (data: groupId, groupName, linkId, gameName, tagLine, byName). */
  | 'staff_account_linked'

/** Every type the server sends — kept in step with the `notifications_type_check`
 *  constraint (supabase/migrations/20261118185457_notification_types_fix.sql). */
export const NOTIFICATION_TYPES: NotificationType[] = [
  'review_comment', 'objective_assigned', 'scrim_created', 'scrim_updated',
  'scrim_reminder_24h', 'scrim_reminder_1h', 'player_inactive',
  'task_assigned', 'objective_overdue', 'wellbeing_alert', 'mention',
  'review_pending', 'scrim_low_availability', 'scrim_availability_missing', 'dev_plan_period_ending',
  'weekly_load_alert', 'calendar_event_request', 'event_declined', 'event_confirmed', 'event_response_reminder',
  'event_request_accepted', 'event_request_declined', 'tournament_week_reminder', 'tournament_result_question',
  'wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check', 'wellbeing_scrim_cancel_planned',
  'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled', 'review_shared', 'review_coach_note',
  'staff_account_linked',
]

export interface AppNotification {
  id: string
  type: NotificationType
  /** Shape depends on `type`; see the server triggers in the W5/E8 migrations. */
  data: Record<string, unknown>
  link: string | null
  read: boolean
  createdAt: string
}

/** "HH:MM" (24h), or null to disable the quiet-hours window. */
export interface NotificationPrefs {
  mutedTypes: NotificationType[]
  quietStart: string | null
  quietEnd: string | null
}

export interface NotificationsApi {
  notificationsList: (onlyUnread?: boolean) => Promise<AppNotification[]>
  notificationsUnreadCount: () => Promise<number>
  notificationsMarkRead: (id: string) => Promise<{ ok: boolean }>
  notificationsMarkAllRead: () => Promise<{ ok: boolean }>
  notificationPrefsGet: () => Promise<NotificationPrefs>
  notificationPrefsSet: (prefs: NotificationPrefs) => Promise<void>
}
