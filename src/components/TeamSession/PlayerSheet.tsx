import { useUrlParam } from '@/hooks/useUrlParam'
import { useMinWidth } from '@/hooks/useMinWidth'
import { championDisplayName } from '@/lib/championDisplay'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { PlayerStatsSheet, SheetGamePoint } from '@/lib/playerStatsSheetCore'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import { formatClock } from '@/lib/teamSessionHistoryView'
import { IsolationBlock, KeyValues, Section, VsTeamBlock, type IndivState, RadarBlock } from './PlayerIndivBlocks'
import { tabArrows } from '@/components/Recording/RecordSidePanel'
import { PlayerRulesCard } from './PlayerRulesCard'
import { EventsBlock, ExtrasBlock, HighlightsBlock, LaneDiffBlock, ObjectivesBlock } from './PlayerTimelineBlocks'
import type { Baseline30d, LaneSummary } from '@/lib/playerSessionStatsCore'
import { groupEvents, groupKills } from '@/lib/playerSheetView'
import type { PlayerSessionStats } from '@/pages/TeamSessions/historyContract'
import { nf } from '@/lib/format'

type Averages = SynergyPlayerStats['averages']
type Missing = PlayerStatsSheet['missing'][number]

const panel = 'min-w-0 rounded-lg border border-hextech-border-dim bg-hextech-dark/50 px-3.5 py-3'
/** Layout audit 02/12: the sheet in 4 tabs, each fitting 1440 × 900 without scrolling. */
export type SheetTab = 'laning' | 'combat' | 'objectives' | 'numbers' | 'print'
const SHEET_TABS: readonly SheetTab[] = ['laning', 'combat', 'objectives', 'numbers', 'print']
/** 03/12: under this width the Empreinte has its own tab beside « Chiffres » (no page scroll at 1024 × 768). */
const WIDE_SHEET_PX = 1280
const num = (v: number | null | undefined, d = 0) => (v == null || !Number.isFinite(v) ? '—' : nf(v, d))
const gname = (p: SheetGamePoint) => `G${p.index}`
const signedNum = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${nf(Math.abs(v), d)}`
const tone = (good: boolean | null) => (good == null ? 'text-hextech-text-dim' : good ? 'text-hextech-green' : 'text-hextech-red')
/** Better = higher, except for deaths. `null` when equal or unknown. */
const better = (diff: number | null, lowerIsBetter = false): boolean | null => (diff == null || diff === 0 ? null : lowerIsBetter ? diff < 0 : diff > 0)

interface TileDef {
  key: string
  label: string
  /** Hidden when the sheet's `missing` has it (solo). */
  needs?: Missing
  value: (a: Averages, s: SynergyPlayerStats) => number
  digits: number
  suffix?: string
  /** Footer: against the lane opponent, or against the team's mean. */
  vs?: 'lane' | 'team'
  lowerIsBetter?: boolean
  /** The same figure in the 30-day average (Baseline30d). */
  avg30?: keyof Baseline30d
}

/**
 * The player sheet body (docs/DESIGN_STATE.md § 24): state banners, the KPI tiles, the lane matchup and the
 * « game by game » / « this game » panel. Pure display of a PlayerStatsSheet (src/lib/playerStatsSheetCore.ts, team and solo):
 * nothing is recomputed, a null stays « — » and is never drawn as 0. The breadcrumb, header and game filter belong to the page.
 */
export function PlayerSheet({ sheet, name, role, teamPlayers, indiv, indivState, onExtract, extracting, onPickGame, onFetch, fetching, gameMatchIds }: {
  sheet: PlayerStatsSheet
  name: string
  role: string
  /** Team sessions: every player of the picked scope, for the « vs team » footers. Empty for solo. */
  teamPlayers: SynergyPlayerStats[]
  /** Timeline-based figures (isolation, gaps, radar…) of this player; null while unknown. */
  indiv: PlayerSessionStats | null
  indivState: IndivState
  /** Extracts the missing timelines (Riot calls), then reloads. */
  onExtract?: () => void
  extracting?: boolean
  onPickGame: (index: number) => void
  /** Offers to fetch the games whose match is not cached (team sessions). */
  onFetch?: () => void
  fetching?: boolean
  /** Team sessions: team game id → Riot match id (for the « Review » buttons). */
  gameMatchIds?: Record<string, string>
}) {
  const { t } = useTranslation()
  // Before any early return (rules of hooks): under 1280 px the Empreinte has its own tab.
  const wide = useMinWidth(WIDE_SHEET_PX)
  const single = sheet.gameIndex != null
  const line = sheet.line
  const hidden = (k?: Missing) => !!k && sheet.missing.includes(k)

  if (sheet.status === 'no-data' || sheet.status === 'unknown-game' || (sheet.status === 'ready' && !sheet.playerFound)) {
    const absent = single && sheet.status === 'ready'
    return (
      <div role="status" className={cn(panel, 'flex flex-wrap items-center justify-between gap-3')}>
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full border border-hextech-gold/60 font-mono text-hextech-gold">∅</span>
          <div>
            <p className="text-sm font-semibold text-hextech-text-bright">{absent ? t('playerSheet.absentGame', { name, n: sheet.gameIndex }) : t('playerSheet.emptyTitle', { name })}</p>
            <p className="text-xs text-hextech-text-dim">{sheet.source === 'solo' && indiv?.unavailableGames.length ? indiv.unavailableGames.map((u) => t(`playerSheet.unavail.${u.reason}`, { n: u.gameIndex })).join(' ') : t('playerSheet.emptyBody')}</p>
          </div>
        </div>
      </div>
    )
  }

  const notReady = sheet.series.filter((p) => p.status !== 'ready' && (!single || p.index === sheet.gameIndex))
  const fetchable = notReady.filter((p) => p.status === 'not-fetched')
  const games = (list: SheetGamePoint[]) => list.map(gname).join(', ')

  const enemy = sheet.duel?.enemy ?? null
  const others = teamPlayers
  const mean = (pick: (p: SynergyPlayerStats) => number) => (others.length ? others.reduce((n, p) => n + pick(p), 0) / others.length : null)
  const baseTiles: TileDef[] = [
    { key: 'kda', avg30: 'kda', label: t('playerSheet.kda'), value: (x) => x.kda, digits: 2, vs: 'team' },
    { key: 'cs', avg30: 'csPerMin', label: t('playerSheet.csMin'), value: (x) => x.csPerMin, digits: 1, vs: 'lane' },
    { key: 'gold', avg30: 'goldPerMin', label: t('playerSheet.goldMin'), needs: 'goldPerMin', value: (x) => x.goldPerMin, digits: 0, vs: 'lane' },
    { key: 'dmg', avg30: 'damagePerMin', label: t('playerSheet.dmgMin'), needs: 'damagePerMin', value: (x) => x.damagePerMin, digits: 0, vs: 'lane' },
    { key: 'vision', avg30: 'visionScore', label: t('playerSheet.vision'), value: (x) => x.visionScore, digits: 1, vs: 'lane' },
    { key: 'share', avg30: 'damagePct', label: t('playerSheet.dmgShare'), needs: 'shares', value: (_x, s) => s.shares.damagePct, digits: 0, suffix: ' %', vs: 'team' },
    { key: 'kp', avg30: 'kpPct', label: t('playerSheet.kp'), needs: 'shares', value: (_x, s) => s.shares.kpPct, digits: 0, suffix: ' %', vs: 'team' },
    // Solo sessions have no team to compare to: deaths per game stands in for the share / KP tiles.
    ...(sheet.partial ? [{ key: 'deaths', avg30: 'deaths', label: t(single ? 'playerSheet.deaths' : 'playerSheet.deathsPerGame'), value: (x: Averages) => x.deaths, digits: 1, lowerIsBetter: true } satisfies TileDef] : []),
  ]
  const TILES = baseTiles.filter((d) => !hidden(d.needs))

  const footer = (d: TileDef): { text: string; good: boolean | null } | null => {
    if (!line || !d.vs) return null
    const mine = d.value(line.averages, line)
    const ref = d.vs === 'lane' ? (enemy ? d.value(enemy.averages, enemy) : null) : mean((p) => d.value(p.averages, p))
    if (ref == null) return null
    const diff = mine - ref
    const isSupportVision = d.key === 'vision' && role === 'SUPPORT'
    const text = t(d.vs === 'lane' ? 'playerSheet.vsLane' : d.suffix ? 'playerSheet.vsTeamPts' : 'playerSheet.vsTeam', { v: signedNum(diff, d.digits) })
    return { text, good: isSupportVision ? null : better(Math.abs(diff) < 10 ** -(d.digits + 1) ? 0 : diff, d.lowerIsBetter) }
  }

  const avg30d = indiv?.avg30d ?? null
  const footer30 = (d: TileDef): { text: string; good: boolean | null } | null => {
    if (!line || !avg30d || !d.avg30) return null
    const ref = avg30d[d.avg30]
    if (typeof ref !== 'number') return null
    const mine = d.value(line.averages, line)
    const diff = mine - ref
    const text = t('playerSheet.vs30d', { v: signedNum(diff, d.digits) + (d.suffix ? ' pts' : '') })
    return { text, good: better(Math.abs(diff) < 10 ** -(d.digits + 1) ? 0 : diff, d.lowerIsBetter) }
  }
  const unavailable = sheet.source === 'solo' ? indiv?.unavailableGames ?? [] : []

  const ctx = { sheet, role, indiv, state: indivState, onExtract, extracting, gameMatchIds }
  const lane = single ? indiv?.games.find((x) => x.gameIndex === sheet.gameIndex)?.laneSummary ?? null : indiv?.total.laneSummary ?? null
  // Combat tab: the isolated kills go under the deaths or under the right column, whichever keeps the two columns closest
  // in height (the 15 % rule), counted in list rows: a card's header ≈ 2 rows, the isolation card ≈ 4.5, the duo ≈ 4.
  const g1 = single ? indiv?.games.find((x) => x.gameIndex === sheet.gameIndex) ?? null : null
  const dGroups = groupEvents((single ? g1?.deathEvents : indiv?.deathEvents) ?? null)
  const kGroups = groupKills((single ? g1?.killEvents : indiv?.killEvents) ?? null)
  const nDeaths = dGroups ? dGroups.early.length + dGroups.isolatedLate.length : 0
  const nKills = kGroups ? kGroups.isolated.length : 0
  const duo = role === 'ADC' || role === 'SUPPORT'
  const left = 3 + nDeaths, right = 4.5 + (duo ? 4 : 0)
  const killsLeft = Math.abs(left + 1.5 + nKills - right) < Math.abs(left - (right + 2.5 + nKills))
  // 03/12 (no page scroll): the « Stats indisponibles pour G3 » notice is a chip in the tab bar, its explanation in the tooltip.
  const partialDetail = notReady.length > 0
    ? [sheet.source === 'solo' ? unavailable.filter((u) => !single || u.gameIndex === sheet.gameIndex).map((u) => t(`playerSheet.unavail.${u.reason}`, { n: u.gameIndex })).join(' ') : fetchable.length > 0 ? t('playerSheet.notFetched') : notReady.some((p) => p.status === 'no-side') ? t('playerSheet.noSide') : t('playerSheet.notFound'), !single ? t('playerSheet.othersOk') : ''].filter(Boolean).join(' ')
    : ''
  const partialChip = notReady.length > 0 ? (
    <div role="status" className="flex items-center gap-2 self-center">
      <span title={partialDetail} aria-label={`${t('playerSheet.partialTitle', { games: games(notReady) })}. ${partialDetail}`}
        className="inline-flex h-6 items-center gap-1.5 rounded-full border border-hextech-gold/40 bg-hextech-gold/10 px-2.5 text-[12px] font-medium text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <AlertTriangle className="h-3 w-3 text-hextech-gold" aria-hidden />{t('playerSheet.partialTitle', { games: games(notReady) })}
      </span>
      {fetchable.length > 0 && onFetch && (
        <Button size="sm" variant="outline" className="h-6 px-2 text-[12px]" disabled={fetching} onClick={onFetch}>
          {fetching && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{t(fetching ? 'playerSheet.fetching' : 'playerSheet.fetch')}
        </Button>
      )}
    </div>
  ) : null
  return (
    <div className="space-y-3">

      {/* The figures band: 64 px, one row, the cells sized by their content. */}
      <div className="grid overflow-hidden rounded-lg border border-hextech-border-dim bg-hextech-dark/50 [grid-template-columns:repeat(auto-fit,minmax(128px,1fr))] max-xl:[grid-template-columns:repeat(auto-fit,minmax(92px,1fr))]" aria-label={t('playerSheet.title')} role="group">
        {TILES.map((d) => {
          const f = footer(d)
          const f30 = footer30(d)
          const main = f30 ?? f
          return (
            <div key={d.key} className="h-16 min-w-0 border-r border-hextech-border-dim px-3 py-1.5 last:border-r-0" title={[f30?.text, f?.text].filter(Boolean).join(' · ') || undefined}>
              <p className="truncate text-xs text-ink-low">{d.label}</p>
              <p className="font-condensed text-[22px] font-bold leading-6 tabular-nums text-ink-hi">{line ? `${num(d.value(line.averages, line), d.digits)}${d.suffix ?? ''}` : '—'}</p>
              <p className={cn('truncate text-[11px] tabular-nums', tone(main?.good ?? null))}>{main?.text ?? ''}</p>
            </div>
          )
        })}
      </div>

      <HighlightsBlock {...ctx} />

      <SheetTabs aside={partialChip} wide={wide}>
        {(tab) => (
          <div className="grid items-start gap-3 lg:grid-cols-12">
            {tab === 'laning' && (
              <>
                {!hidden('duel') && <div className="lg:col-span-5"><DuelPanel sheet={sheet} name={name} lane={lane} /></div>}
                <div className={cn('flex min-w-0 flex-col gap-3', hidden('duel') ? 'lg:col-span-12' : 'lg:col-span-7')}><LaneDiffBlock {...ctx} /></div>
              </>
            )}
            {tab === 'combat' && (
              <>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-7"><EventsBlock {...ctx} part="deaths" />{killsLeft && <EventsBlock {...ctx} part="kills" />}</div>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-5"><IsolationBlock {...ctx} cols={1} />{!killsLeft && <EventsBlock {...ctx} part="kills" />}<PlayerRulesCard {...ctx} part="duo" /></div>
              </>
            )}
            {tab === 'objectives' && (
              <>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-6"><ObjectivesBlock {...ctx} part="table" /><ObjectivesBlock {...ctx} part="events" /></div>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-6"><PlayerRulesCard {...ctx} part="prio" /><PlayerRulesCard {...ctx} part="crossmap" /></div>
              </>
            )}
            {/* Under 1280 px (03/12, no scroll at 1024 × 768): « Chiffres » holds the numbers (stats with the extras, or with
                this game), « Empreinte » the radar with what compares the player (team, game by game; one game: the extras). */}
            {tab === 'numbers' && !wide && (
              <>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-7"><UsualStats sheet={sheet} compact /></div>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-5">{single ? <ThisGamePanel sheet={sheet} indiv={indiv} /> : <ExtrasBlock {...ctx} />}</div>
              </>
            )}
            {tab === 'print' && !wide && (
              <>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-7"><RadarBlock {...ctx} compact={single} /></div>
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-5">
                  {single ? <ExtrasBlock {...ctx} /> : (
                    <>
                      {sheet.source !== 'solo' && <VsTeamBlock {...ctx} />}
                      <GameByGamePanel sheet={sheet} onPickGame={onPickGame} />
                    </>
                  )}
                </div>
              </>
            )}
            {(tab === 'numbers' || tab === 'print') && wide && (
              <>
                {/* 03/12: the Empreinte (10 axes in 3 sectors, LOCKED) sums the three categories up, beside the numbers. The blocks
                    are shared so the two columns end together in each view (no empty column, no page scroll at 1440 × 900):
                    a team session — stats, extras, vs team | Empreinte, game by game; one game — stats, this game | Empreinte
                    (compact), extras; a solo session — stats, extras | Empreinte (compact), game by game. */}
                {single ? (
                  <>
                    <div className="flex min-w-0 flex-col gap-3 lg:col-span-7"><UsualStats sheet={sheet} /><ThisGamePanel sheet={sheet} indiv={indiv} /></div>
                    <div className="flex min-w-0 flex-col gap-3 lg:col-span-5"><RadarBlock {...ctx} compact /><ExtrasBlock {...ctx} /></div>
                  </>
                ) : (
                  <>
                    <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
                      <UsualStats sheet={sheet} /><ExtrasBlock {...ctx} />
                      {sheet.source !== 'solo' && <VsTeamBlock {...ctx} />}
                    </div>
                    <div className="flex min-w-0 flex-col gap-3 lg:col-span-5">
                      {/* Compact beside a longer game list (a solo session, a trial's joined sessions: more than 3 games). */}
                      <RadarBlock {...ctx} compact={sheet.source === 'solo' || sheet.series.length > 3} />
                      <GameByGamePanel sheet={sheet} onPickGame={onPickGame} />
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </SheetTabs>
    </div>
  )
}

/** The 4 tabs (36 px, stuck at the top on scroll), in the URL (?tab=). */
function SheetTabs({ children, aside, wide }: { children: (tab: SheetTab) => React.ReactNode; aside?: React.ReactNode; wide: boolean }) {
  const { t } = useTranslation()
  const [tab, setTab] = useUrlParam<SheetTab>('tab', 'laning', SHEET_TABS)
  // « Empreinte » only under 1280 px (wide, it sits in « Chiffres »: a ?tab=print link then shows « Chiffres »).
  const tabs = wide ? SHEET_TABS.filter((x) => x !== 'print') : SHEET_TABS
  const shown: SheetTab = wide && tab === 'print' ? 'numbers' : tab
  return (
    <div>
      <div className="sticky top-0 z-10 mb-3 flex h-9 items-end gap-3 border-b border-rule bg-ground">
      <div role="tablist" aria-label={t('playerSheet.tabs.label')} className="flex h-9 items-end gap-1">
        {tabs.map((x) => (
          <button key={x} id={`sheet-tab-${x}`} type="button" role="tab" aria-selected={shown === x} aria-controls="sheet-tabpanel" tabIndex={shown === x ? 0 : -1} onClick={() => setTab(x)} onKeyDown={tabArrows(tabs, shown, setTab, 'sheet-tab-')}
            className={cn('-mb-px h-9 border-b-2 px-3 text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              shown === x ? 'border-[var(--series-gold)] font-semibold text-ink-hi' : 'border-transparent text-ink hover:text-ink-hi')}>
            {x === 'laning' ? t('playerSheet.tabs.laning') : x === 'combat' ? t('playerSheet.tabs.combat') : x === 'objectives' ? t('playerSheet.tabs.objectives') : x === 'numbers' ? t('playerSheet.tabs.numbers') : t('playerSheet.tabs.print')}
          </button>
        ))}
      </div>
      {aside && <div className="ml-auto flex h-9 items-center">{aside}</div>}
      </div>
      <div id="sheet-tabpanel" role="tabpanel" aria-labelledby={`sheet-tab-${shown}`}>{children(shown)}</div>
    </div>
  )
}

/* ── Lane matchup ── */

function DuelPanel({ sheet, name, lane }: { sheet: PlayerStatsSheet; name: string; lane: LaneSummary | null }) {
  const { t } = useTranslation()
  const duel = sheet.duel
  const us = duel?.our ?? sheet.line, them = duel?.enemy ?? null
  const unavailable = sheet.gameIndex != null && sheet.status !== 'ready'
  const pair = (a: number | null, b: number | null): [number | null, number | null] => [a, b]
  const rows: Array<{ key: string; label: string; pick: (p: SynergyPlayerStats) => number | null; d: number; lower?: boolean; pair?: [number | null, number | null] }> = [
    { key: 'kda', label: t('playerSheet.kda'), pick: (p) => p.averages.kda, d: 2 },
    { key: 'cs', label: t('playerSheet.csMin'), pick: (p) => p.averages.csPerMin, d: 1 },
    { key: 'gold', label: t('playerSheet.goldMin'), pick: (p) => p.averages.goldPerMin, d: 0 },
    { key: 'dmg', label: t('playerSheet.dmgMin'), pick: (p) => p.averages.damagePerMin, d: 0 },
    { key: 'deaths', label: t('playerSheet.deaths'), pick: (p) => p.averages.deaths, d: 1, lower: true },
    { key: 'vision', label: t('playerSheet.vision'), pick: (p) => p.averages.visionScore, d: 1 },
    // @15 from the timeline (or the lane report): both sides' absolute values, « — » when a side is unknown.
    ...(lane?.at15.opponent ? [
      { key: 'cs15', label: t('playerSheet.duelCs15'), pick: () => null, pair: pair(lane.at15.player.cs, lane.at15.opponent.cs), d: 0 },
      { key: 'gold15', label: t('playerSheet.duelGold15'), pick: () => null, pair: pair(lane.at15.player.gold, lane.at15.opponent.gold), d: 0 },
      { key: 'xp15', label: t('playerSheet.duelXp15'), pick: () => null, pair: pair(lane.at15.player.xp, lane.at15.opponent.xp), d: 0 },
    ] : []),
  ]
  const champ = them?.byChampion[0]?.championKey
  return (
    <Section title={them ? (them.displayName ? t('playerSheet.duelVs', { name: them.displayName }) : t('playerSheet.duelOpponents')) : t('playerSheet.duel')}
      detail={them ? [champ ? championDisplayName(champ) : null, them.role].filter(Boolean).join(' · ') : undefined}>
      {unavailable
        ? <p className="text-xs text-ink-low">{t('playerSheet.duelUnavailable', { n: sheet.gameIndex })}</p>
        : !them || !us
          ? <p className="text-xs text-ink-low">{t('playerSheet.duelNone')}</p>
          : (
            <table className="w-full text-[13px] text-ink">
              <thead className="t-colhead">
                <tr className="h-7">
                  <th scope="col" className="px-2 text-left font-semibold">{t('playerSheet.metric')}</th>
                  <th scope="col" className="px-2 text-right font-semibold text-hextech-gold">{name}</th>
                  <th scope="col" className="px-2 text-right font-semibold">{them.displayName || t('playerSheet.laneOpp')}</th>
                  <th scope="col" className="px-2 text-right font-semibold">{t('playerSheet.gap')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hextech-border-dim">
                {rows.map((r) => {
                  const mine = r.pair ? r.pair[0] : r.pick(us), theirs = r.pair ? r.pair[1] : r.pick(them)
                  const diff = mine == null || theirs == null ? null : mine - theirs
                  return (
                    <tr key={r.key} className="h-[30px]">
                      <th scope="row" className="px-2 text-left font-medium">{r.label}</th>
                      <td className="px-2 text-right font-semibold tabular-nums text-ink-hi">{num(mine, r.d)}</td>
                      <td className="px-2 text-right tabular-nums">{num(theirs, r.d)}</td>
                      <td className={cn('px-2 text-right tabular-nums', tone(diff == null ? null : better(Math.abs(diff) < 10 ** -(r.d + 1) ? 0 : diff, r.lower)))}>{diff == null ? '—' : signedNum(diff, r.d)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
    </Section>
  )
}

/* ── One game: facts ── */

function ThisGamePanel({ sheet, indiv }: { sheet: PlayerStatsSheet; indiv: PlayerSessionStats | null }) {
  const { t } = useTranslation()
  const p = sheet.series.find((x) => x.index === sheet.gameIndex)
  const g = indiv?.games.find((x) => x.gameIndex === sheet.gameIndex) ?? null
  const int = (v: number | null | undefined) => (v == null ? null : String(v))
  const pct = (v: number | null | undefined) => (v == null ? null : `${signedNum(v, 1)} %`)
  const items = [
    { key: 'champ', label: t('playerSheet.champion'), value: p?.championKey ? championDisplayName(p.championKey) : null },
    { key: 'result', label: t('playerSheet.result'), value: p?.win == null ? null : t(p.win ? 'teamSessions.winShort' : 'teamSessions.lossShort') },
    { key: 'duration', label: t('playerSheet.duration'), value: p?.durationSec ? formatClock(p.durationSec) ?? null : null },
    // Timeline figures: a field without timeline is « Sans donnée », never 0.
    { key: 'd14', label: t('playerSheet.deathsBefore14'), value: int(g?.deathsBefore14) },
    { key: 'iso', label: t('playerSheet.isolatedDeaths'), value: int(g?.isolatedDeathsAfter14) },
    { key: 'isoK', label: t('playerSheet.isolatedKills'), value: int(g?.isolatedKills) },
    { key: 'gold', label: t('playerSheet.goldVsTeam'), value: pct(g?.goldVsTeamAvgPct) },
    { key: 'xp', label: t('playerSheet.xpVsTeam'), value: pct(g?.xpVsTeamAvgPct) },
  ]
  return (
    <Section title={t('playerSheet.thisGameN', { n: sheet.gameIndex })}>
      <KeyValues cols={1} items={items} />
    </Section>
  )
}

/* ── Whole session: one bar per game ── */

type Metric = 'kda' | 'csPerMin' | 'damagePerMin'
const METRIC_KEYS: readonly Metric[] = ['kda', 'csPerMin', 'damagePerMin']
const METRICS: Array<{ key: Metric; label: string; d: number; needs?: Missing }> = [
  { key: 'kda', label: 'KDA', d: 1 }, { key: 'csPerMin', label: 'CS/min', d: 1 }, { key: 'damagePerMin', label: 'DMG/min', d: 0, needs: 'damagePerMin' },
]

function GameByGamePanel({ sheet, onPickGame }: { sheet: PlayerStatsSheet; onPickGame: (index: number) => void }) {
  const { t } = useTranslation()
  const [metric, setMetric] = useUrlParam<Metric>('metric', 'kda', METRIC_KEYS)
  const metrics = METRICS.filter((m) => !m.needs || !sheet.missing.includes(m.needs))
  const m = metrics.find((x) => x.key === metric) ?? metrics[0]
  const values = sheet.series.map((p) => p[m.key])
  const avg = sheet.averages ? sheet.averages[m.key] : null
  const played = sheet.series.filter((p) => p.played && p[m.key] != null)
  const best = played.length >= 2 ? played.reduce((a, p) => (p[m.key]! > a[m.key]! ? p : a)) : null
  const worst = played.length >= 2 ? played.reduce((a, p) => (p[m.key]! < a[m.key]! ? p : a)) : null
  const trend = played.length >= 2 ? played[played.length - 1][m.key]! - played[0][m.key]! : null
  return (
    <Section title={t('playerSheet.byGame')} right={(
      <div role="radiogroup" aria-label={t('playerSheet.metric')} className="inline-flex gap-1">
        {metrics.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={x.key === m.key} onClick={() => setMetric(x.key)}
            className={cn('rounded-full border px-2.5 py-0.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', x.key === m.key ? 'border-hextech-gold text-hextech-gold' : 'border-hextech-border-dim text-ink hover:text-ink-hi')}>{x.label}</button>
        ))}
      </div>
    )}>
      <p className="sr-only">{t('playerSheet.chartSummary', { metric: m.label, values: values.map((v) => num(v, m.d)).join(', '), avg: num(avg, m.d), count: sheet.gamesCounted })}</p>
      <ul className={cn(sheet.series.length > 2 ? 'grid grid-cols-2 gap-x-5 [&>li]:border-b [&>li]:border-hextech-border-dim/60' : 'divide-y divide-hextech-border-dim/60')}>
        {sheet.series.map((p, i) => {
          const v = values[i]
          const label = `${gname(p)}${p.championKey ? ` · ${championDisplayName(p.championKey)}` : ''}${p.win == null ? '' : ` · ${t(p.win ? 'teamSessions.winShort' : 'teamSessions.lossShort')}`}`
          return (
            <li key={p.gameId}>
              <button type="button" onClick={() => onPickGame(p.index)} aria-label={t('playerSheet.pickGame', { n: p.index })}
                className="flex min-h-7 w-full items-center justify-between gap-3 py-1 text-left text-[13px] hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                <span className="text-ink">{label}</span>
                <span className={cn('font-semibold tabular-nums', v == null ? 'text-ink-low' : 'text-ink-hi')}>{v == null ? t('playerSheet.statsMissing') : `${m.label} ${num(v, m.d)}`}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {best && worst && trend != null
        ? <p className="text-xs text-ink-low">{t('playerSheet.bestWorstLine', { best: `${gname(best)} (${num(best[m.key], m.d)})`, worst: `${gname(worst)} (${num(worst[m.key], m.d)})`, trend: `${trend > 0 ? '+' : trend < 0 ? '−' : '±'}${nf(Math.abs(trend), m.d)}`, metric: m.label })}</p>
        : avg != null && <p className="text-xs text-ink-low">{t('playerSheet.avg', { v: num(avg, m.d), count: sheet.gamesCounted })}</p>}
    </Section>
  )
}

/* ── Usual stats (the team-stats columns, for one player) ── */

function UsualStats({ sheet, compact = false }: { sheet: PlayerStatsSheet; compact?: boolean }) {
  const { t } = useTranslation()
  // 03/12: under 1280 px, the short labels (« Wards P/D/C »…), one line per stat.
  const s = (long: string, short: string) => (compact ? short : long)
  const line = sheet.line
  const hidden = (k: Missing) => sheet.missing.includes(k)
  if (!line) return null
  const a = line.averages
  const kfmt = (n: number) => (Math.abs(n) >= 1000 ? `${nf((n / 1000), 1)}k` : String(Math.round(n)))
  const items: Array<[string, string, Missing?]> = [
    [t('teamSessions.detail.indiv.kda'), num(a.kda, 2)], ['K / D / A', `${num(a.kills, 1)} / ${num(a.deaths, 1)} / ${num(a.assists, 1)}`],
    [t('teamSessions.detail.indiv.csMin'), num(a.csPerMin, 1)], ['CS', num(a.cs)],
    [t('teamSessions.detail.indiv.goldMin'), num(a.goldPerMin), 'goldPerMin'], [t('playerSheet.gold'), kfmt(a.gold), 'gold'],
    [t('teamSessions.detail.indiv.damage'), kfmt(a.damage), 'damage'], [t('teamSessions.detail.indiv.dmgMin'), num(a.damagePerMin), 'damagePerMin'],
    [s(t('teamSessions.detail.indiv.dmgShare'), t('playerSheet.short.dmgShare')), `${num(line.shares.damagePct)} %`, 'shares'], [s(t('teamSessions.detail.indiv.dmgPerGold'), t('playerSheet.short.dmgPerGold')), num(a.damagePerGold, 2), 'damagePerGold'],
    [t('teamSessions.detail.indiv.vision'), num(a.visionScore, 1)], [s(t('playerSheet.wards'), t('playerSheet.short.wards')), `${num(a.wardsPlaced, 1)} / ${num(a.wardsKilled, 1)} / ${num(a.controlWards, 1)}`, 'wardsPlaced'],
    [t('teamSessions.detail.indiv.kp'), `${num(line.shares.kpPct)} %`, 'shares'], [s(t('teamSessions.detail.indiv.taken'), t('playerSheet.short.taken')), kfmt(a.damageTaken), 'damageTaken'],
    [t('teamSessions.detail.indiv.cc'), num(a.ccTime, 1), 'ccTime'], [t('playerSheet.xpMin'), num(a.xpPerMin), 'xpPerMin'],
  ]
  return (
    <Section title={t('teamSessions.detail.indiv.usual')} detail={sheet.gamesCounted > 1 ? t('playerSheet.perGameAvg', { count: sheet.gamesCounted }) : undefined}>
      <KeyValues dense={compact} cols={compact ? 2 : 3} items={items.filter(([, , need]) => !need || !hidden(need)).map(([k, v]) => ({ key: k, label: k, value: v.includes('—') && !/\d/.test(v) ? null : v }))} />
    </Section>
  )
}
