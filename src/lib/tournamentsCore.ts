/**
 * Lot 26: tournaments and trophy rooms on Supabase, the same calls for the desktop's main process and the web
 * (src/lib/tournaments.ts). Reads go through the tables (RLS: the group's members; a player's own records), writes
 * through the RPCs of 20261204170000_tournaments.sql. A missing table or function (migration not applied) reads as
 * « no tournament » (null / []), never as an error.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { BestOf, Stage } from './bracketCore'
import type { GroupLogoImage } from './collab'
import type {
  MatchResult, PlayerTrophy, Tournament, TournamentBundle, TournamentInput, TournamentMatch, TournamentMatchInput,
  TournamentOtherMatch, TournamentOtherMatchInput, TournamentPlayerRecord, TournamentSeries, TournamentSeriesInput, TournamentTeam,
  TournamentTeamInput, TournamentWeek,
} from './tournaments'

type PgError = { message: string; code?: string } | null

/** The server has not the tables or functions yet (PGRST205 / 42P01, PGRST202 / 42883). */
export const notReady = (e: PgError | undefined) =>
  !!e && (['PGRST205', '42P01', 'PGRST202', '42883'].includes(e.code ?? '') || /could not find the (table|function)|does not exist/i.test(e.message ?? ''))

const CODES = ['FORBIDDEN', 'NOT_FOUND', 'INVALID', 'DUPLICATE', 'LIMIT'] as const
function fail(e: { message: string; code?: string }, fallback: string): never {
  const hit = CODES.find((c) => e.message?.includes(c))
  if (hit) throw new Error(hit)
  if (e.code === '42501') throw new Error('FORBIDDEN')
  throw new Error(e.message || fallback)
}

// ── Stage ⇄ row ─────────────────────────────────────────────────────────────

interface StageColumns { phase: string | null; pool_name: string | null; round_from_end: number | null; gf_from_lower: boolean; gf_reset: boolean }

/** A match row's stage for the bracket engine; null when none is set (or the row is unreadable). */
export function stageOfMatch(r: StageColumns): Stage | null {
  switch (r.phase) {
    case 'pool': return { phase: 'pool', pool: r.pool_name }
    case 'single': case 'upper': case 'lower':
      return r.round_from_end === null ? null : { phase: r.phase, roundFromEnd: r.round_from_end }
    case 'third_place': return { phase: 'third_place' }
    case 'grand_final': return { phase: 'grand_final', fromLower: !!r.gf_from_lower, reset: !!r.gf_reset }
    default: return null
  }
}

/** The RPC's stage fields from the bracket engine's stage. */
export function stageColumns(stage: Stage | null | undefined): StageColumns {
  const none = { phase: null, pool_name: null, round_from_end: null, gf_from_lower: false, gf_reset: false }
  if (!stage) return none
  switch (stage.phase) {
    case 'pool': return { ...none, phase: 'pool', pool_name: stage.pool?.trim() || null }
    case 'single': case 'upper': case 'lower': return { ...none, phase: stage.phase, round_from_end: stage.roundFromEnd }
    case 'third_place': return { ...none, phase: 'third_place' }
    case 'grand_final': return { ...none, phase: 'grand_final', gf_from_lower: stage.fromLower, gf_reset: stage.reset }
  }
}

// ── Reads ───────────────────────────────────────────────────────────────────

const toSeries = (r: any): TournamentSeries => ({ id: r.id, groupId: r.group_id, name: r.name, color: r.color, logoPath: r.logo_path ?? null })
const toTournament = (r: any): Tournament => ({
  id: r.id, groupId: r.group_id, seriesId: r.series_id ?? null, name: r.name, color: r.color, logoPath: r.logo_path ?? null,
  kind: r.kind, format: r.format, bracketSize: r.bracket_size ?? null, grandFinalReset: !!r.grand_final_reset,
  thirdPlaceMatch: !!r.third_place_match, startsOn: r.starts_on, endsOn: r.ends_on, gamesPerWeek: r.games_per_week ?? null,
  defaultBo: r.default_bo as BestOf, reminderWeekday: r.reminder_weekday ?? null, reminderHour: r.reminder_hour ?? null,
  status: r.status, finalPlaceFrom: r.final_place_from ?? null, finalPlaceTo: r.final_place_to ?? null, finishedAt: r.finished_at ?? null,
})
const toTeam = (r: any): TournamentTeam => ({
  id: r.id, tournamentId: r.tournament_id, name: r.name, opponentKey: r.opponent_key ?? null, opggUrl: r.opgg_url ?? null,
  players: Array.isArray(r.players) ? r.players : [], poolName: r.pool_name ?? null, seed: r.seed ?? null,
})
const toMatch = (r: any): TournamentMatch => ({
  id: r.id, tournamentId: r.tournament_id, calendarEventId: r.calendar_event_id ?? null, stage: stageOfMatch(r),
  opponentTeamId: r.opponent_team_id ?? null, bo: r.bo as BestOf, playedAt: r.played_at ?? null, ourScore: r.our_score ?? null, theirScore: r.their_score ?? null,
  result: r.result ?? null, resultSource: r.result_source ?? null, resultSetBy: r.result_set_by ?? null,
  askedLeadAt: r.asked_lead_at ?? null, askedManagerAt: r.asked_manager_at ?? null,
})
const toOtherMatch = (r: any): TournamentOtherMatch => ({
  id: r.id, tournamentId: r.tournament_id, stage: stageOfMatch(r), teamAId: r.team_a_id ?? null, teamBId: r.team_b_id ?? null,
  scoreA: r.score_a ?? null, scoreB: r.score_b ?? null, playedAt: r.played_at ?? null,
})
const toWeek = (r: any): TournamentWeek => ({ tournamentId: r.tournament_id, weekKey: r.week_key, state: r.state })
const toRecord = (r: any): TournamentPlayerRecord => ({
  tournamentId: r.tournament_id ?? null, userId: r.user_id ?? null, guestId: r.guest_id ?? null, displayName: r.display_name ?? null,
  gamesPlayed: r.games_played ?? 0, gamesTotal: r.games_total ?? 0, placeFrom: r.place_from ?? null, placeTo: r.place_to ?? null,
})

/** A group's tournaments in one call (six reads in parallel); null while the server has not the tables. */
export async function listTournaments(sb: SupabaseClient, groupId: string): Promise<TournamentBundle | null> {
  const [series, tournaments, teams, matches, records, others] = await Promise.all([
    sb.from('tournament_series').select('id, group_id, name, color, logo_path').eq('group_id', groupId).order('name'),
    sb.from('tournaments').select('*').eq('group_id', groupId).order('starts_on', { ascending: false }),
    sb.from('tournament_teams').select('id, tournament_id, name, opponent_key, opgg_url, players, pool_name, seed').eq('group_id', groupId),
    sb.from('tournament_matches').select('*').eq('group_id', groupId).order('created_at'),
    sb.from('tournament_player_records').select('tournament_id, user_id, guest_id, display_name, games_played, games_total, place_from, place_to').eq('group_id', groupId),
    sb.from('tournament_other_matches').select('*').eq('group_id', groupId).order('created_at'),
  ])
  for (const r of [series, tournaments, teams, matches, records, others]) {
    if (notReady(r.error)) return null
    if (r.error) fail(r.error, 'list tournaments')
  }
  const ids = (tournaments.data ?? []).map((t: { id: string }) => t.id)
  let weeks: TournamentWeek[] = []
  if (ids.length > 0) {
    const w = await sb.from('tournament_weeks').select('tournament_id, week_key, state').in('tournament_id', ids)
    if (w.error && !notReady(w.error)) fail(w.error, 'list tournament weeks')
    weeks = (w.data ?? []).map(toWeek)
  }
  return {
    series: (series.data ?? []).map(toSeries), tournaments: (tournaments.data ?? []).map(toTournament),
    teams: (teams.data ?? []).map(toTeam), matches: (matches.data ?? []).map(toMatch), otherMatches: (others.data ?? []).map(toOtherMatch), weeks,
    records: (records.data ?? []).map(toRecord),
  }
}

// ── Writes (RPCs) ───────────────────────────────────────────────────────────

async function rpc<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args)
  if (error) fail(error, fn)
  return data as T
}

export const saveSeries = (sb: SupabaseClient, groupId: string, seriesId: string | null, input: TournamentSeriesInput) =>
  rpc<string>(sb, 'save_tournament_series', { p_group: groupId, p_series: seriesId, p_name: input.name, p_color: input.color, p_logo_path: input.logoPath ?? null })
export const deleteSeries = (sb: SupabaseClient, seriesId: string) => rpc<void>(sb, 'delete_tournament_series', { p_series: seriesId })

/** The RPC's payload of a tournament (snake_case, nulls kept: the server replaces the whole row). */
export function tournamentPayload(input: TournamentInput): Record<string, unknown> {
  return {
    series_id: input.seriesId ?? null, name: input.name?.trim() || null, color: input.color ?? null, logo_path: input.logoPath ?? null,
    kind: input.kind, format: input.format, bracket_size: input.format === 'league' ? null : input.bracketSize ?? null,
    grand_final_reset: !!input.grandFinalReset, third_place_match: !!input.thirdPlaceMatch,
    starts_on: input.startsOn, ends_on: input.endsOn,
    games_per_week: input.kind === 'regular' ? input.gamesPerWeek ?? 1 : null, default_bo: input.defaultBo ?? 'bo3',
    reminder_weekday: input.kind === 'regular' ? input.reminderWeekday ?? null : null,
    reminder_hour: input.kind === 'regular' ? input.reminderHour ?? null : null,
    status: input.status ?? 'planned',
  }
}
export const saveTournament = (sb: SupabaseClient, groupId: string, tournamentId: string | null, input: TournamentInput) =>
  rpc<string>(sb, 'save_tournament', { p_group: groupId, p_tournament: tournamentId, p: tournamentPayload(input) })
export const deleteTournament = (sb: SupabaseClient, tournamentId: string) => rpc<void>(sb, 'delete_tournament', { p_tournament: tournamentId })
export const setReminder = (sb: SupabaseClient, tournamentId: string, weekday: number, hour: number) =>
  rpc<void>(sb, 'set_tournament_reminder', { p_tournament: tournamentId, p_weekday: weekday, p_hour: hour })

export const saveTeam = (sb: SupabaseClient, tournamentId: string, teamId: string | null, input: TournamentTeamInput) =>
  rpc<string>(sb, 'save_tournament_team', {
    p_tournament: tournamentId, p_team: teamId,
    p: {
      name: input.name, opponent_key: input.opponentKey ?? null, opgg_url: input.opggUrl ?? null,
      players: input.players.map((x) => ({ riotId: x.riotId.trim(), role: x.role })), pool_name: input.poolName ?? null, seed: input.seed ?? null,
    },
  })
export const deleteTeam = (sb: SupabaseClient, teamId: string) => rpc<void>(sb, 'delete_tournament_team', { p_team: teamId })

export const saveMatch = (sb: SupabaseClient, tournamentId: string, matchId: string | null, input: TournamentMatchInput) =>
  rpc<string>(sb, 'save_tournament_match', {
    p_tournament: tournamentId, p_match: matchId,
    p: {
      calendar_event_id: input.calendarEventId ?? null, opponent_team_id: input.opponentTeamId ?? null, played_at: input.playedAt ?? null,
      ...(input.bo ? { bo: input.bo } : {}), ...stageColumns(input.stage),
    },
  })
export const deleteMatch = (sb: SupabaseClient, matchId: string) => rpc<void>(sb, 'delete_tournament_match', { p_match: matchId })

/** Another teams' match (optional): only to draw the full bracket. */
export const saveOtherMatch = (sb: SupabaseClient, tournamentId: string, matchId: string | null, input: TournamentOtherMatchInput) =>
  rpc<string>(sb, 'save_tournament_other_match', {
    p_tournament: tournamentId, p_match: matchId,
    p: {
      team_a_id: input.teamAId ?? null, team_b_id: input.teamBId ?? null, score_a: input.scoreA ?? null, score_b: input.scoreB ?? null,
      played_at: input.playedAt ?? null, ...stageColumns(input.stage),
    },
  })
export const deleteOtherMatch = (sb: SupabaseClient, matchId: string) => rpc<void>(sb, 'delete_tournament_other_match', { p_match: matchId })

export const setResult = (sb: SupabaseClient, matchId: string, result: MatchResult | null, ourScore?: number | null, theirScore?: number | null) =>
  rpc<void>(sb, 'set_tournament_match_result', { p_match: matchId, p_result: result, p_our: ourScore ?? null, p_their: theirScore ?? null })
export const computeResult = (sb: SupabaseClient, matchId: string) =>
  rpc<{ wins: number; losses: number; state: 'win' | 'loss' | 'undetermined' | 'ambiguous' }>(sb, 'compute_tournament_match_result', { p_match: matchId })
export const skipWeek = (sb: SupabaseClient, tournamentId: string, weekKey?: string | null) =>
  rpc<void>(sb, 'skip_tournament_week', { p_tournament: tournamentId, p_week: weekKey ?? null })
export const finishTournament = (sb: SupabaseClient, tournamentId: string, placeFrom: number, placeTo?: number | null) =>
  rpc<void>(sb, 'finish_tournament', { p_tournament: tournamentId, p_place_from: placeFrom, p_place_to: placeTo ?? null })

// ── Trophy rooms (P11) ──────────────────────────────────────────────────────

export async function trophiesOf(sb: SupabaseClient, userId: string): Promise<PlayerTrophy[]> {
  const { data, error } = await sb.rpc('get_player_trophies', { p_user: userId })
  if (notReady(error)) return []
  if (error) fail(error, 'get player trophies')
  return Array.isArray(data) ? (data as PlayerTrophy[]) : []
}
export const setTrophiesPublic = (sb: SupabaseClient, isPublic: boolean) => rpc<boolean>(sb, 'set_my_trophies_public', { p_public: isPublic })
export async function getTrophiesPublic(sb: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await sb.from('user_trophy_settings').select('trophies_public').eq('user_id', userId).maybeSingle()
  if (notReady(error)) return false
  if (error) fail(error, 'get trophy settings')
  return !!(data as { trophies_public?: boolean } | null)?.trophies_public
}

/** The group logos' bucket and limit (collabCore.GROUP_LOGO_BUCKET / GROUP_LOGO_MAX_BYTES). */
const LOGO_BUCKET = 'group-logos'
export const TOURNAMENT_LOGO_MAX_BYTES = 512 * 1024
const LOGO_EXT: Record<GroupLogoImage['contentType'], string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }

/**
 * Uploads a tournament's logo into the group's folder: « <group>/tournaments/<uuid>.<ext> » (the path the RPCs accept).
 * A new name each time (a cached old logo never shows), returned for TournamentSeriesInput / TournamentInput.logoPath.
 */
export async function uploadTournamentLogo(sb: SupabaseClient, groupId: string, image: GroupLogoImage): Promise<string> {
  const ext = LOGO_EXT[image.contentType]
  if (!ext || image.bytes.byteLength === 0 || image.bytes.byteLength > TOURNAMENT_LOGO_MAX_BYTES) throw new Error('INVALID')
  if (!/^[0-9a-f-]{36}$/.test(groupId)) throw new Error('INVALID')
  const path = `${groupId}/tournaments/${crypto.randomUUID()}.${ext}`
  const up = await sb.storage.from(LOGO_BUCKET).upload(path, image.bytes, { contentType: image.contentType, cacheControl: '31536000', upsert: false })
  if (up.error) {
    const e = up.error as { message: string; statusCode?: string | number }
    if (/row-level security|unauthori[sz]ed|forbidden/i.test(e.message) || String(e.statusCode) === '403') throw new Error('FORBIDDEN')
    throw new Error(e.message || 'logo upload failed')
  }
  return path
}

/** The public address of a tournament logo (the group-logos bucket is public). */
export function tournamentLogoUrl(supabaseUrl: string, logoPath: string | null): string | null {
  if (!logoPath || !/^[0-9a-f-]{36}\/tournaments\/[0-9a-f-]{36}\.(webp|png|jpg)$/.test(logoPath)) return null
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/group-logos/${logoPath}`
}
