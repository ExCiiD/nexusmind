import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import { isSharedUnavailable } from './weeklyAwardsSharedCore'
import { povStartSec, povWatchUrl, YOUTUBE_ID_RE } from './sessionPovsCore'
import { emptyTierCounts, tierKeyOf, type MistakeOccurrence, type MistakeTier, type TierCounts } from './mistakeInsights'

/**
 * Team Mistake Lab (05/12/2026, DECISIONS 05/12 « Labo d'erreurs d'équipe », migration
 * supabase/migrations/20261205230000_team_mistake_lab.sql). Pure rules + the Supabase IO, shared by the desktop and
 * the web.
 *
 * The rule: a game counts only when at least TEAM_LAB_MIN_PLAYERS (5) players of the team's roster — starters and
 * subs, members or guests, by their verified puuids — are on the same side. Each player's app sends, for its OWN games
 * that pass the rule, the minimal lines of its mistakes (detected or tagged); the server checks the rule again against
 * the roster it holds (submit_team_lab_game). Solo games, or games with fewer than 5 roster players, never enter.
 */

/** Keep equal to private.team_lab_min_players() in the migration. */
export const TEAM_LAB_MIN_PLAYERS = 5
/** The server keeps 120 days; the Lab shows 90 at most. */
export const TEAM_LAB_KEEP_DAYS = 120
/** Mistakes per game the server accepts. */
export const TEAM_LAB_MAX_MISTAKES = 200

const PUUID_RE = /^[A-Za-z0-9_-]{20,100}$/
const MATCH_RE = /^[A-Z0-9]{2,6}_[0-9]{4,20}$/
const SLUG_RE = /^[a-z0-9-]{1,64}$/
const CATEGORIES = ['macro', 'micro', 'vision', 'economy', 'draft'] as const
const ROLES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const
const TIERS: readonly MistakeTier[] = ['fatal', 'critical', 'medium', 'trivial']

// ── Roster ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface TeamLabPlayer {
  /** Member user id, or `guest:<id>` (sessionRosterCore.guestKey). */
  key: string
  /** Null for a guest (a guest has no app: they count in the five, they send nothing). */
  userId: string | null
  name: string
  /** Server-verified puuids (main and linked accounts). */
  puuids: string[]
  /**
   * 11/12 (migration 20261211120000): a teammate's app may detect and send this player's mistakes (a member of the
   * roster who shares their reviews and did not refuse it in Paramètres). Absent on an older server: false.
   */
  detect?: boolean
}

export interface TeamLabRoster {
  min: number
  /** My key when I am a roster player of the group, else null. */
  me: string | null
  players: TeamLabPlayer[]
}

export function parseTeamLabRoster(raw: unknown): TeamLabRoster | null {
  const o = raw as { min?: unknown; me?: unknown; players?: unknown } | null
  if (!o || typeof o !== 'object' || !Array.isArray(o.players)) return null
  const players: TeamLabPlayer[] = []
  for (const p of o.players as Array<Record<string, unknown>>) {
    if (!p || typeof p.key !== 'string') continue
    const puuids = Array.isArray(p.puuids) ? (p.puuids as unknown[]).filter((x): x is string => typeof x === 'string' && PUUID_RE.test(x)) : []
    players.push({ key: p.key, userId: typeof p.userId === 'string' ? p.userId : null, name: typeof p.name === 'string' && p.name ? p.name : '?', puuids, ...(typeof p.detect === 'boolean' ? { detect: p.detect } : {}) })
  }
  return { min: typeof o.min === 'number' && o.min > 0 ? o.min : TEAM_LAB_MIN_PLAYERS, me: typeof o.me === 'string' ? o.me : null, players }
}

/** The roster players on a side (each player once, whatever the account they played on). */
export function rosterKeysOnSide(allies: readonly string[], roster: readonly Pick<TeamLabPlayer, 'key' | 'puuids'>[]): string[] {
  const side = new Set(allies)
  return [...new Set(roster.filter((p) => p.puuids.some((x) => side.has(x))).map((p) => p.key))].sort()
}

/**
 * 11/12 (« Labo d'équipe : tout le roster »): the teammates this app detects mistakes for in one of my games: the
 * other roster players on my side who have an account and allow it (`detect`). Guests never (no account to consent).
 */
export function peerTargets(allies: readonly string[], roster: readonly TeamLabPlayer[], myUserId: string): TeamLabPlayer[] {
  const side = new Set(allies)
  return roster.filter((p) => p.userId && p.userId !== myUserId && p.detect === true && p.puuids.some((x) => side.has(x)))
}

/** The rule of the Team Lab: at least `min` roster players (starters and subs) together on one side. */
export function isTeamLabGame(allies: readonly string[], roster: readonly Pick<TeamLabPlayer, 'key' | 'puuids'>[], min = TEAM_LAB_MIN_PLAYERS): boolean {
  return rosterKeysOnSide(allies, roster).length >= min
}

// ── The player's side of a Riot match ──────────────────────────────────────────────────────────────────────────

export interface TeamLabSide {
  /** My puuid in this game (one of `myPuuids`). */
  puuid: string
  /** The five puuids of my side, me included, sorted. */
  allies: string[]
  win: boolean
  champion: string
  role: (typeof ROLES)[number] | null
  durationSec: number
  /** ISO date the game started. */
  playedAt: string
}

/**
 * My side of a Riot match (match-v5 body): null when none of my puuids played it or the side is not five players
 * (a remake read short, Arena…).
 */
export function sideOfMatch(match: unknown, myPuuids: readonly string[]): TeamLabSide | null {
  const info = (match as { info?: Record<string, unknown> } | null)?.info
  const parts = Array.isArray(info?.participants) ? (info!.participants as Array<Record<string, unknown>>) : []
  const mine = new Set(myPuuids)
  const me = parts.find((p) => typeof p.puuid === 'string' && mine.has(p.puuid))
  if (!me) return null
  const allies = parts.filter((p) => p.teamId === me.teamId && typeof p.puuid === 'string').map((p) => p.puuid as string)
  if (allies.length !== 5 || new Set(allies).size !== 5 || !allies.every((x) => PUUID_RE.test(x))) return null
  const role = String(me.teamPosition || me.individualPosition || '').toUpperCase()
  const start = Number(info?.gameStartTimestamp ?? info?.gameCreation)
  const duration = Number(info?.gameDuration)
  return {
    puuid: me.puuid as string,
    allies: [...allies].sort(),
    win: me.win === true,
    champion: String(me.championName ?? ''),
    role: (ROLES as readonly string[]).includes(role) ? (role as TeamLabSide['role']) : null,
    // match-v5 gives seconds; very old bodies gave milliseconds.
    durationSec: Number.isFinite(duration) ? Math.round(duration > 20000 ? duration / 1000 : duration) : 0,
    playedAt: Number.isFinite(start) && start > 0 ? new Date(start).toISOString() : '',
  }
}

// ── What a player's app sends ──────────────────────────────────────────────────────────────────────────────────

export interface TeamLabGamePayload {
  matchId: string
  puuid: string
  champion: string
  role: string | null
  win: boolean
  playedAt: string
  durationSec: number
  allies: string[]
  hasVideo: boolean
}

export interface TeamLabMistakePayload {
  slug: string
  label: string
  category: string
  gameTimeSec: number
  severity: number
  tier: MistakeTier | null
  gold: number | null
  garbageTime: boolean
  autoDetected: boolean
  hasVideo: boolean
}

export interface TeamLabPayload { game: TeamLabGamePayload; mistakes: TeamLabMistakePayload[] }

const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : 0)))

/**
 * The lines a player sends for one of their games, or null when it must not be sent: not a match id, not a team
 * game, or a date out of the kept window. Only minimal fields: no note, no free text but the tag's own label.
 */
export function teamLabPayload(
  matchId: string,
  side: TeamLabSide,
  roster: readonly Pick<TeamLabPlayer, 'key' | 'puuids'>[],
  occ: ReadonlyArray<Pick<MistakeOccurrence, 'tag' | 'gameTimeSec' | 'severity' | 'tier' | 'gold' | 'garbageTime' | 'autoDetected' | 'recordingId'>>,
  hasVideo: boolean,
  now = Date.now(),
  min = TEAM_LAB_MIN_PLAYERS,
): TeamLabPayload | null {
  if (!MATCH_RE.test(matchId) || !side.playedAt) return null
  const at = Date.parse(side.playedAt)
  if (!Number.isFinite(at) || at < now - TEAM_LAB_KEEP_DAYS * 86_400_000 || at > now + 5 * 60_000) return null
  if (!isTeamLabGame(side.allies, roster, min)) return null
  const champion = side.champion.replace(/[^A-Za-z0-9]/g, '').slice(0, 32)
  if (!champion) return null
  const mistakes = [...occ]
    .sort((a, b) => a.gameTimeSec - b.gameTimeSec || a.tag.slug.localeCompare(b.tag.slug))
    .filter((o) => SLUG_RE.test(o.tag.slug))
    .slice(0, TEAM_LAB_MAX_MISTAKES)
    .map((o) => ({
      slug: o.tag.slug,
      label: (o.tag.label || o.tag.slug).trim().slice(0, 60) || o.tag.slug,
      category: (CATEGORIES as readonly string[]).includes(o.tag.category) ? o.tag.category : 'macro',
      gameTimeSec: clampInt(o.gameTimeSec, 0, 7200),
      severity: clampInt(o.severity, 1, 3),
      tier: o.tier && TIERS.includes(o.tier) ? o.tier : null,
      gold: typeof o.gold === 'number' && Number.isFinite(o.gold) ? clampInt(o.gold, -50000, 50000) : null,
      garbageTime: !!o.garbageTime,
      autoDetected: !!o.autoDetected,
      hasVideo: !!o.recordingId,
    }))
  return {
    game: {
      matchId, puuid: side.puuid, champion, role: side.role, win: side.win, playedAt: new Date(at).toISOString(),
      durationSec: clampInt(side.durationSec, 0, 7200), allies: side.allies, hasVideo,
    },
    mistakes,
  }
}

/** A short stable signature of a payload: the app sends a game again only when it changed. */
export function payloadSignature(p: TeamLabPayload): string {
  const s = JSON.stringify(p)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${s.length}:${(h >>> 0).toString(36)}`
}

// ── What the Lab reads ─────────────────────────────────────────────────────────────────────────────────────────

export interface TeamLabGame {
  matchId: string
  userId: string
  champion: string
  role: string | null
  win: boolean
  playedAt: string
  durationSec: number
  rosterKeys: string[]
  hasVideo: boolean
  /** 11/12: null = the player's own line; a user id = detected for the player by that teammate's app. */
  submittedBy?: string | null
}

export interface TeamLabMistake {
  matchId: string
  userId: string
  ord: number
  slug: string
  label: string
  category: string
  gameTimeSec: number
  severity: number
  tier: MistakeTier | null
  gold: number | null
  garbageTime: boolean
  autoDetected: boolean
  hasVideo: boolean
}

/** A YouTube video of one of a player's games the viewer may read (game_vod_links: staff only, under consent). */
export interface TeamLabVod { userId: string; matchId: string; youtubeVideoId: string; videoOffsetSec: number | null }

export interface TeamLabData {
  /** False while the migration is not applied: the page says the Lab is not open yet. */
  available: boolean
  roster: TeamLabRoster | null
  games: TeamLabGame[]
  mistakes: TeamLabMistake[]
  vods: TeamLabVod[]
  myUserId: string | null
  /** Desktop only: my local recording of a match (match id → recording id), to rewatch my own mistakes. */
  myRecordings: Record<string, string>
}

export const EMPTY_TEAM_LAB: TeamLabData = { available: true, roster: null, games: [], mistakes: [], vods: [], myUserId: null, myRecordings: {} }

/** Where an occurrence can be rewatched. */
export type TeamLabReplay =
  | { kind: 'local'; recordingId: string }
  | { kind: 'youtube'; url: string }
  | { kind: 'elsewhere' }
  | { kind: 'none' }

export interface TeamOccurrence extends MistakeOccurrence {
  matchId: string
  player: { userId: string; name: string }
  mine: boolean
  replay: TeamLabReplay
  /** 11/12 (Cyber, confidentialité): detected by this teammate's app (their name), null for the player's own line. */
  detectedBy?: string | null
}

/**
 * The Lab's occurrences: one per shared mistake, shaped like the solo Lab's (MistakeOccurrence) so its rankings,
 * phases and tiers apply as they are. `game.id` is the MATCH (a team game), so the counts per game are per team game.
 */
/**
 * The result of each match by the majority of its copies (Cyber LB2: the server accepts every author's own line, so
 * copies may disagree; equal votes keep the first copy's result).
 */
export function majorityWins(games: readonly Pick<TeamLabGame, 'matchId' | 'win'>[]): Map<string, { win: boolean; disputed: boolean }> {
  const votes = new Map<string, { yes: number; no: number; first: boolean }>()
  for (const g of games) {
    const v = votes.get(g.matchId) ?? { yes: 0, no: 0, first: g.win }
    if (g.win) v.yes++; else v.no++
    votes.set(g.matchId, v)
  }
  return new Map([...votes].map(([id, v]) => [id, { win: v.yes === v.no ? v.first : v.yes > v.no, disputed: v.yes > 0 && v.no > 0 }]))
}

export function teamOccurrences(data: Pick<TeamLabData, 'roster' | 'games' | 'mistakes' | 'vods' | 'myUserId' | 'myRecordings'>): TeamOccurrence[] {
  const names = new Map((data.roster?.players ?? []).filter((p) => p.userId).map((p) => [p.userId!, p.name]))
  const games = new Map(data.games.map((g) => [`${g.matchId}|${g.userId}`, g]))
  const results = majorityWins(data.games)
  const vods = new Map(data.vods.filter((v) => YOUTUBE_ID_RE.test(v.youtubeVideoId)).map((v) => [`${v.matchId}|${v.userId}`, v]))
  const out: TeamOccurrence[] = []
  for (const m of data.mistakes) {
    const g = games.get(`${m.matchId}|${m.userId}`)
    if (!g) continue
    const mine = !!data.myUserId && m.userId === data.myUserId
    const local = mine ? data.myRecordings[m.matchId] : undefined
    const vod = vods.get(`${m.matchId}|${m.userId}`)
    // 10 s before the moment, as the solo Lab's « Revoir » (playbackWindow) does for most tags.
    const replay: TeamLabReplay = local
      ? { kind: 'local', recordingId: local }
      : vod ? { kind: 'youtube', url: povWatchUrl(vod.youtubeVideoId, povStartSec(Math.max(0, m.gameTimeSec - 10), vod.videoOffsetSec)) }
      : m.hasVideo || g.hasVideo ? { kind: 'elsewhere' } : { kind: 'none' }
    out.push({
      id: `${m.matchId}:${m.userId}:${m.ord}`,
      matchId: m.matchId,
      player: { userId: m.userId, name: names.get(m.userId) ?? '?' },
      mine,
      replay,
      detectedBy: g.submittedBy ? names.get(g.submittedBy) ?? '?' : null,
      tag: { id: m.slug, slug: m.slug, label: m.label, category: m.category, color: null },
      severity: m.severity,
      gameTimeSec: m.gameTimeSec,
      autoDetected: m.autoDetected,
      note: null,
      recordingId: local ?? null,
      garbageTime: m.garbageTime,
      tier: m.tier,
      tierReason: null,
      gold: m.gold,
      game: { id: m.matchId, champion: g.champion, opponentChampion: null, win: results.get(m.matchId)?.win ?? g.win, gameEndAt: new Date(Date.parse(g.playedAt) + g.durationSec * 1000).toISOString(), duration: g.durationSec },
    })
  }
  return out
}

/** One team game: the match, its date and result, the players who sent their mistakes for it. */
export interface TeamGame { matchId: string; playedAt: string; win: boolean; userIds: string[]; /** Its copies disagree on the result (Cyber LB2). */ disputed: boolean }

/** The team games in the window, oldest first (a match sent by several players stands once). */
export function teamGames(games: readonly TeamLabGame[], days: number, now = Date.now()): TeamGame[] {
  const since = now - days * 86_400_000
  const results = majorityWins(games)
  const byMatch = new Map<string, TeamGame>()
  for (const g of games) {
    if (Date.parse(g.playedAt) < since) continue
    const r = results.get(g.matchId)
    const e = byMatch.get(g.matchId) ?? { matchId: g.matchId, playedAt: g.playedAt, win: r?.win ?? g.win, userIds: [], disputed: !!r?.disputed }
    if (!e.userIds.includes(g.userId)) e.userIds.push(g.userId)
    byMatch.set(g.matchId, e)
  }
  return [...byMatch.values()].sort((a, b) => a.playedAt.localeCompare(b.playedAt) || a.matchId.localeCompare(b.matchId))
}

export interface PlayerLabRow {
  userId: string
  name: string
  /** Team games this player sent. */
  games: number
  count: number
  /** Mistakes per team game of this player (one decimal). */
  perGame: number
  tiers: TierCounts
  /** Their most frequent mistake (slug), null without any. */
  topSlug: string | null
  topLabel: string | null
  topCount: number
  /** Count per tag slug. */
  bySlug: Record<string, number>
}

/** Why a roster player has no row in the Lab. */
export type LabAbsence = 'noApp' | 'noGames' | 'refused'

/**
 * v2.0 feedback (11/12, « le Labo ne montre que 2 joueurs »): each player's mistakes are detected by their own app on
 * their own games and sent by it (submit_team_lab_game refuses another player's game). So the Lab covers the roster
 * players who run Ascend and share their reviews; this says who is covered and why the others are not.
 * `noApp`: a guest (no account, so no app); `noGames`: an account that sent no team game in the window (Ascend not
 * running on their PC, or « partager mes reviews » off).
 * 11/12: a teammate's app now detects for the others too; `refused`: the server says no teammate may (`detect` false:
 * the player refused it in Paramètres, or does not share their reviews with the group).
 */
export function labCoverage(roster: readonly Pick<TeamLabPlayer, 'key' | 'userId' | 'name' | 'detect'>[], games: readonly Pick<TeamLabGame, 'userId' | 'matchId'>[], matchIds?: ReadonlySet<string>): {
  covered: string[]; absent: Array<{ key: string; name: string; why: LabAbsence }>
} {
  const senders = new Set(games.filter((g) => !matchIds || matchIds.has(g.matchId)).map((g) => g.userId))
  const covered: string[] = []
  const absent: Array<{ key: string; name: string; why: LabAbsence }> = []
  for (const p of roster) {
    if (p.userId && senders.has(p.userId)) covered.push(p.name)
    else absent.push({ key: p.key, name: p.name, why: !p.userId ? 'noApp' : p.detect === false ? 'refused' : 'noGames' })
  }
  return { covered, absent }
}

/**
 * The mistakes per player: games sent, count, per game, tiers, their most frequent mistake and their count per tag.
 * Every roster player who sent a team game shows, even with no mistake; most mistakes per game first.
 */
export function playerBreakdown(occ: readonly TeamOccurrence[], games: readonly TeamLabGame[], matchIds: ReadonlySet<string>, names: ReadonlyMap<string, string>): PlayerLabRow[] {
  const rows = new Map<string, PlayerLabRow>()
  const row = (userId: string) => {
    let r = rows.get(userId)
    if (!r) {
      r = { userId, name: names.get(userId) ?? '?', games: 0, count: 0, perGame: 0, tiers: emptyTierCounts(), topSlug: null, topLabel: null, topCount: 0, bySlug: {} }
      rows.set(userId, r)
    }
    return r
  }
  for (const g of games) if (matchIds.has(g.matchId)) row(g.userId).games++
  const labels = new Map<string, string>()
  for (const o of occ) {
    const r = row(o.player.userId)
    r.count++
    r.tiers[tierKeyOf(o)]++
    r.bySlug[o.tag.slug] = (r.bySlug[o.tag.slug] ?? 0) + 1
    labels.set(o.tag.slug, o.tag.label)
  }
  for (const r of rows.values()) {
    r.perGame = r.games > 0 ? Math.round((r.count / r.games) * 10) / 10 : 0
    const top = Object.entries(r.bySlug).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]
    if (top) { r.topSlug = top[0]; r.topLabel = labels.get(top[0]) ?? top[0]; r.topCount = top[1] }
  }
  return [...rows.values()].sort((a, b) => b.perGame - a.perGame || b.count - a.count || a.name.localeCompare(b.name))
}

export interface TeamTrendPoint {
  /** « #n », n counted over the games shown. */
  label: string
  matchId: string
  win: boolean
  /** Mistakes of each followed tag in that game (all players). */
  counts: Record<string, number>
  /** All the (scoped) mistakes of that game. */
  total: number
}

/**
 * The evolution over the last team games (oldest → newest, `last` at most): one point per team game, even without
 * a mistake, so a clean game shows as 0.
 */
export function teamTrend(occ: readonly TeamOccurrence[], games: readonly TeamGame[], slugs: readonly string[], last = 15): TeamTrendPoint[] {
  const shown = games.slice(-last)
  return shown.map((g, i) => {
    const inGame = occ.filter((o) => o.matchId === g.matchId)
    const counts: Record<string, number> = {}
    for (const s of slugs) counts[s] = inGame.filter((o) => o.tag.slug === s).length
    return { label: `#${i + 1}`, matchId: g.matchId, win: g.win, counts, total: inGame.length }
  })
}

/** Compares the first and second half of the shown games: mistakes per game before → after (null below 4 games). */
export function trendDelta(points: readonly TeamTrendPoint[]): { before: number; after: number } | null {
  if (points.length < 4) return null
  const half = Math.floor(points.length / 2)
  const avg = (p: readonly TeamTrendPoint[]) => Math.round((p.reduce((a, x) => a + x.total, 0) / p.length) * 10) / 10
  return { before: avg(points.slice(0, half)), after: avg(points.slice(half)) }
}

// ── IO (desktop main process and web) ──────────────────────────────────────────────────────────────────────────

export async function fetchTeamLabRoster(sb: SupabaseClient, groupId: string): Promise<TeamLabRoster | null> {
  const { data, error } = await sb.rpc('team_lab_roster', { p_group: groupId })
  if (error) throw error
  return parseTeamLabRoster(data)
}

export async function submitTeamLabGame(sb: SupabaseClient, groupId: string, payload: TeamLabPayload): Promise<void> {
  const { error } = await sb.rpc('submit_team_lab_game', { p_group: groupId, p_game: payload.game, p_mistakes: payload.mistakes })
  if (error) throw error
}

/** 11/12: a teammate's detections for one game; `stored: false` when the player's own line or another copy is there. */
export async function submitTeamLabPeerGame(sb: SupabaseClient, groupId: string, targetUserId: string, payload: TeamLabPayload): Promise<{ stored: boolean; reason: string | null }> {
  const { data, error } = await sb.rpc('submit_team_lab_peer_game', { p_group: groupId, p_target: targetUserId, p_game: payload.game, p_mistakes: payload.mistakes })
  if (error) throw error
  const r = data as { stored?: boolean; reason?: string } | null
  return { stored: r?.stored === true, reason: typeof r?.reason === 'string' ? r.reason : null }
}

export type DetectionVerdict = { kind: 'dismiss' } | { kind: 'tier'; tier: MistakeTier } | { kind: 'dismissGame' }

/** 11/12: the player's verdict on a mistake a teammate's app detected for them (or on the whole game). */
export async function reviewTeamLabDetection(sb: SupabaseClient, groupId: string, matchId: string, slug: string | null, gameTimeSec: number | null, v: DetectionVerdict): Promise<number> {
  const whole = v.kind === 'dismissGame'
  const { data, error } = await sb.rpc('review_team_lab_detection', {
    p_group: groupId, p_match: matchId, p_slug: whole ? null : slug, p_game_time: whole ? null : gameTimeSec,
    p_verdict: v.kind === 'tier' ? 'tier' : 'dismissed', p_tier: v.kind === 'tier' ? v.tier : null,
  })
  if (error) fail(error, 'team lab review')
  return typeof data === 'number' ? data : 0
}

/** 11/12: whether my teammates' apps may detect my mistakes (Paramètres); null while the server has no such setting. */
export async function getTeamLabPeerDetection(sb: SupabaseClient, myUserId: string | null): Promise<boolean | null> {
  if (!myUserId) return null
  const { data, error } = await sb.from('team_lab_peer_optout').select('user_id').eq('user_id', myUserId).maybeSingle()
  if (error) { if (isSharedUnavailable(error)) return null; fail(error, 'team lab peer setting') }
  return !data
}

export async function setTeamLabPeerDetection(sb: SupabaseClient, allow: boolean): Promise<boolean> {
  const { data, error } = await sb.rpc('set_team_lab_peer_detection', { p_allow: allow })
  if (error) fail(error, 'team lab peer setting')
  return data === true
}

export async function forgetTeamLab(sb: SupabaseClient, groupId: string | null): Promise<void> {
  const { error } = await sb.rpc('forget_team_lab', { p_group: groupId })
  if (error) fail(error, 'team lab forget')
}

type GameRow = { match_id: string; user_id: string; champion: string; role: string | null; win: boolean; played_at: string; duration_sec: number; roster_keys: string[] | null; has_video: boolean; submitted_by?: string | null }
type MistakeRow = { match_id: string; user_id: string; ord: number; tag_slug: string; tag_label: string; tag_category: string; game_time_sec: number; severity: number; tier: string | null; gold: number | null; garbage_time: boolean; auto_detected: boolean; has_video: boolean }

/**
 * The Lab of a group over the last `days`: the roster, the team games and their mistakes (RLS: roster players and
 * staff, only the authors who share their reviews), and the YouTube videos of those games the viewer may read.
 * `available: false` while the migration is not applied.
 */
export async function loadTeamLab(sb: SupabaseClient, groupId: string, days: number, myUserId: string | null, now = Date.now()): Promise<TeamLabData> {
  const since = new Date(now - Math.min(Math.max(1, days), TEAM_LAB_KEEP_DAYS) * 86_400_000).toISOString()
  let roster: TeamLabRoster | null
  try {
    roster = await fetchTeamLabRoster(sb, groupId)
  } catch (err) {
    if (isSharedUnavailable(err)) return { ...EMPTY_TEAM_LAB, available: false, myUserId }
    throw err
  }
  const COLS = 'match_id, user_id, champion, role, win, played_at, duration_sec, roster_keys, has_video'
  const read = (cols: string) => sb.from('team_lab_games').select(cols)
    .eq('group_id', groupId).gte('played_at', since).order('played_at', { ascending: false }).limit(2000)
  // 11/12: submitted_by comes with the migration 20261211120000; a server without it still reads the Lab.
  let games = await read(`${COLS}, submitted_by`)
  if (games.error && /submitted_by/.test(games.error.message ?? '')) games = await read(COLS)
  if (games.error) fail(games.error, 'team lab games')
  const gameRows = (games.data ?? []) as unknown as GameRow[]
  const matchIds = [...new Set(gameRows.map((g) => g.match_id))]
  const mistakeRows: MistakeRow[] = []
  // Bounded IN lists (URL length).
  for (let i = 0; i < matchIds.length; i += 100) {
    const r = await sb.from('team_lab_mistakes')
      .select('match_id, user_id, ord, tag_slug, tag_label, tag_category, game_time_sec, severity, tier, gold, garbage_time, auto_detected, has_video')
      .eq('group_id', groupId).in('match_id', matchIds.slice(i, i + 100)).limit(20000)
    if (r.error) fail(r.error, 'team lab mistakes')
    mistakeRows.push(...((r.data ?? []) as MistakeRow[]))
  }
  // The videos the viewer may read (staff, under the author's consent); a player reads none of the others' here.
  const vods: TeamLabVod[] = []
  const authors = [...new Set(gameRows.map((g) => g.user_id))]
  if (matchIds.length > 0 && authors.length > 0) {
    for (let i = 0; i < matchIds.length; i += 100) {
      const r = await sb.from('game_vod_links').select('user_id, match_id, youtube_video_id, video_offset_sec')
        .in('match_id', matchIds.slice(i, i + 100)).in('user_id', authors)
      if (r.error) break // older server without the table: no links
      for (const v of (r.data ?? []) as Array<{ user_id: string; match_id: string; youtube_video_id: string; video_offset_sec: number | string | null }>) {
        vods.push({ userId: v.user_id, matchId: v.match_id, youtubeVideoId: v.youtube_video_id, videoOffsetSec: v.video_offset_sec == null ? null : Number(v.video_offset_sec) })
      }
    }
  }
  return {
    available: true,
    roster,
    myUserId,
    myRecordings: {},
    vods,
    games: gameRows.map((g) => ({
      matchId: g.match_id, userId: g.user_id, champion: g.champion, role: g.role, win: g.win, playedAt: g.played_at,
      durationSec: g.duration_sec, rosterKeys: g.roster_keys ?? [], hasVideo: g.has_video, submittedBy: g.submitted_by ?? null,
    })),
    mistakes: mistakeRows.map((m) => ({
      matchId: m.match_id, userId: m.user_id, ord: m.ord, slug: m.tag_slug, label: m.tag_label, category: m.tag_category,
      gameTimeSec: m.game_time_sec, severity: m.severity, tier: (TIERS as readonly string[]).includes(m.tier ?? '') ? (m.tier as MistakeTier) : null,
      gold: m.gold, garbageTime: m.garbage_time, autoDetected: m.auto_detected, hasVideo: m.has_video,
    })),
  }
}
