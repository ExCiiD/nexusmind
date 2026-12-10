/**
 * Lot 13 · Stats collectives on the desktop (01/12, docs/contracts/lot13-stats-collectives.md): one call for a source
 * and a period, from the shared loader (src/lib/collectiveStatsData.ts). Same access as team:compute-synergy-stats /
 * compute-custom-stats: the local team's members (puuids resolved and saved like there), the flex id lists by date,
 * match bodies from MatchCache first (getMatchesBulkCached), the imported games (local plus the group's). Progress on
 * `team:collective-progress` { teamId, done, total }.
 */
import { z } from 'zod'
import { validatedHandle, id as idSchema } from './validate'
import { getPrisma } from '../database'
import { getAccountByRiotId, getMatchIdsPage } from '../riotClient'
import { getMatchesBulkCached, customGamesOf } from './team.ipc'
import { inBackground } from '../riotPriority'
import { loadCollectiveStats, loadSessionsReview, readSessionSheetGames, rereadLocalSummaries, type CollectiveRosterMember, type CollectiveStatsDeps } from '../../../src/lib/collectiveStatsData'
import { currentReference } from '../../../src/lib/rankReference'
import { getSupabase, isCloudConfigured } from '../cloud/supabase'
import { listGuests } from '../../../src/lib/tryoutsCore'
import { riotIdKey } from '../../../src/lib/rosterLinkCore'
import { attachLinkedAccounts } from '../../../src/lib/linkedAccountsCore'
import { groupLinkedAccounts } from '../cloud/linkedAccounts'
import { flexTimeline, teamGameTimelineLocal } from '../cloud/analyst'
import { registerCancellableWorkHandlers, runCancellable } from '../cancellableWork'
import { guardDeps } from '../../../src/lib/cancellable'

/** Id list pages per account (100 ids each): the whole period, never fewer games than the 100 the page read before. */
const LIST_PAGES = 10

const optsSchema = z.object({
  source: z.enum(['all', 'flex', 'scrim', 'tournament']),
  period: z.enum(['7d', '30d', 'split', 'season']),
  minTogether: z.number().int().min(2).max(5).optional(),
  refresh: z.boolean().optional(),
  // v2 (10/12): the page's shared filters (collectiveStatsCore.CollectiveStatsOptions).
  unplanned: z.boolean().optional(),
  roles: z.record(z.string().max(64), z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])).optional(),
  excluded: z.array(z.string().max(64)).max(50).optional(),
}).strict()

async function rosterOf(teamId: string): Promise<{ roster: CollectiveRosterMember[]; team: { id: string; groupId: string | null; isOpponent: boolean } }> {
  const prisma = getPrisma()
  const team = await prisma.team.findUnique({ where: { id: teamId }, include: { members: true } })
  if (!team) throw new Error('Team not found')
  // The group's guests: their local member carries the guest's puuid or Riot ID (GroupTeamGate sync), flagged guestId.
  const guests = team.groupId && isCloudConfigured() ? await listGuests(getSupabase(), team.groupId).catch(() => []) : []
  const guestByPuuid = new Map(guests.filter((g) => g.puuid && !g.mergedUserId).map((g) => [g.puuid as string, g.id]))
  const guestByRiotId = new Map(guests.filter((g) => !g.mergedUserId).map((g) => [riotIdKey(g.gameName, g.tagLine), g.id]))
  const linked = await localLinkedAccounts()
  const roster = await Promise.all(team.members.map(async (m) => {
    let puuid = m.puuid
    if (!puuid && m.ign && m.tagLine && m.region) {
      try {
        const acct = await getAccountByRiotId(m.ign, m.tagLine, m.region)
        if (acct?.puuid) {
          puuid = acct.puuid
          await prisma.teamMember.update({ where: { id: m.id }, data: { puuid } })
        }
      } catch { /* this member's flex games are left out, as in compute-synergy-stats */ }
    }
    const guestId = (puuid && guestByPuuid.get(puuid)) || guestByRiotId.get(riotIdKey(m.ign, m.tagLine)) || null
    return {
      id: m.id, displayName: m.displayName, ign: m.ign ?? null, tagLine: m.tagLine ?? null, role: m.role ?? '', puuid: puuid ?? null, region: m.region ?? null, guestId,
      accounts: linkedAccountsOf(linked, { puuid, ign: m.ign, tagLine: m.tagLine }),
    }
  }))
  // 02/12: every member's VERIFIED linked accounts, published by their own app (one member = one player).
  return { roster: attachLinkedAccounts(roster, await groupLinkedAccounts(team.groupId)), team }
}

/**
 * 02/12: the Riot accounts linked on THIS PC (the signed-in player's main and secondary accounts). Only this PC knows
 * them (nothing publishes them to the group), so they complete the signed-in player's own row; every other member is
 * matched on what the group knows (puuid, Riot ID, game name).
 */
async function localLinkedAccounts(): Promise<Array<{ puuid: string; gameName: string; tagLine: string }>> {
  try {
    const [accounts, users] = await Promise.all([
      getPrisma().account.findMany({ select: { puuid: true, gameName: true, tagLine: true } }),
      getPrisma().user.findMany({ select: { puuid: true, summonerName: true, tagLine: true } }),
    ])
    return [...accounts, ...users.map((u) => ({ puuid: u.puuid, gameName: u.summonerName, tagLine: u.tagLine }))]
  } catch { return [] }
}

/** The linked accounts of one roster row: all of them when the row is one of them (by puuid or Riot ID), else none. */
export function linkedAccountsOf(
  linked: ReadonlyArray<{ puuid: string; gameName: string; tagLine: string }>,
  row: { puuid?: string | null; ign?: string | null; tagLine?: string | null },
): Array<{ puuid: string; gameName: string; tagLine: string }> {
  const key = riotIdKey(row.ign, row.tagLine)
  const mine = linked.some((a) => (row.puuid && a.puuid === row.puuid) || (key && riotIdKey(a.gameName, a.tagLine) === key))
  return mine ? [...linked] : []
}

/**
 * The desktop's access for the shared collective loader (03/12: taken out of the handler, unchanged, so the Suivi
 * équipe curves read the same games). One roster read per call, shared by the roster and the imported games.
 */
export function collectiveDeps(teamId: string, onProgress?: (done: number, total: number) => void): CollectiveStatsDeps & { team: () => Promise<{ id: string; groupId: string | null }> } {
  let read: ReturnType<typeof rosterOf> | null = null
  const once = () => (read ??= rosterOf(teamId))
  return {
    team: async () => (await once()).team,
    roster: async () => (await once()).roster,
    listFlexIds: async (puuid, region, sinceSec) => {
      const out: string[] = []
      for (let page = 0; page < LIST_PAGES; page++) {
        const ids = await getMatchIdsPage(puuid, region, 440, sinceSec, page * 100, 100)
        out.push(...ids)
        if (ids.length < 100) break
      }
      return out
    },
    bodies: async (byRegion) => {
      const out = new Map<string, unknown>()
      await Promise.all([...byRegion].map(async ([region, ids]) => {
        for (const [id, body] of await getMatchesBulkCached(ids, region)) out.set(id, body)
      }))
      return out
    },
    customs: async () => {
      return (await customGamesOf((await once()).team)).map((g: any) => ({
        gameType: g.gameType, durationSec: g.durationSec, participantsJson: g.participantsJson, gameDate: g.gameDate ?? null,
        id: g.id, sessionId: g.sessionId ?? null, sourceFile: g.sourceFile ?? null,
      }))
    },
    // v2 (10/12): a flex game's timeline, local cache first, else Riot in the background (kept for the other screens).
    timeline: (matchId) => flexTimeline(matchId),
    reference: () => currentReference(),
    // 02/12: the session sheets of the local team's group (none for a team without group).
    sessions: async (fromMs) => {
      const { team } = await once()
      return team.groupId && isCloudConfigured() ? readSessionSheetGames(getSupabase(), team.groupId, fromMs) : { games: [], members: [], sessions: [] }
    },
    onProgress,
  }
}

export function registerCollectiveStatsHandlers(): void {
  validatedHandle('team:compute-collective-stats', z.tuple([idSchema, optsSchema]), inBackground(async (e, teamId: string, opts: z.infer<typeof optsSchema>) => {
    const sender = e.sender
    // 10/12: « Annuler » (work:cancel 'collective:<teamId>') or a new « Actualiser » stops this run at its next read.
    return runCancellable(`collective:${teamId}`, (signal) => loadCollectiveStats(teamId, opts, guardDeps(collectiveDeps(teamId, (done, total) => {
      try { sender.send('team:collective-progress', { teamId, done, total }) } catch { /* window closed */ }
    }), signal)))
  }))
  registerCancellableWorkHandlers()

  // « Bilan des sessions » (02/12, docs/contracts/bilan-sessions.md): every team session sheet of the group, from the
  // database only (team_session_games under RLS: any member of the group), no Riot call. 05/12: the summaries that lack
  // the fights (written before beta.37) are extracted again from this PC's raw timelines, then written for the group.
  validatedHandle('team:compute-sessions-review', z.tuple([idSchema, reviewOptsSchema]), async (e, groupId: string, opts: z.infer<typeof reviewOptsSchema>) => {
    if (!isCloudConfigured()) throw new Error('CLOUD_NOT_CONFIGURED')
    const sender = e.sender
    return runCancellable(`review:${groupId}`, (signal) => loadSessionsReview(groupId, opts, guardDeps({
      read: async (onProgress: (done: number, total: number) => void) => rereadLocalSummaries(await readSessionSheetGames(getSupabase(), groupId, 0, onProgress), teamGameTimelineLocal, onProgress),
      onProgress: (done: number, total: number) => { try { sender.send('team:sessions-review-progress', { groupId, done, total }) } catch { /* window closed */ } },
    }, signal)))
  })
}

const reviewOptsSchema = z.object({
  source: z.enum(['all', 'flex', 'scrim', 'tournament']),
  period: z.enum(['all', '30d', 'split']),
  refresh: z.boolean().optional(),
  // v2 (10/12): Stats collectives' shared filters (sessionsReviewCore.SessionsReviewOptions).
  unplanned: z.boolean().optional(),
  minTogether: z.number().int().min(1).max(5).optional(),
  roles: z.record(z.string().max(80), z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])).optional(),
  excluded: z.array(z.string().max(80)).max(50).optional(),
}).strict()
