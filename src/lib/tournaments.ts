/**
 * Lot 26 (04/12/2026, DECISIONS « Lot 26, les 12 points tranchés », docs/notes/RAPPORT_TOURNOIS_04-12.md): tournaments
 * and trophy rooms, the contract shared by the desktop (electron/main/ipc/tournaments.ipc.ts) and the web
 * (web/src/tournamentsWeb.ts). Server: supabase/migrations/20261204170000_tournaments.sql (written through RPCs only).
 * The bracket engine is src/lib/bracketCore.ts; the stage stored on a match maps to it (tournamentsCore.stageOfMatch).
 *
 * Tournois v2 (05/12, DECISIONS « Tournois v2 », migration 20261206000000_tournaments_v2): a tournament can be a draft
 * (name, dates and kind only: format null, no reminder), with a real team count (odd allowed, the bracket's size and
 * byes derived), a format per phase (boByPhase) and an import source (the seam of the external-bracket import, not
 * fetched yet). Before that migration a draft is saved with the Lot 26 defaults (tournamentsCore.saveTournament).
 *
 * Errors thrown (Error.message): FORBIDDEN, NOT_FOUND, INVALID, DUPLICATE, LIMIT (100 series / 300 tournaments a group,
 * 128 teams / 128 matches a tournament). Every read answers null (or []) while the
 * server has not the tables yet (migration not applied).
 */
import type { BestOf, BoByPhase, Stage } from './bracketCore'
import type { GroupLogoImage } from './collab'

export type TournamentKind = 'regular' | 'oneshot'
export type TournamentFormat = 'single_elim' | 'double_elim' | 'pools_single' | 'pools_double' | 'league'
export type TournamentStatus = 'planned' | 'ongoing' | 'finished' | 'cancelled'
export type MatchResult = 'win' | 'loss' | 'forfeit_win' | 'forfeit_loss'
export type ResultSource = 'computed' | 'session_lead' | 'manager'
export type TeamPlayerRole = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT' | 'SUB'

/** A saved tournament name (P12: a name and a color; a logo only when the staff has one). */
export interface TournamentSeries {
  id: string
  groupId: string
  name: string
  /** « #RRGGBB »: tints the trophy. */
  color: string
  /** In the group-logos bucket: « <group>/tournaments/<uuid>.webp » (tournamentLogoUrl builds its address). */
  logoPath: string | null
}

export interface Tournament {
  id: string
  groupId: string
  seriesId: string | null
  name: string
  color: string
  logoPath: string | null
  kind: TournamentKind
  /** null: a draft, the format is still « à compléter ». */
  format: TournamentFormat | null
  /** The bracket's slots (2 … 128, a power of 2); null for a league or a draft. */
  bracketSize: number | null
  /** The real teams of the bracket (with pools: the teams qualified for it), odd allowed; null when not given yet. */
  teamCount: number | null
  /** One format per phase (pool, bracket, semi, final, grand_final, third_place); null: defaultBo everywhere. */
  boByPhase: BoByPhase | null
  /** Where the bracket would be read from (Toornament …): stored only, nothing fetches it yet. */
  importSource: TournamentImportSource | null
  grandFinalReset: boolean
  thirdPlaceMatch: boolean
  startsOn: string
  endsOn: string
  /** Regular tournament: games a week, the reminder's day (1 = Monday … 7) and hour (0–23, Europe/Paris); null until set. */
  gamesPerWeek: number | null
  defaultBo: BestOf
  reminderWeekday: number | null
  reminderHour: number | null
  status: TournamentStatus
  finalPlaceFrom: number | null
  finalPlaceTo: number | null
  finishedAt: string | null
}

/** The external bracket a tournament comes from (the import waits for the user's answers: no fetch code). */
export interface TournamentImportSource {
  provider: 'toornament' | 'leamateur' | 'other'
  /** https only. */
  url?: string | null
  externalId?: string | null
}

export interface TournamentTeamPlayer { riotId: string; role: TeamPlayerRole }

export interface TournamentTeam {
  id: string
  tournamentId: string
  name: string
  opponentKey: string | null
  opggUrl: string | null
  players: TournamentTeamPlayer[]
  poolName: string | null
  seed: number | null
}

export interface TournamentMatch {
  id: string
  tournamentId: string
  /** The « Tournoi » slot of the Planning (null: not placed yet, or « organiser plus tard »). */
  calendarEventId: string | null
  /** The bracket engine's stage; null when not set yet. */
  stage: Stage | null
  opponentTeamId: string | null
  bo: BestOf
  /** The date of a match with no slot (typed afterwards); a match with a slot reads its slot's start. */
  playedAt: string | null
  ourScore: number | null
  theirScore: number | null
  result: MatchResult | null
  resultSource: ResultSource | null
  resultSetBy: string | null
  askedLeadAt: string | null
  askedManagerAt: string | null
}

/**
 * Another teams' match (DECISIONS 04/12 « Lot 26, maquette : précisions »): an optional entry of the manager, only to
 * draw the full bracket. Nothing is computed from it: our path gives the final place (or it is typed).
 */
export interface TournamentOtherMatch {
  id: string
  tournamentId: string
  stage: Stage | null
  teamAId: string | null
  teamBId: string | null
  scoreA: number | null
  scoreB: number | null
  playedAt: string | null
}

export interface TournamentWeek { tournamentId: string; weekKey: string; state: 'reminded' | 'skipped' | 'scheduled' }

/** A player's games in a tournament (opacity = gamesPlayed / gamesTotal), and at its end the snapshot (P8). */
export interface TournamentPlayerRecord {
  tournamentId: string | null
  userId: string | null
  guestId: string | null
  displayName: string | null
  gamesPlayed: number
  gamesTotal: number
  placeFrom: number | null
  placeTo: number | null
}

/** Everything a group's tournament screens read, in one call. */
export interface TournamentBundle {
  series: TournamentSeries[]
  tournaments: Tournament[]
  teams: TournamentTeam[]
  matches: TournamentMatch[]
  /** The other teams' matches (optional). */
  otherMatches: TournamentOtherMatch[]
  weeks: TournamentWeek[]
  records: TournamentPlayerRecord[]
}

/** A trophy of a player's trophy room (get_player_trophies): finished tournaments only. */
export interface PlayerTrophy {
  tournamentName: string
  kind: TournamentKind
  color: string
  logoPath: string | null
  groupName: string | null
  placeFrom: number
  placeTo: number
  finishedOn: string
  gamesPlayed: number
  gamesTotal: number
}

export interface TournamentSeriesInput { name: string; color: string; logoPath?: string | null }

export interface TournamentInput {
  seriesId?: string | null
  /** Left out with a series: the series' name, color and logo. */
  name?: string | null
  color?: string | null
  logoPath?: string | null
  kind: TournamentKind
  /** null / left out: a draft. */
  format?: TournamentFormat | null
  /** Before v2 only (the server derives it from teamCount). */
  bracketSize?: number | null
  teamCount?: number | null
  boByPhase?: BoByPhase | null
  importSource?: TournamentImportSource | null
  grandFinalReset?: boolean
  thirdPlaceMatch?: boolean
  startsOn: string
  endsOn: string
  gamesPerWeek?: number | null
  defaultBo?: BestOf
  reminderWeekday?: number | null
  reminderHour?: number | null
  /** 'finished' goes through tournamentFinish. */
  status?: 'planned' | 'ongoing' | 'cancelled'
}

export interface TournamentTeamInput {
  name: string
  opponentKey?: string | null
  opggUrl?: string | null
  players: TournamentTeamPlayer[]
  poolName?: string | null
  seed?: number | null
}

export interface TournamentMatchInput {
  calendarEventId?: string | null
  stage?: Stage | null
  opponentTeamId?: string | null
  bo?: BestOf
  /** ISO date-time, for a match with no slot. */
  playedAt?: string | null
}

export interface TournamentOtherMatchInput {
  stage?: Stage | null
  teamAId?: string | null
  teamBId?: string | null
  scoreA?: number | null
  scoreB?: number | null
  playedAt?: string | null
}

export interface TournamentsApi {
  /** The group's tournaments; null while the server has not the tables. */
  tournamentsList: (groupId: string) => Promise<TournamentBundle | null>
  tournamentSaveSeries: (groupId: string, seriesId: string | null, input: TournamentSeriesInput) => Promise<string>
  tournamentDeleteSeries: (seriesId: string) => Promise<void>
  /**
   * A tournament's logo (P12, only when the staff has one): uploaded to the group-logos bucket, under
   * « <group>/tournaments/<uuid>.<ext> » (a 256 px WebP, like collabSetGroupLogo; 512 KB at most). Returns the path to
   * put in TournamentSeriesInput / TournamentInput.logoPath. The group's folder is written by its management
   * (can_edit_calendar). Errors: INVALID (empty or too large), FORBIDDEN.
   */
  tournamentUploadLogo: (groupId: string, image: GroupLogoImage) => Promise<string>
  tournamentSave: (groupId: string, tournamentId: string | null, input: TournamentInput) => Promise<string>
  /** Counter-audit N19: whether the server keeps the Tournois v2 fields (migration 20261206000000). Optional: true when absent. */
  tournamentsServerV2?: () => Promise<boolean>
  tournamentDelete: (tournamentId: string) => Promise<void>
  /** P9: the reminder's day (1–7) and hour (0–23, Paris), set by the referent manager (and the tournament's managers). */
  tournamentSetReminder: (tournamentId: string, weekday: number, hour: number) => Promise<void>
  tournamentSaveTeam: (tournamentId: string, teamId: string | null, input: TournamentTeamInput) => Promise<string>
  tournamentDeleteTeam: (teamId: string) => Promise<void>
  tournamentSaveMatch: (tournamentId: string, matchId: string | null, input: TournamentMatchInput) => Promise<string>
  tournamentDeleteMatch: (matchId: string) => Promise<void>
  /** The other teams' matches (optional, the manager's entry; 512 a tournament). */
  tournamentSaveOtherMatch: (tournamentId: string, matchId: string | null, input: TournamentOtherMatchInput) => Promise<string>
  tournamentDeleteOtherMatch: (matchId: string) => Promise<void>
  /** The managers at any time (null clears); the session's responsible while the result is unknown. */
  tournamentSetResult: (matchId: string, result: MatchResult | null, ourScore?: number | null, theirScore?: number | null) => Promise<void>
  /** « Recalculer »: from the session's custom games; applied when determined and still unknown. */
  tournamentComputeResult: (matchId: string) => Promise<{ wins: number; losses: number; state: 'win' | 'loss' | 'undetermined' | 'ambiguous' }>
  /** « Non » to the weekly reminder (weekKey: the Monday, YYYY-MM-DD; this week when left out). */
  tournamentSkipWeek: (tournamentId: string, weekKey?: string | null) => Promise<void>
  /** The end: the final place (placeTo for a shared place, « Top 5-6 »). Called again, it corrects it. */
  tournamentFinish: (tournamentId: string, placeFrom: number, placeTo?: number | null) => Promise<void>
  /**
   * Tournois v2 phase 2: one read of the external-bracket import, through the Worker's /bracket route (path after
   * /bracket, e.g. /leamateur/team/12; range: a Toornament page). bracketImportCore.fetchImport reads a whole tournament
   * with it. Errors: LOGIN_REQUIRED, NOT_CONFIGURED, NOT_FOUND, IMPORT_RATE_LIMITED, IMPORT_FAILED.
   */
  tournamentImportGet: (path: string, range?: string | null) => Promise<{ data: unknown; contentRange: string | null }>
  /**
   * 06/12 (desktop only): the bracket the browser extension sent through an ascend:// link (validated in main), taken
   * once; null when none (or older than 10 minutes). onBracketImport tells the screen one arrived.
   */
  bracketImportTake?: () => Promise<import('./bracketDeepLinkCore').BracketPayload | null>
  onBracketImport?: (callback: () => void) => () => void
  /** A player's trophy room (P11): FORBIDDEN when it is private to them and their groups. [] before the migration. */
  trophiesOf: (userId: string) => Promise<PlayerTrophy[]>
  /** P11: my trophy room public to every signed-in user, or not. Returns the stored value. */
  trophiesSetPublic: (isPublic: boolean) => Promise<boolean>
  /** My trophy-room setting (false by default, and before the migration). */
  trophiesGetPublic: () => Promise<boolean>
}
