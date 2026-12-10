/**
 * Lot 26 · Tournois (maquettes v2/52-tournoi-1 … 9, DIRECTION « Lot 26 » + Révisions 1 et 2): what the screens read of
 * Back's contract (src/lib/tournaments.ts) and the bracket engine (bracketCore.ts). Pure, tested
 * (tests/unit/tournamentView.test.ts).
 *  - « Notre parcours » by default: only our path is followed (pool, our bracket matches, the next one, what follows a
 *    win or a loss); the full bracket is optional (other matches, typed by the manager).
 *  - The next match's stage is pre-filled from our last result (nextStage), or the bracket's first match after the pools.
 *  - The weekly reminder of a regular tournament: due once its day and hour have passed this week, unless the week was
 *    skipped or a match of that tournament is already on the Planning this week.
 */
import type { CalendarEvent } from './calendar'
import type { Group } from './collab'
import { canManageTournaments as canManageTournamentsRole, effectiveRoles } from './permissions'
import { BRACKET_SIZES, boForStage, bracketSizeFor, firstStage, nextStage, stageName, type BestOf, type BracketConfig, type BracketSize, type Next, type Stage } from './bracketCore'
import type { MatchResult, Tournament, TournamentBundle, TournamentMatch, TournamentTeam } from './tournaments'

// ── Rights ────────────────────────────────────────────────────────────────────────────────────────────────────────

const myRoles = (g: Group) => effectiveRoles(g.myRole, g.myStaffRoles ?? [])

/** `private.can_manage_tournaments` (P1): owner, managers, head coach. */
export function canManageTournaments(g: Group): boolean {
  return canManageTournamentsRole(g.myRole, g.myStaffRoles ?? [], g.myCoachLevel)
}

/**
 * P9: the reminder's day and hour are set by the referent manager; without one, by the managers; without a manager,
 * by the owner. The server checks it again.
 */
export function canSetReminder(g: Group, myUserId: string): boolean {
  const roles = myRoles(g)
  const ref = g.referentManager ? g.members.find((m) => m.userId === g.referentManager && effectiveRoles(m.role, m.staffRoles ?? []).includes('manager')) : null
  if (ref) return ref.userId === myUserId
  const managers = g.members.some((m) => effectiveRoles(m.role, m.staffRoles ?? []).includes('manager'))
  if (managers) return roles.includes('manager')
  return roles.includes('owner')
}

// ── Identity ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** Révision 1: a name and a colour picked among 8 (the hexagonal pill, the trophy, the medals' ribbon). */
export const TOURNAMENT_COLORS = ['#e0607a', '#7ab3f2', '#4fd1c5', '#f2c94c', '#b39ddb', '#6fcf97', '#f2994a', '#d9d9d9'] as const

/** The pill's initials: « Ligue Nova · Div 2 » → « LN », « Nova Open #5 » → « NO ». */
export function initialsOf(name: string): string {
  const words = name.replace(/[·#\-–—|/]/g, ' ').split(/\s+/).filter((w) => /[a-z]/i.test(w))
  return (words.slice(0, 2).map((w) => w[0]).join('') || name.slice(0, 2)).toUpperCase()
}

// ── Bracket ───────────────────────────────────────────────────────────────────────────────────────────────────────

export const hasPools = (t: Pick<Tournament, 'format'>) => t.format === 'pools_single' || t.format === 'pools_double'
export const isDouble = (t: Pick<Tournament, 'format'>) => t.format === 'double_elim' || t.format === 'pools_double'

/**
 * The engine's bracket of a tournament: its size (from the team count, else the stored size, else 8 while it is a
 * draft), its real teams (byes), single or double (a 2-team bracket is a single final).
 */
export function bracketConfig(t: Pick<Tournament, 'format' | 'bracketSize' | 'grandFinalReset' | 'thirdPlaceMatch'> & { teamCount?: number | null }): BracketConfig {
  const n = t.teamCount ? bracketSizeFor(t.teamCount) : t.bracketSize ?? 8
  const size = (BRACKET_SIZES.find((s) => s >= n) ?? 128) as BracketSize
  return {
    format: isDouble(t) && size >= 4 ? 'double' : 'single', size, ...(t.teamCount ? { teamCount: t.teamCount } : {}),
    grandFinalReset: t.grandFinalReset, thirdPlaceMatch: t.thirdPlaceMatch,
  }
}

/** The format of a stage in that tournament (its format per phase, else its default). */
export const boOf = (t: Pick<Tournament, 'boByPhase' | 'defaultBo'>, stage: Stage | null | undefined): BestOf => boForStage(t.boByPhase, stage, t.defaultBo)

// ── Tournois v2: drafts and the active ones ───────────────────────────────────────────────────────────────────────

/** Planned or ongoing: what « Match de … » lists in the event pop-up, and the first part of Management › Tournois. */
export const isActiveTournament = (t: Pick<Tournament, 'status'>) => t.status === 'planned' || t.status === 'ongoing'

export type MissingField = 'format' | 'teams' | 'reminder' | 'gamesPerWeek'
/** What is still « à compléter » (a draft has no format; a bracket no team count; a regular no reminder or games). */
export function missingFields(t: Pick<Tournament, 'kind' | 'format' | 'teamCount' | 'bracketSize' | 'reminderWeekday' | 'gamesPerWeek'>, serverV2 = true): MissingField[] {
  const out: MissingField[] = []
  if (!t.format) out.push('format')
  // Counter-audit N19: before the v2 migration a league's team count cannot be kept: never « à compléter » for it.
  else if (!t.teamCount && (t.format === 'league' ? serverV2 : !t.bracketSize)) out.push('teams')
  if (t.kind === 'regular' && !t.gamesPerWeek) out.push('gamesPerWeek')
  if (t.kind === 'regular' && !t.reminderWeekday) out.push('reminder')
  return out
}

/** Active first (by start), then the past ones (last finished first). */
export function sortTournaments<X extends Pick<Tournament, 'status' | 'startsOn' | 'endsOn'>>(list: readonly X[]): { active: X[]; past: X[] } {
  const active = list.filter(isActiveTournament).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
  const past = list.filter((x) => !isActiveTournament(x)).sort((a, b) => b.endsOn.localeCompare(a.endsOn))
  return { active, past }
}

type T = (k: string, o?: Record<string, unknown>) => string

/** « Demi-finale · winner bracket », « Quarts · loser bracket », « Tour 1 · loser bracket », « Grande finale ». */
export function stageLabel(cfg: BracketConfig, stage: Stage | null, t: T, opts: { short?: boolean } = {}): string {
  if (!stage) return t('tournament.stage.unset')
  const n = stageName(cfg, stage)
  switch (n.phase) {
    case 'pool': return n.pool ? t('tournament.stage.poolNamed', { pool: n.pool }) : t('tournament.stage.pool')
    case 'third_place': return t('tournament.stage.thirdPlace')
    case 'grand_final': return n.reset ? t('tournament.stage.grandFinalReset') : t('tournament.stage.grandFinal')
    case 'single': return t(`tournament.round.${n.round}`)
    case 'upper': return opts.short ? t(`tournament.round.${n.round}`) : `${t(`tournament.round.${n.round}`)} · ${t('tournament.stage.upper')}`
    case 'lower': {
      const round = typeof n.round === 'string' ? t(`tournament.round.${n.round}`) : t('tournament.round.tour', { n: n.round.tour })
      return opts.short ? round : `${round} · ${t('tournament.stage.lower')}`
    }
  }
}

/** The round menu (« Type de match », 2 columns): pool, then 64e … finale, for the bracket's size. */
export function roundMenu(cfg: BracketConfig, withPool: boolean): Array<{ key: string; roundFromEnd: number | null }> {
  const rounds = Math.round(Math.log2(cfg.size))
  const out: Array<{ key: string; roundFromEnd: number | null }> = withPool ? [{ key: 'pool', roundFromEnd: null }] : []
  for (let r = rounds - 1; r >= 0; r--) out.push({ key: String(r), roundFromEnd: r })
  return out
}

/** A stage from the menu's choice and the winner / loser toggle (double elimination). */
export function stageFromMenu(cfg: BracketConfig, roundFromEnd: number | null, side: 'upper' | 'lower'): Stage {
  if (roundFromEnd === null) return { phase: 'pool' }
  if (cfg.format === 'single') return { phase: 'single', roundFromEnd }
  return { phase: side, roundFromEnd }
}

// ── Our matches and our path ──────────────────────────────────────────────────────────────────────────────────────

export const isWin = (r: MatchResult | null | undefined) => r === 'win' || r === 'forfeit_win'
export const isLoss = (r: MatchResult | null | undefined) => r === 'loss' || r === 'forfeit_loss'

/** When a match is played: its slot's start, else the date typed on it. */
export function matchDate(m: TournamentMatch, events: ReadonlyMap<string, Pick<CalendarEvent, 'startsAt'>>): string | null {
  return (m.calendarEventId && events.get(m.calendarEventId)?.startsAt) || m.playedAt
}

/** A tournament's matches in play order (dated first, by date; the undated ones after, in their order). */
export function ourMatches(b: Pick<TournamentBundle, 'matches'>, tournamentId: string, events: ReadonlyMap<string, Pick<CalendarEvent, 'startsAt'>>): TournamentMatch[] {
  const list = b.matches.filter((m) => m.tournamentId === tournamentId)
  return list
    .map((m, i) => ({ m, i, at: matchDate(m, events) }))
    .sort((a, b) => (a.at && b.at ? a.at.localeCompare(b.at) : a.at ? -1 : b.at ? 1 : a.i - b.i))
    .map((x) => x.m)
}

export interface PoolRecord { wins: number; losses: number; played: number; total: number }
export function poolRecord(matches: readonly TournamentMatch[]): PoolRecord {
  const pool = matches.filter((m) => m.stage?.phase === 'pool')
  return {
    wins: pool.filter((m) => isWin(m.result)).length,
    losses: pool.filter((m) => isLoss(m.result)).length,
    played: pool.filter((m) => m.result).length,
    total: pool.length,
  }
}

/** Qualified once a bracket match exists (the manager said « Qualifiée », which opens the bracket). */
export const isQualified = (matches: readonly TournamentMatch[]) => matches.some((m) => m.stage && m.stage.phase !== 'pool')

/** Our bracket matches (not the pool ones), in play order. */
export const bracketMatches = (matches: readonly TournamentMatch[]) => matches.filter((m) => m.stage && m.stage.phase !== 'pool')

/**
 * What the next match is, from our path: after our last decided bracket match, nextStage; with pools and qualified but
 * no bracket match yet, the bracket's first match; without pools and no match, the first match too. Null once out or
 * champion (`end` then says how).
 */
export function prefillNext(t: Tournament, matches: readonly TournamentMatch[]): { stage: Stage | null; end: Next | null; after: TournamentMatch | null } {
  const cfg = bracketConfig(t)
  const bracket = bracketMatches(matches)
  const decided = bracket.filter((m) => m.result && m.stage)
  const last = decided[decided.length - 1] ?? null
  if (!last) {
    if (hasPools(t) && !isQualified(matches)) return { stage: { phase: 'pool' }, end: null, after: null }
    return { stage: firstStage(cfg), end: null, after: null }
  }
  try {
    const n = nextStage(cfg, last.stage!, isWin(last.result) ? 'win' : 'loss')
    return n.kind === 'match' ? { stage: n.stage, end: null, after: last } : { stage: null, end: n, after: last }
  } catch {
    return { stage: null, end: null, after: last }
  }
}

/** The step after a stage, both ways (« si victoire » / « si défaite »). */
export function branches(t: Tournament, stage: Stage): { win: Next | null; loss: Next | null } {
  const cfg = bracketConfig(t)
  const safe = (o: 'win' | 'loss') => { try { return nextStage(cfg, stage, o) } catch { return null } }
  return { win: safe('win'), loss: safe('loss') }
}

export const sameStage = (a: Stage | null | undefined, b: Stage | null | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** The match of a stage in our path (the planned next one, or a branch already prepared). */
export const matchAt = (matches: readonly TournamentMatch[], stage: Stage) => matches.find((m) => sameStage(m.stage, stage)) ?? null

/**
 * Audit B1 (07/12): out in the pools with no place given. The server needs a place, so the tournament closes on the
 * places after the bracket (in a pools format, teamCount is the teams qualified for the bracket), open-ended (512, « and
 * after »); it reads back as « Éliminée en poule ».
 */
export function poolsOutPlace(t: { teamCount?: number | null; bracketSize?: number | null }): { from: number; to: number } {
  // Counter-audit N18: without team_count (production before the v2 migration), the bracket's size says how many qualify.
  return { from: Math.max(2, Math.min(511, (t.teamCount ?? t.bracketSize ?? 1) + 1)), to: 512 }
}
export const isPoolsOutUnknown = (t: Pick<Tournament, 'format' | 'finalPlaceFrom' | 'finalPlaceTo'> & { teamCount?: number | null }) =>
  hasPools(t) && t.finalPlaceTo === 512 && (t.finalPlaceFrom ?? 0) >= 2

/** The place a finished tournament was closed on: « Champion », « 3e place », « Top 5-8 », « Éliminée en poule ». */
export function finalPlaceLabel(t: Pick<Tournament, 'format' | 'teamCount' | 'finalPlaceFrom' | 'finalPlaceTo'>, tr: T): string | null {
  if (!t.finalPlaceFrom) return null
  if (isPoolsOutUnknown(t)) return tr('tournament.end.poolsOut')
  return endLabel(t.finalPlaceFrom === 1 ? { kind: 'champion' } as Next : { kind: 'out', placeFrom: t.finalPlaceFrom, placeTo: t.finalPlaceTo ?? t.finalPlaceFrom } as Next, tr)
}

/** « Top 5-6 » / « 2e » / « Champion » of an end. */
export function endLabel(end: Next, t: T): string {
  if (end.kind === 'champion') return t('tournament.end.champion')
  if (end.kind === 'out') return end.placeFrom === end.placeTo ? t('tournament.end.place', { n: end.placeFrom }) : t('tournament.end.top', { from: end.placeFrom, to: end.placeTo })
  return ''
}

// ── The week and the reminder ────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The week's Monday (YYYY-MM-DD), the key of tournament_weeks. */
export function weekKeyOf(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return dateKey(x)
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export const isoWeekday = (d: Date) => ((d.getDay() + 6) % 7) + 1

export type ReminderState = 'due' | 'later' | 'scheduled' | 'skipped' | 'off'

/**
 * A regular tournament's reminder this week (maquette 52-4): « scheduled » when a match of it is on the Planning this
 * week (« pas de rappel cette semaine »), « skipped » after « Non », « due » once its day and hour have passed, else
 * « later ». Off for a one-shot, a finished tournament, outside its dates, or without a reminder day.
 */
export function reminderState(t: Tournament, b: Pick<TournamentBundle, 'weeks' | 'matches'>, weekEvents: ReadonlyMap<string, Pick<CalendarEvent, 'startsAt'>>, now: Date): ReminderState {
  if (t.kind !== 'regular' || t.status === 'finished' || t.status === 'cancelled' || !t.reminderWeekday) return 'off'
  const today = dateKey(now)
  if (today < t.startsOn || today > t.endsOn) return 'off'
  const wk = weekKeyOf(now)
  const marked = b.weeks.find((w) => w.tournamentId === t.id && w.weekKey === wk)
  const monday = new Date(`${wk}T00:00:00`)
  const sunday = new Date(monday.getTime() + 7 * 86_400_000)
  const placed = b.matches.some((m) => m.tournamentId === t.id && m.calendarEventId && (() => {
    const at = weekEvents.get(m.calendarEventId!)?.startsAt
    return !!at && new Date(at) >= monday && new Date(at) < sunday
  })())
  if (placed || marked?.state === 'scheduled') return 'scheduled'
  if (marked?.state === 'skipped') return 'skipped'
  const day = isoWeekday(now)
  const hour = t.reminderHour ?? 10
  return day > t.reminderWeekday || (day === t.reminderWeekday && now.getHours() >= hour) ? 'due' : 'later'
}

// ── Teams ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const ROLES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

/**
 * The Riot IDs of an OP.GG multi-search link (« ajouter une équipe : colle un lien OP.GG multi »):
 * op.gg/multisearch/euw?summoners=Name%23TAG,Name2%23TAG (also « lol/multisearch », « + » or « , » separators).
 * Roles follow the link's order (top → support); a sixth name is a sub.
 */
export function parseOpggMulti(link: string): { region: string | null; players: Array<{ riotId: string; role: (typeof ROLES)[number] | 'SUB' }> } | null {
  let url: URL
  try { url = new URL(link.trim()) } catch { return null }
  if (!/(^|\.)op\.gg$/i.test(url.hostname)) return null
  const raw = url.searchParams.get('summoners') ?? url.searchParams.get('query')
  if (!raw) return null
  const region = url.pathname.match(/multisearch\/([a-z0-9]+)/i)?.[1]?.toLowerCase() ?? url.searchParams.get('region')
  const names = raw.split(/[,+\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 10)
  if (!names.length) return null
  return { region: region ?? null, players: names.map((riotId, i) => ({ riotId: riotId.replace(/\s*#\s*/, '#'), role: ROLES[i] ?? 'SUB' })) }
}

/** A player's OP.GG page (https only, the Riot ID encoded). */
export function opggPlayerUrl(riotId: string, region = 'euw'): string {
  const [name, tag] = riotId.split('#')
  return `https://op.gg/lol/summoners/${encodeURIComponent(region)}/${encodeURIComponent(name)}-${encodeURIComponent(tag ?? region.toUpperCase())}`
}

/** A team's OP.GG link only when it is an https op.gg address (never another site from the base). */
export function safeOpgg(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && /(^|\.)op\.gg$/i.test(u.hostname) ? u.toString() : null
  } catch { return null }
}

export const teamById = (teams: readonly TournamentTeam[], id: string | null | undefined) => (id ? teams.find((x) => x.id === id) ?? null : null)
