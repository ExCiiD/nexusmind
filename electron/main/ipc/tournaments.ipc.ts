/**
 * Lot 26 (04/12/2026): tournaments and trophy rooms (src/lib/tournaments.ts). The rights are checked server side (the
 * RPCs of 20261204170000_tournaments.sql); these handlers validate the shapes, then call the shared core
 * (src/lib/tournamentsCore.ts), the same calls as the web.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, requireSessionUserId } from '../cloud/supabase'
import * as core from '../../../src/lib/tournamentsCore'
import { bracketProxyGet, isBracketPath, isBracketRange } from '../../../src/lib/bracketImportCore'
import { getAccessToken } from '../cloud/supabase'

/** The Worker that also serves the bracket import's read-only route (cloudflare/riot-proxy, /bracket/...). */
const PROXY_URL = ((import.meta.env.MAIN_VITE_RIOT_PROXY_URL as string | undefined) ?? '').trim().replace(/\/+$/, '')

const uuid = z.string().uuid()
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const logoPath = z.string().regex(/^[0-9a-f-]{36}\/tournaments\/[0-9a-f-]{36}\.(webp|png|jpg)$/).nullable().optional()
const bo = z.enum(['bo1', 'bo3', 'bo5'])
const name = z.string().trim().min(1).max(80)

const seriesInput = z.object({ name, color, logoPath })
const tournamentInput = z.object({
  seriesId: uuid.nullable().optional(), name: name.nullable().optional(), color: color.nullable().optional(), logoPath,
  // Tournois v2: a draft has no format; the team count (odd allowed) gives the bracket; one format per phase.
  kind: z.enum(['regular', 'oneshot']), format: z.enum(['single_elim', 'double_elim', 'pools_single', 'pools_double', 'league']).nullable().optional(),
  bracketSize: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(16), z.literal(32), z.literal(64), z.literal(128)]).nullable().optional(),
  teamCount: z.number().int().min(2).max(128).nullable().optional(),
  boByPhase: z.object({ pool: bo, bracket: bo, semi: bo, final: bo, grand_final: bo, third_place: bo }).partial().strict().nullable().optional(),
  importSource: z.object({
    provider: z.enum(['toornament', 'leamateur', 'other']), url: z.string().max(300).regex(/^https:\/\/\S+$/).nullable().optional(),
    externalId: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).nullable().optional(),
  }).strict().nullable().optional(),
  grandFinalReset: z.boolean().optional(), thirdPlaceMatch: z.boolean().optional(), startsOn: day, endsOn: day,
  gamesPerWeek: z.number().int().min(1).max(7).nullable().optional(), defaultBo: bo.optional(),
  reminderWeekday: z.number().int().min(1).max(7).nullable().optional(), reminderHour: z.number().int().min(0).max(23).nullable().optional(),
  status: z.enum(['planned', 'ongoing', 'cancelled']).optional(),
})
const teamInput = z.object({
  name, opponentKey: z.string().trim().max(80).nullable().optional(), opggUrl: z.string().trim().max(1000).nullable().optional(),
  players: z.array(z.object({ riotId: z.string().trim().regex(/^[^#]{1,32}#[^#]{1,8}$/), role: z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'SUB']) })).max(10),
  poolName: z.string().trim().max(40).nullable().optional(), seed: z.number().int().min(1).max(512).nullable().optional(),
})
const stage = z.union([
  z.object({ phase: z.literal('pool'), pool: z.string().trim().max(40).nullable().optional() }),
  z.object({ phase: z.enum(['single', 'upper', 'lower']), roundFromEnd: z.number().int().min(0).max(12) }),
  z.object({ phase: z.literal('third_place') }),
  z.object({ phase: z.literal('grand_final'), fromLower: z.boolean(), reset: z.boolean() }),
])
const when = z.string().datetime({ offset: true }).nullable().optional()
const matchInput = z.object({ calendarEventId: uuid.nullable().optional(), stage: stage.nullable().optional(), opponentTeamId: uuid.nullable().optional(), bo: bo.optional(), playedAt: when })
const otherMatchInput = z.object({
  stage: stage.nullable().optional(), teamAId: uuid.nullable().optional(), teamBId: uuid.nullable().optional(),
  scoreA: z.number().int().min(0).max(3).nullable().optional(), scoreB: z.number().int().min(0).max(3).nullable().optional(), playedAt: when,
})
const result = z.enum(['win', 'loss', 'forfeit_win', 'forfeit_loss']).nullable()
const logoImage = z.object({
  bytes: z.instanceof(Uint8Array).refine((b) => b.byteLength > 0 && b.byteLength <= core.TOURNAMENT_LOGO_MAX_BYTES, 'logo too large'),
  contentType: z.enum(['image/webp', 'image/png', 'image/jpeg']),
})
const score = z.number().int().min(0).max(3).nullable().optional()
const place = z.number().int().min(1).max(512)

export function registerTournamentsHandlers(): void {
  const sb = () => getSupabase()
  validatedHandle('tournaments:list', z.tuple([uuid]), (_e, groupId) => core.listTournaments(sb(), groupId))
  validatedHandle('tournaments:save-series', z.tuple([uuid, uuid.nullable(), seriesInput]), (_e, g, id, input) => core.saveSeries(sb(), g, id, input))
  validatedHandle('tournaments:delete-series', z.tuple([uuid]), (_e, id) => core.deleteSeries(sb(), id))
  validatedHandle('tournaments:upload-logo', z.tuple([uuid, logoImage]), (_e, g, image) => core.uploadTournamentLogo(sb(), g, image))
  validatedHandle('tournaments:save', z.tuple([uuid, uuid.nullable(), tournamentInput]), (_e, g, id, input) => core.saveTournament(sb(), g, id, input))
  validatedHandle('tournaments:server-v2', z.tuple([]), () => core.hasTournamentsV2(sb()))
  validatedHandle('tournaments:delete', z.tuple([uuid]), (_e, id) => core.deleteTournament(sb(), id))
  validatedHandle('tournaments:set-reminder', z.tuple([uuid, z.number().int().min(1).max(7), z.number().int().min(0).max(23)]),
    (_e, id, weekday, hour) => core.setReminder(sb(), id, weekday, hour))
  validatedHandle('tournaments:save-team', z.tuple([uuid, uuid.nullable(), teamInput]), (_e, t, id, input) => core.saveTeam(sb(), t, id, input))
  validatedHandle('tournaments:delete-team', z.tuple([uuid]), (_e, id) => core.deleteTeam(sb(), id))
  validatedHandle('tournaments:save-match', z.tuple([uuid, uuid.nullable(), matchInput]), (_e, t, id, input) => core.saveMatch(sb(), t, id, input))
  validatedHandle('tournaments:delete-match', z.tuple([uuid]), (_e, id) => core.deleteMatch(sb(), id))
  validatedHandle('tournaments:save-other-match', z.tuple([uuid, uuid.nullable(), otherMatchInput]), (_e, t, id, input) => core.saveOtherMatch(sb(), t, id, input))
  validatedHandle('tournaments:delete-other-match', z.tuple([uuid]), (_e, id) => core.deleteOtherMatch(sb(), id))
  validatedHandle('tournaments:set-result', z.tuple([uuid, result, score, score]), (_e, id, r, ours, theirs) => core.setResult(sb(), id, r, ours, theirs))
  validatedHandle('tournaments:compute-result', z.tuple([uuid]), (_e, id) => core.computeResult(sb(), id))
  validatedHandle('tournaments:skip-week', z.tuple([uuid, day.nullable().optional()]), (_e, id, week) => core.skipWeek(sb(), id, week))
  validatedHandle('tournaments:finish', z.tuple([uuid, place, place.nullable().optional()]), (_e, id, from, to) => core.finishTournament(sb(), id, from, to))
  // Tournois v2 phase 2: the bracket import, read only (docs/notes/IMPORT_BRACKET_05-12.md).
  validatedHandle('tournaments:import-get', z.tuple([z.string().max(120).refine(isBracketPath), z.string().max(40).refine(isBracketRange).nullable().optional()]),
    async (_e, path, range) => bracketProxyGet(PROXY_URL, await getAccessToken(), path, range))
  validatedHandle('trophies:of', z.tuple([uuid]), (_e, userId) => core.trophiesOf(sb(), userId))
  validatedHandle('trophies:set-public', z.tuple([z.boolean()]), (_e, isPublic) => core.setTrophiesPublic(sb(), isPublic))
  validatedHandle('trophies:get-public', z.tuple([]), async () => core.getTrophiesPublic(sb(), await requireSessionUserId()))
}
