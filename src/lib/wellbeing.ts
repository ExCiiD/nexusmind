/** Renderer-side mirror of the shared wellbeing table (E6). */

export interface WellbeingCheckin {
  id: string
  userId: string
  /** 0-5 since 07/12 (0 = au plus bas, migration 20261207120000), 1-5 before. */
  energy: number
  /** 0-5. */
  mood: number
  /** 0-5. */
  sleep: number
  note: string | null
  createdAt: string
}

export interface NewWellbeingCheckinInput {
  energy: number
  mood: number
  sleep: number
  note?: string | null
}

/** A win-rate split by whether the player's energy that day was low (<=2) or not. */
export interface EnergyWinrateCorrelation {
  lowEnergyGames: number
  lowEnergyWinrate: number | null
  otherGames: number
  otherWinrate: number | null
}

/**
 * All of this is server-only (no local Prisma data), so desktop and web
 * implement every method the same way — same pattern as devPlan.ts.
 */
export interface WellbeingApi {
  /** Audit v2 B3: `zeroRaised` when a server still on 1-5 refused a 0 and the check-in was saved with 1 instead. */
  wellbeingAddCheckin: (input: NewWellbeingCheckinInput) => Promise<{ zeroRaised: boolean } | void>
  /** Audit v2 B3: 0 once the server accepts it (migration 20261207120000), else 1. */
  wellbeingScaleMin?: () => Promise<0 | 1>
  wellbeingListMine: (limit?: number) => Promise<WellbeingCheckin[]>
  /** RLS-filtered: only players who opted in (`share_wellbeing`) for this group are returned. */
  wellbeingListForGroup: (playerIds: string[]) => Promise<WellbeingCheckin[]>
  /** The per-group threshold (hours/week) for the combined load+mood alert (E6 v2). */
  wellbeingGetLoadThreshold: (groupId: string) => Promise<number>
  wellbeingSetLoadThreshold: (groupId: string, hours: number) => Promise<void>
  /** The user's current consent to wellbeing check-ins (legal texts v0.3). */
  wellbeingConsentGet: () => Promise<WellbeingConsent>
  /**
   * Grants or withdraws that consent (server-timestamped, kept as proof). Withdrawing deletes all the user's
   * check-ins and turns `share_wellbeing` off in every group, in one transaction.
   */
  wellbeingConsentSet: (granted: boolean, version: WellbeingConsentVersion) => Promise<WellbeingConsent>
  /** 07/12: the open alerts of a group's coming events (coach, managers, the owner without a manager: the group's; a
   *  player: theirs). Neutral: `answer` and `outcomeReason` are always null here (Cyber W1). */
  wellbeingEventAlerts?: (groupId: string) => Promise<WellbeingEventAlert[]>
  /** 07/12: my « Tu vas mieux ? » questions waiting for an answer. */
  wellbeingMyRecoveryChecks?: () => Promise<WellbeingEventAlert[]>
  wellbeingAnswerRecovery?: (alertId: string, answer: WellbeingRecoveryAnswer) => Promise<WellbeingAlertOutcome>
  /** « Garder le scrim »: the staff stops a planned auto-cancel. */
  wellbeingKeepScrim?: (alertId: string) => Promise<void>
}

/** 07/12 (Bien-être : alertes sur le planning): the check-in scale and its thresholds. */
export const WELLBEING_MIN = 0
export const WELLBEING_MAX = 5
/** At or under this, a state is low (a suggestion to the staff, when shared). */
export const WELLBEING_LOW = 2
/** A state at this value is critical (the events of the next 48 h are flagged). */
export const WELLBEING_CRITICAL = 0

export type WellbeingRecoveryAnswer = 'yes' | 'no' | 'unsure'
export type WellbeingAlertOutcome = 'recovered' | 'sub_needed' | 'cancelled'

/** A row of wellbeing_event_alerts: an event a player may miss. Never a state nor a value. */
export interface WellbeingEventAlert {
  id: string
  groupId: string
  eventId: string
  userId: string
  reportedAt: string
  promptSentAt: string | null
  deadlineAt: string | null
  autoCancel: boolean
  answer: WellbeingRecoveryAnswer | null
  keptBy: string | null
  outcome: WellbeingAlertOutcome | null
  outcomeReason: 'answered_yes' | 'answered_no' | 'answered_unsure' | 'no_answer' | null
}

/** Text version a consent refers to (the legal texts' version). */
export type WellbeingConsentVersion = 'v0.3'

export interface WellbeingConsent {
  status: 'granted' | 'withdrawn' | 'none'
  version: string | null
  /** Last grant, if any (kept after a withdrawal). */
  grantedAt: string | null
  /** Set when the latest event is a withdrawal. */
  withdrawnAt: string | null
}
