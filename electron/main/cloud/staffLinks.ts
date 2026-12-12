/**
 * 12/12 · Comptes reliés par le staff on the desktop (src/lib/staffLinkedAccountsCore.ts, contract
 * docs/contracts/staff-linked-accounts.md). The group calls go through the shared core; this file adds the confirmed
 * player's side: the verified links made to me join this PC's accounts, so they count in my own dashboard and SoloQ
 * (the user's answer 2), and they are never published back as accounts I declared (member_riot_accounts).
 */
import { app } from 'electron'
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { getPrisma } from '../database'
import { getSupabase, isCloudConfigured } from './supabase'
import { listMyStaffLinks, myStaffTiedPuuids, planStaffLocalSync } from '../../../src/lib/staffLinkedAccountsCore'

const FILE = () => join(app.getPath('userData'), 'staff-linked-local.json')

/** The puuids of the local accounts the staff links brought (this PC only). */
export async function staffAddedPuuids(): Promise<string[]> {
  try {
    const v = JSON.parse(await readFile(FILE(), 'utf8')) as { added?: unknown }
    return Array.isArray(v.added) ? v.added.filter((p): p is string => typeof p === 'string') : []
  } catch { return [] }
}

/**
 * Brings this PC's accounts in line with the links made to me (read again at every sign-in and every opening of my
 * accounts): adds the verified ones, removes those this sync added that are no longer verified links (unlinked, refused,
 * left the group, conflict). Returns the puuids that must never be published as mine: the ones it owns, plus every
 * puuid a link or a refusal ties to me, even when an account came back from a cloud backup (Cyber 12/12, (b)).
 * null = those puuids could not be read: the caller must not publish my accounts this time (Cyber B5-1).
 */
export async function syncStaffLinkedLocal(uid: string): Promise<string[] | null> {
  const before = await staffAddedPuuids()
  if (!isCloudConfigured()) return before
  try {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return before
    const links = await listMyStaffLinks(getSupabase(), uid)
    const accounts = await prisma.account.findMany({ where: { userId: user.id }, select: { id: true, puuid: true } })
    const plan = planStaffLocalSync({ localPuuids: accounts.map((a) => a.puuid), mainPuuid: user.puuid ?? null, added: before, links })
    for (const c of plan.create) {
      // An account of the same puuid held by another local user: left alone (the unique index would refuse it).
      if (await prisma.account.findUnique({ where: { puuid: c.puuid } })) continue
      await prisma.account.create({ data: { userId: user.id, puuid: c.puuid, gameName: c.gameName, tagLine: c.tagLine, region: c.platform } })
    }
    if (plan.remove.length) await prisma.account.deleteMany({ where: { userId: user.id, puuid: { in: plan.remove } } })
    await writeFile(FILE(), JSON.stringify({ added: plan.added }), 'utf8')
    const tied = await myStaffTiedPuuids(getSupabase(), uid).catch(() => null)
    if (!tied) return null
    return [...new Set([...plan.added, ...tied])]
  } catch (err) {
    console.warn('[staff-links] local sync failed:', (err as Error)?.message)
    return null
  }
}
