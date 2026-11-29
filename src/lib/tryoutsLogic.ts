/**
 * Tryouts, guest players, starters / subs and the team stats selection (29/11/2026, docs/contracts/tryouts.md).
 * Pure and tested (tests/unit/tryoutsLogic.test.ts), shared by the main process, the renderer and the web: no I/O,
 * no Riot call, no screen import.
 */
import { riotIdKey } from './rosterLinkCore'
import { normalizePlatform, type Platform } from './riotRegionCore'
import { playsInGroup } from './permissions'
import type { GuestGame, GuestPlayer, Lineup, RosterEntry, StatsSelection, TrialRole } from './trials'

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
    })
  }
  return out.sort((a, b) =>
    (LINEUP_ORDER[a.lineup ?? ''] ?? 2) - (LINEUP_ORDER[b.lineup ?? ''] ?? 2)
    || (LANE_ORDER[a.lane ?? ''] ?? 5) - (LANE_ORDER[b.lane ?? ''] ?? 5)
    || a.displayName.localeCompare(b.displayName))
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
    participants?: Array<{ puuid?: string; teamId?: number; win?: boolean }>
  }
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
  opts: { minTeammates?: number; queues?: readonly number[] } = {},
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
  for (const g of guests) if (g.puuid) everyone.add(g.puuid)
  const out: GuestGame[] = []
  for (const g of guests) {
    if (!g.puuid || groupPuuids.has(g.puuid)) continue
    const me = info.participants.find((p) => p.puuid === g.puuid)
    if (!me || (me.teamId !== 100 && me.teamId !== 200)) continue
    const teammates = info.participants.filter((p) => p.teamId === me.teamId && p.puuid && p.puuid !== g.puuid && everyone.has(p.puuid)).length
    // At least one real member on that side: a game of guests only is not a game of the team.
    const members = info.participants.filter((p) => p.teamId === me.teamId && p.puuid && groupPuuids.has(p.puuid)).length
    if (teammates < minTeammates || members < 1) continue
    out.push({ guestId: g.id, matchId, queueId: info.queueId, playedAt, win: typeof me.win === 'boolean' ? me.win : null, teammates: Math.min(teammates, 4) })
  }
  return out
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
