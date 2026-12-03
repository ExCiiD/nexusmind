/**
 * 30/11/2026: « Importer le replay (.rofl) » on a game Riot did not return (roflImport.ts). The file is chosen in the
 * main process's own dialog (pre-filled with the client's replay folder): the renderer never sends a path.
 */
import { BrowserWindow, dialog } from 'electron'
import { z } from 'zod'
import { validatedHandle, id } from './validate'
import { ROFL_QUEUES, defaultReplayDir, importReplaybookCsvForGame, importRoflForGame, type RoflImportResult } from '../roflImport'
import { invalidateMatchIds } from '../matchIdsCache'
import { replayWatchStatus, watchReplay } from '../replayWatch'
import { REPLAY_LAUNCH_ENABLED } from '../../../src/lib/featureFlags'

/** An imported game's id as the imports list shows it: a local id, `group:<uuid>` or `session:<uuid>`. */
const importedGameId = z.string().regex(/^(?:(?:group|session):)?[A-Za-z0-9_-]{1,64}$/)

export function registerRoflHandlers(): void {
  // 03/12/2026 (piste 3, Cyber RP1-RP6): « Lancer le replay » of an imported scrim / tournament game. The main process
  // finds the game and its replay itself; only a code comes back (replayWatch.ts).
  // Not shipped in beta.36 (src/lib/featureFlags.ts).
  if (REPLAY_LAUNCH_ENABLED) {
    validatedHandle('replay:watch-status', z.tuple([z.array(importedGameId).max(200)]), (_e, ids) => replayWatchStatus(ids))
    validatedHandle('replay:watch', z.tuple([importedGameId]), (event, id) => watchReplay(id, BrowserWindow.fromWebContents(event.sender)))
  }

  validatedHandle('replay:import-rofl', z.tuple([id, z.enum(ROFL_QUEUES)]), async (event, gameId, queueType): Promise<RoflImportResult | { ok: false; reason: 'canceled' }> => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const dir = defaultReplayDir()
    const pick = await (win
      ? dialog.showOpenDialog(win, { title: 'Replay (.rofl)', defaultPath: dir ?? undefined, properties: ['openFile'], filters: [{ name: 'League of Legends replay', extensions: ['rofl'] }] })
      : dialog.showOpenDialog({ title: 'Replay (.rofl)', defaultPath: dir ?? undefined, properties: ['openFile'], filters: [{ name: 'League of Legends replay', extensions: ['rofl'] }] }))
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, reason: 'canceled' }
    const result = await importRoflForGame(gameId, pick.filePaths[0], queueType)
    if (result.ok) {
      invalidateMatchIds()
      // Same signal as a Riot enrich: History, Session and the review reload the game.
      event.sender.send('game:updated', { gameId: result.gameId, matchId: result.matchId, win: result.win, queueType })
    }
    return result
  })

  // The manual route of the « ? »: a ReplayBook CSV export of the replay (same data, same mapping).
  validatedHandle('replay:import-replaybook-csv', z.tuple([id, z.enum(ROFL_QUEUES)]), async (event, gameId, queueType): Promise<RoflImportResult | { ok: false; reason: 'canceled' }> => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined
    const options = { title: 'ReplayBook (.csv)', defaultPath: defaultReplayDir() ?? undefined, properties: ['openFile' as const], filters: [{ name: 'ReplayBook CSV', extensions: ['csv'] }] }
    const pick = await (win ? dialog.showOpenDialog(win, options) : dialog.showOpenDialog(options))
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, reason: 'canceled' }
    const result = await importReplaybookCsvForGame(gameId, pick.filePaths[0], queueType)
    if (result.ok) {
      invalidateMatchIds()
      event.sender.send('game:updated', { gameId: result.gameId, matchId: result.matchId, win: result.win, queueType })
    }
    return result
  })
}
