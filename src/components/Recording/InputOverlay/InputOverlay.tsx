import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { frameAt, type InputFrame, type InputTrack } from '@/lib/inputTrackCore'
import {
  addKey, gridSize, keyLabel, keysOf, nearestCorner, removeKey, remapKey,
  OPACITY_MAX, OPACITY_MIN, SCALE_MAX, SCALE_MIN, type InputOverlayPrefs, type KeyboardLayout, type KeySlot, type OverlayCorner,
} from '@/lib/inputLayoutCore'

/**
 * « Affichage des inputs clavier/souris » (DECISIONS 10/12) · the keyboard and mouse drawn over the replay, lit in
 * step with the video (read from the <video> each frame, so a seek or a speed change follows at once).
 *
 * A layer of the video box only: it never reaches the bar or the timeline under the video. Click it for its
 * settings (shown beside it, never over it), drag it to another corner. The caps keep a « stream overlay » look
 * (dark glass, violet glow, after the user's reference) whatever the theme; the settings panel follows the theme.
 */

const EMPTY: InputFrame = { held: new Set(), fading: new Map(), chat: false }
const GLOW = '109, 93, 252'
const GLOW_HI = '150, 140, 255'

/**
 * The mouse clicks drawn as a mouse's two buttons, after the user's reference (user 10/12): left and right button
 * shapes with the wheel between them, no body under them and no frame. Units of the key grid.
 */
const MOUSE_GRID = { w: 3.1, h: 2.2 }
/** The side buttons 4 and 5 (user 10/12), a column left of the left button. */
const SIDE_COL = 0.6

/** Key unit (px) from the video box: ~3 % of its width (18 px at least, readable at 1024), scaled, never more than 45 % of the box per side. */
function unitFor(box: { w: number; h: number }, scale: number, cols: number, rows: number): number {
  const base = Math.min(34, Math.max(18, box.w * 0.03)) * scale
  const maxW = (box.w * 0.45) / Math.max(1, cols)
  const maxH = (box.h * 0.45) / Math.max(1, rows)
  return Math.max(10, Math.floor(Math.min(base, maxW, maxH)))
}

function intensity(frame: InputFrame, code: string): number {
  if (frame.held.has(code)) return 1
  const f = frame.fading.get(code)
  return f === undefined ? 0 : (1 - f) * (1 - f)
}

function signature(frame: InputFrame): string {
  const fading = [...frame.fading].map(([c, f]) => `${c}:${Math.round(f * 20)}`).sort().join(',')
  return `${[...frame.held].sort().join(',')}|${fading}|${frame.chat ? 1 : 0}`
}

function capStyle(i: number, unit: number): CSSProperties {
  return {
    background: i > 0
      ? `linear-gradient(180deg, rgba(${GLOW_HI}, ${0.55 + 0.4 * i}) 0%, rgba(${GLOW}, ${0.35 + 0.55 * i}) 100%)`
      // No frame behind the keys (user 10/12): each cap carries its own light dark tint to stay readable on the game.
      : 'linear-gradient(180deg, rgba(14,14,24,0.46) 0%, rgba(6,6,12,0.40) 100%)',
    borderColor: i > 0 ? `rgba(${GLOW_HI}, ${0.5 + 0.5 * i})` : 'rgba(255,255,255,0.22)',
    boxShadow: i > 0
      ? `0 0 ${Math.round(unit * 0.55 * i)}px rgba(${GLOW}, ${0.7 * i}), inset 0 1px 0 rgba(255,255,255,${0.18 + 0.2 * i})`
      : 'inset 0 1px 0 rgba(255,255,255,0.10)',
    color: `rgba(255,255,255,${0.8 + 0.2 * i})`,
    textShadow: '0 1px 2px rgba(0,0,0,0.7)',
    transform: i >= 1 ? 'translateY(1px)' : undefined,
  }
}

interface Props {
  track: InputTrack
  prefs: InputOverlayPrefs
  setPrefs: (patch: Partial<InputOverlayPrefs>) => void
  layout: KeyboardLayout
  systemLayout: KeyboardLayout
  videoRef: RefObject<HTMLVideoElement | null>
  /** Something else sits in the video's top-left corner (the strong-timing question): that corner is not used. */
  avoidTopLeft?: boolean
}

export function InputOverlay({ track, prefs, setPrefs, layout, systemLayout, videoRef, avoidTopLeft }: Props) {
  const { t } = useTranslation()
  const layerRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [frame, setFrame] = useState<InputFrame>(EMPTY)
  const [panel, setPanel] = useState(false)
  const [editing, setEditing] = useState(false)
  /** The slot waiting for a key press, or 'add'. */
  const [pick, setPick] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null)
  const dragStart = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  const keys = useMemo(() => keysOf(prefs), [prefs])
  const grid = useMemo(() => gridSize(keys), [keys])
  const mouseCols = prefs.mouse ? MOUSE_GRID.w + 0.45 : 0
  const unit = unitFor(box, prefs.scale, grid.w + mouseCols + 0.6, Math.max(grid.h, prefs.mouse ? MOUSE_GRID.h : 0) + 1.3)
  const corner: OverlayCorner = avoidTopLeft && prefs.corner === 'tl' ? 'tr' : prefs.corner
  const pickedSlot = pick && pick !== 'add' ? keys.find((k) => k.id === pick) ?? null : null

  useLayoutEffect(() => {
    const el = layerRef.current
    if (!el) return
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Each animation frame: the video's time → what is lit. A re-render only when the picture changes.
  useEffect(() => {
    let raf = 0
    let lastT = -1
    let lastSig = ''
    const tick = () => {
      const v = videoRef.current
      if (v) {
        const now = v.currentTime * 1000
        if (now !== lastT) {
          lastT = now
          const f = frameAt(track, now)
          const sig = signature(f)
          if (sig !== lastSig) { lastSig = sig; setFrame(f) }
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [track, videoRef])

  // Edit mode: the next key pressed goes to the picked slot (or is added). Captured before the player's shortcuts.
  useEffect(() => {
    if (!pick) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.code === 'Escape') { setPick(null); return }
      if (!e.code) return
      const next = pick === 'add' ? addKey(keys, e.code) : remapKey(keys, pick, e.code)
      setPrefs({ keys: next })
      setPick(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [pick, keys, setPrefs])

  useEffect(() => { if (!editing) setPick(null) }, [editing])

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.stopPropagation()
    dragStart.current = { x: e.clientX, y: e.clientY, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = dragStart.current
    if (!s) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.moved && Math.hypot(dx, dy) < 5) return
    s.moved = true
    setDrag({ dx, dy })
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const s = dragStart.current
    dragStart.current = null
    e.stopPropagation()
    if (!s) return
    if (!s.moved) {
      if (!editing) setPanel((p) => !p)
      return
    }
    setDrag(null)
    const layer = layerRef.current?.getBoundingClientRect()
    const own = (e.currentTarget as HTMLElement).getBoundingClientRect()
    if (!layer || layer.width === 0) return
    const cx = (own.left + own.width / 2 - layer.left) / layer.width
    const cy = (own.top + own.height / 2 - layer.top) / layer.height
    let next = nearestCorner(cx, cy)
    if (avoidTopLeft && next === 'tl') next = 'tr'
    setPrefs({ corner: next })
  }

  const top = corner[0] === 't'
  const right = corner[1] === 'r'
  const gap = Math.max(2, Math.round(unit * 0.12))
  const pad = Math.max(6, Math.round(unit * 0.3))
  const radius = Math.max(4, Math.round(unit * 0.2))
  const fontSize = Math.max(8, Math.round(unit * 0.34))

  return (
    <div ref={layerRef} className="pointer-events-none absolute inset-0 z-[15]" data-testid="input-overlay-layer">
      {box.w > 0 && (
        <div
          className={cn('absolute flex gap-2', top ? 'top-3 items-start' : 'bottom-3 items-end', right ? 'right-3 flex-row-reverse' : 'left-3')}
          style={drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
        >
          <div
            role="button"
            tabIndex={0}
            aria-expanded={panel}
            aria-label={`${t('inputDisplay.overlayLabel')} · ${t('inputDisplay.overlayHint')}`}
            onKeyDown={(e) => {
              // Enter / Space: the settings; arrows: another corner (the keyboard's way to « drag »).
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!editing) setPanel((p) => !p); return }
              const arrows: Record<string, (c: OverlayCorner) => OverlayCorner> = {
                ArrowLeft: (c) => `${c[0]}l` as OverlayCorner, ArrowRight: (c) => `${c[0]}r` as OverlayCorner,
                ArrowUp: (c) => `t${c[1]}` as OverlayCorner, ArrowDown: (c) => `b${c[1]}` as OverlayCorner,
              }
              const move = arrows[e.key]
              if (!move) return
              e.preventDefault(); e.stopPropagation()
              let next = move(corner)
              if (avoidTopLeft && next === 'tl') next = corner
              setPrefs({ corner: next })
            }}
            title={editing ? undefined : t('inputDisplay.overlayHint')}
            data-testid="input-overlay"
            data-corner={corner}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            // Only the keys and the mouse buttons are drawn: no frame, no background (user 10/12). The dashed outline
            // shows in the edit mode only.
            className={cn('pointer-events-auto relative select-none rounded-md touch-none',
              drag ? 'cursor-grabbing' : 'cursor-pointer',
              editing && 'outline-dashed outline-1 outline-offset-2 outline-white/50')}
            style={{ opacity: prefs.opacity, padding: pad }}
          >
            {/* Status line, shown only when there is something to say (chat paused, edit mode); its room is kept so
                the keys never move. */}
            <div className="flex items-center justify-start gap-2" style={{ height: Math.round(unit * 0.55), marginBottom: gap * 2, fontSize: Math.max(8, Math.round(unit * 0.28)) }}>
              {frame.chat && (
                <span data-testid="input-overlay-chat" className="rounded-full border border-white/20 bg-white/10 px-2 font-medium text-white/80" style={{ lineHeight: `${Math.round(unit * 0.5)}px` }}>
                  {t('inputDisplay.chat')}
                </span>
              )}
              {editing && !frame.chat && <span className="rounded-full bg-black/60 px-2 font-medium text-white/85" style={{ lineHeight: `${Math.round(unit * 0.5)}px` }}>{pick ? t('inputDisplay.pressKey') : t('inputDisplay.editing')}</span>}
            </div>
            <div className="flex items-start" style={{ gap: Math.round(unit * 0.45) }}>
              <div className="relative" style={{ width: grid.w * unit, height: grid.h * unit }}>
                {keys.map((k) => (
                  <KeyCap key={k.id} slot={k} unit={unit} gap={gap} radius={radius} fontSize={fontSize} layout={layout}
                    lit={intensity(frame, k.code)} editing={editing} picked={pick === k.id}
                    onPick={() => setPick((p) => (p === k.id ? null : k.id))} />
                ))}
              </div>
              {prefs.mouse && (
                <MouseButtons unit={unit} gap={gap} frame={frame} label={t('inputDisplay.mouse')} />
              )}
            </div>
          </div>

          {panel && (
            <OverlayPanel
              prefs={prefs} setPrefs={setPrefs} systemLayout={systemLayout} editing={editing} pick={pick}
              maxHeight={Math.max(120, box.h - 24)}
              onEdit={() => setEditing((v) => !v)}
              onAdd={() => setPick((p) => (p === 'add' ? null : 'add'))}
              pickedLabel={pickedSlot ? keyLabel(pickedSlot.code, layout) || t('inputDisplay.space') : null}
              onRemovePicked={() => { if (pickedSlot) { setPrefs({ keys: removeKey(keys, pickedSlot.id) }); setPick(null) } }}
              onReset={() => { setPick(null); setPrefs({ keys: null }) }}
              onClose={() => { setPanel(false); setEditing(false) }}
            />
          )}
        </div>
      )}
    </div>
  )
}

function KeyCap({ slot, unit, gap, radius, fontSize, layout, lit, editing, picked, onPick }: {
  slot: KeySlot; unit: number; gap: number; radius: number; fontSize: number; layout: KeyboardLayout; lit: number
  editing: boolean; picked: boolean; onPick: () => void
}) {
  const label = keyLabel(slot.code, layout)
  const style: CSSProperties = {
    left: slot.x * unit, top: slot.y * unit, width: slot.w * unit - gap, height: unit - gap,
    borderRadius: radius, fontSize: label.length > 3 ? Math.round(fontSize * 0.78) : fontSize,
    ...capStyle(picked ? 1 : lit, unit),
  }
  const cls = cn('absolute flex items-center justify-center border font-semibold tracking-wide transition-[transform] duration-75',
    editing && 'cursor-pointer border-dashed', picked && 'animate-pulse')
  if (!editing) return <div className={cls} style={style} data-code={slot.code} data-lit={lit > 0 ? '1' : undefined}>{label}</div>
  // Edit mode: the whole cap is the button (the panel's « Retirer » acts on the picked key: no badge over a small cap).
  return (
    <div className={cls} style={style} data-code={slot.code}>
      <button type="button" className="absolute inset-0" aria-label={label || slot.code} aria-pressed={picked} data-testid="input-key-pick"
        onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onPick() }} />
      <span className="pointer-events-none">{picked ? '?' : label}</span>
    </div>
  )
}

/**
 * Left / right buttons shaped like the top of a mouse (rounded outer corners), the wheel in the slot between them,
 * and the side buttons 5 (forward, upper) and 4 (back, lower) left of the left button, where a thumb reaches them.
 */
function MouseButtons({ unit, gap, frame, label }: { unit: number; gap: number; frame: InputFrame; label: string }) {
  const side = Math.round(SIDE_COL * unit)
  const w = MOUSE_GRID.w * unit
  const h = MOUSE_GRID.h * unit
  const slot = Math.max(6, Math.round(unit * 0.5))
  const btnW = (w - side - slot) / 2
  const sideW = side - Math.max(3, gap * 1.5)
  const sideH = Math.round(unit * 0.95)
  const sideFont = Math.max(8, Math.round(unit * 0.3))
  const btnH = h - gap
  const outer = Math.round(btnW * 0.95)
  const inner = Math.max(3, Math.round(unit * 0.14))
  const lower = Math.max(4, Math.round(unit * 0.3))
  const wheelW = Math.max(5, slot - Math.max(2, Math.round(gap * 1.2)))
  const wheelH = Math.round(btnH * 0.5)
  const half = (code: string): CSSProperties => {
    const i = intensity(frame, code)
    return i > 0 ? { background: `rgba(${GLOW_HI}, ${0.35 + 0.6 * i})`, boxShadow: `0 0 ${Math.round(unit * 0.4 * i)}px rgba(${GLOW}, ${0.7 * i})` } : {}
  }
  const lit = (code: string) => (intensity(frame, code) > 0 ? '1' : undefined)
  return (
    <div className="relative shrink-0" style={{ width: w, height: h }} data-testid="input-overlay-mouse" role="img" aria-label={label}>
      {([['MouseX2', '5', 0.35], ['MouseX1', '4', 0.35 + 0.95 + 0.12]] as const).map(([code, n, y]) => (
        <div key={code} className="absolute left-0 flex items-center justify-center rounded-full border font-semibold" data-code={code} data-lit={lit(code)}
          style={{ top: Math.round(y * unit), width: sideW, height: sideH, fontSize: sideFont, ...capStyle(intensity(frame, code), unit), transform: undefined }}>
          {n}
        </div>
      ))}
      <div className="absolute top-0 border" data-code="MouseLeft" data-lit={lit('MouseLeft')}
        style={{ left: side, width: btnW, height: btnH, borderRadius: `${outer}px ${inner}px ${inner}px ${lower}px`, ...capStyle(intensity(frame, 'MouseLeft'), unit), transform: undefined }} />
      <div className="absolute right-0 top-0 border" data-code="MouseRight" data-lit={lit('MouseRight')}
        style={{ width: btnW, height: btnH, borderRadius: `${inner}px ${outer}px ${lower}px ${inner}px`, ...capStyle(intensity(frame, 'MouseRight'), unit), transform: undefined }} />
      {/* The wheel: its upper half lights for a notch up, the lower half for a notch down, all of it for the middle button. */}
      <div className="absolute overflow-hidden rounded-full border" data-code="MouseMiddle" data-lit={lit('MouseMiddle')}
        style={{ left: side + btnW + (slot - wheelW) / 2, top: Math.round(btnH * 0.12), width: wheelW, height: wheelH, ...capStyle(intensity(frame, 'MouseMiddle'), unit), transform: undefined }}>
        <div className="absolute inset-x-0 top-0" style={{ height: wheelH / 2, ...half('WheelUp') }} data-code="WheelUp" data-lit={lit('WheelUp')} />
        <div className="absolute inset-x-0 bottom-0" style={{ height: wheelH / 2, ...half('WheelDown') }} data-code="WheelDown" data-lit={lit('WheelDown')} />
      </div>
    </div>
  )
}

function OverlayPanel({ prefs, setPrefs, systemLayout, editing, pick, pickedLabel, maxHeight, onEdit, onAdd, onReset, onRemovePicked, onClose }: {
  prefs: InputOverlayPrefs; setPrefs: (p: Partial<InputOverlayPrefs>) => void; systemLayout: KeyboardLayout
  editing: boolean; pick: string | null; pickedLabel: string | null; maxHeight: number
  onEdit: () => void; onAdd: () => void; onReset: () => void; onRemovePicked: () => void; onClose: () => void
}) {
  const { t } = useTranslation()
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  const chip = (on: boolean) => cn('h-7 flex-1 rounded-md border px-2 text-[12px] font-semibold',
    on ? 'border-brand bg-brand/15 text-ink-hi' : 'border-rule text-ink hover:border-rule-strong hover:text-ink-hi')
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- only stops the events from reaching the player (play / pause, shortcuts)
    <div data-testid="input-overlay-panel" role="dialog" aria-label={t('inputDisplay.panelTitle')}
      onPointerDown={stop} onPointerUp={stop} onClick={stop} onDoubleClick={stop} onKeyDown={stop}
      className="pointer-events-auto w-[236px] overflow-y-auto rounded-lg border border-rule bg-surface/95 p-2.5 text-ink shadow-lg"
      style={{ maxHeight }}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink-hi">{t('inputDisplay.panelTitle')}</h3>
        <button type="button" onClick={onClose} aria-label={t('inputDisplay.close')} title={t('inputDisplay.close')}
          className="flex h-6 w-6 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* While editing keys only the edit tools show (the display settings come back with « Terminé »). */}
      {!editing && (<>
      <p className="mb-1 flex items-baseline justify-between gap-2 text-[11px] font-medium text-ink-low">
        <span>{t('inputDisplay.layout')}</span>
        <span className="truncate font-normal">{t('inputDisplay.layoutDetected', { layout: systemLayout.toUpperCase() })}</span>
      </p>
      <div className="mb-2.5 flex gap-1.5">
        {(['qwerty', 'azerty'] as const).map((l) => (
          <button key={l} type="button" aria-pressed={(prefs.layout ?? systemLayout) === l} className={chip((prefs.layout ?? systemLayout) === l)}
            onClick={() => setPrefs({ layout: l === systemLayout ? null : l })} data-testid={`input-layout-${l}`}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      {/* Label · slider · value on one row each (the panel must fit a 1024 window's video). */}
      {/* The app's own Slider / Switch (audit F-5): Radix, arrow keys / Home / End / Space, themed. */}
      <div className="mb-1.5 grid grid-cols-[52px_1fr_40px] items-center gap-x-2 gap-y-2.5 text-[11px]">
        <span id="input-overlay-opacity-label" className="font-medium text-ink-low">{t('inputDisplay.opacity')}</span>
        <Slider aria-labelledby="input-overlay-opacity-label" min={OPACITY_MIN} max={OPACITY_MAX} step={0.05} value={[prefs.opacity]}
          onValueChange={([v]) => setPrefs({ opacity: v })} data-testid="input-overlay-opacity" />
        <span className="text-right tabular-nums text-ink">{Math.round(prefs.opacity * 100)} %</span>
        <span id="input-overlay-size-label" className="font-medium text-ink-low">{t('inputDisplay.size')}</span>
        <Slider aria-labelledby="input-overlay-size-label" min={SCALE_MIN} max={SCALE_MAX} step={0.05} value={[prefs.scale]}
          onValueChange={([v]) => setPrefs({ scale: v })} data-testid="input-overlay-size" />
        <span className="text-right tabular-nums text-ink">{Math.round(prefs.scale * 100)} %</span>
        <label htmlFor="input-overlay-mouse" className="col-span-2 font-medium text-ink-low">{t('inputDisplay.mouse')}</label>
        <Switch id="input-overlay-mouse" checked={prefs.mouse} onCheckedChange={(v) => setPrefs({ mouse: v })} className="justify-self-end" data-testid="input-overlay-mouse-switch" />
      </div>
      </>)}

      <div className={cn(!editing && 'border-t border-rule pt-2.5')}>
        <button type="button" onClick={onEdit} aria-pressed={editing} data-testid="input-overlay-edit"
          className={cn('mb-2 h-7 w-full rounded-md text-[12px] font-semibold', editing ? 'bg-brand text-brand-on' : 'border border-rule text-ink-hi hover:border-rule-strong')}>
          {editing ? t('inputDisplay.editDone') : t('inputDisplay.edit')}
        </button>
        {editing && (
          <>
            <p className="mb-2 text-[11px] leading-snug text-ink-low">{pick === 'add' ? t('inputDisplay.addHint') : t('inputDisplay.editHint')}</p>
            {pickedLabel !== null && (
              <button type="button" onClick={onRemovePicked} data-testid="input-key-remove"
                className="mb-1.5 h-7 w-full rounded-md border border-rule px-2 text-[12px] font-semibold text-ink-hi hover:border-rule-strong">
                {t('inputDisplay.removeKey', { key: pickedLabel })}
              </button>
            )}
            <div className="flex gap-1.5">
              <button type="button" onClick={onAdd} aria-pressed={pick === 'add'} className={chip(pick === 'add')} data-testid="input-overlay-add">{t('inputDisplay.add')}</button>
              <button type="button" onClick={onReset} className={chip(false)} disabled={!prefs.keys} data-testid="input-overlay-reset">{t('inputDisplay.reset')}</button>
            </div>
          </>
        )}
        {!editing && <p className="text-[11px] leading-snug text-ink-low">{t('inputDisplay.cornerHint')}</p>}
      </div>
    </div>
  )
}

/** The bar's toggle (a keyboard glyph), shown only when the recording has a track. */
export function InputOverlayToggleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 14" className={className} fill="none" stroke="currentColor" strokeWidth={1.4} aria-hidden>
      <rect x="0.7" y="0.7" width="18.6" height="12.6" rx="2.4" />
      <path d="M4 4.5h1M7.5 4.5h1M11 4.5h1M14.5 4.5h1M4 7.5h1M7.5 7.5h1M11 7.5h1M14.5 7.5h1M6 10.3h8" strokeLinecap="round" />
    </svg>
  )
}
