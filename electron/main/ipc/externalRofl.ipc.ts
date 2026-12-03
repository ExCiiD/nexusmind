/**
 * 03/12/2026 · session sheets of outside games (electron/main/externalRofl.ts). Files are chosen in the main process's
 * own dialogs; the one exception is a drop from the file explorer (external:import-paths), whose paths the main checks
 * before reading anything. Desktop only.
 */
import { BrowserWindow } from 'electron'
import { z } from 'zod'
import { validatedHandle, id } from './validate'
import * as ext from '../externalRofl'
import { MAX_DROPPED_FILES } from '../externalRoflCore'
import { REPLAY_LAUNCH_ENABLED } from '../../../src/lib/featureFlags'

const name = z.string().trim().min(1).max(80)
const riotKey = z.string().trim().min(2).max(64).regex(/^[^#]+#[^#]*$/)
/** 03/12 · v2/47-scouting-6-pdf « Contenu » and « Couleurs ». */
const pdfOptions = z.object({
  followed: z.boolean(), opponent: z.boolean(), perGame: z.boolean(), champions: z.boolean(), colors: z.enum(['theme', 'mono']),
}).strict()
/** 03/12 · dropped files: a path each (webUtils.getPathForFile), checked again in the main (droppedPathProblem, lstat, realpath). */
const droppedPaths = z.array(z.string().min(1).max(1024)).min(1).max(MAX_DROPPED_FILES)

export function registerExternalRoflHandlers(): void {
  validatedHandle('external:import', z.tuple([id.nullable(), name.nullable().optional()]),
    (event, seriesId, seriesName) => ext.importExternalReplays(BrowserWindow.fromWebContents(event.sender), seriesId, seriesName ?? null))
  validatedHandle('external:import-paths', z.tuple([id.nullable(), droppedPaths, name.nullable().optional()]),
    (_e, seriesId, paths, seriesName) => ext.importExternalPaths(seriesId, paths, seriesName ?? null))
  validatedHandle('external:list', z.tuple([]), () => ext.listExternalSeries())
  validatedHandle('external:get', z.tuple([id]), (_e, seriesId) => ext.getExternalSeries(seriesId))
  validatedHandle('external:rename', z.tuple([id, name]), (_e, seriesId, n) => ext.renameExternalSeries(seriesId, n))
  validatedHandle('external:reorder', z.tuple([id, z.array(id).min(1).max(ext.MAX_GAMES_PER_SERIES)]), (_e, seriesId, ids) => ext.reorderExternalGames(seriesId, ids))
  validatedHandle('external:set-followed', z.tuple([id, z.array(riotKey).min(1).max(10)]), (_e, seriesId, keys) => ext.setExternalFollowed(seriesId, keys))
  validatedHandle('external:set-side', z.tuple([id, z.union([z.literal(100), z.literal(200), z.null()])]), (_e, gameId, side) => ext.setExternalGameSide(gameId, side))
  validatedHandle('external:delete-game', z.tuple([id]), (_e, gameId) => ext.deleteExternalGame(gameId))
  validatedHandle('external:delete', z.tuple([id]), (_e, seriesId) => ext.deleteExternalSeries(seriesId))
  // Not shipped in beta.36 (src/lib/featureFlags.ts).
  if (REPLAY_LAUNCH_ENABLED) validatedHandle('external:watch', z.tuple([id]), (event, gameId) => ext.watchExternalGame(gameId, BrowserWindow.fromWebContents(event.sender)))
  validatedHandle('external:export-csv', z.tuple([id]), (event, seriesId) => ext.exportExternalCsv(seriesId, BrowserWindow.fromWebContents(event.sender)))
  validatedHandle('external:export-pdf', z.tuple([id, pdfOptions.optional()]),
    (event, seriesId, opts) => ext.exportExternalPdf(seriesId, BrowserWindow.fromWebContents(event.sender), opts))
}
