/**
 * The Empreinte's 3 sectors (DECISIONS 03/12): behind the radar, one wedge per category (Combat, Économie, Laning
 * phase) in a light tint of a theme colour, its name between its axes' labels. Shared by the dashboard's radar
 * (FootprintRadar) and the session / game sheets' (PlayerRadar), so both read the same. SVG fragment: draw it first.
 */
import { useTranslation } from 'react-i18next'
import { RADAR_AXES, radarAxisAngle, radarSectors, type RadarCategory } from '@/lib/fundamentalsRadarCore'

/** Theme colours of the sectors (tints only: the series keep their own colours). */
export const SECTOR_COLOR: Record<RadarCategory, string> = {
  combat: 'var(--fatale)',
  economy: 'var(--series-gold)',
  laning: 'var(--blue, var(--link))',
}

/** The categories present among the axes, in drawing order (for a legend beside the chart). */
export function sectorCategories(keys: readonly string[]): RadarCategory[] {
  return [...new Set(radarSectors(keys.map(categoryOfAxis)).map((s) => s.category))]
}

/** The category of an Empreinte axis key (the dashboard's and the sheets' radars share the keys). */
export const categoryOfAxis = (key: string): RadarCategory | undefined => RADAR_AXES.find((a) => a.key === key)?.category

export function RadarSectors({ keys, cx, cy, r, labelR, fontSize = 7, round = false, names = true }: {
  /** The axes drawn, in order. */
  keys: readonly string[]
  cx: number
  cy: number
  /** The outer ring's radius. */
  r: number
  /** Where the category names sit (between the axes' labels). */
  labelR: number
  fontSize?: number
  /** The chart's rings are circles (else polygons through the axes): the sectors follow them. */
  round?: boolean
  /** Audit 10/12 (I-10.9): false = no category names in the chart (the caller shows them in a legend: they fell on the axes' labels). */
  names?: boolean
}) {
  const { t } = useTranslation()
  const n = keys.length
  if (n < 3) return null
  const pt = (angle: number, radius: number) => [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius] as const
  const xy = ([x, y]: readonly [number, number]) => `${x.toFixed(1)},${y.toFixed(1)}`
  // A polygon ring's edge midpoint between two axes (the sector's border falls half way between them).
  const edgeMid = (i: number) => { const a = pt(radarAxisAngle(i, n), r), b = pt(radarAxisAngle(i + 1, n), r); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const }
  const name = (c: RadarCategory) => (c === 'combat' ? t('radar.sector.combat') : c === 'economy' ? t('radar.sector.economy') : t('radar.sector.laning'))
  return (
    <g aria-hidden pointerEvents="none">
      {radarSectors(keys.map(categoryOfAxis)).map((s) => {
        const a0 = radarAxisAngle(s.from - 0.5, n), a1 = radarAxisAngle(s.to + 0.5, n)
        const mid = (a0 + a1) / 2
        const [lx, ly] = pt(mid, labelR)
        const color = SECTOR_COLOR[s.category]
        const d = round
          ? `M${cx},${cy} L${xy(pt(a0, r))} A${r},${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${xy(pt(a1, r))} Z`
          : `M${cx},${cy} L${xy(edgeMid(s.from - 1))} ${Array.from({ length: s.to - s.from + 1 }, (_, k) => xy(pt(radarAxisAngle(s.from + k, n), r))).join(' ')} ${xy(edgeMid(s.to))} Z`
        return (
          <g key={`${s.category}-${s.from}`} data-sector={s.category}>
            <path d={d} fill={`color-mix(in oklab, ${color} 10%, transparent)`} />
            {names && <text x={lx} y={ly + fontSize / 3} textAnchor="middle" fontSize={fontSize} fontWeight={700} letterSpacing="0.03em"
              fill={`color-mix(in oklab, ${color} 78%, var(--text-low))`} style={{ textTransform: 'uppercase' }}>{name(s.category)}</text>}
          </g>
        )
      })}
    </g>
  )
}
