/**
 * Champion Pool: the roles the staff add by hand to a player, shared with the group (11/12, beta.2 audit; migration
 * supabase/migrations/20261211130000_group_pool_roles.sql). Each staff member keeps their own copy of the team on
 * their PC, so a player is named across PCs by their Riot account: `puuid:<puuid>`, else `riot:<name#tag>` in lower
 * case. Node-safe (the desktop main process uses it for the auto-fill).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { isSharedUnavailable } from './weeklyAwardsSharedCore'

const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const
type GroupLane = (typeof LANES)[number]
const PUUID_RE = /^[A-Za-z0-9_-]{20,100}$/

export interface PoolPlayerIds { puuid?: string | null; ign?: string | null; tagLine?: string | null }
export type GroupPoolRoles = Record<string, GroupLane[]>

/** The keys a player may be stored under: their puuid's, then their Riot ID's (the first one is the one written). */
export function playerKeysOf(m: PoolPlayerIds): string[] {
  const out: string[] = []
  if (m.puuid && PUUID_RE.test(m.puuid)) out.push(`puuid:${m.puuid}`)
  const name = (m.ign ?? '').trim(), tag = (m.tagLine ?? '').trim().replace(/^#/, '')
  if (name && tag && !/[#\p{Cc}]/u.test(name + tag) && name.length <= 32 && tag.length <= 8) out.push(`riot:${name.toLowerCase()}#${tag.toLowerCase()}`)
  return out
}

/** The lanes stored for a player under any of their keys, in lane order. */
export function groupLanesOf(map: GroupPoolRoles | null | undefined, m: PoolPlayerIds): GroupLane[] {
  if (!map) return []
  const keys = playerKeysOf(m)
  return LANES.filter((l) => keys.some((k) => map[k]?.includes(l)))
}

/** The group's rows; null while the server has no such table (migration not applied). */
export async function fetchGroupPoolRoles(sb: SupabaseClient, groupId: string): Promise<GroupPoolRoles | null> {
  const { data, error } = await sb.from('group_pool_roles').select('player_key, lanes').eq('group_id', groupId).limit(400)
  if (error) { if (isSharedUnavailable(error)) return null; throw error }
  const out: GroupPoolRoles = {}
  for (const r of (data ?? []) as Array<{ player_key: string; lanes: string[] | null }>) out[r.player_key] = LANES.filter((l) => r.lanes?.includes(l))
  return out
}

/**
 * Sets a player's hand-added lanes for the group (staff only, checked by the server: NOT_STAFF otherwise). The player's
 * first key is written; their other key's row, if any, is emptied so the two cannot disagree.
 */
export async function setGroupPoolRoles(sb: SupabaseClient, groupId: string, m: PoolPlayerIds, lanes: readonly string[]): Promise<void> {
  const [key, ...others] = playerKeysOf(m)
  if (!key) throw new Error('BAD_PLAYER')
  const kept = LANES.filter((l) => lanes.includes(l))
  const { error } = await sb.rpc('set_group_pool_roles', { p_group: groupId, p_player_key: key, p_lanes: kept })
  if (error) throw error
  for (const k of others) await sb.rpc('set_group_pool_roles', { p_group: groupId, p_player_key: k, p_lanes: [] })
}
