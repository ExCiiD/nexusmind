/**
 * Tryouts, guest players, starters / subs and the team stats selection (29/11/2026, docs/contracts/tryouts.md).
 * Pure and tested (tests/unit/tryoutsLogic.test.ts), shared by the main process, the renderer and the web: no I/O,
 * no Riot call, no screen import.
 */
import { riotIdKey, riotIdKeyOf } from './rosterLinkCore'
import { normalizePlatform, type Platform } from './riotRegionCore'
import { playsInGroup } from './permissions'
import { PLAYER_ROLES, ROSTER_ROLES, STAFF_ROLES, type GuestGame, type GuestPlayer, type Lineup, type RosterEntry, type RosterRole, type RosterStatus, type StatsSelection, type TrialRole } from './trials'

// ── Riot ID or op.gg link ──────────────────────────────────────────────────────────────────────────────────────

export type GuestInputError = 'empty' | 'invalid' | 'no_tag' | 'multi'
export type ParsedGuestInput =
  | { ok: true; gameName: string; tagLine: string; platform: Platform | null; source: 'riot_id' | 'opgg' }
  | { ok: false; error: GuestInputError }

/** op.gg region slugs → Riot platform (the reverse of opgg.ts REGION_TO_OPGG_SLUG, plus the platform names). */
const OPGG_SLUG_TO_PLATFORM: Record<string, Platform> = {
  br: 'BR1', eune: 'EUN1', euw: 'EUW1', jp: 'JP1', kr: 'KR', lan: 'LA1', las: 'LA2',
  na: 'NA1', oce: 'OC1', ph: 'PH2', ru: 'RU', sg: 'SG2', th: 'TH2', tr: 'TR1', tw: 'TW2', vn: 'VN2',
}

/** Riot game names are 3 to 16 characters, tags 2 to 5 (groupTeamSyncCore.parseRiotIdInput uses the same). */
function validRiotId(gameName: string, tagLine: string): boolean {
  return gameName.length >= 3 && gameName.length <= 16 && tagLine.length >= 2 && tagLine.length <= 5 && !/[#/?]/.test(gameName + tagLine)
}

function platformOfSlug(slug: string | undefined): Platform | null {
  if (!slug) return null
  const s = slug.toLowerCase()
  return OPGG_SLUG_TO_PLATFORM[s] ?? normalizePlatform(s)
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s.replace(/\+/g, ' ')) } catch { return s }
}

/**
 * What the staff typed to add a guest: a Riot ID ("Name#TAG") or an op.gg profile link
 * (op.gg/summoners/euw/Name-TAG, op.gg/lol/summoners/euw/Name-TAG, op.gg/fr/lol/summoners/euw/Name-TAG, any
 * www. or region. prefix). The tag is after the LAST '-' of the link (a game name may hold '-'). A multi-search
 * link is refused ('multi'): one guest at a time. A Riot ID has no platform (null): the caller supplies one.
 */
export function parseGuestInput(raw: string): ParsedGuestInput {
  const input = (raw ?? '').trim()
  if (!input) return { ok: false, error: 'empty' }

  const looksLikeUrl = /^(https?:\/\/)?([a-z0-9-]+\.)*op\.gg(\/|$)/i.test(input)
  if (looksLikeUrl) {
    let url: URL
    try { url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`) } catch { return { ok: false, error: 'invalid' } }
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts.some((p) => p.toLowerCase() === 'multisearch')) return { ok: false, error: 'multi' }
    const at = parts.findIndex((p) => /^summoners?$/i.test(p))
    if (at < 0) return { ok: false, error: 'invalid' }
    // Old links: euw.op.gg/summoner/userName=Name (no tag, the account cannot be told).
    if (/^summoner$/i.test(parts[at]) || parts.slice(at + 1).some((p) => p.includes('='))) return { ok: false, error: 'no_tag' }
    const slug = parts[at + 1]
    const idPart = parts[at + 2]
    if (!idPart) return { ok: false, error: 'invalid' }
    const id = safeDecode(idPart).trim()
    // Some links keep the '#' encoded (Name%23TAG): accept it like a Riot ID.
    const cut = id.includes('#') ? id.lastIndexOf('#') : id.lastIndexOf('-')
    if (cut <= 0 || cut === id.length - 1) return { ok: false, error: 'no_tag' }
    const gameName = id.slice(0, cut).trim()
    const tagLine = id.slice(cut + 1).trim()
    if (!validRiotId(gameName, tagLine)) return { ok: false, error: 'invalid' }
    return { ok: true, gameName, tagLine, platform: platformOfSlug(slug), source: 'opgg' }
  }

  if (/^https?:\/\//i.test(input)) return { ok: false, error: 'invalid' }
  const i = input.lastIndexOf('#')
  if (i < 0) return { ok: false, error: 'no_tag' }
  const gameName = input.slice(0, i).trim()
  const tagLine = input.slice(i + 1).trim()
  if (!gameName || !tagLine) return { ok: false, error: 'no_tag' }
  if (!validRiotId(gameName, tagLine)) return { ok: false, error: 'invalid' }
  return { ok: true, gameName, tagLine, platform: null, source: 'riot_id' }
}

// ── Stats player keys and the selection ──────────────────────────────────────────────────────────────────────────

/**
 * The key a player has in the team stats selection, the same on every device and on the web: the puuid when
 * known (never changes), else 'rid:' and the folded Riot ID. Null without either.
 */
export function statsPlayerKey(p: { puuid?: string | null; ign?: string | null; tagLine?: string | null; riotId?: string | null }): string | null {
  if (p.puuid) return p.puuid
  let ign = p.ign ?? null
  let tag = p.tagLine ?? null
  if (!ign && p.riotId) {
    const i = p.riotId.lastIndexOf('#')
    ign = i < 0 ? p.riotId : p.riotId.slice(0, i)
    tag = i < 0 ? null : p.riotId.slice(i + 1)
  }
  const k = riotIdKey(ign, tag)
  return k ? `rid:${k}` : null
}

/** All the keys a player may be saved under (puuid, Riot ID): a selection saved before the puuid was known still matches. */
export function statsPlayerKeys(p: { puuid?: string | null; ign?: string | null; tagLine?: string | null; riotId?: string | null }): string[] {
  const out: string[] = []
  if (p.puuid) out.push(p.puuid)
  const byName = statsPlayerKey({ ...p, puuid: null })
  if (byName) out.push(byName)
  return out
}

/** The team stats need a selection above this many players. */
export const STATS_SELECTION_THRESHOLD = 5
/** Saved selections are capped (team_stats_selection: 30 keys). */
export const STATS_SELECTION_MAX = 30

/**
 * Which players the team stats show for me.
 *  - 5 players or fewer: all of them ('all'), no choice to make.
 *  - My saved choice, kept to the players still in the roster ('saved'), when at least one is left.
 *  - Else the starters ('starters'), or everyone when no starter is set ('all').
 */
export function resolveStatsSelection(roster: ReadonlyArray<Pick<RosterEntry, 'key' | 'lineup' | 'puuid' | 'riotId'>>, saved: readonly string[] | null): StatsSelection {
  const withKey = roster.filter((r): r is typeof r & { key: string } => !!r.key)
  const all = withKey.map((r) => r.key)
  if (withKey.length <= STATS_SELECTION_THRESHOLD) return { keys: all, source: 'all' }
  if (saved && saved.length > 0) {
    const wanted = new Set(saved)
    const keys = withKey.filter((r) => statsPlayerKeys(r).some((k) => wanted.has(k)) || wanted.has(r.key)).map((r) => r.key)
    if (keys.length > 0) return { keys, source: 'saved' }
  }
  const starters = withKey.filter((r) => r.lineup === 'starter').map((r) => r.key)
  return starters.length > 0 ? { keys: starters, source: 'starters' } : { keys: all, source: 'all' }
}

/** A selection to save: deduplicated, capped, never empty (an empty choice means "back to the default": null). */
export function normalizeSelection(keys: readonly string[] | null): string[] | null {
  if (!keys) return null
  const out = Array.from(new Set(keys.map((k) => k.trim()).filter((k) => k.length > 0 && k.length <= 120))).slice(0, STATS_SELECTION_MAX)
  return out.length > 0 ? out : null
}

/**
 * The stats rows (SynergyPlayerStats, keyed by the local team member id) of the selected players only. A player
 * whose team member is unknown is kept (never hide a row by mistake).
 */
export function filterStatsPlayers<T extends { memberId: string }>(
  players: readonly T[],
  members: ReadonlyArray<{ id: string; puuid?: string | null; ign?: string | null; tagLine?: string | null }>,
  selection: StatsSelection,
): T[] {
  if (selection.source === 'all') return [...players]
  const wanted = new Set(selection.keys)
  const byId = new Map(members.map((m) => [m.id, m]))
  return players.filter((p) => {
    const m = byId.get(p.memberId)
    if (!m) return true
    return statsPlayerKeys(m).some((k) => wanted.has(k))
  })
}

// ── Roster ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface RosterMemberRow {
  userId: string
  role: string
  alsoPlays?: boolean
  displayName: string | null
  riotId: string | null
  puuid: string | null
  puuidStatus?: string | null
  lineup: Lineup | null
  /** 30/11, read when present (before the migration it is derived from the columns above). */
  staffRoles?: string[] | null
  isCaptain?: boolean
}

const LINEUP_ORDER: Record<string, number> = { starter: 0, sub: 1 }
const LANE_ORDER: Record<string, number> = { TOP: 0, JUNGLE: 1, MID: 2, ADC: 3, SUPPORT: 4 }

/**
 * The group's players: members who play (role player, or an owner who also plays) and the guests not merged yet.
 * Cyber B1: a guest stays in the roster even when a member declares the same Riot account. A declared Riot ID is no
 * proof, so it only shows as a merge proposal (`mergeCandidateUserId`, kept only while that member still plays in
 * the group and holds that verified puuid) until the staff confirms it. Starters first, then subs, then the rest,
 * by lane then name.
 */
export function buildRoster(members: readonly RosterMemberRow[], guests: readonly GuestPlayer[]): RosterEntry[] {
  const out: RosterEntry[] = []
  const userByPuuid = new Map<string, string>()
  for (const m of members) {
    if (!playsInGroup(m)) continue
    // Only a server-verified puuid is used as the member's stats key (#38).
    const puuid = m.puuid && (m.puuidStatus === undefined || m.puuidStatus === 'verified') ? m.puuid : null
    if (puuid) userByPuuid.set(puuid, m.userId)
    out.push({
      key: statsPlayerKey({ puuid, riotId: m.riotId }),
      kind: 'member', userId: m.userId, guestId: null,
      displayName: m.displayName || m.riotId || '—', riotId: m.riotId, puuid,
      lineup: m.lineup ?? null, lane: null, puuidStatus: null, mergeCandidateUserId: null,
      roles: rolesFromLegacy(m), plays: true, isCaptain: !!m.isCaptain, trialId: null, status: rosterStatusOf(rolesFromLegacy(m)),
    })
  }
  for (const g of guests) {
    if (g.mergedUserId) continue
    const riotId = `${g.gameName}#${g.tagLine}`
    const candidate = g.puuid ? userByPuuid.get(g.puuid) ?? null : null
    out.push({
      key: statsPlayerKey({ puuid: g.puuid, riotId }),
      kind: 'guest', userId: null, guestId: g.id,
      displayName: g.displayName || riotId, riotId, puuid: g.puuid,
      lineup: g.lineup, lane: g.lane, puuidStatus: g.puuidStatus,
      mergeCandidateUserId: candidate,
      roles: (g.roles && g.roles.length ? g.roles : g.lineup ? [g.lineup] : []) as RosterRole[], plays: true, isCaptain: false, trialId: null,
      status: rosterStatusOf(g.roles && g.roles.length ? g.roles : g.lineup ? [g.lineup] : []),
    })
  }
  return sortRoster(out)
}

/** Starters, then subs, then tryouts, then the staff who do not play. By lane, then name. */
export function sortRoster(list: RosterEntry[]): RosterEntry[] {
  const rank = (e: RosterEntry) => (e.roles.includes('starter') ? 0 : e.roles.includes('sub') ? 1 : e.roles.includes('tryout') ? 2 : e.lineup ? LINEUP_ORDER[e.lineup] : 3)
  return list.sort((a, b) => rank(a) - rank(b)
    || (LANE_ORDER[a.lane ?? ''] ?? 5) - (LANE_ORDER[b.lane ?? ''] ?? 5)
    || a.displayName.localeCompare(b.displayName))
}

// ── 30/11: cumulative roles (docs/contracts/roster.md) ──────────────────────────────────────────────────────────

const canonical = (roles: readonly string[]): RosterRole[] =>
  ROSTER_ROLES.filter((r) => roles.includes(r))

/**
 * A member's roles from the older columns, the same rule as the migration 20261130120000 (used before it is applied):
 * the seat (if not player), the extra staff roles (not for the owner), the lineup, and sub for one who plays with none.
 */
export function rolesFromLegacy(m: { role: string; staffRoles?: readonly string[] | null; lineup?: Lineup | null; alsoPlays?: boolean }): RosterRole[] {
  const out: string[] = []
  if (m.role !== 'player') out.push(m.role)
  if (m.role !== 'owner') out.push(...(m.staffRoles ?? []))
  if (m.lineup) out.push(m.lineup)
  else if (m.role === 'player' || (m.role === 'owner' && m.alsoPlays)) out.push('sub')
  return canonical(out)
}

export const playsFromRoles = (roles: readonly string[]): boolean => roles.some((r) => (PLAYER_ROLES as readonly string[]).includes(r))

/** 02/12: the one player status from the roles: an open trial (tryout) wins, then starter, then sub; null otherwise. */
export function rosterStatusOf(roles: readonly string[]): RosterStatus | null {
  return roles.includes('tryout') ? 'trial' : roles.includes('starter') ? 'starter' : roles.includes('sub') ? 'sub' : null
}

/** 02/12: team_rosters.status of a published player (column values: starter, substitute, trial). */
export function publishedStatusOf(status: RosterStatus | null | undefined): 'starter' | 'substitute' | 'trial' {
  // A published player the roster does not know is never a starter by default (« Gridouu · starter » bug).
  return status === 'starter' ? 'starter' : status === 'trial' ? 'trial' : 'substitute'
}

/**
 * 03/12/2026 (Chief: a player made starter in the Lobby was not counted by the Planning): the status of the published
 * roster's rows (team_rosters.status, written at the last publish) read again from the group's roles
 * (set_roster_roles: group_members.roles, group_guest_players.roles), the one source of truth. Without the group
 * roster (not readable: the Discord bot's service role, an older server), the stored status is kept.
 */
export function liveRosterStatus<T extends { userId: string | null; puuid: string | null; ign: string | null; tagLine: string | null; status: string }>(
  rows: readonly T[], groupRoster: readonly RosterEntry[],
): T[] {
  if (groupRoster.length === 0) return [...rows]
  return rows.map((r) => ({ ...r, status: publishedStatusOf(rosterEntryOf(groupRoster, r)?.status) }))
}

/**
 * 02/12: the roster entry a published team member is (same identities as the publish link: the account, else the
 * verified puuid, else the Riot ID), for its status. Null when none.
 */
export function rosterEntryOf(
  roster: readonly RosterEntry[], who: { userId?: string | null; puuid?: string | null; ign?: string | null; tagLine?: string | null },
): RosterEntry | null {
  if (who.userId) { const e = roster.find((x) => x.userId === who.userId); if (e) return e }
  if (who.puuid) { const e = roster.find((x) => x.puuid === who.puuid); if (e) return e }
  const key = riotIdKey(who.ign, who.tagLine)
  return key ? roster.find((x) => riotIdKeyOf(x.riotId) === key) ?? null : null
}

/**
 * What set_roster_roles accepts (the server checks it again): known roles, not starter and sub together, no owner
 * given or taken, a member with one role at least, a guest with roster roles only. 02/12 (migration 20261202130000):
 * the owner's coach / manager / analyst are display labels that only the owner changes, on their own row (one owner per
 * group, so « the caller is the owner » means it is their row); labels sent back unchanged are fine for the staff.
 * Returns the canonical list, or the error code the server would answer.
 */
export function checkRosterRoles(
  roles: readonly string[],
  target: { kind: 'member' | 'guest'; currentRoles: readonly string[] },
  callerIsOwner: boolean,
): { ok: true; roles: RosterRole[] } | { ok: false; code: 'INVALID' | 'OWNER_FIXED' | 'NO_ROLE' | 'FORBIDDEN' } {
  if (roles.some((r) => !(ROSTER_ROLES as readonly string[]).includes(r))) return { ok: false, code: 'INVALID' }
  const next = canonical(roles)
  if (next.includes('starter') && next.includes('sub')) return { ok: false, code: 'INVALID' }
  if (target.kind === 'guest') {
    return next.every((r) => (PLAYER_ROLES as readonly string[]).includes(r)) ? { ok: true, roles: next } : { ok: false, code: 'INVALID' }
  }
  if (next.includes('owner') !== target.currentRoles.includes('owner')) return { ok: false, code: 'OWNER_FIXED' }
  if (next.length === 0) return { ok: false, code: 'NO_ROLE' }
  const staff = (l: readonly string[]) => l.filter((r) => (STAFF_ROLES as readonly string[]).includes(r)).sort().join(',')
  if (next.includes('owner') && staff(next) !== staff(target.currentRoles) && !callerIsOwner) return { ok: false, code: 'INVALID' }
  if (staff(next) !== staff(target.currentRoles) && !callerIsOwner) return { ok: false, code: 'FORBIDDEN' }
  return { ok: true, roles: next }
}

/** One row of list_group_roster (migration 20261130120000). */
export interface GroupRosterRow {
  kind: 'member' | 'guest'; user_id: string | null; guest_id: string | null; display_name: string | null; riot_id: string | null
  puuid: string | null; puuid_status: string | null; roles: string[] | null; is_captain: boolean | null
  lane: string | null; platform: string | null; merge_candidate_user_id: string | null; trial_id: string | null
}

export function fromGroupRosterRows(rows: readonly GroupRosterRow[]): RosterEntry[] {
  return sortRoster(rows.map((r): RosterEntry => {
    const roles = canonical(r.roles ?? [])
    // A member's stats key comes from a server-verified puuid only (#38). A guest's puuid is the server's.
    const puuid = r.kind === 'member' ? (r.puuid && r.puuid_status === 'verified' ? r.puuid : null) : r.puuid
    return {
      key: statsPlayerKey({ puuid, riotId: r.riot_id }),
      kind: r.kind, userId: r.user_id, guestId: r.guest_id,
      displayName: r.display_name || r.riot_id || '—', riotId: r.riot_id, puuid,
      lineup: roles.includes('starter') ? 'starter' : roles.includes('sub') ? 'sub' : null,
      lane: (r.lane as TrialRole | null) ?? null,
      puuidStatus: r.kind === 'guest' ? (r.puuid_status as RosterEntry['puuidStatus']) ?? null : null,
      mergeCandidateUserId: r.merge_candidate_user_id ?? null,
      roles, plays: playsFromRoles(roles), isCaptain: !!r.is_captain, trialId: r.trial_id ?? null, status: rosterStatusOf(roles),
    }
  }))
}

/**
 * The guests in the shape the group → local team sync reads (groupTeamSyncCore.planGroupTeamSync takes
 * `members`; the lanes and platforms go with the plan's `add` entries, by Riot ID key). Merged guests are left out:
 * the member carries the same puuid, so the team keeps the same local member (history, pool, stats).
 */
export function guestSyncInputs(guests: readonly GuestPlayer[]): {
  members: Array<{ role: 'player'; displayName: string; riotId: string; puuid: string | null }>
  lanes: Map<string, TrialRole>
  platforms: Map<string, string>
} {
  const members: Array<{ role: 'player'; displayName: string; riotId: string; puuid: string | null }> = []
  const lanes = new Map<string, TrialRole>()
  const platforms = new Map<string, string>()
  for (const g of guests) {
    if (g.mergedUserId) continue
    const riotId = `${g.gameName}#${g.tagLine}`
    members.push({ role: 'player', displayName: g.displayName || g.gameName, riotId, puuid: g.puuid })
    const k = riotIdKey(g.gameName, g.tagLine)
    if (!k) continue
    if (g.lane) lanes.set(k, g.lane)
    platforms.set(k, g.platform)
  }
  return { members, lanes, platforms }
}

/**
 * The list to give planGroupTeamSync: the unmerged guests FIRST, then the group's members. The sync keeps the first
 * player for a puuid or a Riot ID, so a member who declares a guest's Riot account (Cyber B1) cannot take the guest's
 * local team member, and so the guest's games and stats, before the staff confirms the merge.
 */
export function teamSyncMembers<M extends { puuid?: string | null; riotId: string | null }>(
  groupMembers: readonly M[],
  guests: readonly GuestPlayer[],
): Array<M | { role: 'player'; displayName: string; riotId: string; puuid: string | null }> {
  return [...guestSyncInputs(guests).members, ...groupMembers]
}

/** The members' verified puuids that count as "players of the group" for the detection: never a guest's own one. */
export function detectionMemberPuuids(
  members: ReadonlyArray<{ role: string; alsoPlays?: boolean; puuid: string | null; puuidStatus?: string | null }>,
  guests: ReadonlyArray<Pick<GuestPlayer, 'puuid' | 'mergedUserId'>>,
): Set<string> {
  const guestPuuids = new Set(guests.filter((g) => !g.mergedUserId && g.puuid).map((g) => g.puuid as string))
  return new Set(members
    .filter((m) => playsInGroup(m) && m.puuid && m.puuidStatus === 'verified' && !guestPuuids.has(m.puuid))
    .map((m) => m.puuid as string))
}

// ── Games played with the team ─────────────────────────────────────────────────────────────────────────────────

/** Riot queues that count as playing together: flex (440) and custom games (0, scrims and tournaments). */
export const TEAM_QUEUES: readonly number[] = [440, 0]
/** Group players on the guest's side for the game to count (the guest makes 3 with them, synergy's minTogether). */
export const MIN_GROUP_TEAMMATES = 2

export interface MatchForDetection {
  metadata?: { matchId?: string }
  info?: {
    queueId?: number
    gameStartTimestamp?: number
    gameCreation?: number
    gameDuration?: number
    participants?: Array<{
      puuid?: string; teamId?: number; win?: boolean
      championName?: string; kills?: number; deaths?: number; assists?: number
      riotIdGameName?: string; summonerName?: string
    }>
  }
}

/** Data Dragon id as the server accepts it (group_guest_games_champion_check), else null. */
function championOf(name: unknown): string | null {
  return typeof name === 'string' && /^[A-Za-z0-9_]{1,30}$/.test(name) ? name : null
}

/** K/D/A as the server accepts it (all three, 0 to 200), else all null. */
function kdaOf(p: { kills?: unknown; deaths?: unknown; assists?: unknown }): { kills: number | null; deaths: number | null; assists: number | null } {
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 200
  return ok(p.kills) && ok(p.deaths) && ok(p.assists)
    ? { kills: p.kills, deaths: p.deaths, assists: p.assists }
    : { kills: null, deaths: null, assists: null }
}

/** The Riot game name seen in the match, 1 to 32 printable characters ('?' when the match has none). */
function teammateName(p: { riotIdGameName?: unknown; summonerName?: unknown }): string {
  const raw = typeof p.riotIdGameName === 'string' && p.riotIdGameName.trim() ? p.riotIdGameName
    : typeof p.summonerName === 'string' ? p.summonerName : ''
  // eslint-disable-next-line no-control-regex
  const clean = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, 32)
  return clean || '?'
}

/** The game has every detail the screen shows (otherwise the detection sends it again to complete it). */
export function hasGameDetails(g: GuestGame): boolean {
  return !!g.champion && g.kills != null && Array.isArray(g.teammateList)
}

/**
 * The guests who played this match on the same side as at least `minTeammates` players of the group, in a team
 * queue. Matched on the puuid only (a Riot ID changes on a rename). `groupPuuids` = the members' verified puuids.
 * The other guests count as players of the group too (two tryouts with three members is a team game). A guest
 * who is also a member (same puuid) is not a guest here. Remakes (under 5 minutes) do not count.
 */
export function findGuestsInMatch(
  match: MatchForDetection | null | undefined,
  guests: ReadonlyArray<Pick<GuestPlayer, 'id' | 'puuid'>>,
  groupPuuids: ReadonlySet<string>,
  opts: {
    minTeammates?: number; queues?: readonly number[]
    /** 30/11 (decision 1): the guests' puuids that count as players of the group (starter, sub, active trial).
     *  Default: every guest given. */
    teammateGuests?: ReadonlySet<string>
  } = {},
): GuestGame[] {
  const info = match?.info
  const matchId = match?.metadata?.matchId
  if (!info || !matchId || !Array.isArray(info.participants)) return []
  const queues = opts.queues ?? TEAM_QUEUES
  if (typeof info.queueId !== 'number' || !queues.includes(info.queueId)) return []
  if ((info.gameDuration ?? 0) > 0 && (info.gameDuration as number) < 300) return []
  const minTeammates = Math.max(1, opts.minTeammates ?? MIN_GROUP_TEAMMATES)
  const start = info.gameStartTimestamp ?? info.gameCreation
  const playedAt = typeof start === 'number' && start > 0 ? new Date(start).toISOString() : null

  const everyone = new Set(groupPuuids)
  for (const g of guests) if (g.puuid && (!opts.teammateGuests || opts.teammateGuests.has(g.puuid))) everyone.add(g.puuid)
  const out: GuestGame[] = []
  for (const g of guests) {
    if (!g.puuid || groupPuuids.has(g.puuid)) continue
    const me = info.participants.find((p) => p.puuid === g.puuid)
    if (!me || (me.teamId !== 100 && me.teamId !== 200)) continue
    const side = info.participants.filter((p) => p.teamId === me.teamId && p.puuid && p.puuid !== g.puuid && everyone.has(p.puuid))
    const teammates = side.length
    // At least one real member on that side: a game of guests only is not a game of the team.
    const members = info.participants.filter((p) => p.teamId === me.teamId && p.puuid && groupPuuids.has(p.puuid)).length
    if (teammates < minTeammates || members < 1) continue
    const list = side.slice(0, 4).map((p) => ({ puuid: p.puuid as string, name: teammateName(p) }))
    out.push({
      guestId: g.id, matchId, queueId: info.queueId, playedAt, win: typeof me.win === 'boolean' ? me.win : null,
      teammates: list.length, champion: championOf(me.championName), ...kdaOf(me),
      teammateList: list.every((t) => /^[A-Za-z0-9_-]{30,100}$/.test(t.puuid)) ? list : null,
    })
  }
  return out
}

/** Trial statuses of a trial in progress (the trial player is with the team). */
export const ACTIVE_TRIAL_STATUSES: readonly string[] = ['invited', 'trialing']

/**
 * 30/11 (decision 1, docs/DECISIONS.md): does this guest count as a player of the team (the 3-players rule of a team
 * game, the collective stats roster)? A starter or a sub, or a guest whose trial is in progress. Cyber B1 still holds:
 * a merged guest is the member now, never counted twice.
 * `trialStatusByGuest`: guest id → trial status when the caller may read the trials (owner, coach, manager,
 * analyst), else null: the trial statuses are staff-only (RLS), so a player's device counts a guest with a lane (a
 * trial player's lane is the role tried; a rejected trial whose lane the staff kept still counts there).
 */
export function guestCountsForTeam(
  g: Pick<GuestPlayer, 'id' | 'lineup' | 'lane' | 'mergedUserId'>,
  trialStatusByGuest: ReadonlyMap<string, string> | null,
): boolean {
  if (g.mergedUserId) return false
  if (g.lineup === 'starter' || g.lineup === 'sub') return true
  if (trialStatusByGuest) return ACTIVE_TRIAL_STATUSES.includes(trialStatusByGuest.get(g.id) ?? '')
  return !!g.lane
}

/**
 * 30/11 (decision 2): the guests « Tous les joueurs » of an event takes by default: a lane or a lineup, or a trial in
 * progress. Same inputs as guestCountsForTeam.
 */
export function guestIsEventPlayer(
  g: Pick<GuestPlayer, 'id' | 'lineup' | 'lane' | 'mergedUserId'>,
  trialStatusByGuest: ReadonlyMap<string, string> | null,
): boolean {
  if (g.mergedUserId) return false
  return !!g.lane || !!g.lineup || ACTIVE_TRIAL_STATUSES.includes(trialStatusByGuest?.get(g.id) ?? '')
}

/**
 * 30/11 (§ 4): the team guests a stats roster lacks (the published team roster is the staff's last publish, a guest
 * added since is not in it). A guest is already there when a member has its puuid or its Riot ID.
 */
export function guestsMissingFromTeam(
  team: ReadonlyArray<{ puuid?: string | null; ign?: string | null; tagLine?: string | null }>,
  guests: readonly GuestPlayer[],
): GuestPlayer[] {
  const puuids = new Set(team.map((m) => m.puuid).filter(Boolean))
  const ids = new Set(team.map((m) => riotIdKey(m.ign, m.tagLine)).filter(Boolean))
  return guests.filter((g) => !g.mergedUserId && !(g.puuid && puuids.has(g.puuid)) && !ids.has(riotIdKey(g.gameName, g.tagLine)))
}

/** Games per guest, most recent first, one row per match. */
export function gamesByGuest(games: readonly GuestGame[]): Map<string, GuestGame[]> {
  const out = new Map<string, GuestGame[]>()
  const seen = new Set<string>()
  for (const g of games) {
    const k = `${g.guestId}|${g.matchId}`
    if (seen.has(k)) continue
    seen.add(k)
    const list = out.get(g.guestId) ?? []
    list.push(g)
    out.set(g.guestId, list)
  }
  for (const list of out.values()) list.sort((a, b) => (b.playedAt ?? '').localeCompare(a.playedAt ?? ''))
  return out
}

/** Games of a trial period (dates inclusive, YYYY-MM-DD, null = open end). */
export function gamesInPeriod(games: readonly GuestGame[], start: string | null, end: string | null): GuestGame[] {
  return games.filter((g) => {
    if (!g.playedAt) return !start && !end
    const day = g.playedAt.slice(0, 10)
    return (!start || day >= start) && (!end || day <= end)
  })
}

/** Win rate of a set of games (null when none has a result). */
export function winRateOf(games: readonly GuestGame[]): number | null {
  const decided = games.filter((g) => g.win !== null)
  return decided.length ? decided.filter((g) => g.win).length / decided.length : null
}
