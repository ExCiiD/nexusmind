import type { SupabaseClient } from '@supabase/supabase-js'
import type { PublishTeamInput, SharedDraft, SharedPoolEntry, SharedRosterMember, SharedScoutingEntry } from './team'
import { normalizeSlots, groupDuplicates } from './teamIdentity'
import { fail } from './supabaseErrors'
import { opponentKeyOf } from './analyst'
import { linkRosterToMembers, type GroupMemberIdentity } from './rosterLinkCore'
import { listGroupRoster } from './tryoutsCore'
import { liveRosterStatus, publishedStatusOf, rosterEntryOf } from './tryoutsLogic'
import type { RosterEntry } from './trials'

/**
 * Local mirrors of the desktop-facing Team/TeamMember/ChampionPoolEntry/
 * DraftPrep shapes (src/lib/ipc.ts) — intentionally NOT imported from
 * there: ipc.ts pulls in renderer/component types that don't belong in
 * tsconfig.node.json's project (this file is shared by both). Keep these
 * in sync with ipc.ts by hand; they're small and rarely change.
 */
export interface CoreTeamMember {
  id: string
  teamId: string
  displayName: string
  ign?: string | null
  tagLine?: string | null
  region?: string | null
  role: string
  puuid?: string | null
  champPool?: CoreChampionPoolEntry[]
}
export interface CoreTeam {
  id: string
  userId: string
  name: string
  tag?: string | null
  logo?: string | null
  notes?: string | null
  isOpponent: boolean
  scoutNotes?: string | null
  createdAt: string
  updatedAt: string
  members?: CoreTeamMember[]
}
export interface CoreChampionPoolEntry {
  id: string
  memberId: string
  championKey: string
  role: string
  tier: string
  notes?: string | null
  playRate?: number | null
  winRate?: number | null
  masteryPoints?: number | null
  kda?: number | null
  updatedAt: string
}
export interface CoreDraftPrep {
  id: string
  userId: string
  name: string
  vsTeamId?: string | null
  bluePicks: string
  blueBans: string
  redPicks: string
  redBans: string
  myTeamSide: 'blue' | 'red'
  notes?: string | null
  createdAt: string
  updatedAt: string
}

/**
 * Shared team workspace (E1) + full web CRUD (E14), same pattern as
 * collabCore.ts: pure functions over the signed-in Supabase client. Access
 * control is entirely in RLS — see supabase/migrations/20261113200040_e1_team_shared.sql
 * and 20261114190000_e14_team_scouting_rosters.sql (the write policies
 * already cover every function below: staff write anything in their group,
 * a player writes only their own roster's pool entries).
 *
 * Two families of functions here:
 *   - getSharedTeam / publishTeam: the original E1 read-only web view +
 *     desktop's one-shot "publish to group" snapshot.
 *   - Everything below "E14: full CRUD": returns the SAME Team/TeamMember/
 *     ChampionPoolEntry/DraftPrep shapes the desktop IPC does, so the real
 *     RosterTab/ChampPoolTab/DraftTab/ScoutingTab components
 *     (src/pages/Team/*.tsx) run unchanged on the web — see web/src/api.ts.
 */

interface RosterRow {
  id: string; group_id: string; user_id: string | null; display_name: string
  ign: string | null; tag_line: string | null; region: string | null
  role: SharedRosterMember['role']; status: SharedRosterMember['status']; puuid: string | null
  scouting_id: string | null
  created_at: string; updated_at: string
}
interface PoolRow {
  id: string; roster_id: string; champion_key: string; role: SharedPoolEntry['role']
  tier: SharedPoolEntry['tier']; notes: string | null
  play_rate: number | null; win_rate: number | null; mastery_points: number | null; kda: number | null
  updated_at: string
}
interface ScoutingRow {
  id: string; group_id: string; name: string; tag: string | null
  scout_notes: string | null; created_at: string; updated_at: string
}
interface DraftRow {
  id: string; group_id: string; name: string; vs_scouting_id: string | null
  blue_picks: string[][]; blue_bans: string[][]; red_picks: string[][]; red_bans: string[][]
  my_team_side: 'blue' | 'red'; notes: string | null; created_at: string; updated_at: string
}

const ROSTER_SELECT = 'id, group_id, user_id, display_name, ign, tag_line, region, role, status, puuid, scouting_id, created_at, updated_at'
const POOL_SELECT = 'id, roster_id, champion_key, role, tier, notes, play_rate, win_rate, mastery_points, kda, updated_at'
const SCOUTING_SELECT = 'id, group_id, name, tag, scout_notes, created_at, updated_at'
const DRAFT_SELECT = 'id, group_id, name, vs_scouting_id, blue_picks, blue_bans, red_picks, red_bans, my_team_side, notes, created_at, updated_at'

const toPool = (r: PoolRow): SharedPoolEntry => ({
  id: r.id, rosterId: r.roster_id, championKey: r.champion_key, role: r.role, tier: r.tier,
  notes: r.notes, playRate: r.play_rate, winRate: r.win_rate, masteryPoints: r.mastery_points, kda: r.kda,
  updatedAt: r.updated_at,
})
const toDraft = (r: DraftRow): SharedDraft => ({
  id: r.id, groupId: r.group_id, name: r.name, vsScoutingId: r.vs_scouting_id,
  bluePicks: (r.blue_picks ?? []).flat(), blueBans: (r.blue_bans ?? []).flat(),
  redPicks: (r.red_picks ?? []).flat(), redBans: (r.red_bans ?? []).flat(),
  myTeamSide: r.my_team_side, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at,
})

// ── E1: read-only web view + desktop's one-shot publish ────────────────────

export async function getSharedTeam(sb: SupabaseClient, groupId: string, opts: { pools?: boolean; drafts?: boolean } = {}): Promise<{
  roster: SharedRosterMember[]; drafts: SharedDraft[]; scouting: SharedScoutingEntry[]
}> {
  // `pools: false` / `drafts: false` skip those reads (the bot's /scrims needs neither).
  const withPools = opts.pools !== false
  const withDrafts = opts.drafts !== false
  const noDrafts = Promise.resolve({ data: [] as DraftRow[], error: null })
  const [rosterRes, draftsRes, scoutingRes, groupRoster] = await Promise.all([
    sb.from('team_rosters').select(ROSTER_SELECT).eq('group_id', groupId).order('display_name'),
    withDrafts ? sb.from('team_drafts').select(DRAFT_SELECT).eq('group_id', groupId).order('created_at', { ascending: false }) : noDrafts,
    sb.from('team_scouting').select(SCOUTING_SELECT).eq('group_id', groupId).order('name'),
    // 03/12: the roles are the one source of a player's status (liveRosterStatus); empty when not readable.
    listGroupRoster(sb, groupId).catch((): RosterEntry[] => []),
  ])
  if (rosterRes.error) fail(rosterRes.error, 'roster')
  if (draftsRes.error) fail(draftsRes.error, 'drafts')
  if (scoutingRes.error) fail(scoutingRes.error, 'scouting')

  const rosterRows = rosterRes.data as RosterRow[]
  const rosterIds = new Set(rosterRows.map((r) => r.id))
  // WSC-06: only this group's pool rows. The table used to be read whole,
  // filtered here: with the bot's service role (no RLS) that was every
  // group's pools, every 15 minutes per Discord server.
  const poolRows = withPools ? await fetchPoolRows(sb, [...rosterIds]) : []
  const poolByRoster = new Map<string, SharedPoolEntry[]>()
  for (const row of poolRows) {
    if (!rosterIds.has(row.roster_id)) continue // belongs to a different group's roster
    const arr = poolByRoster.get(row.roster_id) ?? []
    arr.push(toPool(row))
    poolByRoster.set(row.roster_id, arr)
  }

  const toRosterShared = (r: RosterRow): SharedRosterMember => ({
    id: r.id, groupId: r.group_id, userId: r.user_id, displayName: r.display_name,
    ign: r.ign, tagLine: r.tag_line, region: r.region, role: r.role, status: r.status, puuid: r.puuid,
    scoutingId: r.scouting_id, pool: poolByRoster.get(r.id) ?? [],
    createdAt: r.created_at, updatedAt: r.updated_at,
  })

  const roster = liveRosterStatus(rosterRows.filter((r) => !r.scouting_id).map(toRosterShared), groupRoster)
  const scoutedRosterByScoutingId = new Map<string, SharedRosterMember[]>()
  for (const r of rosterRows) {
    if (!r.scouting_id) continue
    const arr = scoutedRosterByScoutingId.get(r.scouting_id) ?? []
    arr.push(toRosterShared(r))
    scoutedRosterByScoutingId.set(r.scouting_id, arr)
  }

  return {
    roster,
    drafts: (draftsRes.data as DraftRow[]).map(toDraft),
    scouting: (scoutingRes.data as ScoutingRow[]).map((r) => ({
      id: r.id, groupId: r.group_id, name: r.name, tag: r.tag, scoutNotes: r.scout_notes,
      roster: scoutedRosterByScoutingId.get(r.id) ?? [],
      createdAt: r.created_at, updatedAt: r.updated_at,
    })),
  }
}

/**
 * Replaces the group's published roster/pools/drafts/scouting with the
 * given snapshot ("dernier qui écrit gagne" — simplest concurrency model
 * for v1, matching the E1 plan). Existing rows are deleted first so a
 * player removed locally also disappears from the shared copy. Deleting a
 * group's team_scouting rows cascades to their roster + pool entries too,
 * so opponents are fully replaced, not just their name/notes stub.
 */
export async function publishTeam(sb: SupabaseClient, groupId: string, data: PublishTeamInput): Promise<{ published: number }> {
  const { data: existingRoster, error: existingErr } = await sb.from('team_rosters').select('id').eq('group_id', groupId).is('scouting_id', null)
  if (existingErr) fail(existingErr, 'read existing roster')
  const existingIds = (existingRoster ?? []).map((r: { id: string }) => r.id)
  if (existingIds.length > 0) {
    const { error } = await sb.from('team_rosters').delete().in('id', existingIds)
    if (error) fail(error, 'clear roster') // cascades to team_pool_entries
  }
  { const { error } = await sb.from('team_drafts').delete().eq('group_id', groupId); if (error) fail(error, 'clear drafts') }
  // #49: the scouted teams are matched on their key, not replaced (see publishScouting). Before the
  // scrims_in_planning migration the key column is missing: they are all replaced, as before.
  const scoutingByKey = await readScoutingKeys(sb, groupId)
  if (!scoutingByKey) {
    // Cascades: team_scouting -> team_rosters (scouting_id) -> team_pool_entries.
    const { error } = await sb.from('team_scouting').delete().eq('group_id', groupId); if (error) fail(error, 'clear scouting')
  }

  let published = 0
  // #46: each player is linked to their group member (account, verified puuid, current Riot ID after a rename).
  const [identities, groupRoster] = await Promise.all([readMemberIdentities(sb, groupId), listGroupRoster(sb, groupId).catch((): RosterEntry[] => [])])
  const links = linkRosterToMembers(data.roster, identities)
  for (const [i, member] of data.roster.entries()) {
    const link = links[i]
    // 02/12: the status is the player's roster status (starter, sub, trial), never the column's 'starter' default.
    const entry = rosterEntryOf(groupRoster, { userId: link.userId, puuid: link.puuid ?? member.puuid, ign: link.ign ?? member.ign, tagLine: link.ign ? link.tagLine : member.tagLine })
    const { data: inserted, error } = await sb.from('team_rosters').insert({
      group_id: groupId, display_name: member.displayName, ign: link.ign ?? member.ign, tag_line: link.ign ? link.tagLine : member.tagLine,
      region: member.region, role: member.role, puuid: link.puuid, user_id: link.userId, status: publishedStatusOf(entry?.status),
    }).select('id').single()
    if (error) fail(error, 'publish roster member')
    published++
    if (member.pool.length > 0) {
      const { error: poolErr } = await sb.from('team_pool_entries').insert(
        member.pool.map((p) => ({
          roster_id: inserted.id, champion_key: p.championKey, role: p.role, tier: p.tier,
          notes: p.notes, play_rate: p.playRate, win_rate: p.winRate, mastery_points: p.masteryPoints, kda: p.kda,
        })),
      )
      if (poolErr) fail(poolErr, 'publish pool')
    }
  }
  if (data.drafts.length > 0) {
    const { error } = await sb.from('team_drafts').insert(
      data.drafts.map((d) => ({
        group_id: groupId, name: d.name, blue_picks: normalizeSlots(d.bluePicks), blue_bans: normalizeSlots(d.blueBans),
        red_picks: normalizeSlots(d.redPicks), red_bans: normalizeSlots(d.redBans), my_team_side: d.myTeamSide, notes: d.notes,
      })),
    )
    if (error) fail(error, 'publish drafts')
    published += data.drafts.length
  }
  const publishedKeys = new Set<string>()
  for (const opp of data.scouting) {
    const key = opponentKeyOf(opp.name)
    // Two local opponents with the same key: the first one is published.
    if (!key || publishedKeys.has(key)) continue
    publishedKeys.add(key)
    const existing = scoutingByKey?.get(key)
    let scoutRow: { id: string }
    if (existing) {
      // The desktop's copy wins for an opponent it knows, including one first created from a Planning slot.
      const { error: upErr } = await sb.from('team_scouting').update({ name: opp.name, tag: opp.tag, scout_notes: opp.scoutNotes, source: 'publish' }).eq('id', existing.id)
      if (upErr) fail(upErr, 'publish scouting team')
      const { error: delErr } = await sb.from('team_rosters').delete().eq('scouting_id', existing.id)
      if (delErr) fail(delErr, 'clear scouted roster') // cascades to team_pool_entries
      scoutRow = { id: existing.id }
    } else {
      const { data: inserted, error: scoutErr } = await sb.from('team_scouting').insert({
        group_id: groupId, name: opp.name, tag: opp.tag, scout_notes: opp.scoutNotes,
        ...(scoutingByKey ? { opponent_key: key, source: 'publish' } : {}),
      }).select('id').single()
      if (scoutErr) fail(scoutErr, 'publish scouting team')
      scoutRow = inserted
    }
    published++
    for (const member of opp.roster) {
      const { data: insertedOpp, error: oppErr } = await sb.from('team_rosters').insert({
        group_id: groupId, scouting_id: scoutRow.id, display_name: member.displayName, ign: member.ign,
        tag_line: member.tagLine, region: member.region, role: member.role, puuid: member.puuid,
      }).select('id').single()
      if (oppErr) fail(oppErr, 'publish scouted roster member')
      published++
      if (member.pool.length > 0) {
        const { error: oppPoolErr } = await sb.from('team_pool_entries').insert(
          member.pool.map((p) => ({
            roster_id: insertedOpp.id, champion_key: p.championKey, role: p.role, tier: p.tier,
            notes: p.notes, play_rate: p.playRate, win_rate: p.winRate, mastery_points: p.masteryPoints, kda: p.kda,
          })),
        )
        if (oppPoolErr) fail(oppPoolErr, 'publish scouted pool')
      }
    }
  }
  // A team the desktop published before and no longer has goes. One created from a Planning slot stays: the
  // desktop imports it (importGroupOpponents) and publishes it from then on.
  if (scoutingByKey) {
    const gone = [...scoutingByKey.entries()].filter(([key, row]) => row.source === 'publish' && !publishedKeys.has(key)).map(([, row]) => row.id)
    if (gone.length > 0) {
      const { error } = await sb.from('team_scouting').delete().in('id', gone)
      if (error) fail(error, 'remove unpublished scouting')
    }
  }
  return { published }
}

const POOL_TIERS: readonly string[] = ['main', 'comfort', 'flex', 'learning']
const POOL_ROLES: readonly string[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

/**
 * #46 point 1: a player publishes their own pool on the group's roster row linked to their account (the RLS lets a
 * player write that row's pool: team_pool_write, r.user_id = auth.uid()). Replaces that row's pool. False when no
 * row of the group's roster is linked to them yet (the staff's publish or link_roster_member links it).
 * The shared tables have no "new" tier: a "new" pick goes as flex, an unknown tier as comfort.
 */
export async function publishMyPool(sb: SupabaseClient, groupId: string, uid: string, entries: Array<{
  championKey: string; role: string; tier: string | null; notes: string | null
  playRate: number | null; winRate: number | null; masteryPoints: number | null; kda: number | null
}>): Promise<boolean> {
  const { data: rows, error } = await sb.from('team_rosters').select('id').eq('group_id', groupId).eq('user_id', uid).is('scouting_id', null).limit(1)
  if (error) fail(error, 'find my roster row')
  const rosterId = (rows as Array<{ id: string }> | null)?.[0]?.id
  if (!rosterId) return false
  const { error: delErr } = await sb.from('team_pool_entries').delete().eq('roster_id', rosterId)
  if (delErr) fail(delErr, 'clear my pool')
  const seen = new Set<string>()
  const clean = entries.filter((e) => {
    const k = `${e.championKey}|${e.role}`
    if (!e.championKey || !POOL_ROLES.includes(e.role) || seen.has(k)) return false
    seen.add(k)
    return true
  })
  if (clean.length === 0) return true
  const { error: insErr } = await sb.from('team_pool_entries').insert(clean.map((e) => ({
    roster_id: rosterId, champion_key: e.championKey, role: e.role,
    tier: e.tier && POOL_TIERS.includes(e.tier) ? e.tier : e.tier === 'new' ? 'flex' : 'comfort',
    notes: e.notes, play_rate: e.playRate, win_rate: e.winRate, mastery_points: e.masteryPoints, kda: e.kda,
  })))
  if (insErr) fail(insErr, 'publish my pool')
  return true
}

/** #46: the staff links a published roster row to a member (null unlinks). See TeamShareApi.teamLinkRosterMember. */
export async function linkRosterMember(sb: SupabaseClient, rosterId: string, userId: string | null): Promise<boolean> {
  const { data, error } = await sb.rpc('link_roster_member', { p_roster: rosterId, p_user: userId })
  if (!error) return data === true
  for (const code of ['NOT_A_MEMBER', 'NOT_FOUND', 'FORBIDDEN']) if (error.message?.includes(code)) throw new Error(code)
  fail(error, 'link roster member')
}

/** #46: the group's members as publishTeam links them. Without the #38 columns (older database): Riot ID only. */
async function readMemberIdentities(sb: SupabaseClient, groupId: string): Promise<GroupMemberIdentity[]> {
  let res = await sb.from('group_members').select('user_id, riot_id, puuid, puuid_status').eq('group_id', groupId)
  if (res.error?.code === '42703') res = await sb.from('group_members').select('user_id, riot_id').eq('group_id', groupId) as typeof res
  if (res.error) fail(res.error, 'read group members')
  return ((res.data ?? []) as Array<{ user_id: string; riot_id: string | null; puuid?: string | null; puuid_status?: string | null }>)
    .map((m) => ({ userId: m.user_id, riotId: m.riot_id, puuid: m.puuid ?? null, puuidStatus: m.puuid_status ?? null }))
}

/**
 * #49: the group's scouted teams by key, or null before the scrims_in_planning migration (no key column), in
 * which case publishTeam replaces them all as before.
 */
async function readScoutingKeys(sb: SupabaseClient, groupId: string): Promise<Map<string, { id: string; source: 'publish' | 'match' }> | null> {
  const { data, error } = await sb.from('team_scouting').select('id, opponent_key, source').eq('group_id', groupId)
  if (error?.code === '42703') return null
  if (error) fail(error, 'read scouting')
  return new Map(((data ?? []) as Array<{ id: string; opponent_key: string; source: 'publish' | 'match' }>).map((r) => [r.opponent_key, { id: r.id, source: r.source }]))
}

// ── E14: full CRUD, desktop-shaped (Team/TeamMember/ChampionPoolEntry/DraftPrep) ──

const toChampionPoolEntry = (r: PoolRow): CoreChampionPoolEntry => ({
  id: r.id, memberId: r.roster_id, championKey: r.champion_key, role: r.role, tier: r.tier,
  notes: r.notes, playRate: r.play_rate, winRate: r.win_rate, masteryPoints: r.mastery_points, kda: r.kda,
  updatedAt: r.updated_at,
})

const toTeamMember = (r: RosterRow, pool: CoreChampionPoolEntry[]): CoreTeamMember => ({
  id: r.id, teamId: r.scouting_id ?? r.group_id, displayName: r.display_name,
  ign: r.ign, tagLine: r.tag_line, region: r.region, role: r.role, puuid: r.puuid, champPool: pool,
})

const toDraftPrep = (r: DraftRow): CoreDraftPrep => ({
  id: r.id, userId: '', name: r.name, vsTeamId: r.vs_scouting_id,
  bluePicks: JSON.stringify(r.blue_picks ?? []), blueBans: JSON.stringify(r.blue_bans ?? []),
  redPicks: JSON.stringify(r.red_picks ?? []), redBans: JSON.stringify(r.red_bans ?? []),
  myTeamSide: r.my_team_side, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at,
})

/** Ids per `.in()` request: keeps the query string well under URL limits. */
const IN_CHUNK = 100

/** The pool rows of these roster rows only (indexed on roster_id). */
async function fetchPoolRows(sb: SupabaseClient, rosterIds: string[]): Promise<PoolRow[]> {
  const rows: PoolRow[] = []
  for (let i = 0; i < rosterIds.length; i += IN_CHUNK) {
    const { data, error } = await sb.from('team_pool_entries').select(POOL_SELECT).in('roster_id', rosterIds.slice(i, i + IN_CHUNK))
    if (error) fail(error, 'pool')
    rows.push(...(data as PoolRow[]))
  }
  return rows
}

/**
 * The linked accounts of a group's own roster (starters and subs, not
 * scouted opponents). For the bot's cron, which only needs who to check
 * availability for: no pools, drafts or scouting read.
 */
export async function getGroupRosterUserIds(sb: SupabaseClient, groupId: string): Promise<string[]> {
  const { data, error } = await sb.from('team_rosters').select('user_id').eq('group_id', groupId).is('scouting_id', null)
  if (error) fail(error, 'roster')
  return (data as { user_id: string | null }[]).map((r) => r.user_id).filter((id): id is string => !!id)
}

async function fetchPoolsByRosterIds(sb: SupabaseClient, rosterIds: string[]): Promise<Map<string, CoreChampionPoolEntry[]>> {
  const map = new Map<string, CoreChampionPoolEntry[]>()
  if (rosterIds.length === 0) return map
  for (const row of await fetchPoolRows(sb, rosterIds)) {
    const arr = map.get(row.roster_id) ?? []
    arr.push(toChampionPoolEntry(row))
    map.set(row.roster_id, arr)
  }
  return map
}

/**
 * `listTeams({isOpponent})` equivalent. The group's own roster has no
 * separate "team" entity server-side — the group IS the team — so
 * `isOpponent: false` always returns exactly one synthetic Team keyed by
 * the group id. `isOpponent: true` returns one Team per scouted opponent
 * (a team_scouting row), each with its own roster + pools.
 */
export async function listGroupTeams(sb: SupabaseClient, groupId: string, opts: { isOpponent?: boolean } = {}): Promise<CoreTeam[]> {
  const now = new Date().toISOString()
  if (!opts.isOpponent) {
    const { data, error } = await sb.from('team_rosters').select(ROSTER_SELECT).eq('group_id', groupId).is('scouting_id', null).order('display_name')
    if (error) fail(error, 'list roster')
    const rows = data as RosterRow[]
    const pools = await fetchPoolsByRosterIds(sb, rows.map((r) => r.id))
    return [{
      id: groupId, userId: '', name: 'My team', tag: null, logo: null, notes: null,
      isOpponent: false, scoutNotes: null, createdAt: now, updatedAt: now,
      members: rows.map((r) => toTeamMember(r, pools.get(r.id) ?? [])),
    }]
  }
  const { data: scoutData, error: sErr } = await sb.from('team_scouting').select(SCOUTING_SELECT).eq('group_id', groupId).order('name')
  if (sErr) fail(sErr, 'list scouting teams')
  const scouts = scoutData as ScoutingRow[]
  if (scouts.length === 0) return []
  const { data: rosterData, error: rErr } = await sb.from('team_rosters').select(ROSTER_SELECT).in('scouting_id', scouts.map((s) => s.id)).order('display_name')
  if (rErr) fail(rErr, 'list scouted rosters')
  const rows = rosterData as RosterRow[]
  const pools = await fetchPoolsByRosterIds(sb, rows.map((r) => r.id))
  const membersByScouting = new Map<string, CoreTeamMember[]>()
  for (const r of rows) {
    const arr = membersByScouting.get(r.scouting_id as string) ?? []
    arr.push(toTeamMember(r, pools.get(r.id) ?? []))
    membersByScouting.set(r.scouting_id as string, arr)
  }
  return scouts.map((s) => ({
    id: s.id, userId: '', name: s.name, tag: s.tag, logo: null, notes: null,
    isOpponent: true, scoutNotes: s.scout_notes, createdAt: s.created_at, updatedAt: s.updated_at,
    members: membersByScouting.get(s.id) ?? [],
  }))
}

/** `createTeam({name, isOpponent:true})` equivalent — the own-team case has
 *  nothing to create server-side (see listGroupTeams) and is never actually
 *  invoked by the web Team page, which always has a group to key off. */
export async function createOpponentTeam(sb: SupabaseClient, groupId: string, data: { name: string; tag?: string | null; notes?: string | null }): Promise<CoreTeam> {
  const { data: row, error } = await sb.from('team_scouting').insert({
    group_id: groupId, name: data.name, tag: data.tag ?? null, scout_notes: data.notes ?? null,
  }).select(SCOUTING_SELECT).single()
  if (error) fail(error, 'create opponent team')
  const s = row as ScoutingRow
  return {
    id: s.id, userId: '', name: s.name, tag: s.tag, logo: null, notes: null,
    isOpponent: true, scoutNotes: s.scout_notes, createdAt: s.created_at, updatedAt: s.updated_at, members: [],
  }
}

/** Deletes a scouted opponent team (cascades its roster + pool entries). */
export async function deleteOpponentTeam(sb: SupabaseClient, scoutingId: string): Promise<void> {
  const { error } = await sb.from('team_scouting').delete().eq('id', scoutingId)
  if (error) fail(error, 'delete opponent team')
}

function findExistingRoster(rows: RosterRow[], data: { puuid?: string | null; ign?: string | null; tagLine?: string | null; displayName?: string }): RosterRow | null {
  const norm = (s?: string | null) => (s ?? '').toLowerCase().trim()
  if (data.puuid) { const m = rows.find((r) => r.puuid === data.puuid); if (m) return m }
  if (data.ign && data.tagLine) { const m = rows.find((r) => norm(r.ign) === norm(data.ign) && norm(r.tag_line) === norm(data.tagLine)); if (m) return m }
  if (data.ign) { const m = rows.find((r) => r.ign && norm(r.ign) === norm(data.ign)); if (m) return m }
  if (data.displayName) { const m = rows.find((r) => norm(r.display_name) === norm(data.displayName)); if (m) return m }
  return null
}

/**
 * `addTeamMember(teamId, data)` equivalent. `scoutingId` is null for the
 * group's own roster, or a team_scouting id for a scouted opponent's
 * roster. Idempotent add, same identity matching as desktop (team.ipc.ts):
 * re-adding the same Riot identity updates the existing row in place
 * instead of creating a duplicate.
 */
export async function addRosterMember(
  sb: SupabaseClient, groupId: string, scoutingId: string | null,
  data: { displayName: string; ign?: string | null; tagLine?: string | null; region?: string | null; role: string; puuid?: string | null },
): Promise<CoreTeamMember> {
  let query = sb.from('team_rosters').select(ROSTER_SELECT).eq('group_id', groupId)
  query = scoutingId ? query.eq('scouting_id', scoutingId) : query.is('scouting_id', null)
  const { data: existingRows, error: exErr } = await query
  if (exErr) fail(exErr, 'read roster for add')
  const existing = findExistingRoster(existingRows as RosterRow[], data)
  if (existing) {
    const { data: row, error } = await sb.from('team_rosters').update({
      display_name: data.displayName || existing.display_name,
      role: data.role || existing.role,
      ign: data.ign ?? existing.ign,
      tag_line: data.tagLine ?? existing.tag_line,
      region: data.region ?? existing.region,
      puuid: data.puuid ?? existing.puuid,
    }).eq('id', existing.id).select(ROSTER_SELECT).single()
    if (error) fail(error, 'update existing roster member')
    return toTeamMember(row as RosterRow, [])
  }
  const { data: row, error } = await sb.from('team_rosters').insert({
    group_id: groupId, scouting_id: scoutingId, display_name: data.displayName,
    ign: data.ign ?? null, tag_line: data.tagLine ?? null, region: data.region ?? null,
    role: data.role, puuid: data.puuid ?? null,
  }).select(ROSTER_SELECT).single()
  if (error) fail(error, 'add roster member')
  return toTeamMember(row as RosterRow, [])
}

export async function updateRosterMember(
  sb: SupabaseClient, rosterId: string,
  data: Partial<{ displayName: string; ign: string | null; tagLine: string | null; region: string | null; role: string; puuid: string | null }>,
): Promise<CoreTeamMember> {
  const patch: Record<string, unknown> = {}
  if (data.displayName !== undefined) patch.display_name = data.displayName
  if (data.ign !== undefined) patch.ign = data.ign
  if (data.tagLine !== undefined) patch.tag_line = data.tagLine
  if (data.region !== undefined) patch.region = data.region
  if (data.role !== undefined) patch.role = data.role
  if (data.puuid !== undefined) patch.puuid = data.puuid
  const { data: row, error } = await sb.from('team_rosters').update(patch).eq('id', rosterId).select(ROSTER_SELECT).single()
  if (error) fail(error, 'update roster member')
  const pool = await fetchPoolsByRosterIds(sb, [rosterId])
  return toTeamMember(row as RosterRow, pool.get(rosterId) ?? [])
}

/** Removes a roster member (cascades their pool entries). */
export async function removeRosterMember(sb: SupabaseClient, rosterId: string): Promise<void> {
  const { error } = await sb.from('team_rosters').delete().eq('id', rosterId)
  if (error) fail(error, 'remove roster member')
}

/**
 * Fetches a single roster row by id, no pool attached — used by the web's
 * scout/auto-fill flow (web/src/scoutingWeb.ts) to resolve a memberId into
 * the ign/tagLine/region/role/puuid it needs before calling Riot, since
 * (unlike desktop's Prisma-backed handlers) it has no local DB to read.
 */
export async function getRosterMember(sb: SupabaseClient, rosterId: string): Promise<CoreTeamMember> {
  const { data, error } = await sb.from('team_rosters').select(ROSTER_SELECT).eq('id', rosterId).single()
  if (error) fail(error, 'read roster member')
  return toTeamMember(data as RosterRow, [])
}

/**
 * `dedupeTeamMembers(teamId)` equivalent — same identity grouping and pool
 * merge as team.ipc.ts's `team:dedupe-members` (src/lib/teamIdentity.ts),
 * scoped to one roster (own or a given opponent's).
 */
export async function dedupeRosterMembers(sb: SupabaseClient, groupId: string, scoutingId: string | null): Promise<{ removed: number }> {
  let query = sb.from('team_rosters').select(ROSTER_SELECT).eq('group_id', groupId).order('created_at', { ascending: true })
  query = scoutingId ? query.eq('scouting_id', scoutingId) : query.is('scouting_id', null)
  const { data, error } = await query
  if (error) fail(error, 'read roster for dedupe')
  const rows = data as RosterRow[]
  const pools = await fetchPoolsByRosterIds(sb, rows.map((r) => r.id))
  const members = rows.map((r) => ({ row: r, pool: pools.get(r.id) ?? [] }))
  const identityInput = members.map((m) => ({ ref: m, puuid: m.row.puuid, ign: m.row.ign, tagLine: m.row.tag_line, displayName: m.row.display_name }))
  const groups = groupDuplicates(identityInput).map((g) => g.map((x) => x.ref))

  let removed = 0
  for (const group of groups) {
    const [keeper, ...dups] = group
    const keeperKeys = new Set(keeper.pool.map((e) => `${e.championKey}|${e.role}`))
    for (const dup of dups) {
      for (const entry of dup.pool) {
        const k = `${entry.championKey}|${entry.role}`
        if (keeperKeys.has(k)) continue
        const { error: mvErr } = await sb.from('team_pool_entries').update({ roster_id: keeper.row.id }).eq('id', entry.id)
        if (mvErr) fail(mvErr, 'merge pool entry')
        keeperKeys.add(k)
      }
      const { error: delErr } = await sb.from('team_rosters').delete().eq('id', dup.row.id)
      if (delErr) fail(delErr, 'delete duplicate roster member')
      removed++
    }
  }
  return { removed }
}

export async function listPoolForMember(sb: SupabaseClient, rosterId: string): Promise<CoreChampionPoolEntry[]> {
  const { data, error } = await sb.from('team_pool_entries').select(POOL_SELECT).eq('roster_id', rosterId).order('tier').order('champion_key')
  if (error) fail(error, 'list champion pool')
  return (data as PoolRow[]).map(toChampionPoolEntry)
}

export async function upsertPoolEntry(
  sb: SupabaseClient, rosterId: string, championKey: string, role: string,
  data: Partial<{ tier: string; notes: string | null; playRate: number | null; winRate: number | null; masteryPoints: number | null; kda: number | null }>,
): Promise<CoreChampionPoolEntry> {
  const patch: Record<string, unknown> = { roster_id: rosterId, champion_key: championKey, role }
  if (data.tier !== undefined) patch.tier = data.tier
  if (data.notes !== undefined) patch.notes = data.notes
  if (data.playRate !== undefined) patch.play_rate = data.playRate
  if (data.winRate !== undefined) patch.win_rate = data.winRate
  if (data.masteryPoints !== undefined) patch.mastery_points = data.masteryPoints
  if (data.kda !== undefined) patch.kda = data.kda
  const { data: row, error } = await sb.from('team_pool_entries')
    .upsert(patch, { onConflict: 'roster_id,champion_key,role' })
    .select(POOL_SELECT).single()
  if (error) fail(error, 'upsert pool entry')
  return toChampionPoolEntry(row as PoolRow)
}

export async function removePoolEntry(sb: SupabaseClient, entryId: string): Promise<void> {
  const { error } = await sb.from('team_pool_entries').delete().eq('id', entryId)
  if (error) fail(error, 'remove pool entry')
}

export async function listGroupDrafts(sb: SupabaseClient, groupId: string): Promise<CoreDraftPrep[]> {
  const { data, error } = await sb.from('team_drafts').select(DRAFT_SELECT).eq('group_id', groupId).order('created_at', { ascending: false })
  if (error) fail(error, 'list drafts')
  return (data as DraftRow[]).map(toDraftPrep)
}

export async function createGroupDraft(
  sb: SupabaseClient, groupId: string,
  data: { name: string; vsTeamId?: string | null; bluePicks?: string[][] | string[]; blueBans?: string[][] | string[]; redPicks?: string[][] | string[]; redBans?: string[][] | string[]; myTeamSide?: 'blue' | 'red'; notes?: string | null },
): Promise<CoreDraftPrep> {
  const { data: row, error } = await sb.from('team_drafts').insert({
    group_id: groupId, name: data.name, vs_scouting_id: data.vsTeamId ?? null,
    blue_picks: normalizeSlots(data.bluePicks), blue_bans: normalizeSlots(data.blueBans),
    red_picks: normalizeSlots(data.redPicks), red_bans: normalizeSlots(data.redBans),
    my_team_side: data.myTeamSide ?? 'blue', notes: data.notes ?? null,
  }).select(DRAFT_SELECT).single()
  if (error) fail(error, 'create draft')
  return toDraftPrep(row as DraftRow)
}

export async function updateGroupDraft(
  sb: SupabaseClient, id: string,
  data: Partial<{ name: string; vsTeamId: string | null; bluePicks: string[][] | string[]; blueBans: string[][] | string[]; redPicks: string[][] | string[]; redBans: string[][] | string[]; myTeamSide: 'blue' | 'red'; notes: string | null }>,
): Promise<CoreDraftPrep> {
  const patch: Record<string, unknown> = {}
  if (data.name !== undefined) patch.name = data.name
  if (data.vsTeamId !== undefined) patch.vs_scouting_id = data.vsTeamId
  if (data.bluePicks !== undefined) patch.blue_picks = normalizeSlots(data.bluePicks)
  if (data.blueBans !== undefined) patch.blue_bans = normalizeSlots(data.blueBans)
  if (data.redPicks !== undefined) patch.red_picks = normalizeSlots(data.redPicks)
  if (data.redBans !== undefined) patch.red_bans = normalizeSlots(data.redBans)
  if (data.myTeamSide !== undefined) patch.my_team_side = data.myTeamSide
  if (data.notes !== undefined) patch.notes = data.notes
  const { data: row, error } = await sb.from('team_drafts').update(patch).eq('id', id).select(DRAFT_SELECT).single()
  if (error) fail(error, 'update draft')
  return toDraftPrep(row as DraftRow)
}

export async function deleteGroupDraft(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('team_drafts').delete().eq('id', id)
  if (error) fail(error, 'delete draft')
}

export async function duplicateGroupDraft(sb: SupabaseClient, groupId: string, id: string): Promise<CoreDraftPrep> {
  const { data: row, error } = await sb.from('team_drafts').select(DRAFT_SELECT).eq('id', id).single()
  if (error) fail(error, 'read draft to duplicate')
  const r = row as DraftRow
  const { data: created, error: insErr } = await sb.from('team_drafts').insert({
    group_id: groupId, name: `${r.name} (copy)`, vs_scouting_id: r.vs_scouting_id,
    blue_picks: r.blue_picks, blue_bans: r.blue_bans, red_picks: r.red_picks, red_bans: r.red_bans,
    my_team_side: r.my_team_side, notes: r.notes,
  }).select(DRAFT_SELECT).single()
  if (insErr) fail(insErr, 'duplicate draft')
  return toDraftPrep(created as DraftRow)
}
