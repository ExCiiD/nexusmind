/**
 * Lot 19 · Suivi équipe: the weekly curve of a tracked KPI (« Courbe KPI », DIRECTION « Lot 19 »). Pure, shared by the
 * desktop and the web. NO second computation: each week's games go through the very functions of the screens the KPI
 * comes from:
 *  - Stats collectives strip: collectiveStatsCore.teamKpis;
 *  - session sheets, team block: collectiveStatsCore.sessionSheets, divided as CollectiveSheets.tsx (perGameOf, pctOf);
 *  - a player's session sheet tiles: playerSessionStatsCore.buildPlayerSessionStats (PlayerSheet.tsx reads the same
 *    `base` averages and shares).
 * Weeks are calendar weeks (local Monday 00:00 → next Monday), the last one is the current week.
 */
import { sessionSheets, teamKpis, type CollectiveMember, type DatedMatch, type DatedSessionGame, type SheetTeamFigures, type TeamKpis } from './collectiveStatsCore'
import { buildPlayerSessionStats } from './playerSessionStatsCore'
import { pctOf, perGameOf } from './collectiveStatsView'
import type { RiotIdMember } from './teamSessionStatsCore'
import type { SynergyPlayerStats } from './synergyStats'
import { FOLLOWUP_KPI_CATALOG, type FollowupKpiDef, type FollowupKpiSeries } from './teamFollowup'

export interface KpiSeriesInputs {
  /** The team's roster as the Stats collectives read it. */
  members: readonly CollectiveMember[]
  /** The team's dated games (flex, scrim, tournament), as the Stats collectives build them. */
  matches: readonly DatedMatch[]
  /** The rule the Stats collectives apply (roster players needed on our side). */
  minTogether: number
  /** The group's team session games and the sheets' members (readSessionSheetGames). */
  sessions: { games: readonly DatedSessionGame[]; members: readonly RiotIdMember[] } | null
}

export interface TrackedKpiRef { id: string; kpiKey: string; source: 'collective' | 'sheet'; pinnedOn: string }

const COLLECTIVE: Record<string, (k: TeamKpis) => number | null> = {
  winRate: (k) => k.winRate,
  kda: (k) => k.kda,
  goldPerMin: (k) => k.goldPerMin,
  damagePerMin: (k) => k.damagePerMin,
  visionPerGame: (k) => k.visionPerGame,
}

const SHEET_TEAM: Record<string, (c: SheetTeamFigures) => number | null> = {
  goldLead10: (c) => c.goldLead.avgAt10,
  goldLead15: (c) => c.goldLead.avgAt15,
  goldLead20: (c) => c.goldLead.avgAt20,
  fightConversion: (c) => c.fightConversion.ratePct,
  firstBlood: (c) => pctOf(c.objectives.firsts.blood.us, c.objectives.firsts.blood.games),
  firstTower: (c) => pctOf(c.objectives.firsts.tower.us, c.objectives.firsts.tower.games),
  firstDragon: (c) => pctOf(c.objectives.firsts.dragon.us, c.objectives.firsts.dragon.games),
  firstHerald: (c) => pctOf(c.objectives.firsts.herald.us, c.objectives.firsts.herald.games),
  dragonsPerGame: (c) => perGameOf(c.objectives.dragons.ours, c.gamesCounted),
  grubsPerGame: (c) => perGameOf(c.objectives.grubs.ours, c.gamesCounted),
  heraldsPerGame: (c) => perGameOf(c.objectives.herald.ours, c.gamesCounted),
  baronsPerGame: (c) => perGameOf(c.objectives.baron.ours, c.gamesCounted),
  towersPerGame: (c) => perGameOf(c.objectives.towers.ours, c.gamesCounted),
}

const SHEET_PLAYER: Record<string, (b: SynergyPlayerStats) => number | null> = {
  'player.kda': (b) => b.averages.kda,
  'player.csPerMin': (b) => b.averages.csPerMin,
  'player.goldPerMin': (b) => b.averages.goldPerMin,
  'player.damagePerMin': (b) => b.averages.damagePerMin,
  'player.visionScore': (b) => b.averages.visionScore,
  'player.damageShare': (b) => b.shares.damagePct,
  'player.kp': (b) => b.shares.kpPct,
  'player.deaths': (b) => b.averages.deaths,
}

export const catalogEntry = (key: string, source: 'collective' | 'sheet'): FollowupKpiDef | undefined =>
  FOLLOWUP_KPI_CATALOG.find((d) => d.key === key && d.source === source)

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The local Monday 00:00 of the week holding `t`. */
export function mondayOf(t: number): Date {
  const d = new Date(t)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7))
  return day
}

export interface CalendarWeek { start: string; from: number; to: number }

/** `n` calendar weeks, oldest first, the last one holding `now`. */
export function calendarWeeks(now: number, n: number): CalendarWeek[] {
  const last = mondayOf(now)
  return Array.from({ length: n }, (_, i) => {
    const from = new Date(last.getFullYear(), last.getMonth(), last.getDate() - 7 * (n - 1 - i))
    const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7)
    return { start: localDate(from), from: from.getTime(), to: to.getTime() }
  })
}

/** The calendar week holding a YYYY-MM-DD day. */
export function weekOfDay(day: string): CalendarWeek {
  const [y, m, d] = day.split('-').map(Number)
  const from = mondayOf(new Date(y, m - 1, d).getTime())
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7)
  return { start: localDate(from), from: from.getTime(), to: to.getTime() }
}

const inWeek = (t: number | null, w: CalendarWeek) => t != null && t >= w.from && t < w.to

/**
 * One KPI's value over one week's games, with its screen's computation; null without a game or for an unknown key.
 * Each week is computed once per source (team KPIs, sheets, my sheet) and shared by every KPI read from it.
 */
export function makeWeekEvaluator(inputs: KpiSeriesInputs, myUserId: string | null = null) {
  const teamByWeek = new Map<string, TeamKpis>()
  const sheetsByWeek = new Map<string, SheetTeamFigures | null>()
  const meByWeek = new Map<string, SynergyPlayerStats | null>()
  const sessionGames = (w: CalendarWeek) => (inputs.sessions?.games ?? []).filter((g) => inWeek(g.playedAt, w))
  const teamOf = (w: CalendarWeek) => {
    let k = teamByWeek.get(w.start)
    if (!k) { k = teamKpis(inputs.members, inputs.matches.filter((m) => inWeek(m.playedAt, w)), inputs.minTogether); teamByWeek.set(w.start, k) }
    return k
  }
  const sheetsOf = (w: CalendarWeek) => {
    if (!sheetsByWeek.has(w.start)) {
      const games = inputs.sessions ? sessionGames(w) : []
      const team = games.length ? sessionSheets(games, inputs.sessions!.members, inputs.members)?.team ?? null : null
      sheetsByWeek.set(w.start, team && team.gamesCounted > 0 ? team : null)
    }
    return sheetsByWeek.get(w.start) ?? null
  }
  const meOf = (w: CalendarWeek) => {
    if (!meByWeek.has(w.start)) {
      const games = inputs.sessions && myUserId ? sessionGames(w) : []
      const ordered = [...games].sort((a, b) => (a.playedAt ?? 0) - (b.playedAt ?? 0)).map((g) => g.input)
      const me = ordered.length
        ? buildPlayerSessionStats(ordered, [...inputs.sessions!.members]).find((p) => p.source === 'team' && p.memberId === myUserId && p.gamesCounted > 0)
        : undefined
      meByWeek.set(w.start, me ? me.total.base : null)
    }
    return meByWeek.get(w.start) ?? null
  }
  return (key: string, source: 'collective' | 'sheet', w: CalendarWeek): number | null => {
    if (source === 'collective') {
      const pick = COLLECTIVE[key]
      if (!pick) return null
      const k = teamOf(w)
      return k.games > 0 ? pick(k) : null
    }
    const team = SHEET_TEAM[key]
    if (team) { const c = sheetsOf(w); return c ? team(c) : null }
    const player = SHEET_PLAYER[key]
    if (!player) return null
    const me = meOf(w)
    return me ? player(me) : null
  }
}

/** Every tracked KPI's weekly curve, its « point posé » week and value, and the signed-in player's own curves (all
 *  null when they play in no team session of those weeks, a staff member for instance). */
export function kpiWeekSeries(
  inputs: KpiSeriesInputs, kpis: readonly TrackedKpiRef[],
  opts: { now: number; weeks: number; myUserId: string | null },
): FollowupKpiSeries {
  const weeks = calendarWeeks(opts.now, opts.weeks)
  const value = makeWeekEvaluator(inputs, opts.myUserId)
  const byKpi: FollowupKpiSeries['byKpi'] = {}
  for (const k of kpis) {
    const weekly = weeks.map((w) => value(k.kpiKey, k.source, w))
    const pinned = weekOfDay(k.pinnedOn)
    const idx = weeks.findIndex((w) => w.start === pinned.start)
    byKpi[k.id] = { weekly, pointSetWeek: idx >= 0 ? idx : null, pinnedValue: idx >= 0 ? weekly[idx] : value(k.kpiKey, k.source, pinned) }
  }
  const mine: FollowupKpiSeries['mine'] = {}
  if (opts.myUserId) {
    for (const d of FOLLOWUP_KPI_CATALOG) if (d.scope === 'player') mine[d.key] = weeks.map((w) => value(d.key, 'sheet', w))
  }
  return { weekStarts: weeks.map((w) => w.start), byKpi, mine }
}
