/**
 * 02/12 (user decision, DECISIONS 02/12): a member's linked Riot accounts count as ONE player everywhere. Migration
 * 20261202160000 publishes them (member_riot_accounts: Riot ID, platform, server-verified puuid); this file:
 *  - syncs this user's own list from their PC (planLinkedAccountsSync / syncMyLinkedAccounts), then asks the server to
 *    verify the new ones (verify-member-puuid: a client never writes a puuid);
 *  - reads a group's VERIFIED linked accounts (listGroupLinkedAccounts) and hangs them on the rows the matchers read
 *    (attachLinkedAccounts → memberMatch.ts, teamSessionStatsCore.matchParticipantToMember).
 * Before the migration the table is missing: every read gives nothing, every write is skipped (feature-detected).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MemberAccount } from './memberMatch'

const fold = (s: string | null | undefined) => (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const keyOf = (name: string | null | undefined, tag: string | null | undefined) => {
  const n = fold(name), t = fold(tag)
  return n && t ? `${n}#${t}` : null
}
const missingTable = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /member_riot_accounts/.test(e.message ?? '') && /does not exist|schema cache/.test(e.message ?? ''))

export interface LocalLinkedAccount { gameName: string; tagLine: string; platform: string }
interface RemoteRow { id: string; game_name: string; tag_line: string; platform: string; puuid_status?: string | null }

/** What to insert and delete so the published list is this PC's list (by Riot ID, case and spaces ignored). Pure. */
export function planLinkedAccountsSync(local: readonly LocalLinkedAccount[], remote: readonly RemoteRow[]): { insert: LocalLinkedAccount[]; remove: string[] } {
  const want = new Map<string, LocalLinkedAccount>()
  for (const a of local) { const k = keyOf(a.gameName, a.tagLine); if (k && !want.has(k)) want.set(k, a) }
  const have = new Map<string, RemoteRow>()
  for (const r of remote) { const k = keyOf(r.game_name, r.tag_line); if (k) have.set(k, r) }
  return {
    insert: [...want].filter(([k]) => !have.has(k)).map(([, a]) => a),
    // A row whose platform changed is replaced (no client update: a new row, verified again).
    remove: [...have].filter(([k, r]) => !want.has(k) || want.get(k)!.platform !== r.platform).map(([, r]) => r.id),
  }
}

/**
 * Publishes this user's linked accounts (their own rows only: filtered on user_id, never trusting RLS alone), then asks
 * the server to verify what is new or not verified yet. Returns what changed, null before the migration. Never throws.
 */
export async function syncMyLinkedAccounts(sb: SupabaseClient, uid: string, local: readonly LocalLinkedAccount[]): Promise<{ inserted: number; removed: number } | null> {
  try {
    const { data, error } = await sb.from('member_riot_accounts').select('id, game_name, tag_line, platform, puuid_status').eq('user_id', uid)
    if (missingTable(error)) return null
    if (error) return null
    const rows = (data ?? []) as RemoteRow[]
    const plan = planLinkedAccountsSync(local, rows)
    if (plan.remove.length) await sb.from('member_riot_accounts').delete().eq('user_id', uid).in('id', plan.remove)
    for (const a of plan.insert) {
      await sb.from('member_riot_accounts').insert({ game_name: a.gameName, tag_line: a.tagLine, platform: a.platform })
    }
    const pending = plan.insert.length > 0 || rows.some((r) => r.puuid_status == null && !plan.remove.includes(r.id))
    if (pending) await sb.functions.invoke('verify-member-puuid', { method: 'POST' }).catch(() => null)
    return { inserted: plan.insert.length, removed: plan.remove.length }
  } catch { return null }
}

/** A group member as the linked accounts are hung on: their user id, their verified main puuid and Riot ID. */
export interface AccountOwner { userId: string; puuid: string | null; riotId: string | null; accounts: MemberAccount[] }

/**
 * The group's members with their VERIFIED linked accounts (unverified, not_found or conflict rows are never used: a
 * declared account proves nothing). Members without any are left out. Empty before the migration.
 */
export async function listGroupLinkedAccounts(sb: SupabaseClient, groupId: string): Promise<AccountOwner[]> {
  const { data: members, error: mErr } = await sb.from('group_members').select('user_id, riot_id, puuid, puuid_status').eq('group_id', groupId)
  if (mErr || !members?.length) return []
  const ids = (members as Array<{ user_id: string }>).map((m) => m.user_id)
  const { data, error } = await sb.from('member_riot_accounts').select('user_id, game_name, tag_line, puuid')
    .in('user_id', ids).eq('puuid_status', 'verified')
  if (error || !data?.length) return []
  const byUser = new Map<string, MemberAccount[]>()
  for (const r of data as Array<{ user_id: string; game_name: string; tag_line: string; puuid: string | null }>) {
    byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), { puuid: r.puuid, gameName: r.game_name, tagLine: r.tag_line }])
  }
  return (members as Array<{ user_id: string; riot_id: string | null; puuid: string | null; puuid_status: string | null }>)
    .filter((m) => byUser.has(m.user_id))
    .map((m) => ({ userId: m.user_id, puuid: m.puuid_status === 'verified' ? m.puuid : null, riotId: m.riot_id, accounts: byUser.get(m.user_id)! }))
}

/**
 * Hangs each owner's linked accounts on the roster row that is them: the same user id, else their verified main puuid,
 * else their main Riot ID (a local team row, a published roster row). Other rows are unchanged. Pure.
 */
export function attachLinkedAccounts<R extends { userId?: string | null; puuid?: string | null; ign?: string | null; tagLine?: string | null; riotId?: string | null; accounts?: readonly MemberAccount[] | null }>(
  rows: readonly R[], owners: readonly AccountOwner[],
): R[] {
  if (owners.length === 0) return [...rows]
  return rows.map((r) => {
    const rowKey = r.riotId ? keyOf(r.riotId.slice(0, r.riotId.lastIndexOf('#')), r.riotId.slice(r.riotId.lastIndexOf('#') + 1)) : keyOf(r.ign, r.tagLine)
    const owner = owners.find((o) => (r.userId && o.userId === r.userId)
      || (r.puuid && o.puuid === r.puuid)
      || (rowKey && o.riotId && keyOf(o.riotId.slice(0, o.riotId.lastIndexOf('#')), o.riotId.slice(o.riotId.lastIndexOf('#') + 1)) === rowKey))
    if (!owner) return r
    const seen = new Set((r.accounts ?? []).map((a) => a.puuid ?? keyOf(a.gameName, a.tagLine)))
    const extra = owner.accounts.filter((a) => !seen.has(a.puuid ?? keyOf(a.gameName, a.tagLine)))
    return { ...r, accounts: [...(r.accounts ?? []), ...extra] }
  })
}
