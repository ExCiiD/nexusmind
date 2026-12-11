import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChampName } from '@/components/ChampName'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useCollab } from '@/hooks/useCollab'
import { useActiveGroupStore, resolveActiveGroup } from '@/store/useActiveGroupStore'
import { appLocale, nf } from '@/lib/format'
import { laneLabel } from '@/lib/laneLabel'
import { formatGold } from '@/lib/momentView'
import { trendWord } from '@/lib/progressView'
import { cn } from '@/lib/utils'
import type { PerfLine, StatsNight, StatsNightQuery } from '@/lib/statsNightCore'
import type { EngineFigures, FigureStat } from '@/lib/engineFiguresCore'
import type { ProgressQueue } from '@/lib/playerProgressCore'

/** Below this many games a line is shown but dimmed and not commented (small samples say nothing). */
const MIN_N = 3
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v * 100)} %`)
const signed = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(Math.abs(v), d)}`

/**
 * Stats · the season in views (Stats nuit + Moteur nuit, docs/contracts/refonte-v2-data.md § 8): champion pool, role,
 * time of day, sitting length, synergy, weekly goals, and the engine's figures. Tables and small bars only: one ink,
 * the number always written, the bar only to compare (Tufte). Each view hides itself without data and says why when it
 * is a data limit (no group, no timeline), never an invented line.
 */
/**
 * The season views' data (Stats nuit) for the filters, with the active group's member names; undefined while loading.
 * `role` (Riot position) narrows the games (11/12, the Champions role filter); omitted, every role.
 */
export function useStatsNight(queue: ProgressQueue, patch: string | null, role: string | null = null) {
  const collab = useCollab()
  const stored = useActiveGroupStore((s) => s.groupId)
  const group = resolveActiveGroup(collab.groups, stored)
  const query: StatsNightQuery = { queue, patch, groupId: group?.id ?? null, ...(role ? { role } : {}) }
  const q = useCachedQuery<StatsNight | null>(`stats-night:${JSON.stringify(query)}`, async () => {
    const api = window.api as unknown as { statsNightGet?: (q?: StatsNightQuery) => Promise<StatsNight> }
    return api.statsNightGet ? api.statsNightGet(query) : null
  })
  const names = new Map<string, string>()
  for (const m of group?.members ?? []) names.set(m.userId, m.displayName || m.riotId || m.userId)
  const night = q.error ? null : q.data
  return { night: night && night.games > 0 ? night : night === undefined ? undefined : null, names, hasGroup: !!group }
}

/** The engine's figures (Moteur nuit) for a queue; undefined while loading. */
export function useEngineFigures(queue: ProgressQueue) {
  const q = useCachedQuery<EngineFigures | null>(`engine-figures:${queue}`, async () => {
    const api = window.api as unknown as { engineFiguresGet?: (q?: { queue?: ProgressQueue }) => Promise<EngineFigures> }
    return api.engineFiguresGet ? api.engineFiguresGet({ queue: queue === 'both' ? 'both' : queue }) : null
  })
  const figures = q.error ? null : q.data
  return figures && figures.games > 0 ? figures : figures === undefined ? undefined : null
}

function Heading({ id, title, hint, action }: { id: string; title: string; hint?: string; action?: ReactNode }) {
  const text = (
    <>
      <h2 id={id} className="t-section">{title}</h2>
      {hint && <p className="mt-0.5 text-sm text-ink-low">{hint}</p>}
    </>
  )
  if (!action) return <div className="mb-2">{text}</div>
  return (
    <div className="mb-2 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">{text}</div>
      {action}
    </div>
  )
}

/** A rate as a number and a hairline bar from 0 to 100 %; dimmed under MIN_N games. */
function RateCell({ line }: { line: Pick<PerfLine, 'winRate' | 'games'> }) {
  const w = line.winRate == null ? 0 : Math.round(line.winRate * 100)
  return (
    <span className={cn('flex items-center justify-end gap-2 whitespace-nowrap', line.games < MIN_N && 'text-ink-low')}>
      <span className="tabular-nums">{pct(line.winRate)}</span>
      <span aria-hidden className="relative h-1.5 w-14 bg-rule">
        <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${w}%`, opacity: line.games < MIN_N ? 0.4 : 1 }} />
        <span className="absolute inset-y-[-2px] left-1/2 w-px bg-rule-strong" />
      </span>
    </span>
  )
}

/**
 * The champion pool, one table (Lot 16): the season pool with the deaths per game of the insights pool. `action` sits
 * on the heading's right (the role filter); with `emptyText` an empty pool keeps its heading and says why.
 */
export function PoolView({ night, deaths, action, emptyText }: { night: StatsNight | null; deaths?: Map<string, number>; action?: ReactNode; emptyText?: string }) {
  const { t } = useTranslation()
  const pool = night?.pool ?? []
  if (pool.length === 0 && !emptyText) return null
  return (
    <section aria-labelledby="ss-pool">
      <Heading id="ss-pool" title={t('statsSeason.pool.title')} hint={t('statsSeason.pool.hint')} action={action} />
      {pool.length === 0 ? <p className="text-sm text-ink-low">{emptyText}</p> : (<>
      <DataTable>
        <caption className="sr-only">{t('statsSeason.pool.title')}</caption>
        <thead><tr>
          <Th>{t('statsSeason.col.champion')}</Th><Th align="right">{t('statsSeason.col.games')}</Th><Th align="right">{t('statsSeason.col.winRate')}</Th>
          <Th align="right">KDA</Th><Th align="right">CS/min</Th><Th align="right">{t('statsInsights.pool.deaths')}</Th><Th align="right">{t('statsSeason.col.score')}</Th><Th>{t('statsSeason.col.trend')}</Th>
        </tr></thead>
        <tbody>
          {pool.slice(0, 12).map((c) => {
            const w = trendWord(c.trend)
            return (
              <Tr key={c.champion}>
                {/* 11/12: the name beside the icon (the pool's rows had only the icon). */}
                <Td strong><ChampName id={c.champion} inline /></Td>
                <Td numeric>{c.games}</Td>
                <Td numeric><RateCell line={c} /></Td>
                <Td numeric>{c.kda == null ? '—' : nf(c.kda, 2)}</Td>
                <Td numeric>{c.csPerMin == null ? '—' : nf(c.csPerMin, 1)}</Td>
                <Td numeric>{deaths?.get(c.champion) == null ? '—' : nf(deaths.get(c.champion)!, 1)}</Td>
                <Td numeric>{c.score == null ? '—' : nf(c.score, 1)}</Td>
                <Td>{w ? <span className={cn('text-[13px] font-medium', w.tone === 'win' ? 'text-win' : w.tone === 'grave' ? 'text-grave' : 'text-ink')}>{t(`dashboard.mistakes.trendWord.${w.key}`)}</span> : <span className="text-xs text-ink-low" title={t('statsSeason.trendMissing')}>—</span>}</Td>
              </Tr>
            )
          })}
        </tbody>
      </DataTable>
      {pool.some((c) => c.games < MIN_N) && <p className="mt-2 text-xs text-ink-low">{t('statsSeason.smallSample', { min: MIN_N })}</p>}
      </>)}
    </section>
  )
}

export function RolesView({ night }: { night: StatsNight }) {
  const { t } = useTranslation()
  if (night.roles.length < 1) return null
  return (
    <section aria-labelledby="ss-roles">
      <Heading id="ss-roles" title={t('statsSeason.roles.title')} />
      <DataTable>
        <caption className="sr-only">{t('statsSeason.roles.title')}</caption>
        <thead><tr>
          <Th>{t('statsSeason.col.role')}</Th><Th align="right">{t('statsSeason.col.share')}</Th><Th align="right">{t('statsSeason.col.games')}</Th>
          <Th align="right">{t('statsSeason.col.winRate')}</Th><Th align="right">KDA</Th><Th align="right">{t('statsSeason.col.gold15')}</Th>
        </tr></thead>
        <tbody>
          {night.roles.map((r) => (
            <Tr key={r.role}>
              <Td strong>{laneLabel(r.role)}</Td>
              <Td numeric>{pct(r.share)}</Td>
              <Td numeric>{r.games}</Td>
              <Td numeric><RateCell line={r} /></Td>
              <Td numeric>{r.kda == null ? '—' : nf(r.kda, 2)}</Td>
              <Td numeric>{r.goldDiff15 == null ? '—' : formatGold(r.goldDiff15)}</Td>
            </Tr>
          ))}
        </tbody>
      </DataTable>
    </section>
  )
}

/** Small multiples of a win rate: one column per key, bar height = rate, dimmed under MIN_N games, a hairline at 50 %. */
function RateColumns({ items, label }: { items: Array<{ key: string; short: string; line: PerfLine }>; label: string }) {
  const { t } = useTranslation()
  return (
    <ul className="flex max-w-xl items-end gap-0.5 xl:gap-1" aria-label={label}>
      {items.map(({ key, short, line }) => {
        const small = line.games < MIN_N
        return (
          <li key={key} className="flex min-w-0 flex-1 flex-col items-center gap-1" aria-label={t('statsSeason.columnLabel', { name: short, rate: pct(line.winRate), count: line.games })}>
            <span className={cn('text-xs tabular-nums', small ? 'text-ink-low' : 'text-ink-hi')}>{line.winRate == null ? '—' : Math.round(line.winRate * 100)}</span>
            <span aria-hidden className="relative flex h-16 w-full items-end bg-rule/40">
              <span className={cn('w-full', (line.winRate ?? 0) >= 0.5 ? 'bg-win' : 'bg-grave')} style={{ height: `${Math.round((line.winRate ?? 0) * 100)}%`, opacity: small ? 0.35 : 0.9 }} />
              <span className="absolute inset-x-0 top-1/2 h-px bg-rule-strong" />
            </span>
            <span className="text-[10px] tracking-tight text-ink-low xl:text-[11px] xl:tracking-normal">{short}</span>
            <span className="text-[11px] tabular-nums text-ink-low">{line.games}</span>
          </li>
        )
      })}
    </ul>
  )
}

export function TimeView({ night }: { night: StatsNight }) {
  const { t } = useTranslation()
  const { byWeekday, byDayPart } = night.time
  if (byWeekday.length === 0 && byDayPart.length === 0) return null
  const day = (n: number) => new Date(Date.UTC(2024, 0, n)).toLocaleDateString(appLocale(), { weekday: 'short', timeZone: 'UTC' })
  const best = byDayPart.filter((l) => l.games >= MIN_N && l.winRate != null).sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0))[0]
  return (
    <section aria-labelledby="ss-time">
      <Heading id="ss-time" title={t('statsSeason.time.title')} hint={best ? t('statsSeason.time.best', { part: t(`statsSeason.time.part.${best.key}`).toLowerCase(), rate: pct(best.winRate), count: best.games }) : t('statsSeason.time.hint')} />
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs text-ink-low">{t('statsSeason.time.byDayPart')}</p>
          <RateColumns label={t('statsSeason.time.byDayPart')} items={byDayPart.map((l) => ({ key: l.key, short: t(`statsSeason.time.part.${l.key}`), line: l }))} />
        </div>
        <div>
          <p className="mb-2 text-xs text-ink-low">{t('statsSeason.time.byWeekday')}</p>
          <RateColumns label={t('statsSeason.time.byWeekday')} items={byWeekday.map((l) => ({ key: String(l.key), short: day(l.key), line: l }))} />
        </div>
      </div>
      <p className="mt-2 text-xs text-ink-low">{t('statsSeason.time.legend')}</p>
    </section>
  )
}

export function SittingView({ night }: { night: StatsNight }) {
  const { t } = useTranslation()
  const s = night.sitting
  if (s.byPosition.length < 2) return null
  return (
    <section aria-labelledby="ss-sitting">
      <Heading id="ss-sitting" title={t('statsSeason.sitting.title')}
        hint={s.dropAt != null ? t('statsSeason.sitting.drop', { n: s.dropAt }) : t('statsSeason.sitting.noDrop')} />
      <RateColumns label={t('statsSeason.sitting.title')} items={s.byPosition.map((l) => ({ key: String(l.position), short: l.position >= 5 ? t('statsSeason.sitting.fifthPlus') : t('statsSeason.sitting.nth', { n: l.position }), line: l }))} />
      <p className="mt-2 text-xs text-ink-low">{t('statsSeason.sitting.meta', { count: s.sittings, mean: s.meanLength == null ? '—' : nf(s.meanLength, 1) })}</p>
    </section>
  )
}

export function SynergyView({ night, names, hasGroup }: { night: StatsNight; names: Map<string, string>; hasGroup: boolean }) {
  const { t } = useTranslation()
  // A raw key (puuid-like) never shows: an unknown player reads « — ».
  const nameOf = (key: string | null | undefined) => (key && names.get(key)) || (key && key.length < 30 ? key : '—')
  if (!hasGroup) return null
  if (night.duo.length === 0 && night.teamPairs.length === 0) return null
  return (
    <section aria-labelledby="ss-syn">
      <Heading id="ss-syn" title={t('statsSeason.synergy.title')} hint={t('statsSeason.synergy.hint')} />
      <div className="space-y-6">
        {night.duo.length > 0 && (
          <DataTable>
            <caption className="sr-only">{t('statsSeason.synergy.duo')}</caption>
            <thead><tr><Th>{t('statsSeason.synergy.duo')}</Th><Th align="right">{t('statsSeason.col.games')}</Th><Th align="right">{t('statsSeason.col.winRate')}</Th><Th align="right">{t('statsSeason.synergy.delta')}</Th></tr></thead>
            <tbody>
              {night.duo.slice(0, 8).map((d) => (
                <Tr key={d.key}>
                  <Td strong>{nameOf(d.userId ?? d.key)}</Td>
                  <Td numeric>{d.games}</Td>
                  <Td numeric><RateCell line={d} /></Td>
                  <Td numeric><span className={cn(d.games < MIN_N ? 'text-ink-low' : d.withWinRateDelta == null ? undefined : d.withWinRateDelta > 0 ? 'text-win' : d.withWinRateDelta < 0 ? 'text-grave' : undefined)}>{d.withWinRateDelta == null ? '—' : `${signed(d.withWinRateDelta * 100)} pts`}</span></Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {night.teamPairs.length > 0 && (
          <DataTable>
            <caption className="sr-only">{t('statsSeason.synergy.pairs')}</caption>
            <thead><tr><Th>{t('statsSeason.synergy.pairs')}</Th><Th align="right">{t('statsSeason.col.games')}</Th><Th align="right">{t('statsSeason.col.winRate')}</Th></tr></thead>
            <tbody>
              {night.teamPairs.slice(0, 8).map((p) => (
                <Tr key={`${p.a}|${p.b}`}>
                  <Td strong>{p.aName || nameOf(p.a)} · {p.bName || nameOf(p.b)}</Td>
                  <Td numeric>{p.games}</Td>
                  <Td numeric><RateCell line={p} /></Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </div>
    </section>
  )
}

export function ObjectivesView({ night }: { night: StatsNight }) {
  const { t } = useTranslation()
  const weeks = night.objectives
  if (weeks.length === 0) return null
  const week = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(appLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return (
    <section aria-labelledby="ss-obj">
      <Heading id="ss-obj" title={t('statsSeason.objectives.title')} hint={t('statsSeason.objectives.hint')} />
      <ul className="space-y-2">
        {weeks.slice(-12).map((w) => (
          <li key={w.week} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
            <span className="w-[6.5rem] shrink-0 whitespace-nowrap text-ink-low">{t('statsSeason.objectives.weekOf', { date: week(w.week) })}</span>
            <span aria-hidden className="relative order-3 h-1.5 basis-full bg-rule/40">
              <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${w.total ? (w.met / w.total) * 100 : 0}%` }} />
              <span className="absolute inset-y-0 bg-ink/40" style={{ left: `${w.total ? (w.met / w.total) * 100 : 0}%`, width: `${w.total ? (w.partial / w.total) * 100 : 0}%` }} />
            </span>
            <span className="ml-auto shrink-0 whitespace-nowrap text-right tabular-nums text-ink-hi">{t('statsSeason.objectives.met', { met: w.met, total: w.total })}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-low">{t('statsSeason.objectives.legend')}</p>
    </section>
  )
}

const GOLD_METRICS = new Set<string>(['goldDiff10', 'firstRecallSpent', 'recallSpent'])
/** Plain counts (no sign): camps, crabs, wards, solo kills, minions, deaths in a window. */
const COUNT_METRICS = new Set<string>(['jungleCsAt3', 'scuttleCrabKills', 'initialCrabCount', 'enemyJungleMonsterKills', 'buffsStolen', 'soloKills', 'laneMinionsFirst10Minutes', 'wardTakedownsBefore20M', 'controlWardsPlaced', 'level6SpikeDeaths', 'firstClearGankDeaths'])
function formatFigure(m: FigureStat['metric'], v: number | null): string {
  if (v == null) return '—'
  if (m === 'firstRecallSec') return `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`
  if (m === 'visionObjLead') return `${Math.round(v)} %`
  if (m === 'visionObjWards') return nf(v, 1)
  if (m === 'firstRecallSpent' || m === 'recallSpent') return `${nf(v, 0)} g`
  if (GOLD_METRICS.has(m) || m === 'baronPowerPlay') return formatGold(v)
  if (COUNT_METRICS.has(m)) return nf(v, v < 1 ? 2 : v < 10 ? 1 : 0)
  return signed(v, Math.abs(v) < 10 ? 1 : 0)
}

export function EngineView({ figures }: { figures: EngineFigures }) {
  const { t } = useTranslation()
  const rows = figures.metrics.filter((m) => m.value != null)
  const rate = (x: { n: number; taken: number }) => (x.n > 0 ? `${Math.round((x.taken / x.n) * 100)} %` : null)
  const ahead = rate(figures.vision.ahead), behind = rate(figures.vision.behind)
  return (
    <section aria-labelledby="ss-engine">
      <Heading id="ss-engine" title={t('statsSeason.engine.title')}
        hint={t('statsSeason.engine.hint', { count: figures.games, role: laneLabel(figures.role) ?? '—' }) + (figures.withoutTimeline > 0 ? ` · ${t('statsSeason.engine.noTimeline', { count: figures.withoutTimeline })}` : '')} />
      {rows.length > 0 && (
        <DataTable>
          <caption className="sr-only">{t('statsSeason.engine.title')}</caption>
          <thead><tr>
            <Th>{t('statsSeason.engine.col.metric')}</Th><Th align="right">{t('statsSeason.engine.col.you')}</Th>
            <Th align="right">{figures.referenceLabelKey ? t(figures.referenceLabelKey) : t('statsSeason.engine.col.ref')}</Th><Th align="right">{t('statsSeason.engine.col.place')}</Th>
          </tr></thead>
          <tbody>
            {rows.map((m) => (
              <Tr key={m.metric}>
                <Td strong>{t(`statsSeason.engine.metric.${m.metric}`)}</Td>
                <Td numeric strong>{formatFigure(m.metric, m.value)}</Td>
                <Td numeric>{formatFigure(m.metric, m.referenceMedian)}</Td>
                <Td numeric>{m.score == null ? <span className="text-ink-low" title={t('statsSeason.engine.neutral')}>—</span> : <span className="tabular-nums">{Math.round(m.score)}<span className="text-ink-low"> / 100</span></span>}</Td>
              </Tr>
            ))}
          </tbody>
        </DataTable>
      )}
      {(ahead || behind) && (
        <p className="mt-3 text-sm text-ink">{t('statsSeason.engine.vision', { ahead: ahead ?? '—', behind: behind ?? '—' })}</p>
      )}
      {figures.recalls.total > 0 && (
        <p className="mt-1 text-sm text-ink">{t('statsSeason.engine.recalls', { total: figures.recalls.total, small: figures.recalls.small, early: figures.recalls.earlyPerGame == null ? '—' : nf(figures.recalls.earlyPerGame, 1) })}</p>
      )}
      <p className="mt-2 text-xs text-ink-low">{t('statsSeason.engine.visionHelp')}</p>
    </section>
  )
}
