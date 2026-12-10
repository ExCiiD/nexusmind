import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Target, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { EmptyState, ErrorState, SkeletonKpiTiles } from '@/components/ui/data-state'
import { wrText } from '@/lib/winrate'
import type { ObjectiveKind, TeamGameTimeline, TeamObjectivesSummary, TeamTimelineEvent } from '@/lib/analyst'
import { clock, friezeTicks, pct, signedClockDiff, signedGold, type ObjectivesFilterState } from '@/lib/analystViews'
import { AnalystTile, FilterChip, NoticeBanner, ProgressBanner, ResultBadge, Segmented, SidePill, analystPanel } from './shared'
import { nf } from '@/lib/format'
import { GameIcon } from '@/components/GameIcon'

/**
 * #40 · 1/3, Stats collectives → « Objectifs » (docs/DESIGN_STATE.md § 10), on the Back-end contract
 * (TeamObjectivesSummary from summarizeTeamObjectives, src/lib/teamTimelineCore.ts). Shares are 0-1.
 */

// ── Filters ──────────────────────────────────────────────────────────────────

export function ObjectivesFilters({ value, onChange, games, patch }: {
  value: ObjectivesFilterState
  onChange: (v: ObjectivesFilterState) => void
  games: number | null
  patch: string | null
}) {
  const { t } = useTranslation()
  const toggleSource = (s: ObjectivesFilterState['sources'][number]) => {
    const on = value.sources.includes(s)
    if (on && value.sources.length === 1) return // at least one source stays on
    onChange({ ...value, sources: on ? value.sources.filter((x) => x !== s) : [...value.sources, s] })
  }
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-hextech-border-dim bg-hextech-dark/95 p-2 backdrop-blur">
      <Segmented
        label={t('analyst.filters.period')}
        value={value.period}
        onChange={(period) => onChange({ ...value, period })}
        options={(['7d', '30d', 'season', 'custom'] as const).map((id) => ({ id, label: t(`analyst.filters.periods.${id}`) }))}
      />
      {value.period === 'custom' && (
        <span className="flex items-center gap-1">
          <Input type="date" aria-label={t('analyst.filters.from')} value={value.from ?? ''} onChange={(e) => onChange({ ...value, from: e.target.value })} className="h-7 w-36 text-xs" />
          <Input type="date" aria-label={t('analyst.filters.to')} value={value.to ?? ''} onChange={(e) => onChange({ ...value, to: e.target.value })} className="h-7 w-36 text-xs" />
        </span>
      )}
      <span role="group" aria-label={t('analyst.filters.source')} className="flex items-center gap-1">
        {(['flex', 'scrim', 'tournament'] as const).map((s) => (
          <FilterChip key={s} on={value.sources.includes(s)} onToggle={() => toggleSource(s)}>{t(`analyst.common.source.${s}`)}</FilterChip>
        ))}
      </span>
      <Segmented
        label={t('analyst.filters.side')}
        value={value.side}
        onChange={(side) => onChange({ ...value, side })}
        options={(['both', 'blue', 'red'] as const).map((id) => ({ id, label: t(`analyst.filters.sides.${id}`) }))}
      />
      {games != null && (
        <span className="ml-auto font-mono text-xs text-hextech-text-dim">
          {t('analyst.objectives.count', { count: games })}{patch ? ` · ${t('analyst.objectives.patch', { patch })}` : ''}
        </span>
      )}
    </div>
  )
}

// ── 1. Control tiles ─────────────────────────────────────────────────────────

type Tiles = TeamObjectivesSummary['tiles']

const round = (v: number | null) => (v == null ? null : Math.round(v))

export function ControlTiles({ tiles, lowSample, compact = false }: { tiles: Tiles; lowSample: boolean; compact?: boolean }) {
  const { t } = useTranslation()
  const pctText = (share: number | null) => (share == null ? '—' : `${Math.round(share * 100)} %`)
  const tone = (share: number | null) => (share == null ? 'text-hextech-text-dim' : wrText(share * 100, null, lowSample))
  const timing = (sec: number | null) => (sec == null ? undefined : clock(sec))
  const note = lowSample ? t('analyst.common.lowSample') : undefined
  const grubShare = tiles.grubs.avgTaken != null && tiles.grubs.available > 0 ? tiles.grubs.avgTaken / tiles.grubs.available : null
  const items: Array<{ key: string; icon: ReactNode; value: string; valueClass: string; foot?: string }> = [
    {
      key: 'dragons', icon: <GameIcon kind="dragon" size={18} label="" />, value: pctText(tiles.dragons.share), valueClass: tone(tiles.dragons.share),
      foot: [
        tiles.dragons.firstDragonShare != null && t('analyst.objectives.tiles.firstDrake', { pct: round(pct(tiles.dragons.firstDragonShare)) }),
        tiles.dragons.soulGames > 0 && t('analyst.objectives.tiles.soul', { ours: tiles.dragons.soulsOurs, games: tiles.dragons.soulGames }),
      ].filter(Boolean).join(' · ') || undefined,
    },
    {
      // « x / 3 » since patch 25.09, « x / 6 » before (grubs.available).
      key: 'grubs', icon: <GameIcon kind="grubs" size={18} label="" />,
      value: tiles.grubs.avgTaken != null ? `${nf(tiles.grubs.avgTaken, 1)} / ${tiles.grubs.available}` : '—',
      valueClass: tone(grubShare),
      foot: tiles.grubs.firstCampShare != null ? t('analyst.objectives.tiles.firstCamp', { pct: round(pct(tiles.grubs.firstCampShare)) }) : undefined,
    },
    { key: 'herald', icon: <GameIcon kind="herald" size={18} label="" />, value: pctText(tiles.herald.share), valueClass: tone(tiles.herald.share), foot: timing(tiles.herald.avgAtSec) },
    {
      key: 'baron', icon: <GameIcon kind="baron" size={18} label="" />, value: pctText(tiles.baron.share), valueClass: tone(tiles.baron.share),
      foot: tiles.baron.baronToWinShare != null ? t('analyst.objectives.tiles.baronToWin', { pct: round(pct(tiles.baron.baronToWinShare)) }) : undefined,
    },
    { key: 'firstBlood', icon: <GameIcon kind="kills" size={18} label="" />, value: pctText(tiles.firstBlood.share), valueClass: tone(tiles.firstBlood.share), foot: timing(tiles.firstBlood.avgAtSec) },
    {
      key: 'firstTower', icon: <GameIcon kind="tower" size={18} label="" />, value: pctText(tiles.firstTower.share), valueClass: tone(tiles.firstTower.share),
      foot: [timing(tiles.firstTower.avgAtSec), tiles.firstTower.mostLane && t(`analyst.objectives.lanes.${tiles.firstTower.mostLane}`)].filter(Boolean).join(' · ') || undefined,
    },
  ]
  return (
    <div className={cn('grid gap-3', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-6 max-xl:gap-2')}>
      {(compact ? items.slice(0, 3) : items).map((it) => (
        <AnalystTile key={it.key} label={t(`analyst.objectives.tiles.${it.key}`)} icon={compact ? undefined : it.icon}
          value={it.value} valueClass={it.valueClass} note={note} foot={compact ? undefined : it.foot} />
      ))}
    </div>
  )
}

// ── 2. Gold difference curve ─────────────────────────────────────────────────

const W = 600
const H = 180
const PAD = 8

/** SVG path of a per-minute series; a gap (null: no game lasted that long) starts a new segment. */
function pathOf(series: Array<number | null>, maxAbs: number): string {
  const n = Math.max(1, series.length - 1)
  let d = ''
  let pen = false
  series.forEach((v, i) => {
    if (v == null) { pen = false; return }
    const x = PAD + (i / n) * (W - 2 * PAD)
    const y = H / 2 - (v / maxAbs) * (H / 2 - PAD)
    d += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)} `
    pen = true
  })
  return d.trim()
}

export function GoldDiffChart({ curve, side, fill = false, title }: { curve: TeamObjectivesSummary['goldCurve']; side: ObjectivesFilterState['side']; /** 04/12: from xl, the drawing takes its card's height (no empty band under it). */ fill?: boolean; /** v2 (10/12): « Écart de gold » in Stats collectives › Récap. */ title?: string }) {
  const { t } = useTranslation()
  const [hover, setHover] = useState<number | null>(null)
  const showSides = side === 'both' && curve.blue.some((v) => v != null) && curve.red.some((v) => v != null)
  const values = [...curve.all, ...(showSides ? [...curve.blue, ...curve.red] : [])].filter((v): v is number => v != null)
  const maxAbs = Math.max(500, ...values.map(Math.abs))
  const last = Math.max(1, curve.all.length - 1)
  const marks = [10, 15, 20].filter((m) => curve.all[m] != null)
  const xPct = (m: number) => (m / last) * 100
  return (
    <section className={cn(analystPanel, 'p-4', fill && 'xl:flex xl:flex-col')} aria-labelledby="gold-diff-title">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 id="gold-diff-title" className="text-sm font-semibold text-hextech-text-bright">{title ?? t('analyst.objectives.gold.title')}</h3>
        {showSides && (
          <span className="flex items-center gap-3 text-[11px] text-hextech-text-dim">
            <span className="flex items-center gap-1"><span aria-hidden className="h-0.5 w-4 bg-hextech-gold" />{t('analyst.objectives.gold.all')}</span>
            <span className="flex items-center gap-1"><span aria-hidden className="h-0.5 w-4 bg-side" />{t('analyst.common.side.blue')}</span>
            <span className="flex items-center gap-1"><span aria-hidden className="h-0.5 w-4 bg-series-rose" />{t('analyst.common.side.red')}</span>
          </span>
        )}
      </div>
      <div className={cn('relative', fill && 'xl:min-h-44 xl:flex-1')}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          // Fills the card's width at any size (the drawing stretches; the strokes do not: non-scaling-stroke).
          preserveAspectRatio="none"
          className={cn('h-44 w-full', fill && 'xl:absolute xl:inset-0 xl:h-full')}
          role="img"
          aria-label={t('analyst.objectives.gold.aria', { values: marks.map((m) => `${m} min ${signedGold(curve.all[m]!)}`).join(', ') })}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const m = Math.round(((e.clientX - r.left) / r.width) * last)
            setHover(Math.max(0, Math.min(last, m)))
          }}
          onMouseLeave={() => setHover(null)}
        >
          <line x1={PAD} x2={W - PAD} y1={H / 2} y2={H / 2} className="stroke-hextech-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {/* Audit 10/12: the side curves were pale in Latte (fixed sky / rose 400, 1 px): the theme's side colours, 1.5 px. */}
          {showSides && <path d={pathOf(curve.blue, maxAbs)} fill="none" className="stroke-side" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
          {showSides && <path d={pathOf(curve.red, maxAbs)} fill="none" className="stroke-series-rose" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
          <path d={pathOf(curve.all, maxAbs)} fill="none" className="stroke-hextech-gold" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          {hover != null && (
            <line x1={PAD + (hover / last) * (W - 2 * PAD)} x2={PAD + (hover / last) * (W - 2 * PAD)} y1={PAD} y2={H - PAD} className="stroke-hextech-text-dim" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        {hover != null && curve.all[hover] != null && (
          <div className="pointer-events-none absolute top-1 rounded border border-hextech-border bg-hextech-black/90 px-2 py-1 font-mono text-[11px] text-hextech-text-bright"
            style={{ left: `${xPct(hover)}%`, transform: 'translateX(-50%)' }}>
            {t('analyst.objectives.gold.tooltip', { min: hover, value: signedGold(curve.all[hover]!) })}
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-end gap-5 font-mono text-xs">
        {marks.map((m) => (
          <span key={m} className="text-hextech-text-dim">
            {m} min <span className={curve.all[m]! >= 0 ? 'text-hextech-green' : 'text-hextech-red'}>{signedGold(curve.all[m]!)}</span>
          </span>
        ))}
      </div>
    </section>
  )
}

// ── 3. Games frieze ──────────────────────────────────────────────────────────

/** One marker per objective: the game's own icon (DECISIONS 03/12), ours blue and theirs red as in its scoreboard (the
 *  grubs, with no team version, read by the event's tooltip); first blood keeps its star, filled ours, outlined theirs. */
function Marker({ kind, ours, neutral = false }: { kind: ObjectiveKind; ours: boolean; neutral?: boolean }) {
  if (kind !== 'firstBlood') return <GameIcon kind={kind} team={neutral ? null : ours ? 'ally' : 'enemy'} size={16} label="" />
  // First blood = the game's kills icon; ours / theirs by its ring (the kills icon has no team colours).
  return <span className={cn('inline-flex rounded-full', !neutral && (ours ? 'ring-1 ring-hextech-gold' : 'ring-1 ring-wr-bad'))}><GameIcon kind="kills" size={14} label="" /></span>
}

/**
 * Audit 10/12 (markers overlapping at 1024): events closer than `gap` (share of the game) than the one before alternate
 * above and below the bar's middle, so two close markers stay both visible. Returns a vertical offset (px) per event.
 */
export function friezeNudges(events: ReadonlyArray<{ atSec: number }>, durationSec: number, gap = 0.04): number[] {
  // Final audit (◐ at 1024, Latte): a run of close markers alternates from its first one (−6, +6, −6…), so the
  // second sits clear of the first; a lone marker stays on the middle line. `gap` comes from the track's real width.
  const order = events.map((e, i) => ({ at: e.atSec / Math.max(1, durationSec), i })).sort((a, b) => a.at - b.at)
  const out = new Array<number>(events.length).fill(0)
  let run: number[] = []
  const flush = () => { if (run.length > 1) run.forEach((i, k) => { out[i] = k % 2 === 0 ? -FRIEZE_NUDGE : FRIEZE_NUDGE }); run = [] }
  let prev = -1
  for (const { at, i } of order) {
    if (prev >= 0 && at - prev >= gap) flush()
    run.push(i); prev = at
  }
  flush()
  return out
}

/** Vertical offset (px) of a nudged marker: 16 px markers on a 24 px track overlap by 4 px at most. */
const FRIEZE_NUDGE = 6
/** A marker's width (px): two markers closer than this on the track would overlap. */
const FRIEZE_MARKER = 16

/** The share of the game one marker covers on the frieze's track (all rows share the track width). */
function useFriezeGap(listRef: RefObject<HTMLUListElement | null>, fallback = 0.04): number {
  const [gap, setGap] = useState(fallback)
  useLayoutEffect(() => {
    const track = () => listRef.current?.querySelector<HTMLElement>('[data-frieze-track]')
    const measure = () => { const w = track()?.getBoundingClientRect().width ?? 0; if (w > 0) setGap(FRIEZE_MARKER / w) }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' && listRef.current ? new ResizeObserver(measure) : null
    if (listRef.current) ro?.observe(listRef.current)
    return () => ro?.disconnect()
  }, [listRef])
  return gap
}

const DRAGON_TYPES = new Set(['FIRE', 'WATER', 'EARTH', 'AIR', 'HEXTECH', 'CHEMTECH'])

function eventLabel(t: (k: string, o?: Record<string, unknown>) => string, e: TeamTimelineEvent): string {
  let name = t(`analyst.objectives.kinds.${e.kind}`)
  if (e.kind === 'dragon' && e.subType && DRAGON_TYPES.has(e.subType)) name = t(`analyst.objectives.dragonTypes.${e.subType}`)
  if (e.kind === 'tower' && e.lane) name = `${name} ${t(`analyst.objectives.lanes.${e.lane}`)}`
  if (e.kind === 'grubs' && e.count && e.count > 1) name = `${name} ×${e.count}`
  return t('analyst.objectives.frieze.event', { name, time: clock(e.atSec), who: t(e.ours ? 'analyst.objectives.frieze.byUs' : 'analyst.objectives.frieze.byThem') })
}

export function FriezeLegend() {
  const { t } = useTranslation()
  const kinds: ObjectiveKind[] = ['dragon', 'elder', 'grubs', 'herald', 'baron', 'tower', 'firstBlood']
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-hextech-text-dim">
      {kinds.map((k) => <span key={k} className="flex items-center gap-1"><Marker kind={k} ours neutral />{t(`analyst.objectives.kinds.${k}`)}</span>)}
      <span className="flex items-center gap-1"><Marker kind="dragon" ours />{t('analyst.objectives.frieze.us')}</span>
      <span className="flex items-center gap-1"><Marker kind="dragon" ours={false} />{t('analyst.objectives.frieze.them')}</span>
    </div>
  )
}

/** A frieze row's height (p-1 around the 24 px bar, 4 px between rows); below xl the game line sits above the bar. */
const FRIEZE_ROW = 36
/** Final audit (markers grouped at 1024): below xl the game's line goes above a full-width track, which doubles its room. */
const FRIEZE_LI = 'flex w-full flex-col items-stretch gap-0.5 xl:flex-row xl:items-center xl:gap-3'
const FRIEZE_INFO = 'flex w-full shrink-0 flex-nowrap items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs xl:w-[300px]'

export function GamesFrieze({ games, onOpenGame, onOpenEvent, pageSize = 10, fit = false }: {
  games: TeamGameTimeline[]; onOpenGame?: (gameId: string) => void; pageSize?: number
  /** v2 (10/12): each event is a button that opens the recording at that moment (Stats collectives › Parties). */
  onOpenEvent?: (gameId: string, atSec: number) => void
  /** 03/12 (no page scroll): as many games as the window holds under the list's top, page by page. */
  fit?: boolean
}) {
  const { t, i18n } = useTranslation()
  const [shown, setShown] = useState(pageSize)
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState(pageSize)
  const listRef = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    if (!fit) return
    const measure = () => {
      const top = listRef.current?.getBoundingClientRect().top ?? 0
      // FRIEZE_ROW px a game; the room under the list: the panel's padding and the page's bottom margin.
      // v2 (10/12): inside a host panel (Stats collectives › Parties), the room is the panel's, not the window's.
      const host = listRef.current?.closest('[data-frieze-host]')
      const bottom = host ? host.getBoundingClientRect().bottom - 10 : window.innerHeight - 44
      // The real row height (one or two lines by width), plus the list's 4 px spacing.
      const li = listRef.current?.querySelector('li')?.getBoundingClientRect().height
      const row = li ? li + 4 : FRIEZE_ROW
      setRows(Math.max(2, Math.min(20, Math.floor((bottom - top) / row))))
    }
    measure()
    window.addEventListener('resize', measure)
    // v2: the host panel settles after the first frame (its header can wrap): measure again when it resizes.
    const host = listRef.current?.closest('[data-frieze-host]')
    const ro = host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    if (host) ro?.observe(host)
    return () => { window.removeEventListener('resize', measure); ro?.disconnect() }
  }, [fit])
  const gap = useFriezeGap(listRef)
  const pages = fit ? Math.max(1, Math.ceil(games.length / rows)) : 1
  const at = Math.min(page, pages - 1)
  const list = fit ? games.slice(at * rows, at * rows + rows) : games.slice(0, shown)
  return (
    <section className={cn(analystPanel, fit ? 'space-y-2 px-4 py-3' : 'space-y-3 p-4')} aria-labelledby="frieze-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="frieze-title" className="text-sm font-semibold text-hextech-text-bright">{t('analyst.objectives.frieze.title')}</h3>
        <FriezeLegend />
        {fit && pages > 1 && (
          <span className="flex items-center gap-1 text-xs text-hextech-text-dim">
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label={t('analyst.objectives.frieze.prev')}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="tabular-nums">{t('analyst.objectives.frieze.range', { from: at * rows + 1, to: Math.min(games.length, at * rows + rows), total: games.length })}</span>
            <Button variant="outline" size="sm" className="h-7 w-7 p-0" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label={t('analyst.objectives.frieze.next')}><ChevronRight className="h-4 w-4" /></Button>
          </span>
        )}
      </div>
      <ul ref={listRef} className={fit ? 'space-y-1' : 'space-y-1.5'}>
        {onOpenEvent && list.map((g) => (
          <li key={g.gameId} className={cn(FRIEZE_LI, 'rounded-md transition-colors hover:bg-hextech-elevated', fit ? 'p-1' : 'p-1.5')} data-frieze-row>
            <button type="button" onClick={() => onOpenGame?.(g.gameId)} disabled={!onOpenGame} title={t('analyst.objectives.frieze.openGame')}
              className={cn(FRIEZE_INFO, 'rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link')}>
              <span className="shrink-0 font-mono text-hextech-text-dim">{new Date(g.playedAt).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' })}</span>
              <span className="min-w-0 truncate font-medium text-hextech-text-bright underline-offset-2 hover:underline" title={g.opponentName ?? undefined}>{g.opponentName ?? t('analyst.common.unknownOpponent')}</span>
              <span className="shrink-0"><SidePill side={g.side} /></span>
              <span className="shrink-0"><ResultBadge win={g.win} /></span>
              <span className="shrink-0 font-mono text-hextech-text-dim">{clock(g.durationSec)}</span>
            </button>
            <span className="relative h-6 min-w-0 rounded bg-hextech-black/40 xl:flex-1" data-frieze-track>
              {friezeTicks(g.durationSec).map((m) => (
                <span key={m} aria-hidden className="absolute top-0 h-full w-px bg-hextech-border-dim" style={{ left: `${((m * 60) / g.durationSec) * 100}%` }} />
              ))}
              {(() => { const dy = friezeNudges(g.events, g.durationSec, gap); return g.events.map((e, i) => (
                <button key={i} type="button" title={`${eventLabel(t, e)} · ${t('analyst.objectives.frieze.openMoment')}`} aria-label={`${eventLabel(t, e)} · ${t('analyst.objectives.frieze.openMoment')}`}
                  onClick={() => onOpenEvent(g.gameId, e.atSec)}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                  style={{ left: `${Math.min(100, (e.atSec / g.durationSec) * 100)}%`, marginTop: dy[i] }}>
                  <Marker kind={e.kind} ours={e.ours} />
                </button>
              )) })()}
            </span>
          </li>
        ))}
        {!onOpenEvent && list.map((g) => (
          <li key={g.gameId}>
            <button
              type="button"
              onClick={() => onOpenGame?.(g.gameId)}
              disabled={!onOpenGame}
              className={cn(FRIEZE_LI, 'rounded-md text-left transition-colors hover:bg-hextech-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:cursor-default', fit ? 'p-1' : 'p-1.5')}
            >
              {/* One line (03/12): the opponent's name is what gives way. */}
              <span className={FRIEZE_INFO}>
                <span className="shrink-0 font-mono text-hextech-text-dim">{new Date(g.playedAt).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short' })}</span>
                <span className="min-w-0 truncate font-medium text-hextech-text-bright" title={g.opponentName ?? undefined}>{g.opponentName ?? t('analyst.common.unknownOpponent')}</span>
                <span className="shrink-0"><SidePill side={g.side} /></span>
                <span className="shrink-0"><ResultBadge win={g.win} /></span>
                <span className="shrink-0 font-mono text-hextech-text-dim">{clock(g.durationSec)}</span>
              </span>
              <span className="relative h-6 min-w-0 rounded bg-hextech-black/40 xl:flex-1" aria-hidden data-frieze-track>
                {friezeTicks(g.durationSec).map((m) => (
                  <span key={m} className="absolute top-0 h-full w-px bg-hextech-border-dim" style={{ left: `${((m * 60) / g.durationSec) * 100}%` }} />
                ))}
                {(() => { const dy = friezeNudges(g.events, g.durationSec, gap); return g.events.map((e, i) => (
                  <span key={i} title={eventLabel(t, e)} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${Math.min(100, (e.atSec / g.durationSec) * 100)}%`, marginTop: dy[i] }}>
                    <Marker kind={e.kind} ours={e.ours} />
                  </span>
                )) })()}
              </span>
              {/* Text version of the frieze for screen readers. */}
              <span className="sr-only">{g.events.map((e) => eventLabel(t, e)).join('; ')}</span>
            </button>
          </li>
        ))}
      </ul>
      {!fit && games.length > shown && (
        <Button variant="outline" size="sm" onClick={() => setShown((n) => n + pageSize)}>{t('analyst.common.showMore')}</Button>
      )}
    </section>
  )
}

// ── 4. Mean timings ──────────────────────────────────────────────────────────

export function TimingsTable({ timings }: { timings: TeamObjectivesSummary['avgTimings'] }) {
  const { t } = useTranslation()
  return (
    <section className={cn(analystPanel, 'p-4')} aria-labelledby="timings-title">
      <h3 id="timings-title" className="mb-2 text-sm font-semibold text-hextech-text-bright">{t('analyst.objectives.timings.title')}</h3>
      <table className="w-full font-mono text-xs">
        <thead>
          <tr className="text-hextech-text-dim">
            <th scope="col" className="py-1 text-left font-normal">{t('analyst.objectives.timings.objective')}</th>
            <th scope="col" className="py-1 text-right font-normal">{t('analyst.objectives.timings.us')}</th>
            <th scope="col" className="py-1 text-right font-normal">{t('analyst.objectives.timings.them')}</th>
            <th scope="col" className="py-1 text-right font-normal">{t('analyst.objectives.timings.gap')}</th>
          </tr>
        </thead>
        <tbody>
          {timings.map((r) => (
            <tr key={r.kind} className="border-t border-hextech-border-dim/50">
              <th scope="row" className="py-1 text-left font-sans font-normal text-hextech-text">
                {r.kind === 'firstBlood'
                  ? t(`analyst.objectives.timings.kinds.${r.kind}`)
                  : <GameIcon kind={r.kind} size={18} label={t(`analyst.objectives.timings.kinds.${r.kind}`)} />}
              </th>
              <td className="py-1 text-right text-hextech-text-bright">{r.oursSec != null ? clock(r.oursSec) : '—'}</td>
              <td className="py-1 text-right text-hextech-text">{r.theirsSec != null ? clock(r.theirsSec) : '—'}</td>
              <td className={cn('py-1 text-right', r.oursSec != null && r.theirsSec != null && (r.oursSec <= r.theirsSec ? 'text-hextech-green' : 'text-hextech-red'))}>
                {r.oursSec != null && r.theirsSec != null ? signedClockDiff(r.oursSec, r.theirsSec) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

// ── The tab, with its states ─────────────────────────────────────────────────

export type ObjectivesState =
  | { kind: 'loading'; done: number; total: number }
  | { kind: 'error'; cause: string }
  /** `unavailable`: games left out (no timeline, no side, Riot error). An empty summary (0 games) shows the empty state. */
  | { kind: 'ready'; summary: TeamObjectivesSummary; unavailable: number }

type ObjectivesPanel = 'gold' | 'frieze' | 'timings'
const PANEL_KEY = 'ascend_objectives_panel'

function ObjectivesPanels({ summary, side, onOpenGame, onOpenEvent, sideControl, fill = false, lead }: { summary: TeamObjectivesSummary; side: ObjectivesFilterState['side']; onOpenGame?: (gameId: string) => void; onOpenEvent?: (gameId: string, atSec: number) => void; /** Lot 20: the side switch at the right of the sub-tabs (the page's filter bar has no side). */ sideControl?: ReactNode; /** 04/12: from xl, fill the grid cell's height. */ fill?: boolean; /** v2 (10/12): the first panel in place of the gold gap (moved to Stats collectives › Récap). */ lead?: { label: string; node: ReactNode } }) {
  const { t } = useTranslation()
  const hasTimings = summary.avgTimings.length > 0
  const [panel, setPanelState] = useState<ObjectivesPanel>(() => {
    try { const v = localStorage.getItem(PANEL_KEY); return v === 'frieze' || v === 'timings' ? v : 'gold' } catch { return 'gold' }
  })
  const setPanel = (v: ObjectivesPanel) => { setPanelState(v); try { localStorage.setItem(PANEL_KEY, v) } catch { /* convenience */ } }
  const shown: ObjectivesPanel = panel === 'timings' && !hasTimings ? 'gold' : panel
  const tabs: Array<{ id: ObjectivesPanel; label: string }> = [
    { id: 'gold', label: lead?.label ?? t('analyst.objectives.gold.title') },
    { id: 'frieze', label: t('analyst.objectives.frieze.title') },
    ...(hasTimings ? [{ id: 'timings' as const, label: t('analyst.objectives.timings.title') }] : []),
  ]
  return (
    <div className={cn('space-y-3', fill && 'xl:flex xl:flex-col')}>
      <div role="tablist" aria-label={t('analyst.objectives.panels')} className="flex gap-1 border-b border-hextech-border-dim">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" id={`obj-panel-${x.id}`} aria-selected={shown === x.id} aria-controls="obj-panel" onClick={() => setPanel(x.id)}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              shown === x.id ? 'border-hextech-gold text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {x.label}
          </button>
        ))}
        {sideControl && <div className="ml-auto flex items-center pb-1">{sideControl}</div>}
      </div>
      <div id="obj-panel" role="tabpanel" aria-labelledby={`obj-panel-${shown}`} className={cn(fill && 'xl:flex xl:flex-1 xl:flex-col xl:[&>*]:flex-1')}>
        {shown === 'gold' && (lead ? lead.node : <GoldDiffChart curve={summary.goldCurve} side={side} fill={fill} />)}
        {shown === 'frieze' && <GamesFrieze games={summary.timeline} onOpenGame={onOpenGame} onOpenEvent={onOpenEvent} fit />}
        {shown === 'timings' && <TimingsTable timings={summary.avgTimings} />}
      </div>
    </div>
  )
}

export function ObjectivesView({ state, filters, onFiltersChange, onRetry, onWiden, onOpenPlanning, onOpenGame, onOpenEvent, embedded, aside, lead }: {
  onOpenEvent?: (gameId: string, atSec: number) => void
  lead?: { label: string; node: ReactNode }
  /**
   * Lot 20 (Stats collectives › Objectifs): the page's filter bar drives the period and source, so the view keeps only
   * the side (beside the sub-tabs), and `aside` (préparation par objectif, crossmap) stands at the right of the panels.
   */
  embedded?: boolean
  aside?: ReactNode
  state: ObjectivesState
  filters: ObjectivesFilterState
  onFiltersChange: (f: ObjectivesFilterState) => void
  onRetry?: () => void
  onWiden?: () => void
  onOpenPlanning?: () => void
  onOpenGame?: (gameId: string) => void
}) {
  const { t } = useTranslation()
  const summary = state.kind === 'ready' ? state.summary : null
  const sideSwitch = (
    <div role="group" aria-label={t('analyst.filters.side')} className="flex overflow-hidden rounded-md border border-rule">
      {(['both', 'blue', 'red'] as const).map((id) => (
        <button key={id} type="button" aria-pressed={filters.side === id} onClick={() => onFiltersChange({ ...filters, side: id })}
          className={cn('h-7 px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', filters.side === id ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi')}>
          {t(`analyst.filters.sides.${id}`)}
        </button>
      ))}
    </div>
  )
  let body: ReactNode
  if (state.kind === 'loading') {
    body = (
      <div className="space-y-3">
        <SkeletonKpiTiles count={6} className="md:grid-cols-3 xl:grid-cols-6" />
        <ProgressBanner label={t('analyst.objectives.loading', { done: state.done, total: state.total })} done={state.done} total={state.total} />
      </div>
    )
  } else if (state.kind === 'error') {
    body = <ErrorState title={t('analyst.objectives.error')} cause={state.cause} onRetry={onRetry} />
  } else if (state.summary.games === 0) {
    const widen = filters.period === '7d' && onWiden
    body = (
      <EmptyState
        icon={Target}
        title={t('analyst.objectives.empty.title')}
        description={t('analyst.objectives.empty.desc')}
        // « Élargir à 30 jours » when the period is short, else « Ouvrir le Planning » (§ 10, empty state).
        action={widen ? { label: t('analyst.objectives.empty.widen'), onClick: onWiden }
          : onOpenPlanning ? { label: t('analyst.objectives.empty.planning'), onClick: onOpenPlanning, icon: CalendarDays } : undefined}
        secondaryAction={widen && onOpenPlanning ? { label: t('analyst.objectives.empty.planning'), onClick: onOpenPlanning, icon: CalendarDays } : undefined}
      />
    )
  } else {
    body = (
      <div className={cn('space-y-4', aside && 'xl:flex xl:min-h-full xl:flex-col')}>
        {state.unavailable > 0 && <NoticeBanner tone="amber">{t('analyst.objectives.partial', { count: state.unavailable })}</NoticeBanner>}
        <ControlTiles tiles={state.summary.tiles} lowSample={state.summary.lowSample} />
        {/* 03/12 (no page scroll at 1024 / 1440 / 1920): the gold curve, the frieze and the timings are sub-tabs. */}
        {aside ? (
          <div className="grid gap-3 xl:flex-1 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <ObjectivesPanels summary={state.summary} side={filters.side} onOpenGame={onOpenGame} onOpenEvent={onOpenEvent} sideControl={embedded ? sideSwitch : undefined} fill lead={lead} />
            {aside}
          </div>
        ) : <ObjectivesPanels summary={state.summary} side={filters.side} onOpenGame={onOpenGame} onOpenEvent={onOpenEvent} sideControl={embedded ? sideSwitch : undefined} lead={lead} />}
      </div>
    )
  }
  if (embedded) return body
  return (
    <div className="space-y-4">
      <ObjectivesFilters value={filters} onChange={onFiltersChange} games={summary?.games ?? null} patch={summary?.patch ?? null} />
      {body}
    </div>
  )
}
