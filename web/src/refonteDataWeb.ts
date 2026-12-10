import { sb, currentUserId } from './supabase'
import * as riot from './riotWeb'
import { matchBodies } from './teamStatsWeb'
import {
  PROGRESS_QUEUES, buildProgress, clampWindow, filterRows, progressRowOf, seasonStartMs,
  type ProgressData, type ProgressGameRow, type ProgressQuery,
} from '@/lib/playerProgressCore'
import { loadMistakesFromSync, loadNextScrim, loadReviewStreakFromSync } from '@/lib/dashboardExtrasData'
import { loadLobbyForm, type LobbyFormDeps } from '@/lib/lobbyFormData'
import { loadTeamHome } from '@/lib/teamHomeData'
import { buildStatsNight, pairsWithNames, type StatsNight, type StatsNightQuery } from '@/lib/statsNightCore'
import { loadObjectivesFromSync } from '@/lib/statsNightData'
import { loadSessionSummaryFromSync } from '@/lib/sessionUnitsData'
import { listRoster } from '@/lib/tryoutsCore'
import { PREVIEW_ROLE_GAMES, buildAccountPreview, createPreviewCache, isNotFound } from '@/lib/riotAccountPreviewCore'
import type { NextScrimAvailability, ReviewStreak } from '@/lib/dashboardExtrasCore'
import type { RiotAccountPreview } from '@/lib/ipc'

/**
 * v2 redesign data on the web (docs/contracts/refonte-v2-data.md), same cores as the desktop
 * (electron/main/refonteData.ts). The web has no local database:
 *  - the player's accounts: their own verified Riot ID in their groups and the linked accounts synced from the
 *    desktop (sync_records Account, own rows only);
 *  - match bodies from the tab's LRU (shared with the team stats), then the proxy (its R2 store, then Riot);
 *    timelines from the proxy (R2 first); each game's row is kept for the tab's life;
 *  - mistakes and reviews from the player's synced rows (own user id, explicitly).
 */

const CONCURRENCY = 6
const IDS_TTL_MS = 5 * 60_000

async function myAccounts(uid: string): Promise<Array<{ puuid: string; region: string }>> {
  const [members, accounts] = await Promise.all([
    sb.from('group_members').select('puuid, puuid_status').eq('user_id', uid),
    sb.from('sync_records').select('puuid:data->>puuid, region:data->>region').eq('user_id', uid).eq('table_name', 'Account').eq('deleted', false),
  ])
  const out: Array<{ puuid: string; region: string }> = []
  for (const a of (accounts.data ?? []) as Array<{ puuid: string | null; region: string | null }>) if (a.puuid) out.push({ puuid: a.puuid, region: a.region || 'EUW1' })
  // The region is only a hint: the region resolver finds the real one from the puuid.
  for (const m of (members.data ?? []) as Array<{ puuid: string | null; puuid_status: string | null }>) if (m.puuid && m.puuid_status === 'verified') out.push({ puuid: m.puuid, region: 'EUW1' })
  return out.filter((a, i, list) => list.findIndex((b) => b.puuid === a.puuid) === i)
}

const idsCache = new Map<string, { at: number; ids: Promise<string[]> }>()
function seasonIds(puuid: string, region: string, queueId: 420 | 440, now: number): Promise<string[]> {
  const key = `${puuid}|${queueId}`
  const hit = idsCache.get(key)
  if (hit && now - hit.at < IDS_TTL_MS) return hit.ids
  const ids = riot.getQueueIdsSince(puuid, region, queueId, 0, 100, Math.floor(seasonStartMs(now) / 1000))
  const entry = { at: now, ids }
  idsCache.set(key, entry)
  ids.catch(() => { if (idsCache.get(key) === entry) idsCache.delete(key) })
  return ids
}

const rows = new Map<string, ProgressGameRow | null>()
/** Rows read without timeline (out of the filter, Stats nuit): kept apart so a game entering a filter gets its timeline. */
const lightRows = new Map<string, ProgressGameRow | null>()

async function rowFor(matchId: string, puuids: readonly string[], region: string, query: ProgressQuery, now: number): Promise<ProgressGameRow | null> {
  for (const p of puuids) {
    const k = `${matchId}|${p}`
    if (rows.has(k)) return rows.get(k) ?? null
    const light = lightRows.get(k)
    if (lightRows.has(k) && (!light || filterRows([light], { ...query, patch: null }, now).length === 0)) return light ?? null
  }
  const platform = matchId.split('_')[0] || region
  const match = (await matchBodies(new Map([[platform, [matchId]]]))).get(matchId)
  const puuid = puuids.find((p) => match?.info?.participants?.some((x: any) => x?.puuid === p))
  if (!match || !puuid) return null
  const light = progressRowOf(match, null, puuid)
  if (!light || filterRows([light], { ...query, patch: null }, now).length === 0) {
    lightRows.set(`${matchId}|${puuid}`, light)
    return light
  }
  const timeline = await riot.getMatchTimeline(matchId, platform).catch(() => null)
  const row = progressRowOf(match, timeline, puuid)
  if (timeline) rows.set(`${matchId}|${puuid}`, row)
  return row
}

async function progressGet(query: ProgressQuery = {}): Promise<ProgressData> {
  const now = Date.now()
  const window = query.window == null ? 20 : clampWindow(query.window)
  const uid = await currentUserId()
  const accounts = (await myAccounts(uid)).filter((a) => !query.puuid || a.puuid === query.puuid)
  const puuids = accounts.map((a) => a.puuid)
  const queueIds = PROGRESS_QUEUES[query.queue ?? 'both'] as readonly (420 | 440)[]
  const lists = await Promise.all(accounts.flatMap((a) => queueIds.map(async (q) => ({
    region: a.region, ids: await seasonIds(a.puuid, a.region, q, now).catch(() => [] as string[]),
  }))))
  const queue: Array<{ id: string; region: string }> = []
  const seen = new Set<string>()
  for (let i = 0; lists.some((l) => i < l.ids.length); i++) {
    for (const l of lists) {
      const id = l.ids[i]
      if (id && !seen.has(id)) { seen.add(id); queue.push({ id, region: l.region }) }
    }
  }
  const got: ProgressGameRow[] = []
  for (let i = 0; i < queue.length; i += CONCURRENCY) {
    const chunk = await Promise.all(queue.slice(i, i + CONCURRENCY).map((q) => rowFor(q.id, puuids, q.region, query, now).catch(() => null)))
    for (const r of chunk) if (r) got.push(r)
    if (filterRows(got, query, now).length >= window * 2) break
  }
  const matchIds = filterRows(got, { ...query, patch: null }, now).map((r) => r.matchId)
  const mistakes = await loadMistakesFromSync(sb, uid, matchIds).catch(() => [])
  return buildProgress(got, mistakes, { ...query, window }, now)
}

const previews = createPreviewCache()

function lookupRiotAccount(gameName: string, tagLine: string, region: string): Promise<RiotAccountPreview | null> {
  return previews.get(gameName, tagLine, region, async () => {
    let account: { puuid: string; gameName: string; tagLine: string }
    try { account = await riot.getAccountByRiotId(gameName.trim(), tagLine.trim(), region) } catch (e) {
      if (isNotFound(e)) return null
      throw e
    }
    const [summoner, entries, ids] = await Promise.all([
      riot.getSummonerByPuuid(account.puuid, region).catch(() => null),
      riot.getLeagueEntriesByPuuid(account.puuid, region).catch(() => []),
      riot.getQueueIdsSince(account.puuid, region, 420, 0, PREVIEW_ROLE_GAMES, Math.floor(seasonStartMs() / 1000)).catch(() => [] as string[]),
    ])
    const bodies = ids.length ? await matchBodies(new Map([[ids[0].split('_')[0] || region, ids]])).catch(() => new Map()) : new Map()
    return buildAccountPreview({ account, profileIconId: summoner?.profileIconId ?? null, leagueEntries: entries, matches: [...bodies.values()] })
  })
}

export const lobbyDeps: LobbyFormDeps = {
  listIds: (puuid, sinceSec) => riot.getQueueIdsSince(puuid, 'EUW1', 440, 0, 100, sinceSec, riot.BACKGROUND),
  bodies: async (ids) => {
    const byRegion = new Map<string, string[]>()
    for (const id of ids) { const p = id.split('_')[0] || 'EUW1'; byRegion.set(p, [...(byRegion.get(p) ?? []), id]) }
    return matchBodies(byRegion)
  },
}

const seasonLists = new Map<string, { at: number; ids: Promise<string[]> }>()
function allSeasonIds(puuid: string, region: string, now: number): Promise<string[]> {
  const hit = seasonLists.get(puuid)
  if (hit && now - hit.at < IDS_TTL_MS) return hit.ids
  const ids = riot.getSeasonMatchIds(puuid, region, new Date(seasonStartMs(now)))
  const entry = { at: now, ids }
  seasonLists.set(puuid, entry)
  ids.catch(() => { if (seasonLists.get(puuid) === entry) seasonLists.delete(puuid) })
  return ids
}

/** « Stats nuit »: the season's rows from the bodies only (tab LRU, then the proxy's R2), a full row of progressGet wins. */
async function statsNightGet(query: StatsNightQuery = {}): Promise<StatsNight> {
  const now = Date.now()
  const uid = await currentUserId()
  const mine = await myAccounts(uid)
  const accounts = mine.filter((a) => !query.puuid || a.puuid === query.puuid)
  const puuids = accounts.map((a) => a.puuid)
  const lists = await Promise.all(accounts.map((a) => allSeasonIds(a.puuid, a.region, now).catch(() => [] as string[])))
  const got: ProgressGameRow[] = []
  const missing = new Map<string, string[]>()
  for (const id of new Set(lists.flat())) {
    const k = puuids.map((p) => `${id}|${p}`).find((key) => rows.has(key) || lightRows.has(key))
    if (k) { const r = rows.get(k) ?? lightRows.get(k); if (r) got.push(r); continue }
    const p = id.split('_')[0] || 'EUW1'
    missing.set(p, [...(missing.get(p) ?? []), id])
  }
  if (missing.size > 0) {
    const bodies = await matchBodies(missing).catch(() => new Map<string, any>())
    for (const [id, body] of bodies) {
      const puuid = puuids.find((p) => body?.info?.participants?.some((x: any) => x?.puuid === p))
      if (!puuid) continue
      const row = progressRowOf(body, null, puuid)
      lightRows.set(`${id}|${puuid}`, row)
      if (row) got.push(row)
    }
  }
  const [reviews, team] = await Promise.all([
    loadObjectivesFromSync(sb, uid, new Date(seasonStartMs(now)).toISOString()).catch(() => []),
    query.groupId ? Promise.all([listRoster(sb, query.groupId), loadLobbyForm(sb, query.groupId, lobbyDeps)]).catch(() => null) : Promise.resolve(null),
  ])
  return buildStatsNight({
    rows: got, query, myPuuids: mine.map((a) => a.puuid), reviews, now,
    teammates: team?.[0] ?? [], teamPairs: pairsWithNames(team?.[0] ?? [], team?.[1].pairs ?? []), tzOffsetMin: new Date(now).getTimezoneOffset(),
  })
}

export const refonteDataWebApi = {
  statsNightGet,
  sessionsSummary: async () => loadSessionSummaryFromSync(sb, await currentUserId()),
  progressGet,
  dashboardNextScrim: (groupId: string): Promise<NextScrimAvailability | null> => loadNextScrim(sb, groupId),
  reviewStreakGet: async (): Promise<ReviewStreak> => loadReviewStreakFromSync(sb, await currentUserId()),
  lobbyFormGet: (groupId: string, opts?: { refresh?: boolean }) => loadLobbyForm(sb, groupId, lobbyDeps, opts ?? {}),
  teamHomeGet: (groupId: string, opts?: { refresh?: boolean }) => loadTeamHome(sb, groupId, lobbyDeps, opts ?? {}),
  lookupRiotAccount,
}
