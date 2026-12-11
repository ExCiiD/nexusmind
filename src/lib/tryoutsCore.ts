import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import { normalizePlatform } from './riotRegionCore'
import { buildRoster, fromGroupRosterRows, normalizeSelection, parseGuestInput, rolesFromLegacy, sortRoster, type GroupRosterRow, type RosterMemberRow } from './tryoutsLogic'
import type {
  GuestAddResult, GuestGame, GuestPatch, GuestPlayer, GuestResolveStatus, Lineup, NewGuestInput, RosterEntry, RosterRole,
} from './trials'

/**
 * Guest players, starters / subs and the team stats selection (29/11/2026, docs/contracts/tryouts.md), over
 * Supabase. Shared by the desktop main process and the web: the same calls on both. Every write goes through an
 * RPC or the resolve-guest-puuid Edge Function (migration 20261129200000_tryouts_guests_lineup), so the rights
 * (owner, coach, manager) are checked server side. Before the migration is applied the reads come back empty and
 * the writes fail with NOT_AVAILABLE.
 */

/** Table or column missing: the migration is not applied yet. */
const isMissing = (e: { code?: string } | null) => e?.code === '42P01' || e?.code === 'PGRST205' || e?.code === '42703' || e?.code === 'PGRST202' || e?.code === '42883'

/** RPC errors raised by the migration's functions, passed through as the message. */
// GROUP_FULL (20261212100000): a group's cap reached (8 players, 5 staff, 5 tryouts), on any roster write.
const RPC_CODES = ['GROUP_FULL', 'FORBIDDEN', 'NOT_FOUND', 'DUPLICATE', 'LIMIT', 'INVALID', 'NOT_MATCHING', 'ALREADY_MERGED', 'NOT_MERGED', 'OWNER_FIXED', 'NO_ROLE', 'ONE_OWNER'] as const
function rpcFail(error: { message: string; code?: string }, fallback: string): never {
  if (isMissing(error)) throw new Error('NOT_AVAILABLE')
  for (const code of RPC_CODES) if (error.message?.includes(code)) throw new Error(code)
  if (error.code === '23505') throw new Error('DUPLICATE')
  fail(error, fallback)
}

interface GuestRow {
  id: string; group_id: string; display_name: string; game_name: string; tag_line: string; platform: string
  puuid: string | null; puuid_status: GuestPlayer['puuidStatus']; source: GuestPlayer['source']
  lane: GuestPlayer['lane']; lineup: Lineup | null; merge_candidate_user_id?: string | null; merged_user_id: string | null; merged_at: string | null
  created_by: string | null; created_at: string; updated_at: string
}
export const GUEST_SELECT = 'id, group_id, display_name, game_name, tag_line, platform, puuid, puuid_status, source, lane, lineup, merge_candidate_user_id, merged_user_id, merged_at, created_by, created_at, updated_at'

export const toGuest = (r: GuestRow): GuestPlayer => ({
  id: r.id, groupId: r.group_id, displayName: r.display_name, gameName: r.game_name, tagLine: r.tag_line,
  platform: r.platform, puuid: r.puuid, puuidStatus: r.puuid_status ?? null, source: r.source, lane: r.lane ?? null,
  lineup: r.lineup ?? null, mergeCandidateUserId: r.merge_candidate_user_id ?? null, mergedUserId: r.merged_user_id, mergedAt: r.merged_at, createdBy: r.created_by,
  createdAt: r.created_at, updatedAt: r.updated_at,
})

interface GuestGameRow {
  guest_id: string; match_id: string; queue_id: number | null; played_at: string | null; win: boolean | null; teammates: number
  champion?: string | null; kills?: number | null; deaths?: number | null; assists?: number | null
  teammate_puuids?: string[] | null; teammate_names?: string[] | null
}
const toGuestGame = (r: GuestGameRow): GuestGame => {
  const puuids = r.teammate_puuids ?? null
  const names = r.teammate_names ?? null
  return {
    guestId: r.guest_id, matchId: r.match_id, queueId: r.queue_id, playedAt: r.played_at, win: r.win, teammates: r.teammates,
    champion: r.champion ?? null, kills: r.kills ?? null, deaths: r.deaths ?? null, assists: r.assists ?? null,
    teammateList: puuids && names && puuids.length === names.length ? puuids.map((puuid, i) => ({ puuid, name: names[i] })) : null,
  }
}
const GAME_SELECT_BASE = 'guest_id, match_id, queue_id, played_at, win, teammates'
const GAME_SELECT = `${GAME_SELECT_BASE}, champion, kills, deaths, assists, teammate_puuids, teammate_names`

/** Every guest of the group, merged ones included (a trial file keeps pointing at its guest). */
export async function listGuests(sb: SupabaseClient, groupId: string): Promise<GuestPlayer[]> {
  const { data, error } = await sb.from('group_guest_players').select(GUEST_SELECT).eq('group_id', groupId).order('created_at')
  if (isMissing(error)) return []
  if (error) fail(error, 'list guests')
  return (data as GuestRow[]).map(toGuest)
}

export async function getGuest(sb: SupabaseClient, guestId: string): Promise<GuestPlayer | null> {
  const { data, error } = await sb.from('group_guest_players').select(GUEST_SELECT).eq('id', guestId).maybeSingle()
  if (isMissing(error)) return null
  if (error) fail(error, 'read guest')
  return data ? toGuest(data as GuestRow) : null
}

/**
 * The server's Riot lookup for a guest (resolve-guest-puuid). 'pending' when it could not run (offline, the
 * function not deployed yet, Riot unavailable): the guest stays without a puuid and the call can be retried.
 */
export async function resolveGuest(sb: SupabaseClient, guestId: string): Promise<GuestResolveStatus> {
  const { data, error } = await sb.functions.invoke('resolve-guest-puuid', { method: 'POST', body: { guestId } })
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status
    if (status === 403) throw new Error('FORBIDDEN')
    if (status === 404) throw new Error('NOT_FOUND')
    return 'pending'
  }
  const s = (data as { status?: string } | null)?.status
  return s === 'verified' || s === 'member_match' || s === 'merged' || s === 'not_found' || s === 'conflict' ? s : 'pending'
}

/** Riot ID or op.gg link → the fields the RPCs take. Throws INVALID_INPUT:<reason> / INVALID_PLATFORM. */
function riotFieldsOf(input: string, platform: string | null | undefined): { gameName: string; tagLine: string; platform: string; source: 'riot_id' | 'opgg' } {
  const parsed = parseGuestInput(input)
  if (!parsed.ok) throw new Error(`INVALID_INPUT:${parsed.error}`)
  // The link's own region wins: it says which server the account plays on.
  const chosen = parsed.platform ?? normalizePlatform(platform ?? 'EUW1')
  if (!chosen) throw new Error('INVALID_PLATFORM')
  return { gameName: parsed.gameName, tagLine: parsed.tagLine, platform: chosen, source: parsed.source }
}

/** Adds a guest, then asks the server for their puuid. `gamesFound` is filled by the desktop (detection). */
export async function addGuest(sb: SupabaseClient, groupId: string, input: NewGuestInput): Promise<GuestAddResult> {
  const f = riotFieldsOf(input.input, input.platform)
  const { data, error } = await sb.rpc('add_group_guest', {
    p_group: groupId, p_display_name: input.displayName?.trim() || f.gameName, p_game_name: f.gameName,
    p_tag_line: f.tagLine, p_platform: f.platform, p_source: f.source, p_lane: input.lane ?? null, p_lineup: input.lineup ?? null,
  })
  if (error) rpcFail(error, 'add guest')
  const guestId = data as string
  const resolve = await resolveGuest(sb, guestId).catch(() => 'pending' as const)
  const guest = await getGuest(sb, guestId)
  if (!guest) throw new Error('NOT_FOUND')
  return { guest, resolve, gamesFound: 0 }
}

/** Updates a guest. A new Riot ID / link / platform is resolved again (the answer), else null. */
export async function updateGuest(sb: SupabaseClient, guestId: string, patch: GuestPatch): Promise<GuestResolveStatus | null> {
  const p: Record<string, unknown> = {}
  if (patch.displayName !== undefined) p.display_name = patch.displayName
  if (patch.lane !== undefined) p.lane = patch.lane
  if (patch.lineup !== undefined) p.lineup = patch.lineup
  let riotChanged = false
  if (patch.input !== undefined) {
    const f = riotFieldsOf(patch.input, patch.platform)
    Object.assign(p, { game_name: f.gameName, tag_line: f.tagLine, platform: f.platform })
    riotChanged = true
  } else if (patch.platform !== undefined) {
    const platform = normalizePlatform(patch.platform)
    if (!platform) throw new Error('INVALID_PLATFORM')
    p.platform = platform
    riotChanged = true
  }
  if (Object.keys(p).length === 0) return null
  const { error } = await sb.rpc('update_group_guest', { p_guest: guestId, p_patch: p })
  if (error) rpcFail(error, 'update guest')
  // The server clears the puuid only when the Riot ID or the platform really changed: resolve only then.
  if (!riotChanged) return null
  const g = await getGuest(sb, guestId)
  return g && g.puuid ? 'verified' : resolveGuest(sb, guestId).catch(() => 'pending' as const)
}

/**
 * Cyber B1: the merge is a staff action, never automatic. The server checks the member holds the guest's puuid,
 * verified (the same Riot account as declared), and that the caller is owner, coach or manager.
 */
export async function confirmGuestMerge(sb: SupabaseClient, guestId: string, userId: string): Promise<void> {
  const { error } = await sb.rpc('confirm_guest_merge', { p_guest: guestId, p_user: userId })
  if (error) rpcFail(error, 'confirm merge')
}

/** Undoes a merge done by mistake (staff): the guest comes back, the lineup and trial account taken are put back. */
export async function undoGuestMerge(sb: SupabaseClient, guestId: string): Promise<void> {
  const { error } = await sb.rpc('undo_guest_merge', { p_guest: guestId })
  if (error) rpcFail(error, 'undo merge')
}

export async function removeGuest(sb: SupabaseClient, guestId: string): Promise<void> {
  const { error } = await sb.rpc('remove_group_guest', { p_guest: guestId })
  if (error) rpcFail(error, 'remove guest')
}

/**
 * The games found with the team for the group's guests, most recent first, with their details (champion, K/D/A,
 * teammates) once migration 20261129235000 is applied. Without it: the same games, details null.
 */
export async function listGuestGames(sb: SupabaseClient, groupId: string): Promise<GuestGame[]> {
  const read = (cols: string) => sb.from('group_guest_games').select(cols).eq('group_id', groupId)
    .order('played_at', { ascending: false, nullsFirst: false }).limit(2000)
  let { data, error } = await read(GAME_SELECT)
  if (error?.code === '42703') ({ data, error } = await read(GAME_SELECT_BASE))
  if (isMissing(error)) return []
  if (error) fail(error, 'list guest games')
  return (data as unknown as GuestGameRow[]).map(toGuestGame)
}

/**
 * Records games found by the desktop (staff only, server-checked). A game already recorded without its details gets
 * them (never overwritten). Returns how many were added or completed. Before migration 20261129235000 the server
 * ignores the details.
 */
export async function recordGuestGames(sb: SupabaseClient, groupId: string, games: readonly GuestGame[]): Promise<number> {
  let added = 0
  for (let i = 0; i < games.length; i += 200) {
    const chunk = games.slice(i, i + 200).map((g) => ({
      guest_id: g.guestId, match_id: g.matchId, queue_id: g.queueId, played_at: g.playedAt, win: g.win, teammates: g.teammates,
      champion: g.champion ?? null, kills: g.kills ?? null, deaths: g.deaths ?? null, assists: g.assists ?? null,
      teammate_puuids: g.teammateList ? g.teammateList.map((t) => t.puuid) : null,
      teammate_names: g.teammateList ? g.teammateList.map((t) => t.name) : null,
    }))
    const { data, error } = await sb.rpc('record_guest_games', { p_group: groupId, p_games: chunk })
    if (error) rpcFail(error, 'record guest games')
    added += typeof data === 'number' ? data : 0
  }
  return added
}

// ── Roster ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface MemberRow {
  user_id: string; role: string; also_plays?: boolean; display_name: string | null; riot_id: string | null
  puuid?: string | null; puuid_status?: string | null; lineup?: Lineup | null
}

/** The group's members as the roster reads them; without the newer columns on an older database. */
export async function readRosterMembers(sb: SupabaseClient, groupId: string): Promise<RosterMemberRow[]> {
  const full = 'user_id, role, also_plays, display_name, riot_id, puuid, puuid_status, lineup'
  let res = await sb.from('group_members').select(full).eq('group_id', groupId)
  if (res.error?.code === '42703') res = await sb.from('group_members').select('user_id, role, also_plays, display_name, riot_id, puuid, puuid_status').eq('group_id', groupId) as typeof res
  if (res.error?.code === '42703') res = await sb.from('group_members').select('user_id, role, display_name, riot_id').eq('group_id', groupId) as typeof res
  if (res.error) fail(res.error, 'read roster')
  return ((res.data ?? []) as MemberRow[]).map((m) => ({
    userId: m.user_id, role: m.role, alsoPlays: !!m.also_plays, displayName: m.display_name, riotId: m.riot_id,
    puuid: m.puuid ?? null, puuidStatus: m.puuid_status ?? null, lineup: m.lineup ?? null,
  }))
}

/**
 * 30/11: the group roster (docs/contracts/roster.md), the one list the Lobby and Management read: every member with
 * their roles, and the guests holding starter, sub or tryout (list_group_roster, under the group's rights). Before
 * migration 20261130120000: the members (roles from the older columns) and the unmerged guests, as before.
 */
export async function listGroupRoster(sb: SupabaseClient, groupId: string): Promise<RosterEntry[]> {
  const { data, error } = await sb.rpc('list_group_roster', { p_group: groupId })
  if (!error) return fromGroupRosterRows((data ?? []) as GroupRosterRow[])
  if (!isMissing(error)) rpcFail(error, 'group roster')
  const [members, guests] = await Promise.all([readRosterMembers(sb, groupId), listGuests(sb, groupId)])
  const players = buildRoster(members, guests)
  const staff = members.filter((m) => !players.some((p) => p.userId === m.userId)).map((m): RosterEntry => ({
    key: null, kind: 'member', userId: m.userId, guestId: null, displayName: m.displayName || m.riotId || '—', riotId: m.riotId,
    puuid: null, lineup: null, lane: null, puuidStatus: null, mergeCandidateUserId: null,
    roles: rolesFromLegacy(m), plays: false, isCaptain: !!m.isCaptain, trialId: null, status: null,
  }))
  return sortRoster([...players, ...staff])
}

/** The players of the group roster (starter, sub, tryout): the team stats, the team sync and the Lobby cards. */
export async function listRoster(sb: SupabaseClient, groupId: string): Promise<RosterEntry[]> {
  return (await listGroupRoster(sb, groupId)).filter((e) => e.plays)
}

/**
 * 30/11: sets a person's whole role list (set_roster_roles). Owner, coach, manager. Staff roles: the owner only.
 * Errors: FORBIDDEN, INVALID, NOT_FOUND, OWNER_FIXED, NO_ROLE, NOT_AVAILABLE (before the migration).
 */
export async function setRosterRoles(sb: SupabaseClient, groupId: string, target: { userId: string } | { guestId: string }, roles: RosterRole[]): Promise<RosterRole[]> {
  const { data, error } = await sb.rpc('set_roster_roles', {
    p_group: groupId,
    p_user: 'userId' in target ? target.userId : null,
    p_guest: 'guestId' in target ? target.guestId : null,
    p_roles: roles,
  })
  if (error) rpcFail(error, 'set roster roles')
  return (Array.isArray(data) ? data : []) as RosterRole[]
}

export async function setLineup(sb: SupabaseClient, groupId: string, target: { userId: string } | { guestId: string }, lineup: Lineup | null): Promise<void> {
  if ('guestId' in target) {
    await updateGuest(sb, target.guestId, { lineup })
    return
  }
  const { error } = await sb.rpc('set_member_lineup', { p_group: groupId, p_user: target.userId, p_lineup: lineup })
  if (error) rpcFail(error, 'set lineup')
}

// ── Team stats selection (per user) ────────────────────────────────────────────────────────────────────────────────

/** My saved choice of players for the group's team stats, or null (the default: starters). */
export async function getStatsSelection(sb: SupabaseClient, uid: string, groupId: string): Promise<string[] | null> {
  const { data, error } = await sb.from('team_stats_selection').select('player_keys').eq('group_id', groupId).eq('user_id', uid).maybeSingle()
  if (isMissing(error)) return null
  if (error) fail(error, 'read stats selection')
  const keys = (data as { player_keys?: string[] } | null)?.player_keys ?? null
  return keys && keys.length > 0 ? keys : null
}

/** Saves my choice (null or empty: back to the default). Filtered on my uid explicitly, never on RLS alone. */
export async function setStatsSelection(sb: SupabaseClient, uid: string, groupId: string, keys: readonly string[] | null): Promise<void> {
  const normalized = normalizeSelection(keys)
  if (!normalized) {
    const { error } = await sb.from('team_stats_selection').delete().eq('group_id', groupId).eq('user_id', uid)
    if (error && !isMissing(error)) fail(error, 'reset stats selection')
    return
  }
  const { error } = await sb.from('team_stats_selection')
    .upsert({ group_id: groupId, user_id: uid, player_keys: normalized }, { onConflict: 'group_id,user_id' })
  if (error) rpcFail(error, 'save stats selection')
}
