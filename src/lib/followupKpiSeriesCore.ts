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
import { allGameSheets, recordsOfMatches, sessionSheets, teamKpis, type CollectiveMember, type DatedMatch, type DatedSessionGame, type SheetTeamFigures, type TeamKpis } from './collectiveStatsCore'
import { heatSetsBySide, heatZones, teamRecap, type TeamGameRecord, type TeamRecap } from './teamRecapCore'
import { deathsCard, prepCard } from './collectiveRecapCore'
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
  /**
   * 10/12: the Stats collectives shared filters (« min du roster », the rows unchecked, the role per player, the
   * unplanned sessions toggle); absent = every game as before.
   */
  filters?: { minTogether?: number; roles?: Record<string, string>; excluded?: readonly string[]; unplanned?: boolean }
}

export interface TrackedKpiRef { id: string; kpiKey: string; source: 'collective' | 'sheet'; pinnedOn: string }

const COLLECTIVE: Record<string, (k: TeamKpis) => number | null> = {
  winRate: (k) => k.winRate,
  kda: (k) => k.kda,
  goldPerMin: (k) => k.goldPerMin,
  damagePerMin: (k) => k.damagePerMin,
  visionPerGame: (k) => k.visionPerGame,
  deathsPerGame: (k) => k.perGame?.deaths ?? null,
  wardsPlaced: (k) => k.perGame?.wardsPlaced ?? null,
  wardsKilled: (k) => k.perGame?.wardsKilled ?? null,
}

/** 10/12: the Stats collectives v2 figures (Récap, Objectifs), over the week's games (teamRecapCore.teamRecap). */
const share = (r: TeamRecap, kind: string) => { const s = r.objectives.find((o) => o.kind === kind)?.share; return s == null ? null : s * 100 }
const RECAP: Record<string, (r: TeamRecap) => number | null> = {
  'recap.wrBlue': (r) => r.bySide.blue.winRate,
  'recap.wrRed': (r) => r.bySide.red.winRate,
  'recap.dragonShare': (r) => share(r, 'dragon'),
  'recap.grubsShare': (r) => share(r, 'grubs'),
  'recap.heraldShare': (r) => share(r, 'herald'),
  'recap.baronShare': (r) => share(r, 'baron'),
  'recap.towerShare': (r) => share(r, 'tower'),
  'recap.wrFirstDragon': (r) => r.firstDragon.taken.winRate,
  'recap.wrHerald': (r) => r.herald.taken.winRate,
  'recap.wrGrubs': (r) => r.grubs.taken.winRate,
  'recap.wrSoul': (r) => r.soul.taken.winRate,
  'recap.goldLead25': (r) => r.goldGap.all[25] ?? null,
  // « Efficacité baron / elder »: the same window as Objectifs › « Gold après un objectif majeur » (AFTER_MIN).
  'recap.baronEfficiency': (r) => r.afterBaron.gained,
  'recap.elderEfficiency': (r) => r.afterElder.gained,
  'recap.enemyJungleEarly': (r) => { const z = r.heat ? heatZones(r.heat.grid) : null; return z ? z.theirJungle * 100 : null },
  'recap.riverEarly': (r) => { const z = r.heat ? heatZones(r.heat.grid) : null; return z ? z.river * 100 : null },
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
  prepPct: (c) => prepCard(c)?.pct ?? null,
  isolatedDeaths: (c) => deathsCard(c)?.perGame ?? null,
  isolatedDeathsEarly: (c) => deathsCard(c)?.early ?? null,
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
  const recapByWeek = new Map<string, TeamRecap | null>()
  // 10/12: the shared filters pick the games once (records: our side, the role each roster player played).
  const records = recordsOfMatches(inputs.members, inputs.matches, inputs.filters ? { minTogether: inputs.minTogether, ...inputs.filters } : undefined)
  const unplannedOut = inputs.filters?.unplanned === false
  const matches = inputs.filters ? inputs.matches.filter((m) => records.has(m)) : inputs.matches
  const sessionGames = (w: CalendarWeek) => (inputs.sessions?.games ?? []).filter((g) => inWeek(g.playedAt, w) && !(unplannedOut && g.unplanned))
  const weekMatches = (w: CalendarWeek) => matches.filter((m) => inWeek(m.playedAt, w))
  const teamOf = (w: CalendarWeek) => {
    let k = teamByWeek.get(w.start)
    if (!k) { k = teamKpis(inputs.members, weekMatches(w), inputs.minTogether); teamByWeek.set(w.start, k) }
    return k
  }
  const recapOf = (w: CalendarWeek) => {
    if (!recapByWeek.has(w.start)) {
      const recs = weekMatches(w).map((m) => records.get(m)).filter((r): r is TeamGameRecord => !!r)
      recapByWeek.set(w.start, recs.length ? teamRecap(recs) : null)
    }
    return recapByWeek.get(w.start) ?? null
  }
  const sheetsOf = (w: CalendarWeek) => {
    if (!sheetsByWeek.has(w.start)) {
      // 10/12: over every game of the week with a timeline (Parties), else the week's team session games as before.
      const all = inputs.sessions ? allGameSheets(weekMatches(w), inputs.sessions.members, inputs.members)?.team ?? null : null
      const games = inputs.sessions && !(all && all.gamesCounted > 0) ? sessionGames(w) : []
      const team = all && all.gamesCounted > 0 ? all : games.length ? sessionSheets(games, inputs.sessions!.members, inputs.members)?.team ?? null : null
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
  /** 10/12: the heatmaps of some weeks' games (the carousel of « Cette semaine »). */
  const heatsOf = (ws: readonly CalendarWeek[]) => {
    const recs = ws.flatMap((w) => weekMatches(w)).map((m) => records.get(m)).filter((r): r is TeamGameRecord => !!r && r.hasTimeline)
    return heatSetsBySide(recs)
  }
  const value = (key: string, source: 'collective' | 'sheet', w: CalendarWeek): number | null => {
    if (source === 'collective') {
      const fromRecap = RECAP[key]
      if (fromRecap) { const r = recapOf(w); return r ? fromRecap(r) : null }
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
  return Object.assign(value, { heatsOf })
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
  // 10/12: every team KPI of the catalogue, for the picker's « valeur actuelle » before the coach follows it.
  const catalog: Record<string, Array<number | null>> = {}
  for (const d of FOLLOWUP_KPI_CATALOG) if (d.scope === 'team') catalog[d.key] = weeks.map((w) => value(d.key, d.source, w))
  const heats = { thisWeek: value.heatsOf(weeks.slice(-1)), before: value.heatsOf(weeks.slice(0, -1)) }
  return { weekStarts: weeks.map((w) => w.start), byKpi, mine, catalog, heats }
}

/** The current value of a weekly series: the mean of the last n weeks with a value (null without one). */
export function currentOf(weekly: ReadonlyArray<number | null>, n = 3): number | null {
  const vals = weekly.filter((v): v is number => v != null).slice(-n)
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

/** The trend of a weekly series: last week with a value minus the first one (null with fewer than two). */
export function trendOf(weekly: ReadonlyArray<number | null>): number | null {
  const vals = weekly.filter((v): v is number => v != null)
  return vals.length >= 2 ? vals[vals.length - 1] - vals[0] : null
}

/**
 * A sensible target from the current value, in the KPI's unit, so the coach never sets one blind: a % gains 5 pts
 * (lowers by 5 when lower is better, kept within 0..100), a gold figure 10 % (at least 100 gold, by 50), a gold lead
 * 150 gold or 25 % of it, a per-game or per-minute figure 10 % (by its decimals). Null without a current value.
 */
export function suggestTarget(def: Pick<FollowupKpiDef, 'format' | 'decimals' | 'better' | 'unit'>, current: number | null): number | null {
  if (current == null || !Number.isFinite(current)) return null
  const up = def.better === 'up'
  const round = (v: number, step: number) => Math.round(v / step) * step
  if (def.format === 'pct' || def.unit === 'pct') return Math.max(0, Math.min(100, Math.round(current + (up ? 5 : -5))))
  if (def.format === 'signed') return round(current + (up ? 1 : -1) * Math.max(150, Math.abs(current) * 0.25), 50)
  if (def.unit === 'gold') return round(current + (up ? 1 : -1) * Math.max(100, Math.abs(current) * 0.1), 50)
  const step = 10 ** -def.decimals
  const next = round(current * (up ? 1.1 : 0.9), step)
  // A small figure (0.4 per game) still moves by one step.
  return Number((next === round(current, step) ? next + (up ? step : -step) : next).toFixed(def.decimals))
}
