import { z } from 'zod'
import { validatedHandle } from './validate'
import { quietWhenSignedOut } from './quietSignedOut'
import { getSupabase, isCloudConfigured, toCloudUser, getAccessToken, requireSessionUserId, signOutThisDevice, signOutEverywhere } from '../cloud/supabase'
import { riotTransportMode } from '../riotTransport'
import {
  createCloudBackup,
  listCloudBackups,
  restoreCloudBackup,
  deleteCloudBackup,
  getLastCloudBackupAt,
} from '../cloud/cloudBackup'
import { toLegacySummary } from './backup.ipc'
import { syncNow } from '../sync/syncService'
import { shell } from 'electron'
import * as access from '../../../src/lib/accessCore'
import * as devadminCore from '../../../src/lib/devadminCore'
import * as devadmin from '../cloud/devadmin'
import * as teamLinks from '../../../src/lib/teamLinkCore'
import * as accessRequests from '../../../src/lib/accessRequestsCore'

const email = z.string().trim().toLowerCase().email().max(254)
/** Supabase e-mail OTPs are 6 digits by default (configurable up to 10). */
const otp = z.string().trim().regex(/^\d{6,10}$/, 'invalid code')

/** Maps Supabase auth errors to stable codes the renderer can translate. */
function authError(message: string | undefined): Error {
  return new Error(access.authErrorCode(message))
}

const inviteCode = z.string().transform(access.normaliseInviteCode).pipe(z.string().regex(access.INVITE_CODE))

/** Public web app; the desktop can open it already signed in (web-handoff). */
const WEB_URL = (import.meta.env.MAIN_VITE_WEB_URL || access.DEFAULT_WEB_URL).replace(/\/+$/, '')

async function me(): Promise<string> {
  // Local session, no server round trip (supabase.ts getSessionUserId).
  return requireSessionUserId()
}

export function registerCloudHandlers() {
  validatedHandle('cloud:status', z.tuple([]), async () => {
    if (!isCloudConfigured()) return { configured: false, user: null, riotMode: riotTransportMode(), lastBackupAt: null }
    // AUTH_UNREACHABLE when the auth server could not be reached (not "signed out").
    const session = await access.sessionForStatus(getSupabase())
    return {
      configured: true,
      user: toCloudUser(session),
      riotMode: riotTransportMode(),
      lastBackupAt: getLastCloudBackupAt(),
    }
  })

  validatedHandle('cloud:send-code', z.tuple([email, inviteCode.nullable()]), async (_e, address, invite) => {
    await access.sendSignInCode(getSupabase(), address, invite ?? undefined)
    return { sent: true }
  })

  validatedHandle('cloud:verify-code', z.tuple([email, otp]), async (_e, address, code) => {
    const { data, error } = await getSupabase().auth.verifyOtp({ email: address, token: code, type: 'email' })
    if (error) throw authError(error.message)
    // Pull this account's data from the other PCs right away.
    setTimeout(() => { syncNow().catch(() => {}) }, 500)
    return toCloudUser(data.session)
  })

  const password = z.string().min(access.PASSWORD_MIN).max(access.PASSWORD_MAX)

  validatedHandle('cloud:sign-in-password', z.tuple([email, password]), async (_e, address, pw) => {
    const session = await access.signInWithPassword(getSupabase(), address, pw)
    setTimeout(() => { syncNow().catch(() => {}) }, 500)
    return toCloudUser(session)
  })

  validatedHandle('cloud:set-password', z.tuple([password]), async (_e, pw) => {
    await me()
    await access.setPassword(getSupabase(), pw)
    const { data } = await getSupabase().auth.getSession()
    return toCloudUser(data.session)
  })

  // ── invite-only access (admins) ──
  // 30/11/2026: signed out = not an admin (quietSignedOut.ts).
  validatedHandle('access:is-admin', z.tuple([]), quietWhenSignedOut(async () => access.isAppAdmin(getSupabase(), await me()), false))
  validatedHandle('access:list-invites', z.tuple([]), async () => { await me(); return access.listAccessInvites(getSupabase()) })
  validatedHandle(
    'access:create-invite',
    z.tuple([z.object({
      email: email.nullable().optional(),
      days: z.number().int().min(1).max(90).optional(),
      maxUses: z.number().int().min(1).max(100).optional(),
      note: z.string().max(200).nullable().optional(),
    })]),
    async (_e, opts) => { await me(); return access.createAccessInvite(getSupabase(), opts) },
  )
  // 02/12/2026: single-use invite links (docs/prod/LIEN_INVITATION.md). The token goes straight back to the renderer,
  // which copies the link; it is never logged.
  validatedHandle('access:create-invite-link', z.tuple([z.object({ note: z.string().max(200).nullable().optional() })]),
    async (_e, opts) => { await me(); return access.inviteLinkUrl(await access.createAccessInviteLink(getSupabase(), opts)) })
  validatedHandle('access:list-invite-links', z.tuple([]), async () => { await me(); return access.listAccessInviteLinks(getSupabase()) })
  // 11/12/2026: the DevAdmin view (app admins; the server checks app_admins on every call).
  validatedHandle('devadmin:groups', z.tuple([]), async () => { await me(); return devadminCore.listDevAdminGroups(getSupabase()) })
  validatedHandle('devadmin:open', z.tuple([z.string().uuid(), z.enum(['coach', 'analyst', 'player', 'manager'])]), async (_e, groupId, role) => {
    await me()
    const session = await devadminCore.openDevAdmin(getSupabase(), groupId, role)
    devadmin.setDevAdminSession(session)
    try {
      return { session, group: await devadminCore.loadDevAdminGroup(getSupabase(), session) }
    } catch (err) {
      devadmin.setDevAdminSession(null)
      await devadminCore.closeDevAdmin(getSupabase()).catch(() => {})
      throw err
    }
  })
  validatedHandle('devadmin:close', z.tuple([]), async () => {
    devadmin.setDevAdminSession(null)
    await devadminCore.closeDevAdmin(getSupabase())
  })
  validatedHandle('devadmin:current', z.tuple([]), async () => {
    const session = await devadminCore.currentDevAdmin(getSupabase())
    devadmin.setDevAdminSession(session)
    return session ? { session, group: await devadminCore.loadDevAdminGroup(getSupabase(), session) } : null
  })
  validatedHandle('devadmin:log', z.tuple([]), async () => { await me(); return devadminCore.devAdminLog(getSupabase()) })
  // 11/12/2026 (DECISIONS 10/12, last line): the team invite links, admin only (the server checks app_admins + aal2).
  // The full link goes back to the renderer once, never logged.
  validatedHandle('devadmin:team-links', z.tuple([]), async () => { await me(); return teamLinks.listTeamLinks(getSupabase()) })
  validatedHandle('devadmin:team-link-create', z.tuple([z.string().trim().min(2).max(40), z.number().int().min(3).max(7)]),
    async (_e, name, days) => { await me(); return teamLinks.createTeamLink(getSupabase(), name, days) })
  validatedHandle('devadmin:team-link-renew', z.tuple([z.string().uuid(), z.number().int().min(3).max(7)]),
    async (_e, groupId, days) => { await me(); return teamLinks.renewTeamLink(getSupabase(), groupId, days) })
  // Cyber TA1: the admin takes back control of a team made by a link (aal2, logged on the server).
  validatedHandle('devadmin:team-link-set-owner', z.tuple([z.string().uuid(), z.string().uuid()]),
    async (_e, groupId, userId) => { await me(); await teamLinks.setTeamLinkOwner(getSupabase(), groupId, userId) })
  validatedHandle('devadmin:team-link-remove-seat', z.tuple([z.string().uuid(), z.string().uuid()]),
    async (_e, groupId, userId) => { await me(); await teamLinks.removeTeamLinkSeat(getSupabase(), groupId, userId) })
  validatedHandle('devadmin:team-link-revoke', z.tuple([z.string().uuid()]),
    async (_e, groupId) => { await me(); return { revoked: await teamLinks.revokeTeamLink(getSupabase(), groupId) } })
  // 11/12/2026 (DECISIONS 11/12): the beta access requests, admin only (the server checks app_admins + aal2). REAL writes, outside
  // the DevAdmin « essai à blanc »: an open view makes the server refuse them. The invite link goes back once, never logged.
  const requestStatus = z.enum(['new', 'invited', 'declined', 'spam'])
  validatedHandle('devadmin:access-requests', z.tuple([requestStatus.nullable()]), async (_e, status) => { await me(); return accessRequests.listAccessRequests(getSupabase(), status) })
  validatedHandle('devadmin:access-request-status', z.tuple([z.string().uuid(), requestStatus]),
    async (_e, id, status) => { await me(); await accessRequests.setAccessRequestStatus(getSupabase(), id, status) })
  validatedHandle('devadmin:access-request-invite', z.tuple([z.string().uuid()]),
    async (_e, id) => { await me(); return accessRequests.inviteAccessRequest(getSupabase(), id) })
  // 11/12/2026 (DECISIONS 11/12): the beta access requests, admin only (the server checks app_admins + aal2). REAL writes,
  // Cyber DA2: the second factor (TOTP) the server requires for the view. The QR and the secret go back to the renderer
  // only, never logged.
  validatedHandle('devadmin:mfa-status', z.tuple([]), async () => { await me(); return devadminCore.devAdminMfaStatus(getSupabase()) })
  validatedHandle('devadmin:mfa-enroll', z.tuple([]), async () => { await me(); return devadminCore.devAdminMfaEnroll(getSupabase()) })
  validatedHandle('devadmin:mfa-verify', z.tuple([z.string().uuid(), z.string().regex(/^\d{6}$/)]), async (_e, factorId, code) => {
    await me(); await devadminCore.devAdminMfaVerify(getSupabase(), factorId, code)
  })
  validatedHandle('access:revoke-invite-link', z.tuple([z.string().uuid()]), async (_e, id) => {
    await me()
    return { revoked: await access.revokeAccessInviteLink(getSupabase(), id) }
  })
  validatedHandle('access:revoke-invite', z.tuple([inviteCode]), async (_e, code) => {
    await me()
    await access.revokeAccessInvite(getSupabase(), code)
    return { revoked: true }
  })

  /** Opens the web app in the browser, already signed in to this account. */
  validatedHandle('cloud:open-web', z.tuple([]), async () => {
    const token = await getAccessToken()
    if (!token) {
      await shell.openExternal(WEB_URL)
      return { signedIn: false }
    }
    const { data, error } = await getSupabase().functions.invoke('web-handoff', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const hash = (data as { token_hash?: string } | null)?.token_hash
    if (error || !hash || !/^[A-Za-z0-9_-]{16,128}$/.test(hash)) {
      await shell.openExternal(WEB_URL)
      return { signedIn: false }
    }
    await shell.openExternal(`${WEB_URL}/#handoff=${encodeURIComponent(hash)}`)
    return { signedIn: true }
  })

  // Audit beta.2: signing out during a DevAdmin view closes it first (logged on the server while still signed in),
  // so no banner or lock outlives the account.
  const endDevAdminBeforeSignOut = async () => {
    if (!devadmin.devAdminSession()) return
    devadmin.setDevAdminSession(null)
    await devadminCore.closeDevAdmin(getSupabase()).catch(() => {})
  }
  validatedHandle('cloud:sign-out', z.tuple([]), async () => {
    // This device only: other PCs and the web stay signed in. Works offline too.
    await endDevAdminBeforeSignOut()
    await signOutThisDevice()
    return { signedOut: true }
  })

  // Every device and the web (R3 point 3: the recourse for a lost PC).
  // Throws when the server could not be reached: nothing was revoked then.
  validatedHandle('cloud:sign-out-everywhere', z.tuple([]), async () => {
    await endDevAdminBeforeSignOut()
    await signOutEverywhere()
    return { signedOut: true }
  })

  validatedHandle('cloud:backup-now', z.tuple([]), async () => createCloudBackup())
  validatedHandle('cloud:list-backups', z.tuple([]), async () => listCloudBackups())
  validatedHandle('cloud:restore-backup', z.tuple([z.string().uuid()]), async (_e, backupId) =>
    toLegacySummary(await restoreCloudBackup(backupId)),
  )
  validatedHandle('cloud:delete-backup', z.tuple([z.string().uuid()]), async (_e, backupId) => {
    await deleteCloudBackup(backupId)
    return { deleted: true }
  })

  /** GDPR erasure: cloud files + account. Local data on this PC is kept. */
  validatedHandle('cloud:delete-account', z.tuple([z.literal('DELETE')]), async () => {
    const token = await getAccessToken()
    if (!token) throw new Error('LOGIN_REQUIRED')
    const { error } = await getSupabase().functions.invoke('delete-account', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    if (error) throw new Error(`Account deletion failed: ${error.message}`)
    await signOutThisDevice()
    return { deleted: true }
  })
}

