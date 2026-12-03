/**
 * Lot 20 rév. 2 · the player detail (DIRECTION « Révision 2 », maquettes v2/46-stats-coach-2-stats-replie,
 * -2b-detail-stats, joueur : -joueur-1-stats-replie, -1b-detail-stats). The old detail, reorganised in two tabs that each
 * start with its KPI band (9 KPIs, the precision under each, « ▲ meilleur » when the player is the team's best):
 *  - « Liste + fiche »: by champion (5, then « Dérouler »), his team games' winrate over 8 weeks (fixed 30–70 % scale) and,
 *    beside them at the same height, his session sheets' recap (5 lines vs the 4 sessions before, his Empreinte against
 *    the team) with « Voir sa fiche d'équipe détaillée » ;
 *  - « Stats détaillées »: Combat | Impact, Économie | Vision, Objectifs | Face au vis-à-vis, each with the rank in the
 *    team and the team's mean. « Extras » and everything that came under these blocks are gone (user, 03/12).
 * « The team » = the CHECKED players (the « Joueurs » menu). Riot figures from the stats rows, timeline figures from the
 * session sheets (collectiveStatsCore.sessionSheets); a figure without data reads « — », never 0.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronUp, Triangle } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import { GameIcon } from '@/components/GameIcon'
import { gameIconKindOf } from '@/lib/gameIconCore'
import { PlayerRadar } from '@/components/TeamSession/PlayerRadar'
import type { SessionSheets, SheetPlayerFigures } from '@/lib/collectiveStatsCore'
import type { StatsWeek } from '@/lib/collectiveStatsView'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import {
  RECAP_KEYS, RECAP_LOWER_IS_BETTER, compareRaw, deltaOf, meanOf, meanRaw, prioLine, rankIn, recapValue, sheetOf, type RecapKey,
} from '@/lib/collectiveRecapCore'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { fmtK } from './CollectiveStatsParts'

export type DetailView = 'list' | 'detailed'
const dash = '—'
const n1 = (v: number | null | undefined, d = 1) => (v == null || !Number.isFinite(v) ? dash : nf(v, d))
const signedK = (v: number | null | undefined) => (v == null ? dash : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${nf(Math.abs(Math.round(v)))}`)

/** A card of the detail: condensed caps title, a hint on the same line, content. */
export function Card({ title, hint, right, children, className }: { title: string; hint?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-2', className)}>
      <div className="flex min-h-6 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{title}</h3>
        {hint != null && <span className="text-xs text-ink-low">{hint}</span>}
        {right && <div className="ml-auto flex items-center gap-1.5">{right}</div>}
      </div>
      {children}
    </section>
  )
}

function useRank() {
  const { t } = useTranslation()
  return (r: { rank: number; of: number } | null) => (r ? (r.rank === 1 ? t('team.lot20.rankFirst', { of: r.of }) : t('team.lot20.rank', { n: r.rank, of: r.of })) : dash)
}

// ── The KPI band ───────────────────────────────────────────────────────────────────────────────────────────────

export function KpiBand({ p, team }: { p: SynergyPlayerStats; team: SynergyPlayerStats[] }) {
  const { t } = useTranslation()
  const rankText = useRank()
  const a = p.averages
  const col = (f: (x: SynergyPlayerStats) => number) => team.map(f)
  const rankOf = (f: (x: SynergyPlayerStats) => number) => rankIn(col(f), f(p))
  const best = (f: (x: SynergyPlayerStats) => number) => { const r = rankOf(f); return !!r && r.rank === 1 && r.of >= 3 }
  const tiles: Array<{ id: string; label: string; value: string; sub: string; best: boolean }> = [
    { id: 'kda', label: 'KDA', value: nf(a.kda, 2), sub: `${nf(a.kills, 1)} / ${nf(a.deaths, 1)} / ${nf(a.assists, 1)}`, best: best((x) => x.averages.kda) },
    { id: 'cs', label: t('team.lot20.kpi.cs'), value: nf(a.csPerMin, 1), sub: t('team.collective.detail.perGame', { v: Math.round(a.cs) }), best: best((x) => x.averages.csPerMin) },
    { id: 'gold', label: t('team.lot20.kpi.gold'), value: nf(Math.round(a.goldPerMin)), sub: t('team.collective.detail.perGame', { v: nf(Math.round(a.gold)) }), best: best((x) => x.averages.goldPerMin) },
    { id: 'dmg', label: t('team.lot20.kpi.dmg'), value: nf(Math.round(a.damagePerMin)), sub: t('team.collective.detail.perGame', { v: fmtK(a.damage) }), best: best((x) => x.averages.damagePerMin) },
    { id: 'taken', label: t('team.lot20.kpi.taken'), value: fmtK(a.damageTaken), sub: t('team.collective.detail.teamShare', { pct: nf(p.shares.damageTakenPct, 1) }), best: false },
    { id: 'cc', label: t('team.lot20.kpi.cc'), value: nf(a.ccTime, 0), sub: t('team.lot20.ofTeam', { rank: rankText(rankOf((x) => x.averages.ccTime)) }), best: best((x) => x.averages.ccTime) },
    { id: 'vision', label: t('team.lot20.kpi.vision'), value: nf(a.visionScore, 1), sub: t('team.lot20.kpi.wards', { wp: nf(a.wardsPlaced, 1), wk: nf(a.wardsKilled, 1) }), best: best((x) => x.averages.visionScore) },
    { id: 'kp', label: 'KP', value: `${Math.round(p.shares.kpPct)} %`, sub: t('team.lot20.ofTeam', { rank: rankText(rankOf((x) => x.shares.kpPct)) }), best: best((x) => x.shares.kpPct) },
    { id: 'xp', label: t('team.lot20.kpi.xp'), value: nf(Math.round(a.xpPerMin)), sub: t('team.lot20.ofTeam', { rank: rankText(rankOf((x) => x.averages.xpPerMin)) }), best: best((x) => x.averages.xpPerMin) },
  ]
  return (
    <div className="grid shrink-0 grid-cols-9 overflow-hidden rounded-lg border border-rule bg-surface" data-kpi-band>
      {tiles.map((x, i) => (
        <div key={x.id} className={cn('min-w-0 px-2.5 py-2', i > 0 && 'border-l border-rule')}>
          <p className="flex items-center justify-between gap-1 text-[11px] text-ink-low">
            <span className="truncate">{x.label}</span>
            {x.best && <span className="flex shrink-0 items-center gap-0.5 text-[10.5px] font-semibold text-win"><Triangle className="h-2.5 w-2.5 fill-current" aria-hidden />{t('team.lot20.best')}</span>}
          </p>
          <p className={cn('font-display text-xl font-bold leading-tight tabular-nums', x.best ? 'text-win' : 'text-ink-hi')}>{x.value}</p>
          <p className="hidden truncate text-[11px] text-ink-low min-[1200px]:block" title={x.sub}>{x.sub}</p>
        </div>
      ))}
    </div>
  )
}

// ── « Liste + fiche » ──────────────────────────────────────────────────────────────────────────────────────────

const SHOWN_CHAMPS = 5

function ChampionsCard({ p, me }: { p: SynergyPlayerStats; me: boolean }) {
  const { t } = useTranslation()
  const [all, setAll] = useState(false)
  const list = [...p.byChampion].sort((x, y) => y.games - x.games)
  const more = Math.max(0, list.length - SHOWN_CHAMPS)
  const shown = all ? list : list.slice(0, SHOWN_CHAMPS)
  return (
    <Card className="shrink-0" title={t('team.lot20.detail.byChampion')} hint={t(me ? 'team.lot20.detail.byChampionHintMe' : 'team.lot20.detail.byChampionHint', { shown: Math.min(SHOWN_CHAMPS, list.length), total: list.length })}
      right={more > 0 ? (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="flex h-7 items-center gap-1 rounded-md border border-rule px-2 text-xs text-ink hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          {all ? t('team.lot20.detail.fold') : t('team.lot20.detail.unfold', { count: more })}{all ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
        </button>
      ) : undefined}>
      {list.length === 0 ? <p className="mt-1 text-xs text-ink-low">{t('team.collective.why.noChampions')}</p> : (
        <ul className="mt-1 min-h-0 flex-1 overflow-y-auto">
          {shown.map((c) => (
            <li key={c.championKey} className="grid h-8 grid-cols-[minmax(0,8.5rem)_4rem_minmax(0,1fr)_3rem] items-center gap-3 border-t border-rule/60 text-xs first:border-t-0">
              <span className="truncate font-semibold text-ink-hi"><ChampName id={c.championKey} inline size={22} /></span>
              <span className="tabular-nums text-ink-low">{t('team.collective.detail.record', { wins: c.wins, losses: c.games - c.wins })}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-rule"><span className={cn('block h-full rounded-full', c.winRate >= 50 ? 'bg-win/70' : 'bg-brand/60')} style={{ width: `${Math.min(100, c.winRate)}%` }} /></span>
              <span className="text-right font-semibold tabular-nums text-ink-hi">{Math.round(c.winRate)} %</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** Fixed scale 30–70 % (DIRECTION rév. 2), widened only if a week falls outside. One of the three curves kept. */
export function WinrateCurve({ weeks }: { weeks: StatsWeek[] }) {
  const { t } = useTranslation()
  const pts = weeks.map((w) => (w.games > 0 ? (w.wins / w.games) * 100 : null))
  const known = pts.filter((v): v is number => v != null)
  const lo = Math.min(30, Math.floor(Math.min(...known) / 10) * 10), hi = Math.max(70, Math.ceil(Math.max(...known) / 10) * 10)
  const y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100
  const x = (i: number) => (pts.length > 1 ? (i / (pts.length - 1)) * 100 : 50)
  const ticks = [lo, (lo + hi) / 2, hi]
  const line = pts.map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(' ')
  const label = (i: number) => (i === pts.length - 1 ? t('team.lot20.detail.now') : t('team.lot20.detail.weekAgo', { n: pts.length - 1 - i }))
  return (
    <div className="relative mb-4 mt-2 min-h-[72px] flex-1 pl-8" aria-label={t('team.lot20.detail.curveLabel', { from: Math.round(known[0] ?? 0), to: Math.round(known[known.length - 1] ?? 0) })} role="img">
      <div className="relative h-full">
        {ticks.map((v) => (
          <div key={v} className="absolute inset-x-0 border-t border-rule/60" style={{ top: `${y(v)}%` }}>
            <span className="absolute -left-8 -translate-y-1/2 text-[10px] tabular-nums text-ink-low">{Math.round(v)} %</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.75} vectorEffect="non-scaling-stroke" className="text-brand" />
        </svg>
        {pts.map((v, i) => v != null && <span key={i} aria-hidden className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" style={{ left: `${x(i)}%`, top: `${y(v)}%` }} />)}
        {pts.map((_, i) => <span key={i} className="absolute -bottom-4 -translate-x-1/2 text-[10px] text-ink-low" style={{ left: `${x(i)}%` }}>{label(i)}</span>)}
      </div>
    </div>
  )
}

function WinrateCard({ p, weeks, me }: { p: SynergyPlayerStats; weeks: StatsWeek[] | undefined; me: boolean }) {
  const { t } = useTranslation()
  const withGames = (weeks ?? []).filter((w) => w.games > 0).length
  const why = !weeks ? t('team.collective.why.noWeekly') : withGames < 2 ? t('team.collective.why.fewWeeks', { count: withGames }) : null
  return (
    <Card title={t(me ? 'team.lot20.detail.winrateMe' : 'team.lot20.detail.winrate')} hint={t('team.lot20.detail.weeks8')} className="min-h-[150px] flex-1"
      right={<span className="text-sm font-semibold tabular-nums text-brand">{Math.round(p.winRate)} % · {t('team.lot20.detail.recordShort', { wins: p.wins, losses: p.gamesPlayed - p.wins })}</span>}>
      {why ? <p className="mt-1 text-xs text-ink-low">{why}</p> : <WinrateCurve weeks={weeks!} />}
    </Card>
  )
}

const recapFmt = (k: RecapKey, v: number | null) => (v == null ? dash : k === 'isolated' || k === 'setup' ? nf(v, 1) : `${Math.round(v)} %`)
const recapDelta = (k: RecapKey, d: number | null) => {
  if (d == null) return { text: '', tone: '' }
  const unit = k === 'isolated' || k === 'setup' ? '' : ' pts'
  const r = k === 'isolated' || k === 'setup' ? Math.round(d * 10) / 10 : Math.round(d)
  if (r === 0) return { text: '=', tone: 'text-ink-low' }
  const good = RECAP_LOWER_IS_BETTER.has(k) ? r < 0 : r > 0
  return { text: `${r > 0 ? '+' : '−'}${k === 'isolated' || k === 'setup' ? nf(Math.abs(r), 1) : Math.abs(r)}${unit}`, tone: good ? 'text-win' : 'text-grave' }
}

export function recapLabelKey(k: RecapKey, sheet: SheetPlayerFigures | null): string {
  if (k !== 'prio' || !sheet) return `team.lot20.recap.${k}`
  const kind = prioLine(sheet).kind
  return kind === 'jungle' ? 'team.lot20.recap.prioJungle' : kind === 'support' ? 'team.lot20.recap.prioSupport' : 'team.lot20.recap.prio'
}

function SheetsCard({ p, sheets, previous, teamSheets, me, onOpenSheet }: {
  p: SynergyPlayerStats; sheets: SessionSheets | null | undefined; previous: SessionSheets | null | undefined
  /** The checked players' sheets (the team's Empreinte mean). */ teamSheets: SheetPlayerFigures[]; me: boolean; onOpenSheet?: () => void
}) {
  const { t } = useTranslation()
  const mine = sheetOf(sheets, p)
  const before = sheetOf(previous, p)
  const axes = compareRaw(mine?.radarRaw ?? null, meanRaw(teamSheets.map((s) => s.radarRaw)))
  return (
    <Card title={t(me ? 'team.lot20.detail.sheetsMe' : 'team.lot20.detail.sheets')}
      hint={sheets ? t('team.lot20.detail.sheetsHint', { sessions: sheets.sessions, games: mine?.gamesCounted ?? 0 }) : undefined}
      className="h-full min-h-0"
      right={onOpenSheet ? (
        <button type="button" onClick={onOpenSheet} className="h-7 rounded-md border border-brand/70 px-2.5 text-xs font-semibold text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          {t(me ? 'team.lot20.detail.openSheetMe' : 'team.lot20.detail.openSheet')} ›
        </button>
      ) : undefined}>
      {!mine ? <p className="mt-2 text-xs text-ink-low">{!sheets ? t('team.collective.why.noSheets') : t('team.collective.why.notInSheets', { name: p.displayName })}</p> : (
        <>
          <dl className="mt-1">
            {RECAP_KEYS.map((k) => {
              const v = recapValue(mine, k)
              const d = recapDelta(k, deltaOf(v, recapValue(before, k)))
              return (
                <div key={k} className="grid h-[27px] grid-cols-[minmax(0,1fr)_4.5rem_4rem] items-center border-b border-rule/60 text-[13px]">
                  <dt className="truncate text-ink">{t(recapLabelKey(k, mine))}</dt>
                  <dd className="text-right font-semibold tabular-nums text-ink-hi">{recapFmt(k, v)}</dd>
                  <dd className={cn('text-right text-xs tabular-nums', d.tone)} title={before ? t('team.lot20.vsBefore') : t('team.lot20.noBefore')}>{d.text}</dd>
                </div>
              )
            })}
          </dl>
          <p className="mt-2 text-xs text-ink-low">{t(me ? 'team.lot20.detail.empreinteMe' : 'team.lot20.detail.empreinte')}</p>
          <div className="flex min-h-0 flex-1 flex-col">
            {axes.length >= 3
              ? <PlayerRadar axes={axes} compact fill labels={{ player: me ? t('team.lot20.you') : p.displayName, other: t('team.lot20.team') }} />
              : <p className="mt-1 text-xs text-ink-low">{t('team.lot20.detail.noEmpreinte')}</p>}
          </div>
        </>
      )}
    </Card>
  )
}

export function ListAndSheet({ p, weeks, sheets, previous, teamSheets, me, onOpenSheet }: {
  p: SynergyPlayerStats; weeks: StatsWeek[] | undefined; sheets: SessionSheets | null | undefined; previous: SessionSheets | null | undefined
  teamSheets: SheetPlayerFigures[]; me: boolean; onOpenSheet?: () => void
}) {
  return (
    // Both columns the same height (rév. 2); the left one: champions on top, the winrate curve takes the rest.
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]" data-detail-list>
      <div className="flex min-h-0 flex-col gap-3">
        <ChampionsCard p={p} me={me} />
        <WinrateCard p={p} weeks={weeks} me={me} />
      </div>
      <SheetsCard p={p} sheets={sheets} previous={previous} teamSheets={teamSheets} me={me} onOpenSheet={onOpenSheet} />
    </div>
  )
}

// ── « Stats détaillées » ───────────────────────────────────────────────────────────────────────────────────────

type Line = { id: string; label: ReactNode; value: string; rank?: { rank: number; of: number } | null; team?: string }

function Lines({ lines }: { lines: Line[] }) {
  const rankText = useRank()
  const { t } = useTranslation()
  const bare = lines.every((l) => l.rank === undefined && l.team === undefined)
  return (
    <dl className="mt-0.5">
      {lines.map((l) => (
        <div key={l.id} className={cn('grid min-h-[24px] items-center border-b border-rule/50 text-[13px] last:border-b-0', bare ? 'grid-cols-[minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_minmax(5.5rem,auto)_3.5rem_6.5rem]')}>
          <dt className="truncate text-ink">{l.label}</dt>
          <dd className="text-right font-semibold tabular-nums text-ink-hi">{l.value}</dd>
          {!bare && <dd className="text-right text-xs tabular-nums text-ink-low">{l.rank === undefined ? '' : rankText(l.rank)}</dd>}
          {!bare && <dd className="text-right text-xs tabular-nums text-ink-low">{l.team === undefined ? '' : t('team.lot20.teamValue', { v: l.team })}</dd>}
        </div>
      ))}
    </dl>
  )
}

export function DetailedStats({ p, team, sheets }: { p: SynergyPlayerStats; team: SynergyPlayerStats[]; sheets: SessionSheets | null | undefined }) {
  const { t } = useTranslation()
  const mine = sheetOf(sheets, p)
  const teamSheets = team.map((x) => sheetOf(sheets, x))
  // Riot figures: the rows; rank and mean over the checked players.
  const riot = (id: string, label: string, f: (x: SynergyPlayerStats) => number, fmt: (v: number) => string, lowerIsBetter = false): Line => {
    const vals = team.map(f)
    const m = meanOf(vals)
    return { id, label, value: fmt(f(p)), rank: rankIn(vals, f(p), lowerIsBetter), team: m == null ? dash : fmt(m) }
  }
  // Timeline figures: per game with a timeline, from the sheets.
  const tl = (s: SheetPlayerFigures | null, k: 'deathsBefore14' | 'isolatedDeathsAfter14' | 'isolatedKills' | 'plates') => {
    const v = s?.total[k]; const g = s?.total.gamesWithTimeline ?? 0
    return v == null || g === 0 ? null : v / g
  }
  const sheetLine = (id: string, label: ReactNode, k: Parameters<typeof tl>[1], lowerIsBetter: boolean): Line => {
    const vals = teamSheets.map((s) => tl(s, k))
    const v = tl(mine, k)
    const m = meanOf(vals)
    return { id, label, value: n1(v), rank: rankIn(vals, v, lowerIsBetter), team: m == null ? dash : n1(m) }
  }
  const pctF = (v: number) => `${nf(v, 1)} %`
  const lane = (p.role || '').toUpperCase()
  const objectives = mine?.total.objectives ?? []
  const s = mine?.total
  const diff = (w: 'at10' | 'at15' | 'end') => (s && (s[w].goldDiff != null || s[w].xpDiff != null) ? `${signedK(s[w].goldDiff)} gold · ${signedK(s[w].xpDiff)} XP` : dash)
  const vsTeam = s && (s.goldVsTeamAvgPct != null || s.xpVsTeamAvgPct != null) ? `gold ${signedK(s.goldVsTeamAvgPct)} % · XP ${signedK(s.xpVsTeamAvgPct)} %` : dash
  const noTl = !mine || mine.total.gamesWithTimeline === 0
  return (
    <div className="grid content-start gap-2.5 lg:grid-cols-2" data-detail-stats>
      <Card title={t('team.lot20.detail.combat')} hint={mine ? t('team.lot20.detail.combatHint', { count: mine.total.gamesWithTimeline }) : undefined}>
        {noTl ? <p className="mt-1 text-xs text-ink-low">{t(mine ? 'team.collective.why.noTimeline' : 'team.collective.why.noSheets')}</p> : (
          <Lines lines={[
            sheetLine('d14', t('team.lot20.detail.deathsBefore14'), 'deathsBefore14', true),
            sheetLine('iso', t('team.lot20.detail.isolatedAfter14'), 'isolatedDeathsAfter14', true),
            sheetLine('ik', t('team.lot20.detail.isolatedKills'), 'isolatedKills', false),
            ...(lane === 'JUNGLE' ? [] : [sheetLine('pl', t('team.lot20.detail.plates'), 'plates', false)]),
          ]} />
        )}
      </Card>
      <Card title={t('team.lot20.detail.impact')} hint={t('team.lot20.detail.impactHint')}>
        <Lines lines={[
          { id: 'gd', label: '%Gold → %Dmg', value: `${nf(p.shares.goldPct, 1)} → ${nf(p.shares.damagePct, 1)} %`, team: dash },
          riot('eff', t('team.lot20.detail.eff'), (x) => x.averages.damagePerGold, (v) => nf(v, 1)),
          riot('tank', '%Tank', (x) => x.shares.damageTakenPct, pctF),
        ]} />
      </Card>
      <Card title={t('team.lot20.detail.economy')}>
        <Lines lines={[
          riot('cs', t('team.lot20.kpi.cs'), (x) => x.averages.csPerMin, (v) => nf(v, 1)),
          riot('gm', t('team.lot20.kpi.goldEn'), (x) => x.averages.goldPerMin, (v) => nf(Math.round(v))),
          riot('xp', t('team.lot20.kpi.xp'), (x) => x.averages.xpPerMin, (v) => nf(Math.round(v))),
        ]} />
      </Card>
      <Card title={t('team.lot20.detail.vision')}>
        <Lines lines={[
          riot('vs', t('team.lot20.detail.visionPerGame'), (x) => x.averages.visionScore, (v) => nf(v, 1)),
          riot('wp', t('team.lot20.detail.wardsPlaced'), (x) => x.averages.wardsPlaced, (v) => nf(v, 1)),
          riot('wk', t('team.lot20.detail.wardsKilled'), (x) => x.averages.wardsKilled, (v) => nf(v, 1)),
          riot('pk', t('team.lot20.detail.pinks'), (x) => x.averages.controlWards, (v) => nf(v, 1)),
        ]} />
      </Card>
      <Card title={t('team.lot20.detail.objectives')} hint={t('team.lot20.detail.objectivesHint')}>
        {objectives.length === 0 ? <p className="mt-1 text-xs text-ink-low">{t(noTl ? (mine ? 'team.collective.why.noTimeline' : 'team.collective.why.noSheets') : 'team.collective.why.noObjectives')}</p> : (
          <Lines lines={objectives.map((o) => {
            const kind = gameIconKindOf(o.kind)
            const name = t(`team.collective.sheets.kind.${o.kind}`, { defaultValue: o.kind })
            return { id: o.kind, label: <span className="flex items-center gap-2">{kind && <GameIcon kind={kind} size={16} />}{name}</span>, value: `${o.participated} / ${o.ours}` }
          })} />
        )}
      </Card>
      <Card title={lane === 'JUNGLE' ? t('team.collective.sheets.vsJungler') : t('team.lot20.detail.vsOpponent')} hint={t('team.lot20.detail.means')}>
        {noTl && !s ? <p className="mt-1 text-xs text-ink-low">{t('team.collective.why.noSheets')}</p> : (
          <Lines lines={[
            { id: '10', label: '10:00', value: diff('at10') },
            { id: '15', label: '15:00', value: diff('at15') },
            { id: 'end', label: t('team.lot20.detail.end'), value: diff('end') },
            { id: 'team', label: t('team.lot20.detail.vsTeamAvg'), value: lane === 'SUPPORT' && vsTeam === dash ? t('team.collective.why.notForSupport') : vsTeam },
          ]} />
        )}
      </Card>
    </div>
  )
}
