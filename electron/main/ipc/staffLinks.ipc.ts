/**
 * 12/12 · Comptes reliés par le staff (docs/contracts/staff-linked-accounts.md). The rights are checked server side
 * (RPCs of 20261222100000_staff_linked_accounts): these handlers only validate the shapes, then forget the cached
 * group accounts so every stats screen reads the new link.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, requireSessionUserId } from '../cloud/supabase'
import { forgetGroupLinkedAccounts, syncLinkedAccountsNow } from '../cloud/linkedAccounts'
import * as core from '../../../src/lib/staffLinkedAccountsCore'

const uuid = z.string().uuid()
const target = z.union([z.object({ userId: uuid }).strict(), z.object({ guestId: uuid }).strict()])
const puuid = z.string().regex(/^[A-Za-z0-9_-]{20,100}$/)

export function registerStaffLinksHandlers(): void {
  validatedHandle('staffLinks:list', z.tuple([uuid]), async (_e, groupId: string) => {
    const sb = getSupabase()
    const [links, refusals] = await Promise.all([core.listGroupStaffLinks(sb, groupId), core.listGroupStaffRefusals(sb, groupId)])
    return { links, refusals }
  })
  validatedHandle('staffLinks:link', z.tuple([uuid, target, z.string().trim().min(3).max(300), z.string().trim().min(2).max(5).optional()]),
    async (_e, groupId: string, t: core.StaffLinkTarget, input: string, platform?: string) => {
      const r = await core.staffLinkAccount(getSupabase(), groupId, t, input, platform)
      forgetGroupLinkedAccounts(groupId)
      return r
    })
  validatedHandle('staffLinks:linkSession', z.tuple([uuid, target, uuid, puuid]),
    async (_e, groupId: string, t: core.StaffLinkTarget, sessionGameId: string, p: string) => {
      const r = await core.staffLinkSessionAccount(getSupabase(), groupId, t, sessionGameId, p)
      forgetGroupLinkedAccounts(groupId)
      return r
    })
  validatedHandle('staffLinks:resolve', z.tuple([uuid]), async (_e, linkId: string) => {
    const r = await core.resolveStaffLink(getSupabase(), linkId)
    forgetGroupLinkedAccounts()
    return r
  })
  validatedHandle('staffLinks:unlink', z.tuple([uuid]), async (_e, linkId: string) => {
    const r = await core.staffUnlinkAccount(getSupabase(), linkId)
    forgetGroupLinkedAccounts()
    return r
  })
  validatedHandle('staffLinks:candidates', z.tuple([uuid]), (_e, groupId: string) => core.listUnknownSessionAccounts(getSupabase(), groupId))
  validatedHandle('staffLinks:mine', z.tuple([]), async () => {
    const uid = await requireSessionUserId()
    // The links made to me since the last sign-in join this PC's accounts now (best effort, in the background).
    void syncLinkedAccountsNow()
    // SL-3: my refusals made before their account was resolved get their puuid (in the background).
    void core.resolveMyPendingRefusals(getSupabase(), uid)
    return core.listMyStaffLinks(getSupabase(), uid)
  })
  validatedHandle('staffLinks:refuse', z.tuple([uuid]), async (_e, linkId: string) => {
    const r = await core.refuseStaffLink(getSupabase(), linkId)
    if (r.ok) {
      forgetGroupLinkedAccounts()
      await core.resolveMyPendingRefusals(getSupabase(), await requireSessionUserId())
      await syncLinkedAccountsNow()
    }
    return r
  })
}
