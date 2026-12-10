/**
 * Tournois v2 phase 2 (05/12/2026, docs/notes/IMPORT_BRACKET_05-12.md): reading a bracket from Leamateur or Toornament
 * through the Worker's read-only /bracket/... route (cloudflare/riot-proxy/src/bracketRoute.ts), validating every
 * answer with zod (unknown fields dropped: no contact, owner or social account is ever kept), and turning it into an
 * ImportedBracket: the tournament's settings, its teams (Riot IDs and roles) and its matches as the bracket engine's
 * stages. planImport says what to write (pure); applyImport writes it with the existing RPCs (teams, our path, the full
 * bracket), never over a result the staff gave, never deleting anything.
 */
import { z } from 'zod'
import { bracketSizeFor, isBestOf, type BestOf, type BoByPhase, type Stage } from './bracketCore'
import type {
  MatchResult, TeamPlayerRole, TournamentFormat, TournamentImportSource, TournamentMatch, TournamentMatchInput, TournamentOtherMatch,
  TournamentOtherMatchInput, TournamentTeam, TournamentTeamInput, TournamentTeamPlayer,
} from './tournaments'

export type ImportProvider = 'leamateur' | 'toornament'
export interface ImportLink { provider: ImportProvider; tournamentId: string; url: string }

/** A link to a Leamateur or Toornament tournament (https only), or null. */
export function parseImportLink(raw: string): ImportLink | null {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return null }
  if (u.protocol !== 'https:') return null
  const host = u.hostname.toLowerCase()
  if (host === 'lol.leamateur.pro' || host === 'leamateur.pro' || host === 'www.leamateur.pro') {
    const m = /\/tournaments\/(\d{1,9})(\/|$)/.exec(u.pathname)
    return m ? { provider: 'leamateur', tournamentId: m[1], url: `https://lol.leamateur.pro/tournaments/${m[1]}` } : null
  }
  if (host === 'play.toornament.com' || host === 'www.toornament.com' || host === 'toornament.com') {
    const m = /\/tournaments\/(\d{6,20})(\/|$)/.exec(u.pathname)
    return m ? { provider: 'toornament', tournamentId: m[1], url: `https://play.toornament.com/en_US/tournaments/${m[1]}/` } : null
  }
  return null
}

// ── The common shape ────────────────────────────────────────────────────────────────────────────────────────────

export interface ImportedTeam { key: string; name: string; players: TournamentTeamPlayer[]; /** Its pool (group), when the import has pools. */ pool?: string | null }
export interface ImportedMatch {
  key: string
  stage: Stage
  teamA: string | null
  teamB: string | null
  scoreA: number | null
  scoreB: number | null
  playedAt: string | null
  bo: BestOf | null
  done: boolean
}
export interface ImportedBracket {
  /** manual: rebuilt from pasted text or the browser extension (bracketTextCore), with no source to refresh from. */
  provider: ImportProvider | 'manual'
  tournamentId: string
  url: string
  /** Leamateur: the divisions (one bracket each); the chosen one in divisionId. Toornament: none. */
  divisions: Array<{ id: string; name: string }>
  divisionId: string | null
  name: string
  startsOn: string
  endsOn: string
  format: TournamentFormat
  teamCount: number | null
  boByPhase: BoByPhase | null
  teams: ImportedTeam[]
  matches: ImportedMatch[]
  /**
   * Cyber TV5: rosters that could not be read (the proxy's per-minute limit, a failing page). Those teams come without
   * players and the screen says so; a refresh a minute later fills them (it only fills empty rosters, TV3).
   */
  rostersMissing: number
  /**
   * DECISIONS 06/12 « Confidentialité des tournois »: the team whose path the rosters were read for (only the teams it
   * can still meet have players). undefined: not filtered yet.
   */
  rostersFor?: string | null
}

/** One proxy GET (path after /bracket, e.g. /leamateur/team/12), with the Range of a Toornament page. */
export type BracketGet = (path: string, range?: string | null) => Promise<{ data: unknown; contentRange: string | null }>

const fail = (code: 'IMPORT_INVALID' | 'IMPORT_UNSUPPORTED' | 'NOT_FOUND'): never => { throw new Error(code) }
function parse<S extends z.ZodTypeAny>(schema: S, data: unknown): z.infer<S> {
  const r = schema.safeParse(data)
  if (!r.success) fail('IMPORT_INVALID')
  return r.data as z.infer<S>
}

const day = (iso: string | null | undefined): string | null => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null)
const boOfGames = (n: number | null | undefined): BestOf | null => (n === 1 ? 'bo1' : n === 3 ? 'bo3' : n === 5 ? 'bo5' : null)
const score = (x: unknown): number | null => { const n = typeof x === 'number' ? x : typeof x === 'string' && /^\d{1,2}$/.test(x) ? Number(x) : NaN; return Number.isFinite(n) ? Math.max(0, Math.min(3, n)) : null }
const RIOT_ID = /^[^#]{1,32}#[^#]{1,8}$/
const ROLES: Record<string, TeamPlayerRole> = { top: 'TOP', jungle: 'JUNGLE', jgl: 'JUNGLE', mid: 'MID', adc: 'ADC', bot: 'ADC', support: 'SUPPORT', sup: 'SUPPORT' }
const ORDER: TeamPlayerRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

/** The players kept: a valid Riot ID, a role (the declared one, else the order), at most 10, a sixth as SUB. */
export function toPlayers(list: Array<{ riotId: string | null | undefined; position?: string | null }>): TournamentTeamPlayer[] {
  const out: TournamentTeamPlayer[] = []
  const taken = new Set<TeamPlayerRole>()
  for (const p of list) {
    const id = (p.riotId ?? '').replace(/\s*#\s*/, '#').trim()
    if (!RIOT_ID.test(id) || out.some((x) => x.riotId.toLowerCase() === id.toLowerCase())) continue
    let role = ROLES[(p.position ?? '').trim().toLowerCase()] as TeamPlayerRole | undefined
    if (!role || taken.has(role)) role = ORDER.find((r) => !taken.has(r)) ?? 'SUB'
    if (role !== 'SUB') taken.add(role)
    out.push({ riotId: id, role })
    if (out.length === 10) break
  }
  return out
}

/** The most frequent format of a list (null when empty). */
function mostCommon(list: Array<BestOf | null>): BestOf | null {
  const n = new Map<BestOf, number>()
  for (const b of list) if (b) n.set(b, (n.get(b) ?? 0) + 1)
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Runs `fn` on each item, `width` at a time (the proxy's per-account limit stays polite). */
async function pool<T, R>(items: readonly T[], width: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]) }
  }))
  return out
}

// ── Leamateur ───────────────────────────────────────────────────────────────────────────────────────────────────

const leaTeam = z.object({ id: z.number().int(), name: z.string().min(1).max(80) })
const leaCalendar = z.object({
  id: z.number().int(),
  isPlayed: z.boolean().nullable().optional(),
  date: z.string().nullable().optional(),
  playoffsGameId: z.number().int().nullable().optional(),
  calendarTeam: z.array(z.object({ teamId: z.number().int(), score: z.number().int().nullable().optional(), team: leaTeam.nullable().optional() })).max(2),
})
const leaTournament = z.object({
  id: z.number().int(),
  name: z.string().min(1).max(120),
  start: z.string().nullable().optional(),
  end: z.string().nullable().optional(),
  division: z.array(z.object({
    id: z.number().int(),
    name: z.string().max(80),
    playoffsId: z.number().int().nullable().optional(),
    group: z.array(z.object({
      id: z.number().int(),
      name: z.string().max(40),
      round: z.array(z.object({ calendar: z.array(leaCalendar).max(200) })).max(60).optional().default([]),
    })).max(40).optional().default([]),
  })).max(60),
})
const leaPlayoffs = z.array(z.object({
  id: z.number().int(),
  calendarId: z.number().int().nullable().optional(),
  tournamentRoundText: z.string().regex(/^\d{1,2}$/),
  state: z.string().max(40).nullable().optional(),
  totalGames: z.number().int().nullable().optional(),
  startTime: z.string().nullable().optional(),
  participants: z.array(z.object({ id: z.number().int(), name: z.string().max(80), resultText: z.union([z.string(), z.number()]).nullable().optional() })).max(2),
})).max(256)
const leaRoster = z.object({
  players: z.array(z.object({ user: z.object({ summonerName: z.string().max(60).nullable().optional(), position: z.string().max(20).nullable().optional() }).nullable().optional() })).max(15),
})

async function leamateur(get: BracketGet, link: ImportLink, divisionId: string | null): Promise<ImportedBracket> {
  const t = parse(leaTournament, (await get(`/leamateur/calendar/byTournament/${link.tournamentId}`)).data)
  if (!t.division.length) fail('NOT_FOUND')
  const div = t.division.find((d) => String(d.id) === divisionId) ?? t.division[0]
  const names = new Map<number, string>()
  const matches: ImportedMatch[] = []
  const calendarDate = new Map<number, string | null>()
  for (const g of div.group) {
    for (const r of g.round) {
      for (const c of r.calendar) {
        calendarDate.set(c.id, c.date ?? null)
        for (const ct of c.calendarTeam) if (ct.team) names.set(ct.team.id, ct.team.name)
        if (c.playoffsGameId != null || c.calendarTeam.length < 2) continue
        const [a, b] = c.calendarTeam
        matches.push({
          key: `lea:${c.id}`, stage: { phase: 'pool', pool: g.name.slice(0, 40) || null }, teamA: String(a.teamId), teamB: String(b.teamId),
          scoreA: c.isPlayed ? score(a.score) : null, scoreB: c.isPlayed ? score(b.score) : null, playedAt: c.date ?? null, bo: null, done: !!c.isPlayed,
        })
      }
    }
  }
  const playoffs = div.playoffsId ? parse(leaPlayoffs, (await get(`/leamateur/playoffs/${div.playoffsId}`)).data) : []
  const last = Math.max(0, ...playoffs.map((m) => Number(m.tournamentRoundText)))
  let byes = 0
  const finalBo: Array<BestOf | null> = []
  const roundBo: Array<BestOf | null> = []
  for (const m0 of playoffs) {
    // A slot still to be decided may carry a placeholder (id 0): not a team.
    const m = { ...m0, participants: m0.participants.filter((p) => p.id > 0) }
    for (const p of m.participants) names.set(p.id, p.name)
    const round = Number(m.tournamentRoundText)
    if (m.participants.length < 2) { if (round === 1) byes++; continue }
    const bo = boOfGames(m.totalGames)
    ;(round === last ? finalBo : roundBo).push(bo)
    const [a, b] = m.participants
    const done = m.state === 'DONE'
    matches.push({
      key: `lea-po:${m.id}`, stage: { phase: 'single', roundFromEnd: last - round }, teamA: String(a.id), teamB: String(b.id),
      scoreA: done ? score(a.resultText) : null, scoreB: done ? score(b.resultText) : null,
      playedAt: (m.calendarId != null ? calendarDate.get(m.calendarId) : null) ?? m.startTime ?? null, bo, done,
    })
  }
  const hasPools = div.group.length > 0 && matches.some((m) => m.stage.phase === 'pool')
  const format: TournamentFormat = playoffs.length ? (hasPools ? 'pools_single' : 'single_elim') : 'league'
  const bracketTeams = playoffs.length ? 2 ** last - byes : null
  const bracket = mostCommon(roundBo)
  const final = mostCommon(finalBo)
  const boByPhase: BoByPhase = {}
  if (bracket) boByPhase.bracket = bracket
  if (final && final !== bracket) boByPhase.final = final

  const ids = [...names.keys()].slice(0, 128)
  return {
    provider: 'leamateur', tournamentId: link.tournamentId, url: link.url,
    divisions: t.division.map((d) => ({ id: String(d.id), name: d.name })), divisionId: String(div.id),
    name: `${t.name} · ${div.name}`.slice(0, 80), startsOn: day(t.start) ?? '', endsOn: day(t.end) ?? '',
    format, teamCount: format === 'league' ? Math.min(128, Math.max(2, ids.length)) : bracketTeams && bracketTeams >= 2 ? bracketTeams : null,
    boByPhase: Object.keys(boByPhase).length ? boByPhase : null,
    // No roster here: fillRosters reads only those of the teams ours can still meet.
    teams: ids.map((id) => ({ key: String(id), name: names.get(id)!.slice(0, 80), players: [] })),
    matches, rostersMissing: 0,
  }
}

// ── Toornament ──────────────────────────────────────────────────────────────────────────────────────────────────

const tId = z.string().regex(/^\d{1,20}$/)
const toTournament = z.object({ id: tId, name: z.string().max(80), full_name: z.string().max(120).nullable().optional(), scheduled_date_start: z.string().nullable().optional(), scheduled_date_end: z.string().nullable().optional() })
const toParticipants = z.array(z.object({ id: tId, name: z.string().max(80), lineup: z.array(z.object({ name: z.string().max(80) })).max(15).optional().default([]) })).max(50)
const toStages = z.array(z.object({ id: tId, number: z.number().int(), name: z.string().max(60), type: z.string().max(40) })).max(50)
const toGroups = z.array(z.object({ id: tId, stage_id: tId, number: z.number().int(), name: z.string().max(60) })).max(50)
const toRounds = z.array(z.object({ id: tId, stage_id: tId, group_id: tId, number: z.number().int() })).max(50)
const toMatches = z.array(z.object({
  id: tId, stage_id: tId, group_id: tId, round_id: tId, type: z.string().max(10), status: z.string().max(20),
  scheduled_datetime: z.string().nullable().optional(), played_at: z.string().nullable().optional(),
  opponents: z.array(z.object({ participant: z.object({ id: tId }).nullable().optional(), score: z.number().int().nullable().optional() })).max(2),
})).max(128)

/** Every page of a Toornament list (Range unit=a-b, `Content-Range unit a-b/total`), at most `cap` items. */
async function pages<S extends z.ZodTypeAny>(get: BracketGet, path: string, unit: string, size: number, schema: S, cap: number): Promise<Array<z.infer<S>[number]>> {
  const out: Array<z.infer<S>[number]> = []
  for (let from = 0; from < cap; from += size) {
    const r = await get(path, `${unit}=${from}-${from + size - 1}`)
    const items = parse(schema, r.data) as Array<z.infer<S>[number]>
    out.push(...items)
    const total = Number(/\/(\d+)$/.exec(r.contentRange ?? '')?.[1] ?? NaN)
    if (items.length < size || !(total > from + size)) break
  }
  return out
}

async function toornament(get: BracketGet, link: ImportLink): Promise<ImportedBracket> {
  const base = `/toornament/tournaments/${link.tournamentId}`
  const t = parse(toTournament, (await get(base)).data)
  const [participants, stages, groups, rounds, matches] = [
    await pages(get, `${base}/participants`, 'participants', 50, toParticipants, 256),
    parse(toStages, (await get(`${base}/stages`)).data),
    await pages(get, `${base}/groups`, 'groups', 50, toGroups, 200),
    await pages(get, `${base}/rounds`, 'rounds', 50, toRounds, 400),
    await pages(get, `${base}/matches`, 'matches', 128, toMatches, 1024),
  ]
  const poolStages = new Set(stages.filter((s) => s.type === 'pools' || s.type === 'league').map((s) => s.id))
  const bracketStage = [...stages].sort((a, b) => a.number - b.number).find((s) => s.type === 'single_elimination' || s.type === 'double_elimination') ?? null
  if (!poolStages.size && !bracketStage) fail('IMPORT_UNSUPPORTED')
  const double = bracketStage?.type === 'double_elimination'
  const groupOf = new Map(groups.map((g) => [g.id, g]))
  const roundOf = new Map(rounds.map((r) => [r.id, r]))
  const lastRound = new Map<string, number>()
  for (const r of rounds) lastRound.set(r.group_id, Math.max(lastRound.get(r.group_id) ?? 0, r.number))

  const out: ImportedMatch[] = []
  const inBracket = new Set<string>()
  for (const m of matches) {
    const g = groupOf.get(m.group_id)
    const r = roundOf.get(m.round_id)
    if (!g || !r) continue
    let stage: Stage | null = null
    if (poolStages.has(m.stage_id)) stage = { phase: 'pool', pool: g.name.slice(0, 40) || null }
    else if (bracketStage && m.stage_id === bracketStage.id) {
      const fromEnd = (lastRound.get(g.id) ?? r.number) - r.number
      if (!double) stage = { phase: 'single', roundFromEnd: fromEnd }
      else if (g.number === 1) stage = { phase: 'upper', roundFromEnd: fromEnd }
      else if (g.number === 2) stage = { phase: 'lower', roundFromEnd: fromEnd }
      else stage = { phase: 'grand_final', fromLower: false, reset: r.number > 1 }
      for (const o of m.opponents) if (o.participant) inBracket.add(o.participant.id)
    }
    if (!stage || stage.phase !== 'pool' && stage.phase !== 'grand_final' && stage.roundFromEnd > 12) continue
    const [a, b] = m.opponents
    if (m.type === 'bye' || !a?.participant || !b?.participant) continue
    const done = m.status === 'completed'
    out.push({
      key: `to:${m.id}`, stage, teamA: a.participant.id, teamB: b.participant.id, scoreA: done ? score(a.score) : null, scoreB: done ? score(b.score) : null,
      playedAt: m.played_at ?? m.scheduled_datetime ?? null, bo: null, done,
    })
  }
  const format: TournamentFormat = bracketStage ? (poolStages.size ? (double ? 'pools_double' : 'pools_single') : (double ? 'double_elim' : 'single_elim')) : 'league'
  const teams = participants.slice(0, 128).map((p) => ({ key: p.id, name: p.name.slice(0, 80), players: toPlayers(p.lineup.map((l) => ({ riotId: l.name }))) }))
  return {
    provider: 'toornament', tournamentId: link.tournamentId, url: link.url, divisions: [], divisionId: null,
    name: (t.full_name || t.name).slice(0, 80), startsOn: day(t.scheduled_date_start) ?? '', endsOn: day(t.scheduled_date_end) ?? day(t.scheduled_date_start) ?? '',
    format, teamCount: bracketStage ? (inBracket.size >= 2 ? Math.min(128, inBracket.size) : null) : Math.min(128, Math.max(2, teams.length)),
    boByPhase: null, teams, matches: out, rostersMissing: 0,
  }
}

/**
 * Reads a tournament through the proxy. Errors: IMPORT_INVALID (an answer of an unexpected shape), IMPORT_UNSUPPORTED,
 * NOT_FOUND. Rosters (Riot IDs, roles) only for the teams ours can still meet (reachableTeams): ourTeamKey when known
 * (a refresh), else the team named like the group (guessOurTeam); none when ours is unknown.
 */
export async function fetchImport(get: BracketGet, link: ImportLink, opts: { divisionId?: string | null; ourTeamKey?: string | null; groupName?: string } = {}): Promise<ImportedBracket> {
  const b = link.provider === 'leamateur' ? await leamateur(get, link, opts.divisionId ?? null) : await toornament(get, link)
  const our = opts.ourTeamKey !== undefined ? opts.ourTeamKey : opts.groupName ? guessOurTeam(b.teams, opts.groupName) : null
  return fillRosters(get, b, our)
}

/**
 * DECISIONS 06/12 « Confidentialité des tournois »: the teams ours can still meet. The whole bracket is kept (names,
 * scores), but rosters only for these:
 *  - in the pools (no bracket match of ours yet): the teams of our pool;
 *  - in a bracket: our current opponent, and the possible opponents of the next round (the teams of the match beside
 *    ours, its winner once played); after an upper-bracket final, the lower bracket's final; none once we are out.
 * A round's matches are taken in the order the page lists them (top to bottom): the match beside ours is its pair
 * (0–1, 2–3…). Refreshing as the tournament advances adds the next ones. Our own team is never in the set.
 */
export function reachableTeams(imp: Pick<ImportedBracket, 'teams' | 'matches'>, ourKey: string | null): Set<string> {
  const out = new Set<string>()
  if (!ourKey) return out
  const add = (k: string | null) => { if (k && k !== ourKey) out.add(k) }
  const winner = (m: ImportedMatch) => (m.done && m.scoreA !== null && m.scoreB !== null && m.scoreA !== m.scoreB ? (m.scoreA > m.scoreB ? m.teamA : m.teamB) : null)
  const both = (m: ImportedMatch) => { const w = winner(m); if (w) add(w); else { add(m.teamA); add(m.teamB) } }
  const ours = imp.matches.filter((m) => m.teamA === ourKey || m.teamB === ourKey)
  const bracket = ours.filter((m) => m.stage.phase !== 'pool')
  if (!bracket.length) {
    const poolOf = (st: Stage) => (st.phase === 'pool' ? st.pool ?? '' : null)
    const pools = new Set<string>(ours.map((m) => poolOf(m.stage)).filter((p): p is string => p !== null))
    const mine = imp.teams.find((t) => t.key === ourKey)?.pool
    if (mine) pools.add(mine)
    for (const t of imp.teams) if (t.pool && pools.has(t.pool)) add(t.key)
    for (const m of imp.matches) { const p = poolOf(m.stage); if (p !== null && pools.has(p)) { add(m.teamA); add(m.teamB) } }
    return out
  }
  // Our latest bracket match: the grand final, then the lower bracket (a team drops there), then the round nearest the end.
  const order = (m: ImportedMatch) => (m.stage.phase === 'grand_final' || m.stage.phase === 'third_place' ? -2 : m.stage.phase === 'lower' ? -1 : 0) * 100 + ('roundFromEnd' in m.stage ? m.stage.roundFromEnd : 0)
  const last = [...bracket].sort((a, b) => order(a) - order(b))[0]
  const w = winner(last)
  if (w && w !== ourKey) return out // Out (a loss in the upper bracket drops to the lower one: refreshed when that match is drawn).
  if (!w) add(last.teamA === ourKey ? last.teamB : last.teamA)
  const st = last.stage
  if (st.phase === 'grand_final' || st.phase === 'third_place' || st.phase === 'pool') return out
  const round = imp.matches.filter((m) => m.stage.phase === st.phase && 'roundFromEnd' in m.stage && m.stage.roundFromEnd === st.roundFromEnd)
  const beside = round[round.indexOf(last) ^ 1]
  if (beside) both(beside)
  if (st.phase === 'upper' && st.roundFromEnd === 0) for (const m of imp.matches) if (m.stage.phase === 'lower' && m.stage.roundFromEnd === 0) both(m)
  return out
}

/**
 * The rosters of the teams ours can still meet, and none of the others' (a Toornament lineup read with the bracket is
 * dropped). Leamateur: each reachable roster still empty is read through the proxy (4 at a time); Cyber TV5: once the
 * proxy says « too many », the rest are not asked and are counted. The staff picking another team reads its own path.
 */
export async function fillRosters(get: BracketGet | null, b: ImportedBracket, ourKey: string | null): Promise<ImportedBracket> {
  const reach = reachableTeams(b, ourKey)
  const teams = b.teams.map((t) => (reach.has(t.key) ? t : { ...t, players: [] }))
  let rostersMissing = 0
  if (b.provider === 'leamateur' && get) {
    const want = teams.filter((t) => reach.has(t.key) && t.players.length === 0)
    let limited = false
    const rosters = await pool(want, 4, async (t) => {
      if (limited) { rostersMissing++; return [] }
      try { return parse(leaRoster, (await get(`/leamateur/team/${t.key}`)).data).players.map((p) => ({ riotId: p.user?.summonerName, position: p.user?.position })) } catch (err) {
        if ((err as Error)?.message?.includes('IMPORT_RATE_LIMITED')) limited = true
        rostersMissing++
        return []
      }
    })
    want.forEach((t, i) => { t.players = toPlayers(rosters[i]) })
  }
  return { ...b, teams, rostersMissing, rostersFor: ourKey }
}

// ── The import source stored on the tournament ──────────────────────────────────────────────────────────────────

/** `{tournament}-{division}-{team}` (Leamateur) or `{tournament}-{participant}` (Toornament): enough to refresh. */
export function importSourceOf(b: Pick<ImportedBracket, 'provider' | 'tournamentId' | 'divisionId' | 'url'>, ourTeamKey: string | null): TournamentImportSource | null {
  // A bracket typed or read from a page has nothing to refresh from.
  if (b.provider === 'manual') return null
  const parts = b.provider === 'leamateur' ? [b.tournamentId, b.divisionId ?? '0', ourTeamKey ?? '0'] : [b.tournamentId, ourTeamKey ?? '0']
  return { provider: b.provider, url: b.url, externalId: parts.join('-') }
}

/** The link, division and our team back from a stored source (null when it is not an import of ours). */
export function readImportSource(src: TournamentImportSource | null | undefined): { link: ImportLink; divisionId: string | null; ourTeamKey: string | null } | null {
  if (!src?.url || !src.externalId) return null
  const link = parseImportLink(src.url)
  if (!link) return null
  const parts = src.externalId.split('-')
  if (parts[0] !== link.tournamentId) return null
  const key = (x: string | undefined) => (x && x !== '0' ? x : null)
  return link.provider === 'leamateur' ? { link, divisionId: key(parts[1]), ourTeamKey: key(parts[2]) } : { link, divisionId: null, ourTeamKey: key(parts[1]) }
}

/** The imported team closest to our group's name (exact, then contained), for the « notre équipe » default. */
export function guessOurTeam(teams: readonly ImportedTeam[], groupName: string): string | null {
  const n = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const g = n(groupName)
  if (!g) return null
  return teams.find((t) => n(t.name) === g)?.key ?? teams.find((t) => n(t.name).includes(g) || (n(t.name).length >= 3 && g.includes(n(t.name))))?.key ?? null
}

// ── The plan (pure) ─────────────────────────────────────────────────────────────────────────────────────────────

export interface ImportPlan {
  /**
   * Teams to create (no id) or complete, by name. Never deleted. The whole row is sent (the RPC replaces it): an
   * existing team keeps its name, OP.GG, pool, seed and players; imported players are only added (Cyber TV3).
   */
  teams: Array<{ id: string | null; key: string; input: TournamentTeamInput }>
  /**
   * Our matches. Matched after the teams are saved (their ids by key). An existing match keeps what the staff set — its
   * slot, date, format, opponent, result — and only gets what is empty (Cyber TV2): keepOpponentId wins over the key.
   */
  ourMatches: Array<{ id: string | null; input: TournamentMatchInput; opponentKey: string | null; keepOpponentId: string | null; result: { result: MatchResult; our: number | null; their: number | null } | null }>
  /** The full bracket. An existing match keeps its teams, its scores once one is set, and its date (Cyber TV1). */
  otherMatches: Array<{ id: string | null; input: TournamentOtherMatchInput; teamAKey: string; teamBKey: string; keepTeamIds: [string | null, string | null] | null }>
  /** Over the RPCs' limits, left out. */
  skipped: number
}

const lc = (s: string) => s.trim().toLowerCase()

/**
 * Cyber TV3: the staff's players first, as they are; then the imported ones whose Riot ID is not there yet, with their
 * role when it is free, else SUB. At most 10.
 */
export function mergePlayers(current: readonly TournamentTeamPlayer[], imported: readonly TournamentTeamPlayer[]): TournamentTeamPlayer[] {
  const out = [...current]
  const ids = new Set(current.map((p) => p.riotId.toLowerCase()))
  const roles = new Set(current.filter((p) => p.role !== 'SUB').map((p) => p.role))
  for (const p of imported) {
    if (out.length >= 10 || ids.has(p.riotId.toLowerCase())) continue
    const role: TeamPlayerRole = p.role !== 'SUB' && !roles.has(p.role) ? p.role : 'SUB'
    if (role !== 'SUB') roles.add(role)
    ids.add(p.riotId.toLowerCase())
    out.push({ riotId: p.riotId, role })
  }
  return out
}
const sameStage = (a: Stage | null | undefined, b: Stage | null | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/**
 * What the import writes, from what the tournament already has: teams by name (updated or added), our matches by
 * stage and opponent, the other matches by stage and pair of teams. A result already given is never overwritten;
 * a match placed on the Planning keeps its slot.
 */
export function planImport(
  existing: { teams: readonly TournamentTeam[]; matches: readonly TournamentMatch[]; others: readonly TournamentOtherMatch[] },
  imp: Pick<ImportedBracket, 'teams' | 'matches'>,
  ourTeamKey: string | null,
): ImportPlan {
  let skipped = 0
  const teamByName = new Map(existing.teams.map((t) => [lc(t.name), t]))
  const nameOfKey = new Map(imp.teams.map((t) => [t.key, t.name]))
  const teams: ImportPlan['teams'] = []
  // DECISIONS 06/12: rosters only of the teams ours can still meet (whatever the import carried).
  const reach = reachableTeams(imp, ourTeamKey)
  for (const t0 of imp.teams) {
    const t = reach.has(t0.key) ? t0 : { ...t0, players: [] }
    if (t.key === ourTeamKey) continue
    const cur = teamByName.get(lc(t.name))
    if (cur) {
      // TV3: the staff's roster stays; imported players it does not have are added (their role, or SUB if taken).
      const merged = mergePlayers(cur.players, t.players)
      // An empty pool is filled; one the staff set stays.
      const pool = cur.poolName ?? (t.pool ? t.pool.slice(0, 40) : null)
      if (merged.length === cur.players.length && pool === cur.poolName) continue
      teams.push({ id: cur.id, key: t.key, input: { name: cur.name, opponentKey: cur.opponentKey, opggUrl: cur.opggUrl, players: merged, poolName: pool, seed: cur.seed } })
      continue
    }
    if (existing.teams.length + teams.filter((x) => !x.id).length >= 128) { skipped++; continue }
    teams.push({ id: null, key: t.key, input: { name: t.name, players: t.players, ...(t.pool ? { poolName: t.pool.slice(0, 40) } : {}) } })
  }
  const ours: ImportPlan['ourMatches'] = []
  const others: ImportPlan['otherMatches'] = []
  let newOurs = 0
  const used = new Set<string>()
  let newOthers = 0
  for (const m of imp.matches) {
    if (!m.teamA || !m.teamB) continue
    const mine = ourTeamKey !== null && (m.teamA === ourTeamKey || m.teamB === ourTeamKey)
    if (mine) {
      const weA = m.teamA === ourTeamKey
      const oppKey = weA ? m.teamB : m.teamA
      const oppName = nameOfKey.get(oppKey)
      const oppId = oppName ? teamByName.get(lc(oppName))?.id ?? null : null
      // The same stage and opponent; else a match of that stage with no opponent yet (a pool has several matches).
      const cur = (oppId ? existing.matches.find((x) => !used.has(x.id) && sameStage(x.stage, m.stage) && x.opponentTeamId === oppId) : null)
        ?? existing.matches.find((x) => !used.has(x.id) && sameStage(x.stage, m.stage) && !x.opponentTeamId) ?? null
      if (cur) used.add(cur.id)
      const our = weA ? m.scoreA : m.scoreB
      const their = weA ? m.scoreB : m.scoreA
      const result: MatchResult | null = m.done && our !== null && their !== null && our !== their ? (our > their ? 'win' : 'loss') : null
      if (!cur && existing.matches.length + ++newOurs > 128) { skipped++; continue }
      const give = result && !cur?.result ? { result, our, their } : null
      if (cur) {
        // TV2: only what is empty is filled; with nothing to fill and no result to give, the row is not written.
        const fillDate = !cur.playedAt && !!m.playedAt
        const fillOpponent = !cur.opponentTeamId
        if (!fillDate && !fillOpponent && !give) continue
        ours.push({
          id: cur.id,
          input: { stage: cur.stage ?? m.stage, calendarEventId: cur.calendarEventId, playedAt: cur.playedAt ?? m.playedAt, bo: cur.bo },
          opponentKey: oppKey, keepOpponentId: cur.opponentTeamId, result: give,
        })
      } else {
        ours.push({
          id: null, input: { stage: m.stage, calendarEventId: null, playedAt: m.playedAt, ...(m.bo ? { bo: m.bo } : {}) },
          opponentKey: oppKey, keepOpponentId: null, result: give,
        })
      }
    } else {
      const names = [nameOfKey.get(m.teamA), nameOfKey.get(m.teamB)].map((x) => (x ? teamByName.get(lc(x))?.id ?? null : null))
      const cur = names[0] && names[1]
        ? existing.others.find((x) => sameStage(x.stage, m.stage) && ((x.teamAId === names[0] && x.teamBId === names[1]) || (x.teamAId === names[1] && x.teamBId === names[0]))) ?? null
        : null
      if (cur) {
        // TV1: a score already set (by the staff or an earlier import) is never rewritten nor cleared; only an empty
        // score or an empty date is filled. Nothing to fill: the row is not written.
        const flip = cur.teamAId !== names[0]
        const srcA = flip ? m.scoreB : m.scoreA
        const srcB = flip ? m.scoreA : m.scoreB
        const hasScore = cur.scoreA !== null || cur.scoreB !== null
        const fillScore = !hasScore && (srcA !== null || srcB !== null)
        const fillDate = !cur.playedAt && !!m.playedAt
        if (!fillScore && !fillDate) continue
        others.push({
          id: cur.id,
          input: { stage: cur.stage ?? m.stage, scoreA: hasScore ? cur.scoreA : srcA, scoreB: hasScore ? cur.scoreB : srcB, playedAt: cur.playedAt ?? m.playedAt },
          teamAKey: flip ? m.teamB : m.teamA, teamBKey: flip ? m.teamA : m.teamB, keepTeamIds: [cur.teamAId, cur.teamBId],
        })
        continue
      }
      if (existing.others.length + ++newOthers > 512) { skipped++; continue }
      others.push({
        id: null, input: { stage: m.stage, scoreA: m.scoreA, scoreB: m.scoreB, playedAt: m.playedAt },
        teamAKey: m.teamA, teamBKey: m.teamB, keepTeamIds: null,
      })
    }
  }
  return { teams, ourMatches: ours, otherMatches: others, skipped }
}

/** The tournament's settings from an import (what the setup dialog fills in). */
export function importedSettings(b: ImportedBracket): { name: string; startsOn: string; endsOn: string; format: TournamentFormat; teamCount: number | null; boByPhase: BoByPhase | null } {
  const teamCount = b.teamCount && b.teamCount >= 2 ? Math.min(128, b.teamCount) : null
  const bo = b.boByPhase ? Object.fromEntries(Object.entries(b.boByPhase).filter(([, v]) => isBestOf(v))) as BoByPhase : null
  return { name: b.name, startsOn: b.startsOn, endsOn: b.endsOn || b.startsOn, format: b.format, teamCount: teamCount && bracketSizeFor(teamCount) >= teamCount ? teamCount : null, boByPhase: bo }
}

// ── Writing the plan ────────────────────────────────────────────────────────────────────────────────────────────

/** The tournament calls applyImport uses (window.api's, or a test double). */
export interface ImportWriter {
  tournamentSaveTeam: (tournamentId: string, teamId: string | null, input: TournamentTeamInput) => Promise<string>
  tournamentSaveMatch: (tournamentId: string, matchId: string | null, input: TournamentMatchInput) => Promise<string>
  tournamentSaveOtherMatch: (tournamentId: string, matchId: string | null, input: TournamentOtherMatchInput) => Promise<string>
  tournamentSetResult: (matchId: string, result: MatchResult | null, ourScore?: number | null, theirScore?: number | null) => Promise<void>
}

/** Writes a plan: teams first (their ids by key), then our matches (and their result), then the other matches. */
export async function applyImport(api: ImportWriter, tournamentId: string, plan: ImportPlan, existingTeams: readonly TournamentTeam[], imp: Pick<ImportedBracket, 'teams'>): Promise<{ teams: number; matches: number; skipped: number }> {
  const idByKey = new Map<string, string>()
  const byName = new Map(existingTeams.map((t) => [lc(t.name), t.id]))
  for (const t of imp.teams) { const id = byName.get(lc(t.name)); if (id) idByKey.set(t.key, id) }
  for (const t of plan.teams) idByKey.set(t.key, await api.tournamentSaveTeam(tournamentId, t.id, t.input))
  let matches = 0
  for (const m of plan.ourMatches) {
    const opponentTeamId = m.keepOpponentId ?? (m.opponentKey ? idByKey.get(m.opponentKey) ?? null : null)
    const id = await api.tournamentSaveMatch(tournamentId, m.id, { ...m.input, opponentTeamId })
    if (m.result) await api.tournamentSetResult(id, m.result.result, m.result.our, m.result.their)
    matches++
  }
  for (const m of plan.otherMatches) {
    const [keepA, keepB] = m.keepTeamIds ?? [null, null]
    await api.tournamentSaveOtherMatch(tournamentId, m.id, { ...m.input, teamAId: keepA ?? idByKey.get(m.teamAKey) ?? null, teamBId: keepB ?? idByKey.get(m.teamBKey) ?? null })
    matches++
  }
  return { teams: plan.teams.length, matches, skipped: plan.skipped }
}

// ── The proxy call (desktop main process and web) ───────────────────────────────────────────────────────────────

/** The paths the app may ask (the Worker checks them again). */
const PATHS = [
  /^\/leamateur\/tournaments$/, /^\/leamateur\/calendar\/byTournament\/\d{1,20}$/, /^\/leamateur\/playoffs\/\d{1,20}$/, /^\/leamateur\/team\/\d{1,20}$/,
  /^\/toornament\/tournaments\/\d{1,20}(\/(participants|stages|groups|rounds|matches))?$/,
]
export const isBracketPath = (path: string) => PATHS.some((re) => re.test(path))
export const isBracketRange = (range: string | null | undefined) => range == null || /^(participants|groups|rounds|matches)=\d{1,5}-\d{1,5}$/.test(range)

/**
 * One GET on the Worker's /bracket route. Errors: LOGIN_REQUIRED, NOT_CONFIGURED (no proxy, or no Toornament key on
 * it), NOT_FOUND, IMPORT_RATE_LIMITED, IMPORT_FAILED.
 */
export async function bracketProxyGet(proxyBase: string, token: string | null, path: string, range: string | null | undefined, fetchImpl: typeof fetch = fetch): Promise<{ data: unknown; contentRange: string | null }> {
  if (!proxyBase) throw new Error('NOT_CONFIGURED')
  if (!token) throw new Error('LOGIN_REQUIRED')
  if (!isBracketPath(path) || !isBracketRange(range)) throw new Error('IMPORT_FAILED')
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (range) headers.Range = range
  let res: Response
  try { res = await fetchImpl(`${proxyBase.replace(/\/+$/, '')}/bracket${path}`, { headers }) } catch { throw new Error('IMPORT_FAILED') }
  if (res.status === 401) throw new Error('LOGIN_REQUIRED')
  if (res.status === 404) throw new Error('NOT_FOUND')
  if (res.status === 429) throw new Error('IMPORT_RATE_LIMITED')
  if (res.status === 503) throw new Error('NOT_CONFIGURED')
  if (res.status !== 200 && res.status !== 206) throw new Error('IMPORT_FAILED')
  let data: unknown
  try { data = await res.json() } catch { throw new Error('IMPORT_FAILED') }
  return { data, contentRange: res.headers.get('content-range') }
}
