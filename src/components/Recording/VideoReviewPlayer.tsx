import { useRef, useState, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { gameIconGlyph } from '@/components/GameIcon'
import { ToastAnchor } from '@/components/ui/toaster'
import { deriveOffsetSec, gameTimeToVideoTime } from '@/lib/eventSync'
import { useTranslation } from 'react-i18next'
import i18n from '@/i18n/config'
import { ChevronUp, Bookmark, Play, Pause, Volume2, VolumeX, Maximize2, Minimize2, Check, X, RotateCcw, RotateCw, PanelRight, PanelLeft, PanelRightClose, ZoomIn, ZoomOut, StepBack, StepForward, Trash2, Loader2, Skull, Handshake, Eye, Target, AlertTriangle, MessageSquare, EyeOff, Scissors, ArrowLeftRight, Crosshair, Lock } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { resolveUnknownDuration } from '@/lib/mediaCore'
import type { TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import type { GameEvent, GameEventType, Mistake, MistakeTag, Bookmark as BookmarkData } from '@/lib/ipc'
import { mistakePlayFromSec } from '@/lib/microReview/playbackWindow'
import { EVENT_LEAD_SEC, NOTE_BOOKMARK_COLOR, isMicroReviewBookmark, layerOfEvent, layerOfMistake, markerOpacity, readHiddenEvents, saveHiddenEvents, toggleHidden, type PlayerLayers } from '@/lib/playerLayers'
import { useReviewPlayerStore, type ReviewClip } from '@/store/useReviewPlayerStore'
import { clipLengthLabel, defaultClipRange, dragClipHandle, loopTarget, setClipIn, setClipOut, type ClipRange } from '@/lib/clipEdit'
import { BarTextBtn, IconBtn, PlayerBarV2, type BarMarker } from './PlayerBarV2'
import { RecordSidePanel, type SideExtraTab, type SideRow, type SideTab } from './RecordSidePanel'
import { DATA_COLOR, SEVERITY_COLOR, SEVERITY_GLYPH, severityOf } from './annotation'
import { NotePopover } from './NotePopover'
import { TagAutocomplete } from '@/components/MicroReview/TagAutocomplete'
import { PlayerFilterChips, type EventFilterMode, type FilterChip } from './PlayerFilterChips'
import { ClipSaveDialog } from './ClipSaveDialog'
import { InputOverlay, InputOverlayToggleIcon } from './InputOverlay/InputOverlay'
import { useInputOverlay } from './InputOverlay/useInputOverlay'
import { localizeDetectedNote, type Translate } from '@/lib/detectedMistakeNote'

// Visual styling per event category. Saturated colors for the most
// important events (player K/D/A, objectives), muted for buildings so
// 50+ markers stay readable.
const EVENT_COLORS: Record<GameEventType, string> = {
  kill:      'bg-win text-ground',
  death:     'bg-fatale text-ground',
  assist:    'bg-ink-hi text-ground',
  dragon:    'bg-side text-ground',
  baron:     'bg-side text-ground',
  voidgrub:  'bg-side text-ground',
  herald:    'bg-side text-ground',
  turret:    'bg-raised text-ink-hi',
  inhibitor: 'bg-raised text-ink-hi',
  plate:     'bg-raised text-ink',
}

const EVENT_ICONS: Record<GameEventType, LucideIcon> = {
  kill: gameIconGlyph('kills'),
  death: Skull,
  assist: Handshake,
  // The objectives wear the game's own icons (DECISIONS 03/12).
  dragon: gameIconGlyph('dragon'),
  baron: gameIconGlyph('baron'),
  voidgrub: gameIconGlyph('grubs'),
  herald: gameIconGlyph('herald'),
  turret: gameIconGlyph('tower'),
  inhibitor: gameIconGlyph('inhibitor'),
  // A plate is a piece of a tower: the tower's icon (the name says « plate »).
  plate: gameIconGlyph('tower'),
}

/** Localized on read (record.eventType.*), so every existing EVENT_LABELS[x]
 *  use follows the UI language without touching each call site. */
const EVENT_LABELS = new Proxy({} as Record<GameEventType, string>, {
  get: (_target, type) => i18n.t(`record.eventType.${String(type)}`),
})

// Order used by the legend / filter chips — most important categories first.
const EVENT_ORDER: GameEventType[] = [
  'kill', 'death', 'assist',
  'dragon', 'baron', 'herald', 'voidgrub',
  'turret', 'inhibitor', 'plate',
]

// Y-offset (in px from bar center) per lane. Markers all sit ABOVE the bar
// (negative Y), close to each other, à la Insight Capture / Outplayed. The
// three lanes give a vertical hierarchy: K/D/A closest to the bar (most
// important), objectives middle, buildings furthest (least critical).
const EVENT_LANE: Record<GameEventType, number> = {
  kill: -16, death: -16, assist: -16,
  dragon: -32, baron: -32, herald: -32, voidgrub: -32,
  turret: -48, inhibitor: -48, plate: -48,
}

/**
 * Time window (in seconds of video time) inside which adjacent same-type
 * markers get collapsed into a single badge with a count. 25s comfortably
 * covers an entire teamfight + its immediate cleanup (chases, follow-up
 * picks) so the user sees ONE marker per fight per category instead of a
 * dense cluster they have to mentally collapse.
 */
const CLUSTER_WINDOW_SEC = 25

/**
 * Horizontal distance (in seconds of video time) below which two markers
 * are considered "stacked" at the same scrubber position. When the
 * collision-avoidance pass detects this, the second marker gets bumped
 * vertically so both stay readable.
 */
const COLLISION_WINDOW_SEC = 6
/** Vertical bump per collision tier, in pixels. */
const COLLISION_BUMP_PX = 22

/**
 * Filter modes for the timeline markers. Stored in localStorage so the
 * user's choice sticks across recordings.
 *  - mine: only events the user participated in (default)
 *  - all: every event the extractor returned, including team-fight context
 *  - objectives: dragons / baron / herald / voidgrub / turrets /
 *    inhibitors regardless of player involvement (drops K/D/A and plates)
 */
const OBJECTIVE_TYPES = new Set<GameEventType>([
  'dragon', 'baron', 'herald', 'voidgrub', 'turret', 'inhibitor',
])

/** « moyenne » → « Moyenne » (V1 words are stored lower-case; a label starts with a capital). */
const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function fmt(seconds: number): string {
  if (!isFinite(seconds)) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]
const PREFS_KEY = 'nm.player.playback'
function readPlayerPrefs(): { volume: number; muted: boolean; speed: number } {
  try {
    const o = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')
    if (o && typeof o === 'object') return {
      volume: typeof o.volume === 'number' && o.volume >= 0 && o.volume <= 1 ? o.volume : 1,
      muted: o.muted === true,
      speed: SPEEDS.includes(o.speed) ? o.speed : 1,
    }
  } catch { /* per-device convenience */ }
  return { volume: 1, muted: false, speed: 1 }
}
function savePlayerPrefs(p: { volume: number; muted: boolean; speed: number }) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* per-device convenience */ }
}
const ZOOM_LEVELS = [1, 2, 5, 10] as const
type ZoomLevel = (typeof ZOOM_LEVELS)[number]
type SidebarPosition = 'right' | 'left' | 'hidden'
type SidebarSection = 'notes' | 'mistakes' | 'bookmarks'

/** Payload for `onAddMistake` — see Mistake Library plan. */
export interface NewMistakePayload {
  tagId: string
  gameTimeSec: number
  videoTimeMs?: number
  note?: string
  severity?: number
}

interface VideoReviewPlayerProps {
  src: string
  notes: TimelineNote[]
  onAddNote?: (note: TimelineNote) => void
  onEditNote?: (index: number, newText: string) => void
  onDeleteNote?: (index: number) => void
  onFileNotFound?: () => void
  readonly?: boolean
  /** When true, renders clip trim handles on the timeline */
  clipping?: boolean
  /** Current clip range in ms */
  clipRange?: { startMs: number; endMs: number }
  /** Called when either clip handle is dragged */
  onClipRangeChange?: (range: { startMs: number; endMs: number }) => void
  /** Override the max-height of the video element (default: 480px) */
  videoMaxHeight?: string
  /** Optional list of in-game events (kills, dragons, towers…) for timeline markers */
  gameEvents?: GameEvent[]
  /** Required if `gameEvents` is provided — used to map game time → video time */
  gameMeta?: {
    gameEndAt: Date | string
    gameDurationSec: number
    recordingCreatedAt: Date | string
    /** Pre-computed offset from DB, preferred over deriving from birthtime */
    startOffsetSec?: number | null
  }
  /** When set (game-time seconds), the player seeks to that moment once
   *  metadata is ready and starts playing. Used by deep-links like the Lane
   *  Phase Comparator ("click the 12-min dip → jump to 12 min in the replay").
   *  Re-applied whenever the value changes. */
  seekToGameTimeSec?: number | null
  /** Changes on every seek request, so the same game time can be sought twice (the Review's shared player). */
  seekNonce?: number
  /**
   * The Review's single player (DECISIONS 21/11): the micro-review moment shown (game time): its window is drawn on
   * the timeline and playback stops at its end.
   */
  clip?: ReviewClip | null
  /** The Review's layer toggles (notes, micro-review, detected mistakes, deaths, objectives, fights); none: as before. */
  layers?: PlayerLayers
  /** Current video time and duration (seconds), for the clip mode's bounds (spec § 19). */
  onTimeChange?: (sec: number, durationSec: number) => void
  /** 29/11/2026: the video's duration as soon as it is known (the review flags a recording much shorter than its game). */
  onDurationKnown?: (durationSec: number) => void
  /** Clip mode « ↻ Aperçu »: plays this selection (video ms) in a loop. */
  loopRange?: { startMs: number; endMs: number } | null
  /** A seek in video time (clip mode's track); the nonce makes the same time seekable twice. */
  seekVideo?: { ms: number; nonce: number } | null
  /** The « Clip » button of the bar (key C, spec § 19): opens the clip mode. */
  onClip?: () => void
  /**
   * The clip mode of the single player (DECISIONS 21/11 « Mode clip, nouvelle interface »): with a recording id, the
   * player runs it itself — handles Début / Fin above the timeline, the compact block, the « Valider » pop-up.
   */
  clipRecordingId?: string
  /** Opens the clip mode from outside: on a video range (ms), on a game window (seconds), else around the playhead. */
  clipOpen?: { nonce: number; range?: ClipRange | null; gameWindow?: { startSec: number; endSec: number } | null } | null
  onClipModeChange?: (on: boolean) => void
  /** A clip was saved in Mes clips (lists to refresh). */
  onClipSaved?: (clip: { id: string; title: string }) => void
  /** Review v2 (spec § 19, § 21): the filters menu, the « Prise de note » pop-over and the right panel's toggle. */
  onLayersChange?: (next: PlayerLayers) => void
  hideMistakes?: boolean
  onTakeNote?: (note: { videoTimeMs: number; text: string; tagSlugs: string[] }) => Promise<void> | void
  onTogglePanel?: () => void
  panelOpen?: boolean
  /** Spec § 19 « Coin de la vidéo »: the panel's side (⇄), and the reopen tab's label when the panel is hidden. */
  panelSide?: 'left' | 'right'
  onToggleSide?: () => void
  panelTabLabel?: string
  /** Extra buttons at the right of the bar, before ⇄ / panel / fullscreen (Review: « Laning phase analysis »). */
  barExtra?: React.ReactNode
  // ── Mistake Library integration ────────────────────────────────────
  /** Mistakes attached to this recording's game. Rendered as a separate
   *  marker lane above game events and as a collapsible side list. */
  mistakes?: Mistake[]
  /** All available tags (built-in + user-defined) — used by the add dialog. */
  mistakeTags?: MistakeTag[]
  /** Called when the user confirms the add-mistake dialog (hotkey `x`). */
  onAddMistake?: (payload: NewMistakePayload) => Promise<void> | void
  onDeleteMistake?: (id: string) => Promise<void> | void

  // ── Bookmarks integration ──────────────────────────────────────────
  /** Recording-anchored free markers (no game-time mapping). */
  bookmarks?: BookmarkData[]
  /** Triggered by hotkey `b` or the inline bookmark button. */
  onAddBookmark?: (payload: { videoTimeMs: number; label?: string }) => Promise<void> | void
  onDeleteBookmark?: (id: string) => Promise<void> | void
  /**
   * The record player (direction A, 29/11): its own side panel (Notes · Erreurs · Repères) next to the video, placed
   * right / left / hidden with « Panneau » and P. The Review keeps the page's right panel instead.
   */
  sidePanel?: boolean
  /** The record player's own tabs after Notes · Erreurs · Repères in its side panel (Clips · Partager, audit v2 07/12). */
  sideExtraTabs?: SideExtraTab[]
  /** « Fichier vidéo introuvable »: the page's way out (relink the file, remove the recording) under the message. */
  fileMissingActions?: ReactNode
  /**
   * 05/12 (user: « je veux pouvoir voir le sidepannel en plein écran »): the Review's right panel, shown inside the
   * player in fullscreen (the page's own panel stays out of the fullscreen element). Follows panelOpen / panelSide.
   */
  fullscreenAside?: ReactNode
  /** « Replay instantané » (29/11): what has arrived; drives the status line and the « … » placeholders. */
  loadState?: PlayerLoadState
  /** « Fiches matchup » (10/12): the card's strong-timing windows, in GAME seconds (mapped like the event markers). */
  timingWindows?: Array<{ startSec: number; endSec: number; tone: 'me' | 'them' | 'both'; label: string }>
  /** Shown over the video, top left, inside its frame (the strong-timing question). */
  videoOverlay?: ReactNode
  /** Each new value pauses the video once. */
  pauseRequest?: number
  /** 10/12 « Affichage des inputs »: the recording whose keys / mouse track (if any) is drawn over the video. */
  inputRecordingId?: string | null
}

/** What the player has received so far, stage by stage (Back's « replay instantané », 29/11). */
export interface PlayerLoadState {
  events: 'pending' | 'ready' | 'none'
  eventsCount: number
  mistakes: 'pending' | 'ready'
}

export function VideoReviewPlayer({
  src, notes, onAddNote, onEditNote, onDeleteNote, onFileNotFound, readonly,
  clipping, clipRange, onClipRangeChange,
  videoMaxHeight = 'max-h-[480px]',
  gameEvents, gameMeta, seekToGameTimeSec, seekNonce, clip, layers, onTimeChange, onDurationKnown, loopRange, seekVideo, onClip, clipRecordingId, clipOpen, onClipModeChange, onClipSaved,
  onLayersChange, hideMistakes, onTakeNote, onTogglePanel, panelOpen, panelSide = 'right', onToggleSide, panelTabLabel, barExtra, fullscreenAside,
  mistakes, mistakeTags, onAddMistake, onDeleteMistake,
  bookmarks, onAddBookmark, onDeleteBookmark, sidePanel, loadState, sideExtraTabs, fileMissingActions, timingWindows, videoOverlay, pauseRequest, inputRecordingId,
}: VideoReviewPlayerProps) {
  // Subscribes to language changes; strings below use i18n.t because this
  // component has many local variables named `t` (times, tags).
  useTranslation()
  const videoRef = useRef<HTMLVideoElement>(null)
  const inputs = useInputOverlay(inputRecordingId)
  // 30/11/2026: true while the real length of a raw webm is being read (seek far, then back): no time reported meanwhile.
  const resolvingDurationRef = useRef(false)
  const progressRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const volumeRef = useRef<HTMLInputElement>(null)
  const markInputRef = useRef<HTMLInputElement>(null)

  const [playing, setPlaying] = useState(false)
  // Sound and speed are kept per device (29/11: « speed and volume are kept »), across clips, games and sessions.
  const [muted, setMuted] = useState(() => readPlayerPrefs().muted)
  const [volume, setVolume] = useState(() => readPlayerPrefs().volume)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState(() => readPlayerPrefs().speed)
  useEffect(() => { savePlayerPrefs({ volume, muted, speed }) }, [volume, muted, speed])
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [hoverX, setHoverX] = useState(0)
  const [marking, setMarking] = useState(false)
  const [pendingNote, setPendingNote] = useState('')
  const [markedAt, setMarkedAt] = useState(0)
  const [flashIcon, setFlashIcon] = useState<'play' | 'pause' | null>(null)
  const [videoError, setVideoError] = useState(false)
  // True when we've waited >3s and the <video> still has no metadata
  // (duration=0). Usually means the file is still being finalized by ffmpeg.
  const [awaitingMetadata, setAwaitingMetadata] = useState(false)
  // Track how many auto-retries we've fired so we don't loop infinitely.
  const retryCountRef = useRef(0)
  // The record player's panel side (P): right → left → hidden, remembered per device.
  const [sidebarPosition, setSidebarPosition] = useState<SidebarPosition>(() => {
    try { const v = localStorage.getItem('nm.player.sidePosition'); if (v === 'left' || v === 'hidden' || v === 'right') return v } catch { /* per-device convenience */ }
    return 'right'
  })
  useEffect(() => { try { localStorage.setItem('nm.player.sidePosition', sidebarPosition) } catch { /* per-device convenience */ } }, [sidebarPosition])
  // 01/12 (user): in fullscreen the record player's panel is hidden by default; « Panneau » shows it, a double-click on
  // « Panneau » keeps it shown in every fullscreen (remembered app-wide), a double-click again stops that.
  const [fsPanelLocked, setFsPanelLocked] = useState<boolean>(() => { try { return localStorage.getItem('nm.player.fsPanelLocked') === '1' } catch { return false } })
  const fsPanelLockedRef = useRef(fsPanelLocked)
  fsPanelLockedRef.current = fsPanelLocked
  /** The windowed position, put back when fullscreen ends (what fullscreen hides is not remembered). */
  const fsSavedPos = useRef<SidebarPosition | null>(null)
  /** The position before the first click of a double-click on « Panneau » (the double-click undoes that click). */
  const panelBeforeClick = useRef<SidebarPosition>('right')
  // Which sidebar sections are visible. The sidebar exists in BOTH windowed
  // and fullscreen modes, and shows several sections AT ONCE (notes +
  // mistakes + bookmarks) — the chips just filter what's listed. Persisted so
  // the choice sticks across recordings.
  const [visibleSections, setVisibleSections] = useState<Set<SidebarSection>>(() => {
    try {
      const raw = localStorage.getItem('nm.player.sidebarSections')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          const valid = (parsed as string[]).filter(
            (s): s is SidebarSection => s === 'notes' || s === 'mistakes' || s === 'bookmarks',
          )
          if (valid.length > 0) return new Set<SidebarSection>(valid)
        }
      }
    } catch { /* ignore */ }
    return new Set<SidebarSection>(['notes', 'mistakes', 'bookmarks'])
  })
  useEffect(() => {
    try { localStorage.setItem('nm.player.sidebarSections', JSON.stringify([...visibleSections])) } catch { /* ignore */ }
  }, [visibleSections])
  // Show/hide the game-event markers (kills/dragons/etc) layer.
  const [showEvents, setShowEvents] = useState(true)
  // The event types hidden by their chip (beta.20: a pressed chip clicked again hides its events). Kept per device.
  const [hiddenTypes, setHiddenTypes] = useState<Set<GameEventType>>(() => readHiddenEvents(EVENT_ORDER))
  useEffect(() => { saveHiddenEvents(hiddenTypes) }, [hiddenTypes])
  // High-level filter mode — switches which events the renderer considers
  // before applying per-category chips. Persisted to localStorage so
  // jumping between recordings keeps the same view.
  const [filterMode, setFilterMode] = useState<EventFilterMode>(() => {
    try {
      const v = localStorage.getItem('nm.player.eventFilterMode')
      if (v === 'mine' || v === 'all' || v === 'objectives') return v
    } catch { /* ignore */ }
    return 'mine'
  })
  useEffect(() => {
    try { localStorage.setItem('nm.player.eventFilterMode', filterMode) } catch { /* ignore */ }
  }, [filterMode])
  // Custom "section-bounded fullscreen": uses position:fixed within the
  // app's content area (left:16rem matches the sidebar width) so the
  // sidebar stays visible — replaces the native Fullscreen API which
  // covered the whole window and broke the user's navigation.
  const [isFullscreen, setIsFullscreen] = useState(false)
  // True while the mouse has been idle long enough in fullscreen — used to
  // auto-hide the floating controls overlay (YouTube-style).
  const [controlsHidden, setControlsHidden] = useState(false)
  // Single player (DECISIONS 21/11 « Plein écran du lecteur »): the bar never hides by itself; the player hides it
  // (arrow button, H) and the video then takes the full height. Kept for the session.
  const [barHidden, setBarHiddenState] = useState<boolean>(() => { try { return sessionStorage.getItem('nm.player.barHidden') === '1' } catch { return false } })
  const setBarHidden = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setBarHiddenState((cur) => {
      const v = typeof next === 'function' ? next(cur) : next
      try { sessionStorage.setItem('nm.player.barHidden', v ? '1' : '0') } catch { /* per-session convenience */ }
      return v
    })
  }, [])
  // Bar hidden: an arrow shows while the mouse moves over the video, and fades after 2.5 s of stillness.
  const [barArrow, setBarArrow] = useState(false)
  const barArrowTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revealBarArrow = useCallback(() => {
    setBarArrow(true)
    if (barArrowTimer.current) clearTimeout(barArrowTimer.current)
    barArrowTimer.current = setTimeout(() => setBarArrow(false), 2500)
  }, [])
  useEffect(() => () => { if (barArrowTimer.current) clearTimeout(barArrowTimer.current) }, [])
  const controlsHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Inline note edit state — works in both fullscreen sidebar and inline notes list
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null)
  const [editingNoteText, setEditingNoteText] = useState('')
  // Drag-scrub state
  const isDraggingRef = useRef(false)
  // Clip handle drag: 'start' | 'end' | 'body' | null
  const draggingHandleRef = useRef<'start' | 'end' | 'body' | null>(null)
  // Flash-icon timeout — stored to cancel on unmount
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** How far (ms) from clip start the user grabbed when dragging the body */
  const dragOffsetMsRef = useRef(0)
  // Zoom level for timeline precision
  const [zoomLevel, setZoomLevel] = useState<ZoomLevel>(1)

  // ── Mistake Library state ─────────────────────────────────────────────
  // Toggle to hide/show heuristic-detected mistakes (off-by-default until
  // the user has decided the auto-detector is trustworthy). Persisted to
  // localStorage so the choice sticks across recordings.
  const [showAutoDetected, setShowAutoDetected] = useState<boolean>(() => {
    try { return localStorage.getItem('nm.player.showAutoDetected') !== '0' } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem('nm.player.showAutoDetected', showAutoDetected ? '1' : '0') } catch { /* ignore */ }
  }, [showAutoDetected])
  // Open state + draft fields for the add-mistake dialog (opens via the
  // `x` hotkey or the inline "+ Mistake" button).
  const [mistakeDialogOpen, setMistakeDialogOpen] = useState(false)
  const [mistakeAtSec, setMistakeAtSec] = useState(0)
  const [mistakeTagId, setMistakeTagId] = useState<string>('')
  const [mistakeNote, setMistakeNote] = useState('')
  const [mistakeSeverity, setMistakeSeverity] = useState<1 | 2 | 3>(2)
  const [savingMistake, setSavingMistake] = useState(false)

  // Bookmark inline-add dialog: triggered by `b`. Single-line label.
  const [bookmarkDialogOpen, setBookmarkDialogOpen] = useState(false)
  const [bookmarkAtMs, setBookmarkAtMs] = useState(0)
  const [bookmarkLabel, setBookmarkLabel] = useState('')

  // Keep a stable reference to the original index for edit/delete callbacks,
  // since `videoNotes` is filtered+sorted (its index ≠ index in `notes`).
  const videoNotes = notes
    .map((n, originalIndex) => ({ note: n, originalIndex }))
    .filter(({ note }) => note.videoTime !== undefined)
    .sort((a, b) => (a.note.videoTime ?? 0) - (b.note.videoTime ?? 0))

  // Map game events to video times once per (events, duration, meta) change.
  // Returns [] if metadata is missing, the video isn't loaded yet, or the
  // events were never provided — caller treats them as best-effort.
  //
  // Filter mode is applied here so it ripples through clustering / lanes
  // automatically; recomputing from scratch on toggle is fine because the
  // input list is tiny (<200 events) and computation is microseconds.
  const modeEvents = useMemo(() => {
    if (!gameEvents || gameEvents.length === 0 || !gameMeta || duration <= 0) return []
    const gameEndAt = typeof gameMeta.gameEndAt === 'string' ? new Date(gameMeta.gameEndAt) : gameMeta.gameEndAt
    const recordingCreatedAt = typeof gameMeta.recordingCreatedAt === 'string'
      ? new Date(gameMeta.recordingCreatedAt)
      : gameMeta.recordingCreatedAt
    const out: Array<GameEvent & { videoTime: number }> = []
    for (const ev of gameEvents) {
      // Filter mode gate. "mine" only takes isPlayer=true events.
      // "objectives" only takes OBJECTIVE_TYPES (regardless of isPlayer).
      // "all" lets everything through.
      if (filterMode === 'mine' && !ev.isPlayer) continue
      if (filterMode === 'objectives' && !OBJECTIVE_TYPES.has(ev.type)) continue
      const t = gameTimeToVideoTime({
        eventGameTimeMs: ev.gameTimeMs,
        gameEndAt,
        gameDurationSec: gameMeta.gameDurationSec,
        recordingCreatedAt,
        videoDurationSec: duration,
        startOffsetSec: gameMeta.startOffsetSec,
      })
      if (t !== null) out.push({ ...ev, videoTime: t })
    }
    return out
  }, [gameEvents, gameMeta, duration, filterMode])
  const mappedEvents = useMemo(() => modeEvents.filter((ev) => !hiddenTypes.has(ev.type)), [modeEvents, hiddenTypes])

  /**
   * Cluster same-type adjacent events into a single marker with a count
   * badge — keeps the scrubber readable when (e.g.) a teamfight kills the
   * whole team in 5 seconds. A cluster's videoTime is the time of its FIRST
   * event so clicking the marker seeks to the start of the action.
   */
  const clusteredEvents = useMemo(() => {
    if (mappedEvents.length === 0) return [] as Array<{
      type: GameEventType
      videoTime: number
      gameTimeMs: number
      label: string
      count: number
      events: Array<GameEvent & { videoTime: number }>
    }>
    // Stable order: video time, then type so same-type clusters meet.
    const sorted = [...mappedEvents].sort((a, b) => a.videoTime - b.videoTime || a.type.localeCompare(b.type))
    const clusters: Array<{
      type: GameEventType
      videoTime: number
      gameTimeMs: number
      label: string
      count: number
      events: Array<GameEvent & { videoTime: number }>
    }> = []
    for (const ev of sorted) {
      // Same-type clustering: scan back through ALL same-type clusters
      // (not just the immediate previous one) so e.g. an objective taken
      // 20s after a kill cluster still merges with another nearby kill
      // cluster instead of starting a new one.
      const sameTypeBack = clusters
        .slice()
        .reverse()
        .find((c) => c.type === ev.type && Math.abs(ev.videoTime - c.events[c.events.length - 1].videoTime) <= CLUSTER_WINDOW_SEC)
      if (sameTypeBack) {
        sameTypeBack.count += 1
        sameTypeBack.events.push(ev)
        sameTypeBack.label = `${sameTypeBack.count}× ${EVENT_LABELS[ev.type]}`
      } else {
        clusters.push({
          type: ev.type,
          videoTime: ev.videoTime,
          gameTimeMs: ev.gameTimeMs,
          label: ev.label,
          count: 1,
          events: [ev],
        })
      }
    }
    return clusters
  }, [mappedEvents])

  /**
   * Collision-avoidance pass: when two clusters (of any type) end up at
   * roughly the same X position on the scrubber, bump the later one up by
   * a row so both icons stay visible. Without this, e.g. a "kill" and a
   * "death" both at game time 12:30 would render on top of each other
   * since they share lane Y=-16. Computes a per-cluster `stackOffset` in
   * px (always non-positive — markers stack upward).
   */
  const positionedClusters = useMemo(() => {
    if (clusteredEvents.length === 0) return [] as Array<typeof clusteredEvents[number] & { stackOffset: number }>
    const sorted = [...clusteredEvents].sort((a, b) => a.videoTime - b.videoTime)
    const placed: Array<typeof clusteredEvents[number] & { stackOffset: number }> = []
    for (const c of sorted) {
      // All previously-placed clusters within the collision window are
      // potential physical collisions, regardless of type — the icons take
      // up the same screen space even when they're conceptually in
      // different lanes (lanes are 16px apart, icons are 20px wide).
      const nearby = placed.filter((p) => Math.abs(p.videoTime - c.videoTime) <= COLLISION_WINDOW_SEC)
      const usedTiers = new Set(nearby.map((p) => Math.round(-p.stackOffset / COLLISION_BUMP_PX)))
      let tier = 0
      while (usedTiers.has(tier)) tier++
      placed.push({ ...c, stackOffset: -tier * COLLISION_BUMP_PX })
    }
    return placed
  }, [clusteredEvents])

  /**
   * Convert mistakes (game-time seconds) into the same video-time space as
   * the game-event markers. Mistakes without `videoTimeMs` are converted
   * via the same offset pipeline as gameEvents.
   */
  const mappedMistakes = useMemo(() => {
    if (!mistakes || mistakes.length === 0 || duration <= 0) return []
    const out: Array<Mistake & { videoTime: number; playFrom: number }> = []
    for (const m of mistakes) {
      if (layers ? !layers[layerOfMistake(m)] : (!showAutoDetected && m.autoDetected)) continue
      // Prefer the stored videoTimeMs (saved at marker creation). Fall back
      // to recomputing through the gameMeta pipeline when missing.
      let videoTime: number | null = null
      if (typeof m.videoTimeMs === 'number' && m.videoTimeMs >= 0) {
        videoTime = m.videoTimeMs / 1000
      } else if (gameMeta) {
        const gameEndAt = typeof gameMeta.gameEndAt === 'string' ? new Date(gameMeta.gameEndAt) : gameMeta.gameEndAt
        const recordingCreatedAt = typeof gameMeta.recordingCreatedAt === 'string'
          ? new Date(gameMeta.recordingCreatedAt)
          : gameMeta.recordingCreatedAt
        videoTime = gameTimeToVideoTime({
          eventGameTimeMs: m.gameTimeSec * 1000,
          gameEndAt,
          gameDurationSec: gameMeta.gameDurationSec,
          recordingCreatedAt,
          videoDurationSec: duration,
          startOffsetSec: gameMeta.startOffsetSec,
        })
      }
      if (videoTime !== null && videoTime >= 0 && videoTime <= duration) {
        // 20/11: an error dated from a death plays from 45 s before it (the stored time does not change).
        const lead = m.gameTimeSec - mistakePlayFromSec({ gameTimeSec: m.gameTimeSec, tagSlug: m.tag?.slug, autoDetected: m.autoDetected })
        out.push({ ...m, videoTime, playFrom: Math.max(0, videoTime - lead) })
      }
    }
    return out
  }, [mistakes, showAutoDetected, gameMeta, duration, layers])

  // The record player's panel (R-1, 29/11): P shows it again on the last side used; Shift+P and « Panneau ▸ » switch.
  const lastSideRef = useRef<'left' | 'right'>(sidebarPosition === 'left' ? 'left' : 'right')
  useEffect(() => {
    if (sidebarPosition === 'hidden') return
    lastSideRef.current = sidebarPosition
    try { localStorage.setItem('nm.player.sideLast', sidebarPosition) } catch { /* per-device convenience */ }
  }, [sidebarPosition])
  const togglePanel = useCallback(() => {
    setSidebarPosition((pos) => {
      if (pos !== 'hidden') return 'hidden'
      try { const v = localStorage.getItem('nm.player.sideLast'); if (v === 'left' || v === 'right') return v } catch { /* per-device convenience */ }
      return lastSideRef.current
    })
  }, [])
  const switchPanelSide = useCallback(() => {
    setSidebarPosition((pos) => (pos === 'hidden' ? lastSideRef.current : pos === 'left' ? 'right' : 'left'))
  }, [])
  // « Panneau » in fullscreen: a click shows / hides; a double-click (its 2nd click) undoes the 1st and locks / unlocks.
  const fsPanelClick = useCallback((e: { detail: number }) => {
    if (e.detail === 2) {
      const next = !fsPanelLockedRef.current
      setFsPanelLocked(next)
      try { localStorage.setItem('nm.player.fsPanelLocked', next ? '1' : '0') } catch { /* per-device convenience */ }
      const before = panelBeforeClick.current
      setSidebarPosition(next && before === 'hidden' ? lastSideRef.current : before)
      return
    }
    if (e.detail > 2) return
    setSidebarPosition((pos) => { panelBeforeClick.current = pos; return pos })
    togglePanel()
  }, [togglePanel])

  const cycleSidebar = useCallback(() => {
    setSidebarPosition((pos) => {
      if (pos === 'right') return 'left'
      if (pos === 'left') return 'hidden'
      return 'right'
    })
  }, [])

  // Bring the sidebar back (if hidden) and make sure a section is enabled —
  // used when the user triggers an action (mark / mistake / bookmark) so the
  // relevant section is immediately visible instead of staying filtered out.
  const revealSidebar = useCallback((section: SidebarSection) => {
    setVisibleSections((prev) => (prev.has(section) ? prev : new Set(prev).add(section)))
    setSidebarPosition((pos) => (pos === 'hidden' ? 'right' : pos))
  }, [])

  // ── Playback helpers ────────────────────────────────────────────────────────

  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) {
      v.play()
      setFlashIcon('play')
    } else {
      v.pause()
      setFlashIcon('pause')
    }
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
    flashTimerRef.current = setTimeout(() => setFlashIcon(null), 500)
  }, [])

  // Clean up flash timer on unmount
  useEffect(() => () => { if (flashTimerRef.current) clearTimeout(flashTimerRef.current) }, [])

  const skip = useCallback((delta: number) => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta))
  }, [])

  const seekBy = useCallback((deltaMs: number) => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + deltaMs / 1000))
  }, [])

  const changeSpeed = useCallback((s: number) => {
    setSpeed(s)
    if (videoRef.current) videoRef.current.playbackRate = s
  }, [])

  const seekTo = useCallback((time: number) => {
    if (!videoRef.current) return
    videoRef.current.currentTime = time
    videoRef.current.play().catch(() => {})
  }, [])

  // Deep-link seek: when a parent passes `seekToGameTimeSec` (e.g. the Lane
  // Phase Comparator jumping to the 12-min dip), map it to video time via the
  // same offset pipeline the event markers use, then seek + play. Applied
  // once per distinct value, and only after metadata is ready (duration>0).
  /** The recording's offset (eventSync.deriveOffsetSec: videoT = gameT − offset), 0 without metadata. */
  const currentOffsetSec = (): number => {
    if (!gameMeta) return 0
    const off = deriveOffsetSec({
      gameEndAt: typeof gameMeta.gameEndAt === 'string' ? new Date(gameMeta.gameEndAt) : gameMeta.gameEndAt,
      gameDurationSec: gameMeta.gameDurationSec,
      recordingCreatedAt: typeof gameMeta.recordingCreatedAt === 'string' ? new Date(gameMeta.recordingCreatedAt) : gameMeta.recordingCreatedAt,
      videoDurationSec: videoRef.current?.duration || duration,
      startOffsetSec: gameMeta.startOffsetSec,
    })
    return Number.isFinite(off) ? off : 0
  }

  /** Game time → video time (the event markers' offset pipeline, else clamped). Null before metadata. */
  const gameToVideo = useCallback((gameSec: number): number | null => {
    if (!gameMeta || duration <= 0) return null
    const gameEndAt = typeof gameMeta.gameEndAt === 'string' ? new Date(gameMeta.gameEndAt) : gameMeta.gameEndAt
    const recordingCreatedAt = typeof gameMeta.recordingCreatedAt === 'string' ? new Date(gameMeta.recordingCreatedAt) : gameMeta.recordingCreatedAt
    let vt = gameTimeToVideoTime({
      eventGameTimeMs: gameSec * 1000,
      gameEndAt,
      gameDurationSec: gameMeta.gameDurationSec,
      recordingCreatedAt,
      videoDurationSec: duration,
      startOffsetSec: gameMeta.startOffsetSec,
    })
    if (vt === null) {
      // Outside the recording: clamp the same mapping (videoT = gameT − offset) to the video's ends.
      vt = gameSec - currentOffsetSec()
    }
    return Math.max(0, Math.min(duration, vt))
  }, [gameMeta, duration]) // eslint-disable-line react-hooks/exhaustive-deps -- currentOffsetSec reads gameMeta and duration

  // « Fiches matchup »: the strong-timing windows in video time (bar), none before the video's metadata.
  const barTimingWindows = useMemo(() => (timingWindows ?? []).flatMap((w) => {
    const start = gameToVideo(w.startSec), end = gameToVideo(w.endSec)
    return start != null && end != null && end > start ? [{ start, end, tone: w.tone, label: w.label }] : []
  }), [timingWindows, gameToVideo])
  useEffect(() => {
    if (pauseRequest) videoRef.current?.pause()
  }, [pauseRequest])
  // The micro-review moment's window in video time; playback stops at its end once, after a seek into it.
  const clipVideo = useMemo(() => {
    if (!clip) return null
    const start = gameToVideo(clip.startSec), end = gameToVideo(clip.endSec)
    if (start == null || end == null) return null
    return { start, end }
  }, [clip, gameToVideo])
  const stopAtRef = useRef<number | null>(null)
  useEffect(() => {
    if (!seekVideo || !videoRef.current) return
    videoRef.current.currentTime = seekVideo.ms / 1000
    setCurrentTime(seekVideo.ms / 1000)
  }, [seekVideo?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- once per request
  // ── Clip mode of the single player (DECISIONS 21/11 « Mode clip, nouvelle interface ») ──
  const clipMode = !!layers && !!clipRecordingId
  const [clipOn, setClipOn] = useState(false)
  const [clipSel, setClipSel] = useState<ClipRange>({ startMs: 0, endMs: 30_000 })
  // On hold: the playhead was used; the handles stay in place, dimmed, until one is grabbed again.
  const [clipHold, setClipHold] = useState(false)
  const [clipDialog, setClipDialog] = useState(false)
  const clipDragging = useRef(false)
  const clipSavedRef = useRef(false)
  const clipDurMs = () => Math.round((videoRef.current?.duration || duration) * 1000)
  const openClip = (r?: ClipRange | null) => {
    const sel = r ?? defaultClipRange((videoRef.current?.currentTime ?? currentTime) * 1000, clipDurMs())
    setClipSel(sel)
    setClipHold(false)
    setClipDialog(false)
    clipSavedRef.current = false
    setClipOn(true)
    if (videoRef.current && r) { videoRef.current.currentTime = sel.startMs / 1000; setCurrentTime(sel.startMs / 1000) }
  }
  const closeClip = () => { setClipOn(false); setClipDialog(false); setClipHold(false) }
  useEffect(() => { onClipModeChange?.(clipOn) }, [clipOn]) // eslint-disable-line react-hooks/exhaustive-deps -- reports the mode only
  useEffect(() => {
    if (!clipOpen || !clipMode) return
    const w = clipOpen.gameWindow
    if (w) {
      const s = gameToVideo(w.startSec), e = gameToVideo(w.endSec)
      openClip(s != null && e != null ? dragClipHandle({ startMs: Math.round(s * 1000), endMs: Math.round(s * 1000) + 1000 }, 'end', e * 1000, clipDurMs()) : null)
    } else openClip(clipOpen.range ?? null)
  }, [clipOpen?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- once per request
  // Keys: C opens / closes; in it, I / O set a bound at the current time, Entrée validates, Échap cancels.
  useEffect(() => {
    if (!clipMode) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) return
      if (clipDialog || e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (!clipOn) { if (k === 'c') { e.preventDefault(); openClip() } return }
      const now = (videoRef.current?.currentTime ?? 0) * 1000
      if (k === 'c' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeClip() }
      else if (e.key === 'Enter') { e.preventDefault(); setClipDialog(true) }
      else if (k === 'i') { e.preventDefault(); setClipSel((r) => setClipIn(r, now, clipDurMs())); setClipHold(false) }
      else if (k === 'o') { e.preventDefault(); setClipSel((r) => setClipOut(r, now, clipDurMs())); setClipHold(false) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }) // re-bound each render: it reads the current selection

  // « ↻ Aperçu »: starts the loop at the selection's start.
  useEffect(() => {
    if (!loopRange || !videoRef.current) return
    videoRef.current.currentTime = loopRange.startMs / 1000
    videoRef.current.play().catch(() => {})
  }, [loopRange?.startMs, loopRange?.endMs]) // eslint-disable-line react-hooks/exhaustive-deps -- once per selection
  useEffect(() => {
    if (!layers) return
    const sync = () => {
      const on = !!document.fullscreenElement && document.fullscreenElement === containerRef.current
      setIsFullscreen((was) => {
        // R-12 (29/11): a bar hidden in fullscreen comes back in the windowed player.
        if (was && !on) setBarHidden(false)
        return on
      })
    }
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [layers, setBarHidden])
  // The record player's panel on entering / leaving fullscreen (fsPanelLocked above).
  useEffect(() => {
    if (!layers || !sidePanel) return
    if (isFullscreen) {
      setSidebarPosition((pos) => {
        fsSavedPos.current = pos
        if (!fsPanelLockedRef.current) return 'hidden'
        return pos === 'hidden' ? lastSideRef.current : pos
      })
    } else if (fsSavedPos.current) {
      const pos = fsSavedPos.current
      fsSavedPos.current = null
      setSidebarPosition(pos)
    }
  }, [isFullscreen, layers, sidePanel])
  // Beta.20: the side panel takes the player's height (video + bar).
  useEffect(() => {
    const el = containerRef.current
    if (!layers || !el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (el.offsetHeight > 0) useReviewPlayerStore.setState({ playerHeight: el.offsetHeight }) })
    ro.observe(el)
    return () => { ro.disconnect(); useReviewPlayerStore.setState({ playerHeight: null }) }
  }, [layers])

  // « Prise de note » (N) is defined further down; the hotkey calls it through this ref.
  const markRef = useRef<(() => void) | null>(null)
  // Review v2 « Prise de note » pop-over (spec § 21): open at a time, the video paused.
  const [noteAt, setNoteAt] = useState<number | null>(null)
  const openNoteRef = useRef<(() => void) | null>(null)
  openNoteRef.current = () => {
    videoRef.current?.pause()
    setNoteAt(videoRef.current?.currentTime ?? 0)
  }

  const appliedSeekRef = useRef<string | null>(null)
  useEffect(() => {
    if (seekToGameTimeSec == null) return
    const key = `${seekToGameTimeSec}:${seekNonce ?? 0}`
    if (appliedSeekRef.current === key) return
    const clamped = gameToVideo(seekToGameTimeSec)
    if (clamped == null) return
    if (videoRef.current) {
      videoRef.current.currentTime = clamped
      videoRef.current.play().catch(() => {})
    }
    setCurrentTime(clamped)
    // A seek inside the moment's window plays to its end, then stops.
    stopAtRef.current = clipVideo && clamped >= clipVideo.start - 1 && clamped < clipVideo.end ? clipVideo.end : null
    appliedSeekRef.current = key
  }, [seekToGameTimeSec, seekNonce, gameToVideo, clipVideo])

  // ── Progress bar interaction (drag scrub + zoom) ─────────────────────────────

  const getTimeFromClientX = useCallback((clientX: number): number => {
    const v = videoRef.current
    if (!progressRef.current || !v) return 0
    const d = isFinite(v.duration) ? v.duration : duration
    if (d === 0) return 0
    const rect = progressRef.current.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))

    if (zoomLevel === 1) {
      return ratio * d
    }
    const windowDur = d / zoomLevel
    const ct = v.currentTime
    const windowStart = Math.max(0, Math.min(d - windowDur, ct - windowDur / 2))
    return Math.max(0, Math.min(d, windowStart + ratio * windowDur))
  }, [duration, zoomLevel])

  const handleProgressMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    const v = videoRef.current
    if (!v) return
    isDraggingRef.current = true
    const t = getTimeFromClientX(e.clientX)
    v.currentTime = t
    setCurrentTime(t)
  }, [getTimeFromClientX])

  const handleProgressHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!progressRef.current) return
    const rect = progressRef.current.getBoundingClientRect()
    setHoverX(e.clientX - rect.left)
    setHoverTime(getTimeFromClientX(e.clientX))
  }

  // Global mouse move/up for drag scrub and clip handle drag
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (isDraggingRef.current) {
        const v = videoRef.current
        if (!progressRef.current || !v) return
        const d = isFinite(v.duration) ? v.duration : 0
        if (d === 0) return
        const rect = progressRef.current.getBoundingClientRect()
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
        let t: number
        if (zoomLevel === 1) {
          t = ratio * d
        } else {
          const windowDur = d / zoomLevel
          const windowStart = Math.max(0, Math.min(d - windowDur, v.currentTime - windowDur / 2))
          t = Math.max(0, Math.min(d, windowStart + ratio * windowDur))
        }
        v.currentTime = t
        setCurrentTime(t)
      }

      if (draggingHandleRef.current && clipRange && onClipRangeChange) {
        const v = videoRef.current
        if (!progressRef.current || !v) return
        const d = isFinite(v.duration) ? v.duration : 0
        if (d === 0) return
        const dMs = d * 1000
        const rect = progressRef.current.getBoundingClientRect()
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
        const tMs = ratio * dMs

        if (draggingHandleRef.current === 'start') {
          onClipRangeChange({ startMs: Math.min(tMs, clipRange.endMs - 500), endMs: clipRange.endMs })
        } else if (draggingHandleRef.current === 'end') {
          onClipRangeChange({ startMs: clipRange.startMs, endMs: Math.max(tMs, clipRange.startMs + 500) })
        } else if (draggingHandleRef.current === 'body') {
          const dur = clipRange.endMs - clipRange.startMs
          const newStart = Math.max(0, Math.min(dMs - dur, tMs - dragOffsetMsRef.current))
          onClipRangeChange({ startMs: newStart, endMs: newStart + dur })
        }
      }
    }
    const onUp = () => {
      isDraggingRef.current = false
      draggingHandleRef.current = null
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [zoomLevel, clipRange, onClipRangeChange])

  // ── Volume ───────────────────────────────────────────────────────────────────

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = parseFloat(e.target.value)
    setVolume(v)
    if (videoRef.current) {
      videoRef.current.volume = v
      videoRef.current.muted = v === 0
      setMuted(v === 0)
    }
  }

  // Reads the element rather than the `muted` state: the keyboard handler
  // below keeps this function between renders.
  const toggleMute = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    const next = !v.muted
    v.muted = next
    setMuted(next)
  }, [])

  // ── Fullscreen ───────────────────────────────────────────────────────────────
  // SECTION-BOUNDED fullscreen: the player goes position:fixed within
  // the content area (left:16rem matches the sidebar) instead of using
  // the native Fullscreen API which covered the whole window and hid the
  // sidebar / drag region. ESC still exits.
  //
  // We DO NOT swap the JSX subtree, so the same <video> stays mounted
  // (no playback reset on toggle).

  const toggleFullscreen = () => {
    // Review player (beta.20 bug « the image stays inside the window »): the real fullscreen of the player's container
    // (Fullscreen API; Electron takes the whole screen), with its bar and pop-overs inside; Esc leaves it.
    if (layers) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      else void containerRef.current?.requestFullscreen?.().catch(() => {})
      return
    }
    setIsFullscreen((prev) => !prev)
  }

  // Retry loading when duration stays at 0 — usually means the file was loaded
  // before ffmpeg/remux finished writing the moov atom. We retry once at 3s,
  // and again at 8s; after that we show a clear "still finalizing" message
  // (the parent panel also subscribes to recording:ready and will reload us).
  useEffect(() => {
    retryCountRef.current = 0
    setAwaitingMetadata(false)
  }, [src])

  useEffect(() => {
    if (duration > 0) {
      setAwaitingMetadata(false)
      return
    }
    if (videoError) return
    const timer = setTimeout(() => {
      const v = videoRef.current
      if (!v || v.duration > 0) return
      if (retryCountRef.current < 3) {
        retryCountRef.current++
        try { v.load() } catch { /* ignore */ }
      }
      // After the first retry (3s), surface the "still loading" state.
      setAwaitingMetadata(true)
    }, retryCountRef.current === 0 ? 3000 : 4000)
    return () => clearTimeout(timer)
  }, [duration, videoError, src])

  // ESC exits our custom section-fullscreen mode (mirrors the native API
  // UX so the user's muscle memory still works).
  useEffect(() => {
    if (!isFullscreen || layers) return // the real fullscreen handles Esc itself
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [isFullscreen, layers])

  // Auto-hide controls in fullscreen after 2.5s of mouse idle. Any mouse
  // move re-shows them and resets the timer. Hover over the controls bar
  // itself also keeps them visible (handled via onMouseEnter on the bar).
  const showControlsTemporarily = useCallback(() => {
    setControlsHidden(false)
    if (controlsHideTimerRef.current) clearTimeout(controlsHideTimerRef.current)
    if (!isFullscreen || layers) return
    controlsHideTimerRef.current = setTimeout(() => setControlsHidden(true), 2500)
  }, [isFullscreen, layers])

  useEffect(() => {
    if (!isFullscreen) {
      // Leaving fullscreen — always show controls again.
      setControlsHidden(false)
      if (controlsHideTimerRef.current) clearTimeout(controlsHideTimerRef.current)
      return
    }
    // Entering fullscreen — start the hide timer.
    showControlsTemporarily()
    return () => {
      if (controlsHideTimerRef.current) clearTimeout(controlsHideTimerRef.current)
    }
  }, [isFullscreen, showControlsTemporarily])

  // ── Mistake / bookmark dialogs (also opened by the X and B shortcuts) ────

  /**
   * Open the inline "+ Mistake" dialog anchored at the current video time.
   * Computes the in-game seconds from the recording offset so the saved
   * mistake is anchored to game time (re-aligns even if the user re-records
   * the same game later).
   */
  const openMistakeDialog = useCallback(() => {
    const v = videoRef.current
    if (!v || !gameMeta) return
    v.pause()
    // The player's CURRENT time, as game time (beta.20 bug: it opened at 0:00). videoT = gameT − offset (eventSync), so
    // gameT = videoT + offset, with the same plausibility rules as the markers (a bad stored offset is ignored).
    const gameSec = Math.max(0, Math.floor(v.currentTime + currentOffsetSec()))
    setMistakeAtSec(gameSec)
    setMistakeTagId('')
    setMistakeNote('')
    setMistakeSeverity(2)
    setMistakeDialogOpen(true)
    revealSidebar('mistakes')
  }, [gameMeta, revealSidebar]) // eslint-disable-line react-hooks/exhaustive-deps -- currentOffsetSec reads gameMeta and the video

  // Échap closes the Erreur / Repère pop-over wherever the focus is inside it (like the note's).
  useEffect(() => {
    if (!mistakeDialogOpen && !bookmarkDialogOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation()
      setMistakeDialogOpen(false); setBookmarkDialogOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [mistakeDialogOpen, bookmarkDialogOpen])

  const openBookmarkDialog = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    v.pause()
    setBookmarkAtMs(Math.floor(v.currentTime * 1000))
    setBookmarkLabel('')
    setBookmarkDialogOpen(true)
    revealSidebar('bookmarks')
  }, [revealSidebar])

  // ── Keyboard shortcuts ───────────────────────────────────────────────────────

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Never while typing, nor inside a dialog or pop-over (its own keys: Entrée, Échap, Espace on a button).
      const el = e.target as HTMLElement | null
      if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable || el.closest?.('[role="dialog"]'))) return
      // Ctrl / Cmd shortcuts belong to the app (AltGr, i.e. Ctrl+Alt, still types [ ] on AZERTY).
      if ((e.ctrlKey || e.metaKey) && !e.altKey) return
      // Letters are matched whatever the case (Caps Lock, Shift: R-10, 29/11); symbols and named keys as they come.
      switch (e.key.length === 1 ? e.key.toLowerCase() : e.key) {
        case ' ': e.preventDefault(); togglePlay(); break
        case 'ArrowLeft': e.preventDefault(); skip(-5); break
        case 'ArrowRight': e.preventDefault(); skip(5); break
        case 'j': skip(-10); break
        case 'l': skip(10); break
        case 'k': togglePlay(); break
        case 'm': toggleMute(); break
        case 'f': toggleFullscreen(); break
        // Échap leaves the player's fullscreen (the browser does it too; this also covers a shell that would not).
        case 'Escape': if (layers && document.fullscreenElement && document.fullscreenElement === containerRef.current) void document.exitFullscreen().catch(() => {}); break
        case 'n':
          // The Review's player (spec § 19): N = « Prise de note ». Elsewhere it still cycles the sidebar.
          if (layers && onTakeNote) { e.preventDefault(); openNoteRef.current?.() }
          else if (layers && !readonly) { e.preventDefault(); markRef.current?.() } else cycleSidebar()
          break
        case 'p':
          // The Review's player (spec § 19): P hides / shows the right panel.
          // P hides / shows the panel, Shift+P switches its side (DECISIONS 29/11, review R-1).
          if (layers && onTogglePanel) { e.preventDefault(); if (e.shiftKey) onToggleSide?.(); else onTogglePanel() }
          else if (layers && sidePanel) { e.preventDefault(); if (e.shiftKey) switchPanelSide(); else togglePanel() }
          break
        case 'e':
          // The Review's player (spec § 19): E = « Erreur » at the current time (opens the tag picker).
          if (layers && onAddMistake && gameMeta) { e.preventDefault(); openMistakeDialog() }
          break
        case 'h':
          if (layers) { e.preventDefault(); setBarHidden((b) => !b); break }
          // Shortcut to directly TOGGLE the sidebar visibility (hide ↔ show on right).
          // Different from N (cycle right→left→hidden→right) — H is the one-shot
          // "give me back screen space NOW" key. Works in both windowed and
          // fullscreen now that the sidebar exists in both.
          setSidebarPosition((pos) => pos === 'hidden' ? 'right' : 'hidden')
          break
        case '[': seekBy(-1000); break
        case ']': seekBy(1000); break
        case ',': changeSpeed(Math.max(SPEEDS[0], SPEEDS[SPEEDS.indexOf(speed) - 1] ?? speed)); break
        case '.': changeSpeed(Math.min(SPEEDS[SPEEDS.length - 1], SPEEDS[SPEEDS.indexOf(speed) + 1] ?? speed)); break
        case '+': case '=': setZoomLevel((z) => {
          const i = ZOOM_LEVELS.indexOf(z)
          return ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, i + 1)] ?? z
        }); break
        case '-': setZoomLevel((z) => {
          const i = ZOOM_LEVELS.indexOf(z)
          return ZOOM_LEVELS[Math.max(0, i - 1)] ?? z
        }); break
        case 'x':
          // Mistake tag at current video time — opens the inline dialog.
          // 'x' chosen because 'm' is mute and 'b' will be Bookmark.
          if (onAddMistake && gameMeta) {
            e.preventDefault()
            openMistakeDialog()
          }
          break
        case 'b':
          // Free bookmark at current video time. Works on any recording,
          // even orphans (no Game / gameMeta needed).
          if (onAddBookmark) {
            e.preventDefault()
            openBookmarkDialog()
          }
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, skip, seekBy, speed, changeSpeed, isFullscreen, cycleSidebar, onAddMistake, gameMeta, onAddBookmark, toggleMute, openMistakeDialog, openBookmarkDialog, layers, readonly, onTakeNote, onTogglePanel, sidePanel, onToggleSide, togglePanel, switchPanelSide]) // eslint-disable-line react-hooks/exhaustive-deps -- toggleFullscreen only reads layers and the container

  // ── Mark moment ──────────────────────────────────────────────────────────────

  markRef.current = () => handleMarkMoment()
  const handleMarkMoment = () => {
    if (!videoRef.current) return
    videoRef.current.pause()
    setMarkedAt(videoRef.current.currentTime)
    setMarking(true)
    setPendingNote('')
    revealSidebar('notes')
    setTimeout(() => markInputRef.current?.focus(), 50)
  }

  const confirmMark = () => {
    if (!pendingNote.trim()) return
    onAddNote?.({
      time: fmt(markedAt),
      note: pendingNote.trim(),
      videoTime: markedAt,
    })
    setMarking(false)
    setPendingNote('')
  }

  // ── Mistake dialog handlers (openers above the keyboard shortcuts) ─────

  async function saveMistake() {
    if (!onAddMistake || !mistakeTagId) return
    setSavingMistake(true)
    try {
      const v = videoRef.current
      const videoMs = v ? Math.floor(v.currentTime * 1000) : undefined
      await onAddMistake({
        tagId: mistakeTagId,
        gameTimeSec: mistakeAtSec,
        videoTimeMs: videoMs,
        note: mistakeNote.trim() || undefined,
        severity: mistakeSeverity,
      })
      setMistakeDialogOpen(false)
    } finally {
      setSavingMistake(false)
    }
  }

  async function saveBookmark() {
    if (!onAddBookmark) return
    await onAddBookmark({ videoTimeMs: bookmarkAtMs, label: bookmarkLabel.trim() || undefined })
    setBookmarkDialogOpen(false)
  }

  // ── Note edit / delete ───────────────────────────────────────────────────────

  const startEditNote = (index: number, currentText: string) => {
    setEditingNoteIndex(index)
    setEditingNoteText(currentText)
  }
  const commitEditNote = () => {
    if (editingNoteIndex !== null && editingNoteText.trim()) {
      onEditNote?.(editingNoteIndex, editingNoteText.trim())
    }
    setEditingNoteIndex(null)
    setEditingNoteText('')
  }
  const cancelEditNote = () => {
    setEditingNoteIndex(null)
    setEditingNoteText('')
  }
  const handleDeleteNote = (index: number) => {
    onDeleteNote?.(index)
    if (editingNoteIndex === index) cancelEditNote()
  }

  // When zoomed, compute a window of [windowStart, windowEnd] centered on currentTime
  const windowDur = duration > 0 ? duration / zoomLevel : 0
  const windowStart = duration > 0
    ? Math.max(0, Math.min(duration - windowDur, currentTime - windowDur / 2))
    : 0
  const windowEnd = windowStart + windowDur

  const timeToPercent = (t: number): number => {
    if (duration === 0) return 0
    if (zoomLevel === 1) return (t / duration) * 100
    if (windowDur === 0) return 0
    return Math.max(0, Math.min(100, ((t - windowStart) / windowDur) * 100))
  }

  const progress = timeToPercent(currentTime)

  if (videoError) {
    return (
      <div className="flex aspect-video max-h-[60vh] flex-col items-center justify-center gap-1.5 rounded-md border border-rule bg-surface px-6 text-center" data-testid="video-file-not-found">
        <p className="text-[15px] font-semibold text-ink-hi">{i18n.t('record.player.fileNotFound')}</p>
        <p className="max-w-sm text-[13px] text-ink">
          {i18n.t('record.player.fileNotFoundDesc')}
        </p>
        {fileMissingActions && <div className="mt-3 flex flex-wrap items-center justify-center gap-2" data-testid="video-file-not-found-actions">{fileMissingActions}</div>}
      </div>
    )
  }

  // ── Reusable note row (edit / delete inline) ────────────────────────────────

  // Note row UX:
  //   - Click the timestamp pill → seek to that moment in the video.
  //   - Click anywhere on the note TEXT itself → enters inline edit mode.
  //     (commits on Enter / blur, cancels on Escape — no extra buttons needed)
  //   - A trash icon appears on hover to delete the note.
  // This mirrors the inline (non-fullscreen) editing UX — the user just clicks
  // the text and types, no tiny pencil button to aim at.
  const renderNoteRow = (note: TimelineNote, originalIndex: number) => {
    const isEditing = editingNoteIndex === originalIndex
    const canEdit = !readonly && !!onEditNote
    const canDelete = !readonly && !!onDeleteNote
    return (
      <div key={originalIndex} className="flex items-start gap-2 group/note">
        <button
          onClick={() => seekTo(note.videoTime!)}
          className="shrink-0 rounded px-1.5 py-0.5 tabular-nums text-[10px] text-brand bg-brand/10 hover:bg-brand/20 transition-colors"
        >
          ▶ {fmt(note.videoTime!)}
        </button>
        {isEditing ? (
          <input
            autoFocus
            type="text"
            value={editingNoteText}
            onChange={(e) => setEditingNoteText(e.target.value)}
            onBlur={commitEditNote}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); commitEditNote() }
              if (e.key === 'Escape') { e.preventDefault(); cancelEditNote() }
            }}
            className="flex-1 min-w-0 bg-transparent border-b border-brand/40 text-xs text-ink-hi focus:outline-none focus:border-brand py-0.5"
          />
        ) : (
          <>
            {canEdit ? (
              <button
                type="button"
                onClick={() => startEditNote(originalIndex, note.note)}
                title={i18n.t('record.player.clickToEdit')}
                className="text-ink leading-tight pt-0.5 text-xs flex-1 break-words text-left hover:text-ink-hi transition-colors cursor-text"
              >
                {note.note}
              </button>
            ) : (
              <span className="text-ink leading-tight pt-0.5 text-xs flex-1 break-words">{note.note}</span>
            )}
            {canDelete && (
              <button
                onClick={() => handleDeleteNote(originalIndex)}
                title={i18n.t('record.player.deleteNote')}
                className="opacity-0 group-hover/note:opacity-100 transition-opacity shrink-0 text-ink-low hover:text-fatale p-0.5"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </>
        )}
      </div>
    )
  }

  // ── Mark input (used both inline and in sidebar) ─────────────────────────────

  const markInputBlock = marking && (
    <div className="flex items-center gap-2 rounded-lg border border-brand/40 bg-brand/5 p-2.5">
      <Bookmark className="h-3.5 w-3.5 text-brand shrink-0" />
      <span className="text-xs tabular-nums text-brand shrink-0 bg-brand/10 rounded px-1.5 py-0.5">
        {fmt(markedAt)}
      </span>
      <input
        ref={markInputRef}
        autoFocus
        type="text"
        value={pendingNote}
        onChange={(e) => setPendingNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') confirmMark()
          if (e.key === 'Escape') { setMarking(false); setPendingNote('') }
        }}
        placeholder={i18n.t('record.player.describeMoment')}
        className="flex-1 bg-transparent text-sm text-ink-hi placeholder:text-ink-low focus:outline-none min-w-0"
      />
      <button
        aria-label={i18n.t('common.confirm')}
        onClick={confirmMark}
        disabled={!pendingNote.trim()}
        className="text-win hover:opacity-80 disabled:opacity-30 transition-opacity shrink-0"
      >
        <Check className="h-4 w-4" />
      </button>
      <button
        onClick={() => { setMarking(false); setPendingNote('') }}
        className="text-ink-low hover:text-fatale transition-colors shrink-0"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )

  // ── Reusable dialog blocks (rendered inside the sidebar in both modes) ──

  // Direction A pop-overs (record-player-3 « Prise de note et repère », « Taguer une erreur »).
  const bookmarkDialogBlock = bookmarkDialogOpen && (
    <div className="space-y-2.5" data-testid="bookmark-popover-body">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-ink-hi">{i18n.t('recordPlayer.bookmarkAt', { time: fmt(bookmarkAtMs / 1000) })}</span>
        <button type="button" onClick={() => setBookmarkDialogOpen(false)} className="-mr-1.5 flex h-6 w-6 items-center justify-center rounded-md text-ink-low hover:bg-surface hover:text-ink-hi" title={i18n.t('record.player.closeEsc')} aria-label={i18n.t('record.player.closeEsc')}>
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="flex items-center gap-2">
        <input
          autoFocus
          type="text"
          value={bookmarkLabel}
          onChange={(e) => setBookmarkLabel(e.target.value)}
          placeholder={i18n.t('record.player.labelOptional')}
          aria-label={i18n.t('record.player.labelOptional')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); void saveBookmark() }
            if (e.key === 'Escape') { e.preventDefault(); setBookmarkDialogOpen(false) }
          }}
          className="h-8 min-w-0 flex-1 rounded-md border border-field bg-ground px-2.5 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none"
        />
        <button type="button" onClick={() => void saveBookmark()} data-testid="bookmark-save"
          className="h-8 shrink-0 rounded-md border border-rule-strong px-3 text-[13px] font-semibold text-ink-hi hover:border-brand">
          {i18n.t('record.player.save')}
        </button>
      </div>
    </div>
  )

  const mistakeDialogBlock = mistakeDialogOpen && (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-ink-hi">{i18n.t('recordPlayer.mistakeAt', { time: fmt(mistakeAtSec) })}</span>
        <button type="button" onClick={() => setMistakeDialogOpen(false)} className="-mr-1.5 flex h-6 w-6 items-center justify-center rounded-md text-ink-low hover:bg-surface hover:text-ink-hi" title={i18n.t('record.player.closeEsc')} aria-label={i18n.t('record.player.closeEsc')}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tag search with auto-completion (beta.20): type, ↑ ↓, Entrée. */}
      {(mistakeTags?.length ?? 0) === 0 ? (
        <span className="text-[12px] text-ink-low">{i18n.t('record.player.noTags')}</span>
      ) : (
        <TagAutocomplete tags={mistakeTags ?? []} autoFocus placeholder={i18n.t('recordPlayer.tagSearch')}
          value={(mistakeTags ?? []).find((t) => t.id === mistakeTagId) ?? null} onPick={(t) => setMistakeTagId(t.id)} />
      )}

      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={i18n.t('recordPlayer.severity')}>
        <span className="mr-1 text-[12px] text-ink-low">{i18n.t('recordPlayer.severity')}</span>
        {([1, 2, 3] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={mistakeSeverity === s}
            onClick={() => setMistakeSeverity(s)}
            data-testid={`severity-${s}`}
            className={cn(
              'flex h-7 items-center gap-2 rounded-md border px-2.5 text-[12px] transition-colors',
              mistakeSeverity === s ? 'text-ink-hi' : 'border-rule text-ink hover:border-rule-strong',
            )}
            style={mistakeSeverity === s ? { borderColor: SEVERITY_COLOR[s] } : undefined}
          >
            <span className="font-bold" style={{ color: SEVERITY_COLOR[s] }}>{SEVERITY_GLYPH[s]}</span>
            {capFirst(i18n.t(`recordPlayer.sev.${s}`))}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={mistakeNote}
          onChange={(e) => setMistakeNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && mistakeTagId) { e.preventDefault(); void saveMistake() } }}
          placeholder={i18n.t('record.player.noteOptional')}
          aria-label={i18n.t('record.player.noteOptional')}
          className="h-8 min-w-0 flex-1 rounded-md border border-field bg-ground px-2.5 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void saveMistake()}
          disabled={!mistakeTagId || savingMistake}
          data-testid="mistake-save"
          className="flex h-8 shrink-0 items-center rounded-md bg-brand px-4 text-[13px] font-semibold text-ground hover:bg-ink-hi disabled:cursor-not-allowed disabled:opacity-40"
        >
          {savingMistake ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : i18n.t('record.player.save')}
        </button>
      </div>
    </div>
  )

  // ── Unified filterable sidebar (Notes + Mistakes + Bookmarks together) ──
  // Rendered in BOTH windowed and fullscreen modes so the user can watch the
  // replay and review their annotations at the same time. Unlike exclusive
  // tabs, ALL enabled sections are shown stacked at once; the chips just
  // filter which sections are listed (e.g. "mistakes only", or notes +
  // mistakes together). Sections only exist when the host page wired up the
  // corresponding feature.
  const showMistakesSection = !!onAddMistake || (mistakes?.length ?? 0) > 0
  const showBookmarksSection = !!onAddBookmark || (bookmarks?.length ?? 0) > 0
  const availableSections: Array<{ id: SidebarSection; label: string; count: number; Icon: LucideIcon }> = [
    { id: 'notes', label: i18n.t('record.player.notes'), count: videoNotes.length, Icon: MessageSquare },
    ...(showMistakesSection ? [{ id: 'mistakes' as const, label: i18n.t('record.player.mistakesLabel'), count: mappedMistakes.length, Icon: AlertTriangle }] : []),
    ...(showBookmarksSection ? [{ id: 'bookmarks' as const, label: i18n.t('record.player.marks'), count: bookmarks?.length ?? 0, Icon: Bookmark }] : []),
  ]
  const sidebarHasAnyContent = videoNotes.length > 0 || mappedMistakes.length > 0 || (bookmarks?.length ?? 0) > 0 || !!onAddNote || showMistakesSection || showBookmarksSection
  // A section is rendered when it's available AND enabled in the filter.
  // If the user turned every chip off we still show nothing (their choice).
  const sectionVisible = (id: SidebarSection) => visibleSections.has(id)

  const notesSection = (
    <section className="space-y-1.5">
      <p className="text-[9px] text-ink-low font-semibold flex items-center gap-1.5">
        <MessageSquare className="h-3 w-3" /> Notes
      </p>
      {marking && markInputBlock}
      {videoNotes.length === 0 && !marking ? (
        <p className="text-[11px] text-ink-low">
          {i18n.t('record.player.noMoments')}
          {!readonly && onAddNote && <> {i18n.t('record.player.press')} <kbd className="px-1 rounded bg-raised tabular-nums">{i18n.t('record.player.mark')}</kbd>.</>}
        </p>
      ) : (
        videoNotes.map(({ note, originalIndex }) => renderNoteRow(note, originalIndex))
      )}
    </section>
  )

  const mistakesSection = (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9px] text-grave font-semibold flex items-center gap-1.5">
          <AlertTriangle className="h-3 w-3" /> Mistakes
        </p>
        {(mistakes?.some((m) => m.autoDetected) ?? false) && (
          <button
            onClick={() => setShowAutoDetected((v) => !v)}
            title={showAutoDetected ? i18n.t('record.player.hideAuto') : i18n.t('record.player.showAuto')}
            className={cn(
              'rounded px-1.5 py-0.5 text-[9px] font-semibold   transition-colors',
              showAutoDetected ? 'bg-grave/30 text-grave' : 'bg-raised text-ink-low hover:bg-raised',
            )}
          >
            Auto {showAutoDetected ? 'on' : 'off'}
          </button>
        )}
      </div>
      {mistakeDialogBlock}
      {mappedMistakes.length === 0 && !mistakeDialogOpen ? (
        <p className="text-[11px] text-ink-low">
          {i18n.t('record.player.noMistakes')}
          {onAddMistake && <> {i18n.t('record.player.press')} <kbd className="px-1 rounded bg-raised tabular-nums">X</kbd>.</>}
        </p>
      ) : (
        mappedMistakes.map((m) => (
          <div key={m.id} className="flex items-start gap-2 group/mistake">
            <button
              onClick={() => seekTo(m.playFrom)}
              className="shrink-0 rounded px-1.5 py-0.5 tabular-nums text-[10px] text-grave bg-grave/10 hover:bg-grave/20 transition-colors"
            >
              ▶ {fmt(m.videoTime)}
            </button>
            <div className="flex-1 min-w-0">
              <p className="text-xs text-ink-hi leading-tight">
                {m.tag.label}
                {m.autoDetected && <span className="ml-1.5 text-[9px] text-ink-low">{i18n.t('record.player.auto')}</span>}
              </p>
              {m.note && <p className="text-[10px] text-ink-low break-words">{localizeDetectedNote(m.note, i18n.t as Translate)}</p>}
            </div>
            {onDeleteMistake && (
              <button
                onClick={() => onDeleteMistake(m.id)}
                title={i18n.t('record.player.deleteMistake')}
                className="opacity-0 group-hover/mistake:opacity-100 transition-opacity shrink-0 text-ink-low hover:text-fatale p-0.5"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        ))
      )}
    </section>
  )

  const bookmarksSection = (
    <section className="space-y-1.5">
      <p className="text-[9px] text-side/60 font-semibold flex items-center gap-1.5">
        <Bookmark className="h-3 w-3" /> Bookmarks
      </p>
      {bookmarkDialogBlock}
      {(bookmarks?.length ?? 0) === 0 && !bookmarkDialogOpen ? (
        <p className="text-[11px] text-ink-low">
          {i18n.t('record.player.noBookmarks')}
          {onAddBookmark && <> {i18n.t('record.player.press')} <kbd className="px-1 rounded bg-raised tabular-nums">B</kbd>.</>}
        </p>
      ) : (
        bookmarks?.map((b) => (
          <div key={b.id} className="flex items-start gap-2 group/bookmark">
            <button
              onClick={() => seekTo(b.videoTimeMs / 1000)}
              className="shrink-0 rounded px-1.5 py-0.5 tabular-nums text-[10px] text-side bg-side/10 hover:bg-side/20 transition-colors"
            >
              ▶ {fmt(b.videoTimeMs / 1000)}
            </button>
            <span className="text-xs text-ink-hi leading-tight flex-1 break-words">
              {b.label || <span className="text-ink-low italic">{i18n.t('record.player.unlabeled')}</span>}
            </span>
            {onDeleteBookmark && (
              <button
                onClick={() => onDeleteBookmark(b.id)}
                title={i18n.t('record.player.deleteBookmark')}
                className="opacity-0 group-hover/bookmark:opacity-100 transition-opacity shrink-0 text-ink-low hover:text-fatale p-0.5"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        ))
      )}
    </section>
  )

  const sidebarPanel = (
    <div
      className={cn(
        'w-72 max-w-[40vw] flex flex-col bg-ground shrink-0 self-stretch',
        sidebarPosition === 'left'
          ? 'border-r border-rule order-first'
          : 'border-l border-rule',
      )}
    >
      {/* Filter chips (one per available section) + collapse button. Each
          chip independently toggles its section, so notes + mistakes can be
          shown together, or filtered down to just one. */}
      <div className="flex items-stretch border-b border-rule">
        <div className="flex flex-1 min-w-0 items-center gap-1 px-2 py-1.5 flex-wrap">
          {availableSections.map(({ id, label, count, Icon }) => {
            const on = sectionVisible(id)
            return (
              <button
                key={id}
                onClick={() => setVisibleSections((prev) => {
                  const next = new Set(prev)
                  if (next.has(id)) next.delete(id)
                  else next.add(id)
                  return next
                })}
                title={on ? i18n.t('record.player.hideX', { x: label }) : i18n.t('record.player.showX', { x: label })}
                className={cn(
                  'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold   transition-colors',
                  on
                    ? id === 'mistakes'
                      ? 'border-grave/40 bg-grave/15 text-grave'
                      : id === 'bookmarks'
                        ? 'border-side/40 bg-side/15 text-side'
                        : 'border-brand/40 bg-brand/15 text-brand'
                    : 'border-rule text-ink-low hover:text-ink hover:bg-raised',
                )}
              >
                <Icon className="h-2.5 w-2.5 shrink-0" />
                <span>{label}</span>
                {count > 0 && <span className="opacity-60">{count}</span>}
              </button>
            )
          })}
        </div>
        <button
          onClick={() => setSidebarPosition('hidden')}
          title={i18n.t('record.player.hideSidebar')}
          className="px-2 text-ink-low hover:text-ink-hi border-l border-rule shrink-0"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Stacked sections — all enabled sections shown at once, separated by
          dividers. This lets the user read mistakes AND notes together. */}
      <div className="flex-1 overflow-y-auto px-3 py-2.5 divide-y divide-white/5 [&>section]:py-2.5 [&>section:first-child]:pt-0">
        {sectionVisible('notes') && notesSection}
        {showMistakesSection && sectionVisible('mistakes') && mistakesSection}
        {showBookmarksSection && sectionVisible('bookmarks') && bookmarksSection}
        {availableSections.every((s) => !sectionVisible(s.id)) && (
          <p className="text-[11px] text-ink-low text-center pt-6">{i18n.t('record.player.allHidden')}</p>
        )}
      </div>
    </div>
  )

  // Re-open handle shown on the right edge whenever the sidebar is hidden
  // (works in windowed and fullscreen). Prevents the "I hid the panel and
  // can't get it back" trap.
  const sidebarReopenHandle = sidebarHasAnyContent && (
    <button
      type="button"
      onClick={() => setSidebarPosition('right')}
      title={i18n.t('record.player.showPanelH')}
      className="absolute right-0 top-1/2 -translate-y-1/2 z-40 inline-flex items-center gap-1 rounded-l-md bg-brand/80 hover:bg-brand text-black px-1.5 py-3 text-[10px] font-semibold shadow-lg"
      style={{ writingMode: 'vertical-rl' }}
    >
      <PanelRight className="h-3 w-3 rotate-180" />
      <span>{i18n.t('record.player.panel')}</span>
    </button>
  )

  // ── Single layout — same DOM in/out of fullscreen so <video> stays mounted ──

  // Whether to render the video as a full-cover layer (controls overlay
  // on top, sidebar absent). True only when in fullscreen AND no sidebar.
  // Otherwise the sidebar would get covered by the absolute inset-0 layer.
  // The Review player has no sidebar of its own (its right panel is the page's): in fullscreen the video fills it.
  const videoCoversScreen = isFullscreen && (sidebarPosition === 'hidden' || !!layers)
  const sidebarVisible = sidebarPosition !== 'hidden' && sidebarHasAnyContent

  // Review v2 (DECISIONS 21/11, spec § 19): the v2 bar, its markers by layer (bookmarks: a micro-review moment or a
  // « Prise de note »; mistakes: mine or detected; game events), each layer as the Filtres menu says.
  const v2 = !!layers
  // Direction A (29/11): a mistake's marker is its severity glyph (`?!` `?` `??`).
  const barMarkers: BarMarker[] = !layers ? [] : [
    ...(bookmarks ?? []).map((b): BarMarker => ({ time: b.videoTimeMs / 1000, layer: isMicroReviewBookmark(b) ? 'microReview' : 'notes', label: b.label ?? i18n.t('record.player.bookmark') })),
    // 10/12: a mistake dated from a death plays from its lead-in (playFrom): drawn as a band up to it.
    ...mappedMistakes.map((m): BarMarker => ({ time: m.videoTime, layer: layerOfMistake(m), label: `${SEVERITY_GLYPH[severityOf(m)]} ${m.tag.label}`, severity: severityOf(m), ...(m.playFrom < m.videoTime ? { leadFrom: m.playFrom, showLead: true } : {}) })),
  ].filter((m) => layers[m.layer]).concat(
    // 10/12: a detected event plays from EVENT_LEAD_SEC before it (band + point on the track).
    mappedEvents.map((ev): BarMarker => ({ time: ev.videoTime, layer: layerOfEvent(ev), label: ev.label, leadFrom: Math.max(0, ev.videoTime - EVENT_LEAD_SEC) })),
  )
  // The filter chips (beta.20, in place of the « Filtres » menu): the scope, each event type with its count, then
  // the player's own markers — Notes, Micro-review, Auto (the detected mistakes, on the bar and in the side panel).
  // The count's colour is the marker's (direction A); « … » while the detected mistakes are on their way.
  const eventCounts = modeEvents.reduce<Partial<Record<GameEventType, number>>>((acc, ev) => { acc[ev.type] = (acc[ev.type] ?? 0) + 1; return acc }, {})
  const mistakesPending = loadState?.mistakes === 'pending'
  const layerChip = (key: 'notes' | 'microReview' | 'mistakes', label: string, count: number | null, tone: string): FilterChip[] =>
    !layers || count === 0 ? [] : [{ key, label, count, on: layers[key], tone, onToggle: () => onLayersChange?.({ ...layers, [key]: !layers[key] }) }]
  const EVENT_TONE: Record<GameEventType, string> = {
    kill: DATA_COLOR.win, death: DATA_COLOR.loss, assist: 'var(--text-hi)', dragon: DATA_COLOR.side, baron: DATA_COLOR.side,
    herald: DATA_COLOR.side, voidgrub: DATA_COLOR.side, turret: DATA_COLOR.side, inhibitor: DATA_COLOR.side, plate: DATA_COLOR.side,
  }
  const filterChips: FilterChip[] = [
    ...EVENT_ORDER.filter((t) => (eventCounts[t] ?? 0) > 0).map((t): FilterChip => ({
      key: t, label: EVENT_LABELS[t], count: eventCounts[t] ?? 0, on: !hiddenTypes.has(t), Icon: EVENT_ICONS[t], tone: EVENT_TONE[t],
      onToggle: () => setHiddenTypes((h) => toggleHidden(h, t)),
    })),
    ...layerChip('notes', i18n.t('recording.layers.notes'), (bookmarks ?? []).filter((b) => !isMicroReviewBookmark(b)).length + (mistakes ?? []).filter((m) => !m.autoDetected).length, 'var(--accent)'),
    ...layerChip('microReview', i18n.t('recording.layers.microReview'), (bookmarks ?? []).filter(isMicroReviewBookmark).length, 'var(--fatale)'),
    ...(hideMistakes ? [] : mistakesPending && layers
      ? [{ key: 'mistakes', label: i18n.t('recordPlayer.autoChip'), count: null, on: layers.mistakes, tone: SEVERITY_COLOR[2], onToggle: () => onLayersChange?.({ ...layers, mistakes: !layers.mistakes }) }]
      : layerChip('mistakes', i18n.t('recordPlayer.autoChip'), (mistakes ?? []).filter((m) => m.autoDetected).length, SEVERITY_COLOR[2])),
  ]

  // ── The record player's side panel (direction A, 29/11): Notes · Erreurs · Repères ──
  const isNoteBookmark = (b: BookmarkData) => isMicroReviewBookmark(b) || (b.color ?? '').toLowerCase() === NOTE_BOOKMARK_COLOR.toLowerCase()
  const noteGlyph = <Bookmark className="mx-auto h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
  const sideRows: Record<SideTab, SideRow[]> = !sidePanel ? { notes: [], mistakes: [], bookmarks: [] } : {
    notes: [
      ...videoNotes.map(({ note, originalIndex }): SideRow => ({
        id: `n${originalIndex}`, time: note.videoTime ?? 0, glyph: noteGlyph, title: note.note, onSeek: () => seekTo(note.videoTime ?? 0),
        onDelete: !readonly && onDeleteNote ? () => handleDeleteNote(originalIndex) : undefined,
        onEdit: !readonly && onEditNote ? (text) => onEditNote(originalIndex, text) : undefined,
      })),
      ...(bookmarks ?? []).filter(isNoteBookmark).map((b): SideRow => ({
        id: b.id, time: b.videoTimeMs / 1000,
        glyph: isMicroReviewBookmark(b) ? <Target className="mx-auto h-3.5 w-3.5 text-fatale" /> : noteGlyph,
        title: b.label || i18n.t('record.player.unlabeled'), sub: isMicroReviewBookmark(b) ? i18n.t('recording.layers.microReview') : undefined,
        onSeek: () => seekTo(b.videoTimeMs / 1000), onDelete: onDeleteBookmark ? () => void onDeleteBookmark(b.id) : undefined,
      })),
    ].sort((a, b) => a.time - b.time),
    mistakes: [...mappedMistakes].sort((a, b) => a.videoTime - b.videoTime).map((m): SideRow => {
      const sev = severityOf(m)
      return {
        id: m.id, time: m.videoTime,
        glyph: <span style={{ color: SEVERITY_COLOR[sev] }} aria-label={i18n.t(`recordPlayer.sev.${sev}`)}>{SEVERITY_GLYPH[sev]}</span>,
        title: m.tag.label,
        sub: `${capFirst(i18n.t(`recordPlayer.sev.${sev}`))} · ${i18n.t(m.autoDetected ? 'recordPlayer.origin.auto' : 'recordPlayer.origin.you')}`,
        tip: m.note ? localizeDetectedNote(m.note, i18n.t as Translate) : undefined,
        onSeek: () => seekTo(m.playFrom), onDelete: onDeleteMistake ? () => void onDeleteMistake(m.id) : undefined,
      }
    }),
    bookmarks: (bookmarks ?? []).filter((b) => !isNoteBookmark(b)).sort((a, b) => a.videoTimeMs - b.videoTimeMs).map((b): SideRow => ({
      id: b.id, time: b.videoTimeMs / 1000, glyph: <Bookmark className="mx-auto h-3.5 w-3.5 text-ink" />,
      title: b.label || i18n.t('record.player.unlabeled'), onSeek: () => seekTo(b.videoTimeMs / 1000),
      onDelete: onDeleteBookmark ? () => void onDeleteBookmark(b.id) : undefined,
    })),
  }

  // « Replay instantané » (29/11): the status line, only while a stage is still on its way.
  const statusLine = loadState && (loadState.events === 'pending' || loadState.mistakes === 'pending' || duration === 0) ? (
    <span className="flex flex-wrap items-center justify-end gap-x-1.5" aria-label={i18n.t('recordPlayer.status.label')} aria-live="polite">
      {duration > 0 && <span>{i18n.t('recordPlayer.status.videoReady')}</span>}
      <span aria-hidden>·</span><span>{i18n.t('recordPlayer.status.local')}</span>
      <span aria-hidden>·</span>
      <span>{loadState.events === 'pending' ? i18n.t('recordPlayer.status.eventsPending') : loadState.events === 'ready' ? i18n.t('recordPlayer.status.events', { count: loadState.eventsCount }) : i18n.t('recordPlayer.status.noEvents')}</span>
      <span aria-hidden>·</span>
      <span>{loadState.mistakes === 'pending' ? i18n.t('recordPlayer.status.mistakesPending') : i18n.t('recordPlayer.status.mistakesReady')}</span>
    </span>
  ) : null

  // The video with its overlays (click-to-play, flash, finalizing state, the Review's reopen tab), shared by both layouts.
  const videoArea = (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- click-to-play mouse shortcut; Space / K and the labelled play button cover the keyboard.
    <div
      className={cn(
        'relative bg-black cursor-pointer',
        isFullscreen ? 'flex-1 min-h-0' : '',
      )}
      onClick={togglePlay}
    >
      {/* Final check v2.0 F-2: the toasts float here (top right of the video), outside the layout and away from the controls. */}
      <ToastAnchor />
      {v2 && barHidden && (
        <button type="button" data-testid="bar-show" aria-label={i18n.t('recording.bar.showBar')} title={i18n.t('recording.bar.showBar')}
          onClick={(e) => { e.stopPropagation(); setBarHidden(false) }}
          onFocus={revealBarArrow}
          className={cn('absolute bottom-3 left-1/2 z-20 flex h-9 w-14 -translate-x-1/2 items-center justify-center rounded-full bg-black/70 text-ink-hi shadow transition-opacity hover:bg-black/85 focus:opacity-100',
            barArrow ? 'opacity-100 duration-200' : 'pointer-events-none opacity-0 duration-150')}>
          <ChevronUp className="h-5 w-5" />
        </button>
      )}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption -- game recordings have no caption track; the debrief transcription is shown separately. */}
      <video
        ref={videoRef}
        src={src}
        className={cn(
          'block object-contain',
          isFullscreen ? 'w-full h-full' : cn('w-full', v2 && 'aspect-video', videoMaxHeight),
        )}
        onTimeUpdate={() => {
          if (resolvingDurationRef.current) return
          const now = videoRef.current?.currentTime ?? 0
          setCurrentTime(now)
          onTimeChange?.(now, videoRef.current?.duration ?? 0)
          if (stopAtRef.current != null && now >= stopAtRef.current) { stopAtRef.current = null; videoRef.current?.pause() }
          const loop = loopRange ?? (clipOn && !clipHold && !clipDragging.current ? clipSel : null)
          if (loop && videoRef.current) {
            const back = loopTarget(now * 1000, loop)
            if (back != null) videoRef.current.currentTime = back / 1000
          }
        }}
        onDurationChange={() => {
          // An unknown length (Infinity: raw webm) is not a length: the markers wait for the real one.
          const d = videoRef.current?.duration ?? 0
          if (!Number.isFinite(d) || d <= 0) return
          setDuration(d)
          onDurationKnown?.(d)
        }}
        onLoadedMetadata={() => {
          // The kept sound and speed apply to every file this player opens (a clip remounts it).
          const v = videoRef.current
          if (v) { v.volume = volume; v.muted = muted; v.playbackRate = speed }
          if (v && !Number.isFinite(v.duration)) {
            resolvingDurationRef.current = true
            void resolveUnknownDuration(v).finally(() => { resolvingDurationRef.current = false; setCurrentTime(v.currentTime || 0) })
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onError={() => {
          setVideoError(true)
          onFileNotFound?.()
        }}
      />
      {/* The panel hidden: a tab in the video's corner reopens it (its ⇄ / panel / fullscreen icons are in the bar since beta.20). */}
      {v2 && !panelOpen && onTogglePanel && panelTabLabel && (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only stops the click-to-play; the button inside takes the keyboard
        <div className="absolute right-2 top-2 z-10 flex flex-col items-end gap-1.5" onClick={(e) => e.stopPropagation()} data-testid="video-corner">
          {!panelOpen && onTogglePanel && panelTabLabel && (
            <button type="button" onClick={onTogglePanel} data-testid="panel-reopen-tab"
              className="flex items-center gap-1.5 rounded-md border border-brand bg-black/55 px-2.5 py-1 text-xs text-ink-hi hover:bg-black/70">
              <Crosshair className="h-3.5 w-3.5" />{panelTabLabel}<span aria-hidden>◂</span>
            </button>
          )}
        </div>
      )}
      {videoOverlay && (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- keeps clicks in the question from toggling play
        <div className="absolute left-3 top-3 z-20 max-w-[min(440px,calc(100%-24px))]" onClick={(e) => e.stopPropagation()}>{videoOverlay}</div>
      )}
      {/* 10/12: keys / mouse of the recorded game, a layer of the video box (never over the bar or the timeline). */}
      {v2 && inputs.track && inputs.prefs.visible && (
        <InputOverlay track={inputs.track} prefs={inputs.prefs} setPrefs={inputs.setPrefs} layout={inputs.layout}
          systemLayout={inputs.systemLayout} videoRef={videoRef} avoidTopLeft={!!videoOverlay} />
      )}
      {flashIcon && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="rounded-full bg-black/50 p-4 animate-ping-once">
            {flashIcon === 'play'
              ? <Play className="h-10 w-10 text-ink-hi fill-white" />
              : <Pause className="h-10 w-10 text-ink-hi fill-white" />}
          </div>
        </div>
      )}
      {!playing && currentTime === 0 && duration === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-3">
          {awaitingMetadata ? (
            <>
              <div className="rounded-full bg-black/70 p-4">
                <Loader2 className="h-10 w-10 text-brand animate-spin" />
              </div>
              <div className="text-center px-4 max-w-md">
                <p className="text-sm font-medium text-ink-hi">{i18n.t('record.player.finalizing')}</p>
                <p className="text-xs text-ink mt-1">
                  {i18n.t('record.player.finalizingDesc')}
                </p>
              </div>
            </>
          ) : (
            <div className="rounded-full bg-black/60 p-5">
              <Play className="h-12 w-12 text-brand fill-brand" />
            </div>
          )}
        </div>
      )}
    </div>
  )

  // Direction A (29/11, record-player-1-lecture.png): the video and, on the record player, its side panel on one row;
  // the bar under both, full width. In fullscreen (Fullscreen API on this container) the row takes the height.
  if (v2) {
    const panelShown = !!sidePanel && sidebarPosition !== 'hidden'
    return (
      <div
        ref={containerRef}
        onMouseMove={barHidden ? revealBarArrow : undefined}
        // Fullscreen (01/12): no padding or rounded corners around the video, only the bar under it (DECISIONS 21/11: the bar never covers the video).
        className={cn('select-none flex flex-col', isFullscreen ? 'h-full bg-black' : 'gap-2')}
        data-testid="player-v2"
      >
        <div className={cn('flex min-h-0', isFullscreen ? 'flex-1 bg-ground' : 'gap-3')}>
          <div className={cn('relative min-w-0 flex-1 overflow-hidden bg-black', isFullscreen ? 'flex flex-col' : 'rounded-md')}>
            {videoArea}
          </div>
          {/* 05/12: the Review's panel in fullscreen, beside the video, scrolling inside. */}
          {isFullscreen && fullscreenAside && panelOpen && (
            <div className={cn('relative w-[360px] shrink-0 min-[1600px]:w-[440px]', panelSide === 'left' && 'order-first')} data-testid="fullscreen-review-panel">
              <div className="absolute inset-0 overflow-y-auto">{fullscreenAside}</div>
            </div>
          )}
          {/* The panel takes the video's height and scrolls inside: its rows never push the bar (no layout jump). */}
          {panelShown && (
            <div className={cn('relative shrink-0', sideExtraTabs?.length ? 'w-[264px] min-[1440px]:w-[300px]' : 'w-[248px] min-[1440px]:w-[280px]', sidebarPosition === 'left' && 'order-first')}>
            <RecordSidePanel side={sidebarPosition === 'left' ? 'left' : 'right'} rows={sideRows}
              counts={{ notes: sideRows.notes.length, mistakes: mistakesPending ? null : sideRows.mistakes.length, bookmarks: sideRows.bookmarks.length }}
              mistakesPending={mistakesPending}
              dialog={mistakeDialogOpen ? 'mistakes' : bookmarkDialogOpen ? 'bookmarks' : noteAt != null ? 'notes' : null}
              onHide={sideExtraTabs?.length ? undefined : () => setSidebarPosition('hidden')} extraTabs={sideExtraTabs} />
            </div>
          )}
        </div>
        <div className={cn('shrink-0', isFullscreen && 'bg-ground px-3', barHidden && 'hidden')}>
          <PlayerBarV2
            currentTime={currentTime}
            duration={duration}
            playing={playing}
            onTogglePlay={togglePlay}
            onSkip={(dx) => { if (clipOn) setClipHold(true); skip(dx) }}
            onSeek={(s) => { if (clipOn) setClipHold(true); seekTo(s) }}
            volume={volume}
            muted={muted}
            onVolume={(x) => {
              setVolume(x)
              if (videoRef.current) { videoRef.current.volume = x; videoRef.current.muted = x === 0; setMuted(x === 0) }
            }}
            onToggleMute={toggleMute}
            speed={speed}
            onSpeed={changeSpeed}
            markers={barMarkers}
            clipWindow={clipVideo}
            timingWindows={barTimingWindows}
            layers={layers!}
            onLayersChange={onLayersChange ?? (() => {})}
            filters={filterChips.length > 0 || (gameEvents?.length ?? 0) > 0 ? <PlayerFilterChips mode={filterMode} onMode={setFilterMode} chips={filterChips} wrap={!!sidePanel} /> : null}
            wrapFilters={!!sidePanel}
            hideMistakes={hideMistakes}
            onClip={clipMode ? () => (clipOn ? closeClip() : openClip()) : onClip}
            clipEdit={clipMode && clipOn ? {
              start: clipSel.startMs / 1000, end: clipSel.endMs / 1000, label: clipLengthLabel(clipSel), hold: clipHold,
              onGrab: () => { clipDragging.current = true; setClipHold(false); videoRef.current?.pause() },
              onDrag: (which, sec) => {
                const next = dragClipHandle(clipSel, which, sec * 1000, clipDurMs())
                setClipSel(next)
                // The player follows the handle live (its frame on screen).
                const at = (which === 'start' ? next.startMs : next.endMs) / 1000
                if (videoRef.current) videoRef.current.currentTime = at
                setCurrentTime(at)
              },
              onDrop: () => { clipDragging.current = false },
            } : undefined}
            clipBlock={clipMode && clipOn ? (
              <div className="flex min-w-0 flex-nowrap items-center gap-2 whitespace-nowrap text-[13px]" data-testid="clip-block">
                <span className="mr-1 font-semibold tabular-nums text-ink-hi">{clipLengthLabel(clipSel)}</span>
                {clipHold && <span className="min-w-0 truncate text-[12px] text-ink-low" data-testid="clip-on-hold">{i18n.t('recording.clip.onHold')}</span>}
                <button type="button" data-testid="clip-preview"
                  onClick={() => { setClipHold(false); if (videoRef.current) { videoRef.current.currentTime = clipSel.startMs / 1000; void videoRef.current.play().catch(() => {}) } }}
                  className="flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-ink-hi hover:border-brand">
                  <RotateCw className="h-3.5 w-3.5" />{i18n.t('recordPlayer.preview')}
                </button>
                <button type="button" onClick={() => setClipDialog(true)} data-testid="clip-validate"
                  className="flex h-8 items-center gap-1.5 rounded-md bg-brand px-4 font-semibold text-ground hover:bg-ink-hi">
                  {i18n.t('recording.clip.validate')}<kbd className="font-sans text-[11px]">↵</kbd>
                </button>
                <button type="button" onClick={closeClip} data-testid="clip-cancel"
                  className="flex h-8 items-center gap-1.5 px-2 text-ink hover:text-ink-hi">
                  {i18n.t('common.cancel')}<kbd className="font-sans text-[11px] text-ink-low">{i18n.t('recording.clip.escKey')}</kbd>
                </button>
                <span className="text-[11px] text-ink-low">I / O</span>
              </div>
            ) : undefined}
            onMistake={onAddMistake && gameMeta ? openMistakeDialog : undefined}
            onNote={onTakeNote ? () => openNoteRef.current?.() : undefined}
            zoom={zoomLevel}
            onZoom={(dir) => setZoomLevel((z) => ZOOM_LEVELS[Math.max(0, Math.min(ZOOM_LEVELS.length - 1, ZOOM_LEVELS.indexOf(z) + dir))] ?? z)}
            status={statusLine}
            trailing={(
              <>
                {inputs.track && (
                  <IconBtn label={i18n.t(inputs.prefs.visible ? 'inputDisplay.hide' : 'inputDisplay.show')} onClick={() => inputs.setPrefs({ visible: !inputs.prefs.visible })} pressed={inputs.prefs.visible} boxed>
                    <InputOverlayToggleIcon className="h-3.5 w-4" />
                  </IconBtn>
                )}
                {barExtra}
                {onToggleSide && (
                  <IconBtn label={i18n.t(panelSide === 'left' ? 'recording.corner.sideLeft' : 'recording.corner.sideRight')} onClick={onToggleSide} disabled={!panelOpen} boxed>
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                  </IconBtn>
                )}
                <BarTextBtn label={i18n.t('recording.bar.hideBar')} onClick={() => setBarHidden(true)} testid="bar-hide">{i18n.t('recordPlayer.bar.hideBar')}</BarTextBtn>
                {onTogglePanel && (
                  <BarTextBtn label={i18n.t(panelOpen ? 'recording.corner.hidePanel' : 'recording.corner.showPanel')} onClick={onTogglePanel} pressed={panelOpen} testid="bar-panel">
                    {!panelOpen ? i18n.t('recordPlayer.bar.panelHidden') : panelSide === 'left' ? i18n.t('recordPlayer.bar.panelLeft') : i18n.t('recordPlayer.bar.panelRight')}
                  </BarTextBtn>
                )}
                {sidePanel && (
                  <BarTextBtn
                    label={isFullscreen
                      ? `${i18n.t('recordPlayer.bar.panelHint', { pos: i18n.t(`recordPlayer.pos.${sidebarPosition}`) })} · ${i18n.t(fsPanelLocked ? 'recordPlayer.bar.fsUnlock' : 'recordPlayer.bar.fsLock')}`
                      : i18n.t('recordPlayer.bar.panelHint', { pos: i18n.t(`recordPlayer.pos.${sidebarPosition}`) })}
                    onClick={isFullscreen ? fsPanelClick : sidebarPosition === 'hidden' ? togglePanel : switchPanelSide}
                    pressed={sidebarPosition !== 'hidden'} testid="bar-panel">
                    {sidebarPosition === 'hidden' ? i18n.t('recordPlayer.bar.panelHidden') : sidebarPosition === 'left' ? i18n.t('recordPlayer.bar.panelLeft') : i18n.t('recordPlayer.bar.panelRight')}
                    {isFullscreen && fsPanelLocked && <Lock aria-hidden data-testid="bar-panel-locked" className="ml-1.5 h-3 w-3 text-brand" />}
                  </BarTextBtn>
                )}
                <IconBtn label={i18n.t('recording.bar.fullscreen')} onClick={toggleFullscreen} pressed={isFullscreen} boxed>
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </IconBtn>
              </>
            )}
            overlay={(
              <>
                {clipDialog && clipRecordingId && (
                  <ClipSaveDialog recordingId={clipRecordingId} range={clipSel}
                    onSaved={(c) => { clipSavedRef.current = true; onClipSaved?.(c) }}
                    onClose={() => { setClipDialog(false); if (clipSavedRef.current) closeClip() }} />
                )}
                {noteAt != null && onTakeNote && (
                  <NotePopover timeSec={noteAt} tags={mistakeTags ?? []} onCancel={() => setNoteAt(null)}
                    onSave={async (n) => { await onTakeNote({ videoTimeMs: Math.round(noteAt * 1000), ...n }); setNoteAt(null) }} />
                )}
                {mistakeDialogOpen && (
                  <div role="dialog" aria-label={i18n.t('recordPlayer.mistakeAt', { time: fmt(mistakeAtSec) })} className="absolute bottom-full right-0 z-40 mb-2 w-[420px] max-w-full rounded-md border border-rule bg-raised p-4 shadow-[0_8px_24px_rgb(0_0_0/.45)]" data-testid="mistake-popover">
                    {mistakeDialogBlock}
                  </div>
                )}
                {bookmarkDialogOpen && (
                  <div role="dialog" aria-label={i18n.t('recordPlayer.bookmarkAt', { time: fmt(bookmarkAtMs / 1000) })} className="absolute bottom-full right-0 z-40 mb-2 w-[360px] max-w-full rounded-md border border-rule bg-raised p-4 shadow-[0_8px_24px_rgb(0_0_0/.45)]" data-testid="bookmark-popover">
                    {bookmarkDialogBlock}
                  </div>
                )}
              </>
            )}
          />
        </div>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      onMouseMove={layers ? (barHidden ? revealBarArrow : undefined) : isFullscreen ? showControlsTemporarily : undefined}
      // Section-bounded fullscreen: `fixed` with left:16rem (sidebar
      // width) and top:36px (the app's drag region). Keeps the nav
      // visible — replaces the native Fullscreen API which used to cover
      // the entire window and broke the user's navigation.
      style={
        isFullscreen && !v2
          ? { position: 'fixed', left: '16rem', top: '36px', right: 0, bottom: 0, zIndex: 40 }
          : undefined
      }
      className={cn(
        'select-none bg-ground',
        isFullscreen
          ? cn(
              'overflow-hidden',
              // Sidebar visible → use flex row so sidebar gets its column.
              // Sidebar hidden → video uses absolute inset-0 to fill the area.
              !videoCoversScreen && 'flex',
              // Hide cursor when controls auto-hid, à la YouTube fullscreen.
              controlsHidden && 'cursor-none',
            )
          // Windowed mode is now ALSO a flex row so the notes/mistakes
          // sidebar sits next to the video (watch + review at once).
          // `relative` anchors the re-open handle when the sidebar is hidden.
          : 'relative flex rounded-xl overflow-hidden border border-rule',
      )}
    >
      {/* Video column. In fullscreen WITHOUT sidebar the video fills the
          entire container (absolute inset-0) and the progress + controls
          overlay on top with auto-hide. In fullscreen WITH sidebar the
          column stays in the flex row (flex-1) so the sidebar gets its
          space. In windowed mode it's a normal stacked column. */}
      <div
        className={cn(
          'min-w-0',
          isFullscreen
            ? videoCoversScreen
              ? 'absolute inset-0 flex flex-col'
              : 'flex-1 flex flex-col relative'
            : 'flex-1 flex flex-col',
        )}
      >
        {videoArea}

        {/* Progress bar + controls. In fullscreen this whole block becomes
            a translucent overlay docked to the bottom of the container so
            the video keeps the entire screen. Auto-hides after 2.5s of
            mouse idle (see useEffect above). */}
        <div
          onMouseEnter={isFullscreen && !v2 ? showControlsTemporarily : undefined}
          className={cn(
            v2
              ? cn('shrink-0', barHidden && 'hidden')
              : isFullscreen
              ? cn(
                  'absolute bottom-0 left-0 right-0 z-20 bg-ground/90 pt-6 pointer-events-auto transition-opacity duration-200',
                  controlsHidden ? 'opacity-0 pointer-events-none' : 'opacity-100',
                )
              : '',
          )}
        >
        {(<>
        {/* Progress bar. The big top padding when events are visible
            reserves room for the up-to-3 marker lanes that float above
            the scrubber (kill/death/assist lane, objectives lane,
            building lane). Without it the icons would overflow into
            the video area above. */}
        <div
          className={cn(
            'px-3 pb-1',
            showEvents && positionedClusters.length > 0 ? 'pt-20' : 'pt-3',
          )}
        >
          {zoomLevel > 1 && (
            <div className="flex items-center justify-between mb-1 text-[9px] tabular-nums text-ink-low">
              <span>{fmt(windowStart)}</span>
              <span className="text-brand/60">{zoomLevel}× zoom</span>
              <span>{fmt(windowEnd)}</span>
            </div>
          )}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- seek bar for the pointer; arrow keys seek from the keyboard. */}
          <div
            ref={progressRef}
            className="relative h-5 cursor-pointer group"
            onMouseDown={handleProgressMouseDown}
            onMouseMove={handleProgressHover}
            onMouseLeave={() => setHoverTime(null)}
          >
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 group-hover:h-3 bg-raised rounded-full transition-[height] duration-100 pointer-events-none" />
            <div
              className="absolute top-1/2 -translate-y-1/2 left-0 h-1.5 group-hover:h-3 bg-brand rounded-full transition-[height] duration-100 pointer-events-none"
              style={{ width: `${progress}%` }}
            />
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-brand shadow opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-30"
              style={{ left: `${progress}%` }}
            />

            {/* Clip range */}
            {clipping && clipRange && duration > 0 && (
              <>
                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- clip range drag; the In / Out time fields edit it from the keyboard. */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 h-3 group-hover:h-5 bg-rule-strong/25 border-y border-rule-strong/50 cursor-grab active:cursor-grabbing z-10 group/clip transition-[height] duration-100"
                  style={{
                    left: `${timeToPercent(clipRange.startMs / 1000)}%`,
                    width: `${Math.max(0, timeToPercent(clipRange.endMs / 1000) - timeToPercent(clipRange.startMs / 1000))}%`,
                  }}
                  onMouseDown={(e) => {
                    e.stopPropagation()
                    const v = videoRef.current
                    if (!progressRef.current || !v) return
                    const d = isFinite(v.duration) ? v.duration : 0
                    if (d === 0) return
                    const rect = progressRef.current.getBoundingClientRect()
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                    dragOffsetMsRef.current = ratio * d * 1000 - clipRange.startMs
                    draggingHandleRef.current = 'body'
                  }}
                >
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-0 group-hover/clip:opacity-100 transition-opacity">
                    <div className="flex gap-0.5">
                      <div className="w-0.5 h-3 rounded bg-ink-hi/60" />
                      <div className="w-0.5 h-3 rounded bg-ink-hi/60" />
                      <div className="w-0.5 h-3 rounded bg-ink-hi/60" />
                    </div>
                  </div>
                </div>

                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- clip start handle drag; the In time field edits it from the keyboard. */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-6 rounded bg-rule-strong cursor-ew-resize z-20 flex items-center justify-center shadow-md"
                  style={{ left: `${timeToPercent(clipRange.startMs / 1000)}%` }}
                  onMouseDown={(e) => { e.stopPropagation(); draggingHandleRef.current = 'start' }}
                >
                  <div className="w-0.5 h-3.5 bg-ink-hi/60 rounded" />
                </div>

                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- clip end handle drag; the Out time field edits it from the keyboard. */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-6 rounded bg-rule-strong cursor-ew-resize z-20 flex items-center justify-center shadow-md"
                  style={{ left: `${timeToPercent(clipRange.endMs / 1000)}%` }}
                  onMouseDown={(e) => { e.stopPropagation(); draggingHandleRef.current = 'end' }}
                >
                  <div className="w-0.5 h-3.5 bg-ink-hi/60 rounded" />
                </div>
              </>
            )}

            {/* The micro-review moment's window (the Review's single player, 21/11; no automatic markers since beta.20). */}
            {duration > 0 && clipVideo && (() => {
              const from = timeToPercent(clipVideo.start), to = timeToPercent(clipVideo.end)
              if (to < 0 || from > 100) return null
              return (
                <div aria-hidden data-testid="clip-window" className="pointer-events-none absolute top-1/2 z-[4] h-3 -translate-y-1/2 rounded-sm bg-brand/25 ring-1 ring-brand/60"
                  style={{ left: `${Math.max(0, from)}%`, width: `${Math.min(100, to) - Math.max(0, from)}%` }} />
              )
            })()}

            {/* Note markers */}
            {duration > 0 && videoNotes.map(({ note, originalIndex }) => {
              const pct = timeToPercent(note.videoTime ?? 0)
              if (pct < 0 || pct > 100) return null
              return (
                <button
                  key={originalIndex}
                  title={`${fmt(note.videoTime!)} — ${note.note}`}
                  onClick={(e) => { e.stopPropagation(); seekTo(note.videoTime!) }}
                  style={{ left: `${pct}%`, opacity: markerOpacity(note.videoTime ?? 0, clipVideo) }}
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-brand border-2 border-ground hover:scale-150 transition-transform z-10"
                />
              )
            })}

            {/* Game event markers — Insight-Capture style. Icons stack
                ABOVE the scrubber on 3 category lanes (K/D/A, objectives,
                buildings); colliding markers at the same X get an
                additional vertical bump from the collision pass so two
                icons never overlap. Cluster badges keep teamfights from
                spamming the bar (4 deaths → one Skull · 4). */}
            {showEvents && duration > 0 && positionedClusters.map((c, idx) => {
              const pct = timeToPercent(c.videoTime)
              if (pct < 0 || pct > 100) return null
              const lane = EVENT_LANE[c.type] ?? 0
              const color = EVENT_COLORS[c.type] ?? 'bg-white text-black'
              const Icon = EVENT_ICONS[c.type]
              const inGameMin = Math.floor(c.gameTimeMs / 60000)
              const inGameSec = Math.floor((c.gameTimeMs % 60000) / 1000)
              const tooltip =
                c.count === 1
                  ? `${fmt(c.videoTime)} (video) · ${inGameMin}:${String(inGameSec).padStart(2, '0')} (in-game) — ${c.label}`
                  : `${fmt(c.videoTime)} · ${c.count}× ${EVENT_LABELS[c.type]} in ${CLUSTER_WINDOW_SEC}s window`
              return (
                <button
                  key={`evt-${idx}`}
                  title={tooltip}
                  onClick={(e) => { e.stopPropagation(); seekTo(c.videoTime) }}
                  style={{ left: `${pct}%`, top: `calc(50% + ${lane + c.stackOffset}px)`, opacity: markerOpacity(c.videoTime, clipVideo) }}
                  className={cn(
                    'absolute -translate-y-1/2 -translate-x-1/2 rounded-md border border-black/60 shadow-md flex items-center justify-center gap-0.5 hover:scale-[1.4] hover:z-30 transition-transform z-[5]',
                    // Wider when there's a count badge so the number fits.
                    c.count > 1 ? 'h-5 px-1' : 'w-5 h-5',
                    color,
                  )}
                >
                  <Icon className="w-3 h-3 shrink-0" strokeWidth={2.75} />
                  {c.count > 1 && (
                    <span className="text-[9px] font-bold leading-none pr-0.5">{c.count}</span>
                  )}
                </button>
              )
            })}

            {/* Bookmark markers — anchored to videoTimeMs (no game-time
                mapping). Cyan ribbon shape so they stand out from the
                gold mistake triangles and the colored event chips. Sits
                ABOVE the mistake lane (top:-92px). */}
            {duration > 0 && bookmarks?.map((b) => {
              const pct = timeToPercent(b.videoTimeMs / 1000)
              if (pct < 0 || pct > 100) return null
              const bg = b.color ?? 'var(--accent)'
              return (
                <button
                  key={`bookmark-${b.id}`}
                  title={`${fmt(b.videoTimeMs / 1000)} — ${b.label ?? i18n.t('record.player.bookmark')}`}
                  onClick={(e) => { e.stopPropagation(); seekTo(b.videoTimeMs / 1000) }}
                  style={{ left: `${pct}%`, top: 'calc(50% - 92px)', backgroundColor: bg, opacity: markerOpacity(b.videoTimeMs / 1000, clipVideo) }}
                  className="absolute -translate-y-1/2 -translate-x-1/2 flex items-center justify-center w-5 h-5 rounded-md border border-black/60 shadow-md hover:scale-[1.4] hover:z-30 transition-transform z-[6]"
                >
                  <Bookmark className="w-3 h-3 text-black" strokeWidth={2.75} />
                </button>
              )
            })}

            {/* Mistake markers — dedicated lane above everything else so
                they're never visually mixed with game events. Triangle
                badge in the tag's color; AUTO badge for heuristic-detected
                rows so the user can tell at a glance which markers came
                from the detector. */}
            {/* Double marker (20/11): where the replay of an error dated from a death starts, linked to the death. */}
            {duration > 0 && mappedMistakes.filter((m) => m.playFrom < m.videoTime).map((m) => {
              const from = timeToPercent(m.playFrom), to = timeToPercent(m.videoTime)
              if (from < 0 || to > 100) return null
              return (
                <div key={`window-${m.id}`} aria-hidden data-testid="death-window"
                  className="pointer-events-none absolute z-[5] h-0.5 rounded-full opacity-70"
                  style={{ left: `${from}%`, width: `${to - from}%`, top: 'calc(50% - 72px)', backgroundColor: m.tag.color ?? 'var(--grave)' }}>
                  <span className="absolute -left-px -top-1.5 h-3.5 w-0.5 rounded-full" style={{ backgroundColor: m.tag.color ?? 'var(--grave)' }} />
                </div>
              )
            })}
            {duration > 0 && mappedMistakes.map((m) => {
              const pct = timeToPercent(m.videoTime)
              if (pct < 0 || pct > 100) return null
              const bg = m.tag.color ?? 'var(--grave)'
              const isAuto = m.autoDetected
              return (
                <button
                  key={`mistake-${m.id}`}
                  title={`${fmt(m.videoTime)} — ${m.tag.label}${isAuto ? ` · ${i18n.t('record.player.auto').toUpperCase()}` : ''}${m.note ? `\n${localizeDetectedNote(m.note, i18n.t as Translate)}` : ''}`}
                  onClick={(e) => { e.stopPropagation(); seekTo(m.playFrom) }}
                  style={{ left: `${pct}%`, top: 'calc(50% - 72px)', backgroundColor: bg, opacity: markerOpacity(m.videoTime, clipVideo) }}
                  className={cn(
                    'absolute -translate-y-1/2 -translate-x-1/2 flex items-center justify-center gap-0.5 rounded border border-black/60 shadow-md hover:scale-[1.4] hover:z-30 transition-transform z-[6]',
                    isAuto ? 'h-4 px-1 opacity-80' : 'w-5 h-5',
                  )}
                >
                  <AlertTriangle className="w-3 h-3 text-black" strokeWidth={2.75} />
                  {isAuto && <span className="text-[7px] font-bold leading-none text-black/70">A</span>}
                </button>
              )
            })}

            {/* Hover tooltip */}
            {hoverTime !== null && duration > 0 && (
              <div
                className="absolute -top-7 -translate-x-1/2 rounded px-1.5 py-0.5 bg-black/90 text-ink-hi text-[10px] tabular-nums pointer-events-none whitespace-nowrap z-20"
                style={{ left: hoverX }}
              >
                {fmt(hoverTime)}
              </div>
            )}
          </div>
          <div className="flex justify-between mt-1 text-[10px] tabular-nums text-ink-low px-0.5">
            <span>{fmt(currentTime)}</span>
            <span>{fmt(duration)}</span>
          </div>

          {/* Offset-mismatch banner: 38 events came back from the
              backend but none mapped to the video range, which means the
              recording's startOffsetSec is wrong (or the game/recording
              don't actually correspond). Surfaces this loudly instead of
              silently showing an empty timeline. */}
          {gameEvents && gameEvents.length > 0 && modeEvents.length === 0 && filterMode === 'all' && duration > 0 && gameMeta && (() => {
            const offsetSec = (() => {
              const ge = typeof gameMeta.gameEndAt === 'string' ? new Date(gameMeta.gameEndAt) : gameMeta.gameEndAt
              const rc = typeof gameMeta.recordingCreatedAt === 'string' ? new Date(gameMeta.recordingCreatedAt) : gameMeta.recordingCreatedAt
              if (typeof gameMeta.startOffsetSec === 'number' && Number.isFinite(gameMeta.startOffsetSec)) return gameMeta.startOffsetSec
              const gameStartMs = ge.getTime() - gameMeta.gameDurationSec * 1000
              const fromBirth = (rc.getTime() - gameStartMs) / 1000
              if (Number.isFinite(fromBirth) && Math.abs(fromBirth) <= 600) return fromBirth
              return gameMeta.gameDurationSec - duration
            })()
            return (
              <div className="mt-2 mx-0.5 rounded-md border border-fatale/40 bg-fatale/10 px-2 py-1.5 text-[10px] text-fatale leading-tight">
                <span className="font-semibold">{gameEvents.length} events loaded but none fit the video range</span>
                <span className="text-fatale/70"> · offset {offsetSec.toFixed(1)}s, video {duration.toFixed(0)}s, game {gameMeta.gameDurationSec}s. Click "Refresh" in the header to recompute.</span>
              </div>
            )
          })()}

          {/* The filter chips (beta.20): the same row as the v2 bar's. */}
          {showEvents && filterChips.length > 0 && (
            <div className="mt-2 px-0.5"><PlayerFilterChips mode={filterMode} onMode={setFilterMode} chips={filterChips} /></div>
          )}
        </div>

        {/* Controls */}
        <div className="px-3 pb-3 flex items-center gap-1.5 flex-wrap">
          <button onClick={() => seekBy(-1000)} title={i18n.t('record.player.back1')} className="text-ink hover:text-ink-hi transition-colors">
            <StepBack className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => skip(-10)} title={i18n.t('record.player.back10')} className="flex items-center gap-0.5 rounded px-2 py-1 text-ink hover:text-ink-hi hover:bg-raised transition-colors text-xs">
            <RotateCcw className="h-3.5 w-3.5" /><span>10</span>
          </button>
          <button onClick={togglePlay} title={i18n.t('record.player.playPause')} className="rounded-full w-9 h-9 flex items-center justify-center bg-brand hover:bg-ink-hi text-black transition-colors shrink-0">
            {playing ? <Pause className="h-4 w-4 fill-black" /> : <Play className="h-4 w-4 fill-black ml-0.5" />}
          </button>
          <button onClick={() => skip(10)} title={i18n.t('record.player.fwd10')} className="flex items-center gap-0.5 rounded px-2 py-1 text-ink hover:text-ink-hi hover:bg-raised transition-colors text-xs">
            <span>10</span><RotateCw className="h-3.5 w-3.5" />
          </button>
          <button onClick={() => seekBy(1000)} title={i18n.t('record.player.fwd1')} className="text-ink hover:text-ink-hi transition-colors">
            <StepForward className="h-3.5 w-3.5" />
          </button>
          <button onClick={toggleMute} title={i18n.t('record.player.mute')} className="text-ink hover:text-ink-hi transition-colors ml-1">
            {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            ref={volumeRef}
            type="range"
            min={0} max={1} step={0.05}
            value={muted ? 0 : volume}
            onChange={handleVolumeChange}
            className="w-16 accent-brand cursor-pointer"
          />

          <div className="flex-1" />

          {/* Show/hide game-event markers — only rendered when we actually
              have events to show, otherwise it's a useless dead button. */}
          {mappedEvents.length > 0 && (
            <button
              onClick={() => setShowEvents((v) => !v)}
              title={showEvents ? i18n.t('record.player.hideMarkers') : i18n.t('record.player.showMarkers')}
              className={cn(
                'flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold   transition-colors mr-1',
                showEvents
                  ? 'bg-brand/20 text-brand hover:bg-brand/30'
                  : 'bg-raised text-ink-low hover:bg-raised hover:text-ink',
              )}
            >
              {showEvents ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              Events ({mappedEvents.length})
            </button>
          )}

          <div className="flex items-center gap-0.5 rounded-md bg-raised border border-rule p-0.5 mr-1">
            <button
              onClick={() => setZoomLevel((z) => ZOOM_LEVELS[Math.max(0, ZOOM_LEVELS.indexOf(z) - 1)] ?? z)}
              title={i18n.t('record.player.zoomOut')}
              className="text-ink-low hover:text-ink-hi transition-colors px-1"
              disabled={zoomLevel === 1}
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="text-[10px] tabular-nums text-ink px-1">{zoomLevel}×</span>
            <button
              onClick={() => setZoomLevel((z) => ZOOM_LEVELS[Math.min(ZOOM_LEVELS.length - 1, ZOOM_LEVELS.indexOf(z) + 1)] ?? z)}
              title={i18n.t('record.player.zoomIn')}
              className="text-ink-low hover:text-ink-hi transition-colors px-1"
              disabled={zoomLevel === ZOOM_LEVELS[ZOOM_LEVELS.length - 1]}
            >
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-md bg-raised border border-rule p-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => changeSpeed(s)}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[10px] tabular-nums transition-colors',
                  s === speed
                    ? 'bg-brand text-black font-bold'
                    : 'text-ink hover:text-ink-hi hover:bg-raised',
                )}
              >
                {s === 1 ? '1×' : `${s}×`}
              </button>
            ))}
          </div>

          {onClip && (
            <button
              onClick={onClip}
              title={i18n.t('recording.clip.buttonHint')}
              data-testid="clip-button"
              className="ml-2 flex items-center gap-1.5 rounded-md border border-rule-strong px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:border-brand/60 hover:text-ink-hi"
            >
              <Scissors className="h-4 w-4" />
              {i18n.t('recording.clip.button')}
            </button>
          )}
          {!readonly && (
            // 21/11: the only way to write a dated note, so it stands out (final look after Graphic Design's mockup).
            <button
              onClick={handleMarkMoment}
              title={i18n.t('record.player.markHint')}
              data-testid="take-note-button"
              className="ml-2 flex items-center gap-1.5 rounded-md border border-brand/70 bg-brand/20 px-3 py-1.5 text-sm font-semibold text-ink-hi transition-colors hover:bg-brand/35 hover:text-ink-hi"
            >
              <Bookmark className="h-4 w-4" />
              {i18n.t('record.player.mark')}
            </button>
          )}

          {/* Bookmark button — works on every recording (no game data
              required). Independent of `readonly` like mistakes. */}
          {onAddBookmark && (
            <button
              onClick={openBookmarkDialog}
              title={i18n.t('record.player.bookmarkHint')}
              className="flex items-center gap-1 rounded px-2 py-1 text-side hover:text-ink-hi hover:bg-side/20 transition-colors text-xs font-medium"
            >
              <Bookmark className="h-3.5 w-3.5" />
              {(bookmarks?.length ?? 0) > 0 ? i18n.t('record.player.bookmarksCount', { count: bookmarks!.length }) : i18n.t('record.player.bookmark')}
            </button>
          )}

          {/* Mistake controls — only rendered when the page wired up
              onAddMistake (RecordPlayerPage). Two buttons: add-at-current
              and toggle show-auto-detected. The "Mistakes (N)" count
              indicator helps the user notice that the heuristic detector
              found something to review. Independent of `readonly` because
              mistakes are a separate data plane from notes. */}
          {onAddMistake && gameMeta && (
            <>
              <button
                onClick={openMistakeDialog}
                title={i18n.t('record.player.mistakeHint')}
                className="flex items-center gap-1 rounded px-2 py-1 text-grave hover:text-ink-hi hover:bg-grave/20 transition-colors text-xs font-medium"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                {i18n.t('record.player.mistake')}
              </button>
              {(mistakes?.some((m) => m.autoDetected) ?? false) && (
                <button
                  onClick={() => setShowAutoDetected((v) => !v)}
                  title={showAutoDetected ? i18n.t('record.player.hideAuto') : i18n.t('record.player.showAuto')}
                  className={cn(
                    'rounded px-1.5 py-1 text-[10px] font-semibold   transition-colors',
                    showAutoDetected ? 'bg-grave/30 text-grave' : 'bg-raised text-ink-low hover:bg-raised hover:text-ink',
                  )}
                >
                  {i18n.t('record.player.auto')}
                </button>
              )}
            </>
          )}

          {/* Sidebar toggle — works in BOTH windowed and fullscreen now.
              N cycles position (right→left→hidden), H toggles visibility. */}
          {sidebarHasAnyContent && (
            <button
              onClick={cycleSidebar}
              title={i18n.t('record.player.panelPositionHint', { pos: i18n.t(`record.player.pos.${sidebarPosition}`) })}
              className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-raised hover:bg-raised active:bg-raised px-2.5 py-1 text-[11px] font-medium text-ink-hi transition-colors"
            >
              {sidebarPosition === 'right' && <><PanelRight className="h-3.5 w-3.5" /><span>{i18n.t('record.player.panel')} ▸</span></>}
              {sidebarPosition === 'left' && <><PanelLeft className="h-3.5 w-3.5" /><span>◂ {i18n.t('record.player.panel')}</span></>}
              {sidebarPosition === 'hidden' && <><PanelRightClose className="h-3.5 w-3.5" /><span>{i18n.t('record.player.showPanel')}</span></>}
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            title={i18n.t('record.player.fullscreen')}
            className="text-ink hover:text-ink-hi transition-colors ml-1"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
        </>)}
        </div>{/* /controls overlay wrapper */}

      </div>{/* /video column */}

      {/* Unified tabbed sidebar (Notes / Mistakes / Bookmarks) — present in
          both windowed and fullscreen modes so the user can watch + review
          simultaneously. Hideable via the collapse button, the N/H hotkeys,
          or the control-bar toggle. */}
      {/* Review v2: the page's right panel replaces this sidebar. */}
      {!v2 && sidebarVisible && sidebarPanel}
      {!v2 && sidebarPosition === 'hidden' && sidebarReopenHandle}
    </div>
  )
}

