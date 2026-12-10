/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · the event track saved next to a game recording.
 *
 * Keys and mouse buttons pressed during a recorded game, timestamped on the video clock (ms from the video's first
 * frame). Never burned into the video, never shown during the game: only the replay player reads it.
 *
 * File: `<video name>.inputs.json`, beside the video, local only (a shared video never carries it).
 *   { v: 1, codes: ['KeyQ', 'MouseRight', …], ev: [dt, op, dt, op, …], end }
 *   - codes: physical key ids (KeyboardEvent.code, so a remap in the player matches the key pressed there) and
 *     mouse ids (Mouse*, Wheel*), plus CHAT_CODE for the moments capture was paused for the chat;
 *   - ev: flat pairs; dt = ms since the previous event (the first: since the video start), op = codeIndex * 2 + down.
 *     ~18 000 events for a 30 min game ≈ 150 KB.
 *
 * Pure (no fs, no Electron): main builds and writes it, the renderer decodes and seeks it.
 */

export const INPUT_TRACK_VERSION = 1
/** The capture was paused while the in-game chat was open: a « down » when it opens, an « up » when it closes. */
export const CHAT_CODE = 'Chat'
export const WHEEL_UP = 'WheelUp'
export const WHEEL_DOWN = 'WheelDown'
/** A wheel notch has no « up »: it lights for this long. */
export const WHEEL_PULSE_MS = 160
/** After a release, a key keeps a glow that fades over this long. */
export const RELEASE_FADE_MS = 320
/** Caps: a corrupted or hostile file never makes the player allocate without bound. */
export const MAX_EVENTS = 400_000
export const MAX_CODES = 256
export const MAX_CODE_LENGTH = 24

export interface InputTrackFile {
  v: number
  codes: string[]
  ev: number[]
  /** Video ms of the last moment captured (the recording's end). */
  end: number
}

/** Decoded: three parallel arrays, sorted by time. */
export interface InputTrack {
  codes: string[]
  t: Float64Array
  code: Uint16Array
  down: Uint8Array
  end: number
  /** Every KEYFRAME_EVERY events, the set of codes held just before that event (fast seeks). */
  keyframes: Array<Set<number>>
}

const KEYFRAME_EVERY = 512
const CODE_RE = /^[A-Za-z0-9]+$/

export const isWheel = (code: string): boolean => code === WHEEL_UP || code === WHEEL_DOWN

/**
 * Builds a track while recording. Times are video ms (the caller subtracts the video start). Repeats of a held key
 * (Windows auto-repeat) and releases of a key never seen down are dropped, so the track always alternates per key.
 */
export class InputTrackBuilder {
  private codes: string[] = []
  private index = new Map<string, number>()
  private ev: number[] = []
  private last = 0
  private held = new Set<string>()
  private lastT = 0

  /** Number of events so far (tests, logs). */
  get size(): number { return this.ev.length / 2 }

  isHeld(code: string): boolean { return this.held.has(code) }

  push(tMs: number, code: string, down: boolean): void {
    if (!CODE_RE.test(code) || code.length > MAX_CODE_LENGTH) return
    if (this.ev.length / 2 >= MAX_EVENTS) return
    const t = Math.max(this.last, Math.max(0, Math.round(tMs)))
    if (isWheel(code)) {
      if (!down) return
    } else if (down) {
      if (this.held.has(code)) return
      this.held.add(code)
    } else {
      if (!this.held.has(code)) return
      this.held.delete(code)
    }
    let i = this.index.get(code)
    if (i === undefined) {
      if (this.codes.length >= MAX_CODES) return
      i = this.codes.length
      this.codes.push(code)
      this.index.set(code, i)
    }
    this.ev.push(t - this.last, i * 2 + (down ? 1 : 0))
    this.last = t
    this.lastT = t
  }

  /** Releases every held key at tMs (chat opens, the game loses focus, the recording ends): no key stays stuck. */
  releaseAll(tMs: number): void {
    for (const code of [...this.held]) this.push(tMs, code, false)
  }

  /**
   * Forgets every event at or after tMs (Cyber IN2 / IN3: keys that turn out to belong to another window or to typed
   * text). The held set is rebuilt from what is left; the caller then releases what is still held.
   */
  dropSince(tMs: number): void {
    let t = 0
    let k = 0
    for (; k < this.ev.length; k += 2) {
      if (t + this.ev[k] >= tMs) break
      t += this.ev[k]
    }
    if (k >= this.ev.length) return
    this.ev.length = k
    this.last = t
    this.lastT = t
    this.held.clear()
    for (let j = 0; j < this.ev.length; j += 2) {
      const op = this.ev[j + 1]
      const code = this.codes[op >> 1]
      if (isWheel(code)) continue
      if (op & 1) this.held.add(code); else this.held.delete(code)
    }
  }

  toFile(endMs: number): InputTrackFile {
    this.releaseAll(endMs)
    return { v: INPUT_TRACK_VERSION, codes: [...this.codes], ev: [...this.ev], end: Math.max(this.lastT, Math.round(endMs)) }
  }
}

/** Reads a stored track (JSON text or object). Anything malformed → null (the player then shows nothing). */
export function decodeInputTrack(raw: unknown): InputTrack | null {
  let v: unknown = raw
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { return null }
  }
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (o.v !== INPUT_TRACK_VERSION || !Array.isArray(o.codes) || !Array.isArray(o.ev)) return null
  const codes = o.codes
  if (codes.length > MAX_CODES || !codes.every((c) => typeof c === 'string' && c.length <= MAX_CODE_LENGTH && CODE_RE.test(c))) return null
  const ev = o.ev
  if (ev.length % 2 !== 0 || ev.length / 2 > MAX_EVENTS) return null
  const n = ev.length / 2
  const t = new Float64Array(n)
  const code = new Uint16Array(n)
  const down = new Uint8Array(n)
  let now = 0
  for (let k = 0; k < n; k++) {
    const dt = ev[2 * k]
    const op = ev[2 * k + 1]
    if (typeof dt !== 'number' || typeof op !== 'number' || !Number.isInteger(dt) || !Number.isInteger(op) || dt < 0 || op < 0) return null
    const ci = op >> 1
    if (ci >= codes.length) return null
    now += dt
    t[k] = now
    code[k] = ci
    down[k] = op & 1
  }
  const end = typeof o.end === 'number' && Number.isFinite(o.end) && o.end >= now ? o.end : now
  return { codes: codes as string[], t, code, down, end, keyframes: buildKeyframes(codes as string[], code, down) }
}

function buildKeyframes(codes: string[], code: Uint16Array, down: Uint8Array): Array<Set<number>> {
  const frames: Array<Set<number>> = []
  const held = new Set<number>()
  for (let k = 0; k < code.length; k++) {
    if (k % KEYFRAME_EVERY === 0) frames.push(new Set(held))
    if (isWheel(codes[code[k]])) continue
    if (down[k]) held.add(code[k]); else held.delete(code[k])
  }
  return frames
}

/** Index of the first event strictly after tMs (binary search). */
export function eventIndexAfter(track: InputTrack, tMs: number): number {
  let lo = 0
  let hi = track.t.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (track.t[mid] <= tMs) lo = mid + 1; else hi = mid
  }
  return lo
}

export interface InputFrame {
  /** Codes held at tMs (a wheel notch counts as held for WHEEL_PULSE_MS). */
  held: Set<string>
  /** Codes released less than RELEASE_FADE_MS ago → how far the fade has gone (0 = just released, 1 = gone). */
  fading: Map<string, number>
  /** The chat was open at tMs (capture paused). */
  chat: boolean
}

/**
 * What the overlay shows at video time tMs. Works the same after a seek, backward or forward: it starts from the
 * keyframe before tMs and replays at most KEYFRAME_EVERY events, so the cost is bounded whatever the jump.
 */
export function frameAt(track: InputTrack, tMs: number): InputFrame {
  const stop = eventIndexAfter(track, tMs)
  const kf = Math.floor(Math.max(0, stop - 1) / KEYFRAME_EVERY)
  const heldIdx = new Set<number>(track.keyframes[kf] ?? [])
  const releasedAt = new Map<number, number>()
  const wheelAt = new Map<number, number>()
  for (let k = kf * KEYFRAME_EVERY; k < stop; k++) {
    const c = track.code[k]
    if (isWheel(track.codes[c])) { wheelAt.set(c, track.t[k]); continue }
    if (track.down[k]) { heldIdx.add(c); releasedAt.delete(c) } else { heldIdx.delete(c); releasedAt.set(c, track.t[k]) }
  }
  // A release just before the keyframe can still be fading: look back a little.
  const seen = new Set<number>()
  for (let k = kf * KEYFRAME_EVERY - 1; k >= 0 && tMs - track.t[k] < WHEEL_PULSE_MS + RELEASE_FADE_MS; k--) {
    const c = track.code[k]
    if (seen.has(c)) continue
    seen.add(c)
    if (isWheel(track.codes[c])) { if (!wheelAt.has(c)) wheelAt.set(c, track.t[k]); continue }
    if (!track.down[k] && !heldIdx.has(c) && !releasedAt.has(c)) releasedAt.set(c, track.t[k])
  }
  const held = new Set<string>()
  const fading = new Map<string, number>()
  let chat = false
  for (const c of heldIdx) {
    const name = track.codes[c]
    if (name === CHAT_CODE) chat = true
    else held.add(name)
  }
  for (const [c, at] of wheelAt) {
    const age = tMs - at
    const name = track.codes[c]
    if (age < WHEEL_PULSE_MS) held.add(name)
    else if (age < WHEEL_PULSE_MS + RELEASE_FADE_MS) fading.set(name, (age - WHEEL_PULSE_MS) / RELEASE_FADE_MS)
  }
  for (const [c, at] of releasedAt) {
    const name = track.codes[c]
    if (name === CHAT_CODE || held.has(name)) continue
    const age = tMs - at
    if (age < RELEASE_FADE_MS) fading.set(name, age / RELEASE_FADE_MS)
  }
  return { held, fading, chat }
}

// ── Chat pause (privacy) ─────────────────────────────────────────────────────

export type ChatVerdict = 'record' | 'drop' | 'open' | 'close'

/**
 * The in-game chat must never be recorded. League opens it with Enter (Shift+Enter: all chat) and closes it with
 * Enter (sends) or Escape. While it is open every key and button is dropped. On doubt the gate stays closed to the
 * recording: a chat state lost the other way only costs a few keys of display, never typed text.
 *
 *   closed + Enter down   → 'open'   (the Enter itself is not kept; the track gets a CHAT_CODE down)
 *   open   + Enter/Escape → 'close'  (not kept; CHAT_CODE up)
 *   open   + anything     → 'drop'
 *   closed + anything     → 'record'
 */
export class ChatGate {
  private open = false

  get isOpen(): boolean { return this.open }

  onKey(code: string, down: boolean): ChatVerdict {
    const isEnter = code === 'Enter' || code === 'NumpadEnter'
    if (!this.open) {
      if (isEnter && down) { this.open = true; return 'open' }
      // The Enter that closed the chat comes back up once the chat is closed: nothing to keep.
      if (isEnter) return 'drop'
      return 'record'
    }
    if (down && (isEnter || code === 'Escape')) { this.open = false; return 'close' }
    return 'drop'
  }

  /** Mouse buttons and the wheel follow the same pause (nothing at all is kept while the chat is open). */
  onPointer(): ChatVerdict {
    return this.open ? 'drop' : 'record'
  }

  reset(): void { this.open = false }
}

/** How late the foreground watcher can report a focus change (poll 250 ms + the process lookup). */
export const FOCUS_LAG_MS = 350
/** Typed text: TYPING_RUN text keys or more, each within TYPING_GAP_MS of the previous one, with at least
 *  TYPING_OTHER_KEYS distinct letters that are not League's spell / summoner keys. A Q-W-E-R-D-F combo never matches. */
export const TYPING_RUN = 6
export const TYPING_GAP_MS = 300
export const TYPING_OTHER_KEYS = 3
const SPELL_KEYS = new Set(['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyD', 'KeyF'])
const TEXT_KEY_RE = /^(Key[A-Z]|Space)$/
const MODIFIER_RE = /^(Shift|Control|Alt|Meta)(Left|Right)$/

/**
 * One recorded game's capture: the chat gate, the focus gate (only while League's game window is in front) and the
 * builder. Main feeds it raw events with their wall-clock time; t0 is the video's first frame (wall clock).
 */
export class InputCaptureSession {
  readonly builder = new InputTrackBuilder()
  readonly chat = new ChatGate()
  private focused = false
  /** Typing detector (Cyber IN3): the current run of text keys. */
  private runStart = -1
  private runLast = -Infinity
  private runCount = 0
  private runOther = new Set<string>()
  private suppressing = false

  /**
   * allowed: the keys the overlay shows at the start of the recording (Cyber IN3). Other keys are not kept, so a
   * message typed while the chat gate missed it cannot be read back from the file. null = every key.
   */
  constructor(private readonly t0: number, private readonly allowed: ReadonlySet<string> | null = null) {}

  private rel(at: number): number { return at - this.t0 }

  setFocused(focused: boolean, at: number): void {
    if (this.focused === focused) return
    this.focused = focused
    this.endRun()
    if (!focused) {
      // The watcher reports a focus change up to FOCUS_LAG_MS late (Cyber IN2): what was pressed meanwhile may have
      // gone to the other window, so it is forgotten. Then everything still held is released.
      const cut = Math.max(0, this.rel(at) - FOCUS_LAG_MS)
      this.builder.dropSince(cut)
      this.builder.releaseAll(cut)
    }
  }

  get isFocused(): boolean { return this.focused }

  private endRun(): void {
    this.runStart = -1
    this.runLast = -Infinity
    this.runCount = 0
    this.runOther.clear()
    this.suppressing = false
  }

  /** false: this key-down belongs to typed text and is not kept (and the run so far is erased). */
  private typingCheck(code: string, t: number): boolean {
    if (!TEXT_KEY_RE.test(code)) {
      if (!MODIFIER_RE.test(code)) this.endRun()
      return true
    }
    if (t - this.runLast > TYPING_GAP_MS) { this.endRun(); this.runStart = t }
    this.runLast = t
    if (this.suppressing) return false
    this.runCount++
    if (!SPELL_KEYS.has(code) && code !== 'Space') this.runOther.add(code)
    if (this.runCount >= TYPING_RUN && this.runOther.size >= TYPING_OTHER_KEYS) {
      this.builder.dropSince(this.runStart)
      this.builder.releaseAll(this.runStart)
      this.suppressing = true
      return false
    }
    return true
  }

  key(code: string, down: boolean, at: number): void {
    if (!this.focused || at < this.t0) return
    const verdict = this.chat.onKey(code, down)
    const t = this.rel(at)
    if (verdict === 'open') {
      this.endRun()
      this.builder.releaseAll(t)
      this.builder.push(t, CHAT_CODE, true)
    } else if (verdict === 'close') {
      this.builder.push(t, CHAT_CODE, false)
    } else if (verdict === 'record') {
      if (down && !this.typingCheck(code, t)) return
      if (this.allowed && !this.allowed.has(code) && !MODIFIER_RE.test(code)) return
      this.builder.push(t, code, down)
    }
  }

  pointer(code: string, down: boolean, at: number): void {
    if (!this.focused || at < this.t0) return
    if (down) this.endRun()
    if (this.chat.onPointer() !== 'record') return
    this.builder.push(this.rel(at), code, down)
  }

  finish(at: number): InputTrackFile {
    return this.builder.toFile(this.rel(at))
  }
}

/** `D:\…\game.mp4` → `D:\…\game.inputs.json` (same folder, same name). */
export function inputTrackPathFor(videoPath: string): string {
  return videoPath.replace(/\.[^./\\]+$/, '') + '.inputs.json'
}
