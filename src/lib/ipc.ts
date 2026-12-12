import type { StaffXpApi } from './staffXpCore'
import type { PersonalReviewApi } from './personalReviewCore'
import type { MatchupsApi } from './matchups'
import type { InputDisplayApi } from './inputDisplay'
import type { AccessInvite } from './accessCore'
import type { CalendarApi } from './calendar'
import type { CollabApi } from './collab'
import type { VodReviewApi } from './vodReview'
import type { WellbeingApi } from './wellbeing'
import type { TeamOpsApi } from './teamOps'
import type { SharedReviewsApi } from './sharedReviews'
import type { TeamSessionApi } from './teamSessions'
import type { UnplannedTeamSessionApi } from './unplannedTeamSessionCore'
import type { TeamSessionReviewApi } from './teamSessionReviews'
import type { TeamSessionHistoryApi } from './teamSessionHistory'
import type { SessionPrepApi } from './sessionPrep'
import type { MyTeamApi } from './myTeam'
import type { OrganisationApi } from './organisation'
import type { ReportApi } from './report'
import type { AnalystApi } from './analyst'
import type { StatsExportApi } from './statsExport/api'
import type { DraftPrepApi } from './draftPrep'
import type { DraftLibraryApi } from './draftLibraryCore'
import type { TrialsApi } from './trials'
import type { StaffLinksApi } from './staffLinks'
import type { TeamEvalApi } from './teamEval'
import type { TeamFollowupApi } from './teamFollowup'
import type { TournamentsApi } from './tournaments'
import type { TournamentCardsApi } from './tournamentCardsData'
import type { PlayerProfileApi } from './playerProfileData'
import type { SessionPovsApi } from './sessionPovs'
import type { TeamMistakeLabApi } from './teamMistakeLab'
import type { ReviewDismissalsApi } from './reviewDismissalsCore'
import type { ExternalRoflApi } from './externalRofl'
import type { ReplayKeepApi } from './replayKeep'
import type { RefonteDataApi } from './refonteData'
import type { ScrimsReadApi } from './scrims'
import type { FeedbackApi } from './feedback'
import type { NotificationsApi } from './notifications'
import type { TeamShareApi } from './team'
import type { DiscussionApi } from './discussion'
import type {
  AssistantMoment,
  AssistantReport,
  CoachExperiment,
  CoachExperimentState,
  CoachObjectiveCheck,
} from '../components/Assistant/types'
import type { AwardKind, WeeklyAwards } from './weeklyAwardsCore'
import type { GameReviewProgress, ReviewRateScope, ReviewRateSummary } from './reviewStatusCore'

/** Weekly MVP / Grinder awards of a team roster (team:weekly-awards); rules in weeklyAwardsCore.ts. */
export type { AwardKind, AwardHolder, AwardRaceEntry, WeeklyAwards } from './weeklyAwardsCore'

/** Recordings retention (rules: electron/main/videoRetentionCore.ts, which these mirror). */
/** 02/12: state of the minimap reader (games read, failed with their reasons, waiting; older recordings for the backfill). */
export interface MinimapReaderStatus {
  read: number
  failed: number
  failures: Record<string, number>
  pending: number
  backfillable: number
  backfillRequested: boolean
  running: string | null
}

export interface VideoRetentionSettings {
  enabled: boolean
  maxAgeDays: number | null
  maxTotalGb: number | null
  /** ISO date of the player's yes to the first purge; null until then. */
  confirmedAt: string | null
}
/** "Last cleanup on …": lastRunAt / lastRemoved / lastFreedBytes = the last run that deleted at least one video;
 *  lastCheckAt = the last run at all. A purged recording keeps its row with `videoDeletedAt` set (file gone). */
export interface VideoRetentionStatus {
  lastRunAt: string | null
  lastRemoved: number
  lastFreedBytes: number
  lastCheckAt: string | null
}
export interface VideoPurgePlan {
  remove: Array<{ id: string; filePath: string; sizeBytes: number; why: 'age' | 'size' }>
  removeBytes: number
  totalBytes: number
  /** Every recording with a video file on this PC. */
  totalCount: number
  /** Protected recordings, with their size (kept by the limits = totalBytes - removeBytes - sum of these). */
  kept: Array<{ id: string; reason: 'clip' | 'bookmark' | 'mistake' | 'review' | 'recent' | 'recording'; sizeBytes: number }>
  capUnreachable: boolean
}

export type GameEventType =
  | 'kill' | 'death' | 'assist'
  | 'dragon' | 'baron' | 'voidgrub' | 'herald'
  | 'turret' | 'inhibitor' | 'plate'

export interface GameEvent {
  type: GameEventType
  subType?: string
  gameTimeMs: number
  label: string
  teamId?: 100 | 200
  isPlayer: boolean
}

// ── Bookmarks ──────────────────────────────────────────────────────────────
export interface CloudUser {
  id: string
  email: string | null
  /** The user set a password (sign-in without an e-mail code). */
  hasPassword?: boolean
}

export interface CloudStatus {
  /** False when the build has no Supabase URL/key (cloud features hidden). */
  configured: boolean
  user: CloudUser | null
  /** How Riot calls are sent: via the Ascend proxy, a local dev key, or not at all. */
  riotMode: 'proxy' | 'direct' | 'none'
  lastBackupAt: string | null
}

export interface SyncStatus {
  phase: 'idle' | 'syncing' | 'error' | 'blocked'
  /** Local changes not yet uploaded. */
  pending: number
  lastSyncAt: string | null
  /** SIGNED_OUT | NETWORK | DIFFERENT_PLAYER | MULTIPLE_LOCAL_PROFILES | NO_LOCAL_PROFILE */
  error: string | null
}

export interface CloudBackup {
  id: string
  created_at: string
  size_bytes: number
  app_version: string | null
  device: string | null
  counts: Record<string, number>
}

export interface Bookmark {
  id: string
  recordingId: string
  videoTimeMs: number
  label?: string | null
  color?: string | null
  createdAt: string
}

// ── Lane Phase Comparator ──────────────────────────────────────────────────
export type LanePhaseGrade = 'S' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D' | 'F'

export interface LanePhaseFrameStat {
  player: number
  opponent: number
  diff: number
}

export interface LanePhaseFrame {
  minute: number
  cs: LanePhaseFrameStat
  gold: LanePhaseFrameStat
  xp: LanePhaseFrameStat
  level: LanePhaseFrameStat
  damageTaken: LanePhaseFrameStat
  damageDealt: LanePhaseFrameStat
}

export interface LanePhaseReport {
  schemaVersion: 2
  player: { participantId: number; puuid?: string; championName: string; teamPosition: string }
  opponent: { participantId: number; championName: string; teamPosition: string }
  framesByMinute: LanePhaseFrame[]
  plates: Array<{ minute: number; takenByPlayer: boolean }>
  soloEvents: Array<{ minute: number; type: 'kill' | 'death' }>
  grade: LanePhaseGrade
  scoreComponents: {
    csAt14: number
    goldAt14: number
    xpAt14: number
    soloKD: { k: number; d: number }
    plates: { taken: number; lost: number }
    dmgAt14: { player: number; opponent: number; diff: number }
    kp: { player: number; opponent: number }
    objDmg: { player: number; opponent: number }
    numericScore: number
  }
}

// ── Mistake Library ────────────────────────────────────────────────────────
export interface MistakeTag {
  id: string
  slug: string
  label: string
  category: 'macro' | 'micro' | 'vision' | 'economy' | 'draft' | string
  icon?: string | null
  color?: string | null
  isBuiltIn: boolean
  archivedAt?: string | null
  createdAt: string
}

/** 21/11: why a detected mistake was removed or retagged (« Pourquoi ? », optional, never blocking). */
export type MistakeCorrectionReason = 'not_a_mistake' | 'wrong_tag' | 'wrong_time' | 'team_context' | 'other'
export interface MistakeCorrection { reason?: MistakeCorrectionReason | null; note?: string | null }

/** 21/11: an auto-detected mistake of a game (Review « Erreurs détectées »). */
export interface DetectedMistake {
  id: string
  tagSlug: string
  tagLabel: string
  gameTimeSec: number
  severity: number
  note: string | null
  /** Refonte v2 (29/11): severity id (fatal = fatale, critical = grave, medium = moyenne, trivial = anodine), null = unknown. */
  tier?: 'fatal' | 'critical' | 'medium' | 'trivial' | null
  /** Refonte v2 (29/11): what it cost the team in gold; null = unknown. */
  gold?: number | null
}

/**
 * 21/11 (micro-review box): the player's own reasons go in `note`; extra error tags, each with an optional description,
 * are saved as manual mistakes at the moment's time; the answered moment becomes a bookmark labelled `bookmarkLabel`.
 */
export interface MicroReviewAnswerExtras {
  extraTags?: Array<{ tagSlug?: string | null; customLabel?: string | null; note?: string | null }>
  bookmarkLabel?: string | null
  /** Beta.20 « Définir les timestamps précis »: optional game seconds, one or both. */
  errorAtSec?: number | null
  consequenceAtSec?: number | null
}

/** electron/main/roflImport.ts */
export type RoflImportResult =
  | { ok: true; gameId: string; matchId: string; source: 'rofl' | 'riot'; champion: string; win: boolean }
  | { ok: false; reason: string; otherGameId?: string; matchId?: string }

/**
 * 03/12: « Lancer le replay » of an imported game (electron/main/replayWatchCore.ts). 'ok': ready; 'pick': the file is
 * not in the client's replay folder, the player picks it; any other code says why it cannot be launched now.
 */
export type ReplayWatchCode =
  | 'ok' | 'pick'
  | 'no-file-name' | 'client-closed' | 'in-game' | 'patching' | 'old-patch' | 'no-replay-dir'
  | 'canceled' | 'mismatch' | 'bad-file' | 'exists' | 'busy' | 'too-soon' | 'refused' | 'failed'

/** What the onboarding shows of a Riot ID before connecting it (see lookupRiotAccount), built in riotAccountPreviewCore.ts. */
export type { RiotAccountPreview } from './riotAccountPreviewCore'
import type { RiotAccountPreview } from './riotAccountPreviewCore'

export interface Mistake {
  id: string
  gameId: string
  recordingId?: string | null
  tagId: string
  tag: MistakeTag
  gameTimeSec: number
  videoTimeMs?: number | null
  note?: string | null
  severity: number
  autoDetected: boolean
  createdAt: string
}

export interface MistakeTopTagEntry {
  tag: MistakeTag
  count: number
  lastAt: string
}

export interface LanePhaseDiag {
  reason:
    | 'ok'
    | 'no-game'
    | 'no-match-id'
    | 'no-user'
    | 'timeline-fetch-failed'
    | 'match-fetch-failed'
    | 'empty-timeline'
    | 'no-player'
    | 'no-opponent'
    | 'no-frames'
    | 'bad-data'
  message?: string
  matchId?: string
  frameCount?: number
  playerResolvedVia?: 'puuid' | 'champion' | 'none'
  cached?: boolean
}

export interface ChampionPoolEntry {
  id: string
  memberId: string
  championKey: string
  role: string
  tier: string
  notes?: string | null
  playRate?: number | null
  winRate?: number | null
  /** Lifetime champion-mastery points pulled from Riot during auto-fill /
   *  scout. Drives the Draft Sim threat highlights (300k+ = orange,
   *  dominant pick = red). `null` for legacy entries created before this
   *  column existed and for manual entries that never went through Riot. */
  masteryPoints?: number | null
  /** Average (kills+assists)/max(1,deaths) across scouted games for this
   *  champion+role. Feeds the "high winrate or KDA" threat signal — see
   *  src/lib/threatCore.ts. Null for legacy/manual/mastery-only entries. */
  kda?: number | null
  /** First and last analysed game on this champion in this role (auto-fill /
   *  scout); they give the "new" tier and the drop of a main left aside. */
  firstPlayedAt?: string | Date | null
  lastPlayedAt?: string | Date | null
  /** Tier the rule computed last; `tier` differing from it was set by hand. */
  autoTier?: string | null
  updatedAt: string
}

export interface TeamMember {
  id: string
  teamId: string
  displayName: string
  ign?: string | null
  tagLine?: string | null
  region?: string | null
  role: string
  puuid?: string | null
  /** #38: "Name#TAG" before a rename was applied; show it, then clear it (updateTeamMember, previousRiotId: null). */
  previousRiotId?: string | null
  champPool?: ChampionPoolEntry[]
}

export interface Team {
  id: string
  userId: string
  name: string
  tag?: string | null
  logo?: string | null
  notes?: string | null
  isOpponent: boolean
  scoutNotes?: string | null
  /** The cloud group this team is the roster of (Coaching & Management), if any. */
  groupId?: string | null
  createdAt: string
  updatedAt: string
  members?: TeamMember[]
}

export interface CustomGame {
  id: string
  teamId: string
  gameType: 'scrim' | 'tournament'
  gameDate: string | null
  durationSec: number
  win: boolean | null
  participantsJson: string
  sourceFile: string | null
  notes: string | null
  importedAt: string
  /**
   * 02/12: 'session' = a team session game with no imported copy, captured automatically (LCU / Riot): show it
   * « capté automatiquement », with no delete (the id is `session:<team_session_games id>`). 'group' = a teammate's import.
   */
  source?: 'group' | 'session'
  autoCaptured?: boolean
  sessionId?: string
}

import type { SynergyPlayerStats } from './synergyStats'
import type { CustomObjective, CustomObjectiveResult } from './customObjectives'
export type { SynergyPlayerStats } from './synergyStats'

export interface TeamSynergyStats {
  matchCount: number
  candidateCount: number
  membersResolved: number
  membersWithGames: number
  players: SynergyPlayerStats[]
  fetchedAt: number
  /** Combined stats only (team:compute-combined-stats): the games averaged, per source. */
  sources?: { flex: number; scrim: number; tournament: number }
}

export interface DraftPrep {
  id: string
  userId: string
  name: string
  vsTeamId?: string | null
  vsTeam?: Team | null
  bluePicks: string  // JSON-encoded string[]
  blueBans: string
  redPicks: string
  redBans: string
  myTeamSide: 'blue' | 'red'
  notes?: string | null
  createdAt: string
  updatedAt: string
}

export interface SavedAccount {
  id: string
  displayName: string
  summonerName: string
  tagLine: string
  region: string
  profileIconId: number
  isActive: boolean
  mainRole: string | null
  createdAt: string
  updatedAt: string
  _count: { sessions: number }
}

export type AscendAPI = CollabApi & FeedbackApi & NotificationsApi & TeamShareApi & CalendarApi & VodReviewApi & WellbeingApi & TeamOpsApi & SharedReviewsApi & ReportApi & TrialsApi & StaffLinksApi & TeamEvalApi & TeamFollowupApi & TournamentsApi & TournamentCardsApi & PlayerProfileApi & SessionPovsApi & TeamMistakeLabApi & ReviewDismissalsApi & ExternalRoflApi & ReplayKeepApi & RefonteDataApi & ScrimsReadApi & DiscussionApi & TeamSessionApi & UnplannedTeamSessionApi & TeamSessionReviewApi & TeamSessionHistoryApi & SessionPrepApi & MyTeamApi & OrganisationApi & AnalystApi & DraftLibraryApi & DraftPrepApi & StaffXpApi & PersonalReviewApi & MatchupsApi & InputDisplayApi & StatsExportApi & {
  connectRiot: (gameName: string, tagLine: string, region: string, displayName?: string) => Promise<any>
  /**
   * Onboarding v2 (29/11, v2/6-onboarding-compte.png, « Compte trouvé »): looks a Riot ID up without connecting it, through
   * the Riot proxy, cached 10 min (docs/contracts/refonte-v2-data.md). Desktop and web. null = no such account.
   */
  lookupRiotAccount?: (gameName: string, tagLine: string, region: string) => Promise<RiotAccountPreview | null>
  disconnectRiot: () => Promise<void>
  reactivateAccount: (userId: string) => Promise<any>
  listSavedAccounts: () => Promise<SavedAccount[]>

  /** 20/11: `customObjectives` (written or coach objectives); `objectiveId` is '' when the session has no fundamental. */
  createSession: (data: { objectiveId: string; objectiveIds?: string[]; selectedKpiIds?: string[]; subObjective?: string; customNote?: string; date?: string; isRetroactive?: boolean; customObjectives?: CustomObjective[] }) => Promise<any>
  getActiveSession: () => Promise<any>
  /** The bubble "add an objective" was closed: not shown again for this session (getActiveSession().needsObjective turns false). */
  dismissObjectivePrompt: (id: string) => Promise<{ success: boolean }>
  /**
   * Individual stats of the signed-in player for a solo session (null / absent = the active one), the same PlayerSessionStats[]
   * as teamSessionPlayerStats (docs/contracts/player-session-stats.md § B7): 0 or 1 element, memberId = the local user id.
   * Local data only (cached match, timeline, lane report, Dashboard stats): no Riot call.
   */
  soloSessionPlayerStats?: (sessionId?: string | null) => Promise<import('./playerSessionStatsCore').PlayerSessionStats[]>
  getLastSessionConfig: () => Promise<{ objectiveIds: string[]; selectedKpiIds: string[]; customNote: string; date: string; customObjectives?: CustomObjective[] } | null>
  getKpiHistory: () => Promise<Array<{ objectiveIds: string[]; selectedKpiIds: string[] }>>
  /** `completedAssignmentIds` (20/11): the coach objectives the player ticked « Objectif atteint » (never automatic). */
  endSession: (id: string, manualSummary?: string, sessionConclusion?: string, opts?: { completedAssignmentIds?: string[] }) => Promise<any>
  deleteSession: (id: string) => Promise<any>
  bulkDeleteSessions: (ids: string[]) => Promise<{ success: boolean; deleted: number }>
  cancelSession: (id: string) => Promise<{ success: boolean }>
  updateSession: (id: string, data: { objectiveIds?: string[]; selectedKpiIds?: string[]; customNote?: string; customObjectives?: CustomObjective[] }) => Promise<any>
  deleteGame: (gameId: string) => Promise<any>
  setGameReviewStatus: (gameId: string, reviewStatus: 'pending' | 'to_be_reviewed') => Promise<any>
  /**
   * « Review courte » (20/11): marks the game reviewed with no review record (no notes, no scores), never over a full
   * review. 'player': 60 s of its recording watched; 'microReview': one moment answered (the answer handler also
   * does it). Desktop only.
   */
  gameMarkShortReview?: (gameId: string, source: 'player' | 'microReview') => Promise<{ reviewStatus: 'reviewed' | 'pending' | 'to_be_reviewed' }>
  /**
   * « Review partielle / complète » (DECISIONS 29/11, docs/contracts/review-progress.md). Desktop only (optional).
   * reviewAddWatchTime: one batch of played seconds of the game's video (60 s cumulated = partial review).
   */
  reviewAddWatchTime?: (gameId: string, seconds: number) => Promise<GameReviewProgress>
  /** Level ('none' | 'partial' | 'complete'), played seconds and status of some games, by id (unknown ids left out). */
  reviewProgress?: (gameIds: string[]) => Promise<Record<string, GameReviewProgress>>
  /** Review rate (complete 1, partial 0.5) with the counts « X complètes, Y partielles ». */
  reviewRate?: (scope?: ReviewRateScope) => Promise<ReviewRateSummary>

  saveReview: (data: {
    gameId: string
    timelineNotes: Array<{ time: string; note: string }>
    kpiScores: Record<string, number>
    kpiNotes?: Record<string, string>
    freeText?: string
    /** Null when the session has no fundamental (20/11). */
    objectiveRespected: boolean | null
    /** 20/11: one result per written objective. */
    customObjectiveResults?: CustomObjectiveResult[]
  }) => Promise<any>
  getGameContext: (gameId: string) => Promise<{ game: any; session: any } | null>
  analyzeReviewBias: (gameId: string, objectiveIds: string[]) => Promise<ReviewBiasSignal[]>

  saveAssessment: (scores: Array<{ fundamentalId: string; subcategoryId?: string; score: number }>) => Promise<any>
  getLatestAssessment: () => Promise<any>

  listSessions: () => Promise<any[]>

  getProgressData: () => Promise<any>
  getSessionStats: () => Promise<any>
  getGameHistory: (limit?: number) => Promise<any[]>
  /** Sidebar badges: games marked "to review", mistakes tagged in the last 30 days. */
  getNavBadges: () => Promise<{ toReview: number; mistakes30d: number }>
  getKpiTimeline: () => Promise<Array<{ date: string; objectiveId: string; avgScore: number; gamesReviewed: number }>>

  fetchMatchHistory: (count?: number) => Promise<Array<{
    matchId: string
    champion: string
    role: string
    kills: number
    deaths: number
    assists: number
    cs: number
    visionScore: number
    duration: number
    win: boolean
    gameEndAt: string
    alreadyImported: boolean
    /** In the off-session container: importable, the import moves it into the session. */
    offSession?: boolean
  }>>
  importGamesToSession: (matchIds: string[]) => Promise<any[]>

  getMatchHistoryWithStatus: (count?: number) => Promise<Array<{
    gameId: string | null
    matchId: string
    champion: string
    opponentChampion: string | null
    role: string
    kills: number
    deaths: number
    assists: number
    cs: number
    visionScore: number
    duration: number
    win: boolean
    gameEndAt: string
    imported: boolean
    reviewed: boolean
    reviewStatus: 'pending' | 'to_be_reviewed' | 'reviewed'
    accountName: string
  }>>
  getDetailedStats: (matchId: string) => Promise<DetailedGameStats>
  getStatsSnapshots: () => Promise<any[]>
  autoSnapshot: () => Promise<{ created: number }>
  getAccountAverages: (puuid: string | null) => Promise<{ averages: any; gameCount: number; firstGameAt: string; lastGameAt: string } | null>
  /** "Empreinte des fondamentaux" radar (Dashboard) — recent (last 15
   *  games) vs snapshot (last 40 games), both via computeAverages(). */
  getFundamentalsRadar: () => Promise<{ recent: any; recentGameCount: number; snapshot: any; snapshotGameCount: number } | null>
  /** 03/12: the Empreinte's averages over the last 6 games and the 6 before (dashboard « Pattern et progression »); optional: absent on the web. */
  getFundamentalsProgress?: () => Promise<{ recent: any; recentGameCount: number; previous: any | null; previousGameCount: number } | null>
  clearStatsSnapshots: () => Promise<{ deleted: number }>

  // Destructive data maintenance (Settings → Danger Zone)
  clearStatsMistakes: () => Promise<{ snapshots: number; detailedStats: number; lanePhase: number; mistakes: number }>
  clearRecentData: (days: number) => Promise<{ games: number; recordings: number; files: number; snapshots: number; sessions: number; mistakes: number }>
  resetAllData: () => Promise<{ sessions: number; games: number; recordings: number; files: number; snapshots: number; matchCache: number; externalReviews: number; assessments: number }>

  getBadges: () => Promise<string[]>
  /** Activity counters for player titles (Profile page). */
  getProfileStats: () => Promise<import('./profile').ProfileStats | null>

  listAccounts: () => Promise<Array<{ id: string; puuid: string; gameName: string; tagLine: string; region: string; createdAt: string }>>
  addAccount: (gameName: string, tagLine: string, region: string) => Promise<any>
  removeAccount: (accountId: string) => Promise<{ success: boolean }>
  /** The server of each account, main one included ('main'). force: detect again now. */
  listAccountRegions?: (opts?: { force?: boolean }) => Promise<import('./riotRegionCore').AccountRegionInfo[]>
  /** mode: 'auto' or a platform ('EUW1', 'SG2'…). Errors: BAD_REGION, NOT_FOUND. */
  setAccountRegionMode?: (accountId: string, mode: string) => Promise<import('./riotRegionCore').AccountRegionInfo>

  simulateGame: () => Promise<any>
  isDev: () => Promise<boolean>

  onGameEnd: (callback: (data: any) => void) => () => void
  onGameUpdated: (callback: (info: { gameId: string; matchId: string; win: boolean; queueType: string }) => void) => () => void
  /** 29/11/2026: a stage of the post-game analysis is ready (desktop only). */
  onGameAnalysisReady?: (callback: (info: { gameId: string; stage: 'mistakes' | 'micro-review' }) => void) => () => void


  getAppVersion: () => Promise<string>
  /** "Launch Ascend when Windows starts" (installed app on Windows only: `supported` false elsewhere).
   *  While on, Ascend starts in the notification area and closing the window hides it there. Desktop only. */
  getLaunchAtLogin?: () => Promise<{ supported: boolean; enabled: boolean }>
  setLaunchAtLogin?: (enabled: boolean) => Promise<{ supported: boolean; enabled: boolean }>
  getUser: () => Promise<any>
  updateUser: (data: any) => Promise<any>

  onUpdateAvailable: (cb: (version?: string) => void) => () => void
  onUpdateProgress: (cb: (percent: number) => void) => () => void
  onUpdateDownloaded: (cb: () => void) => () => void
  onUpdateError: (cb: (message: string) => void) => () => void
  installUpdate: () => Promise<void>
  /** Cyber U2: a downloaded update has waited 24 h for a safe moment. Desktop only. */
  onUpdateRestartOffered?: (cb: (version?: string) => void) => () => void
  /** 02/12/2026: what is open and unsaved (null: nothing), so a silent update waits for it. Desktop only. */
  reportUnsavedEdit?: (what: string | null) => void
  /** The version a silent update just installed (once per restart), or null. Desktop only. */
  getJustUpdated?: () => Promise<{ version: string } | null>
  openReleaseNotes?: (version: string) => Promise<void>
  checkForUpdates: () => Promise<{
    status: 'available' | 'up-to-date' | 'unknown' | 'error' | 'dev-mode'
    updateAvailable: boolean
    currentVersion?: string
    latestVersion?: string
    error?: string
  }>

  // Backup & restore (multi-PC manual sync)
  exportBackup: () => Promise<
    | { canceled: true }
    | { canceled: false; filePath: string; counts: { sessions: number; games: number; reviews: number; assessments: number; snapshots: number; recordings: number; externalReviews: number } }
  >
  importBackup: () => Promise<
    | { canceled: true }
    | { canceled: false; summary: { sessionsAdded: number; gamesAdded: number; reviewsAdded: number; assessmentsAdded: number; snapshotsAdded: number; recordingsAdded: number; externalReviewsAdded: number; conflicts: number; skipped: number } }
  >

  // Ascend cloud account & backups
  cloudStatus: () => Promise<CloudStatus>
  /** Perf gain 4: the cloud status and my groups in one call at start-up (null groups: they could not be read). */
  collabBootstrap?: () => Promise<{ status: CloudStatus; groups: import('./collab').Group[] | null }>
  /** `inviteCode` is required the first time an e-mail signs in (invite-only access). */
  cloudSendCode: (email: string, inviteCode?: string) => Promise<{ sent: boolean }>
  /** Opens the web app in the browser, already signed in. Desktop only. */
  cloudOpenWeb?: () => Promise<{ signedIn: boolean }>
  /** Web only: invite code from an invite link (read once). */
  pendingInviteCode?: () => string | null
  accessIsAdmin: () => Promise<boolean>
  accessListInvites: () => Promise<AccessInvite[]>
  accessCreateInvite: (opts: { email?: string | null; days?: number; maxUses?: number; note?: string | null }) => Promise<string>
  accessRevokeInvite: (code: string) => Promise<{ revoked: boolean }>
  /** 02/12/2026: a single-use invite link (the full link, copied by the card). */
  accessCreateInviteLink?: (opts: { note?: string | null }) => Promise<string>
  accessListInviteLinks?: () => Promise<import('./accessCore').AccessInviteLink[]>
  accessRevokeInviteLink?: (id: string) => Promise<{ revoked: boolean }>
  /** 11/12/2026: the DevAdmin view (app admins; src/lib/devadminCore.ts). */
  devAdminGroups?: () => Promise<import('./devadminCore').DevAdminGroup[]>
  devAdminOpen?: (groupId: string, role: import('./devadminCore').DevAdminRole) => Promise<{ session: import('./devadminCore').DevAdminSession; group: import('./collab').Group }>
  devAdminClose?: () => Promise<void>
  devAdminCurrent?: () => Promise<{ session: import('./devadminCore').DevAdminSession; group: import('./collab').Group } | null>
  devAdminLog?: () => Promise<import('./devadminCore').DevAdminLogEntry[]>
  /** 11/12/2026: beta access requests (admin only; src/lib/accessRequestsCore.ts). Real writes, refused while a DevAdmin view is open. The link is returned once. */
  devAdminAccessRequests?: (status: import('./accessRequestsCore').AccessRequestStatus | null) => Promise<import('./accessRequestsCore').AccessRequestList>
  devAdminAccessRequestStatus?: (id: string, status: import('./accessRequestsCore').AccessRequestStatus) => Promise<void>
  devAdminAccessRequestInvite?: (id: string) => Promise<string>
  /** 11/12/2026: team invite links (admin only; src/lib/teamLinkCore.ts). The full link is returned once. */
  devAdminTeamLinks?: () => Promise<import('./teamLinkCore').TeamLink[]>
  devAdminTeamLinkCreate?: (name: string, days: number) => Promise<{ groupId: string; url: string }>
  devAdminTeamLinkRenew?: (groupId: string, days: number) => Promise<string>
  devAdminTeamLinkRevoke?: (groupId: string) => Promise<{ revoked: boolean }>
  devAdminTeamLinkSetOwner?: (groupId: string, userId: string) => Promise<void>
  devAdminTeamLinkRemoveSeat?: (groupId: string, userId: string) => Promise<void>
  /** Cyber DA2: the TOTP second factor the view requires. */
  devAdminMfaStatus?: () => Promise<import('./devadminCore').DevAdminMfa>
  devAdminMfaEnroll?: () => Promise<{ factorId: string; qr: string; secret: string }>
  devAdminMfaVerify?: (factorId: string, code: string) => Promise<void>
  onDevAdminChanged?: (cb: (session: import('./devadminCore').DevAdminSession | null) => void) => () => void
  cloudVerifyCode: (email: string, code: string) => Promise<CloudUser | null>
  /** Sign in with e-mail + password (only once the user has set one). */
  cloudSignInPassword: (email: string, password: string) => Promise<CloudUser | null>
  /** Sets / changes the password of the signed-in user. */
  cloudSetPassword: (password: string) => Promise<CloudUser | null>
  cloudSignOut: () => Promise<{ signedOut: boolean }>
  /** Every device and the web (scope global). Rejects when the server could not be reached: nothing was revoked. */
  cloudSignOutEverywhere?: () => Promise<{ signedOut: boolean }>
  cloudBackupNow: () => Promise<CloudBackup>
  cloudListBackups: () => Promise<CloudBackup[]>
  cloudRestoreBackup: (id: string) => Promise<{ sessionsAdded: number; gamesAdded: number; reviewsAdded: number; assessmentsAdded: number; snapshotsAdded: number; recordingsAdded: number; externalReviewsAdded: number; conflicts: number; skipped: number }>
  cloudDeleteBackup: (id: string) => Promise<{ deleted: boolean }>
  cloudDeleteAccount: (confirm: 'DELETE') => Promise<{ deleted: boolean }>
  /** Realtime change events (docs/contracts/realtime.md). Desktop only: the web uses web/src/realtimeWeb.ts. */
  onCloudRealtime?: (cb: (e: import('./realtimeCore').RealtimeEvent) => void) => () => void
  onCloudRealtimeStatus?: (cb: (s: import('./realtimeCore').RealtimeStatus) => void) => () => void
  cloudRealtimeStatus?: () => Promise<import('./realtimeCore').RealtimeStatus>
  onCloudAuthChanged: (cb: (user: CloudUser | null) => void) => () => void

  // Multi-device sync
  syncStatus: () => Promise<SyncStatus>
  syncNow: () => Promise<SyncStatus>
  /** Cleanup for the sync-leak fixed in beta.104 (desktop-only — see
   *  electron/main/sync/syncAudit.ts). Maps table name -> row count. */
  syncAuditForeignRows: () => Promise<Record<string, number>>
  syncDeleteForeignRows: () => Promise<Record<string, number>>
  onSyncStatus: (cb: (status: SyncStatus) => void) => () => void
  onSyncApplied: (cb: (info: { tables: string[]; count: number }) => void) => () => void

  // Recording — library
  scanRecordings: () => Promise<{ scanned: number; matched: number; orphaned: number; dismissed: number; backfillLinked?: number; backfillNotFound?: number; paths: Array<{ source: string; dir: string; exists: boolean }> }>
  /** 29/11/2026: the video that just stopped is still being finalised (desktop only). */
  isRecordingFinalizing?: () => Promise<boolean>
  /** 30/11/2026: imports the game from its .rofl replay (file picked in the main process). Desktop only. */
  importRofl?: (gameId: string, queueType: 'soloq' | 'flex' | 'normal' | 'aram' | 'custom') => Promise<RoflImportResult>
  /** Desktop only (03/12): what « Lancer le replay » can do for each imported game id. */
  replayWatchStatus?: (ids: string[]) => Promise<Record<string, ReplayWatchCode>>
  /** Desktop only (03/12): launches League's replay player on an imported game (asks for the file when needed). */
  replayWatch?: (id: string) => Promise<ReplayWatchCode>
  /** 30/11/2026: the same import from a ReplayBook CSV export (file picked in the main process). Desktop only. */
  importReplaybookCsv?: (gameId: string, queueType: 'soloq' | 'flex' | 'normal' | 'aram' | 'custom') => Promise<RoflImportResult>
  getRecording: (gameId: string) => Promise<{ id: string; gameId: string; filePath: string | null; youtubeUrl: string | null; source: string; createdAt?: string; startOffsetSec?: number | null } | null>
  /** The ids, among `gameIds`, of the games that have a recording (one query). Desktop only: absent on the web. */
  recordingGameIdsWithRecording?: (gameIds: string[]) => Promise<string[]>
  linkRecordingFile: (gameId: string) => Promise<any>
  setYoutubeUrl: (gameId: string, youtubeUrl: string | null) => Promise<any>
  deleteReview: (gameId: string) => Promise<{ success: boolean }>
  deleteRecording: (gameId: string) => Promise<{ success: boolean }>
  unlinkRecording: (gameId: string) => Promise<{ success: boolean }>
  /** Re-runs the orphan-recording Riot lookup. Pass a recording id to
   *  target a single orphan; omit to retry every orphan. */
  backfillOrphanRecordings: (recordingId?: string) => Promise<{ considered: number; linked: number; notFound: number; skipped: number }>
  /** Force-refetch the match + timeline for a game and return diagnostics. */
  refreshGameEvents: (gameId: string, forceRefetch?: boolean) => Promise<{
    events: Array<{ type: string; gameTimeMs: number; label: string; subType?: string; teamId?: number; isPlayer: boolean }>
    diag: {
      reason: 'ok' | 'no-game' | 'no-match-id' | 'no-user' | 'timeline-fetch-failed' | 'match-fetch-failed' | 'player-not-resolved' | 'empty-timeline'
      message?: string
      matchId?: string
      frameCount?: number
      playerResolvedVia?: 'puuid' | 'champion' | 'none'
    }
  }>
  /** Read-through cache for the Lane Phase Comparator report. Cheap on
   *  subsequent calls (persisted on Game.lanePhaseReport). */
  getLanePhase: (gameId: string) => Promise<{ report: LanePhaseReport | null; diag: LanePhaseDiag }>
  /** Bypass every cache and recompute the lane phase report from Riot. */
  refreshLanePhase: (gameId: string) => Promise<{ report: LanePhaseReport | null; diag: LanePhaseDiag }>

  // Mistake Library
  listMistakeTags: (opts?: { includeArchived?: boolean }) => Promise<MistakeTag[]>
  createMistakeTag: (args: { label: string; category: string; icon?: string; color?: string }) => Promise<MistakeTag>
  listMistakesByGame: (gameId: string) => Promise<Mistake[]>
  createMistake: (args: { gameId: string; tagId: string; gameTimeSec: number; videoTimeMs?: number; note?: string; severity?: number; recordingId?: string }) => Promise<Mistake>
  /** `opts` (21/11): the optional « Pourquoi ? » of a correction. */
  deleteMistake: (id: string, opts?: MistakeCorrection) => Promise<{ success: boolean }>
  /** 02/12/2026: the note of a tagged mistake (the mistake kept). Desktop only. */
  clearMistakeNote?: (id: string) => Promise<{ deleted: boolean }>
  /** 02/12/2026: one note of my review (timeline note by its stored index, KPI note, free text). Desktop only. */
  deleteReviewNote?: (gameId: string, target: { kind: 'timeline'; index: number } | { kind: 'kpi'; id: string } | { kind: 'free' }) => Promise<{ deleted: boolean }>
  /** 02/12/2026 « Retranscrire »: a team review's transcript made again, when its recording is on this PC. Desktop only. */
  retranscribeTeamReview?: (reviewId: string, recording: string, language: string) => Promise<{ text: string }>
  /** 21/11: the review's « Erreurs détectées »: the game's auto-detected mistakes. Desktop only. */
  listDetectedMistakes?: (gameId: string) => Promise<DetectedMistake[]>
  /** 29/11, refonte v2 (docs/contracts/refonte-v2-data.md § Or): moments, gold curve, gold lost / won; null = no timeline. Desktop only. */
  /** 02/12: the rank reference of this user, built on the PC from their cached SoloQ lobbies (frozen table under 100 games). Desktop only. */
  /** 02/12: minimap reading of the recordings (electron/main/minimap/minimapReader.ts). */
  minimapStatus?: () => Promise<MinimapReaderStatus>
  minimapBackfill?: () => Promise<MinimapReaderStatus>
  rankReferenceGet?: () => Promise<{ table: import('./rankReferenceCore').RankReferenceTable | null; source: 'local' | 'frozen'; localGames: number; minGames: number; building: boolean }>
  getGameMoments?: (gameId: string) => Promise<import('./microReview/gameMoments').GameMomentsBlock | null>
  /** 30/11, « Moteur nuit » (refonte-v2-data.md § Moteur nuit): timeline figures of the last games, local cache only. Desktop only. */
  engineFiguresGet?: (query?: { queue?: 'soloq' | 'flex' | 'both'; role?: 'TOP' | 'JUNGLE' | 'MIDDLE' | 'BOTTOM' | 'UTILITY' | null; window?: number }) => Promise<import('./engineFiguresCore').EngineFigures>
  /** 05/12: tempo calculator of the last games (desktop, local cache; docs/moteur/RAPPORT_TEMPO_05-12.md). */
  tempoFiguresGet?: (query?: { queue?: 'soloq' | 'flex' | 'both'; window?: number }) => Promise<import('./microReview/tempoFigures').TempoFigures>
  /** 21/11: a wrong detection, deleted and never detected again for this game. Desktop only. */
  dismissDetectedMistake?: (mistakeId: string, opts?: MistakeCorrection) => Promise<{ success: boolean }>
  /** 21/11: « Annuler » a removal or a retag: the mistake comes back as it was (same id). NOT_UNDOABLE: hide the button. Desktop only. */
  undoMistakeCorrection?: (mistakeId: string) => Promise<{ success: boolean }>
  /** 21/11: « Modifier l'erreur »: same time, another tag; it becomes the player's, the old tag is never recreated there. Desktop only. */
  retagMistake?: (mistakeId: string, to: { tagSlug?: string | null; customLabel?: string | null }, opts?: MistakeCorrection) => Promise<{ success: boolean }>
  autoDetectMistakes: (gameId: string) => Promise<{ created: number; skipped: number; reason: string }>
  /** Mistake Lab: tagged occurrences with game result, game time and recording. */
  getMistakeOccurrences: (opts?: { days?: number; role?: string | null; champion?: string | null }) => Promise<import('./mistakeInsights').MistakeOccurrence[]>

  // Micro-review (docs/PLAN_MICRO_REVIEW.md)
  microReviewGet: (gameId: string) => Promise<import('./microReview/types').MicroReviewPayload | null>
  /** « Not a mistake » (DECISIONS 21/11): erases the moment's critical mistake; restore within the « Annuler » window. */
  microReviewDismissMoment?: (input: { gameId: string; momentKey: string; trigger: import('./microReview/anomalyDetector').MomentTrigger; gameTimeSec: number }) => Promise<{ success: boolean; dismissedMistakeIds: string[] }>
  /** `microreview:restore-moment`: « Annuler » / « Restaurer » (NOT_UNDOABLE once it can't be). */
  microReviewRestoreMoment?: (input: { gameId: string; momentKey: string }) => Promise<{ success: boolean }>
  microReviewAnswer: (input: import('./microReview/types').MicroReviewAnswerInput & MicroReviewAnswerExtras) => Promise<import('./microReview/types').MicroReviewAnswerResult>
  /** 21/11: the next key moments, once the first ones are answered. Desktop only. */
  microReviewMoreMoments?: (gameId: string) => Promise<import('./microReview/anomalyDetector').CriticalMoment[]>
  microReviewVerifyObjectives: (gameId: string) => Promise<import('./microReview/types').ObjectiveVerificationPayload | null>
  calibrationStatus: () => Promise<import('./microReview/types').CalibrationStatus | null>
  calibrationSubmit: (family: import('./mistakeInsights').MistakeFamily) => Promise<import('./microReview/types').CalibrationResult>
  microReviewCloudPlayerAnswers: import('./microReview/types').MicroReviewCloudApi['microReviewCloudPlayerAnswers']
  microReviewCloudMyVerdicts: import('./microReview/types').MicroReviewCloudApi['microReviewCloudMyVerdicts']
  microReviewCloudSetVerdict: import('./microReview/types').MicroReviewCloudApi['microReviewCloudSetVerdict']
  teamCodexList: import('./microReview/types').MicroReviewCloudApi['teamCodexList']
  teamCodexAdd: import('./microReview/types').MicroReviewCloudApi['teamCodexAdd']
  teamCodexDelete: import('./microReview/types').MicroReviewCloudApi['teamCodexDelete']
  getMistakeTopTags: (opts?: { days?: number; role?: string | null; champion?: string | null }) => Promise<MistakeTopTagEntry[]>

  // Bookmarks
  listBookmarks: (recordingId: string) => Promise<Bookmark[]>
  createBookmark: (args: { recordingId: string; videoTimeMs: number; label?: string; color?: string }) => Promise<Bookmark>
  deleteBookmark: (id: string) => Promise<{ success: boolean }>
  deleteRecordingById: (recordingId: string) => Promise<{ success: boolean }>
  resetDismissedRecordings: () => Promise<{ success: boolean }>
  listGamesWithRecordings: () => Promise<Array<{
    recordingId: string
    gameId: string
    filePath: string | null
    youtubeUrl: string | null
    source: string
    champion: string
    opponentChampion: string | null
    win: boolean
    /** 11/12: the game's match id (`live_…` = a custom Riot never returned, no result). */
    matchId?: string
    kills: number
    deaths: number
    assists: number
    duration: number
    gameEndAt: string
    hasReview: boolean
    reviewId: string | null
    sessionObjectiveId: string
  }>>
  // Recording — in-app capture
  pickRecordingFolder: () => Promise<string | null>
  getCaptureStatus: () => Promise<{ isRecording: boolean; filePath: string | null; ffmpegAvailable: boolean }>
  /** 10/12: displayId = film that whole display (team replay review) instead of the game window. */
  startCapture: (opts?: { displayId?: string; desktopAudio?: boolean }) => Promise<{ started: boolean; filePath: string | null }>
  // 10/12 team .rofl replays (src/lib/teamRofl.ts)
  teamRoflList?: (sessionId: string) => Promise<import('./teamRofl').SessionRofls>
  teamRoflLaunch?: (sessionGameId: string) => Promise<import('./teamRofl').TeamRoflLaunchCode>
  teamRoflSetAuto?: (on: boolean) => Promise<boolean>
  reviewDisplays?: () => Promise<import('./teamRofl').ReviewDisplay[]>
  reviewCaptureState?: () => Promise<{ recording: boolean; paused: boolean; canPause: boolean }>
  reviewPause?: () => Promise<boolean>
  reviewResume?: () => Promise<boolean>
  reviewIndicator?: (on: boolean, displayId: string | null) => Promise<boolean>
  stopCapture: (gameId?: string) => Promise<{ stopped: boolean; filePath?: string }>
  getRecordingsDir: () => Promise<string>

  // Audio devices — enumerated via native-audio-node (main process)
  listAudioDevices: () => Promise<AudioDevicesSummary>
  openSoundSettings: () => Promise<{ opened: boolean; reason?: 'unsupported-platform' | 'failed'; error?: string }>
  onRecordingStarted: (cb: () => void) => () => void
  onRecordingStopped: (cb: (data: { filePath: string }) => void) => () => void
  onRecordingLinked: (cb: (data: { gameId: string; filePath: string }) => void) => () => void
  onRecordingProcessing: (cb: (data: { gameId?: string; source: 'auto' | 'manual' }) => void) => () => void
  onRecordingReady: (cb: (data: { recordingId: string | null; gameId?: string; filePath: string; durationSec: number }) => void) => () => void
  onRecordingFailed: (cb: (data: { reason: string; filePath?: string }) => void) => () => void
  getGameEvents: (gameId: string) => Promise<GameEvent[]>
  /** R1: draft timestamped notes built from this game's own events + severity-3 mistakes. */
  getPrefilledNotes: (gameId: string) => Promise<Array<{ time: string; note: string; auto: true }>>

  // Team management
  /** Web only (E14): scopes the group-less listTeams/addTeamMember/... IPC
   *  surface below to one group, since the web Team page is group-scoped
   *  and desktop has nothing equivalent to call this with. No-op on
   *  desktop — never called there. */
  teamSetActiveGroup?: (groupId: string | null) => void
  listTeams: (opts?: { isOpponent?: boolean; groupId?: string; includeUnassigned?: boolean }) => Promise<Team[]>
  createTeam: (data: { name: string; tag?: string; logo?: string; notes?: string; isOpponent?: boolean; groupId?: string }) => Promise<Team>
  /** Makes the team the roster of a cloud group (null unlinks); the group's previous team is released. */
  linkTeamToGroup: (teamId: string, groupId: string | null) => Promise<Team>
  deleteTeam: (id: string) => Promise<{ ok: true }>
  addTeamMember: (teamId: string, data: { displayName: string; ign?: string; tagLine?: string; region?: string; role: string; puuid?: string }) => Promise<TeamMember>
  updateTeamMember: (memberId: string, data: Partial<{ displayName: string; ign: string | null; tagLine: string | null; region: string | null; role: string; puuid: string | null; previousRiotId: string | null }>) => Promise<TeamMember>
  removeTeamMember: (memberId: string) => Promise<{ ok: true }>
  dedupeTeamMembers: (teamId: string) => Promise<{ removed: number }>
  computeTeamSynergyStats: (
    teamId: string,
    opts?: { matchesPerMember?: number; minTogether?: number },
  ) => Promise<TeamSynergyStats>
  importCustomGameCsv: (
    teamId: string,
    opts?: {
      csvContent?: string; filename?: string; forceType?: 'scrim' | 'tournament'
      /** A .rofl replay: its first 64 bytes, its last ≤ 4 MB + 4 bytes, its size and last-modified time. */
      rofl?: { head: Uint8Array; tail: Uint8Array; size: number; lastModified?: number }
    },
  ) => Promise<
    | { canceled: true }
    | { canceled: false; warning: 'filename-missing-type'; filename: string }
    | { canceled: false; duplicate: true; existingId: string; filename: string; teamSessionFilled: number }
    | { canceled: false; gameId: string; gameType: 'scrim' | 'tournament'; participants: number; filename: string; win: boolean | null; teamSessionFilled: number }
  >
  listCustomGames: (teamId: string, gameType?: 'scrim' | 'tournament') => Promise<CustomGame[]>
  deleteCustomGame: (id: string) => Promise<{ ok: true }>
  computeCustomStats: (teamId: string, gameType: 'scrim' | 'tournament' | 'all') => Promise<TeamSynergyStats>
  computeCombinedStats: (teamId: string, opts?: { minTogether?: number }) => Promise<TeamSynergyStats>
  /** Lot 13 (docs/contracts/lot13-stats-collectives.md): one source and one period, previous window, 8 weeks, references. */
  computeCollectiveStats?: (teamId: string, opts: import('./collectiveStatsCore').CollectiveStatsOptions) => Promise<import('./collectiveStatsCore').CollectiveStats>
  onCollectiveStatsProgress?: (callback: (p: { teamId: string; done: number; total: number }) => void) => () => void
  /** « Bilan des sessions » (docs/contracts/bilan-sessions.md): every team session sheet of the group, averaged. */
  computeSessionsReview?: (groupId: string, opts: import('./sessionsReviewCore').SessionsReviewOptions) => Promise<import('./sessionsReviewCore').SessionsReview>
  onSessionsReviewProgress?: (callback: (p: { groupId: string; done: number; total: number }) => void) => () => void
  listChampionPool: (memberId: string) => Promise<ChampionPoolEntry[]>
  upsertChampionPool: (memberId: string, championKey: string, role: string, data: Partial<{ tier: string; notes: string | null; playRate: number | null; winRate: number | null; masteryPoints: number | null; kda: number | null }>) => Promise<ChampionPoolEntry>
  removeChampionPoolEntry: (entryId: string) => Promise<{ ok: true }>
  scoutMember: (
    memberId: string,
    count?: number,
    opts?: { roleOnly?: boolean; scoutId?: string; light?: boolean },
  ) => Promise<{ upserted: number; totalMatches?: number; sameRoleCount?: number }>
  /**
   * Progressive scout of several members (docs/contracts/scouting-progressive.md): masteries first, one download list for
   * the whole team, most recent games first. Progress arrives through onScoutProgress; the promise resolves at the end.
   * Optional: absent on older builds (fall back to scoutMember member by member).
   */
  scoutTeam?: (memberIds: string[], opts?: { count?: number; roleOnly?: boolean; scoutId?: string; light?: boolean }) => Promise<import('./scoutEngine').ScoutTeamResult>
  scoutCancel?: (scoutId: string) => Promise<{ ok: true; found: boolean }>
  /** 10/12: stops a long refresh in the main process (`collective:<teamId>`, `review:<groupId>`). */
  cancelWork?: (key: string) => Promise<{ ok: true; found: boolean }>
  onScoutProgress?: (callback: (event: import('./scoutEngine').ScoutEvent) => void) => () => void
  /** Beta.2 audit: the roles the staff added by hand in Champion Pool (synced preference; desktop only). */
  poolRolesGet?: () => Promise<Record<string, string[]>>
  poolRolesSet?: (memberId: string, lanes: string[]) => Promise<Record<string, string[]>>
  /** 11/12: the same roles shared with the group's staff (migration 20261211130000); null while it is not applied. */
  groupPoolRolesGet?: (groupId: string) => Promise<Record<string, string[]> | null>
  /** Staff only (NOT_STAFF otherwise). */
  groupPoolRolesSet?: (groupId: string, ids: { puuid?: string | null; ign?: string | null; tagLine?: string | null }, lanes: string[]) => Promise<boolean>
  autoFillPool: (
    memberId: string,
    /** roles (11/12): the roles the staff added by hand (Champion Pool), kept besides the main and team-game roles. */
    opts?: { matchCount?: number; masteryCount?: number; overwriteTiers?: boolean; roleOnly?: boolean; roles?: string[] },
  ) => Promise<{ upserted: number; matchesUsed: number; masteriesUsed: number }>
  /**
   * #46 point 2: a Lobby card's first champions within seconds, from the player's champion masteries only (1 Riot
   * call, interactive priority), when their local pool is still empty. 0 when the pool was not empty. Call it
   * first, then autoFillPool as before for the full pool. Optional: absent on older builds.
   */
  teamCardChampions?: (memberId: string) => Promise<{ upserted: number }>
  /** Solo/Duo and Flex rank of each roster member (Riot league-v4, cached 5 min; force skips the cache). Desktop only. */
  teamMemberRanks?: (teamId: string, opts?: { force?: boolean }) => Promise<import('./rankCore').MemberRankResult[]>
  /** The active user's own Solo/Duo and Flex rank (same read and cache as the roster). Desktop only. */
  myRank?: (opts?: { force?: boolean }) => Promise<import('./rankCore').MemberRankResult | null>
  /** MVP and Grinder holders of a local team, their streaks and totals, and this week's race. Reads Riot first
   *  (bounded wait) when the team's data is over 30 minutes old, else answers from the local database.
   *  Desktop only: the web app has no implementation. */
  teamWeeklyAwards?: (teamId: string) => Promise<WeeklyAwards>
  /** 05/12: the local game of a Riot match id (a POV request's link), null when it is not on this PC. Desktop only. */
  /** 05/12: the solo session and the team sessions a recorded game belongs to, with its game number. Desktop only. */
  recordingSessionContext?: (gameId: string) => Promise<import('./recordingSessionContext').RecordingSessionContext>
  findGameByMatch?: (matchId: string) => Promise<{ gameId: string; recordingId: string | null; hasVideo: boolean; onYoutube: boolean } | null>
  /** 05/12: the awards the signed-in player won last week whose card the Discord bot still waits for (null: nothing
   *  to draw). Desktop only. */
  teamAwardCardPending?: (teamId: string) => Promise<{ weekKey: string; cards: Array<{ puuid: string; kinds: AwardKind[] }> } | null>
  /** 05/12: renders the card's markup off screen and stores the PNG for the bot. Desktop only. */
  teamAwardCardUpload?: (req: { teamId: string; puuid: string; markup: string; css: string; height?: number }) => Promise<{ ok: boolean }>
  /** Renders a looking-for-team announcement at its format's size and copies it; `save` also asks where to save
   *  the PNG (filePath null when cancelled). Desktop only: the web app has no export. */
  lftExportPng?: (req: { markup: string; css: string; width: number; height: number; fileName: string; action: 'save' | 'copy' }) =>
    Promise<{ copied: true; filePath: string | null }>
  /** Recordings retention (electron/main/videoRetentionCore.ts has the rules). Desktop only. */
  videoRetentionGet?: () => Promise<{ settings: VideoRetentionSettings; plan: VideoPurgePlan; status: VideoRetentionStatus }>
  /** What a setting would delete now, without saving it (shown before the first confirmation). */
  videoRetentionPreview?: (settings: { maxAgeDays?: number | null; maxTotalGb?: number | null }) => Promise<VideoPurgePlan>
  /** Saves the setting; `confirm: true` is the player's yes to the first purge, which then runs at once. */
  videoRetentionSet?: (settings: { enabled?: boolean; maxAgeDays?: number | null; maxTotalGb?: number | null }, confirm?: boolean) =>
    Promise<{ settings: VideoRetentionSettings; removed: number; freedBytes: number; status: VideoRetentionStatus }>

  listDrafts: () => Promise<DraftPrep[]>
  createDraft: (data: { name: string; vsTeamId?: string | null; bluePicks?: string[][] | string[]; blueBans?: string[][] | string[]; redPicks?: string[][] | string[]; redBans?: string[][] | string[]; myTeamSide?: 'blue' | 'red'; notes?: string }) => Promise<DraftPrep>
  updateDraft: (id: string, data: Partial<{ name: string; vsTeamId: string | null; bluePicks: string[][] | string[]; blueBans: string[][] | string[]; redPicks: string[][] | string[]; redBans: string[][] | string[]; myTeamSide: 'blue' | 'red'; notes: string | null }>) => Promise<DraftPrep>
  deleteDraft: (id: string) => Promise<{ ok: true }>
  duplicateDraft: (id: string) => Promise<DraftPrep>

  // External reviews
  fetchExternalPlayerHistory: (gameName: string, tagLine: string, region: string, count?: number) => Promise<any[]>
  createExternalReview: (data: {
    title: string
    objectiveId?: string
    objectiveIds?: string
    selectedKpiIds?: string
    filePath?: string
    playerName?: string
    matchData?: string
    youtubeUrl?: string
  }) => Promise<any>
  getExternalReview: (id: string) => Promise<any>
  saveExternalReview: (id: string, data: { timelineNotes?: string; freeText?: string; filePath?: string; kpiScores?: string; youtubeUrl?: string }) => Promise<any>
  listExternalReviews: () => Promise<any[]>
  pickExternalReviewFile: () => Promise<string | null>
  deleteExternalReview: (id: string) => Promise<{ success: boolean }>

  // Clips
  createClip: (opts: { recordingId: string; startMs: number; endMs: number; title?: string; linkedNoteText?: string }) => Promise<{ id: string }>
  exportClip: (opts: { recordingId: string; startMs: number; endMs: number; title?: string; linkedNoteText?: string }) =>
    Promise<{ id: string; filePath: string; thumbnailPath: string | null; title: string | null; startMs: number; endMs: number; fileSize: number; revealedInFolder: boolean }>
  /** J (FE-3): the Clip fields the screens read, plus the file size in bytes. A clip's youtubeUrl / tempShareUrl
   *  are not part of it (removed with E15-B, no screen shows them). */
  listClips: (recordingId: string) => Promise<Array<{
    id: string; recordingId: string; filePath: string; thumbnailPath: string | null; title: string | null
    startMs: number; endMs: number; linkedNoteText: string | null; createdAt: string; fileSize: number
  }>>
  listAllClips: () => Promise<Array<{ clipId: string; recordingId: string; filePath: string | null; thumbnailPath: string | null; title: string | null; startMs: number; endMs: number; createdAt: string; fileSize: number; champion: string | null; opponentChampion: string | null; win: boolean; duration: number }>>
  deleteClip: (clipId: string) => Promise<{ success: boolean }>

  // Sharing (files + temp upload)
  sendToDiscord: (embeds: object[], webhookUrl: string) => Promise<{ success: boolean }>
  sendFileToDiscord: (filePath: string, webhookUrl: string, caption?: string) => Promise<{ success: boolean }>
  uploadToTemp: (filePath: string, expiryHours: number) => Promise<{ url: string; expiresAt: string }>
  copyReviewText: (text: string) => Promise<void>
  listWebhooks: () => Promise<DiscordWebhook[]>
  addWebhook: (name: string, url: string) => Promise<DiscordWebhook>
  renameWebhook: (id: string, name: string) => Promise<{ success: boolean }>
  deleteWebhook: (id: string) => Promise<{ success: boolean }>

  // YouTube OAuth + upload
  /** Resolves once the browser consent is done (J, FE-3: the main process returns the connection, not a URL). */
  youtubeAuthStart: () => Promise<{ connected: boolean; channelName: string }>
  /** `available`: false in the installed app or without OAuth credentials (option A, 19/11/2026): hide upload. */
  youtubeGetStatus: () => Promise<{ connected: boolean; channelName: string | null; available?: boolean }>
  youtubeDisconnect: () => Promise<{ success: boolean }>
  /**
   * 21/11: a saved clip to YouTube (unlisted by the screens); a second share returns the same link (`reused`).
   * Errors: YOUTUBE_UNAVAILABLE (this build can't), NOT_AUTHENTICATED, AUTH_EXPIRED, QUOTA_EXCEEDED, … Desktop only.
   */
  youtubeUploadClip?: (clipId: string, opts?: { visibility?: 'public' | 'unlisted' | 'private' }) => Promise<{ videoId: string; url: string; reused: boolean }>
  /** 21/11 « Upload YouTube automatique »: Back-end's queue (recordings and clips going up on their own). Desktop only. */
  youtubeQueueList?: () => Promise<import('./youtubeQueue').YoutubeQueueItem[]>
  /** Retries one entry (its id « kind:targetId »); a paused queue (auth) resumes. */
  youtubeQueueRetry?: (queueId: string) => Promise<{ success: boolean }>
  /** The whole list, pushed on every change. */
  onYoutubeQueueChanged?: (cb: (items: unknown[]) => void) => () => void
  /** Resolves when the upload is done (progress comes through onYoutubeUploadProgress). */
  youtubeUpload: (opts: { filePath: string; title: string; description?: string; visibility?: string }) => Promise<{ videoId: string; url: string }>
  onYoutubeUploadProgress: (cb: (data: { jobId: string; percent: number; bytesPerSec?: number | null }) => void) => () => void

  /** Local Whisper transcription (Phase 5, Planning rework). Desktop-only —
   *  the model (ONNX Runtime) runs in the Electron main process. */
  transcriptionRun: (filePath: string, language: string) => Promise<{ text: string }>
  /** 02/12/2026: the model download (first use), then the speech segments done. Desktop only. */
  onTranscriptionProgress?: (cb: (p: { phase: 'download'; loadedMb: number; totalMb: number } | { phase: 'transcribe'; done: number; total: number }) => void) => () => void

  getCoachingPatterns: () => Promise<CoachingPatterns | null>

  getAssistantReport: (moment: AssistantMoment, gameId?: string | null) => Promise<AssistantReport | null>
  sendAssistantFeedback: (insightKey: string, ruleId: string, moment: AssistantMoment, vote: 1 | -1 | 0) => Promise<{ ok: boolean }>
  coachExperiments: () => Promise<CoachExperimentState | null>
  coachStartExperiment: (problemId: string, tagSlug: string | null, ruleId: string | null) => Promise<CoachExperiment>
  /** Starts the measurable experiment for one mistake tag (Mistake Lab). */
  coachStartTagExperiment: (tagSlug: string) => Promise<CoachExperiment>
  coachAbandonExperiment: (experimentId: string) => Promise<{ ok: boolean }>
  coachObjectiveCheck: (gameId: string) => Promise<CoachObjectiveCheck | null>
  /** R4/R5: which unreviewed game to review first, and the backlog size. */
  reviewPriorityGame: () => Promise<{ gameId: string; reason: 'close_loss' | 'severe_mistakes' | 'deviation' | 'recency'; backlogCount: number } | null>
  /** P1: fundamentals whose measured performance has clearly shifted since the last self-rating. */
  coachReassessmentCheck: () => Promise<{ gaps: Array<{ fundamentalId: string; metric: string; selfScore: number; z: number }> } | null>
  /** Lot 5: pre-fills the next self-assessment from recent stats (empty on first-ever assessment). */
  coachSuggestedScores: () => Promise<Array<{ fundamentalId: string; metric: string; score: number; previousScore: number; z: number }>>
  /** Lot 5: minimal game info ("Why?" evidence list), in the order requested. */
  coachGamesByIds: (gameIds: string[]) => Promise<Array<{ id: string; champion: string; win: boolean; matchId?: string; duration?: number; endedAt: number; reviewed: boolean }>>
}

export interface DetailedGameStats {
  laning: {
    gold15: number | null
    xp15: number | null
    xpPerMin15: number | null
    cs15: number | null
    damage15: number | null
    damagePerMin15: number | null
    goldDiff15: number | null
    xpDiff15: number | null
    csDiff15: number | null
    damageDiff15: number | null
    turretPlates15: number | null
    firstBloodParticipation: boolean
  }
  economy: {
    xp: number | null
    xpPerMin: number | null
    goldPerMin: number
    csPerMin: string
    teamGoldPercent: number
    laneCS: number
    jungleCS: number
    maxCsAdvantage: number | null
  }
  combat: {
    killParticipation: number
    damagePerMin: number
    teamDamagePercent: number
    damagePerGold: number
    soloKills: number | null
    damageTaken: number
    damageMitigated: number
    damageTakenPercent: number
    /** Heals + shields on teammates per minute. */
    healShieldPerMin?: number
    /** Damage absorbed (Riot damageSelfMitigated) per minute. */
    damageMitigatedPerMin?: number
    /** Crowd-control score (Riot timeCCingOthers) per minute. */
    ccPerMin?: number
  }
  objectives: {
    damageToEpicMonsters: number
    teamEpicMonsterDmgPercent: number
    damageToBuildings: number
    teamBuildingDamagePercent: number
    objectivesStolen: number
    firstTowerParticipation: boolean
    turretPlates: number
    inhibitorTakedowns: number
  }
  vision: {
    visionScorePerMin: number
    controlWardsPurchased: number
    wardsPlaced: number
    wardsDestroyed: number
    stealthWardsPlaced: number | null
    visionScoreAdvantage: number | null
  }
  behavioral: {
    skillshotsDodged: number | null
    killsNearEnemyTurret: number | null
    outnumberedKills: number | null
    takedownsInEnemyJungle: number | null
  }
  meta: {
    /** Imported from a .rofl replay: scoreboard only, no timeline (the back end sets it). */
    partialReplay?: boolean
    champion: string
    role: string
    win: boolean
    kills: number
    deaths: number
    assists: number
    cs: number
    visionScore: number
    duration: number
    gameEndAt: number
    matchId: string
    opponentChampion: string | null
    accountName?: string
  }
  opponent: {
    champion: string
    kills: number
    deaths: number
    assists: number
    cs: number
    laneCS: number
    jungleCS: number
    visionScore: number
    totalDamage: number
    damagePerMin: number
    goldEarned: number
    goldPerMin: number
    csPerMin: number
    visionScorePerMin: number
    wardsPlaced: number
    wardsDestroyed: number
    controlWardsPurchased: number
    stealthWardsPlaced: number | null
    damageTaken: number
    damageMitigated: number
    damagePerGold: number
    killParticipation: number
    epicMonsterDamage: number
    damageToBuildings: number
    objectivesStolen: number
    inhibitorTakedowns: number
    turretPlates: number
    firstTowerParticipation: boolean
    firstBloodParticipation: boolean
    soloKills: number | null
    skillshotsDodged: number | null
    killsNearEnemyTurret: number | null
    outnumberedKills: number | null
    takedownsInEnemyJungle: number | null
    gold15: number | null
    xp15: number | null
    xpPerMin15: number | null
    cs15: number | null
    damage15: number | null
    damagePerMin15: number | null
    turretPlates15: number | null
  } | null
}

export interface DiscordWebhook {
  id: string
  name: string
  url: string
  createdAt: string
}

export interface AudioDeviceInfo {
  id: string
  name: string
  manufacturer: string | null
  isDefault: boolean
  sampleRate: number
  channelCount: number
}

export interface AudioDevicesSummary {
  inputs: AudioDeviceInfo[]
  outputs: AudioDeviceInfo[]
  defaultInputId: string | null
  defaultOutputId: string | null
  defaultInputName: string | null
  defaultOutputName: string | null
}

export interface CoachingWeakKpi {
  kpiId: string
  avgScore: number
  sessionCount: number
  objectiveId: string
}

export interface CoachingPatterns {
  weakKpis: CoachingWeakKpi[]
  reviewCompletionRate: number
  mostRepeatedObjective: { objectiveId: string; count: number } | null
  recentObjectiveIds: string[]
  totalSessionsAnalyzed: number
  highDeathsWarning: boolean
  avgDeathsRecent: number | null
}

export interface ReviewBiasSignal {
  objectiveId: string
  ruleId: string
  severity: 'warning'
  evidence: Record<string, number>
}


declare global {
  interface Window {
    api: AscendAPI
  }
}
