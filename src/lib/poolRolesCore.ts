/**
 * Champion Pool, several roles per player (11/12, bug « ExCiiD a fait des games supports mais je ne peux pas le choisir
 * dans support dans Champion Pool »), the same multi-role logic as Stats collectives' role filter:
 *   - a player is offered in their main role and in every role they played in TEAM games (detected here, from the
 *     match bodies the Riot auto-fill already reads: a game where at least TEAM_GAME_MATES other members of the team
 *     were on the player's side);
 *   - the staff can add them to another role by hand (manualPoolRoles, remembered per team member);
 *   - the pool of an extra role holds only that role's champions and games; the main role's pool is unchanged.
 */
export { TEAM_GAME_MATES, poolRolesToKeep } from './poolRolesDetect'
import { LANES, laneOf, type Lane } from './roleOrder'
import type { TeamMember } from './ipc'
import { groupLanesOf, playerKeysOf, type GroupPoolRoles, type PoolPlayerIds } from './groupPoolRolesCore'

// ── The staff's manual roles (per team member) ─────────────────────────────────────────────────────────────────
// Beta.2 audit: on the desktop they are a synced user preference (electron/main/poolRolesStore.ts: the user's other
// PCs and the auto-fill read them); the web, without that store, keeps them in localStorage. loadManualPoolRoles()
// fills the cache once (and moves this PC's older localStorage roles into the preference).

const KEY = (memberId: string) => `ascend:pool-roles:${memberId}`
const onlyLanes = (raw: unknown): Lane[] => (Array.isArray(raw) ? LANES.filter((l) => raw.includes(l)) : [])
interface PoolRolesApi { poolRolesGet?: () => Promise<Record<string, string[]>>; poolRolesSet?: (memberId: string, lanes: string[]) => Promise<Record<string, string[]>> }
const api = (): PoolRolesApi => ((globalThis as { window?: { api?: PoolRolesApi } }).window?.api ?? {})
let cache: Record<string, Lane[]> | null = null

function localRoles(memberId: string): Lane[] {
  try { return onlyLanes(JSON.parse(localStorage.getItem(KEY(memberId)) ?? '[]')) } catch { return [] }
}

export function manualPoolRoles(memberId: string): Lane[] {
  return cache ? cache[memberId] ?? [] : localRoles(memberId)
}

export function setManualPoolRoles(memberId: string, lanes: readonly Lane[]): void {
  const kept = LANES.filter((l) => lanes.includes(l))
  if (cache) cache[memberId] = kept
  const set = api().poolRolesSet
  if (set) { void set(memberId, kept).catch(() => {}); try { localStorage.removeItem(KEY(memberId)) } catch { /* private window */ } return }
  try { localStorage.setItem(KEY(memberId), JSON.stringify(kept)) } catch { /* private window */ }
}

/** Reads the synced roles once (desktop); later calls answer at once. */
export async function loadManualPoolRoles(): Promise<void> {
  const get = api().poolRolesGet
  if (!get || cache) return
  const map = await get().catch(() => null)
  if (!map) return
  cache = Object.fromEntries(Object.entries(map).map(([id, l]) => [id, onlyLanes(l)]))
  // This PC's older roles (localStorage, before the audit) join the preference.
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('ascend:pool-roles:')) continue
      const id = k.slice('ascend:pool-roles:'.length)
      const merged = LANES.filter((l) => (cache![id] ?? []).includes(l) || localRoles(id).includes(l))
      if (merged.length !== (cache[id] ?? []).length) setManualPoolRoles(id, merged)
      else localStorage.removeItem(k)
    }
  } catch { /* no storage */ }
}

/**
 * The lanes a member is offered in besides their main one: the lanes of their pool entries (detected in team games
 * by the auto-fill, or added by hand) and the lanes the staff added. Never their main lane.
 */
export function extraLanesOf(m: Pick<TeamMember, 'role' | 'champPool'>, manual: readonly Lane[] = []): Lane[] {
  const main = laneOf(m.role)
  const out = new Set<Lane>(manual)
  for (const e of m.champPool ?? []) { const l = laneOf(e.role); if (l) out.add(l) }
  if (main) out.delete(main)
  return LANES.filter((l) => out.has(l))
}

// ── Shared with the group's staff (11/12, migration 20261211130000) ────────────────────────────────────────────────
// A role added by hand is written to the group (by Riot account), so every staff member's Champion Pool and Draft Sim
// show it; the user's own preference above stays as the fallback (a team without a group, or the migration not
// applied). handPoolRoles = both.

interface GroupPoolApi {
  groupPoolRolesGet?: (groupId: string) => Promise<Record<string, string[]> | null>
  groupPoolRolesSet?: (groupId: string, ids: PoolPlayerIds, lanes: string[]) => Promise<boolean>
}
const groupApi = (): GroupPoolApi => ((globalThis as { window?: { api?: GroupPoolApi } }).window?.api ?? {})
let group: { id: string; map: GroupPoolRoles } | null = null

/** Reads the group's shared roles (once per group); false when the server has none (not applied, or no group). */
export async function loadGroupPoolRoles(groupId: string | null | undefined): Promise<boolean> {
  if (!groupId) { group = null; return false }
  if (group?.id === groupId) return true
  const map = await groupApi().groupPoolRolesGet?.(groupId).catch(() => null)
  group = map ? { id: groupId, map: map as GroupPoolRoles } : null
  return !!group
}

/** The lanes added by hand for a member: their own preference's and the group's. */
export function handPoolRoles(m: Pick<TeamMember, 'id'> & PoolPlayerIds): Lane[] {
  const mine = manualPoolRoles(m.id)
  const shared = groupLanesOf(group?.map, m)
  return LANES.filter((l) => mine.includes(l) || shared.includes(l))
}

/**
 * Sets a member's hand-added lanes: the user's preference, and the group's row when the team has a group (staff only:
 * the server answers NOT_STAFF otherwise, and the local change is undone). Rejects on a refused group write.
 */
export async function setHandPoolRoles(m: Pick<TeamMember, 'id'> & PoolPlayerIds, lanes: readonly Lane[], groupId?: string | null): Promise<void> {
  const before = manualPoolRoles(m.id)
  const kept = LANES.filter((l) => lanes.includes(l))
  setManualPoolRoles(m.id, kept)
  const set = groupApi().groupPoolRolesSet
  if (!groupId || !set || group?.id !== groupId) return
  try {
    await set(groupId, { puuid: m.puuid ?? null, ign: m.ign ?? null, tagLine: m.tagLine ?? null }, kept)
    const [key, ...others] = playerKeysOf(m)
    if (key) { group.map[key] = [...kept]; for (const k of others) delete group.map[k] }
  } catch (err) {
    setManualPoolRoles(m.id, before)
    throw err
  }
}
