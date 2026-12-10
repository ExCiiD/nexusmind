/**
 * The heatmap carousel (10/12): one fixed box, left / right arrows switch the map, the title, the subtitle and the zone
 * list follow. Maps (teamRecapCore.HEAT_KINDS): our activity in the early game, the fights after it, our vision early,
 * later, over the whole game. Shared by Stats collectives › Récap and Coaching › Suivi équipe › Cette semaine (there
 * with `compare`: the zone shares of this week against the weeks before).
 * Every map is seen from our base (bottom left; red side turned around). Vision is an approximation, said in its
 * subtitle: match-v5 gives no ward position, so the placer's position at that second stands for it.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useDdragonVersion } from '@/hooks/useChampionIconUrl'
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

  return (
    <section aria-roledescription="carousel" aria-label={t('heatCarousel.label')} className={cn('flex min-w-0 flex-col', !bare && 'rounded-lg border border-rule bg-surface px-3.5 py-2.5', className)} data-heat-carousel={kind}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => step(-1)} aria-label={t('heatCarousel.prev')} className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-rule text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"><ChevronLeft className="h-3.5 w-3.5" /></button>
        <div className="min-w-0 flex-1" aria-live="polite">
          <h3 className={cn('truncate font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi', titleClassName)}>{t(`heatCarousel.title.${kind}`)}</h3>
        </div>
        {extra}
        <span className="shrink-0 text-[11px] tabular-nums text-ink-low">{i + 1}/{HEAT_KINDS.length}</span>
        <button type="button" onClick={() => step(1)} aria-label={t('heatCarousel.next')} className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-rule text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"><ChevronRight className="h-3.5 w-3.5" /></button>
      </div>
      {/* The side (the Objectifs switch): every game from our base, or one side's games as the Rift is drawn. */}
      <div className={cn('flex min-w-0 items-center gap-2', bare ? 'mt-1 xl:mt-1.5' : 'mt-1.5')}>
        <div role="group" aria-label={t('analyst.filters.side')} className="flex shrink-0 overflow-hidden rounded-md border border-rule" data-heat-side={side}>
          {HEAT_SIDES.map((s) => (
            <button key={s} type="button" aria-pressed={side === s} onClick={() => setSide(s)}
              className={cn('h-6 px-2 text-[11.5px] font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', side === s ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>
              {t(`analyst.filters.sides.${s}`)} <span className="text-ink-low">· {heats.games[s]}</span>
            </button>
          ))}
        </div>
        {/* Audit 10/12: the legend was cut; it takes two lines when it needs them. */}
        <p className={cn('min-w-0 flex-1 text-[11px] leading-snug text-ink-low line-clamp-2', bare && 'hidden xl:block')} title={sub}>{sub}</p>
      </div>
      <div className={cn('flex flex-1 gap-3', bare ? 'mt-1.5 xl:mt-2' : 'mt-2', bare ? 'min-h-[92px] xl:min-h-[176px]' : 'min-h-[176px]')} data-heatmap>
        <div className={cn('relative aspect-square h-full shrink-0 self-center md:self-stretch', bare ? 'max-h-[420px] max-w-[60%]' : 'max-h-[300px] max-w-[52%]')}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full" role="img"
            aria-label={map ? t('heatCarousel.aria', { title: t(`heatCarousel.title.${kind}`), games: map.games }) : t('heatCarousel.none')}>
            <rect width="100" height="100" rx="2" fill="var(--hextech-black)" />
            <image href={`https://ddragon.leagueoflegends.com/cdn/${version}/img/map/map11.png`} width="100" height="100" preserveAspectRatio="none"
              opacity={loaded ? 1 : 0} style={{ filter: 'brightness(0.45) saturate(0.6)' }} onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />
            {drawn?.map((v, idx) => v > 0.03 && (
              // Row-major from the bottom (map y grows upwards): drawn from the top in SVG.
              <rect key={idx} x={(idx % HEAT) * cell} y={(HEAT - 1 - Math.floor(idx / HEAT)) * cell} width={cell} height={cell}
                className={FILL[kind]} opacity={0.15 + v * 0.7} />
            ))}
          </svg>
          {/* Audit 10/12: the « no data » line was tiny on the minimap; now readable text over it. */}
          {!map && <p className="absolute inset-0 flex items-center justify-center p-3 text-center text-xs font-semibold leading-snug text-ink-hi [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]" data-heat-empty>{noSide ? t(`heatCarousel.noSide.${side}`) : t('heatCarousel.none')}</p>}
        </div>
        {/* Where the map's weight goes, zone by zone (the bases left out). */}
        {/* In a small panel (Suivi équipe under 1280 px) the rows tighten and the change vs the weeks before waits for xl. */}
        <div className={cn('min-w-0 flex-1', bare ? 'flex flex-col justify-center gap-0 xl:gap-1.5' : 'flex flex-col justify-center gap-1.5')} data-heat-zones>
          <p className={cn('flex items-baseline justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-low', bare && 'hidden xl:flex')}>
            <span>{t(`heatCarousel.zonesTitle.${kind}`)}</span>
            {compare && <span className="normal-case tracking-normal">{t('heatCarousel.vsBefore')}</span>}
          </p>
          {HEAT_ZONES.map((z) => {
            const v = shares ? shares[z as keyof typeof shares] * 100 : null
            const b = before ? before[z as keyof typeof before] * 100 : null
            const d = v != null && b != null ? v - b : null
            return (
              <div key={z} className={cn('grid items-center gap-2', bare ? 'text-[11px] leading-[15px] xl:text-xs xl:leading-normal' : 'text-xs', compare ? 'grid-cols-[minmax(0,1fr)_32px] xl:grid-cols-[minmax(0,1fr)_32px_44px] 2xl:grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px_44px]' : 'grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px] xl:grid-cols-[minmax(0,1fr)_32px] 2xl:grid-cols-[minmax(0,96px)_minmax(0,1fr)_36px]')}>
                <span className="truncate text-ink">{t(`team.v2.zones.${z}`)}</span>
                <span className={cn('h-2.5 overflow-hidden rounded-sm bg-raised', compare ? 'hidden 2xl:block' : 'block xl:hidden 2xl:block')} role="img" aria-label={`${t(`team.v2.zones.${z}`)} ${v == null ? '—' : `${Math.round(v)} %`}`}>
                  {v != null && <span className={cn('block h-full rounded-sm', BAR[kind])} style={{ width: `${v}%` }} />}
                </span>
                <span className="text-right tabular-nums text-ink-hi">{v == null ? '—' : `${Math.round(v)} %`}</span>
                {compare && <span className={cn('hidden text-right text-[11px] tabular-nums xl:inline', d == null || Math.abs(d) < 0.5 ? 'text-ink-low' : 'text-ink')}>{d == null ? '—' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d))} pts`}</span>}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
