/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · the capture during a recorded game.
 *
 * Off by default (Paramètres › Enregistrement, UserPreference INPUT_CAPTURE_KEY). When on, and only while a GAME is
 * recorded (index.ts onGameStart → onGameRawEnd), a listen-only low-level hook (uiohook-napi: SetWindowsHookEx
 * WH_KEYBOARD_LL / WH_MOUSE_LL in its own thread, the mechanism of Discord push-to-talk or OBS input-overlay) reads
 * which keys and mouse buttons go down and up. It never injects, blocks or changes an input, never reads League's
 * memory and draws nothing during the game: the track is only played back in the replay player.
 *
 * Privacy: events count only while League's game window is in front (foreground watcher), never while the chat is
 * open (ChatGate: Enter opens, Enter / Escape closes), never outside a recording. No mouse position is read. The
 * track is a local file beside the video (`.inputs.json`), deleted with it; a shared video never carries it.
 *
 * uiohook-napi is loaded lazily: missing or failing to load, the game is recorded as usual, without inputs.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { getPrisma } from './database'
import { trackChild } from './busyWork'
import { domCodeOf, foregroundWatchScript, isGameProcess, mouseCodeOf, parseForegroundLine, wheelCodeOf } from './inputCaptureCore'
import { InputCaptureSession, inputTrackPathFor, type InputTrackFile } from '../../src/lib/inputTrackCore'
import { INPUT_CAPTURE_KEY, INPUT_OVERLAY_KEY, PRESET_KEYS, keysOf, normalizeOverlayPrefs } from '../../src/lib/inputLayoutCore'

interface HookKeyEvent { keycode: number }
interface HookMouseEvent { button: unknown }
interface HookWheelEvent { rotation: number; direction?: number }
interface UiohookLike {
  on(event: 'keydown' | 'keyup', cb: (e: HookKeyEvent) => void): unknown
  on(event: 'mousedown' | 'mouseup', cb: (e: HookMouseEvent) => void): unknown
  on(event: 'wheel', cb: (e: HookWheelEvent) => void): unknown
  removeAllListeners(event?: string): unknown
  start(): void
  stop(): void
}

let session: InputCaptureSession | null = null
let hook: UiohookLike | null = null
let watcher: ChildProcessWithoutNullStreams | null = null
let pending: InputTrackFile | null = null
/** Bumped by every stop: a start still reading its setting when the game ends gives up. */
let generation = 0

function log(message: string): void {
  console.log(`[inputCapture] ${message}`)
}

async function activeUserId(): Promise<string | null> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  return user?.id ?? null
}

/** The Paramètres › Enregistrement switch (off unless the player turned it on). */
export async function getInputCaptureEnabled(): Promise<boolean> {
  const userId = await activeUserId()
  if (!userId) return false
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: INPUT_CAPTURE_KEY } }, select: { value: true } })
  return row?.value === 'true'
}

export async function setInputCaptureEnabled(on: boolean): Promise<boolean> {
  const userId = await activeUserId()
  if (!userId) throw new Error('No user found')
  const value = on ? 'true' : 'false'
  await getPrisma().userPreference.upsert({
    where: { userId_key: { userId, key: INPUT_CAPTURE_KEY } },
    create: { userId, key: INPUT_CAPTURE_KEY, value },
    update: { value },
  })
  return on
}

/**
 * Cyber IN3: only the keys the overlay can show are kept (the preset's, plus the player's own set at this moment),
 * so no typed message can be read back from the file. A key added to the overlay later shows from the next game.
 */
async function capturedKeys(): Promise<Set<string>> {
  const keys = new Set(PRESET_KEYS.map((k) => k.code))
  const userId = await activeUserId()
  if (!userId) return keys
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: INPUT_OVERLAY_KEY } }, select: { value: true } })
  for (const k of keysOf(normalizeOverlayPrefs(row?.value ?? null))) keys.add(k.code)
  return keys
}

function loadHook(): UiohookLike | null {
  try {
    // Optional native module, loaded only when the setting is on.
    const mod = require('uiohook-napi') as { uIOhook?: UiohookLike }
    return mod.uIOhook ?? null
  } catch (err) {
    log(`uiohook-napi unavailable, no input capture: ${(err as Error).message}`)
    return null
  }
}

function startWatcher(s: InputCaptureSession): void {
  // One watcher at most: a leftover one is killed first.
  if (watcher) { try { watcher.kill() } catch { /* already gone */ } watcher = null }
  try {
    const proc = trackChild(spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { windowsHide: true }), 'input focus watcher')
    watcher = proc
    let buf = ''
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => {
      buf += chunk
      let nl = buf.indexOf('\n')
      while (nl >= 0) {
        const name = parseForegroundLine(buf.slice(0, nl))
        buf = buf.slice(nl + 1)
        if (name !== null && session === s) s.setFocused(isGameProcess(name), Date.now())
        nl = buf.indexOf('\n')
      }
    })
    // The watcher gone: no more focus information, so nothing more is kept.
    proc.on('exit', () => { if (session === s) s.setFocused(false, Date.now()); if (watcher === proc) watcher = null })
    proc.on('error', () => { if (session === s) s.setFocused(false, Date.now()) })
    proc.stdin.end(foregroundWatchScript(process.pid))
  } catch (err) {
    log(`focus watcher failed to start: ${(err as Error).message}`)
  }
}

/**
 * Starts the capture for the game recording that just started. videoStartMs: wall clock of the video's first frame.
 * Does nothing when the switch is off, a capture already runs or the hook cannot load.
 */
export async function startInputCapture(videoStartMs: number): Promise<void> {
  if (session) return
  pending = null
  const my = ++generation
  if (!(await getInputCaptureEnabled().catch(() => false))) return
  // The game ended while the setting was being read: nothing starts.
  if (my !== generation || session) return
  const h = loadHook()
  if (!h) return
  const s = new InputCaptureSession(videoStartMs, await capturedKeys().catch(() => new Set(PRESET_KEYS.map((k) => k.code))))
  if (my !== generation || session) return
  session = s
  hook = h
  h.on('keydown', (e) => { const c = domCodeOf(e.keycode); if (c) s.key(c, true, Date.now()) })
  h.on('keyup', (e) => { const c = domCodeOf(e.keycode); if (c) s.key(c, false, Date.now()) })
  h.on('mousedown', (e) => { const c = mouseCodeOf(Number(e.button)); if (c) s.pointer(c, true, Date.now()) })
  h.on('mouseup', (e) => { const c = mouseCodeOf(Number(e.button)); if (c) s.pointer(c, false, Date.now()) })
  h.on('wheel', (e) => { const c = wheelCodeOf(e.rotation, e.direction); if (c) s.pointer(c, true, Date.now()) })
  startWatcher(s)
  try {
    h.start()
    log('started')
  } catch (err) {
    log(`hook failed to start: ${(err as Error).message}`)
    stopInputCapture()
    pending = null
  }
}

/** The game is over (or the app quits): the hook and the watcher stop at once; the track waits for the video path. */
export function stopInputCapture(): void {
  generation++
  const s = session
  session = null
  if (hook) {
    try { hook.stop() } catch { /* already stopped */ }
    try { hook.removeAllListeners() } catch { /* ignore */ }
    hook = null
  }
  if (watcher) {
    try { watcher.kill() } catch { /* already gone */ }
    watcher = null
  }
  if (s) {
    pending = s.finish(Date.now())
    log(`stopped, ${s.builder.size} event(s)`)
  }
}

/** The video is final: its track is written beside it (`game.mp4` → `game.inputs.json`). Nothing kept → no file. */
export function saveInputTrack(videoPath: string): void {
  const track = pending
  pending = null
  if (!track || track.ev.length === 0) return
  try {
    writeFileSync(inputTrackPathFor(videoPath), JSON.stringify(track), 'utf8')
  } catch (err) {
    log(`track not written: ${(err as Error).message}`)
  }
}

/** The recording failed: its track goes too. */
export function discardInputTrack(): void {
  pending = null
}
