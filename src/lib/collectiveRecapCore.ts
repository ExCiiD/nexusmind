/**
 * Lot 20 · Stats collectives (DIRECTION « Lot 20 » + « Révision 2 », maquettes v2/46-stats-*): what the page reads on top
 * of the figures it already has. Pure, shared by the desktop and the web, no second aggregator:
 *  - the « Joueurs » menu: the team KPIs and the « Équipe » row over the CHECKED players only (teamTotals, the rows the
 *    backend computed), the window before from each row's own `previous`;
 *  - the « Fiches de session » recap: 4 cards from the session sheets' team figures (collectiveStatsCore.sessionSheets),
 *    the vision card and the per-player lines from the checked players' sheets, each with its value over the
 *    PREVIOUS_SESSIONS sessions before;
 *  - the Empreinte (10 axes, LOCKED order RADAR_AXES): the checked players' mean against the sessions before, a player
 *    against the team's mean;
 *  - the player detail: a value's rank in the team and the team's mean.
 * A figure without data is null (the page shows « — » or says why), never a made-up 0.
 */
import type { SessionSheets, SheetPlayerFigures, SheetTeamFigures } from './collectiveStatsCore'
import { RADAR_AXES, type RadarAxis, type RadarAxisKey } from './playerSessionStatsCore'
import { teamTotals, type TeamTotals } from './collectiveStatsView'
import type { SynergyPlayerStats } from './synergyStats'
import type { PrioTally } from './objectiveRuleFigures'

const ratio = (n: number, of: number): number | null => (of > 0 ? n / of : null)
const pct = (n: number, of: number): number | null => (of > 0 ? (n / of) * 100 : null)
export const deltaOf = (now: number | null, before: number | null | undefined): number | null =>
  now == null || before == null || !Number.isFinite(before) ? null : now - before
// A sheet computed before 03/12 (cache, older app) has no prioSide / prioMid: read as empty, never a crash (beta.36 hotfix).
const NO_PRIO: PrioTally = { ours: 0, even: 0, theirs: 0 } as PrioTally
const tallyOf = (t: PrioTally | null | undefined): PrioTally => t ?? NO_PRIO
const read = (t: PrioTally | null | undefined) => { const x = tallyOf(t); return (x.ours ?? 0) + (x.even ?? 0) + (x.theirs ?? 0) }

// ── The « Joueurs » menu: the team over the checked players ───────────────────────────────────────────────────

type Row = SynergyPlayerStats & { previous?: SynergyPlayerStats | null; weeks?: Array<{ games: number; wins: number; kda: number | null }> }

/** The « Équipe » row and the team KPIs over the checked rows, and the same over their window before (null without). */
export function countedTotals(counted: readonly Row[], matchCount: number): { now: TeamTotals | null; before: TeamTotals | null } {
  if (counted.length === 0 || matchCount <= 0) return { now: null, before: null }
  const prev = counted.map((p) => p.previous).filter((p): p is SynergyPlayerStats => !!p && p.gamesPlayed > 0)
  const prevGames = Math.max(0, ...prev.map((p) => p.gamesPlayed))
  return { now: teamTotals([...counted], matchCount, null), before: prev.length ? teamTotals(prev, prevGames, null) : null }
}

/** The checked players' weeks pooled (WR: wins over their games; KDA: weighted by games), oldest first. */
export function countedWeeks(counted: readonly Row[]): Array<{ games: number; wins: number; kda: number | null }> | null {
  const lists = counted.map((p) => p.weeks).filter((w): w is NonNullable<Row['weeks']> => !!w && w.length > 0)
  if (!lists.length) return null
  const n = Math.max(...lists.map((w) => w.length))
  return Array.from({ length: n }, (_, i) => {
    const xs = lists.map((w) => w[i]).filter(Boolean)
    const games = xs.reduce((s, x) => s + x.games, 0)
    const withKda = xs.filter((x) => x.kda != null && x.games > 0)
    const kg = withKda.reduce((s, x) => s + x.games, 0)
    return { games, wins: xs.reduce((s, x) => s + x.wins, 0), kda: kg > 0 ? withKda.reduce((s, x) => s + (x.kda as number) * x.games, 0) / kg : null }
  })
}

// ── « Fiches de session »: the 4 cards ────────────────────────────────────────────────────────────────────────

export interface PrepCard { pct: number | null; taken: number; total: number; prioSidePct: number | null; prioMidPct: number | null; wardsBefore: number | null; noPrio: { n: number; of: number } | null }
export interface ConversionCard { pct: number | null; converted: number; fightsWon: number; byObjective: number; camps: number | null; plates: number | null }
export interface DeathsCard { perGame: number | null; isolated: number; total: number; early: number | null; mid: number | null; late: number | null; inFight: number | null }
export interface VisionCard { precisePct: number | null; setupPerObjective: number | null; deepPerGame: number | null; badPct: number | null }

/** Objectives prepared (prio included, decision 03/12): taken over the objectives read, the lanes' prio, the wards before. */
export function prepCard(team: SheetTeamFigures | null | undefined): PrepCard | null {
  const s = team?.setup
  if (!s?.byKind?.length) return null
  const taken = s.byKind.reduce((n, k) => n + (k.taken ?? 0), 0)
  const total = s.byKind.reduce((n, k) => n + (k.taken ?? 0) + (k.lost ?? 0) + (k.contested ?? 0), 0)
  const side = s.byKind.reduce((a, k) => ({ ours: a.ours + (tallyOf(k.prioSide).ours ?? 0), of: a.of + read(k.prioSide) }), { ours: 0, of: 0 })
  const mid = s.byKind.reduce((a, k) => ({ ours: a.ours + (tallyOf(k.prioMid).ours ?? 0), of: a.of + read(k.prioMid) }), { ours: 0, of: 0 })
  // Old sheets: no wardsKnownItems (wards unknown), no rules.prio.jungle (no « sans prio » line).
  const known = s.byKind.filter((k) => k.avgWardsTaken != null && (k.wardsKnownItems ?? 0) > 0)
  const kw = known.reduce((n, k) => n + (k.wardsKnownItems ?? 0), 0)
  const j = team?.rules?.prio?.jungle
  return {
    pct: pct(taken, total), taken, total,
    prioSidePct: pct(side.ours, side.of), prioMidPct: pct(mid.ours, mid.of),
    wardsBefore: kw > 0 ? known.reduce((n, k) => n + (k.avgWardsTaken as number) * k.wardsKnownItems, 0) / kw : null,
    noPrio: j && (j.engaged ?? 0) > 0 && j.noPrio != null ? { n: j.noPrio, of: j.engaged } : null,
  }
}

export function conversionCard(team: SheetTeamFigures | null | undefined): ConversionCard | null {
  const c = team?.fightConversion
  if (!c || !c.fightsWon) return null
  return {
    pct: c.ratePct ?? pct(c.converted ?? 0, c.fightsWon), converted: c.converted ?? 0, fightsWon: c.fightsWon, byObjective: c.byObjective ?? 0,
    camps: c.enemyCampsTaken ?? null, plates: c.platesTaken ?? null,
  }
}

/** Isolated deaths per game with a timeline; per phase (before 14:00, 14-25, after), and the deaths in a fight. */
export function deathsCard(team: SheetTeamFigures | null | undefined): DeathsCard | null {
  const d = team?.deaths, tl = team?.gamesWithTimeline ?? 0
  if (!d || tl === 0 || !d.early || !d.mid || !d.late) return null
  const iso = (x: { isolated?: number } | undefined) => x?.isolated ?? 0
  const isolated = iso(d.early) + iso(d.mid) + iso(d.late)
  const fights = [d.early.fight, d.mid.fight, d.late.fight]
  return {
    perGame: ratio(isolated, tl), isolated, total: d.total ?? 0,
    early: ratio(iso(d.early), tl), mid: ratio(iso(d.mid), tl), late: ratio(iso(d.late), tl),
    inFight: fights.every((f) => f == null) ? null : ratio(fights.reduce<number>((n, f) => n + (f ?? 0), 0), tl),
  }
}

/** The ward reads of the checked players' sheets, summed (a player's setup per objective adds up to the team's). */
export function visionCard(players: readonly SheetPlayerFigures[]): VisionCard | null {
  const w = players.map((p) => ({ w: p.total.wards, tl: p.total.gamesWithTimeline })).filter((x) => x.w && x.w.wards > 0)
  if (!w.length) return null
  const tl = Math.max(...w.map((x) => x.tl ?? 0))
  // Old sheets may lack setupObjectives, deep or bad: that figure is « — », the others stay.
  const setup = w.filter((x) => (x.w!.setupObjectives?.n ?? 0) > 0)
  const deep = w.filter((x) => x.w!.deep)
  const bad = w.filter((x) => x.w!.bad != null)
  const precise = w.filter((x) => x.w!.precise != null)
  return {
    precisePct: precise.length ? pct(precise.reduce((n, x) => n + x.w!.precise, 0), precise.reduce((n, x) => n + x.w!.wards, 0)) : null,
    setupPerObjective: setup.length ? setup.reduce((n, x) => n + (x.w!.setup ?? 0) / x.w!.setupObjectives.n, 0) : null,
    deepPerGame: deep.length ? ratio(deep.reduce((n, x) => n + (x.w!.deep.offensive ?? 0) + (x.w!.deep.defensive ?? 0), 0), tl) : null,
    badPct: bad.length ? pct(bad.reduce((n, x) => n + x.w!.bad, 0), bad.reduce((n, x) => n + x.w!.wards, 0)) : null,
  }
}

// ── A player's sheets: the 5 recap lines (and the « Par joueur » table) ───────────────────────────────────────

export type RecapKey = 'prio' | 'objectives' | 'isolated' | 'precise' | 'setup'
export const RECAP_KEYS: readonly RecapKey[] = ['prio', 'objectives', 'isolated', 'precise', 'setup']
/** The lines where less is better (the delta reads green when it falls). */
export const RECAP_LOWER_IS_BETTER: ReadonlySet<RecapKey> = new Set<RecapKey>(['isolated'])

/**
 * The prio line depends on the role: a laner's own lane, the jungler's engages with a lane prio, the support's presence on a
 * lane before the objective. `kind` names which one it is.
 */
export function prioLine(p: SheetPlayerFigures): { kind: 'lane' | 'jungle' | 'support'; value: number | null } {
  const r = p.total.objectiveRules?.prio
  const role = (p.role || '').toUpperCase()
  if (role === 'JUNGLE') { const j = r?.jungle; return { kind: 'jungle', value: j && (j.engaged ?? 0) > 0 ? pct((j.sidePrio ?? 0) + (j.midPrioOnly ?? 0), j.engaged) : null } }
  if (role === 'SUPPORT' || role === 'UTILITY') return { kind: 'support', value: r?.support ? pct(r.support.helped ?? 0, r.support.total ?? 0) : null }
  return { kind: 'lane', value: r?.own?.lane && r.own.tally ? pct(r.own.tally.ours ?? 0, read(r.own.tally)) : null }
}

export function recapValue(p: SheetPlayerFigures | null | undefined, key: RecapKey): number | null {
  if (!p) return null
  const s = p.total
  switch (key) {
    case 'prio': return prioLine(p).value
    case 'objectives': {
      const o = s.objectives ?? []
      return pct(o.reduce((n, x) => n + x.participated, 0), o.reduce((n, x) => n + x.ours, 0))
    }
    case 'isolated': return s.isolatedDeathsAfter14 == null ? null : ratio(s.isolatedDeathsAfter14, s.gamesWithTimeline ?? 0)
    case 'precise': return s.wards && s.wards.precise != null ? pct(s.wards.precise, s.wards.wards) : null
    case 'setup': return s.wards && (s.wards.setupObjectives?.n ?? 0) > 0 ? (s.wards.setup ?? 0) / s.wards.setupObjectives.n : null
  }
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().trim()
/** A table row's sheet: tied by row id (verified puuid), else by name when the link is missing. */
export function sheetOf(sheets: SessionSheets | null | undefined, row: { memberId: string; displayName: string }): SheetPlayerFigures | null {
  if (!sheets) return null
  return sheets.players.find((x) => x.memberId === row.memberId)
    ?? sheets.players.find((x) => x.memberId == null && norm(x.displayName) === norm(row.displayName))
    ?? null
}

// ── Empreinte (10 axes, RADAR_AXES order: LOCKED) ──────────────────────────────────────────────────────────────

type Raw = Record<RadarAxisKey, number | null>

/** Each axis: the mean of the players who know it; null when nobody does. */
export function meanRaw(raws: ReadonlyArray<Raw | null | undefined>): Raw | null {
  const xs = raws.filter((r): r is Raw => !!r)
  if (!xs.length) return null
  return Object.fromEntries(RADAR_AXES.map((k) => {
    const v = xs.map((r) => r[k]).filter((n): n is number => n != null && Number.isFinite(n))
    return [k, v.length ? v.reduce((s, n) => s + n, 0) / v.length : null]
  })) as Raw
}

/** Value / max(a, b) × 100 per axis, like the sheet's radar; an axis unknown on either side is left out. */
export function compareRaw(a: Raw | null, b: Raw | null): RadarAxis[] {
  if (!a || !b) return []
  return RADAR_AXES.flatMap((key) => {
    const p = a[key], o = b[key]
    if (p == null || o == null) return []
    if (key === 'xp15' && p <= 0 && o <= 0) return []
    const max = Math.max(p, o)
    return [{ key, player: max > 0 ? (p / max) * 100 : 0, opponent: max > 0 ? (o / max) * 100 : 0, playerRaw: p, opponentRaw: o }]
  })
}

/** A player's strongest and weakest axes against the team's mean (by ratio), null without both. */
export function strongWeak(player: Raw | null | undefined, team: Raw | null): { strong: RadarAxisKey; weak: RadarAxisKey } | null {
  const axes = compareRaw(player ?? null, team).filter((a) => a.opponentRaw > 0)
  if (axes.length < 2) return null
  const r = axes.map((a) => ({ key: a.key, q: a.playerRaw / a.opponentRaw })).sort((x, y) => y.q - x.q)
  return { strong: r[0].key, weak: r[r.length - 1].key }
}

// ── Player detail: rank in the team, the team's mean ───────────────────────────────────────────────────────────

/** 1-based rank of `value` among `values` (ties share the best rank), null when the value is unknown. */
export function rankIn(values: ReadonlyArray<number | null>, value: number | null, lowerIsBetter = false): { rank: number; of: number } | null {
  const xs = values.filter((v): v is number => v != null && Number.isFinite(v))
  if (value == null || !Number.isFinite(value) || xs.length < 2) return null
  const better = xs.filter((v) => (lowerIsBetter ? v < value : v > value)).length
  return { rank: better + 1, of: xs.length }
}

export function meanOf(values: ReadonlyArray<number | null>): number | null {
  const xs = values.filter((v): v is number => v != null && Number.isFinite(v))
  return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null
}
