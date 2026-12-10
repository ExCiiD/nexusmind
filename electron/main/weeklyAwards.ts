/**
 * Weekly MVP / Grinder awards of the user's teams: the IO around
 * src/lib/weeklyAwardsCore.ts (rules, scores, rankings, holders).
 *
 *  - Rank readings (RankSnapshot): Solo/Duo and Flex rank of every member of
 *    a team that isn't an opponent, two minutes after start, then every 4
 *    hours, and whenever the app reads ranks (recordRankSnapshots, also called
 *    by team:member-ranks). One row per change of reading.
 *  - Game scores (PlayerGameScore): each member's Solo/Duo and Flex games of
 *    the weeks still needed, scored once. Match bodies come from MatchCache
 *    first, from Riot else (and are cached).
 *  - History (TeamWeeklyAward): each completed week's result, stored once the
 *    week is FINALIZE_GRACE_MS behind and every member's games were read: the
 *    last BACKFILL_WEEKS weeks on the first run (the MVP from match history,
 *    the Grinder only once readings exist).
 *  - team:weekly-awards answers from the database; when the team's data is
 *    over FRESH_MS old it first reads Riot, waiting at most READ_WAIT_MS (the
 *    read goes on in the background after that).
 * Riot calls are sequential within a team, teams one after the other in the
 * background; the shared rate limiter (riotClient.ts) paces them.
 *
 * 04/12/2026 (DECISIONS 04/12, docs/notes/RAPPORT_CADRES_HEBDO_04-12.md), the same awards on every PC of a group:
 *  - a group's team is computed with the GROUP's roster (members who play and the team's guests, with their
 *    verified puuid), not with this PC's copy of the team; a week is stored only when every player of the group has
 *    a verified puuid, and a stored week computed with another roster is computed again (weeklyAwardsCore.
 *    storedWeekCurrent);
 *  - when the server has the shared tables (cloud/weeklyAwardsShared.ts): this PC's rank readings of the group's
 *    players are sent and everyone's are read back (the Grinder is computed from all of them), the first PC that
 *    finalizes a week (24 h after it ends) writes its result, and every PC stores the group's result in place of its
 *    own. Without them (migration not applied, offline), the local computation stays.
 *
 * 06/12/2026 (DECISIONS 06/12 « MVP = parties d'équipe uniquement, jamais la SoloQ »):
 *  - the MVP counts the group's team session games (team_session_games, customs included: their stored match, read
 *    once per run of the app, never from Riot) and the Flex played as a team; Solo/Duo never (weeklyAwardsCore.
 *    mvpTeamGames). Grinder and Addicted unchanged;
 *  - the current week's race is published to the group (group_live_awards, cloud/weeklyAwardsShared.submitLiveRace)
 *    after each read, and every PC shows the group's row: the same frames in every Lobby. Reads every 30 min while the
 *    app is open (was 4 h) and right after a team session game is uploaded (refreshAwardsAfterTeamGame).
 */

import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getPrisma } from './database'
import { getAccountByRiotId, getAllQueueIdsSince, getLeagueEntriesByPuuid, getMatch, getMatchIdsInRange } from './riotClient'
import { RiotAuthError } from './riotTransport'
import { withRiotPriority } from './riotPriority'
import { ladderScore, parseLeagueEntries, type PlayerRanks, type RankedQueue } from '../../src/lib/rankCore'
import {
  AWARD_KINDS,
  AWARD_QUEUE_IDS,
  BACKFILL_WEEKS,
  BASELINE_MAX_AGE_MS,
  DAY_MS,
  MIN_GAME_SECONDS,
  addictedRace,
  mvpTeamGames,
  sessionGameScores,
  toScoreRole,
  HOUR_MS,
  MVP_SCORE_VERSION,
  buildWeeklyAwards,
  decodeStoredRace,
  encodeStoredRace,
  grinderRace,
  grinderWeek,
  mvpRace,
  MVP_RULE_VERSION,
  MVP_RULE_FALLBACK,
  mvpRule3Games,
  pendingWeeks,
  rosterKey,
  storedWeekCurrent,
  scoreGame,
  shiftWeekKey,
  weekKeyOf,
  weekRange,
  weekResultOf,
  type AwardKind,
  type AwardRaceEntry,
  type RankPoint,
  type RosterRef,
  type ScoreRole,
  type SessionRosterPlayer,
  type TeamGameScore,
  type WeekResult,
  type WeeklyAwards,
} from '../../src/lib/weeklyAwardsCore'
import {
  READINGS_KEEP_MS,
  SHARED_GRACE_MS,
  liveRaceOf,
  livePayload,
  sharedPayload,
  sharedWeekOf,
  type LiveRaceRow,
  type SharedReading,
  type SharedWeekRow,
} from '../../src/lib/weeklyAwardsSharedCore'
import {
  fetchGroupRoster, fetchLiveRaces, fetchSessionGameBodies, fetchSessionGameRefs, fetchSharedReadings, fetchSharedWeeks,
  submitLiveRace, submitSharedReadings, sharedWeekRule,
  submitSharedWeek,
} from './cloud/weeklyAwardsShared'

const START_DELAY_MS = 2 * 60_000
/** 06/12: every 30 min while the app is open (was 4 h): the frames follow the week live. */
const SYNC_INTERVAL_MS = 30 * 60_000
/** The group's live race is read again after this (team:weekly-awards, the Lobby reads every few minutes). */
const LIVE_READ_MS = 60_000
/** team:weekly-awards reads Riot again when the team's data is older. */
const FRESH_MS = 30 * 60_000
/** A failed read (signed out, Riot down) is tried again after this. */
const RETRY_MS = 5 * 60_000
/** How long team:weekly-awards waits for that read before answering. */
const READ_WAIT_MS = 10_000
/** A player whose rank was read this recently isn't read again by a sync. */
const SNAPSHOT_MIN_GAP_MS = 20 * 60_000
/** Listing again from the last listing minus this catches the games that
 *  were being played during it. */
const LIST_OVERLAP_MS = 3 * HOUR_MS
/** 100 ids per page: up to 300 games per queue over the backfill window. */
const LIST_MAX_PAGES = 3
/** Queues listed on Riot: weeklyAwardsCore.AWARD_QUEUE_IDS. */
const LIST_QUEUES = [420, 440] as const

interface Member extends RosterRef {
  puuid: string
  region: string
  /** 06/12: the roster lane (a custom game often has none) and Riot IDs « name#tag » (a custom game's players). */
  role?: ScoreRole | null
  riotIds?: string[]
}

/** teamId → end of the last complete read. */
const lastSync = new Map<string, number>()
const lastAttempt = new Map<string, number>()
const syncing = new Map<string, Promise<void>>()
/** puuid → window [from, until] whose games were listed in this run of the app. */
const coverage = new Map<string, { from: number; until: number }>()

const isNotFound = (err: unknown) => /\b404\b/.test((err as Error)?.message ?? '')
const errorText = (err: unknown) => (err as Error)?.message ?? String(err)

// ── Rank readings ──────────────────────────────────────────────────────────

export interface RankReading {
  puuid: string
  ranks: PlayerRanks
  /** When the ranks were read (ms); now by default. */
  at?: number
  memberId?: string
}

let snapshotQueue: Promise<void> = Promise.resolve()

/**
 * Stores rank readings (unranked queues are skipped): a new row when the
 * reading changed, else the last row's seenAt moves forward; a reading older
 * than the last one is dropped. Writes run one at a time. Never throws.
 */
export function recordRankSnapshots(rows: RankReading[]): Promise<void> {
  const run = snapshotQueue
    .then(() => writeSnapshots(rows))
    .catch((err) => console.warn('[awards] rank snapshot failed:', errorText(err)))
  snapshotQueue = run
  return run
}

async function writeSnapshots(rows: RankReading[]): Promise<void> {
  const prisma = getPrisma()
  for (const row of rows) {
    if (!row?.puuid) continue
    const at = new Date(row.at ?? Date.now())
    for (const queue of ['solo', 'flex'] as RankedQueue[]) {
      const rank = row.ranks?.[queue]
      if (!rank) continue
      const last = await prisma.rankSnapshot.findFirst({ where: { puuid: row.puuid, queue }, orderBy: { takenAt: 'desc' } })
      const same = last && last.tier === rank.tier && last.division === rank.division && last.lp === rank.lp
        && last.wins === rank.wins && last.losses === rank.losses
      if (last && same) {
        if (at > last.seenAt) await prisma.rankSnapshot.update({ where: { id: last.id }, data: { seenAt: at } })
        continue
      }
      if (last && at <= last.seenAt) continue
      await prisma.rankSnapshot.create({
        data: {
          puuid: row.puuid, queue, tier: rank.tier, division: rank.division, lp: rank.lp,
          wins: rank.wins, losses: rank.losses, ladder: ladderScore(rank), takenAt: at, seenAt: at,
        },
      })
    }
  }
}

async function readRanks(members: Member[]): Promise<void> {
  const prisma = getPrisma()
  for (const m of members) {
    const last = await prisma.rankSnapshot.findFirst({ where: { puuid: m.puuid }, orderBy: { seenAt: 'desc' }, select: { seenAt: true } })
    if (last && Date.now() - last.seenAt.getTime() < SNAPSHOT_MIN_GAP_MS) continue
    try {
      const ranks = parseLeagueEntries(await getLeagueEntriesByPuuid(m.puuid, m.region))
      await recordRankSnapshots([{ puuid: m.puuid, ranks, at: Date.now(), memberId: m.id }])
    } catch (err) {
      if (err instanceof RiotAuthError) throw err
      console.warn('[awards] rank read failed for member', m.id, errorText(err))
    }
  }
}

// ── Games ──────────────────────────────────────────────────────────────────

type MemberRow = { id: string; ign: string | null; tagLine: string | null; region: string | null; puuid: string | null; role?: string | null }

/** 06/12: a member's lane and Riot ID, for the team session games. */
const laneAndIds = (m: MemberRow | undefined): Pick<Member, 'role' | 'riotIds'> => ({
  role: m ? toScoreRole(m.role) : null,
  riotIds: m?.ign?.trim() ? [`${m.ign.trim()}#${m.tagLine?.trim() ?? ''}`] : [],
})

/**
 * Members with a PUUID and a region. A missing PUUID is looked up from the
 * Riot ID and kept, as auto-fill and scouting do. `failed`: a lookup that may
 * work later (anything but "not found"), so the weeks can't be stored yet.
 */
async function resolveMembers(rows: MemberRow[]): Promise<{ members: Member[]; failed: boolean }> {
  const members: Member[] = []
  let failed = false
  for (const m of rows) {
    if (!m.region) continue
    let puuid = m.puuid
    if (!puuid) {
      const ign = m.ign?.trim()
      const tag = m.tagLine?.trim()
      if (!ign || !tag) continue
      try {
        const account = await getAccountByRiotId(ign, tag, m.region)
        if (!account?.puuid) continue
        puuid = account.puuid
        await getPrisma().teamMember.update({ where: { id: m.id }, data: { puuid } })
      } catch (err) {
        if (err instanceof RiotAuthError) throw err
        if (!isNotFound(err)) failed = true
        console.warn('[awards] Riot ID lookup failed for member', m.id, errorText(err))
        continue
      }
    }
    members.push({ id: m.id, puuid, region: m.region, ...laneAndIds(m) })
  }
  return { members, failed }
}

/** A match body from the cache, else from Riot (then cached). Null when
 *  Riot no longer has it; other errors are thrown. */
async function cachedMatch(matchId: string, region: string): Promise<unknown | null> {
  const prisma = getPrisma()
  const cached = await prisma.matchCache.findUnique({ where: { matchId } }).catch(() => null)
  if (cached?.matchJson) {
    try { return JSON.parse(cached.matchJson) } catch { /* fetched again below */ }
  }
  let data: unknown
  try {
    data = await getMatch(matchId, region)
  } catch (err) {
    if (isNotFound(err)) return null
    throw err
  }
  if (!data) return null
  const matchJson = JSON.stringify(data)
  await prisma.matchCache.upsert({ where: { matchId }, create: { matchId, matchJson }, update: { matchJson } }).catch(() => {})
  return data
}

/** Lists the member's Solo/Duo and Flex games since `from` (less what this
 *  run already listed) and scores the new ones. Throws when Riot fails. */
async function readGames(m: Member, from: number, now: number): Promise<void> {
  const prisma = getPrisma()
  const covered = coverage.get(m.puuid)
  const incremental = !!covered && covered.from <= from
  const since = incremental ? Math.max(from, covered!.until - LIST_OVERLAP_MS) : from
  const ids = new Set<string>()
  for (const queue of LIST_QUEUES) {
    const page = await getMatchIdsInRange(m.puuid, m.region, queue, Math.floor(since / 1000), incremental ? 1 : LIST_MAX_PAGES)
    for (const id of page) ids.add(id)
  }
  // 30/11, Addicted: the games of every queue too (normals, ARAM, Arena…), stored with a null score.
  for (const id of await getAllQueueIdsSince(m.puuid, m.region, Math.floor(since / 1000), incremental ? 1 : LIST_MAX_PAGES)) ids.add(id)
  if (ids.size > 0) {
    const known = new Set((await prisma.playerGameScore.findMany({
      where: { puuid: m.puuid, matchId: { in: [...ids] }, version: MVP_SCORE_VERSION },
      select: { matchId: true },
    })).map((r) => r.matchId))
    for (const matchId of ids) {
      if (known.has(matchId)) continue
      const body = await cachedMatch(matchId, m.region)
      const s = body ? scoreGame(body, m.puuid) : null
      if (!s) continue
      const data = {
        queueId: s.queueId, playedAt: new Date(s.playedAt), durationSec: s.durationSec,
        role: s.role, win: s.win, score: s.score, version: MVP_SCORE_VERSION,
      }
      // Two teams sharing a player can score the same game at once.
      await prisma.playerGameScore.upsert({
        where: { puuid_matchId: { puuid: m.puuid, matchId } },
        create: { puuid: m.puuid, matchId, ...data },
        update: data,
      }).catch(() => {})
    }
  }
  coverage.set(m.puuid, { from: incremental ? covered!.from : from, until: now })
}

// ── Team session games (06/12) ─────────────────────────────────────────────

interface SessionGame { matchId: string; ourTeamId: 100 | 200 | null; body: unknown; playedAt: number }
/** groupId → the group's team session games read in this run of the app (gameId → its stored match). */
const sessionGames = new Map<string, Map<string, SessionGame>>()

/** Reads the group's team session games stored since `from` (minus a day: a game is stored after it is played); each body once. */
async function readSessionGames(groupId: string, from: number): Promise<void> {
  const refs = await fetchSessionGameRefs(groupId, from - DAY_MS)
  if (!refs) return
  const known = sessionGames.get(groupId) ?? new Map<string, SessionGame>()
  const missing = refs.filter((r) => !known.has(r.id))
  const bodies = missing.length > 0 ? await fetchSessionGameBodies(missing.map((r) => r.id)) : new Map<string, unknown>()
  for (const r of refs) {
    const old = known.get(r.id)
    if (old) { old.ourTeamId = r.ourTeamId; continue }
    const body = bodies.get(r.id) as { info?: { gameStartTimestamp?: unknown; gameCreation?: unknown } } | undefined
    if (!body) continue
    const playedAt = Number(body.info?.gameStartTimestamp) || Number(body.info?.gameCreation) || 0
    if (playedAt > 0) known.set(r.id, { matchId: r.matchId, ourTeamId: r.ourTeamId, body, playedAt })
  }
  sessionGames.set(groupId, known)
}

/** The roster's scores in the group's team session games played in [start, end). */
function sessionScores(groupId: string | null, members: readonly Member[] | ReadonlyArray<{ id: string; puuid: string }>, start: number, end: number): TeamGameScore[] {
  const games = groupId ? sessionGames.get(groupId) : undefined
  if (!games) return []
  const roster: SessionRosterPlayer[] = members.map((m) => ({ puuid: m.puuid, role: (m as Member).role ?? null, riotIds: (m as Member).riotIds ?? [] }))
  const seen = new Set<string>()
  const out: TeamGameScore[] = []
  for (const g of games.values()) {
    if (g.playedAt < start || g.playedAt >= end || seen.has(g.matchId)) continue
    seen.add(g.matchId) // the same match reported in two sessions counts once
    out.push(...sessionGameScores({ matchJson: g.body, ourTeamId: g.ourTeamId }, roster))
  }
  return out
}

// ── Weeks ──────────────────────────────────────────────────────────────────

/**
 * A week's MVP and Grinder rankings from the stored scores and readings. `shared`: the group's rank readings
 * (group_rank_readings), read with this PC's own.
 */
async function weekRaces(
  members: Member[] | Array<{ id: string; puuid: string }>,
  start: number,
  end: number,
  shared: readonly SharedReading[] = [],
  session: readonly TeamGameScore[] = [],
  /** Counter-audit N1: MVP_RULE_FALLBACK while the server refuses MVP_RULE_VERSION (only the MVP's games differ). */
  rule: number = MVP_RULE_VERSION,
): Promise<Record<AwardKind, AwardRaceEntry[]>> {
  const puuids = [...new Set(members.map((m) => m.puuid))]
  if (puuids.length === 0) return { mvp: [], grinder: [], addicted: [] }
  const prisma = getPrisma()
  // 06/12: team games only: the team session games, and the Flex played by MVP_MIN_TOGETHER of the roster on the same
  // side; Solo/Duo never (weeklyAwardsCore.mvpTeamGames). Scores of the current MVP_SCORE_VERSION only.
  const stored = await prisma.playerGameScore.findMany({
    where: { puuid: { in: puuids }, playedAt: { gte: new Date(start), lt: new Date(end) }, score: { not: null }, version: MVP_SCORE_VERSION },
    select: { puuid: true, score: true, matchId: true, win: true, queueId: true },
  })
  const games = rule >= MVP_RULE_VERSION ? mvpTeamGames(stored, session) : mvpRule3Games(stored)
  const mvp = mvpRace(members.flatMap((m) => games.filter((g) => g.puuid === m.puuid).map((g) => ({ memberId: m.id, score: g.score }))))

  const wanted = new Set(puuids)
  const readings = [
    ...await prisma.rankSnapshot.findMany({
      where: { puuid: { in: puuids }, queue: 'solo', takenAt: { lt: new Date(end) }, seenAt: { gte: new Date(start - BASELINE_MAX_AGE_MS) } },
      select: { puuid: true, ladder: true, wins: true, losses: true, takenAt: true, seenAt: true },
    }),
    // The same reading sent by several PCs stands once on the server; a copy of one of ours changes nothing.
    ...shared
      .filter((r) => wanted.has(r.puuid) && r.takenAt < end && r.seenAt >= start - BASELINE_MAX_AGE_MS)
      .map((r) => ({ puuid: r.puuid, ladder: r.ladder, wins: r.wins, losses: r.losses, takenAt: new Date(r.takenAt), seenAt: new Date(r.seenAt) })),
  ]
  const grinder = grinderRace(members.flatMap((m) => {
    // Each row stands for its reading from takenAt to seenAt.
    const points: RankPoint[] = readings.filter((r) => r.puuid === m.puuid).flatMap((r) => {
      const games = r.wins + r.losses
      const first = { at: r.takenAt.getTime(), ladder: r.ladder, games }
      return r.seenAt.getTime() > first.at ? [first, { at: r.seenAt.getTime(), ladder: r.ladder, games }] : [first]
    })
    const week = grinderWeek(points, start, end)
    return week ? [{ memberId: m.id, lp: week.lp, games: week.games }] : []
  }))

  // 30/11, Addicted: every stored game of the week, remakes left out (a game is in the week it started in).
  const played = await prisma.playerGameScore.findMany({
    where: { puuid: { in: puuids }, playedAt: { gte: new Date(start), lt: new Date(end) }, durationSec: { gte: MIN_GAME_SECONDS } },
    select: { puuid: true, queueId: true, matchId: true },
  })
  const addicted = addictedRace(members.map((m) => {
    const mine = new Map(played.filter((g) => g.puuid === m.puuid).map((g) => [g.matchId, g]))
    return { memberId: m.id, played: mine.size, ranked: [...mine.values()].filter((g) => AWARD_QUEUE_IDS.includes(g.queueId)).length }
  }))
  return { mvp, grinder, addicted }
}

/**
 * Weeks whose results are all stored and still hold (weeklyAwardsCore.storedWeekCurrent): a week computed with
 * another roster than `currentRoster` is missing again, so it is computed again.
 */
async function storedWeeks(teamId: string, currentRoster: string | null): Promise<Set<string>> {
  const rows = await getPrisma().teamWeeklyAward.findMany({ where: { teamId }, select: { kind: true, weekKey: true, raceJson: true } })
  const kinds = new Map<string, Set<string>>()
  const stale = new Set<string>()
  for (const r of rows) {
    kinds.set(r.weekKey, (kinds.get(r.weekKey) ?? new Set()).add(r.kind))
    if (!storedWeekCurrent(decodeStoredRace(r.raceJson), currentRoster)) stale.add(r.weekKey)
  }
  return new Set([...kinds].filter(([key, k]) => !stale.has(key) && AWARD_KINDS.every((kind) => k.has(kind))).map(([key]) => key))
}

/** Computes and stores these weeks with `roster` (written over a result computed with another roster). */
async function storeWeeks(teamId: string, roster: Roster, keys: string[]): Promise<void> {
  const prisma = getPrisma()
  const shared = roster.sharedGroup ? groupReadings.get(roster.sharedGroup) : undefined
  for (const key of keys) {
    const { start, end } = weekRange(key)
    const races = await weekRaces(roster.members, start, end, shared, sessionScores(roster.sessionGroup, roster.members, start, end))
    for (const kind of AWARD_KINDS) {
      const r = weekResultOf(kind, key, races[kind], roster.members)
      const data = {
        weekStart: new Date(start), memberId: r.memberId, puuid: r.puuid, value: r.value, games: r.games,
        raceJson: encodeStoredRace({ race: races[kind], roster: roster.key, source: 'local' }),
      }
      await prisma.teamWeeklyAward.upsert({
        where: { teamId_kind_weekKey: { teamId, kind, weekKey: key } },
        create: { teamId, kind, weekKey: key, ...data },
        update: data,
      })
    }
  }
}

// ── The group's roster and shared results (04/12) ──────────────────────────

interface Roster {
  /** The players the awards are computed for. */
  members: Member[]
  /** Every player is known: the weeks may be stored. */
  complete: boolean
  /** rosterKey of `members`; null: the group could not be read (stored weeks are kept as they are). */
  key: string | null
  /** The group whose shared tables answered: results and rank readings are shared. */
  sharedGroup: string | null
  /** 06/12: the group whose team session games count for the MVP (the team's group, shared tables or not). */
  sessionGroup: string | null
}

type TeamRow = { id: string; groupId: string | null; members: MemberRow[] }

/** teamId → the roster of the last read: team:weekly-awards computes the live weeks with it. */
const rosters = new Map<string, Roster>()
/** groupId → the group's rank readings, as last read. */
const groupReadings = new Map<string, SharedReading[]>()
/** groupId → this PC's readings were sent up to this seenAt (ms), in this run of the app. */
const readingsSent = new Map<string, number>()

/**
 * The players to compute: a group's (the server's roster when the group can be read, `complete` only when every
 * player has a verified puuid), else this PC's team (a team of no group: as before, complete unless a lookup failed).
 */
async function resolveRoster(team: TeamRow): Promise<Roster> {
  if (team.groupId) {
    const got = await fetchGroupRoster(team.groupId).catch(() => null)
    if (got) {
      const region = team.members.find((m) => m.region)?.region ?? 'EUW1'
      const members: Member[] = got.roster.players.map((p) => {
        const local = team.members.find((m) => m.puuid === p.puuid)
        // A player this PC's team does not list yet (its sync with the group comes later) is computed all the same.
        return { id: local?.id ?? `p:${p.puuid}`, puuid: p.puuid, region: local?.region ?? p.platform ?? region, ...laneAndIds(local) }
      })
      return {
        members,
        complete: got.roster.missing === 0 && members.length > 0,
        key: rosterKey(members.map((m) => m.puuid)),
        sharedGroup: got.canonical ? team.groupId : null,
        sessionGroup: team.groupId,
      }
    }
    // The group could not be read (offline, signed out): this PC's team, for the live weeks only.
    const { members } = await resolveMembers(team.members)
    return { members, complete: false, key: null, sharedGroup: null, sessionGroup: team.groupId }
  }
  const { members, failed } = await resolveMembers(team.members)
  return { members, complete: !failed, key: rosterKey(members.map((m) => m.puuid)), sharedGroup: null, sessionGroup: null }
}

/**
 * Shared part of a read: this PC's readings sent and everyone's read back, the results of the last BACKFILL_WEEKS
 * weeks read, the missing ones sent once they can be (SHARED_GRACE_MS after the week, a complete roster), and the
 * group's results stored here in place of this PC's.
 */
async function shareWeeks(team: TeamRow, roster: Roster, now: number): Promise<void> {
  const groupId = roster.sharedGroup
  if (!groupId) return
  const prisma = getPrisma()
  const puuids = new Set(roster.members.map((m) => m.puuid))
  const since = Math.max(readingsSent.get(groupId) ?? 0, now - READINGS_KEEP_MS)
  const mine = await prisma.rankSnapshot.findMany({
    where: { puuid: { in: [...puuids] }, queue: 'solo', seenAt: { gt: new Date(since) } },
    select: { puuid: true, ladder: true, wins: true, losses: true, takenAt: true, seenAt: true },
  })
  if (mine.length > 0 && await submitSharedReadings(groupId, mine, puuids)) {
    readingsSent.set(groupId, Math.max(...mine.map((r) => r.seenAt.getTime())))
  }
  const readings = await fetchSharedReadings(groupId, now)
  if (readings) groupReadings.set(groupId, readings)

  const current = weekKeyOf(now)
  const keys = Array.from({ length: BACKFILL_WEEKS }, (_, i) => shiftWeekKey(current, -(i + 1)))
  let rows = await fetchSharedWeeks(groupId, keys)
  if (!rows) return
  const puuidOf = (memberId: string) => roster.members.find((m) => m.id === memberId)?.puuid ?? null
  for (const key of keys) {
    const { start, end } = weekRange(key)
    if (!roster.complete || now < end + SHARED_GRACE_MS) continue
    // Counter-audit N1: the rule the server takes now (MVP_RULE_FALLBACK while it refuses ours, then ours again).
    let rule = sharedWeekRule(now)
    if (sharedWeekOf(rows, key, rule)) continue
    const sessions = sessionScores(roster.sessionGroup, roster.members, start, end)
    for (let attempt = 0; attempt < 2; attempt++) {
      const races = await weekRaces(roster.members, start, end, groupReadings.get(groupId), sessions, rule)
      const winners = Object.fromEntries(AWARD_KINDS.map((kind) => [kind, weekResultOf(kind, key, races[kind], roster.members)])) as Record<AwardKind, WeekResult>
      const answer = await submitSharedWeek(groupId, key, roster.members.map((m) => m.puuid), rule, sharedPayload(races, winners, puuidOf))
      if (answer === 'bad_rule') {
        // Refused: the same week under the rule the server takes, at once.
        rule = sharedWeekRule(now)
        if (rule === MVP_RULE_FALLBACK && !sharedWeekOf(rows, key, rule)) continue
        break
      }
      if (answer) rows = [...rows.filter((r) => r.weekKey !== key), ...answer]
      break
    }
  }
  for (const key of keys) {
    // The newest rule's week when there is one, else the fallback's (shared by the group while the server caps the rule).
    const week = sharedWeekOf(rows, key, MVP_RULE_VERSION) ?? sharedWeekOf(rows, key, MVP_RULE_FALLBACK)
    if (week) await mirrorSharedWeek(team, key, week)
  }
}

/**
 * 06/12: publishes this PC's race of the current week (and of last week until its shared result exists) to the group.
 * Only after a read where every player's games were listed (`readOk`): a partial race is never published. The row the
 * server keeps (the latest computed_at) is kept for team:weekly-awards.
 */
async function publishLiveRaces(roster: Roster, now: number, readOk: boolean): Promise<void> {
  const groupId = roster.sharedGroup
  if (!groupId || !readOk || roster.members.length === 0) return
  const current = weekKeyOf(now)
  const last = shiftWeekKey(current, -1)
  const keys = [current]
  const finals = await fetchSharedWeeks(groupId, [last])
  if (finals && !sharedWeekOf(finals, last, sharedWeekRule(now)) && now < weekRange(last).end + SHARED_GRACE_MS) keys.push(last)
  const puuidOf = (memberId: string) => roster.members.find((m) => m.id === memberId)?.puuid ?? null
  const rosterPuuids = roster.members.map((m) => m.puuid)
  for (const key of keys) {
    const { start, end } = weekRange(key)
    const races = await weekRaces(roster.members, start, end, groupReadings.get(groupId), sessionScores(roster.sessionGroup, roster.members, start, end))
    const row = await submitLiveRace(groupId, key, rosterPuuids, MVP_RULE_VERSION, livePayload(races, puuidOf), now)
    if (row) rememberLive(groupId, [row], now)
  }
}

/** groupId → the group's live races as last read (weekKey → row) and when. */
const liveRaces = new Map<string, { at: number; rows: Map<string, LiveRaceRow> }>()

function rememberLive(groupId: string, rows: readonly LiveRaceRow[], now: number, fresh = false): void {
  const entry = liveRaces.get(groupId) ?? { at: 0, rows: new Map<string, LiveRaceRow>() }
  for (const r of rows) {
    const old = entry.rows.get(r.weekKey)
    if (!old || r.ruleVersion > old.ruleVersion || (r.ruleVersion === old.ruleVersion && r.computedAt >= old.computedAt)) entry.rows.set(r.weekKey, r)
  }
  if (fresh) entry.at = now
  liveRaces.set(groupId, entry)
}

/** The group's live races of these weeks, read again once LIVE_READ_MS old. */
async function liveRacesOf(groupId: string, keys: readonly string[], now: number): Promise<Map<string, LiveRaceRow>> {
  const entry = liveRaces.get(groupId)
  if (!entry || now - entry.at > LIVE_READ_MS) {
    const rows = await fetchLiveRaces(groupId, keys).catch(() => null)
    if (rows) rememberLive(groupId, rows, now, true)
  }
  return liveRaces.get(groupId)?.rows ?? new Map()
}

/** A shared live race, by this PC's member ids (a player this PC's team does not list keeps `p:<puuid>`). */
function liveRaceByMember(row: LiveRaceRow, members: ReadonlyArray<{ id: string; puuid: string | null }>): Record<AwardKind, AwardRaceEntry[]> {
  const idOf = (puuid: string) => members.find((m) => m.puuid === puuid)?.id ?? `p:${puuid}`
  return Object.fromEntries(AWARD_KINDS.map((k) => [k, row.race[k].map((e) => ({ memberId: idOf(e.puuid), value: e.value, games: e.games }))])) as Record<AwardKind, AwardRaceEntry[]>
}

/** Stores the group's result of a week here (by this PC's member ids), unless it is already stored as it is. */
async function mirrorSharedWeek(team: TeamRow, key: string, week: Record<AwardKind, SharedWeekRow>): Promise<void> {
  const prisma = getPrisma()
  const localId = (puuid: string) => team.members.find((m) => m.puuid === puuid)?.id ?? null
  const existing = await prisma.teamWeeklyAward.findMany({ where: { teamId: team.id, weekKey: key } })
  for (const kind of AWARD_KINDS) {
    const row = week[kind]
    const data = {
      weekStart: new Date(weekRange(key).start),
      memberId: row.winnerPuuid ? localId(row.winnerPuuid) : null,
      puuid: row.winnerPuuid,
      value: row.value,
      games: row.games,
      raceJson: encodeStoredRace({
        race: row.race.map((e) => ({ memberId: localId(e.puuid) ?? `p:${e.puuid}`, value: e.value, games: e.games })),
        roster: rosterKey(row.roster),
        source: 'shared',
      }),
    }
    const old = existing.find((r) => r.kind === kind)
    if (old && old.memberId === data.memberId && old.puuid === data.puuid && old.value === data.value && old.games === data.games && old.raceJson === data.raceJson) continue
    await prisma.teamWeeklyAward.upsert({
      where: { teamId_kind_weekKey: { teamId: team.id, kind, weekKey: key } },
      create: { teamId: team.id, kind, weekKey: key, ...data },
      update: data,
    })
  }
}

// ── MVP rule changes ───────────────────────────────────────────────────────
// A stored week is never computed again (storeWeeks: update {}). When the MVP rule changes (MVP_RULE_VERSION), the
// MVP weeks stored under the older rule are deleted once, so the next read computes them again with the new rule
// (as far back as BACKFILL_WEEKS). The version this device applied lives in weekly-awards-rule.json (app data).

let ruleChecked: Promise<void> | null = null

function applyMvpRule(): Promise<void> {
  ruleChecked ??= (async () => {
    const file = join(app.getPath('userData'), 'weekly-awards-rule.json')
    let applied = 1
    try { applied = Number((JSON.parse(await readFile(file, 'utf-8')) as { mvpRule?: number }).mvpRule) || 1 } catch { /* never written: rule 1 */ }
    if (applied >= MVP_RULE_VERSION) return
    const { count } = await getPrisma().teamWeeklyAward.deleteMany({ where: { kind: 'mvp' } })
    console.log(`[awards] MVP rule ${MVP_RULE_VERSION}: ${count} stored MVP week(s) will be computed again`)
    // Not written: the purge runs again on the next start, never twice in this run (ruleChecked stays set).
    await mkdir(dirname(file), { recursive: true })
      .then(() => writeFile(file, JSON.stringify({ mvpRule: MVP_RULE_VERSION }), 'utf-8'))
      .catch((err) => console.warn('[awards] could not record the MVP rule:', errorText(err)))
  })().catch((err) => {
    ruleChecked = null // the purge itself failed: tried again on the next read
    console.warn('[awards] MVP rule update failed:', errorText(err))
  })
  return ruleChecked
}

// ── Sync ───────────────────────────────────────────────────────────────────

/** Reads a team's games and ranks from Riot and stores its completed weeks.
 *  One read per team at a time; never throws. */
export function syncTeam(teamId: string): Promise<void> {
  const running = syncing.get(teamId)
  if (running) return running
  lastAttempt.set(teamId, Date.now())
  // P1-3: the weekly awards are background work.
  const job = withRiotPriority('background', () => runSync(teamId))
    .catch((err) => console.warn('[awards] read failed for team', teamId, errorText(err)))
    .finally(() => syncing.delete(teamId))
  syncing.set(teamId, job)
  return job
}

async function runSync(teamId: string): Promise<void> {
  await applyMvpRule()
  const prisma = getPrisma()
  const team = await prisma.team.findUnique({ where: { id: teamId }, include: { members: true } })
  if (!team || team.isOpponent) return
  const started = Date.now()
  // 04/12: a group's team is computed with the group's roster (resolveRoster).
  const roster = await resolveRoster(team)
  rosters.set(teamId, roster)
  const pending = pendingWeeks(started, await storedWeeks(teamId, roster.key))
  // Games of the oldest week still needed, else of the current week.
  const from = weekRange(pending[0]?.key ?? weekKeyOf(started)).start
  let complete = roster.complete
  let readOk = true
  for (const m of roster.members) {
    try {
      await readGames(m, from, started)
    } catch (err) {
      if (err instanceof RiotAuthError) throw err
      complete = false
      readOk = false
      console.warn('[awards] game list failed for member', m.id, errorText(err))
    }
  }
  await readRanks(roster.members)
  // 06/12: the group's team session games (their stored match, no Riot call), for the MVP.
  if (roster.sessionGroup) {
    await readSessionGames(roster.sessionGroup, from)
      .catch((err) => console.warn('[awards] session games failed for team', teamId, errorText(err)))
  }
  if (roster.sharedGroup) {
    await shareWeeks(team, { ...roster, complete }, started)
      .catch((err) => console.warn('[awards] shared awards failed for team', teamId, errorText(err)))
    await publishLiveRaces(roster, Date.now(), readOk)
      .catch((err) => console.warn('[awards] live race failed for team', teamId, errorText(err)))
  }
  if (complete) {
    // The group's results just stored count as stored: only the weeks still missing are computed here.
    const stored = await storedWeeks(teamId, roster.key)
    await storeWeeks(teamId, roster, pending.filter((w) => w.finalizable && !stored.has(w.key)).map((w) => w.key))
  }
  lastSync.set(teamId, Date.now())
}

async function syncAllTeams(): Promise<void> {
  const prisma = getPrisma()
  const user = await prisma.user.findFirst({ where: { isActive: true } })
  if (!user) return
  const teams = await prisma.team.findMany({ where: { userId: user.id, isOpponent: false }, select: { id: true } })
  for (const t of teams) await syncTeam(t.id)
}

let scheduled = false

/**
 * 06/12: a team session game was just uploaded (teamMatchUpload): the teams of that group are read again now, so the
 * live race the group sees includes it. Never throws.
 */
export function refreshAwardsAfterTeamGame(): void {
  void (async () => {
    const prisma = getPrisma()
    const user = await prisma.user.findFirst({ where: { isActive: true } })
    if (!user) return
    const teams = await prisma.team.findMany({ where: { userId: user.id, isOpponent: false, groupId: { not: null } }, select: { id: true } })
    for (const t of teams) {
      lastSync.delete(t.id)
      await syncTeam(t.id)
    }
  })().catch((err) => console.warn('[awards] read after a team game failed:', errorText(err)))
}

/** Background reads: two minutes after start, then every 30 min (index.ts). */
export function startWeeklyAwards(): void {
  if (scheduled) return
  scheduled = true
  const run = () => { syncAllTeams().catch((err) => console.warn('[awards] background read failed:', errorText(err))) }
  setTimeout(run, START_DELAY_MS)
  setInterval(run, SYNC_INTERVAL_MS)
}

// ── team:weekly-awards ─────────────────────────────────────────────────────

/** What the roster cards show for a team (see weeklyAwardsCore.ts). */
export async function getWeeklyAwards(teamId: string): Promise<WeeklyAwards> {
  const prisma = getPrisma()
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { isOpponent: true } })
  if (!team) throw new Error('Team not found')
  const now = Date.now()
  const stale = now - (lastSync.get(teamId) ?? 0) > FRESH_MS
  if (!team.isOpponent && (syncing.has(teamId) || (stale && now - (lastAttempt.get(teamId) ?? 0) > RETRY_MS))) {
    let timer: ReturnType<typeof setTimeout> | undefined
    await Promise.race([syncTeam(teamId), new Promise<void>((resolve) => { timer = setTimeout(resolve, READ_WAIT_MS) })])
    clearTimeout(timer)
  }
  return computeAwards(teamId)
}

async function computeAwards(teamId: string): Promise<WeeklyAwards> {
  await applyMvpRule()
  const prisma = getPrisma()
  const now = Date.now()
  const team = await prisma.team.findUnique({ where: { id: teamId }, include: { members: true } })
  if (!team) throw new Error('Team not found')
  const roster: RosterRef[] = team.members.map((m) => ({ id: m.id, puuid: m.puuid }))
  if (team.isOpponent) return buildWeeklyAwards({ now, roster, history: [], race: { mvp: [], grinder: [] } })
  // 04/12: the roster of the last read (a group's), with the group's rank readings; this PC's team before any read.
  const last = rosters.get(teamId)
  const players = last?.members ?? roster.filter((m): m is { id: string; puuid: string } => !!m.puuid)
  const shared = last?.sharedGroup ? groupReadings.get(last.sharedGroup) : undefined
  const sessionGroup = last?.sessionGroup ?? null

  const rows = await prisma.teamWeeklyAward.findMany({ where: { teamId } })
  const history: WeekResult[] = rows
    .filter((r) => (AWARD_KINDS as readonly string[]).includes(r.kind))
    .map((r) => ({ kind: r.kind as AwardKind, weekKey: r.weekKey, memberId: r.memberId, puuid: r.puuid, value: r.value, games: r.games, race: decodeStoredRace(r.raceJson).race }))

  // Last week, until its result is stored (grace period, Riot not read yet):
  // computed from what is in the database.
  const currentKey = weekKeyOf(now)
  const lastKey = shiftWeekKey(currentKey, -1)
  const missing = AWARD_KINDS.filter((kind) => !history.some((r) => r.kind === kind && r.weekKey === lastKey))
  // 06/12: the group's live race (group_live_awards) when there is one, the same in every Lobby; else this PC's own.
  const live = last?.sharedGroup ? await liveRacesOf(last.sharedGroup, [currentKey, lastKey], now) : new Map<string, LiveRaceRow>()
  const liveRow = (key: string) => {
    const row = liveRaceOf([...live.values()], key, MVP_RULE_VERSION)
    return row ? liveRaceByMember(row, players) : null
  }
  if (missing.length > 0) {
    const week = weekRange(lastKey)
    const races = liveRow(lastKey) ?? await weekRaces(players, week.start, week.end, shared, sessionScores(sessionGroup, players, week.start, week.end))
    for (const kind of missing) history.push(weekResultOf(kind, lastKey, races[kind], players))
  }
  const current = weekRange(currentKey)
  const race = liveRow(currentKey) ?? await weekRaces(players, current.start, current.end, shared, sessionScores(sessionGroup, players, current.start, current.end))
  return buildWeeklyAwards({ now, roster, history, race })
}
