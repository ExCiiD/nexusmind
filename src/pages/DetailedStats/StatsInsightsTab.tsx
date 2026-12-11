import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Segmented } from '@/components/analyst/shared'
import { RangeBar } from '@/components/ui/range-bar'
import { formatIndicator, trendWord } from '@/lib/progressView'
import { currentReference, referenceMedian, type ReferenceMetric } from '@/lib/rankReference'
import { useUserStore } from '@/store/useUserStore'
import type { ProgressQueue, ProgressData, IndicatorKey, Trend } from '@/lib/playerProgressCore'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { outcomeCounts } from '@/lib/gameResult'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { wrText } from '@/lib/winrate'
import { PartialBadge } from '@/components/ui/partial-badge'
import { HISTORY_KEY, fetchHistory } from '@/lib/pageQueries'
import {
  winLossSplit,
  biggestLever,
  winrateByDuration,
  winrateByDaypart,
  tiltReport,
  MIN_SAMPLE,
  type InsightGame,
  type Bucket,
  type SplitMetric,
} from '@/lib/statsInsights'
import { nf, appLocale } from '@/lib/format'

/*
 * Stats › Analyse, the insight pieces (refonte v2 mock-up 3, laid out in tabs by Lot 16 rév. 2 — StatsSections): what
 * makes the player win in one sentence with its scatter, the indicator table, and the win rate by length, after a
 * defeat and by time of day. Everything is derived from the 50 latest games (src/lib/statsInsights.ts) and the
 * progress read (useProgress). What the app cannot compute is said to be missing, never invented.
 */

export const dec = (v: number, d = 1) => v.toLocaleString(appLocale(), { minimumFractionDigits: d, maximumFractionDigits: d })
const kdaOf = (k: number, d: number, a: number) => (d > 0 ? (k + a) / d : k + a)

/** The 50 latest games the insights read; null while loading, [] on error. */
export function useInsightGames(): InsightGame[] | null {
  const history = useCachedQuery(HISTORY_KEY, fetchHistory)
  return history.data ? (history.data as InsightGame[]).slice(0, 50) : history.error ? [] : null
}

export const enoughGames = (games: InsightGame[]) => games.length >= MIN_SAMPLE * 2

export function InsightsLoading() {
  const { t } = useTranslation()
  return <div className="flex items-center gap-3 py-16 text-ink-low" role="status"><Loader2 className="h-5 w-5 animate-spin" /> {t('statsInsights.loading')}</div>
}

const ALL_PATCHES = '__all'

/** Queue and patch filters (they also drive the season views and the engine figures). */
export function InsightFilters({ queue, patch, onQueue, onPatch, progress }: {
  queue: ProgressQueue; patch: string | null; onQueue: (q: ProgressQueue) => void; onPatch: (p: string | null) => void; progress: ProgressData | null
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('statsInsights.v2.filters')}>
      <Segmented label={t('statsInsights.v2.queue')} value={queue} onChange={onQueue}
        options={[{ id: 'both', label: t('statsInsights.v2.queueBoth') }, { id: 'soloq', label: 'Solo/Duo' }, { id: 'flex', label: 'Flex' }]} />
      {/* Contre-audit (10/12): the app's select, not the native one. */}
      <Select value={patch ?? ALL_PATCHES} onValueChange={(v) => onPatch(v === ALL_PATCHES ? null : v)}>
        <SelectTrigger id="st-patch" aria-label={t('statsInsights.v2.patch')} className="h-8 w-auto gap-2 px-2.5 text-[13px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_PATCHES}>{t('statsInsights.v2.patchAll')}</SelectItem>
          {(progress?.patches ?? []).map((p) => <SelectItem key={p.patch} value={p.patch}>{p.patch} ({p.games})</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  )
}

/** « Devant à 15:00, tu gagnes 78 %… », its basis, and the scatter it is read from. */
export function LeadPanel({ progress, games }: { progress: ProgressData | null; games: InsightGame[] }) {
  const { t } = useTranslation()
  const split = winLossSplit(games)
  const lever = biggestLever(split)
  // 11/12: remakes are out of the winrate (gameResult.ts).
  const winrate = outcomeCounts(games).winrate ?? 0
  const verdict = lever ? t(`statsInsights.takeaway.lever.${lever.key}`, { wins: dec(lever.wins), losses: dec(lever.losses) }) : t('statsInsights.v2.noLever', { winrate })
  return (
    <div className="grid items-center gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section aria-label={t('statsInsights.v2.kicker')}>
        <p className="t-meta">{t('statsInsights.v2.kicker')}</p>
        <p className="st-verdict mt-0.5">{progress ? leadVerdict(progress, t) ?? verdict : verdict}</p>
        <p className="mt-1 text-sm text-ink-low">{progress ? t('statsInsights.v2.nBasis', { n: progress.stats.n }) : t('statsInsights.basis', { count: games.length })}</p>
        {progress?.lastGame?.partialReplay && <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-low"><PartialBadge />{t('partialReplay.lastGame')}</p>}
      </section>
      <section aria-label={t('statsInsights.v2.leadTitle')}>
        <h2 className="sr-only">{t('statsInsights.v2.leadTitle')}</h2>
        {progress && progress.stats.points.length > 0 ? <LeadScatter progress={progress} /> : <p className="text-sm text-ink-low">{t('statsInsights.v2.leadMissing')}</p>}
      </section>
    </div>
  )
}

/** The 7 indicators: value, usual range, level reference and « avant → après » trend (or the win / loss split). */
export function IndicatorTable({ progress, games }: { progress: ProgressData | null; games: InsightGame[] }) {
  const { t } = useTranslation()
  const mainRole = useUserStore((st) => st.user?.mainRole)
  const reference = currentReference()
  const METRIC: Record<string, ReferenceMetric> = { csPerMin: 'csm', kda: 'kda', goldDiff15: 'goldDiff15', visionPerMin: 'vspm', deathsBefore15: 'deathsBefore15' }
  const refOf = (key: string): number | null => (reference && METRIC[key] ? referenceMedian(reference, mainRole, METRIC[key]) : null)
  const split = winLossSplit(games)
  // 11/12: remakes are out of the winrate (gameResult.ts).
  const winrate = outcomeCounts(games).winrate ?? 0
  const k = games.reduce((s, g) => s + g.kills, 0), d = games.reduce((s, g) => s + g.deaths, 0), a = games.reduce((s, g) => s + g.assists, 0)
  const per = (f: (g: InsightGame) => number) => games.reduce((s, g) => s + f(g), 0) / Math.max(1, games.length)
  const mins = (g: InsightGame) => Math.max(g.duration / 60, 1)
  const splitOf = (key: SplitMetric['key']) => split?.find((m) => m.key === key)
  const rows: Array<{ id: string; label: string; me: string; win?: string; loss?: string }> = [
    { id: 'winrate', label: t('statsInsights.v2.winrate'), me: `${winrate} %` },
    { id: 'kda', label: 'KDA', me: dec(kdaOf(k, d, a), 2), win: splitOf('kda') && dec(splitOf('kda')!.wins, 2), loss: splitOf('kda') && dec(splitOf('kda')!.losses, 2) },
    { id: 'cs', label: 'CS/min', me: dec(per((g) => g.cs / mins(g))), win: splitOf('csPerMin') && dec(splitOf('csPerMin')!.wins), loss: splitOf('csPerMin') && dec(splitOf('csPerMin')!.losses) },
    { id: 'deaths', label: t('statsInsights.split.metric.deaths'), me: dec(per((g) => g.deaths)), win: splitOf('deaths') && dec(splitOf('deaths')!.wins), loss: splitOf('deaths') && dec(splitOf('deaths')!.losses) },
    { id: 'vision', label: t('statsInsights.split.metric.visionPerMin'), me: dec(per((g) => g.visionScore / mins(g))), win: splitOf('visionPerMin') && dec(splitOf('visionPerMin')!.wins), loss: splitOf('visionPerMin') && dec(splitOf('visionPerMin')!.losses) },
  ]
  const missing = <span className="text-ink-low" title={t('statsInsights.v2.missingTip')}>—</span>
  return (
    <section aria-label={t('statsInsights.v2.indicators')}>
      <DataTable>
        <caption className="sr-only">{t('statsInsights.v2.indicators')}</caption>
        {progress ? (
          <>
            <thead><tr>
              <Th>{t('statsInsights.v2.indicator')}</Th>
              <Th align="right">{t('statsInsights.v2.you')}</Th>
              <Th>{t('statsInsights.v2.usualRange')}</Th>
              <Th align="right">{reference ? t(`refonte.reference.${reference.source}`) : t('statsInsights.v2.reference')}</Th>
              <Th>{t('statsInsights.v2.trend')}</Th>
            </tr></thead>
            <tbody>
              {progress.indicators.map((i) => (
                <Tr key={i.key}>
                  <Td strong>{t(`statsInsights.v2.ind.${i.key}`)}{i.n < 20 && <span className="ml-1.5 text-xs font-normal text-ink-low">n = {i.n}</span>}</Td>
                  <Td numeric strong>{formatIndicator(i.key, i.value)}</Td>
                  <Td>{i.key === 'winrate' ? <span className="text-ink-low">—</span> : <RangeBar stat={i} width={180} />}</Td>
                  <Td numeric>{refOf(i.key) != null ? formatIndicator(i.key, refOf(i.key)) : missing}</Td>
                  {/* 02/12 (rév. 3): « avant → après ▲ écart » instead of a sparkline with no landmark; the word
                      (en hausse, stable…) stays as its tooltip. */}
                  <Td><BeforeAfter k={i.key} trend={i.trend} /></Td>
                </Tr>
              ))}
            </tbody>
          </>
        ) : (
          <>
            <thead><tr>
              <Th>{t('statsInsights.v2.indicator')}</Th>
              <Th align="right">{t('statsInsights.v2.you')}</Th>
              <Th align="right">{t('statsInsights.split.wins')}</Th>
              <Th align="right">{t('statsInsights.split.losses')}</Th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td strong>{r.label}</Td>
                  <Td numeric strong>{r.me}</Td>
                  <Td numeric>{r.win ?? '—'}</Td>
                  <Td numeric>{r.loss ?? '—'}</Td>
                </Tr>
              ))}
            </tbody>
          </>
        )}
      </DataTable>
      <p className="mt-2 text-xs text-ink-low">{progress ? (reference ? t('statsInsights.v2.referenceNote', { label: t(`refonte.reference.${reference.source}`) }) : t('statsInsights.v2.waitingReference')) : t('statsInsights.v2.missingNote')}</p>
    </section>
  )
}

/** Win rate by game length. */
export function DurationBlock({ progress, games }: { progress: ProgressData | null; games: InsightGame[] }) {
  const { t } = useTranslation()
  return (
    <section aria-label={t('statsInsights.duration.title')}>
      <h2 className="t-section mb-2">{t('statsInsights.duration.title')}</h2>
      <BucketRows buckets={progress ? progress.stats.byDuration.map((b) => ({ key: b.key === 'under25' ? 'short' : b.key === '25to32' ? 'mid' : 'long', games: b.n, wins: b.wins, winrate: Math.round((b.winRate ?? 0) * 100), enough: b.n >= MIN_SAMPLE })) : winrateByDuration(games)} labelKey="statsInsights.duration" />
    </section>
  )
}

/** After a win / after a defeat, the 2-defeat line and the longest losing streak. */
export function TiltBlock({ progress, games }: { progress: ProgressData | null; games: InsightGame[] }) {
  const { t } = useTranslation()
  const tilt = tiltReport(games)
  return (
    <section aria-label={t('statsInsights.tilt.title')}>
      <h2 className="t-section mb-2">{t('statsInsights.tilt.title')}</h2>
      <BucketRows buckets={[tilt.afterWin, tilt.afterLoss]} labelKey="statsInsights.tilt" />
      {progress && progress.stats.afterTwoLosses.n > 0 ? (
        <p className="mt-1.5 text-xs text-ink-low">{t('statsInsights.v2.afterTwo', { winrate: Math.round((progress.stats.afterTwoLosses.winRate ?? 0) * 100), n: progress.stats.afterTwoLosses.n })}</p>
      ) : tilt.afterLoss.enough && (
        <p className="mt-1.5 text-xs text-ink-low">{t('statsInsights.v2.tiltLine', { winrate: tilt.afterLoss.winrate, n: tilt.afterLoss.games })}</p>
      )}
      <p className="mt-1 text-xs text-ink-low">{t('statsInsights.tilt.streak', { count: tilt.longestLossStreak })} {t('statsInsights.v2.noBlock')}</p>
    </section>
  )
}

/** Win rate by time of day. */
export function DaypartBlock({ games }: { games: InsightGame[] }) {
  const { t } = useTranslation()
  return (
    <section aria-label={t('statsInsights.daypart.title')}>
      <h2 className="t-section mb-2">{t('statsInsights.daypart.title')}</h2>
      <BucketRows buckets={winrateByDaypart(games)} labelKey="statsInsights.daypart" />
    </section>
  )
}

/** Win rate buckets on one line each: label with n, bar, % (a small sample reads dim). */
function BucketRows({ buckets, labelKey }: { buckets: Bucket[]; labelKey: string }) {
  const { t } = useTranslation()
  return (
    <ul className="space-y-1.5">
      {buckets.map((b) => (
        <li key={b.key} className={cn('flex items-center justify-between gap-3 text-[13px] font-medium', !b.enough && 'opacity-55')}>
          <span className="min-w-0 text-ink">{t(`${labelKey}.${b.key}`)} <span className="text-xs font-normal text-ink-low">{t('statsInsights.v2.n', { count: b.games })}</span></span>
          <span className="flex shrink-0 items-center gap-3">
            <span className="h-1.5 w-24 overflow-hidden rounded-sm bg-raised">{b.games > 0 && <span className={cn('block h-full', b.winrate >= 50 ? 'bg-win' : 'bg-grave')} style={{ width: `${b.winrate}%` }} />}</span>
            <span className={cn('w-10 text-right tabular-nums', b.games > 0 ? wrText(b.winrate, b.games, !b.enough) : 'text-ink-low')}>{b.games > 0 ? `${b.winrate} %` : '—'}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** « Quand tu es devant à 15:00, tu gagnes 78 % du temps ; derrière, 31 % », null without both sides. */
function leadVerdict(p: ProgressData, t: (k: string, o?: Record<string, unknown>) => string): string | null {
  const { ahead, behind } = p.stats.leadAt15
  if (ahead.winRate == null || behind.winRate == null || ahead.n < 3 || behind.n < 3) return null
  return t('statsInsights.v2.leadVerdict', { ahead: Math.round(ahead.winRate * 100), behind: Math.round(behind.winRate * 100) })
}

/**
 * One point per game: gold lead at 15:00 (x) against the result (win row above, loss row below). The « ahead » half is
 * tinted and both win rates are written on the drawing (Lot 16).
 */
function LeadScatter({ progress }: { progress: ProgressData }) {
  const { t } = useTranslation()
  const points = progress.stats.points
  const { ahead, behind } = progress.stats.leadAt15
  const max = Math.max(3000, ...points.map((p) => Math.abs(p.goldDiff15)))
  // Contre-audit (10/12): drawn at the box's pixel width, so the text stays 10-11 px and the points stay round at any size.
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(420)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(Math.max(240, Math.round(el.getBoundingClientRect().width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const x = (g: number) => W / 2 + (g / max) * (W / 2 - 14)
  const rate = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)} %`)
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} 104`} width={W} height={104} className="block max-w-full" role="img" aria-label={t('statsInsights.v2.leadTitle')}>
        <rect x={W / 2} y="14" width={W / 2} height="66" fill="var(--win)" opacity="0.07" />
        <line x1={W / 2} y1="10" x2={W / 2} y2="84" stroke="var(--rule-strong)" />
        <text x={W / 2 - 6} y="10" fontSize="10.5" textAnchor="end" fill="var(--text-low)">{t('statsInsights.v2.leadBehind', { rate: rate(behind.winRate) })}</text>
        <text x={W / 2 + 6} y="10" fontSize="10.5" fill="var(--win)">{t('statsInsights.v2.leadAhead', { rate: rate(ahead.winRate) })}</text>
        <text x="0" y="36" fontSize="11" fontWeight="600" fill="var(--win)">{t('teamSessions.winShort')}</text>
        <text x="0" y="66" fontSize="11" fontWeight="600" fill="var(--fatale)">{t('teamSessions.lossShort')}</text>
        {points.map((p) => <circle key={p.matchId} cx={x(p.goldDiff15)} cy={p.win ? 32 : 62} r="3.4" fill={p.win ? 'var(--win)' : 'var(--fatale)'} />)}
        <text x={x(-max)} y="98" fontSize="10" fill="var(--text-low)">{'−'}{nf(max)} g</text>
        <text x={W / 2} y="98" fontSize="10" textAnchor="middle" fill="var(--text-low)">0 g</text>
        <text x={W} y="98" fontSize="10" textAnchor="end" fill="var(--text-low)">+{nf(max)} g</text>
      </svg>
      <p className="text-xs text-ink-low">{t('statsInsights.v2.leadHint', { n: points.length })}</p>
    </div>
  )
}

/**
 * The trend as « avant → après ▲ écart » (DIRECTION Lot 14 rév. 3, curves audit): the mean of the window before,
 * struck through, the recent mean, then the gap coloured by whether it is better. Replaces the sparkline.
 */
function BeforeAfter({ k, trend }: { k: IndicatorKey; trend: Trend }) {
  const { t } = useTranslation()
  const w = trendWord(trend)
  if (trend.previous == null || trend.recent == null || !w) return <span className="text-xs text-ink-low" title={t('statsInsights.v2.trendUnknownTip')}>—</span>
  const gap = trend.recent - trend.previous
  const sign = gap >= 0 ? '+' : '−'
  const gapText = k === 'winrate' ? `${sign}${nf(Math.abs(gap * 100), 1)} pts`
    : k === 'goldDiff15' ? formatIndicator(k, gap)
      : `${sign}${nf(Math.abs(gap), k === 'kda' || k === 'deathsBefore15' ? 1 : 2)}`
  const tone = w.tone === 'win' ? 'text-win' : w.tone === 'grave' ? 'text-grave' : 'text-ink'
  return (
    <span className="flex items-baseline gap-2 whitespace-nowrap text-[13px] tabular-nums" title={t(`statsInsights.v2.trendWord.${w.key}`)}>
      <s className="text-ink-low">{formatIndicator(k, trend.previous)}</s>
      <span className="text-ink-low" aria-hidden>→</span>
      <span className="font-semibold text-ink-hi">{formatIndicator(k, trend.recent)}</span>
      <span className={cn('font-semibold', tone)}>{w.key === 'up' ? '▲' : w.key === 'down' ? '▼' : '='} {gapText}</span>
    </span>
  )
}

export type { ProgressQueue }
