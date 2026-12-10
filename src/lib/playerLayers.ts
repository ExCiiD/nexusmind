/**
 * The Review's single video player (DECISIONS 21/11 « Un seul lecteur vidéo », « la barre actuelle, améliorée » and
 * « il y a besoin de filtres »; spec DESIGN_STATE § 19): what its timeline shows, chosen in the « Filtres » menu.
 * - TOI: my notes, micro-review, detected mistakes, deaths. PARTIE: each objective type (with an « all » tri-state),
 *   fights. Default: my notes, micro-review and the detected mistakes (R-3, 29/11). Remembered (local setting).
 * - Markers closer than 26 px merge into one pill: up to 2 glyphs by priority, and a counter.
 * - In micro-review mode, the markers outside the moment's window drop to 32 %.
 * Pure, tested.
 */

export const OBJECTIVE_LAYERS = ['baron', 'dragon', 'herald', 'inhibs', 'grubs', 'turrets'] as const
export type ObjectiveLayer = (typeof OBJECTIVE_LAYERS)[number]
export type PlayerLayer = 'notes' | 'microReview' | 'mistakes' | 'deaths' | ObjectiveLayer | 'fights'

/** The « Filtres » menu: TOI, then PARTIE (objectives in their display order, then fights). */
export const SELF_LAYERS: PlayerLayer[] = ['notes', 'microReview', 'mistakes', 'deaths']
export const GAME_LAYERS: PlayerLayer[] = ['dragon', 'baron', 'herald', 'grubs', 'turrets', 'inhibs', 'fights']
export const PLAYER_LAYERS: PlayerLayer[] = [...SELF_LAYERS, ...GAME_LAYERS]
export type PlayerLayers = Record<PlayerLayer, boolean>

export const DEFAULT_LAYERS: PlayerLayers = {
  notes: true, microReview: true, mistakes: true, deaths: false,
  dragon: false, baron: false, herald: false, grubs: false, turrets: false, inhibs: false, fights: false,
}
export const LAYERS_STORAGE_KEY = 'nm.reviewPlayer.layers'

/** Markers closer than this (pixels on the timeline) merge into one pill. */
export const GROUP_GAP_PX = 26
/** Glyphs a pill shows at most. */
export const PILL_GLYPHS = 2
/** In micro-review mode, the markers outside the moment's window. */
export const FADED_OPACITY = 0.32

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>
function storage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

/**
 * Filters saved anywhere (the user setting `playerFilters`, 21/11: the same on every device, or the local copy): an
 * object or its JSON text. Null when there is nothing usable (the caller keeps what it has).
 */
export function parseLayers(raw: unknown): PlayerLayers | null {
  let v = raw
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch { return null } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Partial<Record<string, unknown>>
  const out = { ...DEFAULT_LAYERS }
  // A choice saved before the per-type objectives: « objectives » stands for all of them.
  if (typeof o.objectives === 'boolean') for (const k of OBJECTIVE_LAYERS) out[k] = o.objectives
  for (const k of PLAYER_LAYERS) if (typeof o[k] === 'boolean') out[k] = o[k] as boolean
  return out
}

export function sameLayers(a: PlayerLayers, b: PlayerLayers): boolean {
  return PLAYER_LAYERS.every((k) => a[k] === b[k])
}

/** The local copy (shown while the user setting loads, and when it can't be read). */
export function readLayers(store: Storage | null = storage()): PlayerLayers {
  try {
    return parseLayers(store?.getItem(LAYERS_STORAGE_KEY) ?? null) ?? { ...DEFAULT_LAYERS }
  } catch {
    return { ...DEFAULT_LAYERS }
  }
}

export function saveLayers(layers: PlayerLayers, store: Storage | null = storage()) {
  try { store?.setItem(LAYERS_STORAGE_KEY, JSON.stringify(layers)) } catch { /* per-device convenience */ }
}

/**
 * The player's filter chips (beta.20 feedback): each event type is shown until its chip is clicked, a second click
 * shows it again. Kept per device. The old « only these types » list (`nm.player.eventFilter`) is turned into the
 * hidden types once, then removed.
 */
export const HIDDEN_EVENTS_KEY = 'nm.player.hiddenEventTypes'
const OLD_EVENT_FILTER_KEY = 'nm.player.eventFilter'

export function toggleHidden<T extends string>(hidden: ReadonlySet<T>, type: T): Set<T> {
  const next = new Set(hidden)
  if (next.has(type)) next.delete(type)
  else next.add(type)
  return next
}

export function readHiddenEvents<T extends string>(all: readonly T[], store: Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'> | null = storage() as never): Set<T> {
  const valid = new Set<string>(all)
  try {
    const raw = store?.getItem(HIDDEN_EVENTS_KEY)
    if (raw) {
      const v = JSON.parse(raw)
      return new Set(Array.isArray(v) ? (v as string[]).filter((x): x is T => valid.has(x)) : [])
    }
    const old = store?.getItem(OLD_EVENT_FILTER_KEY)
    if (old) {
      const shown = new Set(Array.isArray(JSON.parse(old)) ? (JSON.parse(old) as string[]) : all)
      const hidden = new Set(all.filter((x) => !shown.has(x)))
      store?.setItem(HIDDEN_EVENTS_KEY, JSON.stringify([...hidden]))
      store?.removeItem(OLD_EVENT_FILTER_KEY)
      return hidden
    }
  } catch { /* per-device convenience */ }
  return new Set()
}

export function saveHiddenEvents(hidden: ReadonlySet<string>, store: Pick<globalThis.Storage, 'setItem'> | null = storage()) {
  try { store?.setItem(HIDDEN_EVENTS_KEY, JSON.stringify([...hidden])) } catch { /* per-device convenience */ }
}

/** « Objectifs · tous »: every objective type shown, none, or some (the tri-state box). */
export function objectivesState(layers: PlayerLayers): 'all' | 'none' | 'some' {
  const on = OBJECTIVE_LAYERS.filter((k) => layers[k]).length
  return on === 0 ? 'none' : on === OBJECTIVE_LAYERS.length ? 'all' : 'some'
}

/** Ticking « Objectifs · tous »: all on, unless they already all are (then all off). */
export function toggleAllObjectives(layers: PlayerLayers): PlayerLayers {
  const on = objectivesState(layers) !== 'all'
  const out = { ...layers }
  for (const k of OBJECTIVE_LAYERS) out[k] = on
  return out
}

/** The counter on the « Filtres » button: the layers shown. */
export function activeFilterCount(layers: PlayerLayers, opts: { hideMistakes?: boolean } = {}): number {
  return PLAYER_LAYERS.filter((k) => layers[k] && !(opts.hideMistakes && k === 'mistakes')).length
}

const EVENT_LAYER: Record<string, PlayerLayer> = {
  dragon: 'dragon', baron: 'baron', herald: 'herald', voidgrub: 'grubs', turret: 'turrets', plate: 'turrets', inhibitor: 'inhibs',
}

/** The layer of a game event: an objective type, the player's deaths, or the rest of the fights (kills, assists). */
export function layerOfEvent(ev: { type: string; isPlayer: boolean }): PlayerLayer {
  if (EVENT_LAYER[ev.type]) return EVENT_LAYER[ev.type]
  if (ev.type === 'death' && ev.isPlayer) return 'deaths'
  return 'fights'
}

/** Markers of the player's own layers sit on the first row, the game's (objectives, fights) on the second. */
export function rowOfLayer(layer: PlayerLayer): 'self' | 'game' {
  return SELF_LAYERS.includes(layer) ? 'self' : 'game'
}

/** The layer of a mistake: the player's own (manual) ones are notes, the detected ones their own layer. */
export function layerOfMistake(m: { autoDetected: boolean }): PlayerLayer {
  return m.autoDetected ? 'mistakes' : 'notes'
}

/** A marker's opacity: 32 % outside the micro-review moment's window, else full. */
export function markerOpacity(time: number, window: { start: number; end: number } | null): number {
  if (!window) return 1
  return time >= window.start && time <= window.end ? 1 : FADED_OPACITY
}

/** Pill glyph priority: Nashor > Drake > Héraut > Inhib > Larves > Tours, then the other layers. */
const GLYPH_PRIORITY: PlayerLayer[] = ['baron', 'dragon', 'herald', 'inhibs', 'grubs', 'turrets', 'microReview', 'mistakes', 'deaths', 'notes', 'fights']

/** A pill's smallest width (`min-w-[17px]` in PlayerBarV2) and the room kept between two pills. */
const PILL_MIN_PX = 17
const PILL_SPACE_PX = 3
/** A pill's width in PlayerBarV2 (px-[3px] + border, glyphs up to 14 px, gap-1, the counter's digits), on the safe side. */
function pillWidthPx(layers: number, count: number): number {
  const glyphs = Math.min(PILL_GLYPHS, Math.max(1, layers))
  const counter = count > 1 ? 4 + 6 * String(count).length : 0
  return Math.max(PILL_MIN_PX, 8 + glyphs * 14 + (glyphs - 1) * 4 + counter)
}

/**
 * The markers of a row as pills (final check v2.0 F-3: chaining every marker closer than 26 px merged a whole game
 * into one « 211 » pill at 0:00, which stuck out of the bar). Fixed windows instead: the timeline (`widthPx` wide,
 * showing `durationSec`) is cut into windows of `gapPx`; the markers of one window are one pill, drawn at the window's
 * centre (`time`; a click jumps to its first marker, `items[0]`), with up to 2 layers by priority and the count.
 * A pill is never wider than its window minus the space between pills: when a row needs wider pills (2 glyphs and a
 * counter), its windows widen to the widest one, so two pills never overlap and nothing chains. `widthPx` of each
 * group: its pill's width, for the bar to keep it inside (pillLeft).
 */
export function groupMarkers<T extends { time: number; layer: PlayerLayer }>(
  items: T[], durationSec: number, widthPx: number, gapPx = GROUP_GAP_PX,
): Array<{ time: number; count: number; glyphs: PlayerLayer[]; items: T[]; widthPx: number }> {
  const pill = (g: T[]) => pillWidthPx(new Set(g.map((x) => x.layer)).size, g.length)
  if (durationSec <= 0 || widthPx <= 0) return items.map((it) => ({ time: it.time, count: 1, glyphs: [it.layer], items: [it], widthPx: pill([it]) }))
  const sorted = [...items].sort((a, b) => a.time - b.time)
  // A whole number of windows across the bar (each at least windowPx): every centre is inside, half a window from the ends.
  const bucket = (windowPx: number) => {
    const n = Math.max(1, Math.floor(widthPx / windowPx))
    const windowSec = durationSec / n
    const map = new Map<number, T[]>()
    for (const it of sorted) {
      const k = Math.min(n - 1, Math.max(0, Math.floor(it.time / windowSec)))
      map.set(k, [...(map.get(k) ?? []), it])
    }
    return { windowSec, groups: [...map.entries()].sort((a, b) => a[0] - b[0]) }
  }
  let windowPx = gapPx
  let b = bucket(windowPx)
  // Widen the windows until every pill fits in its own (at most 3 passes: a pill's width is bounded).
  for (let pass = 0; pass < 3; pass++) {
    const need = Math.max(0, ...b.groups.map(([, g]) => pill(g))) + PILL_SPACE_PX
    if (need <= windowPx) break
    windowPx = need
    b = bucket(windowPx)
  }
  return b.groups.map(([k, g]) => {
    const layers = [...new Set(g.map((x) => x.layer))]
    return {
      time: (k + 0.5) * b.windowSec,
      count: g.length,
      glyphs: layers.sort((x, y) => GLYPH_PRIORITY.indexOf(x) - GLYPH_PRIORITY.indexOf(y)).slice(0, PILL_GLYPHS),
      items: g,
      widthPx: pill(g),
    }
  })
}

/** A pill's CSS left: its centre at `pct` %, kept inside the bar (half its width from each edge). */
export function pillLeft(pct: number, pillPx: number): string {
  const half = Math.ceil(pillPx / 2)
  return `clamp(${half}px, ${pct}%, calc(100% - ${half}px))`
}

/** Colours of the bookmarks the micro-review creates (Back-end's, and the spec's micro-review colour). */
const MICRO_REVIEW_BOOKMARK_COLORS = ['#c89b3c', '#e66556']
/** A bookmark is a micro-review moment (its colour), else a « Prise de note ». */
export function isMicroReviewBookmark(b: { color?: string | null }): boolean {
  return !!b.color && MICRO_REVIEW_BOOKMARK_COLORS.includes(b.color.toLowerCase())
}
/** The colour a « Prise de note » bookmark is saved with (spec § 19: notes). */
export const NOTE_BOOKMARK_COLOR = '#D4A24C'

/**
 * The Review player's panel layout (DECISIONS 21/11, spec § 19 « Coin de la vidéo »): hidden or shown, left or right.
 * A user setting (`reviewPanel`, synced like the filters), never reset; the local copy shows meanwhile.
 */
export interface ReviewPanelPrefs { hidden: boolean; side: 'left' | 'right' }
export const DEFAULT_PANEL_PREFS: ReviewPanelPrefs = { hidden: false, side: 'right' }
export const PANEL_STORAGE_KEY = 'nm.reviewPlayer.panel'

export function parsePanelPrefs(raw: unknown): ReviewPanelPrefs | null {
  let v = raw
  if (typeof v === 'string') { try { v = JSON.parse(v) } catch { return null } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Partial<Record<string, unknown>>
  return { hidden: o.hidden === true, side: o.side === 'left' ? 'left' : 'right' }
}

export function readPanelPrefs(store: Storage | null = storage()): ReviewPanelPrefs {
  try { return parsePanelPrefs(store?.getItem(PANEL_STORAGE_KEY) ?? null) ?? { ...DEFAULT_PANEL_PREFS } } catch { return { ...DEFAULT_PANEL_PREFS } }
}

export function savePanelPrefs(p: ReviewPanelPrefs, store: Storage | null = storage()) {
  try { store?.setItem(PANEL_STORAGE_KEY, JSON.stringify(p)) } catch { /* per-device convenience */ }
}

/*
 * 10/12 (user, relayed by the Chief: « la frise doit montrer où le saut commence et où est l'événement »): jumping to
 * a detected event starts a few seconds before it. The timeline draws that lead-in as a band (seek point → event) and
 * the event itself as a point, on the 3 px track: for the jump in progress, and always for a mistake's long lead-in (a
 * long game holds hundreds of events: drawing every one would cover the track). Layering of the track, bottom to top (PlayerBarV2):
 *   z-0 the rule line · z-[1] free for coloured timing windows (« Fiches matchup ») · z-[2] the played part ·
 *   z-[3] the lead-in bands · z-[4] the event points · z-[5] the playhead knob.
 */

/** A detected game event plays from this many seconds before it (the moment's build-up is part of it). */
export const EVENT_LEAD_SEC = 5
/** Points closer than this (pixels) merge into one point; its hover lists them all. */
export const EVENT_DOT_GAP_PX = 9
/** A lead-in band is at least this wide (pixels), so a 5 s lead-in still shows on a long game. */
export const LEAD_MIN_PX = 5

export interface LeadInMarker { time: number; leadFrom?: number; label: string }

/**
 * The bands and points of the markers that have a lead-in, in the visible window [viewStart, viewStart + span] of a
 * track `widthPx` wide, as percentages. Overlapping bands are joined (one band, never stacked shades); points closer
 * than EVENT_DOT_GAP_PX merge (their labels kept, in time order). Pure.
 */
export function leadInLayout<T extends LeadInMarker>(markers: readonly T[], viewStart: number, span: number, widthPx: number): {
  bands: Array<{ left: number; width: number }>
  dots: Array<{ pct: number; time: number; items: T[] }>
} {
  if (span <= 0 || widthPx <= 0) return { bands: [], dots: [] }
  const viewEnd = viewStart + span
  const pct = (s: number) => ((s - viewStart) / span) * 100
  const minPct = (LEAD_MIN_PX / widthPx) * 100
  const led = markers.filter((m) => m.leadFrom != null && m.leadFrom < m.time && m.time >= viewStart && m.leadFrom <= viewEnd)
    .sort((a, b) => a.time - b.time)
  const raw = led.map((m) => {
    const right = Math.min(100, pct(m.time))
    const left = Math.max(0, Math.min(pct(m.leadFrom!), right - minPct))
    return { left, right }
  }).sort((a, b) => a.left - b.left)
  const bands: Array<{ left: number; width: number }> = []
  let cur: { left: number; right: number } | null = null
  for (const b of raw) {
    if (cur && b.left <= cur.right) cur.right = Math.max(cur.right, b.right)
    else { if (cur) bands.push({ left: cur.left, width: cur.right - cur.left }); cur = { ...b } }
  }
  if (cur) bands.push({ left: cur.left, width: cur.right - cur.left })
  const gapPct = (EVENT_DOT_GAP_PX / widthPx) * 100
  const dots: Array<{ pct: number; time: number; items: T[] }> = []
  for (const m of led) {
    if (m.time > viewEnd) continue
    const p = pct(m.time)
    const last = dots[dots.length - 1]
    if (last && p - last.pct < gapPct) last.items.push(m)
    else dots.push({ pct: p, time: m.time, items: [m] })
  }
  return { bands, dots }
}

/** The point under the pointer (within half a merge gap), for the hover label. */
export function dotAt<T>(dots: ReadonlyArray<{ pct: number; items: T[] }>, xPct: number, widthPx: number): { pct: number; items: T[] } | null {
  const tol = ((EVENT_DOT_GAP_PX / 2 + 2) / Math.max(1, widthPx)) * 100
  let best: { pct: number; items: T[] } | null = null
  for (const d of dots) if (Math.abs(d.pct - xPct) <= tol && (!best || Math.abs(d.pct - xPct) < Math.abs(best.pct - xPct))) best = d
  return best
}
