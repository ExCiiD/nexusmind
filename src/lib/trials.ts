/**
 * Renderer-side mirror of the shared trial-recruitment tables (E10), extended on 29/11/2026 with tryouts, guest
 * players (no Ascend account), starters / subs and the players shown in the team stats. Contract for Front and
 * Graphic Design: docs/contracts/tryouts.md. Migration: supabase/migrations/20261129200000_tryouts_guests_lineup.sql.
 */

/** 29/11: 'invited' added (invited → trialing → kept / rejected). */
export type TrialStatus = 'invited' | 'trialing' | 'kept' | 'rejected'
export const TRIAL_STATUSES: readonly TrialStatus[] = ['invited', 'trialing', 'kept', 'rejected']
export type TrialRole = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'

/** A roster slot: starter (titulaire), sub, or not set. */
export type Lineup = 'starter' | 'sub'

export interface TrialEvaluation {
  id: string
  candidateId: string
  criterion: string
  score: number
  note: string | null
  createdBy: string | null // null once the author deleted their account (S19-16 / #33)
  createdAt: string
}

export interface TrialCandidate {
  id: string
  groupId: string
  displayName: string
  role: TrialRole
  /** The candidate's Ascend account: set by hand, or by the merge when their guest joins Ascend. */
  userId: string | null
  status: TrialStatus
  periodStart: string | null
  periodEnd: string | null
  notes: string | null
  /** 29/11: the guest player this candidate is (null for a name-only candidate, or before the migration). */
  guestId: string | null
  guest: GuestPlayer | null
  /** 29/11: when the status became kept or rejected (server-set), null otherwise. */
  decidedAt: string | null
  /** 29/11: the games found with the team for the candidate's guest, most recent first. */
  games: GuestGame[]
  evaluations: TrialEvaluation[]
  createdBy: string | null // null once the author deleted their account (S19-16 / #33)
  createdAt: string
  updatedAt: string
}

export interface NewTrialCandidateInput {
  displayName: string
  role: TrialRole
  periodStart?: string | null
  periodEnd?: string | null
  notes?: string | null
  /** 29/11 */
  status?: TrialStatus
  guestId?: string | null
}

/** 29/11: what trialsUpdate may change. A key left out is kept, null clears it. */
export interface TrialCandidatePatch {
  displayName?: string
  role?: TrialRole
  status?: TrialStatus
  periodStart?: string | null
  periodEnd?: string | null
  notes?: string | null
  guestId?: string | null
}

export interface NewTrialEvaluationInput {
  criterion: string
  score: number
  note?: string | null
}

// ── 29/11: guest players ───────────────────────────────────────────────────────────────────────────────────────

/** Where the server's Riot lookup stands: null = not resolved yet (just added, or Riot ID changed). */
export type GuestPuuidStatus = 'verified' | 'not_found' | 'conflict' | null

export interface GuestPlayer {
  id: string
  groupId: string
  displayName: string
  gameName: string
  tagLine: string
  /** Riot platform (EUW1, KR, NA1…). */
  platform: string
  /** Written by the server only (resolve-guest-puuid). */
  puuid: string | null
  puuidStatus: GuestPuuidStatus
  source: 'riot_id' | 'opgg'
  lane: TrialRole | null
  lineup: Lineup | null
  /**
   * Cyber B1: a member of the group who DECLARES this guest's Riot account (their verified puuid equals the guest's).
   * Only a proposal for the staff: a declared Riot ID is no proof of ownership. Confirm with guestConfirmMerge.
   */
  mergeCandidateUserId: string | null
  /** The member this guest became, once the staff confirmed the merge (guestConfirmMerge). */
  mergedUserId: string | null
  mergedAt: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

/** What the staff types: a Riot ID ("Name#TAG") or an op.gg profile link. */
export interface NewGuestInput {
  /** "Name#TAG" or an op.gg profile URL. */
  input: string
  /** Needed for a Riot ID (an op.gg link carries its own). Defaults to EUW1. */
  platform?: string | null
  displayName?: string | null
  lane?: TrialRole | null
  lineup?: Lineup | null
}

export interface GuestPatch {
  displayName?: string
  /** A new Riot ID or op.gg link: the puuid is resolved again. */
  input?: string
  platform?: string
  lane?: TrialRole | null
  lineup?: Lineup | null
}

/** Result of the server's Riot lookup for a guest. 'member_match': found, and a member of the group declares that
 *  same Riot account (a merge proposal, the staff confirms it). 'merged': already merged by the staff. 'pending': the
 *  lookup could not run (offline, function not deployed yet): retry with guestResolve. */
export type GuestResolveStatus = 'verified' | 'member_match' | 'merged' | 'not_found' | 'conflict' | 'pending'

export interface GuestAddResult {
  guest: GuestPlayer
  resolve: GuestResolveStatus
  /** Desktop only: games found at once in the matches this PC already has (0 on the web). */
  gamesFound: number
}

/** A flex or scrim game a guest played on the same side as players of the group. */
export interface GuestGame {
  guestId: string
  matchId: string
  queueId: number | null
  playedAt: string | null
  win: boolean | null
  /** Players of the group on the guest's side (the guest not counted). */
  teammates: number
}

// ── 29/11: roster with starters / subs ───────────────────────────────────────────────────────────────────────────

export interface RosterEntry {
  /** Stats player key (tryoutsLogic.statsPlayerKey): stable across devices and the web. Null without a Riot ID. */
  key: string | null
  kind: 'member' | 'guest'
  /** For a member. */
  userId: string | null
  /** For a guest. */
  guestId: string | null
  displayName: string
  /** "Name#TAG" */
  riotId: string | null
  puuid: string | null
  lineup: Lineup | null
  /** A guest's lane (members' lanes live in the published team roster). */
  lane: TrialRole | null
  /** A guest's server lookup state, null for a member. */
  puuidStatus: GuestPuuidStatus
  /** A guest only: a member who declares the same Riot account (merge proposal for the staff, never automatic). */
  mergeCandidateUserId: string | null
}

/** Which players the team stats show for me (stats keys), and whether it is my saved choice or the default. */
export interface StatsSelection {
  keys: string[]
  /** 'saved': my choice. 'starters': default (the starters). 'all': 5 players or fewer, or no starter set. */
  source: 'saved' | 'starters' | 'all'
}

/** Desktop only: the result of looking for guests in the matches this PC already has. */
export interface GuestDetectResult {
  scanned: number
  found: number
  recorded: number
}

/**
 * Trials are staff-only end to end (RLS + RPC): read by owner, coach, manager, analyst, written by owner, coach,
 * manager. Server-only, so desktop and web implement every method the same way (guestDetectGames excepted).
 */
export interface TrialsApi {
  trialsList: (groupId: string) => Promise<TrialCandidate[]>
  trialsCreate: (groupId: string, input: NewTrialCandidateInput) => Promise<string>
  trialsSetStatus: (id: string, status: TrialStatus) => Promise<void>
  trialsDelete: (id: string) => Promise<void>
  trialsAddEvaluation: (candidateId: string, input: NewTrialEvaluationInput) => Promise<void>
  trialsDeleteEvaluation: (id: string) => Promise<void>
  /** 29/11 */
  trialsUpdate: (id: string, patch: TrialCandidatePatch) => Promise<void>
  /** 29/11: adds the guest (Riot ID or op.gg link) and their trial file, status 'invited' unless given. */
  trialsInvite: (groupId: string, input: NewGuestInput & { role: TrialRole; status?: TrialStatus; notes?: string | null; periodStart?: string | null; periodEnd?: string | null }) => Promise<{ candidateId: string } & GuestAddResult>

  /** 29/11: the players of the group (members who play + guests), starters first. Every member can read it. */
  rosterList: (groupId: string) => Promise<RosterEntry[]>
  /** 29/11: starter, sub or null, for a member (userId) or a guest (guestId). Owner, coach, manager. */
  rosterSetLineup: (groupId: string, target: { userId: string } | { guestId: string }, lineup: Lineup | null) => Promise<void>

  guestsList: (groupId: string) => Promise<GuestPlayer[]>
  guestAdd: (groupId: string, input: NewGuestInput) => Promise<GuestAddResult>
  guestUpdate: (guestId: string, patch: GuestPatch) => Promise<GuestResolveStatus | null>
  guestRemove: (guestId: string) => Promise<void>
  /**
   * Cyber B1: the staff confirms that this member IS this guest (owner, coach, manager). The server checks the
   * member holds the guest's puuid, verified. Errors: FORBIDDEN, NOT_FOUND, NOT_MATCHING, ALREADY_MERGED.
   */
  guestConfirmMerge: (guestId: string, userId: string) => Promise<void>
  /** Undoes a merge done by mistake (staff). Errors: FORBIDDEN, NOT_FOUND, NOT_MERGED. */
  guestUndoMerge: (guestId: string) => Promise<void>
  /** Runs the server's Riot lookup again (after 'pending' or 'not_found'). */
  guestResolve: (guestId: string) => Promise<GuestResolveStatus>
  guestGamesList: (groupId: string) => Promise<GuestGame[]>
  /** Desktop: looks for the group's guests in the cached flex / custom matches and records them (staff). Web: no-op. */
  guestDetectGames: (groupId: string) => Promise<GuestDetectResult>

  /** 29/11: the players the team stats show for me. `roster` is rosterList's answer. */
  statsSelectionGet: (groupId: string) => Promise<string[] | null>
  /** null resets to the default (starters). */
  statsSelectionSet: (groupId: string, keys: string[] | null) => Promise<void>
}
