/**
 * Lot 13 (DIRECTION « Lot 13 », maquette v2/38): the pieces of the Stats collectives page — the team KPIs, the sortable
 * players table with the team best / worst highlight and the 8-week curve, « Qui porte l'équipe », a player's detail and the
 * phone cards. Assembled by CollectiveStatsTab.tsx; the numbers come from src/lib/collectiveStatsView.ts. Theme tokens
 * only: text stays neutral, colour only says better (win) or worse (grave).
 */
import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { ChampName } from '@/components/ChampName'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import type { GuestMark } from '@/lib/guestMarkCore'
import { GuestTag, trialFileHref } from '@/components/team/GuestMark'
import { STATUS_COLOR } from '@/components/team/PlayerStatusBadge'
import type { PlayerStatus } from '@/lib/laneSlotsCore'
import {
  FEW_GAMES, carryRows, carryScale, weeklyWinRates, weeklyTrend,
  type Extreme, type KeyColumn, type PlayerExtremes, type SortKey, type StatsWeek, type TeamTotals,
} from '@/lib/collectiveStatsView'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

export const fmtK = (n: number) => (n >= 1000 ? `${nf(n / 1000, 1)}k` : nf(Math.round(n)))

// ── Sparkline ─────────────────────────────────────────────────────────────────────────────────────────────────

/** A small line, empty weeks skipped, the last point marked. Null without two points. */
export function Sparkline({ values, width = 88, height = 22, className, label }: { values: Array<number | null>; width?: number; height?: number; className?: string; label?: string }) {
  const pts = values.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] != null)
  if (pts.length < 2) return null
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]))
  const span = hi - lo || 1
  const x = (i: number) => 2 + (i / Math.max(1, values.length - 1)) * (width - 4)
  const y = (v: number) => height - 3 - ((v - lo) / span) * (height - 6)
  const d = pts.map(([i, v], k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const [li, lv] = pts[pts.length - 1]
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('shrink-0 overflow-visible', className)} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth={1.25} className="text-ink-low" />
      <circle cx={x(li)} cy={y(lv)} r={2.5} className="fill-brand" />
    </svg>
  )
}

/** « +4 pts » / « −6,1 » coloured by direction; nothing without a delta. */
export function Delta({ value, digits = 1, unit = '', lowerIsBetter = false, suffix }: { value: number | null; digits?: number; unit?: string; lowerIsBetter?: boolean; suffix?: string }) {
  if (value == null) return null
  const good = lowerIsBetter ? value < 0 : value > 0
  const flat = Math.abs(value) < 10 ** -digits / 2
  return (
    <span className={cn('tabular-nums', flat ? 'text-ink-low' : good ? 'text-win' : 'text-grave')}>
      {value > 0 ? '+' : value < 0 ? '−' : ''}{nf(Math.abs(value), digits)}{unit}{suffix ? ` ${suffix}` : ''}
    </span>
  )
}

// ── Team KPIs ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface Kpi { id: string; label: string; value: string; big?: boolean; sub?: ReactNode; delta?: ReactNode; spark?: Array<number | null> | null; bar?: Array<{ n: number; label: string }> }

export function KpiStrip({ kpis, compact }: { kpis: Kpi[]; compact?: boolean }) {
  return (
    <div className={cn(compact ? 'grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule' : 'grid grid-cols-1 gap-y-3 border-y border-rule py-2.5 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] lg:divide-x lg:divide-rule xl:py-3')} data-kpis>
      {kpis.map((k) => (
        <div key={k.id} className={cn('min-w-0', compact ? 'bg-surface p-3' : 'lg:px-5 lg:first:pl-0')}>
          <p className="text-xs text-ink-low">{k.label}</p>
          <div className="mt-0.5 flex items-end gap-3">
            <span className={cn('whitespace-nowrap font-display font-bold leading-none tabular-nums text-ink-hi', k.big && !compact ? 'text-2xl xl:text-4xl' : 'text-xl xl:text-2xl')}>{k.value}</span>
            {!compact && k.spark && <Sparkline values={k.spark} width={k.big ? 96 : 72} height={20} className="mb-0.5 hidden xl:block" />}
          </div>
          {k.bar && !compact && (
            <div className="mt-1.5 flex h-1.5 w-full max-w-[180px] gap-0.5 overflow-hidden rounded-full" aria-hidden>
              {k.bar.filter((b) => b.n > 0).map((b, i) => <span key={b.label} className={cn('h-full', ['bg-ink-hi', 'bg-ink', 'bg-ink-low'][i] ?? 'bg-ink-low')} style={{ flexGrow: b.n }} />)}
            </div>
          )}
          {(k.sub || k.delta) && (
            <p className="mt-1 text-[11px] leading-snug text-ink-low max-xl:truncate">
              {k.sub}{k.sub && k.delta ? ' · ' : ''}{k.delta}
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

// ── Players table ─────────────────────────────────────────────────────────────────────────────────────────────

type Col = { key: SortKey; label: string; hint: string; group: number; render: (p: SynergyPlayerStats) => string; team?: (t: TeamTotals) => string; keyCol?: KeyColumn }
const pct1 = (n: number) => `${nf(n, 1)} %`

export function useColumns(): Col[] {
  const { t } = useTranslation()
  const h = (k: string) => t(`team.statsTable.hint.${k}`)
  return useMemo<Col[]>(() => [
    { key: 'games', label: t('team.collective.col.games'), hint: h('games'), group: 1, render: (p) => String(p.gamesPlayed), team: (x) => String(x.games) },
    { key: 'winRate', label: 'WR', hint: h('wr'), group: 1, render: (p) => `${Math.round(p.winRate)} %`, team: (x) => (x.winRate == null ? '—' : `${Math.round(x.winRate)} %`) },
    { key: 'kills', label: 'K', hint: h('k'), group: 2, render: (p) => nf(p.averages.kills, 1), team: (x) => nf(x.kills, 1) },
    { key: 'deaths', label: 'D', hint: h('d'), group: 2, keyCol: 'deaths', render: (p) => nf(p.averages.deaths, 1), team: (x) => nf(x.deaths, 1) },
    { key: 'assists', label: 'A', hint: h('a'), group: 2, render: (p) => nf(p.averages.assists, 1), team: (x) => nf(x.assists, 1) },
    { key: 'kda', label: 'KDA', hint: h('kda'), group: 2, keyCol: 'kda', render: (p) => nf(p.averages.kda, 2), team: (x) => nf(x.kda, 2) },
    { key: 'cs', label: 'CS', hint: h('cs'), group: 3, render: (p) => String(Math.round(p.averages.cs)), team: (x) => String(Math.round(x.cs)) },
    { key: 'csPerMin', label: 'CS/M', hint: h('csm'), group: 3, keyCol: 'csPerMin', render: (p) => nf(p.averages.csPerMin, 1), team: (x) => nf(x.csPerMin, 1) },
    { key: 'gold', label: 'Gold', hint: h('gold'), group: 3, render: (p) => nf(Math.round(p.averages.gold)), team: (x) => nf(Math.round(x.gold)) },
    { key: 'goldPerMin', label: 'G/M', hint: h('gm'), group: 3, keyCol: 'goldPerMin', render: (p) => String(Math.round(p.averages.goldPerMin)), team: (x) => nf(Math.round(x.goldPerMin)) },
    { key: 'damage', label: 'Dmg', hint: h('dmg'), group: 4, render: (p) => fmtK(p.averages.damage), team: (x) => fmtK(x.damage) },
    { key: 'damagePerMin', label: 'Dmg/M', hint: h('dmgm'), group: 4, keyCol: 'damagePerMin', render: (p) => String(Math.round(p.averages.damagePerMin)), team: (x) => nf(Math.round(x.damagePerMin)) },
    { key: 'damageTaken', label: 'Tank', hint: h('tank'), group: 4, render: (p) => fmtK(p.averages.damageTaken), team: (x) => fmtK(x.damageTaken) },
    { key: 'damageTakenPct', label: '%Tank', hint: h('tankpct'), group: 4, render: (p) => pct1(p.shares.damageTakenPct), team: () => '—' },
    { key: 'kpPct', label: 'KP', hint: h('kp'), group: 4, keyCol: 'kpPct', render: (p) => `${Math.round(p.shares.kpPct)} %`, team: (x) => (x.kpPct == null ? '—' : `${Math.round(x.kpPct)} %`) },
    { key: 'goldPct', label: '%Gold', hint: h('goldpct'), group: 4, render: (p) => pct1(p.shares.goldPct), team: () => '—' },
    { key: 'damagePct', label: '%Dmg', hint: h('dmgpct'), group: 4, render: (p) => pct1(p.shares.damagePct), team: () => '—' },
    { key: 'damagePerGold', label: 'Eff.', hint: h('eff'), group: 4, render: (p) => nf(p.averages.damagePerGold, 1), team: (x) => (x.damagePerGold == null ? '—' : nf(x.damagePerGold, 1)) },
    { key: 'xpPerMin', label: 'XP/M', hint: h('xpm'), group: 4, render: (p) => String(Math.round(p.averages.xpPerMin)), team: (x) => nf(Math.round(x.xpPerMin)) },
    { key: 'visionScore', label: 'VS', hint: h('vs'), group: 5, keyCol: 'visionScore', render: (p) => nf(p.averages.visionScore, 1), team: (x) => nf(x.visionScore, 1) },
    { key: 'wardsPlaced', label: 'WP', hint: h('wp'), group: 5, render: (p) => nf(p.averages.wardsPlaced, 1), team: (x) => nf(x.wardsPlaced, 1) },
    { key: 'wardsKilled', label: 'WK', hint: h('wk'), group: 5, render: (p) => nf(p.averages.wardsKilled, 1), team: (x) => nf(x.wardsKilled, 1) },
    { key: 'controlWards', label: 'Pink', hint: h('pink'), group: 5, render: (p) => nf(p.averages.controlWards, 1), team: (x) => nf(x.controlWards, 1) },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- labels follow the language only
  ], [t])
}

const GROUPS = ['', 'team.statsTable.group.record', 'team.statsTable.group.combat', 'team.statsTable.group.economy', 'team.statsTable.group.impact', 'team.statsTable.group.vision']

function TrendCell({ weeks }: { weeks: StatsWeek[] | undefined }) {
  const { t } = useTranslation()
  const trend = weeklyTrend(weeks)
  const wr = weeklyWinRates(weeks)
  if (trend == null) return <span className="whitespace-nowrap text-[10px] text-ink-low">{t('team.collective.trendSoon')}</span>
  return (
    <span className="flex items-center gap-1.5">
      <Sparkline values={wr} width={52} height={16} label={t('team.collective.trendLabel', { from: Math.round(wr.find((v) => v != null) ?? 0), to: Math.round([...wr].reverse().find((v) => v != null) ?? 0) })} />
      <span className={cn('flex items-center text-[10px] font-semibold tabular-nums', trend > 0 ? 'text-win' : trend < 0 ? 'text-grave' : 'text-ink-low')}>
        {trend > 0 ? <ArrowUp className="h-3 w-3" aria-hidden /> : trend < 0 ? <ArrowDown className="h-3 w-3" aria-hidden /> : null}
        {trend === 0 ? '=' : Math.abs(trend)}
      </span>
    </span>
  )
}

/** The « Équipe » total row: the raised surface with the accent mixed in, opaque on every palette. */
const TEAM_ROW_BG = 'bg-[color-mix(in_srgb,var(--accent)_16%,var(--raised))]'

/** The highlight of a team best / worst cell (decision 02/12: inside the team only). */
export const extremeTint = (e: Extreme) => `color-mix(in srgb, var(--${e === 'best' ? 'win' : 'grave'}) 24%, transparent)`

export function PlayersTable({ rows, guests, totals, sortKey, sortDir, onSort, markOf, statusOf, weeklyOf, extremes, selectedId, onSelect, outOf, nameOf, teamLabel }: {
  /** Lot 20: a player the « Joueurs » menu leaves out of the averages: greyed, « hors moyenne ». */
  outOf?: (p: SynergyPlayerStats) => boolean
  /** Lot 20: « Toi » for the player's own row. */
  nameOf?: (p: SynergyPlayerStats) => string
  /** Lot 20: « Équipe · 5 cochés ». */
  teamLabel?: string
  rows: SynergyPlayerStats[]
  guests: SynergyPlayerStats[]
  totals: TeamTotals | null
  /** Null = nothing clicked: the lane order, no column marked. */
  sortKey: SortKey | null
  sortDir: 'asc' | 'desc'
  onSort: (k: SortKey) => void
  markOf: (p: SynergyPlayerStats) => GuestMark | null
  /** Titulaire / sub / essai (DECISIONS 02/12): a bar of the status colour on the name cell; null = unknown. */
  statusOf?: (p: SynergyPlayerStats) => PlayerStatus | null
  /** The player's weeks when the backend sends them; the « 8 sem. » column shows only then. */
  weeklyOf: ((p: SynergyPlayerStats) => StatsWeek[] | undefined) | null
  /** Who is the team's best / worst in each key column (teamExtremes), by member id. */
  extremes: Map<string, PlayerExtremes>
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const { t } = useTranslation()
  const cols = useColumns()
  const spans = [1, ...[1, 2, 3, 4, 5].map((g) => cols.filter((c) => c.group === g).length)]
  if (weeklyOf) spans[0] = 2
  const sortBtn = (key: SortKey, label: string, hint?: string, keyCol?: boolean, align = 'text-right') => {
    const on = sortKey === key
    return (
      <th key={key} scope="col" aria-sort={on ? (sortDir === 'desc' ? 'descending' : 'ascending') : 'none'} className={cn('whitespace-nowrap px-1 py-1 font-semibold', align, keyCol ? 'bg-ink/[0.06] text-ink-hi' : 'text-ink-low', key === 'name' && 'sticky left-0 z-20 bg-surface')}>
        <button type="button" title={hint} onClick={() => onSort(key)} className={cn('inline-flex items-center gap-0.5 rounded hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on && 'text-brand')}>
          {label}{on && (sortDir === 'desc' ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
        </button>
      </th>
    )
  }

  const cell = (p: SynergyPlayerStats, c: Col) => {
    const ext = c.keyCol ? extremes.get(p.memberId)?.[c.keyCol] : undefined
    return (
      <td key={c.key} title={ext ? t(`team.collective.${ext}InTeam`) : undefined} data-tint={ext} style={ext ? { backgroundColor: extremeTint(ext) } : undefined}
        className={cn('whitespace-nowrap px-1 py-1 text-right tabular-nums', c.key === 'winRate' || ext ? 'font-semibold text-ink-hi' : 'text-ink', c.keyCol && !ext && 'bg-ink/[0.03]')}>
        {c.render(p)}
      </td>
    )
  }

  const row = (p: SynergyPlayerStats, idx: number, firstGuest: boolean) => {
    const mark = markOf(p)
    const few = p.gamesPlayed < FEW_GAMES
    const href = trialFileHref(mark)
    const on = selectedId === p.memberId
    const status = statusOf?.(p) ?? null
    const out = outOf?.(p) ?? false
    return (
      <tr key={p.memberId} onClick={() => onSelect(p.memberId)} aria-selected={on} data-guest-row={mark ? mark.kind : undefined} data-status={status ?? undefined} data-out={out ? 'true' : undefined}
        className={cn('cursor-pointer border-t border-rule transition-colors hover:bg-ink/[0.04]', (few || out) && 'opacity-55', on && 'bg-brand/[0.07]', firstGuest && idx > 0 && 'border-t-2 border-t-rule-strong')}>
        <td className={cn('sticky left-0 z-10 whitespace-nowrap py-1 pl-2.5 pr-2', on ? 'bg-raised' : 'bg-surface')}
          style={status ? { boxShadow: `inset 3px 0 0 ${STATUS_COLOR[status]}` } : undefined} title={status ? t(`playerStatus.${status}`) : undefined}>
          <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(p.memberId) }} className="block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
            <span className="flex items-baseline gap-1.5">
              {href
                ? <Link to={href} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink-hi hover:underline">{nameOf?.(p) ?? p.displayName}</Link>
                : <span className="font-semibold text-ink-hi">{nameOf?.(p) ?? p.displayName}</span>}
              <span className="text-[10px] text-ink-low">{t(`team.pool.board.role.${(p.role || '').toUpperCase()}`, { defaultValue: p.role })}</span>
              {mark && <GuestTag kind={mark.kind} />}
              {out && <span className="text-[10px] text-ink-low">· {t('team.lot20.outOfAverage')}</span>}
            </span>
          </button>
        </td>
        {weeklyOf && <td className="px-1 py-1">{few ? <span className="whitespace-nowrap text-[10px] text-ink-low">{t('team.collective.fewGames')}</span> : <TrendCell weeks={weeklyOf(p)} />}</td>}
        {cols.map((c) => cell(p, c))}
      </tr>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-rule bg-surface" data-collective-table>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wider text-ink-low">
            {spans.map((s, i) => <th key={i} colSpan={s} className={cn('px-1 pt-1.5 text-center font-medium', i === 0 && 'sticky left-0 z-20 bg-surface')}>{GROUPS[i] ? t(GROUPS[i]) : ''}</th>)}
          </tr>
          <tr className="border-b border-rule-strong">
            {sortBtn('name', t('team.statsTable.player'), undefined, false, 'text-left pl-2')}
            {weeklyOf && sortBtn('trend', t('team.collective.col.trend'))}
            {cols.map((c) => sortBtn(c.key, c.label, c.hint, !!c.keyCol))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p, i) => row(p, i, false))}
          {guests.map((p, i) => row(p, rows.length + i, i === 0))}
          {totals && (
            // The team total reads apart from the players (02/12): a raised surface tinted with the accent (opaque, so the
            // sticky first cell stays covered), a strong accent rule above, everything bold. Theme tokens only.
            <tr className={cn('border-t-2 border-t-brand font-bold', TEAM_ROW_BG)} data-team-row>
              <td className={cn('sticky left-0 z-10 whitespace-nowrap py-1.5 pl-2 pr-2', TEAM_ROW_BG)} title={t('team.collective.teamRowHint')}>
                {/* The text colour, not the accent: on the tinted row the accent falls under 3:1 on light palettes. */}
                <span className="text-ink-hi">{teamLabel ?? t('team.collective.teamRow')}</span>
              </td>
              {weeklyOf && <td />}
              {cols.map((c) => <td key={c.key} className="whitespace-nowrap px-1 py-1.5 text-right tabular-nums text-ink-hi">{c.team ? c.team(totals) : '—'}</td>)}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}

/** « meilleur de l'équipe / moins bon de l'équipe » chips for the table header. */
export function ExtremesLegend() {
  const { t } = useTranslation()
  const chip = (e: Extreme) => <span className="inline-block h-2.5 w-3.5 rounded-sm" style={{ backgroundColor: extremeTint(e) }} />
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-low" data-legend>
      <span className="flex items-center gap-1.5">{chip('best')}{t('team.collective.bestInTeam')}</span>
      <span className="flex items-center gap-1.5">{chip('worst')}{t('team.collective.worstInTeam')}</span>
      {/* The status bar of the name cell (DECISIONS 02/12). */}
      {(['starter', 'sub', 'trial'] as const).map((s) => (
        <span key={s} className="flex items-center gap-1.5"><span className="inline-block h-3 w-[3px] rounded-sm" style={{ backgroundColor: STATUS_COLOR[s] }} />{t(`playerStatus.${s}`)}</span>
      ))}
    </span>
  )
}

// ── Qui porte l'équipe ────────────────────────────────────────────────────────────────────────────────────────

export function CarryPanel({ members, bare }: { members: SynergyPlayerStats[]; /** Inside the lower panel: no frame, no title (the tab says it). */ bare?: boolean }) {
  const { t, i18n } = useTranslation()
  const rows = carryRows(members)
  const scale = carryScale(rows)
  if (rows.length === 0) return null
  const pos = (v: number) => `${Math.min(100, (v / scale) * 100)}%`
  const list = (xs: string[]) => { try { return new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(xs) } catch { return xs.join(', ') } }
  const givers = rows.filter((r) => r.givesBack).map((r) => r.name)
  const takers = rows.filter((r) => !r.givesBack).map((r) => r.name)
  return (
    <section className={cn('space-y-2', !bare && 'rounded-lg border border-rule bg-surface p-4')} data-carry>
      <div>
        {!bare && <h3 className="font-display text-lg font-bold text-ink-hi">{t('team.collective.carry.title')}</h3>}
        <p className="text-xs text-ink-low">{t('team.collective.carry.hint')}</p>
      </div>
      <div className="grid grid-cols-[minmax(70px,auto)_1fr_auto_auto_auto] items-center gap-x-3 gap-y-0 text-[11px]">
        <span />
        <span className="flex items-center gap-3 text-ink-low">{t('team.collective.carry.goldToDmg')}
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-ink-low" />% Gold</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand" />% Dmg</span>
        </span>
        <span className="text-ink-low">Eff.</span>
        <span className="text-ink-low">% Tank</span>
        <span className="text-ink-low">KP</span>
        {rows.map((r) => (
          <div key={r.memberId} className="contents">
            <span className="flex items-baseline gap-1.5 whitespace-nowrap border-t border-rule py-1">
              <span className="font-semibold text-ink-hi">{r.name}</span>
              <span className="text-[10px] text-ink-low">{t(`team.pool.board.role.${(r.role || '').toUpperCase()}`, { defaultValue: r.role })}</span>
            </span>
            <span className="flex items-center gap-3 border-t border-rule py-1">
              <span className="relative h-3 min-w-[120px] flex-1" role="img" aria-label={t('team.collective.carry.rowLabel', { gold: nf(r.goldPct, 1), dmg: nf(r.damagePct, 1) })}>
                <span className="absolute inset-x-0 top-1/2 h-px bg-rule" />
                <span className={cn('absolute top-1/2 h-[3px] -translate-y-1/2 rounded', r.givesBack ? 'bg-win' : 'bg-brand/60')}
                  style={{ left: pos(Math.min(r.goldPct, r.damagePct)), width: `${Math.abs(r.damagePct - r.goldPct) / scale * 100}%` }} />
                <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-low" style={{ left: pos(r.goldPct) }} />
                <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" style={{ left: pos(r.damagePct) }} />
              </span>
              <span className="w-[86px] text-right tabular-nums text-ink">{nf(r.goldPct, 1)} → <b className="text-ink-hi">{nf(r.damagePct, 1)} %</b></span>
            </span>
            <span className="border-t border-rule py-1 font-semibold tabular-nums text-ink-hi">{nf(r.damagePerGold, 1)}</span>
            <Bar value={r.tankPct} max={Math.max(35, ...rows.map((x) => x.tankPct))} label={`${nf(r.tankPct, 1)} %`} />
            <Bar value={r.kpPct} max={100} label={`${Math.round(r.kpPct)} %`} />
          </div>
        ))}
      </div>
      <p className="text-xs leading-snug text-ink">
        {givers.length > 0 && t('team.collective.carry.givers', { names: list(givers), count: givers.length })}
        {givers.length > 0 && takers.length > 0 && ' '}
        {takers.length > 0 && t('team.collective.carry.takers', { names: list(takers), count: takers.length })}
      </p>
    </section>
  )
}

function Bar({ value, max, label }: { value: number; max: number; label: string }) {
  return (
    <span className="flex items-center gap-1.5 border-t border-rule py-1">
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-rule"><span className="block h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></span>
      <span className="w-11 text-right tabular-nums text-ink">{label}</span>
    </span>
  )
}

// ── A player's detail (the Stats Flex card, with the references) ──────────────────────────────────────────────

function ChampRow({ c }: { c: SynergyPlayerStats['byChampion'][number] }) {
  const { t } = useTranslation()
  return (
    <li className="flex items-center gap-2 border-t border-rule py-1.5 text-xs">
      {/* DECISIONS 30/11: the icon alone (name as alt and tooltip); the row has its record and bar beside it. */}
      <span className="flex min-w-8 max-w-24 shrink-0 items-center truncate text-ink-hi"><ChampName id={c.championKey} size={24} /></span>
      <span className="w-14 tabular-nums text-ink">{t('team.collective.detail.record', { wins: c.wins, losses: c.games - c.wins })}</span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-rule"><span className="block h-full rounded-full bg-win" style={{ width: `${Math.min(100, c.winRate)}%` }} /></span>
      <span className="w-10 text-right font-semibold tabular-nums text-ink-hi">{Math.round(c.winRate)} %</span>
    </li>
  )
}

export function PlayerDetail({ p, extremes, weeks, totals, extra, bare }: { bare?: boolean; p: SynergyPlayerStats; extremes: PlayerExtremes | undefined; weeks: StatsWeek[] | undefined; totals: TeamTotals | null; /** The player's session sheets (decision 02/12). */ extra?: ReactNode }) {
  const { t } = useTranslation()
  const a = p.averages
  const few = p.gamesPlayed < FEW_GAMES
  const vsRef = (col: KeyColumn) => {
    const e = extremes?.[col]
    if (!e) return null
    return <span className={e === 'best' ? 'text-win' : 'text-grave'}>{t(`team.collective.${e}InTeam`)}</span>
  }
  const tiles: Array<{ label: string; value: string; sub?: ReactNode; ref?: ReactNode }> = [
    { label: 'KDA', value: nf(a.kda, 2), sub: `${nf(a.kills, 1)} / ${nf(a.deaths, 1)} / ${nf(a.assists, 1)}`, ref: vsRef('kda') },
    { label: t('team.stats.csPerMin', { defaultValue: 'CS/min' }), value: nf(a.csPerMin, 1), sub: t('team.collective.detail.perGame', { v: Math.round(a.cs) }), ref: vsRef('csPerMin') },
    { label: t('team.stats.goldPerMin', { defaultValue: 'Gold/min' }), value: String(Math.round(a.goldPerMin)), sub: t('team.collective.detail.perGame', { v: nf(Math.round(a.gold)) }), ref: vsRef('goldPerMin') },
    { label: t('team.collective.detail.dmgPerMin'), value: String(Math.round(a.damagePerMin)), sub: t('team.collective.detail.perGame', { v: fmtK(a.damage) }), ref: vsRef('damagePerMin') },
    { label: t('team.collective.detail.taken'), value: fmtK(a.damageTaken), sub: t('team.collective.detail.teamShare', { pct: nf(p.shares.damageTakenPct, 1) }) },
    { label: t('team.collective.detail.cc'), value: nf(a.ccTime, 0) },
    { label: 'Vision', value: nf(a.visionScore, 1), sub: t('team.collective.detail.wards', { wp: nf(a.wardsPlaced, 1), wk: nf(a.wardsKilled, 1), pink: nf(a.controlWards, 1) }), ref: vsRef('visionScore') },
    { label: 'KP', value: `${Math.round(p.shares.kpPct)} %`, ref: vsRef('kpPct') },
    { label: 'XP/min', value: String(Math.round(a.xpPerMin)) },
  ]
  const wr = weeklyWinRates(weeks)
  const first = wr.find((v) => v != null), last = [...wr].reverse().find((v) => v != null)
  const weeksWithGames = wr.filter((v) => v != null).length
  const weeklyWhy = !weeks ? t('team.collective.why.noWeekly') : few ? t('team.collective.why.fewGames', { min: FEW_GAMES }) : weeksWithGames < 2 ? t('team.collective.why.fewWeeks', { count: weeksWithGames }) : null
  return (
    <section className={cn('space-y-3', !bare && 'rounded-lg border border-rule bg-surface p-4')} data-player-detail>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={cn('font-display font-bold text-ink-hi', bare ? 'text-base' : 'text-lg')}>{p.displayName} · {t(`team.pool.board.role.${(p.role || '').toUpperCase()}`, { defaultValue: p.role })}</h3>
        <span className="text-xs text-ink-low">
          {Math.round(p.winRate)} % · {t('team.collective.detail.record', { wins: p.wins, losses: p.gamesPlayed - p.wins })} · {t('team.collective.detail.played', { n: p.gamesPlayed, total: totals?.games ?? p.gamesPlayed })}
        </span>
      </div>
      {few && <p className="text-xs text-ink-low">{t('team.collective.fewGamesLong', { min: FEW_GAMES })}</p>}
      <div className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-3', bare && 'lg:grid-cols-5 xl:grid-cols-9')}>
        {tiles.map((x) => (
          <div key={x.label} className="bg-surface px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wider text-ink-low">{x.label}</p>
            <p className="font-display text-lg font-bold leading-tight tabular-nums text-ink-hi">{x.value}</p>
            {x.sub && <p className="text-[10px] text-ink-low">{x.sub}</p>}
            {x.ref && <p className="text-[10px]">{x.ref}</p>}
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-ink-low">{t('team.collective.detail.byChampion')}</p>
          {p.byChampion.length === 0 ? <p className="mt-1 text-xs text-ink-low">{t('team.collective.why.noChampions')}</p> : (
            <ul>{[...p.byChampion].sort((x, y) => y.games - x.games).slice(0, 6).map((c) => <ChampRow key={c.championKey} c={c} />)}</ul>
          )}
        </div>
        {/* Always there (02/12: the same sections for every player); without a curve, one line says why. */}
        <div>
          <p className="text-xs text-ink-low">{t('team.collective.detail.weekly')}</p>
          {weeklyWhy ? <p className="mt-1 text-xs text-ink-low">{weeklyWhy}</p> : (
            <>
              <Sparkline values={wr} width={220} height={40} className="mt-2" label={t('team.collective.trendLabel', { from: Math.round(first ?? 0), to: Math.round(last ?? 0) })} />
              <p className="mt-1 text-[11px] text-ink-low">{t('team.collective.trendLabel', { from: Math.round(first ?? 0), to: Math.round(last ?? 0) })}</p>
            </>
          )}
        </div>
      </div>
      {extra}
    </section>
  )
}

// ── Phone: one card per player ────────────────────────────────────────────────────────────────────────────────

export function PlayerCards({ rows, markOf, weeklyOf, onSelect }: { rows: SynergyPlayerStats[]; markOf: (p: SynergyPlayerStats) => GuestMark | null; weeklyOf: ((p: SynergyPlayerStats) => StatsWeek[] | undefined) | null; onSelect: (id: string) => void }) {
  const { t } = useTranslation()
  return (
    <ul className="divide-y divide-rule" data-player-cards>
      {rows.map((p) => {
        const mark = markOf(p)
        const few = p.gamesPlayed < FEW_GAMES
        return (
          <li key={p.memberId}>
            <button type="button" onClick={() => onSelect(p.memberId)} className={cn('flex w-full items-center gap-3 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', few && 'opacity-60')}>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5"><span className="truncate font-semibold text-ink-hi">{p.displayName}</span>{mark && <GuestTag kind={mark.kind} />}</span>
                <span className="block text-[11px] text-ink-low">{t(`team.pool.board.role.${(p.role || '').toUpperCase()}`, { defaultValue: p.role })} · {t('team.collective.gamesCount', { count: p.gamesPlayed })}</span>
                <span className="mt-0.5 block text-xs text-ink">WR <b className="text-ink-hi">{Math.round(p.winRate)} %</b> · KDA <b className="text-ink-hi">{nf(p.averages.kda, 2)}</b> · Dmg/M <b className="text-ink-hi">{Math.round(p.averages.damagePerMin)}</b></span>
              </span>
              {!few && weeklyOf && <Sparkline values={weeklyWinRates(weeklyOf(p))} width={56} height={20} />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
