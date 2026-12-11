/**
 * Beta.2 audit (Champion Pool multi-rôle): the roles the staff added by hand to a team member (Champion Pool) lived in
 * the renderer's localStorage: lost on another of the user's PCs, and unknown to the auto-fill when it ran from
 * elsewhere. They are now a user preference (UserPreference `poolRoles`, synced across the user's devices like the
 * team itself), read by the auto-fill in this process. Shape: { [teamMemberId]: Lane[] }.
 */
import { getPrisma } from './database'

const KEY = 'poolRoles'
const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
export type PoolRolesMap = Record<string, string[]>

async function activeUserId(): Promise<string | null> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } })
  return user?.id ?? null
}

/** Keeps only well-formed member ids and known lanes. */
export function cleanPoolRoles(raw: unknown): PoolRolesMap {
  const out: PoolRolesMap = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, lanes] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id) || !Array.isArray(lanes)) continue
    const kept = LANES.filter((l) => lanes.includes(l))
    if (kept.length) out[id] = kept
  }
  return out
}

export async function getPoolRoles(): Promise<PoolRolesMap> {
  const userId = await activeUserId()
  if (!userId) return {}
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: KEY } }, select: { value: true } })
  try { return cleanPoolRoles(row ? JSON.parse(row.value) : {}) } catch { return {} }
}

/** Sets one member's hand-added roles; answers the whole map. */
export async function setPoolRoles(memberId: string, lanes: readonly string[]): Promise<PoolRolesMap> {
  const userId = await activeUserId()
  if (!userId) throw new Error('No user found')
  const map = await getPoolRoles()
  const kept = LANES.filter((l) => lanes.includes(l))
  if (kept.length) map[memberId] = kept
  else delete map[memberId]
  const value = JSON.stringify(cleanPoolRoles(map))
  await getPrisma().userPreference.upsert({
    where: { userId_key: { userId, key: KEY } },
    create: { userId, key: KEY, value },
    update: { value },
  })
  return cleanPoolRoles(map)
}
