import { describe, expect, it } from 'vitest'
import { EventEmitter } from 'events'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  CHECK_EVERY_MS, CHECK_ON_FOCUS_AFTER_MS, IDLE_MIN_SEC, MAX_SILENT_ATTEMPTS, RETRY_BASE_MS, STALE_UPDATE_MS, installBlockers,
  shouldCheckNow, shouldOfferManualRestart, markerForAttempt, mayAttemptSilentInstall, parseMarker,
  releaseNotesUrl, startupOutcome, type SafetySnapshot,
} from '../../electron/main/autoUpdatePolicy'
import { beginBusy, busyLabels, trackBusy, trackChild } from '../../electron/main/busyWork'

/** 02/12/2026: automatic updates, silent install at a safe moment (autoUpdatePolicy.ts). */
const calm: SafetySnapshot = {
  inGame: false, gameflowPhase: 'Lobby', recording: false, finalizing: false, busy: [], idleSec: 600, windowShown: true, unsavedEdit: null,
}

describe('when a downloaded update may install itself', () => {
  it('installs when nothing would be cut short', () => {
    expect(installBlockers(calm)).toEqual([])
    expect(installBlockers({ ...calm, gameflowPhase: null })).toEqual([])
    expect(installBlockers({ ...calm, gameflowPhase: 'None' })).toEqual([])
  })

  it('waits for a game running or about to start', () => {
    expect(installBlockers({ ...calm, inGame: true })).toContain('game running')
    for (const phase of ['Matchmaking', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect', 'EndOfGame']) {
      expect(installBlockers({ ...calm, gameflowPhase: phase }).length).toBeGreaterThan(0)
    }
  })

  it('waits for recordings, encodes, uploads, minimap reads and unsaved edits', () => {
    expect(installBlockers({ ...calm, recording: true })).toContain('recording')
    expect(installBlockers({ ...calm, finalizing: true })).toContain('recording finalising')
    expect(installBlockers({ ...calm, busy: ['ffmpeg', 'youtube upload'] })).toEqual(['ffmpeg', 'youtube upload'])
    expect(installBlockers({ ...calm, unsavedEdit: 'review' })).toEqual(['unsaved: review'])
  })

  it('waits while the user is active in the window; a hidden or minimised window does not need idleness', () => {
    expect(installBlockers({ ...calm, idleSec: IDLE_MIN_SEC - 1 })).toEqual(['user active'])
    expect(installBlockers({ ...calm, idleSec: 0, windowShown: false })).toEqual([])
    // An unsaved edit still blocks with the window hidden.
    expect(installBlockers({ ...calm, idleSec: 0, windowShown: false, unsavedEdit: 'text field' })).toEqual(['unsaved: text field'])
  })
})

describe('an update blocked for a day is offered, never forced (Cyber U2)', () => {
  const t0 = 1_800_000_000_000
  it('offers the restart once, after 24 h of blocking only', () => {
    expect(shouldOfferManualRestart(t0, t0 + STALE_UPDATE_MS - 1, ['unsaved: review'], false)).toBe(false)
    expect(shouldOfferManualRestart(t0, t0 + STALE_UPDATE_MS, ['unsaved: review'], false)).toBe(true)
    expect(shouldOfferManualRestart(t0, t0 + STALE_UPDATE_MS, ['ffmpeg'], true)).toBe(false)
    expect(shouldOfferManualRestart(t0, t0 + STALE_UPDATE_MS, [], false)).toBe(false)
    expect(shouldOfferManualRestart(null, t0 + STALE_UPDATE_MS, ['ffmpeg'], false)).toBe(false)
  })

  it('the offer only sends the banner: the install stays the user\'s click', () => {
    const s = readFileSync(join(__dirname, '../../electron/main/autoUpdate.ts'), 'utf8')
    const offer = s.slice(s.indexOf('if (shouldOfferManualRestart('), s.indexOf('scheduleSafeCheck()', s.indexOf('if (shouldOfferManualRestart(')))
    expect(offer).toContain("send('updater:restart-offered'")
    expect(offer).not.toContain('quitAndInstall')
    const banner = readFileSync(join(__dirname, '../../src/components/UpdateBanner.tsx'), 'utf8')
    expect(banner).toContain("setState('restart-offered')")
    expect(banner).toContain('window.api.installUpdate?.()')
  })
})

describe('checks (beta.35, 02/12/2026: published 08:14:41, user restart at 08:17, next periodic check due 08:29)', () => {
  const t = (hhmmss: string) => Date.parse(`2026-12-02T${hhmmss}Z`)
  it('the user bringing Ascend to the front after the release checks at once', () => {
    // A periodic check just before the release; the user opens Ascend 12 min later, well before the next one.
    const lastPeriodic = t('08:05:00')
    expect(shouldCheckNow(lastPeriodic, t('08:17:00'), 'periodic')).toBe(false)
    // Opening the window checks (more than 10 min since the last one): the update is found at once.
    expect(shouldCheckNow(lastPeriodic, t('08:17:00'), 'focus')).toBe(true)
    // But alt-tabbing back and forth does not hammer the feed.
    expect(shouldCheckNow(t('08:17:00'), t('08:20:00'), 'focus')).toBe(false)
    expect(CHECK_ON_FOCUS_AFTER_MS).toBe(10 * 60_000)
  })

  it('periodic checks every 30 min, the first one at start-up always', () => {
    expect(CHECK_EVERY_MS).toBe(30 * 60_000)
    expect(shouldCheckNow(null, t('08:00:00'), 'periodic')).toBe(true)
    expect(shouldCheckNow(t('08:00:00'), t('08:00:01'), 'initial')).toBe(true)
    expect(shouldCheckNow(t('08:00:00'), t('08:30:00'), 'periodic')).toBe(true)
    expect(shouldCheckNow(t('08:00:00'), t('08:20:00'), 'periodic')).toBe(false)
  })

  it('the window listeners are wired', () => {
    const s = readFileSync(join(__dirname, '../../electron/main/autoUpdate.ts'), 'utf8')
    expect(s).toContain("win.on('focus', () => check('focus'))")
    expect(s).toContain("win.on('show', () => check('focus'))")
  })
})

describe('a failed install never loops', () => {
  const now = 1_800_000_000_000
  it('the marker before an install keeps the failures of the same version only', () => {
    const prev = { fromVersion: '0.2.0-beta.104', toVersion: '0.2.0-beta.105', hidden: false, minimized: false, at: now - 1, failures: 2 }
    expect(markerForAttempt(prev, '0.2.0-beta.104', '0.2.0-beta.105', 'tray', now)).toEqual({ ...prev, hidden: true, at: now })
    expect(markerForAttempt(prev, '0.2.0-beta.104', '0.2.0-beta.105', 'minimized', now)).toMatchObject({ hidden: false, minimized: true })
    expect(markerForAttempt(prev, '0.2.0-beta.104', '0.2.0-beta.106', 'window', now)).toMatchObject({ hidden: false, minimized: false, failures: 0 })
  })

  it('the next start-up tells an installed update from a failed one', () => {
    const m = { fromVersion: '0.2.0-beta.104', toVersion: '0.2.0-beta.105', hidden: true, minimized: false, at: now, failures: 0 }
    expect(startupOutcome(m, '0.2.0-beta.105')).toEqual({ kind: 'updated', version: '0.2.0-beta.105', hidden: true, minimized: false })
    expect(startupOutcome({ ...m, hidden: false, minimized: true }, '0.2.0-beta.105')).toMatchObject({ kind: 'updated', hidden: false, minimized: true })
    expect(startupOutcome(m, '0.2.0-beta.104')).toEqual({ kind: 'failed', marker: { ...m, failures: 1, hidden: false }, hidden: true, minimized: false })
    expect(startupOutcome(m, '0.2.0-beta.110')).toEqual({ kind: 'none' })
    expect(startupOutcome(null, '0.2.0-beta.105')).toEqual({ kind: 'none' })
  })

  it('retries after a growing wait, then stops after the last attempt (install on quit stays)', () => {
    const m = (failures: number, at = now) => ({ fromVersion: '0.2.0-beta.104', toVersion: '0.2.0-beta.105', hidden: false, minimized: false, at, failures })
    expect(mayAttemptSilentInstall(null, '0.2.0-beta.105', now)).toBe(true)
    expect(mayAttemptSilentInstall(m(1), '0.2.0-beta.105', now + RETRY_BASE_MS - 1)).toBe(false)
    expect(mayAttemptSilentInstall(m(1), '0.2.0-beta.105', now + RETRY_BASE_MS)).toBe(true)
    expect(mayAttemptSilentInstall(m(2), '0.2.0-beta.105', now + RETRY_BASE_MS)).toBe(false)
    expect(mayAttemptSilentInstall(m(2), '0.2.0-beta.105', now + 2 * RETRY_BASE_MS)).toBe(true)
    expect(mayAttemptSilentInstall(m(MAX_SILENT_ATTEMPTS), '0.2.0-beta.105', now + 1e12)).toBe(false)
    // A newer version starts afresh.
    expect(mayAttemptSilentInstall(m(MAX_SILENT_ATTEMPTS), '0.2.0-beta.106', now)).toBe(true)
  })

  it('a stored marker is read defensively', () => {
    expect(parseMarker(null)).toBeNull()
    expect(parseMarker({ fromVersion: 'x', toVersion: '1.0.0', at: 1 })).toBeNull()
    expect(parseMarker({ fromVersion: '1.0.0-beta.1', toVersion: '1.0.0-beta.2', at: 5, failures: -3, hidden: 'yes' }))
      .toEqual({ fromVersion: '1.0.0-beta.1', toVersion: '1.0.0-beta.2', at: 5, failures: 0, hidden: false, minimized: false })
  })

  it('« Voir les nouveautés » opens only the fixed release page', () => {
    expect(releaseNotesUrl('1.0.0-beta.12')).toBe('https://github.com/ExCiiD/nexusmind/releases/tag/v1.0.0-beta.12')
    expect(releaseNotesUrl('1.0.0/../../evil')).toBeNull()
    expect(releaseNotesUrl('javascript:alert(1)')).toBeNull()
  })
})

describe('work in progress (busyWork)', () => {
  it('a child process is busy until it exits; a promise until it settles', async () => {
    const proc = new EventEmitter() as any
    trackChild(proc, 'ffmpeg')
    expect(busyLabels()).toContain('ffmpeg')
    proc.emit('exit', 0)
    proc.emit('close', 0)
    expect(busyLabels()).not.toContain('ffmpeg')
    let done!: () => void
    const work = trackBusy('youtube upload', new Promise<void>((r) => { done = r }))
    expect(busyLabels()).toEqual(['youtube upload'])
    done()
    await work
    expect(busyLabels()).toEqual([])
    const end = beginBusy('x')
    end()
    end()
    expect(busyLabels()).toEqual([])
    // A test double without events is left alone.
    expect(trackChild({} as any, 'ffmpeg')).toEqual({})
    expect(busyLabels()).toEqual([])
  })
})

describe('wiring', () => {
  const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('the install is silent and relaunches the app, only once nothing blocks it', () => {
    const s = src('electron/main/autoUpdate.ts')
    expect(s).toContain('autoUpdater.quitAndInstall(true, true)')
    expect(s).toContain('autoUpdater.autoInstallOnAppQuit = true')
    expect(s).toContain('autoUpdater.allowPrerelease = true')
    const body = s.slice(s.indexOf('async function trySilentInstall'), s.indexOf("ipcMain.handle('updater:install-now'"))
    expect(body.indexOf('installBlockers(')).toBeGreaterThan(0)
    expect(body.indexOf('installBlockers(')).toBeLessThan(body.indexOf('quitAndInstall('))
    expect(body.indexOf('mayAttemptSilentInstall(')).toBeLessThan(body.indexOf('quitAndInstall('))
  })

  it('every ffmpeg spawn is tracked', () => {
    for (const f of ['electron/main/recorder.ts', 'electron/main/wgcRecorder.ts', 'electron/main/transcription.ts', 'electron/main/minimap/ffmpegFrames.ts']) {
      const untracked = src(f).split('\n').filter((l) => /\bspawn\(/.test(l) && !/trackChild\(spawn\(/.test(l) && !/^\s*(\/\/|\*|import)/.test(l))
      expect(untracked, f).toEqual([])
    }
  })

  it('the client is only asked its gameflow phase besides match history (read-only whitelist)', () => {
    expect(src('electron/main/lcuClient.ts')).toContain('/^\\/lol-gameflow\\/v1\\/gameflow-phase$/')
  })
})
