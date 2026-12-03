/**
 * 02/12 (user decision): the desktop side of the linked accounts (src/lib/linkedAccountsCore.ts, migration
 * 20261202160000). This PC publishes the signed-in player's linked accounts when they link or unlink one, and once per
 * sign-in; every stats path hangs the group's VERIFIED linked accounts on its roster rows so one member is one player.
 * Best effort everywhere: before the migration, or offline, nothing changes.
 */
import { getPrisma } from '../database'
import { getSupabase, isCloudConfigured } from './supabase'
import { attachLinkedAccounts, listGroupLinkedAccounts, syncMyLinkedAccounts, type AccountOwner } from '../../../src/lib/linkedAccountsCore'
import { normalizePlatform } from '../../../src/lib/riotRegionCore'

const owners = new Map<string, { at: number; list: Promise<AccountOwner[]> }>()
const TTL_MS = 60_000

/** The group's verified linked accounts, kept 60 s (a stats screen reads them several times in a row). */
export function groupLinkedAccounts(groupId: string | null | undefined): Promise<AccountOwner[]> {
  if (!groupId || !isCloudConfigured()) return Promise.resolve([])
  const hit = owners.get(groupId)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.list
  const list = listGroupLinkedAccounts(getSupabase(), groupId).catch(() => [] as AccountOwner[])
  owners.set(groupId, { at: Date.now(), list })
  return list
}

/** A local team with each member's linked accounts (members of the team's group only). */
export async function withGroupLinkedAccounts<T extends { groupId?: string | null; members: Array<{ puuid?: string | null; ign?: string | null; tagLine?: string | null }> }>(team: T): Promise<T> {
  const list = await groupLinkedAccounts(team.groupId)
  return list.length ? { ...team, members: attachLinkedAccounts(team.members, list) } : team
}

/** Publishes the signed-in player's linked accounts (after a link / unlink, and once per sign-in). Never throws. */
export async function syncLinkedAccountsNow(): Promise<void> {
  if (!isCloudConfigured()) return
  try {
    const sb = getSupabase()
    const { data } = await sb.auth.getUser()
    const uid = data?.user?.id
    if (!uid) return
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return
    const accounts = await prisma.account.findMany({ where: { userId: user.id } })
    const local = accounts
      .map((a) => ({ gameName: a.gameName ?? '', tagLine: a.tagLine ?? '', platform: normalizePlatform(a.region) ?? '' }))
      .filter((a) => a.gameName && a.tagLine && a.platform)
    await syncMyLinkedAccounts(sb, uid, local)
    owners.clear()
  } catch (err) {
    console.warn('[linked-accounts] could not publish:', (err as Error)?.message)
  }
}
