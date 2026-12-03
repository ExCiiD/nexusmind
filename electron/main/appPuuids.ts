/**
 * 02/12 (Chief, AscendTest): the app puuid of every player this PC knows, by Riot ID, for the games it rebuilds from the
 * League client (lcuImport.ts) and from a replay (team.ipc.ts, shareRoflWithTeamSessions). Both used to know only this
 * PC's accounts and its local team rows that had a puuid, so a GROUP MEMBER whose local row had none (ExCiiD, 3XC#AIGRI)
 * was stamped lcu-unknown-<n> / rofl-unknown-<n> — meant for players unknown to us only (Cyber M1).
 *
 * Known players, the later source winning:
 *  1. the players of this PC's rosters (local team members with a puuid);
 *  2. the members and the unmerged guests of every group this PC's own teams are linked to, with a SERVER-VERIFIED puuid
 *     only (sessionRosterCore.sessionMembers: an unverified declaration never names a player);
 *  3. this PC's own accounts.
 * Anyone else stays a placeholder: the raw puuid of the replay / client never leaves the PC.
 */
import { getPrisma } from './database'
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { loadSessionMembers } from '../../src/lib/sessionRosterCore'
import { riotIdKey } from './lcuCore'

export interface KnownPlayer { gameName: string | null | undefined; tagLine: string | null | undefined; puuid: string | null | undefined }

/** Riot ID → app puuid, the later list winning on the same Riot ID. Pure. */
export function buildAppPuuids(...lists: ReadonlyArray<readonly KnownPlayer[]>): Map<string, string> {
  const out = new Map<string, string>()
  for (const list of lists) {
    for (const p of list) if (p.puuid && p.gameName) out.set(riotIdKey(p.gameName, p.tagLine), p.puuid)
  }
  return out
}

/** "Name#TAG" → its two parts (the tag after the last '#'). */
export function splitRiotIdLoose(riotId: string | null | undefined): { gameName: string | null; tagLine: string | null } {
  if (!riotId) return { gameName: null, tagLine: null }
  const i = riotId.lastIndexOf('#')
  return i < 0 ? { gameName: riotId, tagLine: null } : { gameName: riotId.slice(0, i), tagLine: riotId.slice(i + 1) }
}

/** The group members and guests of every group this PC's own teams are linked to (verified puuids only). */
async function groupPlayers(): Promise<KnownPlayer[]> {
  if (!isCloudConfigured()) return []
  const teams = await getPrisma().team.findMany({ where: { isOpponent: false, groupId: { not: null } }, select: { groupId: true } }).catch(() => [])
  const groupIds = [...new Set(teams.map((t) => t.groupId).filter((g): g is string => !!g))]
  const lists = await Promise.all(groupIds.map((g) => loadSessionMembers(getSupabase(), g).catch(() => [])))
  return lists.flat().filter((m) => m.puuid).map((m) => ({ ...splitRiotIdLoose(m.riotId), puuid: m.puuid }))
}

/** Every player this PC knows, by Riot ID → app puuid. `own` = this PC's accounts (they win). Never throws. */
export async function knownAppPuuids(own: readonly KnownPlayer[]): Promise<Map<string, string>> {
  const [rosters, group] = await Promise.all([
    getPrisma().teamMember.findMany({ where: { puuid: { not: null } }, select: { ign: true, tagLine: true, puuid: true } })
      .then((rows) => rows.map((m) => ({ gameName: m.ign, tagLine: m.tagLine, puuid: m.puuid })))
      .catch(() => [] as KnownPlayer[]),
    groupPlayers().catch(() => [] as KnownPlayer[]),
  ])
  return buildAppPuuids(rosters, group, own)
}

/**
 * 03/12: the roster role of every player this PC's rosters know, by Riot ID (riotIdKey → TOP / JUNGLE / MID / ADC /
 * SUPPORT), the last resort of the custom games' position rule (src/lib/customPositionsCore.ts). Never throws.
 */
export async function knownRosterRoles(): Promise<Map<string, string>> {
  // Our own rosters only: an opponent roster's role says nothing about our games' positions.
  const rows = await getPrisma().teamMember.findMany({ where: { team: { isOpponent: false } }, select: { ign: true, tagLine: true, role: true } })
    .catch(() => [])
  const out = new Map<string, string>()
  for (const m of rows as Array<{ ign: string | null; tagLine: string | null; role: string | null }>) {
    if (m.ign && m.role) out.set(riotIdKey(m.ign, m.tagLine), m.role)
  }
  return out
}
