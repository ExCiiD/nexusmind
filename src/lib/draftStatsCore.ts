/**
 * Drafter lot 9 (11/12, docs/notes/SPEC_DRAFTER_11-12.md § 6.6): « Draft Sim › Stats ». Pure (no React, no IO), shared by
 * the desktop and the web, in the manner of collectiveStatsCore: the draft log's entries in, the six stat groups out.
 *
 * Every figure is seen from OUR side (`side` is our side, `ourPicks` / `theirPicks` follow). Rules of the spec:
 *  - filters are the Stats collectives ones (period on playedAt, source with 'manual' counted in « toutes », minimum of
 *    roster players) plus an opponent; a row without `rosterCount` is KEPT and flagged « roster inconnu »;
 *  - flex games are left out of stats 1 to 3 (the opponents' bans do not aim at our team in flex), even with source 'all';
 *  - a game with `win` null counts in the frequencies, never in a winrate;
 *  - a winrate needs 5 decided games ('none' below: the caller shows the count and a dash), 5-9 is 'indicative' (greyed),
 *    10 and more 'normal'; every percentage carries its count (`Rate`).
 * Fearless: the log has no field saying a game was played with fearless rules (series options are not stored), so no
 * « dont N games en fearless » is computed; nothing is guessed.
 */
import type { DraftLogEntry } from './analyst'
import { periodWindows, type CollectivePeriod, type CollectiveSource } from './collectiveStatsCore'

export type DraftStatsPeriod = CollectivePeriod
export type DraftStatsSource = CollectiveSource

export interface DraftStatsFilters {
  period: DraftStatsPeriod
  source: DraftStatsSource
  /** « Au moins X joueurs du roster » (2-5, default 3). */
  minRoster: number
  /** `opponentKey` of the opponent, null = every opponent. */
  opponentKey: string | null
}

export const DEFAULT_DRAFT_STATS_FILTERS: DraftStatsFilters = { period: '30d', source: 'all', minRoster: 3, opponentKey: null }

/** Winrate thresholds (spec): under 5 decided games no winrate, 5-9 indicative, 10+ normal. */
export const WINRATE_MIN_GAMES = 5
export const WINRATE_SOLID_GAMES = 10
/** Stat 2: a champion of ours counts once picked this many times. */
export const OUR_PICK_MIN = 3
/** Stat 4: a champion enters the table from this many games; the others go to the « peu de games » fold. */
export const HURTFUL_MIN_GAMES = 5

export type SampleLevel = 'none' | 'indicative' | 'normal'
export const sampleLevel = (decided: number): SampleLevel => (decided < WINRATE_MIN_GAMES ? 'none' : decided < WINRATE_SOLID_GAMES ? 'indicative' : 'normal')

/** « 3 / 7 »: a percentage always carries its count. `pct` is 0-1, null when the base is empty. */
export interface Rate { n: number; of: number; pct: number | null }
const rate = (n: number, of: number): Rate => ({ n, of, pct: of > 0 ? n / of : null })

/** Our results over a set of games. `winRate` (0-1) is null under the 5-decided-games threshold. */
export interface WinCell { games: number; decided: number; wins: number; winRate: number | null; level: SampleLevel }
export function winCell(games: number, decided: number, wins: number): WinCell {
  const level = sampleLevel(decided)
  return { games, decided, wins, winRate: level === 'none' ? null : wins / decided, level }
}

// ── Filtering ────────────────────────────────────────────────────────────────

export interface FilteredDrafts {
  entries: DraftLogEntry[]
  /** Kept rows whose `rosterCount` is null (flagged « roster inconnu »). */
  rosterUnknown: number
}

const timeOf = (e: DraftLogEntry): number => { const t = Date.parse(e.playedAt); return Number.isFinite(t) ? t : NaN }

export function filterDraftEntries(entries: readonly DraftLogEntry[], f: DraftStatsFilters, now: number = Date.now()): FilteredDrafts {
  const { window } = periodWindows(f.period, now)
  const out: DraftLogEntry[] = []
  let rosterUnknown = 0
  for (const e of entries) {
    const at = timeOf(e)
    if (!(at >= window.from && at < window.to)) continue
    if (f.source !== 'all' && e.source !== f.source) continue
    if (f.opponentKey && e.opponentKey !== f.opponentKey) continue
    if (e.rosterCount == null) rosterUnknown++
    else if (e.rosterCount < f.minRoster) continue
    out.push(e)
  }
  return { entries: out, rosterUnknown }
}

// ── Ban order (phase split) ──────────────────────────────────────────────────

/** Bans 1-3 are phase 1, bans 4-5 phase 2. */
export type BanPhase = 1 | 2
export const phaseOfBanIndex = (i: number): BanPhase => (i < 3 ? 1 : 2)

interface OrderedBan { champion: string; phase: BanPhase | null }

/** The steps of an `actions` payload: the bare array, or an object holding it under `steps` / `actions`. Never throws. */
function actionSteps(actions: unknown): Array<Record<string, unknown>> | null {
  const arr = Array.isArray(actions) ? actions
    : actions && typeof actions === 'object' && Array.isArray((actions as { steps?: unknown }).steps) ? (actions as { steps: unknown[] }).steps
    : actions && typeof actions === 'object' && Array.isArray((actions as { actions?: unknown }).actions) ? (actions as { actions: unknown[] }).actions
    : null
  return arr ? arr.filter((s): s is Record<string, unknown> => !!s && typeof s === 'object') : null
}

/**
 * One team's bans of a game with their phase. The order is known when `actions` is present (its ban steps, in step
 * order) or when `pickOrder` is typed and that team's 5 bans are complete (the log lists them in order). Otherwise the
 * phase is null (the ban still counts, without a phase).
 */
export function orderedBans(e: DraftLogEntry, team: 'us' | 'them'): OrderedBan[] {
  const list = (team === 'us' ? e.ourBans : e.theirBans) ?? []
  const steps = actionSteps(e.actions)
  if (steps && steps.some((s) => s.kind === 'ban')) {
    const mine = steps.filter((s) => s.kind === 'ban' && s.team === team).sort((x, y) => Number(x.step ?? 0) - Number(y.step ?? 0))
    // an empty step (no ban) still takes its place in the order
    return mine.flatMap((s, i) => (typeof s.champion === 'string' && s.champion ? [{ champion: s.champion, phase: phaseOfBanIndex(i) as BanPhase | null }] : []))
  }
  const complete = list.length === 5 && !!e.pickOrder && e.pickOrder.length > 0
  return list.map((champion, i) => ({ champion, phase: complete ? phaseOfBanIndex(i) : null }))
}

// ── Stats ────────────────────────────────────────────────────────────────────

export interface BanRow { champion: string; count: number; rate: Rate }
export interface OurBanRateRow { champion: string; picked: number; banned: number; rate: Rate }
export interface SideBanRow { champion: string; count: number; phase1: number; phase2: number; phaseUnknown: number }
export interface SideBans { games: number; ours: SideBanRow[]; theirs: SideBanRow[] }
export interface HurtfulRow { champion: string; games: number; cell: WinCell; /** winrate minus our global winrate, 0-1; null when no winrate. */ delta: number | null }
export interface PickedAgainstRow { champion: string; count: number; rate: Rate; cell: WinCell }
export interface OurPickRow { champion: string; games: number; rate: Rate; cell: WinCell }
export interface LaneRow { champion: string; count: number }

export interface DraftStats {
  /** Games after filters (flex included when the source allows). */
  games: number
  decided: number
  rosterUnknown: number
  /** Flex games left out of stats 1-3 (0 = no note needed). */
  flexExcluded: number
  /** Our global winrate under the same filters. */
  global: WinCell
  /** 1. Bans against us, in % of the games whose opposing bans are known. */
  bansAgainstUs: { basis: number; rows: BanRow[] }
  /** 2. For our champions picked >= 3 times, the share of games the opponent banned them. */
  banRateOfOurPicks: OurBanRateRow[]
  /** 3. Bans by our side, with the phase split when the order is known. */
  bansBySide: { blue: SideBans; red: SideBans }
  /** 4. Opposing picks that hurt most: >= 5 games in `table` (winrate asc, then games desc), the rest in `fold`. */
  hurtfulPicks: { table: HurtfulRow[]; fold: HurtfulRow[] }
  /** 5. Most picked against us. */
  mostPickedAgainst: { basis: number; rows: PickedAgainstRow[] }
  /** 6. And also. */
  bySide: { blue: WinCell; red: WinCell }
  ourMostPlayed: { basis: number; rows: OurPickRow[] }
  ourMostBanned: { basis: number; rows: BanRow[] }
  theirPicksByLane: Record<'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT', LaneRow[]>
}

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
const hasBans = (b: string[] | null): b is string[] => !!b && b.length > 0
const byCountThenName = <T extends { count: number; champion: string }>(a: T, b: T) => b.count - a.count || a.champion.localeCompare(b.champion)

function cellOf(list: readonly DraftLogEntry[]): WinCell {
  let decided = 0, wins = 0
  for (const e of list) if (e.win != null) { decided++; if (e.win) wins++ }
  return winCell(list.length, decided, wins)
}

/** A champion once per game (a duplicate in a list never counts twice). */
const uniq = (names: readonly string[]) => [...new Set(names)]

export function computeDraftStats(entries: readonly DraftLogEntry[], meta: { rosterUnknown?: number } = {}): DraftStats {
  const global = cellOf(entries)
  const banEntries = entries.filter((e) => e.source !== 'flex')

  // 1. bans against us
  const theirKnown = banEntries.filter((e) => hasBans(e.theirBans))
  const against = new Map<string, number>()
  for (const e of theirKnown) for (const c of uniq(e.theirBans!)) against.set(c, (against.get(c) ?? 0) + 1)
  const bansAgainstUs = {
    basis: theirKnown.length,
    rows: [...against].map(([champion, count]) => ({ champion, count, rate: rate(count, theirKnown.length) })).sort(byCountThenName),
  }

  // 2. ban rate of our champions (games with known opposing bans, flex excluded)
  const picked = new Map<string, { picked: number; banned: number }>()
  for (const e of theirKnown) {
    const theirs = new Set(e.theirBans)
    for (const c of uniq(e.ourPicks.map((p) => p.champion))) {
      const r = picked.get(c) ?? { picked: 0, banned: 0 }
      r.picked++
      if (theirs.has(c)) r.banned++
      picked.set(c, r)
    }
  }
  const banRateOfOurPicks = [...picked].filter(([, r]) => r.picked >= OUR_PICK_MIN)
    .map(([champion, r]) => ({ champion, picked: r.picked, banned: r.banned, rate: rate(r.banned, r.picked) }))
    .sort((a, b) => (b.rate.pct ?? 0) - (a.rate.pct ?? 0) || b.picked - a.picked || a.champion.localeCompare(b.champion))

  // 3. bans by side, with phases
  const sideBans = (side: 'blue' | 'red'): SideBans => {
    const list = banEntries.filter((e) => e.side === side)
    const tally = (team: 'us' | 'them'): SideBanRow[] => {
      const m = new Map<string, SideBanRow>()
      for (const e of list) {
        const seen = new Set<string>()
        for (const b of orderedBans(e, team)) {
          if (seen.has(b.champion)) continue
          seen.add(b.champion)
          const r = m.get(b.champion) ?? { champion: b.champion, count: 0, phase1: 0, phase2: 0, phaseUnknown: 0 }
          r.count++
          if (b.phase === 1) r.phase1++; else if (b.phase === 2) r.phase2++; else r.phaseUnknown++
          m.set(b.champion, r)
        }
      }
      return [...m.values()].sort(byCountThenName)
    }
    return { games: list.length, ours: tally('us'), theirs: tally('them') }
  }

  // 4. picks that hurt most
  const againstMap = new Map<string, DraftLogEntry[]>()
  for (const e of entries) for (const c of uniq(e.theirPicks.map((p) => p.champion))) {
    const l = againstMap.get(c) ?? []
    l.push(e)
    againstMap.set(c, l)
  }
  const hurtful: HurtfulRow[] = [...againstMap].map(([champion, list]) => {
    const cell = cellOf(list)
    return { champion, games: list.length, cell, delta: cell.winRate != null && global.winRate != null ? cell.winRate - global.winRate : null }
  })
  const cmpHurt = (a: HurtfulRow, b: HurtfulRow) => {
    const wa = a.cell.winRate, wb = b.cell.winRate
    if (wa != null && wb != null && wa !== wb) return wa - wb
    if ((wa == null) !== (wb == null)) return wa == null ? 1 : -1
    return b.games - a.games || a.champion.localeCompare(b.champion)
  }
  const hurtfulPicks = {
    table: hurtful.filter((r) => r.games >= HURTFUL_MIN_GAMES).sort(cmpHurt),
    fold: hurtful.filter((r) => r.games < HURTFUL_MIN_GAMES).sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion)),
  }

  // 5. most picked against us
  const withTheirPicks = entries.filter((e) => e.theirPicks.length > 0)
  const mostPickedAgainst = {
    basis: withTheirPicks.length,
    rows: [...againstMap].map(([champion, list]) => ({ champion, count: list.length, rate: rate(list.length, withTheirPicks.length), cell: cellOf(list) })).sort(byCountThenName),
  }

  // 6. and also
  const ourMap = new Map<string, DraftLogEntry[]>()
  for (const e of entries) for (const c of uniq(e.ourPicks.map((p) => p.champion))) {
    const l = ourMap.get(c) ?? []
    l.push(e)
    ourMap.set(c, l)
  }
  const withOurPicks = entries.filter((e) => e.ourPicks.length > 0)
  const ourMostPlayed = {
    basis: withOurPicks.length,
    rows: [...ourMap].map(([champion, list]) => ({ champion, games: list.length, rate: rate(list.length, withOurPicks.length), cell: cellOf(list) }))
      .sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion)),
  }
  const ourKnown = entries.filter((e) => hasBans(e.ourBans))
  const ours = new Map<string, number>()
  for (const e of ourKnown) for (const c of uniq(e.ourBans!)) ours.set(c, (ours.get(c) ?? 0) + 1)
  const ourMostBanned = {
    basis: ourKnown.length,
    rows: [...ours].map(([champion, count]) => ({ champion, count, rate: rate(count, ourKnown.length) })).sort(byCountThenName),
  }
  const lanes = Object.fromEntries(LANES.map((l) => [l, new Map<string, number>()])) as Record<(typeof LANES)[number], Map<string, number>>
  for (const e of entries) for (const p of e.theirPicks) if (p.role && lanes[p.role as (typeof LANES)[number]]) {
    const m = lanes[p.role as (typeof LANES)[number]]
    m.set(p.champion, (m.get(p.champion) ?? 0) + 1)
  }
  const theirPicksByLane = Object.fromEntries(LANES.map((l) => [l, [...lanes[l]].map(([champion, count]) => ({ champion, count })).sort(byCountThenName)])) as DraftStats['theirPicksByLane']

  return {
    games: entries.length,
    decided: global.decided,
    rosterUnknown: meta.rosterUnknown ?? entries.filter((e) => e.rosterCount == null).length,
    flexExcluded: entries.length - banEntries.length,
    global,
    bansAgainstUs, banRateOfOurPicks,
    bansBySide: { blue: sideBans('blue'), red: sideBans('red') },
    hurtfulPicks, mostPickedAgainst,
    bySide: { blue: cellOf(entries.filter((e) => e.side === 'blue')), red: cellOf(entries.filter((e) => e.side === 'red')) },
    ourMostPlayed, ourMostBanned, theirPicksByLane,
  }
}

/** Filters then computes: what the screen calls. */
export function draftStats(entries: readonly DraftLogEntry[], f: DraftStatsFilters, now: number = Date.now()): DraftStats {
  const { entries: kept, rosterUnknown } = filterDraftEntries(entries, f, now)
  return computeDraftStats(kept, { rosterUnknown })
}

/** The opponents present in the log (key → name), for the opponent select, sorted by name. */
export function draftOpponents(entries: readonly DraftLogEntry[]): Array<{ key: string; name: string }> {
  const m = new Map<string, string>()
  for (const e of entries) if (e.opponentKey && !m.has(e.opponentKey)) m.set(e.opponentKey, e.opponentName ?? e.opponentKey)
  return [...m].map(([key, name]) => ({ key, name })).sort((a, b) => a.name.localeCompare(b.name))
}
