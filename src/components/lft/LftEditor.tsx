/**
 * Lot 22 (DECISIONS 03/12, DIRECTION « Lot 22 », maquettes v2/48-lft-*): the
 * looking-for-team editor's frame. The picture fills the window; its parts
 * (zones, `data-lft-zone` in LftPoster) show on hover, a click opens a pop-up
 * anchored beside the zone. Nothing here is drawn into the picture: the
 * outlines, labels and « + » pills live in a layer over it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { placePopup, type Box } from '@/lib/lftEditorCore'

/** The window's width, for the bar (compact under 1200, a rail above 1600). */
export function useWindowWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth))
  useEffect(() => {
    const on = () => setW(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return w
}

export interface ZoneRect extends Box {
  id: string
  /** An empty part (its box only exists in the editor). */
  ghost: boolean
}

/** Every zone of the picture, in px of `layer`: one box per id (the union of its parts), largest first. */
function measureZones(poster: HTMLElement, layer: HTMLElement): ZoneRect[] {
  const base = layer.getBoundingClientRect()
  const by = new Map<string, ZoneRect>()
  poster.querySelectorAll<HTMLElement>('[data-lft-zone]').forEach((el) => {
    const id = el.dataset.lftZone
    if (!id) return
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return
    const box = { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }
    const ghost = el.hasAttribute('data-lft-ghost')
    const prev = by.get(id)
    if (!prev) {
      by.set(id, { id, ghost, ...box })
      return
    }
    const x = Math.min(prev.x, box.x)
    const y = Math.min(prev.y, box.y)
    by.set(id, { id, ghost: prev.ghost && ghost, x, y, w: Math.max(prev.x + prev.w, box.x + box.w) - x, h: Math.max(prev.y + prev.h, box.y + box.h) - y })
  })
  return [...by.values()].sort((a, b) => b.w * b.h - a.w * a.h)
}

/**
 * The picture at its real size, scaled to fill the room it has, and the
 * zones' layer over it. `version` changes whenever the picture may have moved.
 */
export function PosterStage({ width, height, posterRef, version, zones, setZones, selected, labelOf, onPick, framing, children }: {
  width: number
  height: number
  posterRef: RefObject<HTMLDivElement>
  /** A new value whenever the picture may have moved. */
  version: unknown
  zones: ZoneRect[]
  setZones: (z: ZoneRect[]) => void
  selected: string | null
  labelOf: (id: string) => string
  onPick: (id: string, anchor: Box) => void
  /** The PC picture is being framed: drag moves it, the wheel zooms. */
  framing?: { onMove: (dx: number, dy: number, w: number, h: number) => void; onZoom: (delta: number) => void } | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  const room = useRef<HTMLDivElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const [avail, setAvail] = useState({ w: 0, h: 0 })
  const [hoverStage, setHoverStage] = useState(false)
  const [hot, setHot] = useState<string | null>(null)

  useLayoutEffect(() => {
    const el = room.current
    if (!el) return
    const measure = () => setAvail({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const scale = avail.w > 0 && avail.h > 0 ? Math.min(avail.w / width, avail.h / height) : 0
  const w = Math.floor(width * scale)
  const h = Math.floor(height * scale)

  const last = useRef('')
  const remeasure = useCallback(() => {
    const p = posterRef.current?.querySelector<HTMLElement>('[data-lft-poster]')
    if (!p || !layer.current) return
    const next = measureZones(p, layer.current)
    const key = JSON.stringify(next.map((z) => [z.id, Math.round(z.x), Math.round(z.y), Math.round(z.w), Math.round(z.h), z.ghost]))
    if (key !== last.current) {
      last.current = key
      setZones(next)
    }
  }, [posterRef, setZones])
  useLayoutEffect(() => {
    remeasure()
    // Pictures and fonts arrive after the first frame.
    const timer = window.setTimeout(remeasure, 400)
    const p = posterRef.current
    p?.addEventListener('load', remeasure, true)
    return () => {
      window.clearTimeout(timer)
      p?.removeEventListener('load', remeasure, true)
    }
  }, [remeasure, version, scale, posterRef])

  const drag = useRef<{ x: number; y: number } | null>(null)
  const pick = (z: ZoneRect) => {
    const base = layer.current?.getBoundingClientRect()
    if (!base) return
    onPick(z.id, { x: base.left + z.x, y: base.top + z.y, w: z.w, h: z.h })
  }

  return (
    <div ref={room} className="relative min-h-0 min-w-0 flex-1" onMouseEnter={() => setHoverStage(true)} onMouseLeave={() => { setHoverStage(false); setHot(null) }}>
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-md shadow-[0_18px_60px_rgba(0,0,0,0.55)]" style={{ width: w, height: h }}>
        <div ref={posterRef} style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }} aria-hidden>
          {children}
        </div>
        <div
          ref={layer}
          data-lft-zones=""
          className={cn('absolute inset-0', framing && 'cursor-grab active:cursor-grabbing')}
          onPointerDown={framing ? (e) => { drag.current = { x: e.clientX, y: e.clientY }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId) } : undefined}
          onPointerMove={framing ? (e) => {
            if (!drag.current) return
            framing.onMove(e.clientX - drag.current.x, e.clientY - drag.current.y, w, h)
            drag.current = { x: e.clientX, y: e.clientY }
          } : undefined}
          onPointerUp={framing ? () => { drag.current = null } : undefined}
          onWheel={framing ? (e) => framing.onZoom(e.deltaY < 0 ? 0.08 : -0.08) : undefined}
        >
          {/* The chosen zone: the rest of the picture dims. */}
          {selected && !framing && (() => {
            const z = zones.find((x) => x.id === selected)
            return z ? <div aria-hidden className="pointer-events-none absolute rounded-sm" style={{ left: z.x - 3, top: z.y - 3, width: z.w + 6, height: z.h + 6, boxShadow: '0 0 0 4000px rgba(5,4,2,0.38)' }} /> : null
          })()}
          {!framing && zones.map((z) => {
            const on = hot === z.id || selected === z.id
            const shown = hoverStage || on
            return (
              <button
                key={z.id}
                type="button"
                data-zone={z.id}
                aria-label={t('team.lft.editor.editZone', { zone: labelOf(z.id) })}
                onMouseEnter={() => setHot(z.id)}
                onMouseLeave={() => setHot((h2) => (h2 === z.id ? null : h2))}
                onFocus={() => setHot(z.id)}
                onBlur={() => setHot((h2) => (h2 === z.id ? null : h2))}
                onClick={() => pick(z)}
                className={cn(
                  'absolute rounded-sm outline-none transition-[background-color,border-color] duration-100',
                  z.ghost
                    ? shown ? 'border border-dashed border-hextech-gold/70 bg-hextech-black/55' : 'border border-transparent'
                    : on ? 'border-2 border-hextech-gold bg-hextech-gold/10' : shown ? 'border border-dashed border-hextech-gold/45' : 'border border-transparent',
                )}
                style={{ left: z.x - 3, top: z.y - 3, width: z.w + 6, height: z.h + 6 }}
              >
                {z.ghost && shown && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center truncate px-1 text-[11px] font-semibold text-hextech-gold-bright">+ {labelOf(z.id)}</span>
                )}
                {on && !z.ghost && (
                  <span className="pointer-events-none absolute -top-[21px] left-0 whitespace-nowrap rounded-sm bg-hextech-gold px-1.5 py-0.5 text-[11px] font-semibold leading-none text-hextech-black">
                    {labelOf(z.id)} ✎
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/**
 * A pop-up anchored next to a zone (or under a bar button), kept in the
 * window. Échap closes it; a click outside it and outside the zones too.
 */
export function Popup({ anchor, below, title, sub, onClose, footer, width = 400, children, label }: {
  anchor: Box
  /** Under the anchor (the bar's buttons) rather than beside it. */
  below?: boolean
  title: ReactNode
  sub?: ReactNode
  onClose: () => void
  footer?: ReactNode
  width?: number
  label: string
  children: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const { x: ax, y: ay, w: aw, h: ah } = anchor
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const place = () => {
      const size = { w: el.offsetWidth, h: el.offsetHeight }
      const view = { w: window.innerWidth, h: window.innerHeight }
      if (below) {
        const x = Math.max(8, Math.min(view.w - size.w - 8, ax))
        const y = Math.max(8, Math.min(view.h - size.h - 8, ay + ah + 6))
        setPos({ x, y })
      } else {
        setPos(placePopup({ x: ax, y: ay, w: aw, h: ah }, size, view))
      }
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(el)
    window.addEventListener('resize', place)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [ax, ay, aw, ah, below])
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }
    const down = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (!target || ref.current?.contains(target)) return
      if (target.closest('[data-zone],[data-lft-bar-trigger],[data-lft-keep-popup],[role="listbox"],[data-radix-popper-content-wrapper]')) return
      onClose()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', down, true)
    return () => {
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', down, true)
    }
  }, [onClose])
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className="fixed z-[60] flex max-h-[calc(100vh-16px)] flex-col rounded-lg border border-hextech-gold/40 bg-[#17120c] shadow-[0_18px_50px_rgba(0,0,0,0.6)]"
      style={{ width, left: pos?.x ?? -9999, top: pos?.y ?? -9999, visibility: pos ? 'visible' : 'hidden' }}
    >
      <div className="flex shrink-0 items-center gap-3 px-4 pb-2 pt-3">
        <h3 className="font-display text-[15px] font-bold uppercase tracking-wide text-hextech-text-bright">{title}</h3>
        {sub && <span className="min-w-0 flex-1 truncate text-xs text-hextech-text-dim">{sub}</span>}
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="ml-auto rounded p-1 text-hextech-text-dim hover:text-hextech-text-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link">
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-3">{children}</div>
      {footer && <div className="flex shrink-0 items-center gap-2 border-t border-hextech-border-dim px-4 py-2.5">{footer}</div>}
    </div>
  )
}

/** A labelled row of a pop-up: the label on the left, the controls on the right. */
export function Row({ label, aside, children }: { label: ReactNode; aside?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.25rem_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5">
      <div className="pt-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-hextech-text-dim">{label}</div>
      <div className="min-w-0">
        {aside && <div className="mb-1 flex justify-end">{aside}</div>}
        {children}
      </div>
    </div>
  )
}

/** Two to five choices in one segmented control. */
export function Seg<V extends string>({ value, onChange, options, label, size = 'sm' }: {
  value: V
  onChange: (v: V) => void
  options: Array<{ value: V; label: ReactNode; disabled?: boolean; title?: string }>
  label: string
  size?: 'sm' | 'xs'
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-hextech-border-dim bg-hextech-black/40 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'whitespace-nowrap rounded font-semibold transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link disabled:cursor-not-allowed disabled:opacity-40',
            size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
            value === o.value ? 'bg-hextech-gold/20 text-hextech-gold-bright' : 'text-hextech-text-dim hover:text-hextech-text-bright',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A small check box with its label, as a pill. */
export function CheckPill({ checked, onChange, children, disabled, title }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <label title={title} className={cn('inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs', disabled ? 'cursor-not-allowed border-hextech-border-dim text-hextech-text-dim opacity-60' : checked ? 'border-hextech-gold/60 text-hextech-gold-bright' : 'border-hextech-border-dim text-hextech-text')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-3.5 w-3.5 accent-[#D4A24C]" />
      {children}
    </label>
  )
}
