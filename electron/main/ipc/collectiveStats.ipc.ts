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
import { loadCollectiveStats, loadSessionsReview, readSessionSheetGames, type CollectiveRosterMember } from '../../../src/lib/collectiveStatsData'
import { currentReference } from '../../../src/lib/rankReference'
import { getSupabase, isCloudConfigured } from '../cloud/supabase'
import { listGuests } from '../../../src/lib/tryoutsCore'
import { riotIdKey } from '../../../src/lib/rosterLinkCore'

/** Id list pages per account (100 ids each): the whole period, never fewer games than the 100 the page read before. */
const LIST_PAGES = 10

const optsSchema = z.object({
  source: z.enum(['all', 'flex', 'scrim', 'tournament']),
  period: z.enum(['7d', '30d', 'split']),
  minTogether: z.number().int().min(2).max(5).optional(),
  refresh: z.boolean().optional(),
}).strict()

async function rosterOf(teamId: string): Promise<{ roster: CollectiveRosterMember[]; team: { id: string; groupId: string | null; isOpponent: boolean } }> {
  const prisma = getPrisma()
  const team = await prisma.team.findUnique({ where: { id: teamId }, include: { members: true } })
  if (!team) throw new Error('Team not found')
  // The group's guests: their local member carries the guest's puuid or Riot ID (GroupTeamGate sync), flagged guestId.
  const guests = team.groupId && isCloudConfigured() ? await listGuests(getSupabase(), team.groupId).catch(() => []) : []
  const guestByPuuid = new Map(guests.filter((g) => g.puuid && !g.mergedUserId).map((g) => [g.puuid as string, g.id]))
  const guestByRiotId = new Map(guests.filter((g) => !g.mergedUserId).map((g) => [riotIdKey(g.gameName, g.tagLine), g.id]))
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
    return { id: m.id, displayName: m.displayName, ign: m.ign ?? null, role: m.role ?? '', puuid: puuid ?? null, region: m.region ?? null, guestId }
  }))
  return { roster, team }
}

export function registerCollectiveStatsHandlers(): void {
  validatedHandle('team:compute-collective-stats', z.tuple([idSchema, optsSchema]), inBackground(async (e, teamId: string, opts: z.infer<typeof optsSchema>) => {
    const sender = e.sender
    // One roster read per call, shared by the roster and the imported games (run in parallel by the loader).
    let read: ReturnType<typeof rosterOf> | null = null
    const once = () => (read ??= rosterOf(teamId))
    return loadCollectiveStats(teamId, opts, {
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
        return (await customGamesOf((await once()).team)).map((g: any) => ({ gameType: g.gameType, durationSec: g.durationSec, participantsJson: g.participantsJson, gameDate: g.gameDate ?? null }))
      },
      reference: () => currentReference(),
      // 02/12: the session sheets of the local team's group (none for a team without group).
      sessions: async (fromMs) => {
        const { team } = await once()
        return team.groupId && isCloudConfigured() ? readSessionSheetGames(getSupabase(), team.groupId, fromMs) : { games: [], members: [], sessions: [] }
      },
      onProgress: (done, total) => { try { sender.send('team:collective-progress', { teamId, done, total }) } catch { /* window closed */ } },
    })
  }))

  // « Bilan des sessions » (02/12, docs/contracts/bilan-sessions.md): every team session sheet of the group, from the
  // database only (team_session_games under RLS: any member of the group), no Riot call.
  validatedHandle('team:compute-sessions-review', z.tuple([idSchema, reviewOptsSchema]), async (e, groupId: string, opts: z.infer<typeof reviewOptsSchema>) => {
    if (!isCloudConfigured()) throw new Error('CLOUD_NOT_CONFIGURED')
    const sender = e.sender
    return loadSessionsReview(groupId, opts, {
      read: (onProgress) => readSessionSheetGames(getSupabase(), groupId, 0, onProgress),
      onProgress: (done, total) => { try { sender.send('team:sessions-review-progress', { groupId, done, total }) } catch { /* window closed */ } },
    })
  })
}

const reviewOptsSchema = z.object({
  source: z.enum(['all', 'flex', 'scrim', 'tournament']),
  period: z.enum(['all', '30d', 'split']),
  refresh: z.boolean().optional(),
}).strict()
