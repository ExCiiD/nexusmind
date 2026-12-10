/**
 * DashboardLayout — pure presentational component shared between the
 * active-team Dashboard tab and the Scouting tab. Takes a pre-computed
 * player list + match count and renders the dense stats table + the
 * 4 donut charts in the same visual layout.
 *
 * Keeping it presentation-only means the two callers can fetch from
 * different backends (compute-combined-stats vs compute-opponent-dashboard)
 * and own their own caching/refresh logic.
 */

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { SynergyPlayerStats } from '@/lib/ipc'
import { wrText } from '@/lib/winrate'
import { nf } from '@/lib/format'
import { Link } from 'react-router-dom'
import { membersThenGuests, type GuestMark } from '@/lib/guestMarkCore'
import { GuestTag, trialFileHref } from '@/components/team/GuestMark'

/** One colour per player (donut slices, KP bars): theme tokens derived per theme (B-2), readable on light themes. */
const PLAYER_COLORS = ['var(--series-gold)', 'var(--blue)', 'var(--win)', 'var(--series-rose)', 'var(--series-violet)', 'var(--series-orange)', 'var(--series-teal)', 'var(--series-cyan)']

interface Props {
  players: SynergyPlayerStats[]
  matchCount: number
  /** Custom label for the "Averages from N games" hint (e.g. "scouted games"). */
  basedOnLabel?: string
  /** Lot 12: the « Essai » / « Invité » mark of a player without an account (their rows come after the members). */
  markOf?: (p: SynergyPlayerStats) => GuestMark | null
}

export function DashboardLayout({ players, matchCount, basedOnLabel, markOf }: Props) {
  return (
    <div className="space-y-3">
      <StatsTable players={players} matchCount={matchCount} basedOnLabel={basedOnLabel} markOf={markOf} />
      {/* Layout audit 02/12 (and the rule of 02/12 on charts): the three share donuts became one table of bars, a row per
          player, the number always written; the KP bars beside it. The shares are the WHOLE team's (as in the table). */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <ShareBars players={players} />
        <KpBars players={players} />
      </div>
    </div>
  )
}

// Column groups (E17: readability pass). Short column labels are LoL stat
// abbreviations, kept as they are in every language; each column's tooltip
// is the i18n key team.statsTable.hint.<key>. Same 24 columns, same order as
// before — this only adds a labeled group header row above them (so
// "which cluster of stats am I looking at" doesn't require memorizing
// abbreviations) and a legend of what each abbreviation means. `span`
// must add up to the exact column count in each group below.
// `label` is an i18n key (team.statsTable.group.*), '' = no label.
const COLUMN_GROUPS: Array<{ label: string; span: number; cls?: string }> = [
  { label: '', span: 1 }, // player (sticky, no group label needed)
  { label: 'team.statsTable.group.record', span: 2 },
  { label: 'team.statsTable.group.combat', span: 4 },
  { label: 'team.statsTable.group.economy', span: 4 },
  { label: 'team.statsTable.group.impact', span: 9, cls: 'text-hextech-gold-bright/80' },
  { label: 'team.statsTable.group.vision', span: 4 },
]

const COLUMNS = [
  ['player', '', 'text-left pl-3', undefined],
  ['games', 'Games', 'text-right', 'Games played'],
  ['wr', 'WR%', 'text-right', 'Win rate'],
  ['k', 'K', 'text-right', 'Kills per game'],
  ['d', 'D', 'text-right', 'Deaths per game'],
  ['a', 'A', 'text-right', 'Assists per game'],
  ['kda', 'KDA', 'text-right text-hextech-gold-bright', '(Kills + Assists) / Deaths'],
  ['cs', 'CS', 'text-right', 'Creep score per game'],
  ['csm', 'CS/M', 'text-right', 'Creep score per minute'],
  ['gold', 'Gold', 'text-right', 'Gold earned per game'],
  ['gm', 'G/M', 'text-right', 'Gold per minute'],
  ['dmg', 'Dmg', 'text-right', 'Damage to champions per game'],
  ['dmgm', 'Dmg/M', 'text-right', 'Damage to champions per minute'],
  ['tank', 'Tank', 'text-right', 'Damage taken per game'],
  ['tankpct', '%Tank', 'text-right text-side', 'Share of the team\'s total damage taken'],
  ['kp', 'KP%', 'text-right text-win', 'Kill participation — share of the team\'s kills you got a kill or assist on'],
  ['goldpct', '%Gold', 'text-right text-series-gold', 'Share of the team\'s total gold'],
  ['dmgpct', '%Dmg', 'text-right text-series-rose', 'Share of the team\'s total damage to champions'],
  ['eff', 'Eff.', 'text-right', 'Damage per gold — higher = more cost-efficient'],
  ['xpm', 'XP/M', 'text-right', 'Experience per minute'],
  ['vs', 'VS', 'text-right', 'Vision score per game'],
  ['wp', 'WP', 'text-right', 'Wards placed per game'],
  ['wk', 'WK', 'text-right', 'Wards killed per game'],
  ['pink', 'Pink', 'text-right pr-3', 'Control wards bought per game'],
] as const

/** Exported for TeamSessionStatsTable.tsx (Phase 4, Planning rework) — the
 *  per-game team-vs-team stats table reuses this 24-column layout twice
 *  (our 5 rows, enemy 5 rows) instead of rebuilding it. */
export function StatsTable({ players: rows, matchCount, basedOnLabel, markOf, keepOrder }: {
  players: SynergyPlayerStats[]
  matchCount: number
  basedOnLabel?: string
  /** Lot 12 (v2/37 § 3-4): players without an account come after the members, under a rule, with their tag; a trial's
   *  name leads to their file. */
  markOf?: (p: SynergyPlayerStats) => GuestMark | null
  /** A game card: the side as given, already in lane order (no rule). Every other table is put in lane order. */
  keepOrder?: boolean
}) {
  const { t } = useTranslation()
  // Lane order, members then trials and guests (DECISIONS 02/12: « les tableaux doivent toujours être dans l'ordre »).
  const players = membersThenGuests(rows, (p) => !!markOf?.(p))
  const firstGuest = markOf && !keepOrder ? players.findIndex((p) => !!markOf(p)) : -1
  // 07/12 audit (Scouting at 1024: the table looked cut): while columns hide on the right, the edge fades.
  const scrollRef = useRef<HTMLDivElement>(null)
  const [moreRight, setMoreRight] = useState(false)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    const measure = () => setMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', measure); ro.disconnect() }
  }, [])
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 py-2 border-b border-hextech-border-dim flex items-center justify-between">
        <h3 className="text-sm font-bold text-hextech-text-bright">
          {t('team.dashboard.statsTable', { defaultValue: 'Player stats' })}
        </h3>
        <span className="text-xs text-hextech-text-dim italic">
          {basedOnLabel ?? t('team.dashboard.basedOn', { defaultValue: 'Averages from {{n}} games', n: matchCount })}
        </span>
      </div>
      {/* Horizontal scroll for the 24-column spreadsheet; the player column
          stays pinned (sticky left-0) so you never lose track of which row
          is whose while scrolling through the stat clusters. */}
      <div ref={scrollRef} className={cn('overflow-x-auto', moreRight && '[mask-image:linear-gradient(to_right,black_calc(100%_-_48px),transparent)]')} data-more-right={moreRight || undefined}>
        <table className="w-full text-xs border-separate border-spacing-0">
          <thead className="bg-hextech-dark/70 text-hextech-text-dim sticky top-0 z-20">
            {/* Group header row — purely organizational, tells you which
                cluster (Record/Combat/Economy/Impact/Vision) you're
                reading before you get lost in abbreviations below. */}
            <tr>
              {COLUMN_GROUPS.map((g, i) => (
                <th
                  key={i}
                  colSpan={g.span}
                  className={cn(
                    'px-1 py-1 text-xs font-bold uppercase text-center border-b border-hextech-border-dim/60',
                    i > 0 && 'border-l border-hextech-border-dim/40',
                    g.cls,
                  )}
                >
                  {g.label ? t(g.label) : ''}
                </th>
              ))}
            </tr>
            <tr>
              {COLUMNS.map(([k, label, cls], i) => (
                <th
                  key={k}
                  title={k === 'player' ? undefined : t(`team.statsTable.hint.${k}`)}
                  className={cn(
                    'px-1 py-1.5 font-semibold uppercase text-xs whitespace-nowrap',
                    cls,
                    k === 'player' && 'sticky left-0 z-10 bg-hextech-dark',
                    // Thin separators at the same boundaries as the group
                    // header above, so the grouping reads as one column
                    // block even without re-reading the header row.
                    isGroupStart(i) && i > 0 && 'border-l border-hextech-border-dim/40',
                  )}
                >
                  {k === 'player' ? t('team.statsTable.player') : label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-hextech-border-dim/40">
            {players.map((p, rowIdx) => {
              const a = p.averages
              const s = p.shares
              const zebra = rowIdx % 2 === 1 ? 'bg-white/[0.02]' : ''
              const mark = markOf?.(p) ?? null
              const href = trialFileHref(mark)
              return (
                <tr key={p.memberId} data-guest-row={mark ? mark.kind : undefined} className={cn('hover:bg-hextech-dark/30 transition-colors group', zebra, rowIdx === firstGuest && rowIdx > 0 && '[&>td]:border-t-2 [&>td]:border-t-rule-strong')}>
                  <td className={cn('px-1 py-1.5 pl-3 whitespace-nowrap sticky left-0 z-10 bg-hextech-dark group-hover:bg-hextech-elevated', zebra)}>
                    {href
                      ? <Link to={href} className="font-semibold text-hextech-text-bright hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{p.displayName}</Link>
                      : <span className="font-semibold text-hextech-text-bright">{p.displayName}</span>}
                    {mark && <GuestTag kind={mark.kind} className="ml-1.5 align-[1px]" />}
                    <span className="ml-1.5 text-xs text-hextech-text-dim">· {p.role}</span>
                  </td>
                  <td className="px-1 py-1.5 text-right tabular-nums border-l border-hextech-border-dim/30">{p.gamesPlayed}</td>
                  <td className={cn('px-1 py-1.5 text-right tabular-nums font-semibold', wrText(p.winRate, p.gamesPlayed))}>{p.winRate}%</td>
                  <td className="px-1 py-1.5 text-right tabular-nums border-l border-hextech-border-dim/30">{nf(a.kills, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(a.deaths, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(a.assists, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums font-semibold text-hextech-gold-bright">{nf(a.kda, 2)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums border-l border-hextech-border-dim/30">{Math.round(a.cs)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(a.csPerMin, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(Math.round(a.gold))}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{Math.round(a.goldPerMin)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums border-l border-hextech-border-dim/30">{formatK(a.damage)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{Math.round(a.damagePerMin)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{formatK(a.damageTaken)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums text-side">{nf(s.damageTakenPct, 1)}%</td>
                  <td className="px-1 py-1.5 text-right tabular-nums text-win font-semibold">{Math.round(s.kpPct)}%</td>
                  <td className="px-1 py-1.5 text-right tabular-nums text-series-gold">{nf(s.goldPct, 1)}%</td>
                  <td className="px-1 py-1.5 text-right tabular-nums text-series-rose font-semibold">{nf(s.damagePct, 1)}%</td>
                  <td className="px-1 py-1.5 text-right tabular-nums" title="Damage per gold — higher = more cost-efficient">
                    {nf(a.damagePerGold, 1)}
                  </td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{Math.round(a.xpPerMin)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums border-l border-hextech-border-dim/30">{nf(a.visionScore, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(a.wardsPlaced, 1)}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{nf(a.wardsKilled, 1)}</td>
                  <td className="px-1 py-1.5 pr-3 text-right tabular-nums">{nf(a.controlWards, 1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** True when column index `i` is the first column of a group (per
 *  COLUMN_GROUPS' spans) — used to draw the sub-header's separators at
 *  the same boundaries as the group header above it. */
function isGroupStart(i: number): boolean {
  let acc = 0
  for (const g of COLUMN_GROUPS) {
    if (i === acc) return true
    acc += g.span
  }
  return false
}

/** Damage dealt, damage taken and gold: each player's share of the team, a bar and its number (scale 0–50 %). */
function ShareBars({ players }: { players: SynergyPlayerStats[] }) {
  const { t } = useTranslation()
  const cols: Array<{ key: string; label: string; get: (p: SynergyPlayerStats) => number }> = [
    { key: 'dmg', label: t('team.dashboard.dmgShare', { defaultValue: 'Damage share' }), get: (p) => p.shares.damagePct },
    { key: 'taken', label: t('team.dashboard.dmgTakenShare', { defaultValue: 'Damage taken share' }), get: (p) => p.shares.damageTakenPct },
    { key: 'gold', label: t('team.dashboard.goldShare', { defaultValue: 'Gold share' }), get: (p) => p.shares.goldPct },
  ]
  return (
    <Card className="p-4">
      {players.length === 0 ? (
        <p className="py-8 text-center text-xs italic text-hextech-text-dim">{t('team.statsTable.noData')}</p>
      ) : (
        <table className="w-full text-xs">
          <thead><tr>
            <th className="pb-2 text-left font-semibold text-hextech-text-dim" />
            {cols.map((c) => <th key={c.key} className="pb-2 text-left font-bold text-hextech-text-bright">{c.label}</th>)}
          </tr></thead>
          <tbody>
            {players.map((p, i) => (
              <tr key={p.memberId ?? p.displayName} className="h-[30px] border-t border-hextech-border-dim/50">
                <td className="max-w-[9rem] truncate pr-3 text-hextech-text" title={p.displayName}>
                  <span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: PLAYER_COLORS[i % PLAYER_COLORS.length] }} />{p.displayName}
                </td>
                {cols.map((c) => {
                  const v = Math.max(0, c.get(p) || 0)
                  return (
                    <td key={c.key} className="pr-4">
                      <span className="flex items-center gap-2">
                        <span className="h-2 flex-1 rounded-full bg-hextech-bg"><span className="block h-2 rounded-full" style={{ width: `${Math.min(100, v * 2)}%`, backgroundColor: PLAYER_COLORS[i % PLAYER_COLORS.length] }} /></span>
                        <span className="w-11 text-right font-semibold tabular-nums text-hextech-text-bright">{nf(v, 1)} %</span>
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  )
}

function KpBars({ players }: { players: SynergyPlayerStats[] }) {
  const { t } = useTranslation()
  const rows = players
    .map((p, i) => ({ name: p.displayName, kp: Math.max(0, Math.min(100, p.shares.kpPct || 0)), color: PLAYER_COLORS[i % PLAYER_COLORS.length] }))
    .sort((a, b) => b.kp - a.kp)
  return (
    <Card className="p-4">
      <h3 className="text-sm font-bold text-hextech-text-bright">{t('team.dashboard.kpShare')}</h3>
      <p className="mb-3 text-[11px] text-hextech-text-dim">{t('team.dashboard.kpHint')}</p>
      {rows.length === 0 ? (
        <p className="text-xs text-hextech-text-dim italic text-center py-8">{t('team.statsTable.noData')}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.name} className="text-xs">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="truncate text-hextech-text" title={r.name}>{r.name}</span>
                <span className="font-semibold tabular-nums text-hextech-text-bright">{Math.round(r.kp)}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-hextech-bg">
                <div className="h-2.5 rounded-full" style={{ width: `${r.kp}%`, backgroundColor: r.color }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function formatK(n: number): string {
  if (n >= 1000) return `${nf((n / 1000), 1)}k`
  return Math.round(n).toString()
}

