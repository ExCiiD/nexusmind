import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Segmented } from '@/components/analyst/shared'
import { RangeBar } from '@/components/ui/range-bar'
import { useProgress } from '@/hooks/useProgress'
import { formatIndicator, trendWord } from '@/lib/progressView'
import { currentReference, referenceMedian, type ReferenceMetric } from '@/lib/rankReference'
import { useUserStore } from '@/store/useUserStore'
import type { ProgressQueue, ProgressData, IndicatorKey, Trend } from '@/lib/playerProgressCore'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { ChampName } from '@/components/ChampName'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/data-state'
import { wrText } from '@/lib/winrate'
import { StatsTimelineFigures } from './StatsTimelineFigures'
import { StatsSeason } from './StatsSeason'
import { PartialBadge } from '@/components/ui/partial-badge'
import { HISTORY_KEY, fetchHistory } from '@/lib/pageQueries'
import {
  championPool,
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

const dec = (v: number, d = 1) => v.toLocaleString(appLocale(), { minimumFractionDigits: d, maximumFractionDigits: d })
const kdaOf = (k: number, d: number, a: number) => (d > 0 ? (k + a) / d : k + a)

/**
 * Stats › Analyse (refonte v2, mock-up 3): what makes the player win, in one sentence, then an indicator table, the
 * champion pool, and on the right the win rate by length, the tilt and the time of day. Everything is derived from
 * the 50 latest games (src/lib/statsInsights.ts). What the mock-up also shows but the app cannot yet compute (the
 * usual range, the Emerald mid reference, the trend, the lead at 15:00 against the result) is said to be missing,
 * never invented.
 */
export function StatsInsightsTab() {
  const { t } = useTranslation()
  const [queue, setQueue] = useState<ProgressQueue>('both')
  const [patch, setPatch] = useState<string | null>(null)
  const progressQ = useProgress({ queue, patch })
  const progress = progressQ.data ?? null
  const mainRole = useUserStore((st) => st.user?.mainRole)
  const reference = currentReference()
  const METRIC: Record<string, ReferenceMetric> = { csPerMin: 'csm', kda: 'kda', goldDiff15: 'goldDiff15', visionPerMin: 'vspm', deathsBefore15: 'deathsBefore15' }
  const refOf = (key: string): number | null => (reference && METRIC[key] ? referenceMedian(reference, mainRole, METRIC[key]) : null)
  const history = useCachedQuery(HISTORY_KEY, fetchHistory)
  const games: InsightGame[] | null = history.data ? (history.data as InsightGame[]).slice(0, 50) : history.error ? [] : null

  if (games === null) {
    return <div className="flex items-center gap-3 py-16 text-ink-low" role="status"><Loader2 className="h-5 w-5 animate-spin" /> {t('statsInsights.loading')}</div>
  }
  if (games.length < MIN_SAMPLE * 2) return <EmptyState title={t('statsInsights.notEnough')} />

  const pool = championPool(games)
  const split = winLossSplit(games)
  const lever = biggestLever(split)
  const tilt = tiltReport(games)
  const wins = games.filter((g) => g.win).length
  const winrate = Math.round((wins / games.length) * 100)
  const k = games.reduce((s, g) => s + g.kills, 0), d = games.reduce((s, g) => s + g.deaths, 0), a = games.reduce((s, g) => s + g.assists, 0)
  const per = (f: (g: InsightGame) => number) => games.reduce((s, g) => s + f(g), 0) / games.length
  const mins = (g: InsightGame) => Math.max(g.duration / 60, 1)
  const splitOf = (key: SplitMetric['key']) => split?.find((m) => m.key === key)

  const rows: Array<{ id: string; label: string; me: string; win?: string; loss?: string; worseInLoss?: boolean }> = [
    { id: 'winrate', label: t('statsInsights.v2.winrate'), me: `${winrate} %` },
    { id: 'kda', label: 'KDA', me: dec(kdaOf(k, d, a), 2), win: splitOf('kda') && dec(splitOf('kda')!.wins, 2), loss: splitOf('kda') && dec(splitOf('kda')!.losses, 2), worseInLoss: true },
    { id: 'cs', label: 'CS/min', me: dec(per((g) => g.cs / mins(g))), win: splitOf('csPerMin') && dec(splitOf('csPerMin')!.wins), loss: splitOf('csPerMin') && dec(splitOf('csPerMin')!.losses), worseInLoss: true },
    { id: 'deaths', label: t('statsInsights.split.metric.deaths'), me: dec(per((g) => g.deaths)), win: splitOf('deaths') && dec(splitOf('deaths')!.wins), loss: splitOf('deaths') && dec(splitOf('deaths')!.losses), worseInLoss: true },
    { id: 'vision', label: t('statsInsights.split.metric.visionPerMin'), me: dec(per((g) => g.visionScore / mins(g))), win: splitOf('visionPerMin') && dec(splitOf('visionPerMin')!.wins), loss: splitOf('visionPerMin') && dec(splitOf('visionPerMin')!.losses), worseInLoss: true },
  ]
  const missing = <span className="text-ink-low" title={t('statsInsights.v2.missingTip')}>—</span>
  const verdict = lever ? t(`statsInsights.takeaway.lever.${lever.key}`, { wins: dec(lever.wins), losses: dec(lever.losses) }) : t('statsInsights.v2.noLever', { winrate })
  const small = pool.filter((r) => r.games < MIN_SAMPLE).map((r) => <ChampName key={r.champion} id={r.champion} inline size={16} />)

  return (
    <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-8">
        {(progress || progressQ.data === null) && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('statsInsights.v2.filters')}>
            <Segmented label={t('statsInsights.v2.queue')} value={queue} onChange={setQueue}
              options={[{ id: 'both', label: t('statsInsights.v2.queueBoth') }, { id: 'soloq', label: 'Solo/Duo' }, { id: 'flex', label: 'Flex' }]} />
            <label className="sr-only" htmlFor="st-patch">{t('statsInsights.v2.patch')}</label>
            <select id="st-patch" value={patch ?? ''} onChange={(e) => setPatch(e.target.value || null)} className="h-8 rounded-sm border border-rule-strong bg-transparent px-2 text-[13px] font-medium text-ink-hi">
              <option value="">{t('statsInsights.v2.patchAll')}</option>
              {(progress?.patches ?? []).map((p) => <option key={p.patch} value={p.patch}>{p.patch} ({p.games})</option>)}
            </select>
          </div>
        )}

        <section aria-label={t('statsInsights.v2.kicker')}>
          <p className="t-meta">{t('statsInsights.v2.kicker')}</p>
          <p className="t-section mt-0.5" style={{ fontSize: 24, lineHeight: '30px' }}>{progress ? leadVerdict(progress, t) ?? verdict : verdict}</p>
          <p className="mt-1 text-sm text-ink-low">{progress ? t('statsInsights.v2.nBasis', { n: progress.stats.n }) : t('statsInsights.basis', { count: games.length })}</p>
          {progress?.lastGame?.partialReplay && <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-low"><PartialBadge />{t('partialReplay.lastGame')}</p>}
        </section>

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
                  {progress.indicators.map((i) => {
                    return (
                      <Tr key={i.key}>
                        <Td strong>{t(`statsInsights.v2.ind.${i.key}`)}{i.n < 20 && <span className="ml-1.5 text-xs font-normal text-ink-low">n = {i.n}</span>}</Td>
                        <Td numeric strong>{formatIndicator(i.key, i.value)}</Td>
                        <Td>{i.key === 'winrate' ? <span className="text-ink-low">—</span> : <RangeBar stat={i} width={180} />}</Td>
                        <Td numeric>{refOf(i.key) != null ? formatIndicator(i.key, refOf(i.key)) : missing}</Td>
                        <Td>
                          {/* 02/12 (rév. 3): « avant → après ▲ écart » instead of a sparkline with no landmark; the
                              word (en hausse, stable…) stays as its tooltip. */}
                          <BeforeAfter k={i.key} trend={i.trend} />
                        </Td>
                      </Tr>
                    )
                  })}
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

        <section aria-label={t('statsInsights.pool.title')}>
          <h2 className="t-section mb-2">{t('statsInsights.pool.title')}</h2>
          <DataTable className="max-w-3xl">
            <thead><tr>
              <Th>{t('statsInsights.pool.champion')}</Th>
              <Th align="right">{t('statsInsights.pool.games')}</Th>
              <Th align="right">{t('statsInsights.pool.winrate')}</Th>
              <Th align="right">KDA</Th>
              <Th align="right">CS/min</Th>
              <Th align="right">{t('statsInsights.pool.deaths')}</Th>
            </tr></thead>
            <tbody>
              {pool.slice(0, 8).map((r) => (
                <Tr key={r.champion} className={cn(r.games < MIN_SAMPLE && 'opacity-60')}>
                  <Td strong><ChampName id={r.champion} /></Td>
                  <Td numeric>{r.games}</Td>
                  <Td numeric className={wrText(r.winrate, r.games, r.games < MIN_SAMPLE)}>{r.winrate}&nbsp;%</Td>
                  <Td numeric strong>{dec(r.kda, 2)}</Td>
                  <Td numeric>{dec(r.csPerMin)}</Td>
                  <Td numeric>{dec(r.avgDeaths)}</Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
          {small.length > 0 && <p className="mt-2 text-xs text-ink-low">{t('statsInsights.v2.smallSample', { min: MIN_SAMPLE })} ({small.reduce<React.ReactNode[]>((acc, n, i) => (i ? [...acc, ', ', n] : [n]), [])})</p>}
        </section>

        <StatsTimelineFigures />
        <StatsSeason queue={queue} patch={patch} />
      </div>

      <aside className="min-w-0 space-y-8 border-ink-low/0 xl:border-l xl:border-rule xl:pl-6">
        <section aria-label={t('statsInsights.v2.leadTitle')}>
          <h2 className="t-section">{t('statsInsights.v2.leadTitle')}</h2>
          {progress && progress.stats.points.length > 0 ? <LeadScatter points={progress.stats.points} /> : <p className="mt-1 text-sm text-ink-low">{t('statsInsights.v2.leadMissing')}</p>}
        </section>

        <section aria-label={t('statsInsights.duration.title')}>
          <h2 className="t-section mb-2">{t('statsInsights.duration.title')}</h2>
          <BucketRows buckets={progress ? progress.stats.byDuration.map((b) => ({ key: b.key === 'under25' ? 'short' : b.key === '25to32' ? 'mid' : 'long', games: b.n, wins: b.wins, winrate: Math.round((b.winRate ?? 0) * 100), enough: b.n >= MIN_SAMPLE })) : winrateByDuration(games)} labelKey="statsInsights.duration" />
        </section>

        <section aria-label={t('statsInsights.tilt.title')}>
          <h2 className="t-section mb-2">{t('statsInsights.tilt.title')}</h2>
          {progress && progress.stats.afterTwoLosses.n > 0 ? (
            <p className="mb-2 text-sm text-ink">{t('statsInsights.v2.afterTwo', { winrate: Math.round((progress.stats.afterTwoLosses.winRate ?? 0) * 100), n: progress.stats.afterTwoLosses.n })}</p>
          ) : tilt.afterLoss.enough && (
            <p className="mb-2 text-sm text-ink">{t('statsInsights.v2.tiltLine', { winrate: tilt.afterLoss.winrate, n: tilt.afterLoss.games })}</p>
          )}
          <BucketRows buckets={[tilt.afterWin, tilt.afterLoss]} labelKey="statsInsights.tilt" />
          <p className="mt-2 text-xs text-ink-low">{t('statsInsights.tilt.streak', { count: tilt.longestLossStreak })} {t('statsInsights.v2.noBlock')}</p>
        </section>

        <section aria-label={t('statsInsights.daypart.title')}>
          <h2 className="t-section mb-2">{t('statsInsights.daypart.title')}</h2>
          <BucketRows buckets={winrateByDaypart(games)} labelKey="statsInsights.daypart" />
        </section>
      </aside>
    </div>
  )
}

/** Win rate buckets: label, bar, % and n (a small sample reads dim). */
function BucketRows({ buckets, labelKey }: { buckets: Bucket[]; labelKey: string }) {
  const { t } = useTranslation()
  return (
    <ul className="space-y-2.5">
      {buckets.map((b) => (
        <li key={b.key} className={cn('text-[13px] font-medium', !b.enough && 'opacity-55')}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink">{t(`${labelKey}.${b.key}`)}</span>
            <span className="flex items-center gap-3">
              <span className="h-1.5 w-28 overflow-hidden rounded-sm bg-raised">{b.games > 0 && <span className="block h-full bg-ink-hi" style={{ width: `${b.winrate}%` }} />}</span>
              <span className={cn('w-10 text-right tabular-nums', b.games > 0 ? wrText(b.winrate, b.games, !b.enough) : 'text-ink-low')}>{b.games > 0 ? `${b.winrate} %` : '—'}</span>
            </span>
          </div>
          <p className="text-xs text-ink-low">{t('statsInsights.v2.n', { count: b.games })}</p>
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

/** One point per game: gold lead at 15:00 (x) against the result (win row above, loss row below). */
function LeadScatter({ points }: { points: ProgressData['stats']['points'] }) {
  const { t } = useTranslation()
  const max = Math.max(3000, ...points.map((p) => Math.abs(p.goldDiff15)))
  const W = 300
  const x = (g: number) => W / 2 + (g / max) * (W / 2 - 8)
  return (
    <div className="mt-1">
      <p className="text-sm text-ink-low">{t('statsInsights.v2.leadHint', { n: points.length })}</p>
      <svg viewBox={`0 0 ${W} 80`} className="mt-2 w-full" role="img" aria-label={t('statsInsights.v2.leadTitle')}>
        <line x1={W / 2} y1="6" x2={W / 2} y2="62" stroke="var(--rule-strong)" />
        <text x="0" y="22" fontSize="11" fontWeight="600" fill="var(--win)">{t('teamSessions.winShort')}</text>
        <text x="0" y="52" fontSize="11" fontWeight="600" fill="var(--fatale)">{t('teamSessions.lossShort')}</text>
        {points.map((p) => <circle key={p.matchId} cx={x(p.goldDiff15)} cy={p.win ? 18 : 48} r="3.2" fill={p.win ? 'var(--win)' : 'var(--fatale)'} />)}
        <text x={x(-max) + 2} y="76" fontSize="10" fill="var(--text-low)">{'\u2212'}{nf(max)} g</text>
        <text x={W / 2} y="76" fontSize="10" textAnchor="middle" fill="var(--text-low)">0</text>
        <text x={W} y="76" fontSize="10" textAnchor="end" fill="var(--text-low)">+{nf(max)} g</text>
      </svg>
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
