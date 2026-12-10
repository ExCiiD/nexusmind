import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { gameIconGlyph } from '@/components/GameIcon'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Bookmark, Keyboard, Minus, Pause, Pencil, Play, Plus, SkipBack, SkipForward, Skull, Target, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatMs } from '@/lib/mediaCore'
import { dotAt, groupMarkers, leadInLayout, markerOpacity, pillLeft, rowOfLayer, type PlayerLayer, type PlayerLayers } from '@/lib/playerLayers'
import { DATA_COLOR, SEVERITY_COLOR, SEVERITY_GLYPH, type Severity } from './annotation'

/** Colours and glyphs of the markers (spec § 19), kept for the chips and the legacy views. */
export const LAYER_STYLE: Record<PlayerLayer, { color: string; Icon: LucideIcon }> = {
  notes: { color: '#D4A24C', Icon: Bookmark },
  microReview: { color: '#E66556', Icon: Target },
  mistakes: { color: '#E3A35B', Icon: AlertTriangle },
  deaths: { color: '#B5A68C', Icon: Skull },
  dragon: { color: '#E08A3C', Icon: gameIconGlyph('dragon') },
  baron: { color: '#A97BF0', Icon: gameIconGlyph('baron') },
  herald: { color: '#6FA0D8', Icon: gameIconGlyph('herald') },
  grubs: { color: '#5FB38A', Icon: gameIconGlyph('grubs') },
  turrets: { color: '#8C96A3', Icon: gameIconGlyph('tower') },
  inhibs: { color: '#D86FA0', Icon: gameIconGlyph('inhibitor') },
  fights: { color: '#E4D9C4', Icon: gameIconGlyph('kills') },
}

/** A timeline marker; `severity` makes it a mistake glyph (`?!` `?` `??`). */
/** 10/12: `leadFrom`, where a jump to it starts (a few seconds before a detected event): drawn as a band up to `time`. */
// `showLead`: the band and point stay drawn (a mistake's long lead-in); otherwise only while that jump is in progress.
export interface BarMarker { time: number; layer: PlayerLayer; label: string; severity?: Severity; leadFrom?: number; showLead?: boolean }
export interface BarClipWindow { start: number; end: number }
/** « Fiches matchup » (10/12): a strong-timing window of the matchup card, in video seconds; tone = whose timing it is. */
export interface BarTimingWindow { start: number; end: number; tone: 'me' | 'them' | 'both'; label: string }
const TIMING_TONE: Record<BarTimingWindow['tone'], string> = { me: 'bg-win/60', them: 'bg-fatale/60', both: 'bg-series-gold/60' }

const fmt = (sec: number) => formatMs(Math.max(0, sec) * 1000)
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]
const OBJECTIVE_SHORT = new Set<PlayerLayer>(['dragon', 'baron', 'herald', 'grubs', 'turrets', 'inhibs'])

/** The highest severity among the markers of this layer (0: none is a mistake). */
function maxSeverity(layer: PlayerLayer, items: BarMarker[]): Severity | 0 {
  let s = 0
  for (const m of items) if (m.layer === layer && m.severity && m.severity > s) s = m.severity
  return s as Severity | 0
}

const KillsGlyph = gameIconGlyph('kills')

/** One glyph of a marker pill (direction A: text glyphs on a boxed chip, the colour doubled by the glyph). */
function MarkerGlyph({ layer, items }: { layer: PlayerLayer; items: BarMarker[] }) {
  const { t } = useTranslation()
  const sev = maxSeverity(layer, items)
  if (sev) return <span className="font-bold tabular-nums" style={{ color: SEVERITY_COLOR[sev] }}>{SEVERITY_GLYPH[sev]}</span>
  if (layer === 'notes') return <Pencil className="h-[10px] w-[10px]" style={{ color: 'var(--accent)' }} strokeWidth={2.5} />
  if (layer === 'microReview') return <Target className="h-[10px] w-[10px]" style={{ color: LAYER_STYLE.microReview.color }} strokeWidth={2.5} />
  if (layer === 'deaths') return <Skull className="h-[10px] w-[10px] text-ink" strokeWidth={2.5} />
  // 03/12: the game's own icons (kills, objectives), not letters; the name is in the marker's accessible name.
  if (layer === 'fights') return <KillsGlyph className="h-3 w-3" />
  if (OBJECTIVE_SHORT.has(layer)) { const G = LAYER_STYLE[layer as keyof typeof LAYER_STYLE].Icon; return <G className="h-3.5 w-3.5" /> }
  void t
  return null
}

/** The text a marker shows (its glyphs and count), first in its accessible name. */
function visibleText(glyphs: PlayerLayer[], items: BarMarker[], t: (k: string) => string): string {
  const parts = glyphs.map((l) => {
    const sev = maxSeverity(l, items)
    if (sev) return SEVERITY_GLYPH[sev]
    if (l === 'fights') return t('recording.layers.fights')
    if (OBJECTIVE_SHORT.has(l)) return t(`recording.layers.${l}`)
    return ''
  }).filter(Boolean)
  if (items.length > 1) parts.push(String(items.length))
  return parts.join(' ')
}

/** The chip's outline: the colour of its first glyph. */
function pillColor(layer: PlayerLayer, items: BarMarker[]): string {
  const sev = maxSeverity(layer, items)
  if (sev) return SEVERITY_COLOR[sev]
  if (layer === 'notes') return 'var(--accent)'
  if (layer === 'microReview') return LAYER_STYLE.microReview.color
  if (layer === 'fights') return DATA_COLOR.win
  if (layer === 'deaths') return 'var(--text-low)'
  return DATA_COLOR.side
}

/**
 * Player bar of the single player (DECISIONS 21/11, spec § 19), redrawn in direction A « partie annotée » (29/11,
 * docs/design/refonte-ui/record-player-1-lecture.png): a « Toi » row (notes, micro-review, mistakes with their
 * severity glyph, deaths) and a « Partie » row (kills, objectives) of boxed glyphs above a thin timeline; markers
 * closer than 26 px merge into one chip (2 glyphs at most and a counter); the micro-review window is highlighted and
 * the markers outside it fade. Under it: transport, time, sound, speed, then Clip / Erreur / Note and the trailing
 * buttons; the filter row last. Zoom 1×/2×/5×/10× shows a window around the playhead.
 */
export function PlayerBarV2(p: {
  currentTime: number
  duration: number
  playing: boolean
  onTogglePlay: () => void
  onSkip: (deltaSec: number) => void
  onSeek: (sec: number) => void
  volume: number
  muted: boolean
  onVolume: (v: number) => void
  onToggleMute: () => void
  speed: number
  onSpeed: (s: number) => void
  markers: BarMarker[]
  clipWindow: BarClipWindow | null
  layers: PlayerLayers
  onLayersChange: (next: PlayerLayers) => void
  hideMistakes?: boolean
  /** The filter chips (beta.20), the last row of the bar. */
  filters?: ReactNode
  /** The filters may take a second line (the record player at 1024) instead of a fixed 32 px row. */
  wrapFilters?: boolean
  /** Timeline zoom (1, 2, 5, 10): the track shows a window of duration / zoom around the playhead. */
  zoom?: number
  onZoom?: (dir: 1 | -1) => void
  /** « Replay instantané » (29/11): what is ready, above the timeline (« Vidéo prête · … · erreurs en cours… »). */
  status?: ReactNode
  /** Shown at the right of the « Toi » row while the detected mistakes are on their way. */
  selfPending?: string
  /**
   * Clip mode (DECISIONS 21/11 « Mode clip, nouvelle interface »): the handles « Début » / « Fin » above the timeline
   * (seconds), joined by a bracket with the duration; dimmed while the clip is on hold (the playhead was used).
   */
  clipEdit?: { start: number; end: number; label: string; hold: boolean; onGrab: () => void; onDrag: (which: 'start' | 'end', sec: number) => void; onDrop: () => void }
  /** The compact clip block (duration, Aperçu, Valider, Annuler), under the timeline while clipping. */
  clipBlock?: ReactNode
  onClip?: () => void
  onMistake?: () => void
  onNote?: () => void
  /** Pop-overs anchored above the bar (Prise de note, Erreur, Repère, Valider le clip). */
  overlay?: ReactNode
  /** Right end of the controls: Barre, Panneau, fullscreen (and the page's extras). */
  trailing?: ReactNode
  /** « Fiches matchup »: the card's strong-timing windows, drawn at z-[1] under the played part, the lead-in bands and the points. */
  timingWindows?: BarTimingWindow[]
}) {
  const { t } = useTranslation()
  const trackRef = useRef<HTMLDivElement>(null)
  // The track's width for the 26 px grouping (a hidden pane renders no frames: 680 px until measured).
  const [width, setWidth] = useState(680)
  const [hover, setHover] = useState<{ x: number; sec: number } | null>(null)
  // 10/12: the marker just jumped to (its lead-in band and point are drawn while the playhead is around it).
  const [active, setActive] = useState<BarMarker | null>(null)
  useLayoutEffect(() => {
    const el = trackRef.current
    if (!el) return
    const measure = () => { if (el.clientWidth > 0) setWidth(el.clientWidth) }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  const [speedOpen, setSpeedOpen] = useState(false)
  const speedRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!speedOpen) return
    const close = (e: MouseEvent) => { if (!speedRef.current?.contains(e.target as Node)) setSpeedOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSpeedOpen(false) } }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey, true) }
  }, [speedOpen])
  const [keysOpen, setKeysOpen] = useState(false)
  const keysRef = useRef<HTMLDivElement>(null)
  const keysBtnRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!keysOpen) return
    const close = (e: MouseEvent) => { if (!keysRef.current?.contains(e.target as Node)) setKeysOpen(false) }
    // R-5 (29/11): Échap closes the sheet and gives the focus back to its button.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation()
      setKeysOpen(false)
      keysBtnRef.current?.focus()
    }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey, true) }
  }, [keysOpen])

  const d = Math.max(p.duration, 0.001)
  // The visible window: the whole video, or duration / zoom centred on the playhead.
  const zoom = p.zoom && p.zoom > 1 ? p.zoom : 1
  const span = d / zoom
  const vs = zoom === 1 ? 0 : Math.max(0, Math.min(d - span, p.currentTime - span / 2))
  const ve = vs + span
  const inView = (s: number) => s >= vs && s <= ve
  const pct = (s: number) => Math.min(100, Math.max(0, ((s - vs) / span) * 100))
  const win = p.clipWindow ? { start: p.clipWindow.start, end: p.clipWindow.end } : null
  const visible = p.markers.filter((m) => inView(m.time)).map((m) => ({ ...m, time: m.time - vs }))
  const self = groupMarkers(visible.filter((m) => rowOfLayer(m.layer) === 'self'), span, width).map((g) => ({ ...g, time: g.time + vs }))
  const game = groupMarkers(visible.filter((m) => rowOfLayer(m.layer) === 'game'), span, width).map((g) => ({ ...g, time: g.time + vs }))
  const sorted = [...p.markers].sort((a, b) => a.time - b.time)
  // 10/12: the lead-in bands and the event points on the track (layering: src/lib/playerLayers.ts leadInLayout).
  // A long game holds hundreds of events: the band and the point are drawn for the jump in progress (until the playhead
  // is 5 s past the event, or leaves its lead-in) and for the markers that keep theirs (showLead).
  const activeOn = !!active && active.leadFrom != null && p.currentTime >= active.leadFrom - 1 && p.currentTime <= active.time + 5
  const lead = leadInLayout([...p.markers.filter((m) => m.showLead), ...(activeOn && active && !active.showLead ? [active] : [])], vs, span, width)
  const hoverDot = hover ? dotAt(lead.dots, (hover.x / Math.max(1, width)) * 100, width) : null
  const jumpOf = (m: BarMarker) => {
    const led = m.leadFrom != null && m.leadFrom < m.time
    setActive(led ? m : null)
    return led ? m.leadFrom! : m.time
  }
  // In the lead-in of the event just jumped to, « previous » / « next » are counted from that event (else « next » would
  // land on it again).
  const here = activeOn && active ? active.time : p.currentTime
  const prevMoment = [...sorted].reverse().find((m) => m.time < here - 1)
  const nextMoment = sorted.find((m) => m.time > here + 1)

  const secAtX = (clientX: number) => {
    const box = trackRef.current?.getBoundingClientRect()
    return box && box.width > 0 ? vs + Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * span : 0
  }
  const row = (groups: typeof self, testid: string) => (
    <div className="relative h-[22px]" data-testid={testid}>
      {groups.map((g) => {
        const first = g.items[0]
        const tip = g.items.map((m) => `${fmt(m.time + vs)} · ${m.label}`).join('\n')
        return (
          <button key={`${testid}-${g.time}`} type="button" title={tip} aria-label={[visibleText(g.glyphs, g.items, t), tip].filter(Boolean).join(' · ')} onClick={() => p.onSeek(jumpOf({ ...first, time: first.time + vs, leadFrom: first.leadFrom }))}
            className="absolute top-1/2 flex h-[17px] min-w-[17px] -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-1 rounded-[4px] border bg-surface px-[3px] text-[10px] leading-none transition-transform hover:z-10 [@media(hover:hover)]:hover:scale-110"
            style={{ left: pillLeft(pct(g.time), g.widthPx), opacity: markerOpacity(g.time, win), borderColor: pillColor(g.glyphs[0], g.items) }}>
            {g.glyphs.map((l) => <MarkerGlyph key={l} layer={l} items={g.items} />)}
            {g.count > 1 && <span className="text-[9px] font-semibold tabular-nums text-ink-low">{g.count}</span>}
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="relative bg-ground px-0 pb-1 pt-1" data-testid="player-bar-v2">
      {p.overlay}
      {/* The marker zone, fixed at 60 px (29/11: no layout jump): one line for the micro-review window's hours and the
          loading status, then « Toi » and « Partie ». In clip mode the Début / Fin handles take this same zone, over the
          hidden markers (review R-7: the bar no longer grows by 72 px). */}
      <div className="relative" data-testid={p.clipEdit ? 'clip-zone' : undefined}>
      <div className={cn(p.clipEdit && 'invisible')}>
      <div className="relative flex h-4 items-center gap-3 overflow-hidden whitespace-nowrap text-[11px] leading-4 text-ink-low" data-testid="bar-header-line">
        {p.selfPending && <span className="shrink-0" data-testid="bar-self-pending">{p.selfPending}</span>}
        {p.status && <span className="ml-auto min-w-0 truncate" data-testid="bar-status">{p.status}</span>}
        {win && !p.status && !p.selfPending && (
          <span className="absolute top-0 -translate-x-1/2 tabular-nums" data-testid="bar-window-label" style={{ left: `${(pct(win.start) + pct(win.end)) / 2}%` }}>
            {t('recording.bar.microReview', { from: fmt(win.start), to: fmt(win.end) })}
          </span>
        )}
      </div>
      <div className="relative">
        {win && <div aria-hidden className="absolute inset-y-0 rounded-[3px] bg-brand/[0.10]" style={{ left: `${pct(win.start)}%`, width: `${Math.max(0, pct(win.end) - pct(win.start))}%` }} />}
        {row(self, 'bar-row-self')}
        {row(game, 'bar-row-game')}
      </div>
      </div>
      {p.clipEdit && (() => {
        const c = p.clipEdit
        const label = (which: 'start' | 'end') => t(which === 'start' ? 'recording.clip.handleStart' : 'recording.clip.handleEnd')
        // Each flag opens outwards (Début left of its line, Fin right): nothing overlaps, even on a 1-second clip. The
        // line goes down to the middle of the timeline. ← → move a focused handle by 1 s, Maj+← → by 5 s (R-8).
        const handle = (which: 'start' | 'end', sec: number) => (
          <div key={which} className="absolute top-0 z-20 h-[calc(100%+12px)] w-0" style={{ left: `${pct(sec)}%` }}>
            <button type="button" data-testid={`clip-handle-${which}`} aria-label={`${label(which)} · ${fmt(sec)}`}
              title={`${label(which)} · ${fmt(sec)} · ${t('recordPlayer.clipHandleKeys')}`}
              className={cn('absolute flex h-5 cursor-ew-resize touch-none items-center gap-1 whitespace-nowrap rounded-[4px] px-1.5 text-[11px] font-semibold shadow-[0_8px_24px_rgb(0_0_0/.45)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink-hi',
                which === 'start' ? 'top-[22px] right-0 rounded-br-none' : 'top-0 left-0 rounded-bl-none',
                c.hold ? 'bg-brand/35 text-ground/70' : 'bg-brand text-ground')}
              onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); c.onGrab() }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture?.(e.pointerId)) c.onDrag(which, secAtX(e.clientX)) }}
              onPointerUp={() => c.onDrop()}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault(); e.stopPropagation()
                const step = (e.shiftKey ? 5 : 1) * (e.key === 'ArrowLeft' ? -1 : 1)
                c.onGrab(); c.onDrag(which, Math.max(0, Math.min(d, sec + step))); c.onDrop()
              }}>
              {label(which)}
              <span className="font-semibold tabular-nums opacity-70">{fmt(sec)}</span>
            </button>
            <span aria-hidden className={cn('pointer-events-none absolute bottom-0 top-0 w-[2px] -translate-x-1/2', c.hold ? 'bg-brand/35' : 'bg-brand')} />
          </div>
        )
        return (
          <div className="absolute inset-0 z-20">
            {/* The bracket between the handles, its duration in a bubble under the two flags. */}
            <div aria-hidden data-testid="clip-bracket" className={cn('pointer-events-none absolute top-[50px] z-10 h-2 border-x-2 border-t-2', c.hold ? 'border-brand/35' : 'border-brand')}
              style={{ left: `${pct(c.start)}%`, width: `${Math.max(0, pct(c.end) - pct(c.start))}%` }}>
              <span data-testid="clip-duration" className={cn('absolute -top-[7px] left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[4px] border bg-ground px-1.5 text-[11px] font-semibold tabular-nums leading-[14px]',
                c.hold ? 'border-brand/35 text-brand/50' : 'border-brand text-ink-hi')}>{c.label}</span>
            </div>
            {inView(c.start) && handle('start', c.start)}
            {inView(c.end) && handle('end', c.end)}
          </div>
        )
      })()}
      </div>

      {/* Timeline 3 px: played in the accent, the playhead with its thin line up to the markers. */}
      <div ref={trackRef} className="relative mt-1 h-4 cursor-pointer touch-none"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); p.onSeek(secAtX(e.clientX)) }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) p.onSeek(secAtX(e.clientX))
          const r = e.currentTarget.getBoundingClientRect()
          if (r.width > 0) setHover({ x: Math.max(0, Math.min(r.width, e.clientX - r.left)), sec: secAtX(e.clientX) })
        }}
        onPointerLeave={() => setHover(null)}
        role="slider" tabIndex={0} aria-label={t('recording.bar.timeline')} aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(p.currentTime)} aria-valuetext={fmt(p.currentTime)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); p.onSkip(-5) }
          if (e.key === 'ArrowRight') { e.preventDefault(); p.onSkip(5) }
        }}>
        {/* z-0 rule · z-[1] free (timing windows) · z-[2] played · z-[3] lead-in bands · z-[4] event points · z-[5] knob. */}
        <div className="absolute inset-x-0 top-1/2 z-0 h-[3px] -translate-y-1/2 rounded-full bg-rule" />
        {(p.timingWindows ?? []).map((w, i) => w.end > vs && w.start < vs + span && (
          <div key={`tw-${i}`} aria-hidden data-testid="timing-window" data-tone={w.tone} className={cn('pointer-events-none absolute top-1/2 z-[1] h-[5px] -translate-y-1/2 rounded-[2px]', TIMING_TONE[w.tone])}
            style={{ left: `${pct(w.start)}%`, width: `${Math.max(0.4, pct(w.end) - pct(w.start))}%` }} />
        ))}
        <div className="absolute left-0 top-1/2 z-[2] h-[3px] -translate-y-1/2 rounded-full bg-brand" style={{ width: `${pct(p.currentTime)}%` }} />
        {lead.bands.map((b, i) => (
          <div key={`lead-${i}`} aria-hidden data-testid="lead-band" className="pointer-events-none absolute top-1/2 z-[3] h-[7px] -translate-y-1/2 rounded-[2px] bg-[#F2C94C]/70"
            style={{ left: `${b.left}%`, width: `${b.width}%` }} />
        ))}
        {lead.dots.map((d) => (
          <span key={`dot-${d.time}`} aria-hidden data-testid="event-dot"
            className={cn('pointer-events-none absolute top-1/2 z-[4] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#E5484D] ring-2 ring-ground transition-transform', hoverDot === d ? 'h-[11px] w-[11px]' : 'h-[8px] w-[8px]')}
            style={{ left: `${d.pct}%` }} />
        ))}
        {p.clipEdit && (
          <div aria-hidden className={cn('pointer-events-none absolute top-1/2 z-[5] h-[11px] -translate-y-1/2 rounded-sm border', p.clipEdit.hold ? 'border-brand/20 bg-brand/10' : 'border-brand bg-brand/15')}
            style={{ left: `${pct(p.clipEdit.start)}%`, width: `${Math.max(0, pct(p.clipEdit.end) - pct(p.clipEdit.start))}%` }} />
        )}
        {p.clipWindow && (
          <div aria-hidden data-testid="clip-window" className="absolute top-1/2 h-[9px] -translate-y-1/2 rounded-sm border border-brand/70 bg-brand/[0.14]"
            style={{ left: `${pct(p.clipWindow.start)}%`, width: `${Math.max(0, pct(p.clipWindow.end) - pct(p.clipWindow.start))}%` }} />
        )}
        {hover && (hoverDot ? (
          // 10/12: over an event point, its label and exact time (several merged points: each one, 3 at most).
          <span aria-hidden data-testid="bar-hover-event" className="pointer-events-none absolute bottom-full z-30 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-[4px] bg-raised px-1.5 py-1 text-[11px] leading-[15px] text-ink-hi shadow-[0_8px_24px_rgb(0_0_0/.45)]"
            style={{ left: `clamp(80px, ${hoverDot.pct}%, calc(100% - 80px))` }}>
            {hoverDot.items.slice(0, 3).map((m, i) => (
              <span key={i} className="flex items-center gap-1.5"><span className="font-semibold tabular-nums text-[#E5484D]">{fmt(m.time)}</span><span>{m.label}</span></span>
            ))}
            {hoverDot.items.length > 3 && <span className="block text-ink-low">+{hoverDot.items.length - 3}</span>}
          </span>
        ) : (
          <span aria-hidden data-testid="bar-hover-time" className="pointer-events-none absolute bottom-full z-30 mb-1.5 -translate-x-1/2 rounded-[4px] bg-raised px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-ink-hi shadow-[0_8px_24px_rgb(0_0_0/.45)]"
            style={{ left: hover.x }}>{fmt(hover.sec)}{(() => { const w = (p.timingWindows ?? []).find((x) => hover.sec >= x.start && hover.sec < x.end); return w ? <span className="ml-1.5 font-normal text-ink">{w.label}</span> : null })()}</span>
        ))}
        <span aria-hidden className="pointer-events-none absolute bottom-1/2 w-px bg-ink-hi/40" style={{ left: `${pct(p.currentTime)}%`, height: 48 }} />
        {/* The knob stays inside the track at 0:00 and at the end (audit v2 07/12: it stuck out on the left). */}
        <span aria-hidden className="pointer-events-none absolute top-1/2 z-[5] h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-hi" style={{ left: `clamp(6px, ${pct(p.currentTime)}%, calc(100% - 6px))` }} />
      </div>

      {/* Controls. */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-1" data-testid="bar-transport">
          <IconBtn label={t('recording.bar.prevMoment')} disabled={!prevMoment} onClick={() => prevMoment && p.onSeek(jumpOf(prevMoment))}><SkipBack className="h-3.5 w-3.5 fill-current" /></IconBtn>
          <TextBtn label={t('recording.bar.back10')} onClick={() => p.onSkip(-10)}>−10</TextBtn>
          <button type="button" onClick={p.onTogglePlay} aria-label={p.playing ? t('recording.bar.pause') : t('recording.bar.play')}
            className="mx-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-ground hover:bg-ink-hi">
            {p.playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
          </button>
          <TextBtn label={t('recording.bar.fwd10')} onClick={() => p.onSkip(10)}>+10</TextBtn>
          <IconBtn label={t('recording.bar.nextMoment')} disabled={!nextMoment} onClick={() => nextMoment && p.onSeek(jumpOf(nextMoment))}><SkipForward className="h-3.5 w-3.5 fill-current" /></IconBtn>
          <span className="ml-2 whitespace-nowrap text-sm tabular-nums" data-testid="bar-time" aria-live="off">
            <span className="font-semibold text-ink-hi">{fmt(p.currentTime)}</span>
            <span className="text-ink-low"> / {fmt(p.duration)}</span>
          </span>
          <div className="ml-4 flex items-center gap-2">
            <button type="button" onClick={p.onToggleMute} aria-label={p.muted ? t('recording.bar.unmute') : t('recording.bar.mute')} title={p.muted ? t('recording.bar.unmute') : t('recording.bar.mute')}
              className="flex items-center gap-1 text-[13px] text-ink hover:text-ink-hi">
              {p.muted || p.volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span className="hidden xl:inline">{t('recordPlayer.bar.sound')}</span>
            </button>
            <input type="range" min={0} max={1} step={0.05} value={p.muted ? 0 : p.volume} onChange={(e) => p.onVolume(Number(e.target.value))}
              aria-label={t('recording.bar.volume')} className="h-1 w-16 cursor-pointer accent-[var(--accent)] xl:w-20" />
          </div>
          <div ref={speedRef} className="relative ml-2">
            <button type="button" onClick={() => setSpeedOpen((v) => !v)} aria-expanded={speedOpen} aria-label={t('recording.bar.speed')} title={t('recording.bar.speed')}
              className="flex h-8 min-w-[48px] items-center justify-center rounded-md border border-rule px-2 text-[13px] tabular-nums text-ink-hi hover:border-rule-strong">
              {p.speed}×
            </button>
            {speedOpen && (
              <div role="menu" className="absolute bottom-full left-0 z-40 mb-1 rounded-md border border-rule bg-raised py-1 shadow-[0_8px_24px_rgb(0_0_0/.45)]">
                {SPEEDS.map((s) => (
                  <button key={s} type="button" role="menuitemradio" aria-checked={p.speed === s} onClick={() => { p.onSpeed(s); setSpeedOpen(false) }}
                    className={cn('block w-full px-4 py-1 text-left text-[13px] tabular-nums hover:bg-surface', p.speed === s ? 'font-semibold text-brand' : 'text-ink')}>
                    {s}×
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5" data-testid="bar-actions">
          {p.onClip && <ActionBtn onClick={p.onClip} title={t('recording.clip.buttonHint')} testid="clip-button" kbd="C">{t('recordPlayer.bar.clip')}</ActionBtn>}
          {p.onMistake && <ActionBtn onClick={p.onMistake} title={t('recording.bar.mistakeHint')} testid="mistake-button" kbd="E">{t('recordPlayer.bar.mistake')}</ActionBtn>}
          {p.onNote && <ActionBtn onClick={p.onNote} title={t('recording.note.hint')} testid="take-note-button" kbd="N" strong>{t('recordPlayer.bar.note')}</ActionBtn>}
          <div className="flex items-center gap-1.5" data-testid="bar-trailing">{p.trailing}</div>
        </div>
      </div>

      {/* Filters, zoom and the shortcut sheet. In clip mode the clip block takes the filters' place: the bar keeps its
          height (review R-7, 29/11). */}
      <div className={cn('mt-2 flex items-center gap-2', p.wrapFilters ? 'min-h-8 flex-wrap' : 'h-8 flex-nowrap')}>
        {p.clipBlock ? <div className="min-w-0 flex-1">{p.clipBlock}</div> : p.filters && <div className="min-w-0 flex-1">{p.filters}</div>}
        <div className="ml-auto flex items-center gap-1.5">
          {p.onZoom && (
            <div className="flex h-7 items-center rounded-md border border-rule text-[12px] text-ink" data-testid="bar-zoom">
              <button type="button" onClick={() => p.onZoom?.(-1)} disabled={zoom === 1} aria-label={t('recordPlayer.bar.zoomOut')} title={t('recordPlayer.bar.zoomOut')}
                className="flex h-full w-6 items-center justify-center hover:text-ink-hi disabled:opacity-30"><Minus className="h-3 w-3" /></button>
              <span className="min-w-[56px] text-center tabular-nums">{t('recordPlayer.bar.zoom')} {zoom}×</span>
              <button type="button" onClick={() => p.onZoom?.(1)} disabled={zoom >= 10} aria-label={t('recordPlayer.bar.zoomIn')} title={t('recordPlayer.bar.zoomIn')}
                className="flex h-full w-6 items-center justify-center hover:text-ink-hi disabled:opacity-30"><Plus className="h-3 w-3" /></button>
            </div>
          )}
          <div ref={keysRef} className="relative">
            <button ref={keysBtnRef} type="button" onClick={() => setKeysOpen((v) => !v)} aria-expanded={keysOpen} aria-label={t('recordPlayer.bar.shortcuts')} title={t('recordPlayer.bar.shortcuts')}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-rule text-ink hover:text-ink-hi" data-testid="bar-shortcuts">
              <Keyboard className="h-3.5 w-3.5" />
            </button>
            {keysOpen && <ShortcutSheet />}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The shortcut sheet (unchanged shortcuts, record-player-3 « Raccourcis clavier »). */
function ShortcutSheet() {
  const { t } = useTranslation()
  const rows: Array<[string, string]> = [
    ['Espace / K', 'playPause'], ['← →', 'seek5'], ['J L', 'seek10'], ['[ ]', 'seek1'], [', .', 'speed'], ['+ −', 'zoom'], ['M', 'sound'],
    ['F', 'fullscreen'], ['E X', 'mistake'], ['N', 'note'], ['B', 'bookmark'], ['C', 'clip'], ['I / O', 'clipBounds'], ['↵ / Échap', 'clipKeys'],
    ['H', 'bar'], ['P', 'panel'], ['Maj+P', 'side'], ['H + P', 'clean'], ['Maj+↵', 'noteNewline'],
  ]
  return (
    <div role="dialog" aria-label={t('recordPlayer.shortcuts.title')} data-testid="shortcut-sheet"
      className="absolute bottom-full right-0 z-40 mb-1 w-[420px] rounded-md border border-rule bg-raised p-3 shadow-[0_8px_24px_rgb(0_0_0/.45)]">
      <p className="mb-2 text-sm font-semibold text-ink-hi">{t('recordPlayer.shortcuts.title')}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        {rows.map(([keys, k]) => (
          <div key={k} className="flex items-center gap-2 text-[13px]">
            <dt className="min-w-[64px] rounded-[4px] bg-surface px-1.5 py-0.5 text-center text-[11px] font-semibold text-ink-hi">{keys === 'Espace / K' ? `${t('recordPlayer.shortcuts.space')} / K` : keys.replace('Échap', t('recording.clip.escKey')).replace('Maj', t('recordPlayer.shortcuts.shift'))}</dt>
            <dd className="text-ink">{t(`recordPlayer.shortcuts.${k}`)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function ActionBtn({ onClick, title, testid, kbd, strong, children }: { onClick: () => void; title: string; testid: string; kbd: string; strong?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={title} data-testid={testid}
      className={cn('flex h-8 items-center gap-2.5 rounded-md border px-3 text-[13px] transition-[color,border-color,transform] hover:border-rule-strong hover:text-ink-hi active:scale-[0.97]',
        strong ? 'border-rule-strong text-ink-hi font-semibold' : 'border-rule text-ink-hi')}>
      {children}
      <kbd className="font-sans text-[10px] font-normal text-ink-low">{kbd}</kbd>
    </button>
  )
}

/** A plain text button of the bar (Barre, Panneau ▸). */
export function BarTextBtn({ label, onClick, pressed, disabled, testid, children }: { label: string; onClick: (e: { detail: number }) => void; pressed?: boolean; disabled?: boolean; testid?: string; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} aria-pressed={pressed} disabled={disabled} data-testid={testid}
      className="flex h-8 items-center whitespace-nowrap rounded-md border border-rule px-3 text-[13px] text-ink hover:border-rule-strong hover:text-ink-hi disabled:opacity-30">
      {children}
    </button>
  )
}

function TextBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick}
      className="flex h-8 min-w-[34px] items-center justify-center rounded-md px-1.5 text-[13px] font-semibold tabular-nums text-ink-hi hover:bg-surface">
      {children}
    </button>
  )
}

export function IconBtn({ label, onClick, disabled, pressed, boxed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; boxed?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled} aria-pressed={pressed}
      className={cn('flex h-8 w-8 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface hover:text-ink-hi disabled:opacity-30',
        boxed && 'border border-rule', pressed && 'text-brand')}>
      {children}
    </button>
  )
}
