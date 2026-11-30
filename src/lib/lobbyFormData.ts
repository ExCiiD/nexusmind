/**
 * Loading of the Lobby form (lobbyFormCore.ts), shared by the desktop (electron/main/refonteData.ts) and the web
 * (web/src/refonteDataWeb.ts), which only give their Riot access (proxy, caches).
 *
 * The roster is read under RLS (listRoster: the group's members and guests, readable by every member), so a player
 * outside the group gets nothing. Riot: one flex id list per followed player (season, up to 100 ids, cached 5 min),
 * then only the bodies of the games listed for 3 players or more (cache first). The result is kept 5 min per group.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { listRoster } from './tryoutsCore'
import { LOBBY_MIN_TOGETHER, followedPlayers, lobbyForm, seasonStartMs, sharedIds, type LobbyForm } from './lobbyFormCore'

export interface LobbyFormDeps {
  /** Flex (440) ids of the season, newest first, up to 100 (the region resolver finds the player's platform). */
  listIds: (puuid: string, sinceSec: number) => Promise<string[]>
  /** Match bodies by id (cache first). Missing ids are left out. */
  bodies: (ids: string[]) => Promise<Map<string, unknown>>
  now?: () => number
}

export const LOBBY_TTL_MS = 5 * 60_000

const idLists = new Map<string, { at: number; ids: Promise<string[]> }>()
const results = new Map<string, { at: number; value: Promise<LobbyForm> }>()

export function loadLobbyForm(sb: SupabaseClient, groupId: string, deps: LobbyFormDeps, opts: { refresh?: boolean } = {}): Promise<LobbyForm> {
  const now = (deps.now ?? Date.now)()
  const hit = results.get(groupId)
  if (!opts.refresh && hit && now - hit.at < LOBBY_TTL_MS) return hit.value
  const value = compute(sb, groupId, deps, now, !!opts.refresh)
  const entry = { at: now, value }
  results.set(groupId, entry)
  value.catch(() => { if (results.get(groupId) === entry) results.delete(groupId) })
  return value
}

async function compute(sb: SupabaseClient, groupId: string, deps: LobbyFormDeps, now: number, refresh: boolean): Promise<LobbyForm> {
  const roster = await listRoster(sb, groupId)
  const players = followedPlayers(roster)
  const sinceSec = Math.floor(seasonStartMs(now) / 1000)
  const lists = new Map<string, string[]>()
  await Promise.all(players.map(async (p) => {
    const key = `${p.puuid}|${sinceSec}`
    const cached = idLists.get(key)
    let ids = !refresh && cached && now - cached.at < LOBBY_TTL_MS ? cached.ids : null
    if (!ids) {
      ids = deps.listIds(p.puuid, sinceSec)
      const entry = { at: now, ids }
      idLists.set(key, entry)
      ids.catch(() => { if (idLists.get(key) === entry) idLists.delete(key) })
    }
    // One player's list failing only drops that player's games.
    lists.set(p.puuid, await ids.catch(() => [] as string[]))
  }))
  const wanted = sharedIds(lists, LOBBY_MIN_TOGETHER)
  const bodies = wanted.length ? await deps.bodies(wanted) : new Map<string, unknown>()
  return lobbyForm(roster, [...bodies.values()], { now })
}

export function resetLobbyFormCacheForTests(): void {
  idLists.clear()
  results.clear()
}
