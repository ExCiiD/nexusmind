/**
 * 12/12 · Comptes reliés par le staff (DECISIONS 12/12, maquette docs/design/comptes-staff-12-12, migration
 * 20261222100000_staff_linked_accounts, contract docs/contracts/staff-linked-accounts.md). Shared by the desktop and
 * the web: the reads, the staff's actions (link by Riot ID / op.gg link, link an account seen in a team session,
 * unlink) and the confirmed player's refusal. Every write goes through the RPCs; the puuid is only ever written by the
 * server. Before the migration every read gives nothing and every write answers NOT_AVAILABLE.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MemberAccount } from './memberMatch'
import { parseGuestInput } from './tryoutsLogic'
import { isRealPuuid } from './matchSide'

export type StaffLinkStatus = 'verified' | 'not_found' | 'conflict' | 'refused' | 'pending'
export type StaffLinkSource = 'riot_id' | 'opgg' | 'session'
/** Who the account is linked to: a member (user id) or a guest / trial player created by hand. */
export type StaffLinkTarget = { userId: string; guestId?: undefined } | { guestId: string; userId?: undefined }

export interface StaffLinkedAccount {
  id: string
  groupId: string
  targetUserId: string | null
  targetGuestId: string | null
  gameName: string
  tagLine: string
  platform: string
  /** Written by the server only; null until resolved, or when the account is someone else's (conflict / refused). */
  puuid: string | null
  status: StaffLinkStatus
  source: StaffLinkSource
  sourceSessionId: string | null
  linkedBy: string | null
  linkedAt: string
}

export interface StaffLinkRefusal { id: string; groupId: string; userId: string; puuid: string | null; gameName: string; tagLine: string; linkedBy: string | null; refusedAt: string }

/** A link made to me, with the group it belongs to (the player's own view, Paramètres › Comptes liés). */
export interface MyStaffLinkedAccount extends StaffLinkedAccount { groupName: string | null; linkedByName: string | null }

export type StaffLinkError = 'FORBIDDEN' | 'INVALID_TARGET' | 'INVALID' | 'DUPLICATE' | 'REFUSED' | 'LIMIT' | 'NOT_FOUND' | 'NOT_IN_GAME' | 'SAME_GAME' | 'NOT_AVAILABLE'
export type StaffLinkResult = { ok: true; id: string; status: StaffLinkStatus } | { ok: false; error: StaffLinkError | 'empty' | 'no_tag' | 'multi' }

const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883'
    || /group_staff_linked_accounts|staff_linked_account_refusals|staff_link|refuse_staff/.test(e.message ?? '') && /does not exist|schema cache|Could not find/.test(e.message ?? ''))
const KNOWN: StaffLinkError[] = ['FORBIDDEN', 'INVALID_TARGET', 'INVALID', 'DUPLICATE', 'REFUSED', 'LIMIT', 'NOT_FOUND', 'NOT_IN_GAME', 'SAME_GAME']
/** The RPC's error, as one of the codes the screens translate. Unknown errors are thrown. */
export function staffLinkErrorOf(e: { code?: string; message?: string } | null | undefined): StaffLinkError {
  if (missing(e)) return 'NOT_AVAILABLE'
  const hit = KNOWN.find((k) => (e?.message ?? '').includes(k))
  if (hit) return hit
  throw new Error(e?.message ?? 'staff link failed')
}

interface Row {
  id: string; group_id: string; target_user_id: string | null; target_guest_id: string | null; game_name: string; tag_line: string
  platform: string; puuid: string | null; puuid_status: string | null; source: string; source_session_id: string | null
  linked_by: string | null; linked_at: string
}
const COLUMNS = 'id, group_id, target_user_id, target_guest_id, game_name, tag_line, platform, puuid, puuid_status, source, source_session_id, linked_by, linked_at'
export function staffLinkOfRow(r: Row): StaffLinkedAccount {
  return {
    id: r.id, groupId: r.group_id, targetUserId: r.target_user_id, targetGuestId: r.target_guest_id,
    gameName: r.game_name, tagLine: r.tag_line, platform: r.platform, puuid: r.puuid,
    status: (r.puuid_status ?? 'pending') as StaffLinkStatus, source: r.source as StaffLinkSource,
    sourceSessionId: r.source_session_id, linkedBy: r.linked_by, linkedAt: r.linked_at,
  }
}

/** Every link of a group (any member reads them). Empty before the migration. */
export async function listGroupStaffLinks(sb: SupabaseClient, groupId: string): Promise<StaffLinkedAccount[]> {
  const { data, error } = await sb.from('group_staff_linked_accounts').select(COLUMNS).eq('group_id', groupId).order('linked_at')
  if (error) { if (missing(error)) return []; throw new Error(error.message) }
  return ((data ?? []) as Row[]).map(staffLinkOfRow)
}

/** The refusals of a group the caller may read (the staff: all of them, a player: their own). */
export async function listGroupStaffRefusals(sb: SupabaseClient, groupId: string): Promise<StaffLinkRefusal[]> {
  const { data, error } = await sb.from('staff_linked_account_refusals').select('id, group_id, user_id, puuid, game_name, tag_line, linked_by, refused_at').eq('group_id', groupId)
  if (error) { if (missing(error)) return []; throw new Error(error.message) }
  return ((data ?? []) as Array<{ id: string; group_id: string; user_id: string; puuid: string | null; game_name: string; tag_line: string; linked_by: string | null; refused_at: string }>)
    .map((r) => ({ id: r.id, groupId: r.group_id, userId: r.user_id, puuid: r.puuid, gameName: r.game_name, tagLine: r.tag_line, linkedBy: r.linked_by, refusedAt: r.refused_at }))
}

/** The links made to me in every group (filtered on my user id, never trusting RLS alone), with group and linker names. */
export async function listMyStaffLinks(sb: SupabaseClient, uid: string): Promise<MyStaffLinkedAccount[]> {
  const { data, error } = await sb.from('group_staff_linked_accounts').select(COLUMNS).eq('target_user_id', uid).order('linked_at')
  if (error) { if (missing(error)) return []; throw new Error(error.message) }
  const links = ((data ?? []) as Row[]).map(staffLinkOfRow)
  if (!links.length) return []
  const groupIds = [...new Set(links.map((l) => l.groupId))]
  const [groups, members] = await Promise.all([
    sb.from('groups').select('id, name').in('id', groupIds),
    sb.from('group_members').select('group_id, user_id, display_name').in('group_id', groupIds),
  ])
  const groupName = new Map(((groups.data ?? []) as Array<{ id: string; name: string }>).map((g) => [g.id, g.name]))
  const nameOf = new Map(((members.data ?? []) as Array<{ group_id: string; user_id: string; display_name: string | null }>).map((m) => [`${m.group_id}|${m.user_id}`, m.display_name]))
  return links.map((l) => ({ ...l, groupName: groupName.get(l.groupId) ?? null, linkedByName: l.linkedBy ? nameOf.get(`${l.groupId}|${l.linkedBy}`) ?? null : null }))
}

/** Asks the server to resolve a link's Riot ID (resolve-staff-linked-account). Pending when it could not run. */
export async function resolveStaffLink(sb: SupabaseClient, linkId: string): Promise<StaffLinkStatus> {
  try {
    const { data, error } = await sb.functions.invoke('resolve-staff-linked-account', { body: { linkId } })
    if (error) return 'pending'
    const s = (data as { status?: string } | null)?.status
    return s === 'verified' || s === 'not_found' || s === 'conflict' || s === 'refused' ? s : 'pending'
  } catch { return 'pending' }
}

/**
 * The staff links a Riot ID or an op.gg profile link to a player (parsed like a guest: parseGuestInput; the link
 * gives the platform). The server then resolves the puuid.
 */
export async function staffLinkAccount(sb: SupabaseClient, groupId: string, target: StaffLinkTarget, input: string, platform = 'EUW1'): Promise<StaffLinkResult> {
  const parsed = parseGuestInput(input)
  if (!parsed.ok) return { ok: false, error: parsed.error === 'invalid' ? 'INVALID' : parsed.error }
  const { data, error } = await sb.rpc('staff_link_account', {
    p_group: groupId, p_target_user: target.userId ?? null, p_target_guest: target.guestId ?? null,
    p_game_name: parsed.gameName, p_tag_line: parsed.tagLine, p_platform: parsed.platform ?? platform, p_source: parsed.source,
  })
  if (error) return { ok: false, error: staffLinkErrorOf(error) }
  const id = data as string
  return { ok: true, id, status: await resolveStaffLink(sb, id) }
}

/** The staff links an account seen in a team session game (« Relier à… »): verified at once from the stored match. */
export async function staffLinkSessionAccount(sb: SupabaseClient, groupId: string, target: StaffLinkTarget, sessionGameId: string, puuid: string): Promise<StaffLinkResult> {
  const { data, error } = await sb.rpc('staff_link_session_account', {
    p_group: groupId, p_target_user: target.userId ?? null, p_target_guest: target.guestId ?? null, p_session_game: sessionGameId, p_puuid: puuid,
  })
  if (error) return { ok: false, error: staffLinkErrorOf(error) }
  const row = (Array.isArray(data) ? data[0] : data) as { id: string; puuid_status: string | null } | null
  if (!row) return { ok: false, error: 'NOT_FOUND' }
  return { ok: true, id: row.id, status: (row.puuid_status ?? 'pending') as StaffLinkStatus }
}

export async function staffUnlinkAccount(sb: SupabaseClient, linkId: string): Promise<{ ok: true } | { ok: false; error: StaffLinkError }> {
  const { error } = await sb.rpc('staff_unlink_account', { p_link: linkId })
  return error ? { ok: false, error: staffLinkErrorOf(error) } : { ok: true }
}

/** The confirmed player removes a link made to them (« Ce n'est pas mon compte »): refused for good. */
export async function refuseStaffLink(sb: SupabaseClient, linkId: string): Promise<{ ok: true } | { ok: false; error: StaffLinkError }> {
  const { error } = await sb.rpc('refuse_staff_linked_account', { p_link: linkId })
  return error ? { ok: false, error: staffLinkErrorOf(error) } : { ok: true }
}

// ── How the links join the matchers (linkedAccountsCore.listGroupLinkedAccounts) ─────────────────────────────────────

/** The owner key of a guest in AccountOwner lists (no user id). */
export const guestOwnerId = (guestId: string) => `guest:${guestId}`

/**
 * The VERIFIED staff links as extra accounts per player: a member's links under their user id, a guest's under
 * guest:<id>, or under the member a guest was merged into. Pure.
 */
export function staffLinkAccountsByOwner(
  links: readonly StaffLinkedAccount[], guests: ReadonlyArray<{ id: string; mergedUserId?: string | null }>,
): Map<string, MemberAccount[]> {
  const mergedInto = new Map(guests.filter((g) => g.mergedUserId).map((g) => [g.id, g.mergedUserId as string]))
  const out = new Map<string, MemberAccount[]>()
  for (const l of links) {
    if (l.status !== 'verified' || !l.puuid) continue
    const owner = l.targetUserId ?? (l.targetGuestId ? mergedInto.get(l.targetGuestId) ?? guestOwnerId(l.targetGuestId) : null)
    if (!owner) continue
    out.set(owner, [...(out.get(owner) ?? []), { puuid: l.puuid, gameName: l.gameName, tagLine: l.tagLine }])
  }
  return out
}

/** Every verified puuid linked to one player (a member or a guest), for the screens that list a player's games. Pure. */
export function staffLinkedPuuidsOf(links: readonly StaffLinkedAccount[], target: StaffLinkTarget): Array<{ puuid: string; platform: string }> {
  return links.filter((l) => l.status === 'verified' && l.puuid && (target.userId ? l.targetUserId === target.userId : l.targetGuestId === target.guestId))
    .map((l) => ({ puuid: l.puuid as string, platform: l.platform }))
}

// ── « Relier à… » in a team session sheet ──────────────────────────────────────────────────────────────────────────

/** A real Riot puuid, not a client placeholder (matchSide.isRealPuuid): such an account is known by its Riot ID only. */
export { isRealPuuid }

/** The normalised Riot ID of an account seen in a game (« name#tag », lower case, no spaces), its key without a puuid. */
export const seenRiotIdKey = (gameName: string, tagLine: string | null) => `rid:${gameName.normalize('NFC').replace(/\s/g, '').toLowerCase()}#${(tagLine ?? '').normalize('NFC').replace(/\s/g, '').toLowerCase()}`

/** An account on our side of a session game that matches nobody of the group (« non inscrit »). */
export interface UnknownSessionAccount {
  /** The puuid when real, else the Riot ID key (seenRiotIdKey). */
  key: string
  /** Null for a placeholder (custom game read from the client): the link then goes through the Riot ID. */
  puuid: string | null
  gameName: string
  tagLine: string | null
  /** The game's platform (info.platformId), for the Riot ID lookup. */
  platform: string | null
  role: string | null
  /** The start of its last game (ms), null when the match has no date. */
  lastPlayedAt: number | null
  games: Array<{ sessionGameId: string; matchId: string }>
}

/**
 * The accounts on our side of these session games that are no member, no guest and no linked account of the group.
 * `known` = every puuid the group knows (mains, linked, guests, staff links); `knownNames` = their game names
 * (normName), since the session sheet also recognises a player by name. An account with a placeholder puuid is kept
 * when it has a Riot ID, keyed by it. Pure.
 */
export function unknownSessionAccounts(
  games: ReadonlyArray<{ id: string; matchId: string; matchJson: any; ourTeamId: number | null }>, known: ReadonlySet<string>, knownNames: ReadonlySet<string> = new Set(),
): UnknownSessionAccount[] {
  const out = new Map<string, UnknownSessionAccount>()
  for (const g of games) {
    const ps: any[] = g.matchJson?.info?.participants ?? []
    const info = g.matchJson?.info ?? {}
    const at = typeof info.gameStartTimestamp === 'number' ? info.gameStartTimestamp : typeof info.gameCreation === 'number' ? info.gameCreation : null
    const platform = typeof info.platformId === 'string' && info.platformId ? info.platformId.toUpperCase() : null
    for (const p of ps) {
      if (g.ourTeamId != null && p.teamId !== g.ourTeamId) continue
      const puuid = isRealPuuid(p.puuid) ? p.puuid : null
      const gameName: string = (p.riotIdGameName || p.summonerName || '').trim()
      if (!puuid && !gameName) continue
      if ((puuid && known.has(puuid)) || (gameName && knownNames.has(gameName.normalize('NFC').toLowerCase()))) continue
      const tagLine: string | null = p.riotIdTagline || null
      const key = puuid ?? seenRiotIdKey(gameName, tagLine)
      const row: UnknownSessionAccount = out.get(key) ?? { key, puuid, gameName: gameName || '?', tagLine, platform, role: p.teamPosition || p.individualPosition || null, lastPlayedAt: null, games: [] }
      row.games.push({ sessionGameId: g.id, matchId: g.matchId })
      if (at !== null && (row.lastPlayedAt === null || at > row.lastPlayedAt)) row.lastPlayedAt = at
      out.set(key, row)
    }
  }
  return [...out.values()]
}

/** One row per unknown account of a session sheet (by its row key, the in-game name), with who else played. Pure. */
export interface UnknownSheetRow { puuid: string | null; gameName: string; tagLine: string | null; platform: string | null; sessionGameId: string; busyKeys: Set<string> }
export function unknownSheetRows(games: ReadonlyArray<{ gameId: string; players: ReadonlyArray<{ memberId: string }>; unknown?: ReadonlyArray<{ key: string; puuid: string | null; gameName: string; tagLine: string | null; platform?: string | null }> }>): Map<string, UnknownSheetRow> {
  const out = new Map<string, UnknownSheetRow>()
  for (const g of games) {
    const unknownKeys = new Set((g.unknown ?? []).map((u) => u.key))
    const busy = g.players.map((p) => p.memberId).filter((k) => !unknownKeys.has(k))
    for (const u of g.unknown ?? []) {
      const row = out.get(u.key) ?? { puuid: u.puuid, gameName: u.gameName, tagLine: u.tagLine, platform: u.platform ?? null, sessionGameId: g.gameId, busyKeys: new Set<string>() }
      // A real puuid in any game is the better way to link (verified at once from the stored match).
      if (!row.puuid && u.puuid) { row.puuid = u.puuid; row.sessionGameId = g.gameId }
      row.tagLine ??= u.tagLine
      for (const k of busy) row.busyKeys.add(k)
      out.set(u.key, row)
    }
  }
  return out
}

// ── The confirmed player's own app (desktop): staff links join the local accounts, so they count in the dashboard ───

/**
 * The local accounts this PC may publish as mine (Cyber B5-1, 12/12). `staffTied` = every puuid the staff's links or my
 * refusals tie to me; null when it could not be read: then nothing is published this time (an account restored from a
 * cloud backup could otherwise go back to the server as one I declared). Returns null = skip the publication.
 */
export function publishableLocalAccounts<A extends { puuid: string }>(accounts: readonly A[], staffTied: readonly string[] | null): A[] | null {
  if (!staffTied) return null
  const tied = new Set(staffTied)
  return accounts.filter((a) => !tied.has(a.puuid))
}

export interface StaffLocalPlan {
  create: Array<{ puuid: string; gameName: string; tagLine: string; platform: string }>
  /** Local accounts THIS sync added before and that are no longer linked (unlinked by the staff, or refused). */
  remove: string[]
  /** The puuids this sync owns after the plan (an account the player added himself is never owned). */
  added: string[]
}

/**
 * What to change in this PC's accounts so the verified links made to me count in my own stats (the user's answer 2:
 * « partout, y compris le tableau de bord »). Only the accounts this sync added are ever removed. Pure.
 */
export function planStaffLocalSync(input: {
  localPuuids: readonly string[]; mainPuuid: string | null; added: readonly string[]
  links: ReadonlyArray<Pick<StaffLinkedAccount, 'puuid' | 'status' | 'gameName' | 'tagLine' | 'platform'>>
}): StaffLocalPlan {
  const linked = new Map<string, { puuid: string; gameName: string; tagLine: string; platform: string }>()
  for (const l of input.links) if (l.status === 'verified' && l.puuid && l.puuid !== input.mainPuuid) linked.set(l.puuid, { puuid: l.puuid, gameName: l.gameName, tagLine: l.tagLine, platform: l.platform })
  const local = new Set(input.localPuuids)
  const added = new Set(input.added)
  const create = [...linked.values()].filter((l) => !local.has(l.puuid))
  const remove = [...added].filter((p) => !linked.has(p) && local.has(p))
  const keep = [...added].filter((p) => linked.has(p) && local.has(p))
  return { create, remove, added: [...new Set([...keep, ...create.map((c) => c.puuid)])] }
}

/**
 * The accounts seen on our side of the group's team session games that match nobody of the group (members, their
 * linked accounts, guests, staff links), most played first, for « Repérés dans vos sessions ». Database only.
 */
export async function listUnknownSessionAccounts(sb: SupabaseClient, groupId: string): Promise<UnknownSessionAccount[]> {
  const { data: sessions, error } = await sb.from('team_sessions').select('id').eq('group_id', groupId)
  if (error || !sessions?.length) return []
  const ids = (sessions as Array<{ id: string }>).map((s) => s.id)
  const rows: Array<{ id: string; match_id: string; match_json: any; our_team_id: number | null }> = []
  for (let i = 0; i < ids.length; i += 50) {
    const { data } = await sb.from('team_session_games').select('id, match_id, match_json, our_team_id').in('session_id', ids.slice(i, i + 50)).eq('status', 'fetched')
    rows.push(...((data ?? []) as typeof rows))
  }
  const { loadSessionMembers } = await import('./sessionRosterCore')
  const members = await loadSessionMembers(sb, groupId)
  const known = new Set<string>()
  const knownNames = new Set<string>()
  const addName = (n: string | null | undefined) => { const v = (n ?? '').normalize('NFC').trim().toLowerCase(); if (v) knownNames.add(v) }
  for (const m of members) {
    if (m.puuid) known.add(m.puuid)
    addName(m.riotId?.split('#')[0])
    for (const a of m.accounts ?? []) { if (a.puuid) known.add(a.puuid); addName(a.gameName) }
  }
  const guests = await sb.from('group_guest_players').select('puuid, game_name').eq('group_id', groupId)
  for (const g of (guests.data ?? []) as Array<{ puuid: string | null; game_name: string | null }>) { if (g.puuid) known.add(g.puuid); addName(g.game_name) }
  // Any staff link, resolved or not: a Riot ID already linked (even pending) is not « non inscrit » any more.
  for (const l of await listGroupStaffLinks(sb, groupId).catch(() => [])) {
    if (l.status === 'refused' || l.status === 'conflict') continue
    if (l.puuid) known.add(l.puuid)
    addName(l.gameName)
  }
  // A game whose side is unknown is skipped (both teams would look « non inscrit »).
  return unknownSessionAccounts(rows.filter((r) => r.our_team_id != null).map((r) => ({ id: r.id, matchId: r.match_id, matchJson: r.match_json, ourTeamId: r.our_team_id })), known, knownNames)
    .sort((a, b) => b.games.length - a.games.length || (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0))
}

/**
 * SL-3 (Cyber 12/12): my refusals made before the account was resolved get their puuid (resolve-staff-linked-account,
 * { refusalId }), so they hold whatever Riot ID the staff types later. Best effort, never throws.
 */
export async function resolveMyPendingRefusals(sb: SupabaseClient, uid: string): Promise<number> {
  try {
    const { data, error } = await sb.from('staff_linked_account_refusals').select('id').eq('user_id', uid).is('puuid', null)
    if (error || !data?.length) return 0
    for (const r of data as Array<{ id: string }>) await sb.functions.invoke('resolve-staff-linked-account', { body: { refusalId: r.id } }).catch(() => null)
    return data.length
  } catch { return 0 }
}

/** Every puuid a staff link or a refusal ties to me (any status): never published as an account I declared. */
export async function myStaffTiedPuuids(sb: SupabaseClient, uid: string): Promise<string[]> {
  const [links, refusals] = await Promise.all([
    sb.from('group_staff_linked_accounts').select('puuid').eq('target_user_id', uid),
    sb.from('staff_linked_account_refusals').select('puuid').eq('user_id', uid),
  ])
  return [...(links.error ? [] : links.data ?? []), ...(refusals.error ? [] : refusals.data ?? [])]
    .map((r) => (r as { puuid: string | null }).puuid).filter((p): p is string => !!p)
}
