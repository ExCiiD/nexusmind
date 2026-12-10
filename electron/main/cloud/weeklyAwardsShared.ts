/**
 * 04/12/2026 · The weekly awards shared by a group: the IO around src/lib/weeklyAwardsSharedCore.ts (server functions
 * of supabase/migrations/20261204120000_group_weekly_awards.sql). Every call answers null when it cannot (signed out,
 * offline, not a member): electron/main/weeklyAwards.ts then keeps its local computation. While the migration is not
 * applied, the roster is read from the group's tables directly.
 *
 * Audit v2 B2 (07/12): each server feature backs off on its own. A missing function or table (isSharedUnavailable:
 * PGRST202 / PGRST205 / 42883 / 42P01) means « that feature is not deployed yet »: silent, and only that feature is not
 * asked again for an hour. Before, the live race (20261206200000, not applied in production) failing switched off the
 * roster, the finished weeks and the readings too, which production already has: the frames differed per PC again.
 */
import { getSupabase, getSessionUserId } from './supabase'
import { listTeamGuests } from '../../../src/lib/guestDetectData'
import { MVP_RULE_FALLBACK, MVP_RULE_VERSION } from '../../../src/lib/weeklyAwardsCore'
import {
  READINGS_KEEP_MS,
  fallbackRoster,
  isBadRule,
  isSharedUnavailable,
  parseSharedReadings,
  parseSharedRoster,
  parseLiveRaces,
  parseSharedWeeks,
  readingBatches,
  type LiveRaceRow,
  type SharedReading,
  type SharedRoster,
  type SharedWeekRow,
} from '../../../src/lib/weeklyAwardsSharedCore'

/**
 * The server features, each from its migration: roster (weekly_awards_roster), weeks (group_weekly_awards,
 * submit_weekly_awards), readings (group_rank_readings, submit_rank_readings): 20261204120000; live (group_live_awards,
 * submit_live_awards): 20261206200000.
 */
export type SharedFeature = 'roster' | 'weeks' | 'readings' | 'live'

/** After the server says a feature's function or table does not exist, that feature is not asked again before this. */
const UNAVAILABLE_RETRY_MS = 60 * 60_000
const unavailableUntil = new Map<SharedFeature, number>()

const errorText = (err: unknown) => (err as Error)?.message ?? String(err)

function noteError(feature: SharedFeature, what: string, err: unknown): void {
  if (isSharedUnavailable(err)) {
    // Not deployed yet: silent, this feature only.
    unavailableUntil.set(feature, Date.now() + UNAVAILABLE_RETRY_MS)
    return
  }
  console.warn(`[awards] shared ${what} failed:`, errorText(err))
}

/** This server feature may be used now (it answered, or was not tried for an hour since it was found missing). */
export function sharedAvailable(feature: SharedFeature, now: number = Date.now()): boolean {
  return now >= (unavailableUntil.get(feature) ?? 0)
}

/**
 * Counter-audit N1 (10/12): when the server refuses MVP_RULE_VERSION (its maximum is lower: the migration raising it is
 * not applied), the weeks are shared under MVP_RULE_FALLBACK until this time, then MVP_RULE_VERSION is tried again.
 */
const RULE_RETRY_MS = 6 * 60 * 60_000
let ruleCappedUntil = 0

/** The rule the finished weeks are shared under now. */
export function sharedWeekRule(now: number = Date.now()): number {
  return now < ruleCappedUntil ? MVP_RULE_FALLBACK : MVP_RULE_VERSION
}

/** For the tests. */
export function resetSharedAwardsForTests(): void {
  unavailableUntil.clear()
  ruleCappedUntil = 0
}

/**
 * The group's roster. `canonical`: from the server function (the same for every member, the one the server checks
 * the results against); otherwise read from the group's tables (the migration is not applied: nothing will be shared).
 */
export async function fetchGroupRoster(groupId: string): Promise<{ roster: SharedRoster; canonical: boolean } | null> {
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return null
  const sb = getSupabase()
  if (sharedAvailable('roster')) {
    const { data, error } = await sb.rpc('weekly_awards_roster', { p_group: groupId })
    if (!error) {
      const roster = parseSharedRoster(data)
      return roster ? { roster, canonical: true } : null
    }
    noteError('roster', 'roster', error)
    if (!isSharedUnavailable(error)) return null
  }
  try {
    const { data, error } = await sb.from('group_members').select('role, also_plays, puuid, puuid_status').eq('group_id', groupId)
    if (error) throw error
    const guests = await listTeamGuests(sb, groupId, uid)
    return { roster: fallbackRoster((data ?? []) as Array<{ role: string; also_plays?: boolean | null; puuid?: string | null; puuid_status?: string | null }>, guests), canonical: false }
  } catch (err) {
    console.warn('[awards] group roster read failed:', errorText(err))
    return null
  }
}

/** The shared results of these weeks; null when they could not be read. */
export async function fetchSharedWeeks(groupId: string, weekKeys: readonly string[]): Promise<SharedWeekRow[] | null> {
  if (!sharedAvailable('weeks') || weekKeys.length === 0) return null
  const { data, error } = await getSupabase()
    .from('group_weekly_awards')
    .select('kind, week_key, winner_puuid, value, games, race, roster_puuids, rule_version')
    .eq('group_id', groupId)
    .in('week_key', [...weekKeys])
  if (error) { noteError('weeks', 'results read', error); return null }
  return parseSharedWeeks(data)
}

/**
 * Sends a week's result. The server keeps the first one (or replaces an older rule's) and answers the rows it holds
 * for that week, which are the ones to show. Null when refused or unreachable; 'bad_rule' when the server's maximum
 * rule is below `ruleVersion` (then sharedWeekRule answers MVP_RULE_FALLBACK for RULE_RETRY_MS).
 */
export async function submitSharedWeek(
  groupId: string,
  weekKey: string,
  roster: readonly string[],
  ruleVersion: number,
  rows: unknown[],
): Promise<SharedWeekRow[] | null | 'bad_rule'> {
  if (!sharedAvailable('weeks')) return null
  const { data, error } = await getSupabase().rpc('submit_weekly_awards', {
    p_group: groupId, p_week: weekKey, p_roster: [...roster], p_rule: ruleVersion, p_rows: rows,
  })
  if (error && isBadRule(error) && ruleVersion > MVP_RULE_FALLBACK) {
    ruleCappedUntil = Date.now() + RULE_RETRY_MS
    console.log(`[awards] the server keeps rule ${MVP_RULE_FALLBACK} for now: weeks shared under it, rule ${ruleVersion} tried again later`)
    return 'bad_rule'
  }
  if (error) { noteError('weeks', 'results write', error); return null }
  return parseSharedWeeks(data)
}

/** The group's rank readings of the last READINGS_KEEP_MS; null when they could not be read. */
export async function fetchSharedReadings(groupId: string, now: number = Date.now()): Promise<SharedReading[] | null> {
  if (!sharedAvailable('readings')) return null
  const { data, error } = await getSupabase()
    .from('group_rank_readings')
    .select('puuid, ladder, wins, losses, taken_at, seen_at')
    .eq('group_id', groupId)
    .gte('seen_at', new Date(now - READINGS_KEEP_MS).toISOString())
    .limit(5000)
  if (error) { noteError('readings', 'readings read', error); return null }
  return parseSharedReadings(data)
}

/** Sends this PC's Solo/Duo readings of the roster's players. False when not all of them were taken. */
export async function submitSharedReadings(
  groupId: string,
  rows: ReadonlyArray<{ puuid: string; ladder: number; wins: number; losses: number; takenAt: Date; seenAt: Date }>,
  roster: ReadonlySet<string>,
): Promise<boolean> {
  if (!sharedAvailable('readings')) return false
  for (const batch of readingBatches(rows, roster)) {
    const { error } = await getSupabase().rpc('submit_rank_readings', { p_group: groupId, p_rows: batch })
    if (error) { noteError('readings', 'readings write', error); return false }
  }
  return true
}

// ── Live race (06/12) ──────────────────────────────────────────────────────

/** The group's live races of these weeks (group_live_awards); null when they could not be read. */
export async function fetchLiveRaces(groupId: string, weekKeys: readonly string[]): Promise<LiveRaceRow[] | null> {
  if (!sharedAvailable('live') || weekKeys.length === 0) return null
  const { data, error } = await getSupabase()
    .from('group_live_awards')
    .select('week_key, race, roster_puuids, rule_version, computed_at')
    .eq('group_id', groupId)
    .in('week_key', [...weekKeys])
  if (error) { noteError('live', 'live race read', error); return null }
  return parseLiveRaces(data)
}

/**
 * Publishes the race this PC computed at `computedAt`. The server keeps the latest computed_at (and never an older
 * rule over a newer one) and answers the row it holds, which is the one to show. Null when refused or unreachable.
 */
export async function submitLiveRace(
  groupId: string,
  weekKey: string,
  roster: readonly string[],
  ruleVersion: number,
  race: Record<string, unknown>,
  computedAt: number,
): Promise<LiveRaceRow | null> {
  if (!sharedAvailable('live')) return null
  const { data, error } = await getSupabase().rpc('submit_live_awards', {
    p_group: groupId, p_week: weekKey, p_roster: [...roster], p_rule: ruleVersion, p_race: race,
    p_computed_at: new Date(computedAt).toISOString(),
  })
  if (error) { noteError('live', 'live race write', error); return null }
  return parseLiveRaces(data)[0] ?? null
}

// ── Team session games (06/12) ─────────────────────────────────────────────

export interface SessionGameRef {
  id: string
  matchId: string
  ourTeamId: 100 | 200 | null
}

/**
 * The group's fetched team session games stored since `sinceMs` (ids only: the bodies are read once, fetchSessionGameBodies).
 * Null when they could not be read. Read under RLS (any member of the group), no Riot call.
 */
export async function fetchSessionGameRefs(groupId: string, sinceMs: number): Promise<SessionGameRef[] | null> {
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return null
  const { data, error } = await getSupabase()
    .from('team_session_games')
    .select('id, match_id, our_team_id, team_sessions!inner(group_id)')
    .eq('team_sessions.group_id', groupId)
    .eq('status', 'fetched')
    .not('match_json', 'is', null)
    .gte('created_at', new Date(sinceMs).toISOString())
    .limit(1000)
  if (error) { console.warn('[awards] session games read failed:', errorText(error)); return null }
  return ((data ?? []) as Array<{ id: string; match_id: string; our_team_id: number | null }>).map((r) => ({
    id: r.id, matchId: r.match_id, ourTeamId: r.our_team_id === 100 || r.our_team_id === 200 ? r.our_team_id : null,
  }))
}

/** The stored match bodies of these session games (by id); the ids that could not be read are left out. */
export async function fetchSessionGameBodies(ids: readonly string[]): Promise<Map<string, unknown>> {
  const out = new Map<string, unknown>()
  for (let i = 0; i < ids.length; i += 20) {
    const { data, error } = await getSupabase().from('team_session_games').select('id, match_json').in('id', ids.slice(i, i + 20))
    if (error) { console.warn('[awards] session game bodies read failed:', errorText(error)); continue }
    for (const r of (data ?? []) as Array<{ id: string; match_json: unknown }>) if (r.match_json) out.set(r.id, r.match_json)
  }
  return out
}
