/**
 * 12/12 · Comptes reliés par le staff: the window.api surface (desktop: electron/main/ipc/staffLinks.ipc.ts, web:
 * web/src/staffLinksWeb.ts), both on src/lib/staffLinkedAccountsCore.ts. Contract: docs/contracts/staff-linked-accounts.md.
 */
import type {
  UnknownSessionAccount, MyStaffLinkedAccount, StaffLinkError, StaffLinkRefusal, StaffLinkResult, StaffLinkStatus, StaffLinkTarget, StaffLinkedAccount,
} from './staffLinkedAccountsCore'

export type { UnknownSessionAccount, MyStaffLinkedAccount, StaffLinkError, StaffLinkRefusal, StaffLinkResult, StaffLinkStatus, StaffLinkTarget, StaffLinkedAccount }

export interface StaffLinksApi {
  /** Every link of the group (any member) and the refusals the caller may read (staff: all, player: theirs). */
  staffLinksList: (groupId: string) => Promise<{ links: StaffLinkedAccount[]; refusals: StaffLinkRefusal[] }>
  /** Staff: links a Riot ID (Nom#TAG) or an op.gg profile link to a player; the server resolves the puuid. */
  staffLinkAccount: (groupId: string, target: StaffLinkTarget, input: string, platform?: string) => Promise<StaffLinkResult>
  /** Staff: links an account seen in a team session game (« Relier à… »), verified from the stored match. */
  staffLinkSessionAccount: (groupId: string, target: StaffLinkTarget, sessionGameId: string, puuid: string) => Promise<StaffLinkResult>
  /** Staff: asks the server to resolve a link again (after « pending »). */
  staffLinkResolve: (linkId: string) => Promise<StaffLinkStatus>
  staffUnlinkAccount: (linkId: string) => Promise<{ ok: true } | { ok: false; error: StaffLinkError }>
  /** Staff: the accounts seen with the roster in the group's team sessions that belong to nobody (« Repérés »). */
  staffLinkCandidates: (groupId: string) => Promise<UnknownSessionAccount[]>
  /** The confirmed player: the links made to me, in every group. */
  staffLinksMine: () => Promise<MyStaffLinkedAccount[]>
  /** The confirmed player: « Ce n'est pas mon compte » (deleted, and refused for good). */
  staffLinkRefuse: (linkId: string) => Promise<{ ok: true } | { ok: false; error: StaffLinkError }>
}
