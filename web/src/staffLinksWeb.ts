/**
 * 12/12 · Comptes reliés par le staff on the web: the same core as the desktop (electron/main/ipc/staffLinks.ipc.ts).
 * The web has no local accounts: a link made to me counts in the group's stats through the same readers as the
 * desktop, and in my own dashboard once my desktop app has added it to my accounts (its games then sync like any).
 */
import { sb, currentUserId } from './supabase'
import * as core from '@/lib/staffLinkedAccountsCore'
import type { StaffLinksApi } from '@/lib/staffLinks'

export const staffLinksWebApi: StaffLinksApi = {
  staffLinksList: async (groupId) => {
    const [links, refusals] = await Promise.all([core.listGroupStaffLinks(sb, groupId), core.listGroupStaffRefusals(sb, groupId)])
    return { links, refusals }
  },
  staffLinkAccount: (groupId, target, input, platform) => core.staffLinkAccount(sb, groupId, target, input, platform),
  staffLinkSessionAccount: (groupId, target, sessionGameId, puuid) => core.staffLinkSessionAccount(sb, groupId, target, sessionGameId, puuid),
  staffLinkResolve: (linkId) => core.resolveStaffLink(sb, linkId),
  staffUnlinkAccount: (linkId) => core.staffUnlinkAccount(sb, linkId),
  staffLinkCandidates: (groupId) => core.listUnknownSessionAccounts(sb, groupId),
  staffLinksMine: async () => {
    const uid = await currentUserId()
    // SL-3: my refusals made before their account was resolved get their puuid (in the background).
    void core.resolveMyPendingRefusals(sb, uid)
    return core.listMyStaffLinks(sb, uid)
  },
  staffLinkRefuse: async (linkId) => {
    const r = await core.refuseStaffLink(sb, linkId)
    if (r.ok) await core.resolveMyPendingRefusals(sb, await currentUserId())
    return r
  },
}
