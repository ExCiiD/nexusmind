import type { SupabaseClient } from '@supabase/supabase-js'
import { inviteLinkUrl } from './accessCore'

/**
 * 11/12/2026 (DECISIONS 10/12, last line; migration 20261211100000_group_invite_links): the team invite link. Only an
 * app admin (with the second factor, as for the DevAdmin view) creates one, for a NEW, EMPTY team the admin is not part
 * of. Each person signs up on the site's /invite page and picks a role; caps (since 20261212100100, DECISIONS 11/12):
 * 8 players (5 starters, 3 subs) and 5 staff, read by the server on the group's own counts (members, guests, seats
 * waiting), the owner never counted as staff. The first coach to confirm owns the group (until then, the best-ranked
 * arrival holds it provisionally).
 * The admin sees, per team, the seats taken per role and whether the team has an owner; no names, no e-mails.
 */

export type TeamLinkRole = 'coach' | 'manager' | 'analyst' | 'starter' | 'sub'
export const TEAM_LINK_ROLES: readonly TeamLinkRole[] = ['coach', 'manager', 'analyst', 'starter', 'sub']
export const TEAM_LINK_STAFF: readonly TeamLinkRole[] = ['coach', 'manager', 'analyst']
export const TEAM_LINK_PLAYERS: readonly TeamLinkRole[] = ['starter', 'sub']

export type RoleCounts = Record<TeamLinkRole, number>

/** Cyber TA1: a member of a team made by a link, as the admin sees it (display name, never an e-mail). */
export interface TeamLinkMember {
  userId: string
  name: string | null
  /** The role picked on the link; null for someone who came another way. */
  picked: TeamLinkRole | null
  /** The roles held now (group_members.roles). */
  roles: string[]
  isOwner: boolean
}

export interface TeamLink {
  groupId: string
  name: string
  /** Usable now: not revoked, not expired. */
  active: boolean
  revoked: boolean
  expiresAt: string
  createdAt: string
  hasOwner: boolean
  members: TeamLinkMember[]
  /** Seats bound (address confirmed, in the team). */
  joined: RoleCounts
  /** Seats waiting for the address to be confirmed (24 h) or for the account (10 min); they count in the caps. */
  pending: RoleCounts
  caps: { players: number; starters: number; subs: number; staff: number }
  /** The group's counts as the server sees them (20261212100100), null from an older server. */
  counts: { players: number; starters: number; subs: number; staff: number } | null
  /** The roles the server says are full, null from an older server. */
  full: Record<TeamLinkRole, boolean> | null
  /** The quotas the team is over (a team over its caps takes no one), empty from an older server. */
  overLimit: string[]
}

const num = (v: unknown, d = 0): number => { const n = Number(v); return Number.isFinite(n) ? n : d }

const counts = (v: unknown): RoleCounts => {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  return Object.fromEntries(TEAM_LINK_ROLES.map((r) => [r, Number(o[r] ?? 0) || 0])) as RoleCounts
}

const fail = (error: { message?: string; code?: string }): never => {
  const m = error.message ?? ''
  if (error.code === 'PGRST202' || /could not find the function|does not exist/i.test(m)) throw new Error('TEAM_LINK_NOT_DEPLOYED')
  for (const code of ['TEAM_LINK_RATE_LIMITED', 'INVALID_NAME', 'NOT_FOUND', 'NOT_A_MEMBER', 'OWNER_FIXED', 'DEVADMIN_READ_ONLY']) if (m.includes(code)) throw new Error(code)
  if (error.code === '42501' || /forbidden/i.test(m)) throw new Error('FORBIDDEN')
  throw new Error(m || 'TEAM_LINK_FAILED')
}

export async function listTeamLinks(sb: SupabaseClient): Promise<TeamLink[]> {
  const { data, error } = await sb.rpc('admin_team_links', undefined, { get: true })
  if (error) fail(error)
  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
    const caps = (r.caps ?? {}) as Record<string, unknown>
    const c = r.counts && typeof r.counts === 'object' ? r.counts as Record<string, unknown> : null
    const f = r.full && typeof r.full === 'object' ? r.full as Record<string, unknown> : null
    return {
      groupId: String(r.groupId), name: String(r.name ?? ''), active: r.active === true, revoked: r.revoked === true,
      expiresAt: String(r.expiresAt ?? ''), createdAt: String(r.createdAt ?? ''), hasOwner: r.hasOwner === true,
      joined: counts(r.joined), pending: counts(r.pending),
      members: ((r.members ?? []) as Array<Record<string, unknown>>).map((m) => ({
        userId: String(m.userId), name: typeof m.name === 'string' ? m.name : null,
        picked: (TEAM_LINK_ROLES as readonly unknown[]).includes(m.picked) ? m.picked as TeamLinkRole : null,
        roles: Array.isArray(m.roles) ? (m.roles as unknown[]).map(String) : [], isOwner: m.isOwner === true,
      })),
      caps: { players: num(caps.players, 8), starters: num(caps.starters, 5), subs: num(caps.subs, 3), staff: num(caps.staff, 5) },
      counts: c ? { players: num(c.players), starters: num(c.starters), subs: num(c.subs), staff: num(c.staff) } : null,
      full: f ? Object.fromEntries(TEAM_LINK_ROLES.map((role) => [role, f[role] === true])) as Record<TeamLinkRole, boolean> : null,
      overLimit: Array.isArray(r.overLimit) ? (r.overLimit as unknown[]).map(String) : [],
    }
  })
}

const token = (t: unknown): string => {
  if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(t)) throw new Error('TEAM_LINK_FAILED')
  return inviteLinkUrl(t)
}

/** A new team and its link: the full link, returned once. */
export async function createTeamLink(sb: SupabaseClient, name: string, days: number): Promise<{ groupId: string; url: string }> {
  const { data, error } = await sb.rpc('admin_create_team_link', { p_name: name.trim(), p_days: days })
  if (error) fail(error)
  const d = (data ?? {}) as Record<string, unknown>
  return { groupId: String(d.groupId), url: token(d.token) }
}

/** A new link for a team made this way (the old one stops working; seats taken stay taken). */
export async function renewTeamLink(sb: SupabaseClient, groupId: string, days: number): Promise<string> {
  const { data, error } = await sb.rpc('admin_renew_team_link', { p_group: groupId, p_days: days })
  if (error) fail(error)
  return token(data)
}

export async function revokeTeamLink(sb: SupabaseClient, groupId: string): Promise<boolean> {
  const { data, error } = await sb.rpc('admin_revoke_team_link', { p_group: groupId })
  if (error) fail(error)
  return data === true
}

/** Cyber TA1: the admin makes a member the team's owner (logged; the former owner goes back to the role they picked). */
export async function setTeamLinkOwner(sb: SupabaseClient, groupId: string, userId: string): Promise<void> {
  const { error } = await sb.rpc('admin_team_link_set_owner', { p_group: groupId, p_user: userId })
  if (error) fail(error)
}

/** Cyber TA1: the admin removes a member (never the owner) or a waiting seat; the seat is freed (logged). */
export async function removeTeamLinkSeat(sb: SupabaseClient, groupId: string, userId: string): Promise<void> {
  const { error } = await sb.rpc('admin_team_link_remove_seat', { p_group: groupId, p_user: userId })
  if (error) fail(error)
}

/** Cyber TA1: a link lasts 3 to 7 days (7 by default). */
export const TEAM_LINK_DAYS = [3, 5, 7] as const

/** Live seats per family and which roles are full, for the screen. The server's counts (the whole group: members,
 *  guests, seats waiting, the owner never as staff) win. Without them (older server), the link's own seats. */
export function teamLinkUsage(l: Pick<TeamLink, 'joined' | 'pending' | 'caps'> & Partial<Pick<TeamLink, 'counts' | 'full'>>) {
  const taken = (r: TeamLinkRole) => l.joined[r] + l.pending[r]
  const players = l.counts?.players ?? taken('starter') + taken('sub')
  const staff = l.counts?.staff ?? TEAM_LINK_STAFF.reduce((n, r) => n + taken(r), 0)
  const starters = l.counts?.starters ?? taken('starter')
  const subs = l.counts?.subs ?? taken('sub')
  const full: Record<TeamLinkRole, boolean> = l.full ?? {
    coach: staff >= l.caps.staff, manager: staff >= l.caps.staff, analyst: staff >= l.caps.staff,
    starter: players >= l.caps.players || starters >= l.caps.starters,
    sub: players >= l.caps.players || subs >= l.caps.subs,
  }
  return { taken, players, staff, full }
}
