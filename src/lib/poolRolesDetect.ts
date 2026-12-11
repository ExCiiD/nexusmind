/**
 * Champion Pool, several roles per player (11/12): the roles the Riot auto-fill keeps for a player (desktop main
 * process, electron/main/ipc/team.ipc.ts). Node-safe: no renderer import. The rest is in poolRolesCore.ts.
 */
import { normalizeRole } from './teamIdentity'

/** Other team members on the player's side for a game to count as a team game (with the player: 3, the « min du roster »). */
export const TEAM_GAME_MATES = 2

const bad = (r: string) => !r || r === 'UNKNOWN' || r === 'INVALID' || r === 'NONE'

/**
 * The roles the auto-fill keeps for a player: their main role, the roles they played in a team game, and the extra
 * roles given by hand. `matches` are Riot match-v5 bodies; `teamPuuids` the puuids of the team's other members.
 */
export function poolRolesToKeep(
  matches: Iterable<any>, puuid: string, mainRole: string, teamPuuids: ReadonlySet<string>, extraRoles: readonly string[] = [],
): Set<string> {
  const keep = new Set<string>()
  if (mainRole) keep.add(mainRole.toUpperCase())
  for (const r of extraRoles) if (r) keep.add(r.toUpperCase())
  for (const match of matches) {
    const parts: any[] = match?.info?.participants ?? []
    const me = parts.find((p) => p?.puuid === puuid)
    if (!me) continue
    const role = normalizeRole(me.teamPosition || me.individualPosition)
    if (bad(role) || keep.has(role)) continue
    const mates = parts.filter((p) => p !== me && p?.teamId === me.teamId && p?.puuid && teamPuuids.has(p.puuid)).length
    if (mates >= TEAM_GAME_MATES) keep.add(role)
  }
  return keep
}
