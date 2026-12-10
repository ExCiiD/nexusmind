/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · the overlay's keyboard: layouts, labels, remap, prefs.
 *
 * Keys are stored by PHYSICAL position (KeyboardEvent.code: KeyQ is the key right of Tab on every keyboard). League
 * binds abilities by position too, so QWERTY and AZERTY share the same key set; the layout only changes the labels
 * (KeyQ reads « Q » in QWERTY, « A » in AZERTY). A remap stores the code of the key pressed in the edit mode.
 *
 * Pure: the overlay (src/components/Recording/InputOverlay) and the tests use it.
 */

export type KeyboardLayout = 'qwerty' | 'azerty'
export const KEYBOARD_LAYOUTS: readonly KeyboardLayout[] = ['qwerty', 'azerty']

/** One key cap: a physical code at a place on a grid counted in key widths (x, y) with a width w. */
export interface KeySlot {
  id: string
  code: string
  x: number
  y: number
  w: number
}

export type OverlayCorner = 'tl' | 'tr' | 'bl' | 'br'
export const OVERLAY_CORNERS: readonly OverlayCorner[] = ['tl', 'tr', 'bl', 'br']

export interface InputOverlayPrefs {
  /** Shown in the player (the bar's toggle). */
  visible: boolean
  /** null = detected from the system (detectKeyboardLayout). */
  layout: KeyboardLayout | null
  /** null = the preset. */
  keys: KeySlot[] | null
  opacity: number
  scale: number
  corner: OverlayCorner
  mouse: boolean
}

export const OPACITY_MIN = 0.25
export const OPACITY_MAX = 1
export const SCALE_MIN = 0.6
export const SCALE_MAX = 1.6
export const MAX_KEYS = 40
export const INPUT_OVERLAY_KEY = 'inputDisplay.overlay'
export const INPUT_CAPTURE_KEY = 'inputDisplay.capture'

export const DEFAULT_OVERLAY_PREFS: InputOverlayPrefs = {
  visible: true,
  layout: null,
  keys: null,
  opacity: 0.65,
  scale: 1,
  corner: 'bl',
  mouse: true,
}

const slot = (code: string, x: number, y: number, w = 1): KeySlot => ({ id: code, code, x, y, w })

/** The reference's set (1-6, Tab Q-T, A-G, Shift Z-B, Ctrl Alt Space), a little more even. */
export const PRESET_KEYS: readonly KeySlot[] = Object.freeze([
  ...['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].map((c, i) => slot(c, 0.5 + i, 0)),
  slot('Tab', 0, 1, 1.4),
  ...['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT'].map((c, i) => slot(c, 1.5 + i, 1)),
  ...['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG'].map((c, i) => slot(c, 1.8 + i, 2)),
  slot('ShiftLeft', 0, 3, 1.7),
  ...['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB'].map((c, i) => slot(c, 1.8 + i, 3)),
  slot('ControlLeft', 0, 4, 1.3),
  slot('AltLeft', 1.4, 4, 1.2),
  slot('Space', 2.7, 4, 4.1),
].map((s) => Object.freeze(s)))

/** Physical keys whose printed letter differs on a French AZERTY keyboard. */
const AZERTY_LETTERS: Record<string, string> = { KeyQ: 'A', KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', Semicolon: 'M', KeyM: ',' }

const NAMED: Record<string, string> = {
  Tab: 'TAB', CapsLock: 'CAPS', ShiftLeft: 'SHIFT', ShiftRight: 'SHIFT', ControlLeft: 'CTRL', ControlRight: 'CTRL',
  AltLeft: 'ALT', AltRight: 'ALT GR', MetaLeft: 'WIN', MetaRight: 'WIN', Space: '', Enter: '↵', NumpadEnter: '↵',
  Escape: 'ESC', Backspace: '⌫', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Insert: 'INS', Delete: 'SUPPR', Home: '⇱', End: '⇲',
  PageUp: 'PG↑', PageDown: 'PG↓',
}
const AZERTY_NAMED: Record<string, string> = { Backquote: '²', Minus: ')', Equal: '=', BracketLeft: '^', BracketRight: '$', Quote: 'ù', Comma: ';', Period: ':', Slash: '!', Backslash: '*', IntlBackslash: '<' }

/** The text on a key cap. Digits read as digits in both layouts (League shows « 1 » for the first item slot). */
export function keyLabel(code: string, layout: KeyboardLayout): string {
  if (layout === 'azerty' && AZERTY_LETTERS[code]) return AZERTY_LETTERS[code]
  if (layout === 'azerty' && AZERTY_NAMED[code]) return AZERTY_NAMED[code]
  if (/^Key[A-Z]$/.test(code)) return code.slice(3)
  if (/^Digit[0-9]$/.test(code)) return code.slice(5)
  if (/^Numpad[0-9]$/.test(code)) return `N${code.slice(6)}`
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code
  if (code in NAMED) return NAMED[code]
  return code.slice(0, 5).toUpperCase()
}

/**
 * The system's layout: Chromium's keyboard map first (what KeyQ prints), then the UI language (French → AZERTY,
 * except fr-CA / fr-CH whose keyboards are QWERTY / QWERTZ), else QWERTY.
 */
export function detectKeyboardLayout(keyQPrints: string | null | undefined, language: string | null | undefined): KeyboardLayout {
  const q = (keyQPrints ?? '').toLowerCase()
  if (q === 'a') return 'azerty'
  if (q === 'q') return 'qwerty'
  const lang = (language ?? '').toLowerCase()
  if (/^fr(-(fr|be|lu|mc))?$/.test(lang)) return 'azerty'
  return 'qwerty'
}

const CODE_RE = /^[A-Za-z0-9]{1,24}$/
/** Codes a key slot may take: keyboard keys only (mouse buttons have their own drawing). */
export function isKeyboardCode(code: string): boolean {
  return CODE_RE.test(code) && !/^(Mouse|Wheel)/.test(code) && code !== 'Chat'
}

/** Click a key, press another: the slot now shows that key. Already shown elsewhere → the two slots swap. */
export function remapKey(keys: readonly KeySlot[], slotId: string, code: string): KeySlot[] {
  if (!isKeyboardCode(code)) return [...keys]
  const target = keys.find((k) => k.id === slotId)
  if (!target || target.code === code) return [...keys]
  const other = keys.find((k) => k.code === code)
  return keys.map((k) => {
    if (k.id === slotId) return { ...k, code }
    if (other && k.id === other.id) return { ...k, code: target.code }
    return k
  })
}

/** Adds a key at the end of the shortest row (the Space row last). Already shown or too many keys → unchanged. */
export function addKey(keys: readonly KeySlot[], code: string): KeySlot[] {
  if (!isKeyboardCode(code) || keys.some((k) => k.code === code) || keys.length >= MAX_KEYS) return [...keys]
  const rows = new Map<number, number>()
  for (const k of keys) rows.set(k.y, Math.max(rows.get(k.y) ?? 0, k.x + k.w))
  for (let y = 0; y <= 4; y++) if (!rows.has(y)) rows.set(y, 0)
  const spaceRow = keys.find((k) => k.code === 'Space')?.y
  let bestY = 0
  let bestEnd = Infinity
  for (const [y, end] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    const e = y === spaceRow ? end + 100 : end
    if (e < bestEnd) { bestEnd = e; bestY = y }
  }
  const end = rows.get(bestY) ?? 0
  return [...keys, { id: uniqueId(keys, code), code, x: end === 0 ? 0 : Math.round((end + 0.1) * 100) / 100, y: bestY, w: 1 }]
}

function uniqueId(keys: readonly KeySlot[], code: string): string {
  let id = code
  let n = 2
  while (keys.some((k) => k.id === id)) id = `${code}${n++}`
  return id
}

export function removeKey(keys: readonly KeySlot[], slotId: string): KeySlot[] {
  return keys.filter((k) => k.id !== slotId)
}

/** The keys shown: the user's own set, or the preset. */
export function keysOf(prefs: InputOverlayPrefs): KeySlot[] {
  return (prefs.keys ?? PRESET_KEYS).map((k) => ({ ...k }))
}

/** Grid size in key units (for the overlay's box). */
export function gridSize(keys: readonly KeySlot[]): { w: number; h: number } {
  let w = 0
  let h = 0
  for (const k of keys) { w = Math.max(w, k.x + k.w); h = Math.max(h, k.y + 1) }
  return { w, h }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Stored value (JSON text, object or nothing) → complete prefs; anything wrong falls back to the default. */
export function normalizeOverlayPrefs(raw: unknown): InputOverlayPrefs {
  let v: unknown = raw
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { v = null }
  }
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const d = DEFAULT_OVERLAY_PREFS
  let keys: KeySlot[] | null = null
  if (Array.isArray(o.keys)) {
    const seen = new Set<string>()
    const ids = new Set<string>()
    keys = []
    for (const k of o.keys.slice(0, MAX_KEYS)) {
      if (!k || typeof k !== 'object') continue
      const s = k as Record<string, unknown>
      if (typeof s.code !== 'string' || !isKeyboardCode(s.code) || seen.has(s.code)) continue
      if (typeof s.id !== 'string' || !CODE_RE.test(s.id) || ids.has(s.id)) continue
      const x = Number(s.x); const y = Number(s.y); const w = Number(s.w)
      if (![x, y, w].every(Number.isFinite)) continue
      seen.add(s.code); ids.add(s.id)
      keys.push({ id: s.id, code: s.code, x: clamp(x, 0, 20), y: clamp(Math.round(y), 0, 6), w: clamp(w, 0.5, 8) })
    }
  }
  return {
    visible: typeof o.visible === 'boolean' ? o.visible : d.visible,
    layout: KEYBOARD_LAYOUTS.includes(o.layout as KeyboardLayout) ? (o.layout as KeyboardLayout) : null,
    keys,
    opacity: typeof o.opacity === 'number' && Number.isFinite(o.opacity) ? clamp(o.opacity, OPACITY_MIN, OPACITY_MAX) : d.opacity,
    scale: typeof o.scale === 'number' && Number.isFinite(o.scale) ? clamp(o.scale, SCALE_MIN, SCALE_MAX) : d.scale,
    corner: OVERLAY_CORNERS.includes(o.corner as OverlayCorner) ? (o.corner as OverlayCorner) : d.corner,
    mouse: typeof o.mouse === 'boolean' ? o.mouse : d.mouse,
  }
}

/** Where a drag ends → the nearest corner of the video box (fractions 0..1 of its width and height). */
export function nearestCorner(cx: number, cy: number): OverlayCorner {
  return `${cy < 0.5 ? 't' : 'b'}${cx < 0.5 ? 'l' : 'r'}` as OverlayCorner
}
