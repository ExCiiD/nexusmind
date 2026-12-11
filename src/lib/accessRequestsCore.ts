import type { SupabaseClient } from '@supabase/supabase-js'
import { inviteLinkUrl } from './accessCore'

/**
 * 11/12/2026 (DECISIONS 11/12, « Écran DevAdmin pour les demandes d'accès »; migration 20261211150000): the beta requests
 * the site form stores in public.access_requests, read and handled by an app admin with the second factor (aal2) through
 * three definer functions. The table itself stays closed to the app. Nothing is sent to the person: the admin copies the
 * invite link and the contact and writes to them by hand.
 *
 * These are REAL admin writes, unlike the DevAdmin group view (« essai à blanc »): while a view is open the server
 * refuses them (DEVADMIN_READ_ONLY) and the screen disables the buttons.
 */

export const ACCESS_REQUEST_STATUSES = ['new', 'invited', 'declined', 'spam'] as const
export type AccessRequestStatus = typeof ACCESS_REQUEST_STATUSES[number]

export interface AccessRequest {
  id: string
  riotId: string
  region: string
  mainRole: string
  contactKind: 'discord' | 'email'
  contact: string
  message: string | null
  lang: 'fr' | 'en'
  status: AccessRequestStatus
  createdAt: string
  handledAt: string | null
}

export interface AccessRequestList {
  rows: AccessRequest[]
  counts: Record<AccessRequestStatus, number>
}

const isStatus = (v: unknown): v is AccessRequestStatus => (ACCESS_REQUEST_STATUSES as readonly unknown[]).includes(v)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** What the server answered, checked field by field (a bad row is dropped, never shown half-formed). */
export function parseAccessRequestList(data: unknown): AccessRequestList {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const c = (d.counts && typeof d.counts === 'object' ? d.counts : {}) as Record<string, unknown>
  const counts = Object.fromEntries(ACCESS_REQUEST_STATUSES.map((s) => [s, Math.max(0, Number(c[s] ?? 0) || 0)])) as Record<AccessRequestStatus, number>
  const rows: AccessRequest[] = []
  for (const r of Array.isArray(d.rows) ? d.rows as Array<Record<string, unknown>> : []) {
    if (!r || typeof r.id !== 'string' || !isStatus(r.status)) continue
    rows.push({
      id: r.id, riotId: str(r.riotId), region: str(r.region), mainRole: str(r.mainRole),
      contactKind: r.contactKind === 'email' ? 'email' : 'discord', contact: str(r.contact),
      message: typeof r.message === 'string' && r.message ? r.message : null,
      lang: r.lang === 'en' ? 'en' : 'fr', status: r.status, createdAt: str(r.createdAt),
      handledAt: typeof r.handledAt === 'string' ? r.handledAt : null,
    })
  }
  // Newest first, whatever the server's order.
  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return { rows, counts }
}

/** The statuses a request can be moved to from its current one (all the others: a misclick is always undoable). */
export function statusTargets(current: AccessRequestStatus): AccessRequestStatus[] {
  return ACCESS_REQUEST_STATUSES.filter((s) => s !== current)
}

/** An invite link only makes sense for a request still open or already invited (a lost link is made again). */
export const canInvite = (s: AccessRequestStatus): boolean => s === 'new' || s === 'invited'

const fail = (error: { message?: string; code?: string }): never => {
  const m = error.message ?? ''
  if (error.code === 'PGRST202' || /could not find the function|does not exist/i.test(m)) throw new Error('ACCESS_REQUESTS_NOT_DEPLOYED')
  for (const code of ['INVITE_LINK_QUOTA', 'INVALID_STATUS', 'DEVADMIN_READ_ONLY', 'NOT_FOUND']) if (m.includes(code)) throw new Error(code)
  if (error.code === '42501' || /forbidden/i.test(m)) throw new Error('FORBIDDEN')
  throw new Error(m || 'ACCESS_REQUESTS_FAILED')
}

/** The list (newest first, 200 at most) and the count per status. `status` null = all. A read: it works inside a DevAdmin view. */
export async function listAccessRequests(sb: SupabaseClient, status: AccessRequestStatus | null): Promise<AccessRequestList> {
  const { data, error } = await sb.rpc('admin_access_requests', { p_status: status }, { get: true })
  if (error) fail(error)
  return parseAccessRequestList(data)
}

export async function setAccessRequestStatus(sb: SupabaseClient, id: string, status: AccessRequestStatus): Promise<void> {
  const { error } = await sb.rpc('admin_set_access_request_status', { p_id: id, p_status: status })
  if (error) fail(error)
}

/** A single-use invite link for this person, and the request moved to « invited », in one transaction. The link is returned once. */
export async function inviteAccessRequest(sb: SupabaseClient, id: string, days = 14): Promise<string> {
  const { data, error } = await sb.rpc('admin_invite_access_request', { p_id: id, p_days: days })
  if (error) fail(error)
  if (typeof data !== 'string') throw new Error('ACCESS_REQUESTS_FAILED')
  return inviteLinkUrl(data)
}
