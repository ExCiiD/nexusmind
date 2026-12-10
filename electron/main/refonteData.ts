/**
 * Data of the v2 redesign screens on the desktop (docs/contracts/refonte-v2-data.md). The computing is in the pure
 * cores, shared with the web:
 *  - progressGet: src/lib/playerProgressCore.ts (« Ta base », trends, Stats splits);
 *  - dashboardNextScrim, reviewStreakGet: src/lib/dashboardExtrasCore.ts;
 *  - lookupRiotAccount: src/lib/riotAccountPreviewCore.ts.
 *
 * Speed without reading less: the match bodies and timelines come from the local MatchCache first (Riot, through
 * the proxy, only for the missing ones, then stored), 6 games at a time; each game's row is kept in memory, so a
 * second screen or a filter change reads nothing again. The id lists are cached 5 min and shared while in flight.
 */
import { getPrisma } from './database'
import { getSupabase } from './cloud/supabase'
import {
  getAccountByRiotId, getLeagueEntriesByPuuid, getMatch, getMatchIdsPage, getMatchTimeline, getSeasonMatchIds, getSummonerByPuuid,
} from './riotClient'
import { readMatch, readTimeline, saveMatch, saveTimeline } from './matchStore'
import { isRoflMatch } from './roflCore'
import { withRiotPriority } from './riotPriority'
import { platformOfMatchId } from './gameCatchUpCore'
import { getMatchesBulkCached } from './ipc/team.ipc'
import {
  PROGRESS_QUEUES, buildProgress, clampWindow, filterRows, progressRowOf, seasonStartMs,
  type GameMistakes, type ProgressData, type ProgressGameRow, type ProgressQuery,
} from '../../src/lib/playerProgressCore'
import { weeklyReviewStreak, type NextScrimAvailability, type ReviewStreak } from '../../src/lib/dashboardExtrasCore'
import { loadNextScrim } from '../../src/lib/dashboardExtrasData'
import { loadLobbyForm, type LobbyFormDeps } from '../../src/lib/lobbyFormData'
import { loadTeamHome, type TeamHome } from '../../src/lib/teamHomeData'
import type { LobbyForm } from '../../src/lib/lobbyFormCore'
import { buildStatsNight, pairsWithNames, type ReviewedObjectives, type StatsNight, type StatsNightQuery } from '../../src/lib/statsNightCore'
import { OFF_SESSION_OBJECTIVE, customResultsOf } from '../../src/lib/statsNightData'
import { listRoster } from '../../src/lib/tryoutsCore'
import { PREVIEW_ROLE_GAMES, buildAccountPreview, createPreviewCache, isNotFound, type RiotAccountPreview } from '../../src/lib/riotAccountPreviewCore'

const CONCURRENCY = 6
const IDS_TTL_MS = 5 * 60_000
const ROW_MEMO_MAX = 2000

// ── Progress (Dashboard, Stats, Mistake lab) ────────────────────────────────────────────────────────────────────

const idsCache = new Map<string, { at: number; ids: Promise<string[]> }>()
/** Ranked ids of the season for one account and queue (100 at most, newest first), cached and shared. */
function seasonIds(puuid: string, region: string, queueId: 420 | 440, now: number): Promise<string[]> {
  const key = `${puuid}|${region}|${queueId}`
  const hit = idsCache.get(key)
  if (hit && now - hit.at < IDS_TTL_MS) return hit.ids
  const ids = getMatchIdsPage(puuid, region, queueId, Math.floor(seasonStartMs(now) / 1000), 0, 100)
  const entry = { at: now, ids }
  idsCache.set(key, entry)
  ids.catch(() => { if (idsCache.get(key) === entry) idsCache.delete(key) })
  return ids
}

const rowMemo = new Map<string, ProgressGameRow | null>()
/**
 * Rows read from the body only (no timeline): the games out of progressGet's filter and the season views (Stats
 * nuit), which need no gold. Kept apart so that a game entering a filter later still gets its timeline read.
 */
const lightMemo = new Map<string, ProgressGameRow | null>()
const rememberLight = (key: string, row: ProgressGameRow | null) => {
  lightMemo.set(key, row)
  if (lightMemo.size > 5000) lightMemo.delete(lightMemo.keys().next().value as string)
}
const remember = (key: string, row: ProgressGameRow | null) => {
  rowMemo.set(key, row)
  if (rowMemo.size > ROW_MEMO_MAX) rowMemo.delete(rowMemo.keys().next().value as string)
}

/** The game row of one of `puuids` in `matchId`: body and timeline from the cache, else Riot (then stored). */
async function rowFor(matchId: string, puuids: readonly string[], region: string, query: ProgressQuery, now: number): Promise<ProgressGameRow | null> {
  for (const p of puuids) {
    const k = `${matchId}|${p}`
    if (rowMemo.has(k)) return rowMemo.get(k) ?? null
    // A row without timeline answers only while the game stays out of the filter: else its timeline is read now.
    const light = lightMemo.get(k)
    if (lightMemo.has(k) && (!light || filterRows([light], { ...query, patch: null }, now).length === 0)) return light ?? null
  }
  const prisma = getPrisma()
  const platform = platformOfMatchId(matchId) || region
  let match = await readMatch(prisma, matchId)
  if (!match) {
    match = await getMatch(matchId, platform)
    await saveMatch(prisma, matchId, match, { overwrite: false }).catch(() => {})
  }
  const puuid = puuids.find((p) => match?.info?.participants?.some((x: any) => x?.puuid === p))
  if (!puuid) return null
  // 30/11/2026: a body built from a replay: scoreboard only, never read against a Riot timeline (another order).
  if (isRoflMatch(match)) {
    const row = progressRowOf(match, null, puuid)
    return row ? { ...row, partialReplay: true } : null
  }
  // Out of the season or of the filter: no timeline read (400-700 KB) for a game the screen will not show.
  const light = progressRowOf(match, null, puuid)
  if (!light || filterRows([light], { ...query, patch: null }, now).length === 0) {
    rememberLight(`${matchId}|${puuid}`, light)
    return light
  }
  let timeline = await readTimeline(prisma, matchId)
  if (!timeline) {
    try { timeline = await getMatchTimeline(matchId, platform) } catch { /* the gold at 15:00 and early deaths stay null */ }
    if (timeline) await saveTimeline(prisma, matchId, timeline).catch(() => {})
  }
  const row = progressRowOf(match, timeline, puuid)
  // A row without timeline is not kept: the next call tries the timeline again.
  if (timeline) remember(`${matchId}|${puuid}`, row)
  return row
}

async function activeAccounts(puuid: string | null | undefined): Promise<Array<{ puuid: string; region: string }>> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true } })
  if (!user) return []
  const accounts = await prisma.account.findMany({ where: { userId: user.id } })
  const all = [{ puuid: user.puuid, region: user.region }, ...accounts.map((a) => ({ puuid: a.puuid, region: a.region }))]
    .filter((a, i, list) => a.puuid && list.findIndex((b) => b.puuid === a.puuid) === i)
  return puuid ? all.filter((a) => a.puuid === puuid) : all
}

const progressInFlight = new Map<string, Promise<ProgressData>>()

export function progressGet(query: ProgressQuery = {}): Promise<ProgressData> {
  const key = JSON.stringify(query)
  const running = progressInFlight.get(key)
  if (running) return running
  const p = withRiotPriority('interactive', () => loadProgress(query)).finally(() => progressInFlight.delete(key))
  progressInFlight.set(key, p)
  return p
}

async function loadProgress(query: ProgressQuery): Promise<ProgressData> {
  const now = Date.now()
  const window = query.window == null ? 20 : clampWindow(query.window)
  const accounts = await activeAccounts(query.puuid)
  const puuids = accounts.map((a) => a.puuid)
  const queueIds = PROGRESS_QUEUES[query.queue ?? 'both'] as readonly (420 | 440)[]
  // One id list per account and queue, in parallel.
  const lists = await Promise.all(accounts.flatMap((a) => queueIds.map(async (q) => ({
    region: a.region, ids: await seasonIds(a.puuid, a.region, q, now).catch(() => [] as string[]),
  }))))
  const queue: Array<{ id: string; region: string }> = []
  const seen = new Set<string>()
  // Interleaved, newest of each list first, so the first games read are the most recent of every account.
  for (let i = 0; lists.some((l) => i < l.ids.length); i++) {
    for (const l of lists) {
      const id = l.ids[i]
      if (id && !seen.has(id)) { seen.add(id); queue.push({ id, region: l.region }) }
    }
  }

  // Enough games for two windows of the filter, the patch included; the patch list comes from what was read.
  const rows: ProgressGameRow[] = []
  const wanted = window * 2
  for (let i = 0; i < queue.length; i += CONCURRENCY) {
    const chunk = queue.slice(i, i + CONCURRENCY)
    const got = await Promise.all(chunk.map((q) => rowFor(q.id, puuids, q.region, query, now).catch(() => null)))
    for (const r of got) if (r) rows.push(r)
    if (filterRows(rows, query, now).length >= wanted) break
  }

  return buildProgress(rows, await mistakesOf(filterRows(rows, { ...query, patch: null }, now).map((r) => r.matchId)), { ...query, window }, now)
}

/** The mistakes of the imported games among `matchIds` (a game not imported has none tracked, it is left out). */
async function mistakesOf(matchIds: string[]): Promise<GameMistakes[]> {
  if (matchIds.length === 0) return []
  const games = await getPrisma().game.findMany({
    where: { matchId: { in: matchIds } },
    select: { matchId: true, mistakes: { select: { tag: { select: { slug: true, label: true } } } } },
  })
  return games.map((g) => ({ matchId: g.matchId, mistakes: g.mistakes.map((m) => ({ tagSlug: m.tag.slug, label: m.tag.label })) }))
}

// ── Dashboard ───────────────────────────────────────────────────────────────────────────────────────────────────

export function dashboardNextScrim(groupId: string): Promise<NextScrimAvailability | null> {
  return loadNextScrim(getSupabase(), groupId)
}

/** Team Lobby (§ 6 of the contract): flex ids per player, bodies from MatchCache first. */
export const lobbyDeps: LobbyFormDeps = {
  listIds: (puuid, sinceSec) => getMatchIdsPage(puuid, 'EUW1', 440, sinceSec, 0, 100),
  bodies: async (ids) => {
    const byPlatform = new Map<string, string[]>()
    for (const id of ids) { const p = platformOfMatchId(id) || 'EUW1'; byPlatform.set(p, [...(byPlatform.get(p) ?? []), id]) }
    const out = new Map<string, unknown>()
    for (const [p, list] of byPlatform) for (const [id, body] of await getMatchesBulkCached(list, p)) out.set(id, body)
    return out
  },
}

export function lobbyFormGet(groupId: string, opts: { refresh?: boolean } = {}): Promise<LobbyForm> {
  return withRiotPriority('interactive', () => loadLobbyForm(getSupabase(), groupId, lobbyDeps, opts))
}

/** Web home (§ 7 of the contract): team form and the team's costliest recurring mistake. */
export function teamHomeGet(groupId: string, opts: { refresh?: boolean } = {}): Promise<TeamHome> {
  return withRiotPriority('interactive', () => loadTeamHome(getSupabase(), groupId, lobbyDeps, opts))
}

// ── Stats nuit (30/11) ──────────────────────────────────────────────────────────────────────────────────────────

const seasonLists = new Map<string, { at: number; ids: Promise<string[]> }>()
/** Every ranked id of the season of one account (solo, flex, clash, up to 10 pages each), cached 5 min and shared. */
function allSeasonIds(puuid: string, region: string, now: number): Promise<string[]> {
  const key = `${puuid}|${region}`
  const hit = seasonLists.get(key)
  if (hit && now - hit.at < IDS_TTL_MS) return hit.ids
  const ids = getSeasonMatchIds(puuid, region, new Date(seasonStartMs(now)))
  const entry = { at: now, ids }
  seasonLists.set(key, entry)
  ids.catch(() => { if (seasonLists.get(key) === entry) seasonLists.delete(key) })
  return ids
}


async function seasonRows(accounts: Array<{ puuid: string; region: string }>, now: number): Promise<ProgressGameRow[]> {
  const puuids = accounts.map((a) => a.puuid)
  const lists = await Promise.all(accounts.map((a) => allSeasonIds(a.puuid, a.region, now).catch(() => [] as string[])))
  const ids = [...new Set(lists.flat())]
  const rows: ProgressGameRow[] = []
  const missing: string[] = []
  for (const id of ids) {
    const k = puuids.map((p) => `${id}|${p}`).find((key) => rowMemo.has(key) || lightMemo.has(key))
    if (!k) { missing.push(id); continue }
    const row = rowMemo.get(k) ?? lightMemo.get(k)
    if (row) rows.push(row)
  }
  const byPlatform = new Map<string, string[]>()
  for (const id of missing) { const p = platformOfMatchId(id) || 'EUW1'; byPlatform.set(p, [...(byPlatform.get(p) ?? []), id]) }
  for (const [platform, list] of byPlatform) {
    const bodies = await getMatchesBulkCached(list, platform).catch(() => new Map<string, any>())
    for (const id of list) {
      const body = bodies.get(id)
      if (!body) continue
      const puuid = puuids.find((p) => body?.info?.participants?.some((x: any) => x?.puuid === p))
      if (!puuid) continue
      const row = progressRowOf(body, null, puuid)
      rememberLight(`${id}|${puuid}`, row)
      if (row) rows.push(row)
    }
  }
  return rows
}

async function localObjectives(sinceMs: number): Promise<ReviewedObjectives[]> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return []
  const reviews = await prisma.review.findMany({
    where: { game: { session: { userId: user.id }, gameEndAt: { gte: new Date(sinceMs) } } },
    select: { objectiveRespected: true, customObjectiveResults: true, game: { select: { gameEndAt: true, session: { select: { objectiveId: true } } } } },
  })
  return reviews.map((r) => {
    const objective = r.game.session.objectiveId
    return {
      playedAt: r.game.gameEndAt.getTime(),
      objectiveRespected: objective && objective !== OFF_SESSION_OBJECTIVE ? r.objectiveRespected : null,
      custom: customResultsOf(r.customObjectiveResults),
    }
  })
}

const nightInFlight = new Map<string, Promise<StatsNight>>()

export function statsNightGet(query: StatsNightQuery = {}): Promise<StatsNight> {
  const key = JSON.stringify(query)
  const running = nightInFlight.get(key)
  if (running) return running
  const p = withRiotPriority('interactive', async () => {
    const now = Date.now()
    const accounts = await activeAccounts(query.puuid)
    const [rows, reviews, team] = await Promise.all([
      seasonRows(accounts, now),
      localObjectives(seasonStartMs(now)).catch(() => []),
      query.groupId
        ? Promise.all([listRoster(getSupabase(), query.groupId), loadLobbyForm(getSupabase(), query.groupId, lobbyDeps)]).catch(() => null)
        : Promise.resolve(null),
    ])
    return buildStatsNight({
      rows, query, myPuuids: (await activeAccounts(null)).map((a) => a.puuid), reviews, now,
      teammates: team?.[0] ?? [], teamPairs: pairsWithNames(team?.[0] ?? [], team?.[1].pairs ?? []), tzOffsetMin: new Date(now).getTimezoneOffset(),
    })
  }).finally(() => nightInFlight.delete(key))
  nightInFlight.set(key, p)
  return p
}

export async function reviewStreakGet(): Promise<ReviewStreak> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!user) return weeklyReviewStreak([])
  // A complete review (reviewProgress.ts: an action on the game, or a review written), on the day of its first trace.
  const games = await prisma.game.findMany({
    where: { session: { userId: user.id }, OR: [{ reviewActionAt: { not: null } }, { review: { isNot: null } }] },
    select: { reviewActionAt: true, review: { select: { createdAt: true } } },
  })
  const dates = games.map((g) => {
    const a = g.reviewActionAt?.getTime() ?? Infinity
    const b = g.review?.createdAt.getTime() ?? Infinity
    return Math.min(a, b)
  }).filter(Number.isFinite)
  return weeklyReviewStreak(dates, { tzOffsetMin: new Date().getTimezoneOffset() })
}

// ── Onboarding ──────────────────────────────────────────────────────────────────────────────────────────────────

const previews = createPreviewCache()

export function lookupRiotAccount(gameName: string, tagLine: string, region: string): Promise<RiotAccountPreview | null> {
  return previews.get(gameName, tagLine, region, () => withRiotPriority('interactive', async () => {
    let account: { puuid: string; gameName: string; tagLine: string }
    try { account = await getAccountByRiotId(gameName.trim(), tagLine.trim(), region) } catch (e) {
      if (isNotFound(e)) return null
      throw e
    }
    const sinceSec = Math.floor(seasonStartMs() / 1000)
    const [summoner, entries, ids] = await Promise.all([
      getSummonerByPuuid(account.puuid, region).catch(() => null),
      getLeagueEntriesByPuuid(account.puuid, region).catch(() => []),
      getMatchIdsPage(account.puuid, region, 420, sinceSec, 0, PREVIEW_ROLE_GAMES).catch(() => [] as string[]),
    ])
    const bodies = ids.length ? await getMatchesBulkCached(ids, platformOfMatchId(ids[0]) || region).catch(() => new Map()) : new Map()
    return buildAccountPreview({ account, profileIconId: summoner?.profileIconId ?? null, leagueEntries: entries, matches: [...bodies.values()] })
  }))
}

/** For the tests. */
export function resetRefonteDataForTests(): void {
  idsCache.clear()
  seasonLists.clear()
  lightMemo.clear()
  nightInFlight.clear()
  rowMemo.clear()
  progressInFlight.clear()
  previews.clear()
}

