import type { SupabaseClient } from '@supabase/supabase-js'
import type { Group, GroupKind, GroupRole } from './collab'

/**
 * 11/12/2026 (DECISIONS 10/12, « Compte DevAdmin »; migration 20261211100100_devadmin_view): an app admin opens any
 * group as a coach, an analyst, a player or a manager, read-only (« essai à blanc »).
 *
 * The server only lets the admin read the group inside read-only transactions (GET requests) and refuses every write
 * of the admin while a view is open. The app adds its own two locks, so that nothing is even sent:
 *   - the network: while a view is open, only GET / HEAD requests leave for Supabase (RPC included, sent as GET), plus
 *     the session's own refresh and the view's open / close calls (`devAdminRequestAllowed`);
 *   - the buttons: every action of the API that writes answers « done » without doing anything, and the app says it
 *     was a dry run (`isDevAdminDryRunMethod`).
 */

export type DevAdminRole = 'coach' | 'analyst' | 'player' | 'manager'
export const DEVADMIN_ROLES: readonly DevAdminRole[] = ['coach', 'analyst', 'player', 'manager']

export interface DevAdminSession {
  groupId: string
  groupName: string
  role: DevAdminRole
  expiresAt: string
}

export interface DevAdminGroup {
  id: string
  name: string
  kind: GroupKind
  members: number
  logoUrl: string | null
}

export interface DevAdminLogEntry {
  groupId: string | null
  groupName: string | null
  role: DevAdminRole
  openedAt: string
}

const fail = (error: { message?: string; code?: string }): never => {
  if (error.code === '42501' || /forbidden/i.test(error.message ?? '')) throw new Error('FORBIDDEN')
  throw new Error(error.message || 'DEVADMIN_FAILED')
}

/** Every group, to pick one (admins only). */
export async function listDevAdminGroups(sb: SupabaseClient): Promise<DevAdminGroup[]> {
  const { data, error } = await sb.rpc('devadmin_groups', undefined, { get: true })
  if (error) fail(error)
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    id: String(r.id), name: String(r.name ?? ''), kind: (r.kind === 'coaching' ? 'coaching' : 'team') as GroupKind,
    members: Number(r.members ?? 0), logoUrl: typeof r.logo_url === 'string' ? r.logo_url : null,
  }))
}

const toSession = (d: Record<string, unknown> | null | undefined): DevAdminSession | null =>
  d && typeof d.groupId === 'string'
    ? { groupId: d.groupId, groupName: String(d.groupName ?? ''), role: d.role as DevAdminRole, expiresAt: String(d.expiresAt ?? '') }
    : null

/** Opens (or switches) the view; logged by the server. A POST: the one write the view itself makes. */
export async function openDevAdmin(sb: SupabaseClient, groupId: string, role: DevAdminRole): Promise<DevAdminSession> {
  const { data, error } = await sb.rpc('devadmin_open', { p_group: groupId, p_role: role })
  if (error) fail(error)
  const s = toSession(data as Record<string, unknown>)
  if (!s) throw new Error('DEVADMIN_FAILED')
  return s
}

export async function closeDevAdmin(sb: SupabaseClient): Promise<void> {
  const { error } = await sb.rpc('devadmin_close')
  if (error) fail(error)
}

/** The view still open on the server (after a restart), or null. A server without the migration: null. */
export async function currentDevAdmin(sb: SupabaseClient): Promise<DevAdminSession | null> {
  const { data, error } = await sb.rpc('devadmin_session', undefined, { get: true })
  if (error) return null
  return toSession(data as Record<string, unknown>)
}

export async function devAdminLog(sb: SupabaseClient, limit = 100): Promise<DevAdminLogEntry[]> {
  const { data, error } = await sb.rpc('devadmin_access_log', { p_limit: limit }, { get: true })
  if (error) fail(error)
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    groupId: typeof r.group_id === 'string' ? r.group_id : null, groupName: typeof r.group_name === 'string' ? r.group_name : null,
    role: r.view_role as DevAdminRole, openedAt: String(r.opened_at),
  }))
}

/**
 * The group as the chosen role sees it: its row and its members (read with GET, so the server answers as that role),
 * `myRole` being the role. My own sharing settings do not apply (I am not a member): the defaults.
 */
export async function loadDevAdminGroup(sb: SupabaseClient, session: DevAdminSession): Promise<Group> {
  const [g, m] = await Promise.all([
    sb.from('groups').select('id, name, kind, logo_url').eq('id', session.groupId).maybeSingle(),
    sb.from('group_members').select('user_id, role, is_captain, display_name, riot_id, staff_roles, joined_at').eq('group_id', session.groupId),
  ])
  if (g.error) fail(g.error)
  if (m.error) fail(m.error)
  if (!g.data) throw new Error('NOT_FOUND')
  return {
    id: g.data.id, name: g.data.name, kind: g.data.kind as GroupKind, logoUrl: g.data.logo_url ?? null,
    myRole: session.role as GroupRole, myStaffRoles: [], myAlsoPlays: false, myCoachLevel: session.role === 'coach' ? 'head' : null,
    members: (m.data ?? []).map((r) => ({
      userId: r.user_id, role: r.role as GroupRole, isCaptain: !!r.is_captain, displayName: r.display_name, riotId: r.riot_id,
      staffRoles: (r.staff_roles ?? []) as Group['members'][number]['staffRoles'], joinedAt: r.joined_at,
    })),
    sharing: { shareReviews: true, shareStats: true, shareTeam: false, shareWellbeing: false },
  }
}

// ── The app's two locks ───────────────────────────────────────────────────────────────────────────────────────────

/** The view's own calls, which must reach the server while it is open. */
const VIEW_CALLS = /\/rest\/v1\/rpc\/devadmin_(open|close)(\?|$)/

/**
 * Whether a request may leave while a view is open: reads (GET / HEAD), the auth session's refresh, and the view's
 * open / close. Everything else (inserts, updates, deletes, RPC sent as POST, Edge Functions, uploads, account
 * changes) is stopped before it is sent.
 */
export function devAdminRequestAllowed(method: string | undefined, url: string): boolean {
  const m = (method ?? 'GET').toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return true
  if (/\/auth\/v1\/token\?grant_type=refresh_token/.test(url)) return true
  // Audit beta.2: signing out stays possible during a view (the server session is revoked, not just forgotten here).
  if (m === 'POST' && /\/auth\/v1\/logout(\?|$)/.test(url)) return true
  return m === 'POST' && VIEW_CALLS.test(url)
}

/** What stays usable in the view: signing out, the window, the view itself. Their writes, if any, are stopped by the
 *  network lock. */
const ALWAYS = /^(window|shell|app|platform|devAdmin|on[A-Z]|off[A-Z]|cloud(Status|SignOut|SignOutEverywhere|OpenWeb|RealtimeStatus)$)/
/** Verbs that write. Words that are also nouns (link, note, record…) are left out (see WRITE_NAMES). */
const WRITE_WORDS = new Set(['create', 'set', 'save', 'delete', 'remove', 'update', 'add', 'send', 'submit', 'upsert', 'invite', 'join', 'leave',
  'transfer', 'revoke', 'toggle', 'assign', 'book', 'publish', 'unpublish', 'share', 'unshare', 'upload', 'post', 'accept', 'decline', 'confirm',
  'cancel', 'mark', 'import', 'unlink', 'rename', 'move', 'request', 'respond', 'claim', 'approve', 'reject', 'archive', 'restore', 'reset', 'clear',
  'write', 'edit', 'start', 'stop', 'end', 'finish', 'skip', 'close', 'react', 'vote', 'answer', 'pin', 'unpin', 'dismiss', 'complete', 'apply',
  'sync', 'push', 'notify', 'redeem', 'bind', 'register', 'enable', 'disable', 'replace', 'merge', 'duplicate', 'generate', 'schedule', 'snooze',
  'kick', 'ban', 'promote', 'demote', 'drop', 'purge', 'untag', 'retag', 'reply', 'mute', 'unmute', 'undo', 'abandon', 'disconnect', 'backfill',
  'dedupe', 'retranscribe', 'trash', 'reorder', 'attach', 'reactivate', 'award', 'refresh', 'connect', 'remind', 'keep', 'retry'])
/** Verbs that read. */
const READ_WORDS = new Set(['get', 'list', 'load', 'fetch', 'read', 'find', 'search', 'count', 'check', 'is', 'has', 'can', 'audit',
  'preview', 'lookup', 'peek', 'compute', 'watch', 'subscribe', 'unsubscribe', 'bootstrap', 'export', 'open', 'pick'])
/** Named against the rule. */
const READ_NAMES = new Set(['syncStatus', 'tournamentImportGet'])
const WRITE_NAMES = new Set(['unplannedToTeam', 'unplannedToSolo', 'collabResolveComment', 'teamLinkRosterMember', 'linkTeamToGroup',
  'linkRecordingFile', 'tournamentCardSeen', 'cloudBackupNow', 'autoFillPool', 'autoSnapshot', 'autoDetectMistakes', 'reviewRate', 'reviewAddWatchTime'])

/**
 * Whether an API method is an action that would write (create, save, delete, send, join, upload…): in the view it
 * answers without doing anything. The name is cut into its words (camelCase) and its first verb decides
 * (notificationsMarkRead writes, accessListInviteLinks reads); a name without a known verb reads (followupWeeks).
 * The network lock stops any write to the server that a read-named method might still try, so a wrong guess here
 * sends nothing: at worst a local action runs, or a read answers empty.
 */
export function isDevAdminDryRunMethod(name: string): boolean {
  if (WRITE_NAMES.has(name)) return true
  if (ALWAYS.test(name) || READ_NAMES.has(name)) return false
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(' ')
  for (const w of words) {
    if (WRITE_WORDS.has(w)) return true
    if (READ_WORDS.has(w)) return false
  }
  return false
}

// ── Cyber DA2: a second factor (TOTP) before any view ─────────────────────────────────────────────────────────────

export interface DevAdminMfa {
  /** The session's level: aal2 once a TOTP code was verified in this session. */
  level: 'aal1' | 'aal2' | null
  /** The verified TOTP factor, null when the account has none yet (enrol first). */
  factorId: string | null
}

export async function devAdminMfaStatus(sb: SupabaseClient): Promise<DevAdminMfa> {
  const [aal, factors] = await Promise.all([sb.auth.mfa.getAuthenticatorAssuranceLevel(), sb.auth.mfa.listFactors()])
  const level = aal.data?.currentLevel
  return { level: level === 'aal1' || level === 'aal2' ? level : null, factorId: factors.data?.totp?.[0]?.id ?? null }
}

/** A new TOTP factor: the QR code to scan (an SVG data URL) and the secret to type instead. An unfinished enrolment
 *  of before is removed first (one TOTP factor per account). */
export async function devAdminMfaEnroll(sb: SupabaseClient): Promise<{ factorId: string; qr: string; secret: string }> {
  const listed = await sb.auth.mfa.listFactors()
  for (const f of listed.data?.all ?? []) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id })
  }
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Ascend DevAdmin' })
  if (error || !data) throw new Error(error?.message || 'MFA_ENROLL_FAILED')
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
}

/** Checks a 6-digit code: the session moves to aal2 (enrolment finished, or a new session). */
export async function devAdminMfaVerify(sb: SupabaseClient, factorId: string, code: string): Promise<void> {
  if (!/^\d{6}$/.test(code)) throw new Error('MFA_INVALID')
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code })
  // Audit beta.2: only a refused code reads « code incorrect »; the network or the server failing says so instead.
  if (error) throw new Error(error.name === 'AuthRetryableFetchError' || !error.status || error.status >= 500 ? 'MFA_UNAVAILABLE' : 'MFA_INVALID')
}
