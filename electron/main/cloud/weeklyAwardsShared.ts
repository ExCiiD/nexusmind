/**
 * 04/12/2026 · The weekly awards shared by a group: the IO around src/lib/weeklyAwardsSharedCore.ts (server functions
 * of supabase/migrations/20261204120000_group_weekly_awards.sql). Every call answers null when it cannot (signed out,
 * offline, not a member): electron/main/weeklyAwards.ts then keeps its local computation. While the migration is not
 * applied, the roster is read from the group's tables directly and nothing else is tried for an hour.
 */
import { getSupabase, getSessionUserId } from './supabase'
import { listTeamGuests } from '../../../src/lib/guestDetectData'
import {
  READINGS_KEEP_MS,
  fallbackRoster,
  isSharedUnavailable,
  parseSharedReadings,
  parseSharedRoster,
  parseSharedWeeks,
  readingBatches,
  type SharedReading,
  type SharedRoster,
  type SharedWeekRow,
} from '../../../src/lib/weeklyAwardsSharedCore'

/** After the server says the shared tables do not exist, they are not asked for again before this. */
const UNAVAILABLE_RETRY_MS = 60 * 60_000
let unavailableUntil = 0

const errorText = (err: unknown) => (err as Error)?.message ?? String(err)

function noteError(what: string, err: unknown): void {
  if (isSharedUnavailable(err)) {
    unavailableUntil = Date.now() + UNAVAILABLE_RETRY_MS
    return
  }
  console.warn(`[awards] shared ${what} failed:`, errorText(err))
}

/** The shared tables may be used now (they answered, or were not tried for an hour). */
export function sharedAvailable(now: number = Date.now()): boolean {
  return now >= unavailableUntil
}

/** For the tests. */
export function resetSharedAwardsForTests(): void {
  unavailableUntil = 0
}

/**
 * The group's roster. `canonical`: from the server function (the same for every member, the one the server checks
 * the results against); otherwise read from the group's tables (the migration is not applied: nothing will be shared).
 */
export async function fetchGroupRoster(groupId: string): Promise<{ roster: SharedRoster; canonical: boolean } | null> {
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return null
  const sb = getSupabase()
  if (sharedAvailable()) {
    const { data, error } = await sb.rpc('weekly_awards_roster', { p_group: groupId })
    if (!error) {
      const roster = parseSharedRoster(data)
      return roster ? { roster, canonical: true } : null
    }
    noteError('roster', error)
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
  if (!sharedAvailable() || weekKeys.length === 0) return null
  const { data, error } = await getSupabase()
    .from('group_weekly_awards')
    .select('kind, week_key, winner_puuid, value, games, race, roster_puuids, rule_version')
    .eq('group_id', groupId)
    .in('week_key', [...weekKeys])
  if (error) { noteError('results read', error); return null }
  return parseSharedWeeks(data)
}

/**
 * Sends a week's result. The server keeps the first one (or replaces an older rule's) and answers the rows it holds
 * for that week, which are the ones to show. Null when refused or unreachable.
 */
export async function submitSharedWeek(
  groupId: string,
  weekKey: string,
  roster: readonly string[],
  ruleVersion: number,
  rows: unknown[],
): Promise<SharedWeekRow[] | null> {
  if (!sharedAvailable()) return null
  const { data, error } = await getSupabase().rpc('submit_weekly_awards', {
    p_group: groupId, p_week: weekKey, p_roster: [...roster], p_rule: ruleVersion, p_rows: rows,
  })
  if (error) { noteError('results write', error); return null }
  return parseSharedWeeks(data)
}

/** The group's rank readings of the last READINGS_KEEP_MS; null when they could not be read. */
export async function fetchSharedReadings(groupId: string, now: number = Date.now()): Promise<SharedReading[] | null> {
  if (!sharedAvailable()) return null
  const { data, error } = await getSupabase()
    .from('group_rank_readings')
    .select('puuid, ladder, wins, losses, taken_at, seen_at')
    .eq('group_id', groupId)
    .gte('seen_at', new Date(now - READINGS_KEEP_MS).toISOString())
    .limit(5000)
  if (error) { noteError('readings read', error); return null }
  return parseSharedReadings(data)
}

/** Sends this PC's Solo/Duo readings of the roster's players. False when not all of them were taken. */
export async function submitSharedReadings(
  groupId: string,
  rows: ReadonlyArray<{ puuid: string; ladder: number; wins: number; losses: number; takenAt: Date; seenAt: Date }>,
  roster: ReadonlySet<string>,
): Promise<boolean> {
  if (!sharedAvailable()) return false
  for (const batch of readingBatches(rows, roster)) {
    const { error } = await getSupabase().rpc('submit_rank_readings', { p_group: groupId, p_rows: batch })
    if (error) { noteError('readings write', error); return false }
  }
  return true
}
