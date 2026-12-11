/**
 * The heatmap carousel (10/12): one fixed box, left / right arrows switch the map, the title, the subtitle and the zone
 * list follow. Maps (teamRecapCore.HEAT_KINDS): our activity in the early game, the fights after it, our vision early,
 * later, over the whole game. Shared by Stats collectives › Récap and Coaching › Suivi équipe › Cette semaine (there
 * with `compare`: the zone shares of this week against the weeks before).
 * Every map is seen from our base (bottom left; red side turned around). Vision is an approximation, said in its
 * subtitle: match-v5 gives no ward position, so the placer's position at that second stands for it.
 * v2.0 feedback (11/12): a click on the map opens it large (same arrows, same side toggle, same state), and the heat
 * reads stronger: a contrast curve that lifts the middle values, a darker Rift under it.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { HEAT, HEAT_KINDS, HEAT_SIDES, HEAT_ZONES, EARLY_FROM, EARLY_TO, heatZones, trueOrientation, type HeatKind, type HeatSide, type heatSetsBySide } from '@/lib/teamRecapCore'
import { cn } from '@/lib/utils'

const KEY = 'ascend.heatCarousel'
const readKind = (): HeatKind => { try { const v = localStorage.getItem(KEY) as HeatKind | null; return v && HEAT_KINDS.includes(v) ? v : 'activity' } catch { return 'activity' } }
/** 10/12: the side toggle, kept while the user moves between maps (and screens). */
const SIDE_KEY = 'ascend.heatCarousel.side'
const readSide = (): HeatSide => { try { const v = localStorage.getItem(SIDE_KEY) as HeatSide | null; return v && HEAT_SIDES.includes(v) ? v : 'both' } catch { return 'both' } }
type HeatSides = ReturnType<typeof heatSetsBySide>

/** Fill colour per map family: activity orange, fights rose, vision cyan. */
const FILL: Record<HeatKind, string> = {
  activity: 'fill-series-orange', fights: 'fill-series-rose', visionEarly: 'fill-series-cyan', visionLate: 'fill-series-cyan', visionAll: 'fill-series-cyan',
}
const BAR: Record<HeatKind, string> = {
  activity: 'bg-series-orange', fights: 'bg-series-rose', visionEarly: 'bg-series-cyan', visionLate: 'bg-series-cyan', visionAll: 'bg-series-cyan',
}

/** Cells under this share of the busiest one are left out (noise). */
export const HEAT_FLOOR = 0.04
/**
 * A cell's opacity (v = its share of the busiest cell, 0..1). v2.0 feedback: the old 0.15 + 0.7 v left most cells pale;
 * the power curve lifts the middle values (v = 0.25 → 0.62 instead of 0.33) and the busiest cell is fully opaque.
 */
export function heatOpacity(v: number): number {
  if (v < HEAT_FLOOR) return 0
  return Math.min(1, 0.35 + 0.65 * Math.pow(Math.min(1, v), 0.6))
}

export function HeatmapCarousel({ heats, compare, className, titleClassName, extra, bare = false }: {
  /** Inside a panel that has its own frame (Suivi équipe): no border, no padding of its own. */
  bare?: boolean
  /** The maps for both sides and for each side (teamRecapCore.heatSetsBySide). */
  heats: HeatSides
  /** The same maps over the weeks before (Suivi équipe): the zone list then shows the change in points. */
  compare?: HeatSides | null
  className?: string
  titleClassName?: string
  /** Something at the right of the title (a period label). */
  extra?: ReactNode
}) {
  const { t } = useTranslation()
  const version = useDdragonVersion()
  const [kind, setKindState] = useState<HeatKind>(readKind)
  const [loaded, setLoaded] = useState(false)
  const [open, setOpen] = useState(false)
  const setKind = (k: HeatKind) => { setKindState(k); try { localStorage.setItem(KEY, k) } catch { /* convenience */ } }
  const i = HEAT_KINDS.indexOf(kind)
  const step = (d: number) => setKind(HEAT_KINDS[(i + d + HEAT_KINDS.length) % HEAT_KINDS.length])
  const [side, setSideState] = useState<HeatSide>(readSide)
  const setSide = (s: HeatSide) => { setSideState(s); try { localStorage.setItem(SIDE_KEY, s) } catch { /* convenience */ } }
  const map = heats[side][kind]
  // Zones read on the stored grid (seen from our base: our jungle stays ours); one side alone is drawn as the Rift is.
  const shares = map ? heatZones(map.raw) : null
  const prev = compare?.[side][kind]
  const before = prev ? heatZones(prev.raw) : null
  const drawn = map ? (side === 'red' ? trueOrientation(map.grid, 'red') : map.grid) : null
  const cell = 100 / HEAT
  const sub = `${t(`heatCarousel.sub.${kind}`, { from: EARLY_FROM, to: EARLY_TO, games: map?.games ?? 0 })} · ${t(side === 'both' ? 'heatCarousel.orient.ours' : 'heatCarousel.orient.true')}`
  const noSide = side !== 'both' && heats.games[side] === 0
  const title = t(`heatCarousel.title.${kind}`)

  const svg = (
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" role="img"
      aria-label={map ? t('heatCarousel.aria', { title, games: map.games }) : t('heatCarousel.none')}>
      <rect width="100" height="100" rx="2" fill="var(--hextech-black)" />
      <image href={`https://ddragon.leagueoflegends.com/cdn/${version}/img/map/map11.png`} width="100" height="100" preserveAspectRatio="none"
        opacity={loaded ? 1 : 0} style={{ filter: 'brightness(0.35) saturate(0.5)' }} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />
      {drawn?.map((v, idx) => {
        const o = heatOpacity(v)
        // Row-major from the bottom (map y grows upwards): drawn from the top in SVG.
        return o > 0 && <rect key={idx} x={(idx % HEAT) * cell} y={(HEAT - 1 - Math.floor(idx / HEAT)) * cell} width={cell} height={cell} className={FILL[kind]} opacity={o} />
      })}
    </svg>
  )
  const empty = !map && <p className="pointer-events-none absolute inset-0 flex items-center justify-center p-3 text-center text-xs font-semibold leading-snug text-ink-hi [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]" data-heat-empty>{noSide ? t(`heatCarousel.noSide.${side}`) : t('heatCarousel.none')}</p>

  const header = (large: boolean) => (
    <div className="flex items-center gap-2">
      <button type="button" onClick={() => step(-1)} aria-label={t('heatCarousel.prev')} className={cn('flex shrink-0 items-center justify-center rounded border border-rule text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', large ? 'h-8 w-8' : 'h-6 w-6')}><ChevronLeft className={large ? 'h-4 w-4' : 'h-3.5 w-3.5'} /></button>
      <div className="min-w-0 flex-1" aria-live="polite">
        {large
          ? <DialogTitle className="truncate font-condensed text-lg font-extrabold uppercase tracking-[0.06em] text-ink-hi">{title}</DialogTitle>
          : <h3 className={cn('truncate font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi', titleClassName)}>{title}</h3>}
      </div>
      {!large && extra}
      <span className="shrink-0 text-[11px] tabular-nums text-ink-low">{i + 1}/{HEAT_KINDS.length}</span>
      <button type="button" onClick={() => step(1)} aria-label={t('heatCarousel.next')} className={cn('flex shrink-0 items-center justify-center rounded border border-rule text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', large ? 'h-8 w-8 mr-8' : 'h-6 w-6')}><ChevronRight className={large ? 'h-4 w-4' : 'h-3.5 w-3.5'} /></button>
    </div>
  )

  const sides = (large: boolean) => (
    <div className={cn('flex min-w-0 items-center gap-2', large ? 'mt-2' : bare ? 'mt-1 xl:mt-1.5' : 'mt-1.5')}>
      <div role="group" aria-label={t('analyst.filters.side')} className="flex shrink-0 overflow-hidden rounded-md border border-rule" data-heat-side={side}>
        {HEAT_SIDES.map((s) => (
          <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}
            className={cn('px-2 font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', large ? 'h-7 text-xs' : 'h-6 text-[11.5px]', side === s ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>
            {t(`analyst.filters.sides.${s}`)} <span className="text-ink-low">· {heats.games[s]}</span>
          </button>
        ))}
      </div>
      {/* Audit 10/12: the legend was cut; it takes two lines when it needs them. */}
      {large
        ? <DialogDescription className="min-w-0 flex-1 text-xs leading-snug text-ink-low">{sub}</DialogDescription>
        : <p className={cn('min-w-0 flex-1 text-[11px] leading-snug text-ink-low line-clamp-2', bare && 'hidden xl:block')} title={sub}>{sub}</p>}
    </div>
  )

  const zones = (large: boolean) => (
    // Where the map's weight goes, zone by zone (the bases left out).
    // In a small panel (Suivi équipe under 1280 px) the rows tighten and the change vs the weeks before waits for xl.
    <div className={cn('min-w-0 flex-1 flex flex-col justify-center', large ? 'gap-2.5' : bare ? 'gap-0 xl:gap-1.5' : 'gap-1.5')} data-heat-zones>
      <p className={cn('flex items-baseline justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-low', bare && !large && 'hidden xl:flex')}>
        <span>{t(`heatCarousel.zonesTitle.${kind}`)}</span>
        {compare && <span className="normal-case tracking-normal">{t('heatCarousel.vsBefore')}</span>}
      </p>
      {HEAT_ZONES.map((z) => {
        const v = shares ? shares[z as keyof typeof shares] * 100 : null
        const b = before ? before[z as keyof typeof before] * 100 : null
        const d = v != null && b != null ? v - b : null
        const cols = large
          ? (compare ? 'grid-cols-[minmax(0,110px)_minmax(0,1fr)_40px_52px]' : 'grid-cols-[minmax(0,110px)_minmax(0,1fr)_40px]')
          : compare ? 'grid-cols-[minmax(0,1fr)_32px] xl:grid-cols-[minmax(0,1fr)_32px_44px] 2xl:grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px_44px]' : 'grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px] xl:grid-cols-[minmax(0,1fr)_32px] 2xl:grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px]'
        return (
          <div key={z} className={cn('grid items-center gap-2', large ? 'text-sm' : bare ? 'text-[11px] leading-[15px] xl:text-xs xl:leading-normal' : 'text-xs', cols)}>
            <span className="truncate text-ink">{t(`team.v2.zones.${z}`)}</span>
            <span className={cn('overflow-hidden rounded-sm bg-raised', large ? 'block h-3' : cn('h-2.5', compare ? 'hidden 2xl:block' : 'block xl:hidden 2xl:block'))} role="img" aria-label={`${t(`team.v2.zones.${z}`)} ${v == null ? '—' : `${Math.round(v)} %`}`}>
              {v != null && <span className={cn('block h-full rounded-sm', BAR[kind])} style={{ width: `${v}%` }} />}
            </span>
            <span className="text-right tabular-nums text-ink-hi">{v == null ? '—' : `${Math.round(v)} %`}</span>
            {compare && <span className={cn('text-right tabular-nums', large ? 'text-xs' : 'hidden text-[11px] xl:inline', d == null || Math.abs(d) < 0.5 ? 'text-ink-low' : 'text-ink')}>{d == null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d))} pts`}</span>}
          </div>
        )
      })}
    </div>
  )

  return (
    <section aria-roledescription="carousel" aria-label={t('heatCarousel.label')} className={cn('flex min-w-0 flex-col', !bare && 'rounded-lg border border-rule bg-surface px-3.5 py-2.5', className)} data-heat-carousel={kind}>
      {header(false)}
      {sides(false)}
      <div className={cn('flex flex-1 gap-3', bare ? 'mt-1.5 xl:mt-2' : 'mt-2', bare ? 'min-h-[92px] xl:min-h-[176px]' : 'min-h-[176px]')} data-heatmap>
        {/* The map opens large on click (v2.0 feedback). */}
        <button type="button" onClick={() => setOpen(true)} aria-label={t('heatCarousel.enlarge', { title })} title={t('heatCarousel.enlarge', { title })}
          className={cn('group relative aspect-square h-full shrink-0 cursor-zoom-in self-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link md:self-stretch', bare ? 'max-h-[420px] max-w-[60%]' : 'max-h-[300px] max-w-[52%]')} data-heat-enlarge>
          {svg}
          {empty}
          <span aria-hidden className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-ground/70 text-ink-low opacity-70 transition-opacity group-hover:text-ink-hi group-hover:opacity-100"><Maximize2 className="h-3 w-3" /></span>
        </button>
        {zones(false)}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92vh] w-auto max-w-[96vw] flex-col gap-0 border-rule bg-surface p-5" data-heat-dialog>
          {header(true)}
          {sides(true)}
          {/* The dialog is the map plus a fixed zone column: no strip of empty surface beside them. */}
          <div className="mt-4 flex min-h-0 flex-1 items-stretch gap-6">
            <div className="relative aspect-square h-[min(70vh,640px,calc(96vw-380px))] shrink-0">
              {svg}
              {empty}
            </div>
            <div className="flex w-[300px] shrink-0">{zones(true)}</div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  )
}
