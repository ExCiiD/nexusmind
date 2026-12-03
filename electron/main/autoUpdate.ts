/**
 * Updates (electron-updater, GitHub releases, prereleases included). 02/12/2026: fully automatic: a check at start-up and
 * every 45 min, the download in the background, then a silent install (NSIS /S, the app relaunched where it was: window
 * or tray) at the first safe moment (autoUpdatePolicy.ts). The install on quit and the « Redémarrer » button stay.
 */
import { app, BrowserWindow, ipcMain, powerMonitor, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { appendFileSync, existsSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { z } from 'zod'
import { busyLabels } from './busyWork'
import { getActiveRecorder } from './recorderBackend'
import { isRecordingFinalizing } from './recordingFinalizeState'
import { lcuGameflowPhase } from './lcuClient'
import {
  CHECK_EVERY_MS, INSTALL_TIMEOUT_MS, SAFE_POLL_MS, installBlockers, markerForAttempt, mayAttemptSilentInstall, shouldCheckNow, shouldOfferManualRestart,
  parseMarker, releaseNotesUrl, startupOutcome, type RestartMarker, type SafetySnapshot,
} from './autoUpdatePolicy'

const MARKER_FILE = 'update-restart.json'
let logPath: string | null = null

function log(level: 'INFO' | 'WARN' | 'ERROR' | 'DEBUG', message: string): void {
  try {
    // Packaged builds only (dev has no updater); resolved lazily, once userData is final.
    if (!logPath && app.isPackaged) logPath = join(app.getPath('logs'), 'updater.log')
    if (!logPath) return
    appendFileSync(logPath, `[${new Date().toISOString()}] [${level}] ${message}\n`, 'utf8')
  } catch {
    /* logging must never crash the app */
  }
}

/**
 * The start-up steps around an update (process, version, marker, window), in updater.log: a relaunch that goes wrong
 * on a player's PC can be read afterwards. Never throws.
 */
export function traceStartup(step: string): void {
  log('INFO', `[startup pid ${process.pid}] ${step}`)
}

const markerPath = () => join(app.getPath('userData'), MARKER_FILE)

function readMarker(): RestartMarker | null {
  try {
    const p = markerPath()
    return existsSync(p) ? parseMarker(JSON.parse(readFileSync(p, 'utf8'))) : null
  } catch {
    return null
  }
}

function writeMarker(m: RestartMarker | null): void {
  try {
    if (m) writeFileSync(markerPath(), JSON.stringify(m), 'utf8')
    else if (existsSync(markerPath())) unlinkSync(markerPath())
  } catch (err) {
    log('WARN', `restart marker not saved: ${(err as Error)?.message}`)
  }
}

/**
 * Read once at start-up (before the window exists): the outcome of a silent install that just relaunched the app.
 * `updated` → the toast; `failed` → logged, the next try waits (no restart loop).
 */
let startup: ReturnType<typeof startupOutcome> | null = null
function startupState(): ReturnType<typeof startupOutcome> {
  if (!startup) {
    const marker = app.isPackaged ? readMarker() : null
    startup = app.isPackaged ? startupOutcome(marker, app.getVersion()) : { kind: 'none' }
    if (marker) traceStartup(`version ${app.getVersion()}, marker ${marker.fromVersion} -> ${marker.toVersion} (hidden ${marker.hidden}, minimised ${marker.minimized}): ${startup.kind}`)
  }
  return startup
}

/** The app was relaunched by a silent update while it lived in the tray: it stays there. */
export function resumeHiddenAfterUpdate(): boolean {
  const s = startupState()
  return s.kind !== 'none' && s.hidden
}

/** The app was relaunched by a silent update while its window was minimised: it comes back minimised. */
export function resumeMinimizedAfterUpdate(): boolean {
  const s = startupState()
  return s.kind !== 'none' && s.minimized
}

/** Compares semver-ish versions (X.Y.Z and X.Y.Z-beta.N): true iff `candidate` is strictly newer. Never throws. */
export function compareVersionsNewer(candidate: string | undefined, current: string | undefined): boolean {
  if (!candidate || !current) return false
  const parse = (v: string): { core: number[]; pre: Array<string | number> } => {
    const [core, pre = ''] = v.split('-', 2)
    return {
      core: core.split('.').map((n) => Number.parseInt(n, 10) || 0),
      pre: pre ? pre.split('.').map((p) => (Number.isNaN(Number(p)) ? p : Number(p))) : [],
    }
  }
  const a = parse(candidate)
  const b = parse(current)
  for (let i = 0; i < Math.max(a.core.length, b.core.length); i++) {
    const ai = a.core[i] ?? 0
    const bi = b.core[i] ?? 0
    if (ai > bi) return true
    if (ai < bi) return false
  }
  // Core equal → version without pre-release tag is considered newer.
  if (a.pre.length === 0 && b.pre.length > 0) return true
  if (a.pre.length > 0 && b.pre.length === 0) return false
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    const ap = a.pre[i]
    const bp = b.pre[i]
    if (ap === bp) continue
    if (ap === undefined) return false
    if (bp === undefined) return true
    if (typeof ap === 'number' && typeof bp === 'number') return ap > bp
    return String(ap) > String(bp)
  }
  return false
}

export interface AutoUpdateDeps {
  window: () => BrowserWindow | null
  isInGame: () => boolean
}

export function setupAutoUpdater(deps: AutoUpdateDeps): void {
  // Registered even in dev so the UI shows "not available in development" instead of "No handler registered".
  let unsavedEdit: string | null = null
  ipcMain.on('updater:unsaved-edit', (_e, what: unknown) => {
    unsavedEdit = typeof what === 'string' && what ? what.slice(0, 60) : null
  })
  ipcMain.handle('updater:just-updated', () => {
    const s = startupState()
    if (s.kind !== 'updated') return null
    startup = { kind: 'none' } // shown once
    return { version: s.version }
  })
  ipcMain.handle('updater:open-release-notes', (_e, version: unknown) => {
    const url = releaseNotesUrl(z.string().max(64).parse(version))
    if (url) void shell.openExternal(url)
  })

  if (!app.isPackaged) {
    ipcMain.handle('updater:check', async () => ({ status: 'dev-mode', updateAvailable: false }))
    return
  }

  try {
    logPath = join(app.getPath('logs'), 'updater.log')
    const logger = {
      info: (msg: string) => log('INFO', msg),
      warn: (msg: string) => log('WARN', msg),
      error: (msg: string) => log('ERROR', msg),
      debug: (msg: string) => log('DEBUG', msg),
    }
    ;(autoUpdater as unknown as { logger: typeof logger }).logger = logger
    log('INFO', `autoUpdater init - app version ${app.getVersion()}`)
  } catch {
    /* logging best-effort */
  }

  // The outcome of the silent install that relaunched us (if any).
  const outcome = startupState()
  if (outcome.kind === 'updated') {
    log('INFO', `silent update installed: now ${outcome.version}`)
    writeMarker(null)
  } else if (outcome.kind === 'failed') {
    log('ERROR', `silent update to ${outcome.marker.toVersion} did not install (still ${app.getVersion()}, failure ${outcome.marker.failures})`)
    writeMarker(outcome.marker)
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = true

  let downloadedVersion: string | null = null
  let downloadedAt: number | null = null
  let restartOffered = false
  let installing = false
  let safeTimer: NodeJS.Timeout | null = null
  let lastBlockers = ''

  const send = (channel: string, ...args: unknown[]) => deps.window()?.webContents.send(channel, ...args)

  autoUpdater.on('update-available', (info) => send('updater:update-available', info?.version))
  autoUpdater.on('download-progress', (progress) => send('updater:download-progress', Math.round(progress.percent)))
  autoUpdater.on('update-downloaded', (info) => {
    downloadedVersion = typeof info?.version === 'string' ? info.version : null
    downloadedAt ??= Date.now()
    log('INFO', `update ${downloadedVersion} downloaded: silent install at the next safe moment`)
    send('updater:update-downloaded')
    scheduleSafeCheck(5_000)
  })
  autoUpdater.on('error', (err) => {
    console.error('[updater]', err.message)
    log('ERROR', `updater error: ${err.message}`)
    send('updater:error', err.message)
  })

  async function snapshot(): Promise<SafetySnapshot> {
    const win = deps.window()
    const inGame = deps.isInGame()
    return {
      inGame,
      // The client is only asked when no game runs (in game, the answer is already « wait »).
      gameflowPhase: inGame ? null : await lcuGameflowPhase().catch(() => null),
      recording: !!getActiveRecorder().getStatus().isRecording,
      finalizing: isRecordingFinalizing(),
      busy: busyLabels(),
      idleSec: powerMonitor.getSystemIdleTime(),
      windowShown: !!win && !win.isDestroyed() && win.isVisible() && !win.isMinimized(),
      unsavedEdit,
    }
  }

  /** Where the window is now, restored by the relaunch. */
  function windowView(): 'tray' | 'minimized' | 'window' {
    const win = deps.window()
    if (!win || win.isDestroyed()) return 'tray'
    // Checked first: Electron reports a minimised window as not visible (seen in the e2e test, 01/12/2026).
    if (win.isMinimized()) return 'minimized'
    return win.isVisible() ? 'window' : 'tray'
  }

  function scheduleSafeCheck(delay = SAFE_POLL_MS): void {
    if (safeTimer || installing) return
    safeTimer = setTimeout(() => {
      safeTimer = null
      void trySilentInstall()
    }, delay)
    safeTimer.unref?.()
  }

  async function trySilentInstall(): Promise<void> {
    if (installing || !downloadedVersion) return
    const marker = readMarker()
    if (!mayAttemptSilentInstall(marker, downloadedVersion, Date.now())) {
      // Failed too often (or too recently): only the install on quit is left for now; look again later.
      scheduleSafeCheck(10 * SAFE_POLL_MS)
      return
    }
    const s = await snapshot()
    const blockers = installBlockers(s)
    if (blockers.length > 0) {
      const key = blockers.join(', ')
      if (key !== lastBlockers) log('DEBUG', `silent install waits: ${key}`)
      lastBlockers = key
      // Cyber U2: blocked for a day: the user is offered the restart (a banner they may dismiss), never forced.
      if (shouldOfferManualRestart(downloadedAt, Date.now(), blockers, restartOffered)) {
        restartOffered = true
        log('INFO', `update ${downloadedVersion} blocked for 24 h (${key}): restart offered to the user`)
        send('updater:restart-offered', downloadedVersion)
      }
      scheduleSafeCheck()
      return
    }
    const view = windowView()
    writeMarker(markerForAttempt(marker, app.getVersion(), downloadedVersion, view, Date.now()))
    installing = true
    log('INFO', `silent install of ${downloadedVersion} (${view})`)
    // A safety net: if the app is still running after the timeout, the install failed. Logged; retried later.
    setTimeout(() => {
      if (!installing) return
      installing = false
      const m = readMarker()
      if (m) writeMarker({ ...m, failures: m.failures + 1, hidden: false, minimized: false })
      log('ERROR', `silent install of ${downloadedVersion} did not quit the app`)
      scheduleSafeCheck(10 * SAFE_POLL_MS)
    }, INSTALL_TIMEOUT_MS).unref?.()
    try {
      // isSilent: NSIS /S (no wizard; the folder chosen at first install is kept). isForceRunAfter: relaunched.
      autoUpdater.quitAndInstall(true, true)
    } catch (err) {
      installing = false
      log('ERROR', `quitAndInstall threw: ${(err as Error)?.message}`)
      const m = readMarker()
      if (m) writeMarker({ ...m, failures: m.failures + 1, hidden: false, minimized: false })
      scheduleSafeCheck(10 * SAFE_POLL_MS)
    }
  }

  ipcMain.handle('updater:install-now', () => {
    // Silent (/S) and relaunch: our NSIS installer is the assisted kind (oneClick: false), so a plain quitAndInstall()
    // showed the whole setup wizard. Silent mode keeps the folder the user chose at first install.
    if (downloadedVersion) writeMarker(markerForAttempt(readMarker(), app.getVersion(), downloadedVersion, 'window', Date.now()))
    autoUpdater.quitAndInstall(true, true)
  })

  ipcMain.handle('updater:check', async () => {
    try {
      const result = await autoUpdater.checkForUpdates()
      // null: a check is already in progress (throttling) or the updater cannot run → "unknown", not "up to date".
      if (!result) return { status: 'unknown', updateAvailable: false } as const
      // `updateInfo` always holds the latest release, even when already on it: `isUpdateAvailable` is the signal.
      const isUpdateAvailable = (result as unknown as { isUpdateAvailable?: boolean }).isUpdateAvailable
        ?? compareVersionsNewer(result.updateInfo?.version, app.getVersion())
      return {
        status: isUpdateAvailable ? 'available' : 'up-to-date',
        updateAvailable: Boolean(isUpdateAvailable),
        currentVersion: app.getVersion(),
        latestVersion: result.updateInfo?.version,
      } as const
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error('[updater] manual check failed:', message)
      return { status: 'error', updateAvailable: false, error: message } as const
    }
  })

  let lastCheckAt: number | null = null
  const check = (why: 'initial' | 'periodic' | 'focus') => {
    // Not during a game: the download would compete with the game for the connection.
    if (deps.isInGame() || downloadedVersion) return
    if (!shouldCheckNow(lastCheckAt, Date.now(), why)) return
    lastCheckAt = Date.now()
    if (why === 'focus') log('INFO', 'check: window brought to the front')
    autoUpdater.checkForUpdates().catch((err) => log('WARN', `${why} check failed: ${err?.message || err}`))
  }
  check('initial')
  setInterval(() => check('periodic'), CHECK_EVERY_MS).unref?.()
  // The user opening Ascend (from the tray, the taskbar or alt-tab) checks too, at most every 10 min.
  const win = deps.window()
  if (win && !win.isDestroyed()) {
    win.on('focus', () => check('focus'))
    win.on('show', () => check('focus'))
  }
}
