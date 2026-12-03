/**
 * The group's players as the session sheets match them (30/11, docs/contracts/tryouts-guests-everywhere.md § 5.1):
 * the members, then the guests without an Ascend account (group_guest_players, not merged). Shared by the desktop and
 * the web (the loaders of teamSessionHistoryCore, teamCollectiveStatsCore, playerSessionStatsCore, analystCore).
 *
 * The key of a row (`RiotIdMember.userId`): the member's user id, or `guest:<guest id>`, the SAME key on the game
 * card, the session history, the collective and per-player stats, so a guest's games add up across sessions.
 * Matching: a verified puuid first (members and guests), then the in-game name as before, members first. Cyber B1: a
 * member who declares a guest's Riot account has no verified puuid for it, so the guest's games stay the guest's.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { attachLinkedAccounts, listGroupLinkedAccounts } from './linkedAccountsCore'
import { fail } from './supabaseErrors'
import type { RiotIdMember } from './teamSessionStatsCore'

export const GUEST_KEY_PREFIX = 'guest:'
export const guestKey = (guestId: string): string => `${GUEST_KEY_PREFIX}${guestId}`
/** The guest id of a `guest:<id>` key, else null. */
export const guestIdOfKey = (key: string): string | null => (key.startsWith(GUEST_KEY_PREFIX) ? key.slice(GUEST_KEY_PREFIX.length) || null : null)

/** What resolveOurTeamId reads from a member list: the Riot IDs and the verified puuids. */
export function sideIdentity(members: readonly RiotIdMember[]): { riotIds: string[]; puuids: string[] } {
  return {
    riotIds: [
      ...members.map((m) => m.riotId ?? ''),
      ...members.flatMap((m) => (m.accounts ?? []).map((a) => (a.gameName && a.tagLine ? `${a.gameName}#${a.tagLine}` : ''))),
    ].filter(Boolean),
    puuids: [...members.map((m) => m.puuid ?? ''), ...members.flatMap((m) => (m.accounts ?? []).map((a) => a.puuid ?? ''))].filter(Boolean),
  }
}

export interface SessionMemberRow { user_id: string; riot_id: string | null; display_name: string | null; puuid?: string | null; puuid_status?: string | null }
export interface SessionGuestRow {
  id: string; display_name: string | null; game_name: string; tag_line: string
  puuid: string | null; puuid_status: string | null; merged_user_id: string | null
}

export function sessionMembers(members: readonly SessionMemberRow[], guests: readonly SessionGuestRow[]): RiotIdMember[] {
  const out: RiotIdMember[] = members.map((m) => ({
    userId: m.user_id, riotId: m.riot_id, displayName: m.display_name,
    puuid: m.puuid && m.puuid_status === 'verified' ? m.puuid : null, guestId: null,
  }))
  const memberPuuids = new Set(out.map((m) => m.puuid).filter(Boolean))
  for (const g of guests) {
    if (g.merged_user_id) continue
    const riotId = `${g.game_name}#${g.tag_line}`
    const puuid = g.puuid && g.puuid_status === 'verified' && !memberPuuids.has(g.puuid) ? g.puuid : null
    out.push({ userId: guestKey(g.id), riotId, displayName: g.display_name || g.game_name, puuid, guestId: g.id })
  }
  return out
}

/** Reads the group's members and guests (RLS: any member of the group reads both). */
export async function loadSessionMembers(sb: SupabaseClient, groupId: string): Promise<RiotIdMember[]> {
  const [members, guests, linked] = await Promise.all([
    sb.from('group_members').select('user_id, riot_id, display_name, puuid, puuid_status').eq('group_id', groupId),
    sb.from('group_guest_players').select('id, display_name, game_name, tag_line, puuid, puuid_status, merged_user_id').eq('group_id', groupId),
    listGroupLinkedAccounts(sb, groupId).catch(() => []),
  ])
  if (members.error) fail(members.error, 'session members')
  // Before the tryouts migration (no guests table): members only. 02/12: each member's verified linked accounts.
  return attachLinkedAccounts(sessionMembers((members.data ?? []) as SessionMemberRow[], guests.error ? [] : (guests.data ?? []) as SessionGuestRow[]), linked)
}
