// 10/12 (DECISIONS: captures entières, à l'échelle, jamais zoomées, avec des repères numérotés): a whole capture of a
// page in a frame that keeps its exact ratio (1208 × 864), and its key zones outlined with a number. Hovering a zone (or
// its line in the legend) lights both. Nothing sticks out of the frame. AUDIT_BETA2 I7/I8: each badge sits on a spot of
// the capture with no content (bx/by, picked by .harness/_helpbadges.mjs), never on a title or a button.
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { SHOT_H, SHOT_W, zonesOf, type ShotName } from './helpPages'

const SHOT_FILES = import.meta.glob<string>('../../assets/help/*/*.webp', { eager: true, import: 'default' })
export const shotUrl = (name: ShotName, light: boolean) => SHOT_FILES[`../../assets/help/${light ? 'latte' : 'obsidian'}/${name}.webp`]

/** Light palette in use? (applyTheme sets the root's color-scheme); follows a palette change made while the page is open. */
export function useLightPalette(): boolean {
  const read = () => document.documentElement.style.colorScheme === 'light'
  const [light, setLight] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setLight(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'data-theme'] })
    return () => obs.disconnect()
  }, [])
  return light
}

export function AnnotatedShot({ shot, alt, active, onActive, markers = true, style, className }: {
  shot: ShotName
  alt: string
  active?: number | null
  onActive?: (i: number | null) => void
  markers?: boolean
  style?: React.CSSProperties
  className?: string
}) {
  const light = useLightPalette()
  const zones = markers ? zonesOf(shot) : []
  return (
    <div
      className={cn('relative shrink-0 overflow-hidden rounded-md border border-rule bg-ground', className)}
      style={{ aspectRatio: `${SHOT_W} / ${SHOT_H}`, containerType: 'inline-size', ...style }}
      data-help-shot={shot}
    >
      <img src={shotUrl(shot, light)} alt={alt} draggable={false} className="absolute inset-0 h-full w-full" />
      {zones.map((z, i) => {
        const on = active === i
        return (
          <div
            key={i}
            aria-hidden
            onMouseEnter={() => onActive?.(i)}
            onMouseLeave={() => onActive?.(null)}
            className={cn('absolute rounded-[3px] border-2 transition-[background-color,border-color,opacity] duration-150',
              on ? 'border-brand bg-brand/15' : 'border-brand/70 bg-transparent', active != null && !on && 'opacity-40')}
            style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }}
          />
        )
      })}
      {zones.map((z, i) => {
        const on = active === i
        return (
          <span
            key={i}
            aria-hidden
            onMouseEnter={() => onActive?.(i)}
            onMouseLeave={() => onActive?.(null)}
            className={cn('absolute flex h-[clamp(14px,2.6cqw,18px)] min-w-[clamp(14px,2.6cqw,18px)] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full px-0.5 text-[clamp(9px,1.6cqw,11px)] font-bold tabular-nums text-ground shadow ring-1 ring-ground/60 transition-opacity duration-150',
              on ? 'bg-brand' : 'bg-brand/95', active != null && !on && 'opacity-40')}
            style={{ left: `${z.bx ?? z.x + 1}%`, top: `${z.by ?? z.y + 2}%` }}
          >{i + 1}</span>
        )
      })}
    </div>
  )
}

/** The numbered legend of a capture's zones (help.shots.<shot>.zones). */
export function ZoneLegend({ items, active, onActive }: {
  items: Array<{ t: string; d: string }>
  active: number | null
  onActive: (i: number | null) => void
}) {
  return (
    <ol className="space-y-1">
      {items.map((z, i) => (
        <li key={i}>
          <button
            type="button"
            onMouseEnter={() => onActive(i)}
            onMouseLeave={() => onActive(null)}
            onFocus={() => onActive(i)}
            onBlur={() => onActive(null)}
            aria-pressed={active === i}
            className={cn('flex w-full gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              active === i ? 'bg-raised' : 'hover:bg-raised/60')}
          >
            <span className="mt-px flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold tabular-nums text-ground">{i + 1}</span>
            <span className="min-w-0 text-sm leading-snug">
              <span className="font-semibold text-ink-hi">{z.t}</span>
              <span className="text-ink"> — {z.d}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}
