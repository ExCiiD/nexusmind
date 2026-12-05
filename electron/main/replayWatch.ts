/**
 * 03/12/2026 · « Lancer le replay » on an imported scrim / tournament game (piste 3 of
 * docs/prod/RAPPORT_REPLAYS_COACH_03-12.md, Cyber RP1-RP6 in docs/AUDIT_SECURITE.md 03/12):
 *  (a) the replay is already in the client's replay folder under the name the app rebuilds: read and checked (header,
 *      size, patch, scoreboard of the imported game), then watched;
 *  (b) it is not: the player picks the file (native dialog, parent window, .rofl only, path never kept), checked BEFORE
 *      the copy (client state, patch, scoreboard), copied with COPYFILE_EXCL under the rebuilt name, the COPY checked
 *      again and deleted when it fails, then watched.
 * One launch at a time; the LCU module spaces its POSTs 10 s apart. Only a code leaves this module: no path, no secret.
 */
import { BrowserWindow, dialog } from 'electron'
import { spawn } from 'node:child_process'
import { constants, copyFileSync, existsSync, lstatSync, realpathSync, unlinkSync } from 'node:fs'
import { basename, join } from 'node:path'
import { getPrisma } from './database'
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { defaultReplayDir, readRoflFile } from './roflImport'
import { lcuGameflowPhase, lcuPlatformId, lcuReplayConfiguration, lcuWatchReplay, leagueInstallDir, readLockfile } from './lcuClient'
import { phaseAllowsWatch, replayTargetOf, samePatch, scoreboardMatches, type ReplayWatchCode } from './replayWatchCore'
import { setReplayPlayback, errorCode } from './replayPlayback'
import { replayLog } from './replayLog'

/** What a replay is checked against: the imported game's scoreboard (and, for a team game, its stored file name). */
export interface StoredGame { sourceFile: string | null; durationSec: number; participantsJson: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The imported games by the ids the imports list shows (local ids, `group:<uuid>`; `session:` games have no file). */
async function storedGames(ids: string[]): Promise<Map<string, StoredGame>> {
  const out = new Map<string, StoredGame>()
  const local = ids.filter((id) => !id.includes(':'))
  const group = ids.filter((id) => id.startsWith('group:')).map((id) => id.slice(6)).filter((u) => UUID.test(u))
  if (local.length) {
    const rows = await getPrisma().customGame.findMany({ where: { id: { in: local } }, select: { id: true, sourceFile: true, durationSec: true, participantsJson: true } })
    for (const r of rows) out.set(r.id, { sourceFile: r.sourceFile, durationSec: r.durationSec, participantsJson: r.participantsJson })
  }
  if (group.length && isCloudConfigured()) {
    // Under the RLS: only the games of the caller's groups come back.
    const { data } = await getSupabase().from('team_custom_games').select('id, source_file, duration_sec, participants').in('id', group)
    for (const r of (data ?? []) as Array<{ id: string; source_file: string | null; duration_sec: number; participants: unknown }>) {
      out.set(`group:${r.id}`, { sourceFile: r.source_file, durationSec: r.duration_sec, participantsJson: JSON.stringify(Array.isArray(r.participants) ? r.participants : []) })
    }
  }
  return out
}

/** The client's state, common to every game (Cyber RP3): a blocking code, or the client's game version. */
async function clientState(): Promise<{ block: ReplayWatchCode | null; version: string | null }> {
  if (!readLockfile()) return { block: 'client-closed', version: null }
  const phase = await lcuGameflowPhase()
  if (phase === null) return { block: 'client-closed', version: null }
  if (!phaseAllowsWatch(phase)) return { block: 'in-game', version: null }
  const conf = await lcuReplayConfiguration()
  if (!conf || !conf.gameVersion) return { block: 'client-closed', version: null }
  if (conf.patching) return { block: 'patching', version: null }
  return { block: null, version: conf.gameVersion }
}

/** The client's replay folder, resolved (links followed once, here, never from a caller). */
function replayDir(): string | null {
  const d = defaultReplayDir()
  if (!d) return null
  try { return realpathSync(d) } catch { return null }
}

const isPlainFile = (p: string): boolean => { try { return lstatSync(p).isFile() } catch { return false } }

/** A replay file checked against the client's patch and the imported game. */
function checkFile(path: string, game: StoredGame, clientVersion: string): ReplayWatchCode {
  let parsed: ReturnType<typeof readRoflFile>
  try { parsed = readRoflFile(path) } catch (err) { replayLog(`check ${basename(path)}: bad-file (${errorCode(err)})`); return 'bad-file' }
  if (!samePatch(parsed.header.gameVersion, clientVersion)) { replayLog(`check ${basename(path)}: old-patch (replay ${parsed.header.gameVersion}, client ${clientVersion})`); return 'old-patch' }
  const ok = scoreboardMatches(parsed.meta, game)
  replayLog(`check ${basename(path)}: ${ok ? 'ok' : 'mismatch (not the imported game)'} (patch ${parsed.header.gameVersion})`)
  return ok ? 'ok' : 'mismatch'
}

/** What the button of each game can do now: 'ok' (watch), 'pick' (choose the file first), or why it cannot. */
export async function replayWatchStatus(ids: string[]): Promise<Record<string, ReplayWatchCode>> {
  const out: Record<string, ReplayWatchCode> = {}
  const [games, client] = await Promise.all([storedGames(ids), clientState()])
  const dir = replayDir()
  for (const id of ids) {
    const game = games.get(id)
    const target = replayTargetOf(game?.sourceFile)
    if (!game || !target) { out[id] = 'no-file-name'; continue }
    if (client.block || !client.version) { out[id] = client.block ?? 'client-closed'; continue }
    if (!dir) { out[id] = 'no-replay-dir'; continue }
    const file = join(dir, target.fileName)
    out[id] = isPlainFile(file) ? checkFile(file, game, client.version) : existsSync(file) ? 'bad-file' : 'pick'
  }
  return out
}

let running = false

/**
 * 05/12: « League of Legends.exe <replay> » from the running client's Game folder (never a path the renderer gives:
 * the install folder comes from the client's lockfile, the replay is the checked copy in the Replays folder).
 */
function openWithGame(replayFile: string): boolean {
  const dir = leagueInstallDir()
  if (!dir) return false
  const gameDir = join(dir, 'Game')
  const exe = join(gameDir, 'League of Legends.exe')
  if (!isPlainFile(exe)) return false
  try {
    // visible-window: the game's own window must show (windowsHide would hide it); it is not a console program.
    const child = spawn(exe, [replayFile], { cwd: gameDir, detached: true, stdio: 'ignore', windowsHide: false })
    child.on('error', () => setReplayPlayback(false))
    child.unref()
    return true
  } catch {
    return false
  }
}

/** Launches the replay of one imported game (see the header). Never throws: a code. */
export async function watchReplay(id: string, parent: BrowserWindow | null): Promise<ReplayWatchCode> {
  const game = (await storedGames([id]).catch(() => new Map<string, StoredGame>())).get(id)
  return launchReplay(game ?? null, parent, null)
}

/**
 * The launch itself, for a team import (watchReplay) and an outside replay (externalRofl.ts). `preferredSource`: a file
 * already known to be this game (the original of an outside replay, size and hash checked by the caller); it replaces
 * the dialog of case (b) and goes through the same checks before and after the copy.
 */
export async function launchReplay(game: StoredGame | null, parent: BrowserWindow | null, preferredSource: string | null): Promise<ReplayWatchCode> {
  if (running) { replayLog('launch: busy (another launch running)'); return 'busy' }
  running = true
  try {
    const target = replayTargetOf(game?.sourceFile)
    if (!game || !target) { replayLog('launch: no-file-name (the game has no replay name)'); return 'no-file-name' }
    replayLog(`launch ${target.fileName}: start`)
    const client = await clientState()
    if (client.block || !client.version) { replayLog(`launch ${target.fileName}: client ${client.block ?? 'client-closed'}`); return client.block ?? 'client-closed' }
    replayLog(`launch ${target.fileName}: client ${client.version}`)
    const dir = replayDir()
    if (!dir) { replayLog('launch: no-replay-dir'); return 'no-replay-dir' }
    const file = join(dir, target.fileName)

    if (isPlainFile(file)) {
      replayLog(`launch ${target.fileName}: case (a), already in the Replays folder`)
      const check = checkFile(file, game, client.version)
      if (check !== 'ok') return check
    } else {
      if (existsSync(file)) return 'bad-file' // something that is not a plain file holds the name: never replaced
      let source = preferredSource
      replayLog(`launch ${target.fileName}: case (b), ${source ? 'original file of the outside series' : 'file dialog'}`)
      if (!source) {
        const opts = { properties: ['openFile' as const], filters: [{ name: 'League of Legends replay', extensions: ['rofl'] }] }
        const pick = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
        if (pick.canceled || pick.filePaths.length !== 1) { replayLog(`launch ${target.fileName}: canceled in the dialog`); return 'canceled' }
        source = pick.filePaths[0]
      }
      const before = checkFile(source, game, client.version)
      if (before !== 'ok') return before
      try { copyFileSync(source, file, constants.COPYFILE_EXCL) } catch { replayLog(`launch ${target.fileName}: copy failed`); return existsSync(file) ? 'exists' : 'failed' }
      replayLog(`launch ${target.fileName}: copied into the Replays folder`)
      // The COPY is what the client will read: checked again, removed if it is not the game (Cyber RP2).
      const after = checkFile(file, game, client.version)
      if (after !== 'ok') {
        try { unlinkSync(file) } catch { /* left: it is only a replay file of the folder */ }
        return after
      }
    }

    // 03/12: marked BEFORE the client opens the window, so the game detector never takes the replay for a game.
    setReplayPlayback(true)
    // 05/12 (« le bouton lancer le replay ne fonctionne pas »): the client's watch finds a replay by game number and
    // its OWN platform (EUW1-<id>.rofl): a replay of another server (SG2-<id>.rofl) answered « ok » and never opened.
    // Then the game itself opens the file, as a double-click on a .rofl does.
    const platform = await lcuPlatformId()
    if (platform && platform !== target.platform.toUpperCase()) {
      const opened = openWithGame(file)
      replayLog(`launch ${target.fileName}: other server (client ${platform}) → game executable ${opened ? 'started' : 'not found'}`)
      if (!opened) setReplayPlayback(false)
      return opened ? 'ok' : 'failed'
    }
    const res = await lcuWatchReplay(target.gameId)
    if (res !== 'ok') setReplayPlayback(false)
    console.log(`[replay] watch: ${res}`)
    replayLog(`launch ${target.fileName}: LCU watch → ${res}`)
    return res === 'ok' ? 'ok' : res
  } catch (err) {
    replayLog(`launch: failed (${errorCode(err)})`)
    return 'failed'
  } finally {
    running = false
  }
}
