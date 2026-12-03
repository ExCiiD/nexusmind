import type { ReplayWatchCode } from './ipc'

/**
 * 03/12/2026 · session sheets of outside games (.rofl of pros or amateur tournaments), desktop only
 * (electron/main/externalRofl.ts). docs/prod/RAPPORT_ROFL_EXTERIEURS_03-12.md. End-of-game data only: the sheet's
 * timeline blocks are empty (no prio, isolated deaths, fight conversion, setup, gold diffs at 10/15, firsts).
 */
export interface ExternalImportResult {
  seriesId: string | null
  added: number
  skipped: Array<{ file: string; reason: 'not-a-replay' | 'old-season' | 'duplicate' | 'too-many' }>
}
export interface ExternalSeriesSummary { id: string; name: string; games: number; createdAt: string }
export interface ExternalPlayer {
  puuid: null
  riotIdGameName: string | null
  riotIdTagline: string | null
  championName: string
  teamId: 100 | 200
  win: boolean
  teamPosition: string
  individualPosition: string
  stats: Record<string, number>
}
export interface ExternalSeriesView {
  id: string
  name: string
  /** The followed team's players, « name#tag » folded (lower case, no spaces). */
  followedRiotIds: string[]
  /** videoRecordingId (03/12): the video kept from this game's replay (« Garder en vidéo »), else null. */
  games: Array<{ id: string; position: number; matchId: string | null; gameVersion: string; gameLengthMs: number; fileDate: string | null; ourTeamId: 100 | 200 | null; players: ExternalPlayer[]; videoRecordingId?: string | null }>
  /**
   * The engine's builders on these games (SessionCollective, PlayerSessionStats): read with their own types.
   * `opponent` (03/12): the same sheet for the other side of each game (Riot IDs of the opponents; a game whose
   * followed side is unknown is left out).
   */
  sheet: { team: unknown; players: unknown[]; opponent: { team: unknown; players: unknown[] } }
  /** When the series was created (ISO): « importée le … ». */
  createdAt: string
}

/** 03/12 · what the PDF holds (v2/47-scouting-6-pdf). */
export interface ExternalPdfOptions {
  followed: boolean
  opponent: boolean
  /** Page 2: each game's scoreboard. */
  perGame: boolean
  /** The champions played, by name (the PDF loads no image). */
  champions: boolean
  /** 'theme': white page, darkened gold; 'mono': black and white. */
  colors: 'theme' | 'mono'
}

/** 03/12 · most files one drop may bring; more are reported « too-many ». */
export const MAX_DROPPED_FILES = 7

/** window.api, desktop only (absent on the web). Errors: 'INVALID'. */
export interface ExternalRoflApi {
  /** Opens the file dialog (several .rofl); a new series when seriesId is null (named seriesName). */
  externalImport?: (seriesId: string | null, seriesName?: string | null) => Promise<ExternalImportResult | { canceled: true }>
  externalList?: () => Promise<ExternalSeriesSummary[]>
  externalGet?: (seriesId: string) => Promise<ExternalSeriesView | null>
  externalRename?: (seriesId: string, name: string) => Promise<void>
  /** Every game of the series in its new order (G1 first). */
  externalReorder?: (seriesId: string, gameIds: string[]) => Promise<void>
  /** Corrects the followed team (its players' « name#tag »); every game's side is recomputed. */
  externalSetFollowed?: (seriesId: string, riotIds: string[]) => Promise<void>
  /** The followed team's side in one game, when it was not recognised. */
  externalSetSide?: (gameId: string, side: 100 | 200 | null) => Promise<void>
  externalDeleteGame?: (gameId: string) => Promise<void>
  externalDelete?: (seriesId: string) => Promise<void>
  /** « Lancer le replay »: the original file if still identical, else the file dialog. */
  externalWatch?: (gameId: string) => Promise<ReplayWatchCode>
  externalExportCsv?: (seriesId: string) => Promise<'ok' | 'canceled' | 'not-found'>
  /** opts absent: everything, theme colours. */
  externalExportPdf?: (seriesId: string, opts?: ExternalPdfOptions) => Promise<'ok' | 'canceled' | 'not-found'>
  /** The path of a File dropped from the explorer ('' when it has none: not a file of the disk). */
  externalPathForFile?: (file: File) => string
  /**
   * Drag and drop: the dropped .rofl (at most MAX_DROPPED_FILES paths, from externalPathForFile), into a series (a new
   * one when seriesId is null). The main checks each path (local, .rofl, a plain file, no link) and applies the dialog's
   * rules; a refused file comes back in `skipped` as « not-a-replay » or « too-many ». IPC error 'INVALID' on bad input.
   */
  externalImportPaths?: (seriesId: string | null, paths: string[], seriesName?: string | null) => Promise<ExternalImportResult>
}
