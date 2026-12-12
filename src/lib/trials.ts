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
  /** 30/11: the guest's roster roles when read from the group roster (groupRosterList), absent from guestsList. */
  roles?: RosterRole[]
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
  /**
   * 29/11 (T-6): details read from the match by the staff's desktop. Null on a game recorded before (shown "—"
   * until the next detection run completes it from the cache).
   */
  champion?: string | null
  kills?: number | null
  deaths?: number | null
  assists?: number | null
  /**
   * The group's players on the guest's side, as many as `teammates` (null when not known). Show the roster's current
   * name for the puuid (RosterEntry.puuid), else `name`, the Riot game name seen in that match.
   */
  teammateList?: GuestGameTeammate[] | null
}

export interface GuestGameTeammate {
  puuid: string
  name: string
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
  /**
   * 30/11 (docs/contracts/roster.md): the person's roles, cumulative, in this order: owner, coach, manager, analyst,
   * starter, sub, tryout. A member always has one at least, a guest only roster roles (starter, sub, tryout).
   */
  roles: RosterRole[]
  /** Holds starter, sub or tryout: counted as a player (team sync, stats, Lobby cards). */
  plays: boolean
  /**
   * 02/12 (docs/contracts/player-status.md): the ONE player status shown everywhere (Champion Pool, Draft Sim, Lobby):
   * 'trial' when the person holds tryout (an open trial wins), else 'starter' or 'sub'; null for the staff who do not
   * play. Several players may share a lane and a lane may have no starter: nothing here fills a slot.
   */
  status: RosterStatus | null
  /** A member only. */
  isCaptain: boolean
  /** The latest trial file, for those who read the trials (owner, coach, manager, analyst), else null. */
  trialId: string | null
}

/** 02/12: titulaire / sub / essai (docs/contracts/player-status.md). */
export type RosterStatus = 'starter' | 'sub' | 'trial'

/** 30/11: cumulative roles of a person in the group (docs/contracts/roster.md). */
export type RosterRole = 'owner' | 'coach' | 'manager' | 'analyst' | 'starter' | 'sub' | 'tryout'
export const ROSTER_ROLES: readonly RosterRole[] = ['owner', 'coach', 'manager', 'analyst', 'starter', 'sub', 'tryout']
export const STAFF_ROLES: readonly RosterRole[] = ['coach', 'manager', 'analyst']
export const PLAYER_ROLES: readonly RosterRole[] = ['starter', 'sub', 'tryout']

/** Which players the team stats show for me (stats keys), and whether it is my saved choice or the default. */
export interface StatsSelection {
  keys: string[]
  /** 'saved': my choice. 'starters': default (the starters). 'all': 5 players or fewer, or no starter set. */
  source: 'saved' | 'starters' | 'all'
}

// ── 29/11: SoloQ tab of a trial file ─────────────────────────────────────────────────────────────────────────────

/** One ranked solo/duo game (queue 420) of a candidate, current season only. */
export interface SoloqGameRow {
  matchId: string
  /** Data Dragon champion id ("MonkeyKing" for Wukong). */
  champion: string
  /** TOP | JUNGLE | MID | ADC | SUPPORT, null when Riot gives none. */
  role: TrialRole | null
  kills: number
  deaths: number
  assists: number
  /** (kills + assists) / max(1, deaths), 2 decimals. */
  kda: number
  /** Minions + neutral monsters per minute, 1 decimal. */
  csPerMin: number
  win: boolean
  /** Under 5 minutes: a remake (no result, left out of the summary). */
  remake: boolean
  durationSec: number
  /** ISO date of the game start. */
  playedAt: string
}

export interface SoloqGamesResult {
  /** 'guest': the guest's server-resolved puuid. 'member': the linked member's verified puuid (a declared Riot ID). */
  source: 'guest' | 'member'
  riotId: string | null
  games: SoloqGameRow[]
  summary: { games: number; wins: number; winRate: number | null; kda: number | null; csPerMin: number | null }
  /** This page's start (0, 12, 24…), the next one for « Chercher plus de parties » (null when there is none). */
  offset: number
  nextOffset: number | null
  hasMore: boolean
  /** How many games Riot listed, how many bodies were missing (Riot error): the screen can say "N games could not be read". */
  listed: number
  unreadable: number
  fetchedAt: string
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
  /** Several criteria in one write (the evaluation grid's « Enregistrer »). */
  trialsAddEvaluations: (candidateId: string, inputs: NewTrialEvaluationInput[]) => Promise<void>
  trialsDeleteEvaluation: (id: string) => Promise<void>
  /** 29/11 */
  trialsUpdate: (id: string, patch: TrialCandidatePatch) => Promise<void>
  /** 29/11: adds the guest (Riot ID or op.gg link) and their trial file, status 'invited' unless given. */
  trialsInvite: (groupId: string, input: NewGuestInput & { role: TrialRole; status?: TrialStatus; notes?: string | null; periodStart?: string | null; periodEnd?: string | null }) => Promise<{ candidateId: string } & GuestAddResult>

  /** 29/11: the players of the group (members who play + guests), starters first. Every member can read it. */
  rosterList: (groupId: string) => Promise<RosterEntry[]>
  /**
   * 30/11: the group roster, the one list the Lobby and Management read: every member (each has a role) and the
   * guests holding starter, sub or tryout. rosterList is its players (plays === true).
   */
  groupRosterList: (groupId: string) => Promise<RosterEntry[]>
  /** 30/11: sets a person's whole role list (set_roster_roles). Returns the list stored. */
  rosterSetRoles: (groupId: string, target: { userId: string } | { guestId: string }, roles: RosterRole[]) => Promise<RosterRole[]>
  /** 29/11: starter, sub or null, for a member (userId) or a guest (guestId). Owner, coach, manager. */
  rosterSetLineup: (groupId: string, target: { userId: string } | { guestId: string }, lineup: Lineup | null) => Promise<void>

  guestsList: (groupId: string) => Promise<GuestPlayer[]>
  /** 30/11 (decision 1): the guests that count as players of the team: starter, sub, or trial in progress (a player's
   *  device, without the trials: a guest with a lane). The group → local team sync takes these. */
  teamGuestsList: (groupId: string) => Promise<GuestPlayer[]>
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
  /**
   * 29/11: one page of 12 of the candidate's ranked solo games (`offset` 0, 12, 24…, most recent first), current season only. Same rights as
   * reading the trials (owner, coach, manager, analyst). Errors: NOT_FOUND (no such file for me), NO_RIOT_ACCOUNT
   * (no verified puuid: guest not resolved yet, name-only candidate, member without a verified Riot ID).
   */
  trialsSoloqGames: (candidateId: string, opts?: { offset?: number; refresh?: boolean }) => Promise<SoloqGamesResult>
  /**
   * 30/11: the « Stats des joueurs » row of the team stats page for this player over their games with the team (flex,
   * scrim, tournament), current season, and its « Moyenne de N parties » sources (docs/contracts/tryouts.md).
   */
  trialsTeamStats: (candidateId: string) => Promise<import('./trialTeamStatsCore').TrialTeamStats>
  /**
   * 12/12 (Essais › Comparer): the team stats of 2 to 4 players (trial files, rows of the group's roster) over one
   * window, the same calculation as trialsTeamStats. Cache only, no Riot call. Same rights as reading the trials.
   */
  trialsCompare: (groupId: string, players: import('./trialCompare').ComparePlayerRef[], window: { from: number; to: number }) => Promise<import('./trialCompare').TrialCompareResult>
  /** 12/12: trialsSoloqGames for a row of the group's roster (a sub, the starter). Errors: NOT_FOUND, NO_RIOT_ACCOUNT. */
  rosterSoloqGames: (groupId: string, rosterId: string, opts?: { offset?: number; refresh?: boolean }) => Promise<SoloqGamesResult>

  /** 29/11: the players the team stats show for me. `roster` is rosterList's answer. */
  statsSelectionGet: (groupId: string) => Promise<string[] | null>
  /** null resets to the default (starters). */
  statsSelectionSet: (groupId: string, keys: string[] | null) => Promise<void>
}
