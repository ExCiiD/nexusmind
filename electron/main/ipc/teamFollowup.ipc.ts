/**
 * Coaching › Suivi équipe (Lot 19, 03/12/2026): points, notes, tracked KPIs, resources, weekly follow-up and session
 * agendas. The rights are checked server side (RLS and the RPC of 20261203100000_team_followup.sql): these handlers
 * only validate the shapes, then call the shared core (src/lib/teamFollowupCore.ts), the same calls as the web.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, requireSessionUserId } from '../cloud/supabase'
import * as core from '../../../src/lib/teamFollowupCore'
import { FOLLOWUP_LIMITS as L } from '../../../src/lib/teamFollowup'
import { loadKpiSeries } from '../../../src/lib/collectiveStatsData'
import { collectiveDeps } from './collectiveStats.ipc'
import { inBackground } from '../riotPriority'
import { id as localId } from './validate'

const uuid = z.string().uuid()
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const status = z.enum(['todo', 'in_progress', 'reached', 'dropped'])
const kpiKey = z.string().regex(core.KPI_KEY_RE)
const rating = z.number().int().min(1).max(5)
const word = z.string().max(L.weeklyWord).nullable().optional()
const url = z.string().trim().min(8).max(L.resourceUrl).regex(/^https?:\/\//i)
const duration = z.number().int().min(1).max(L.agendaDurationMin).nullable().optional()
const label = z.string().max(L.agendaLabel).nullable().optional()

const pointInput = z.object({
  title: z.string().trim().min(1).max(L.pointTitle),
  status: status.optional(),
  dueOn: dateOnly.nullable().optional(),
  kpiKey: kpiKey.nullable().optional(),
}).strict()
const pointPatch = pointInput.partial().strict()

const noteInput = z.object({
  body: z.string().trim().min(1).max(L.noteBody),
  pointId: uuid.nullable().optional(),
  staffOnly: z.boolean().optional(),
}).strict()
const notePatch = noteInput.partial().strict()

const kpiInput = z.object({
  kpiKey,
  source: z.enum(['collective', 'sheet']),
  target: z.number().finite().nullable().optional(),
  pinnedOn: dateOnly.optional(),
}).strict()
const kpiPatch = z.object({ target: z.number().finite().nullable().optional(), pinnedOn: dateOnly.optional() }).strict()

const resourceInput = z.object({
  url,
  title: z.string().trim().min(1).max(L.resourceTitle),
  durationMin: z.number().int().min(1).max(L.resourceDurationMin).nullable().optional(),
  noteId: uuid.nullable().optional(),
  pointId: uuid.nullable().optional(),
}).strict()
const resourcePatch = resourceInput.partial().strict()

const coachWeek = z.union([
  z.object({ skipped: z.literal(true) }).strict(),
  z.object({ rating, word }).strict(),
])
const playerWeek = z.object({ rating, word }).strict()

const agendaItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('vod'), vodSessionId: uuid, vodAtSec: z.number().int().min(0).max(86_400), label, durationMin: duration }).strict(),
  z.object({ kind: z.literal('point'), pointId: uuid, label, durationMin: duration }).strict(),
  z.object({ kind: z.literal('resource'), resourceId: uuid, label, durationMin: duration, watchBefore: z.boolean().optional() }).strict(),
  z.object({ kind: z.literal('note'), noteId: uuid, label, durationMin: duration }).strict(),
  z.object({ kind: z.literal('text'), label: z.string().trim().min(1).max(L.agendaLabel), durationMin: duration }).strict(),
])
const agendaSave = z.object({ visibleToPlayers: z.boolean(), items: z.array(agendaItem).max(L.agendaItems) }).strict()

export function registerTeamFollowupHandlers() {
  validatedHandle('followup:access', z.tuple([uuid]), async (_e, groupId) => core.getAccess(getSupabase(), groupId, await requireSessionUserId()))
  validatedHandle('followup:overview', z.tuple([uuid]), (_e, groupId) => core.getOverview(getSupabase(), groupId))

  validatedHandle('followup:point-create', z.tuple([uuid, pointInput]), (_e, groupId, input) => core.createPoint(getSupabase(), groupId, input))
  validatedHandle('followup:point-update', z.tuple([uuid, pointPatch]), (_e, id, patch) => core.updatePoint(getSupabase(), id, patch))
  validatedHandle('followup:point-delete', z.tuple([uuid]), (_e, id) => core.deletePoint(getSupabase(), id))

  validatedHandle('followup:note-create', z.tuple([uuid, noteInput]), (_e, groupId, input) => core.createNote(getSupabase(), groupId, input))
  validatedHandle('followup:note-update', z.tuple([uuid, notePatch]), (_e, id, patch) => core.updateNote(getSupabase(), id, patch))
  validatedHandle('followup:note-delete', z.tuple([uuid]), (_e, id) => core.deleteNote(getSupabase(), id))

  validatedHandle('followup:kpi-add', z.tuple([uuid, kpiInput]), (_e, groupId, input) => core.addKpi(getSupabase(), groupId, input))
  validatedHandle('followup:kpi-update', z.tuple([uuid, kpiPatch]), (_e, id, patch) => core.updateKpi(getSupabase(), id, patch))
  validatedHandle('followup:kpi-remove', z.tuple([uuid]), (_e, id) => core.removeKpi(getSupabase(), id))

  validatedHandle('followup:resource-add', z.tuple([uuid, resourceInput]), (_e, groupId, input) => core.addResource(getSupabase(), groupId, input))
  validatedHandle('followup:resource-update', z.tuple([uuid, resourcePatch]), (_e, id, patch) => core.updateResource(getSupabase(), id, patch))
  validatedHandle('followup:resource-delete', z.tuple([uuid]), (_e, id) => core.deleteResource(getSupabase(), id))
  validatedHandle('followup:resource-seen', z.tuple([uuid, z.boolean()]),
    async (_e, id, seen) => core.markResourceSeen(getSupabase(), id, await requireSessionUserId(), seen))

  validatedHandle('followup:weeks', z.tuple([uuid, z.number().int().min(1).max(26).optional()]),
    async (_e, groupId, weeks) => core.getWeeks(getSupabase(), groupId, await requireSessionUserId(), weeks))
  validatedHandle('followup:week-set-coach', z.tuple([uuid, dateOnly, coachWeek]),
    (_e, groupId, weekStart, input) => core.setCoachWeek(getSupabase(), groupId, weekStart, input))
  validatedHandle('followup:week-clear-coach', z.tuple([uuid, dateOnly]), (_e, groupId, weekStart) => core.clearCoachWeek(getSupabase(), groupId, weekStart))
  validatedHandle('followup:week-set-mine', z.tuple([uuid, dateOnly, playerWeek]),
    async (_e, groupId, weekStart, input) => core.setMyWeek(getSupabase(), groupId, await requireSessionUserId(), weekStart, input))
  validatedHandle('followup:week-clear-mine', z.tuple([uuid, dateOnly]),
    async (_e, groupId, weekStart) => core.clearMyWeek(getSupabase(), groupId, await requireSessionUserId(), weekStart))

  validatedHandle('followup:agendas', z.tuple([uuid, z.array(uuid).max(100)]), (_e, groupId, eventIds) => core.listAgendas(getSupabase(), groupId, eventIds))
  validatedHandle('followup:agenda-get', z.tuple([uuid]), (_e, eventId) => core.getAgenda(getSupabase(), eventId))
  validatedHandle('followup:agenda-save', z.tuple([uuid, agendaSave]), (_e, eventId, input) => core.saveAgenda(getSupabase(), eventId, input))
  validatedHandle('followup:agenda-set-visible', z.tuple([uuid, z.boolean()]), (_e, id, visible) => core.setAgendaVisible(getSupabase(), id, visible))
  validatedHandle('followup:agenda-delete', z.tuple([uuid]), (_e, id) => core.deleteAgenda(getSupabase(), id))
  validatedHandle('followup:agenda-opened', z.tuple([uuid]),
    async (_e, id) => core.markAgendaOpened(getSupabase(), id, await requireSessionUserId()))

  validatedHandle('followup:sessions', z.tuple([uuid]), (_e, groupId) => core.listSessions(getSupabase(), groupId))
  validatedHandle('followup:attendance', z.tuple([uuid, uuid]), (_e, groupId, eventId) => core.getAttendance(getSupabase(), groupId, eventId))
  validatedHandle('followup:agenda-open-rates', z.tuple([uuid, z.number().int().min(1).max(26).optional()]),
    (_e, groupId, weeks) => core.getAgendaOpenRates(getSupabase(), groupId, weeks))
  // The tracked KPIs' weekly curves: the Stats collectives games of the LOCAL team `teamId`, which must be the group's.
  validatedHandle('followup:kpi-series',
    z.tuple([uuid, localId, z.object({
      weeks: z.number().int().min(1).max(26).optional(), refresh: z.boolean().optional(),
      // 10/12: the Stats collectives shared filters (collectiveFilterStore.CollectiveFilters).
      filters: z.object({
        minTogether: z.number().int().min(2).max(5), unplanned: z.boolean(),
        roles: z.record(z.string().max(64), z.enum(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])),
        excluded: z.array(z.string().max(64)).max(50),
      }).strict().optional(),
    }).strict().optional()]),
    inBackground(async (_e, groupId: string, teamId: string, opts?: { weeks?: number; refresh?: boolean; filters?: { minTogether: number; unplanned: boolean; roles: Record<string, string>; excluded: string[] } }) => {
      const deps = collectiveDeps(teamId)
      if ((await deps.team()).groupId !== groupId) throw new Error('INVALID')
      const [kpis, me] = await Promise.all([core.trackedKpiRefs(getSupabase(), groupId), requireSessionUserId()])
      return loadKpiSeries(teamId, kpis, deps, { weeks: opts?.weeks, refresh: opts?.refresh, myUserId: me })
    }))
  validatedHandle('followup:vod-moments', z.tuple([uuid]), (_e, groupId) => core.listVodMoments(getSupabase(), groupId))
}
