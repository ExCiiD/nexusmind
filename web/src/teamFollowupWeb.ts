import { sb, currentUserId } from './supabase'
import * as core from '@/lib/teamFollowupCore'
import type { TeamFollowupApi } from '@/lib/teamFollowup'
import { computeFollowupKpiSeriesWeb } from './teamStatsWeb'

/**
 * Coaching › Suivi équipe on the web (Lot 19, 03/12/2026): the same core as the desktop
 * (electron/main/ipc/teamFollowup.ipc.ts). Spread into the web's window.api (web/src/api.ts).
 */
export const teamFollowupWebApi: TeamFollowupApi = {
  followupAccess: async (groupId) => core.getAccess(sb, groupId, await currentUserId()),
  followupOverview: (groupId) => core.getOverview(sb, groupId),

  followupPointCreate: (groupId, input) => core.createPoint(sb, groupId, input),
  followupPointUpdate: (pointId, patch) => core.updatePoint(sb, pointId, patch),
  followupPointDelete: (pointId) => core.deletePoint(sb, pointId),

  followupNoteCreate: (groupId, input) => core.createNote(sb, groupId, input),
  followupNoteUpdate: (noteId, patch) => core.updateNote(sb, noteId, patch),
  followupNoteDelete: (noteId) => core.deleteNote(sb, noteId),

  followupKpiAdd: (groupId, input) => core.addKpi(sb, groupId, input),
  followupKpiUpdate: (kpiId, patch) => core.updateKpi(sb, kpiId, patch),
  followupKpiRemove: (kpiId) => core.removeKpi(sb, kpiId),

  followupResourceAdd: (groupId, input) => core.addResource(sb, groupId, input),
  followupResourceUpdate: (resourceId, patch) => core.updateResource(sb, resourceId, patch),
  followupResourceDelete: (resourceId) => core.deleteResource(sb, resourceId),
  followupResourceMarkSeen: async (resourceId, seen) => core.markResourceSeen(sb, resourceId, await currentUserId(), seen),

  followupWeeks: async (groupId, weeks) => core.getWeeks(sb, groupId, await currentUserId(), weeks),
  followupWeekSetCoach: (groupId, weekStart, input) => core.setCoachWeek(sb, groupId, weekStart, input),
  followupWeekClearCoach: (groupId, weekStart) => core.clearCoachWeek(sb, groupId, weekStart),
  followupWeekSetMine: async (groupId, weekStart, input) => core.setMyWeek(sb, groupId, await currentUserId(), weekStart, input),
  followupWeekClearMine: async (groupId, weekStart) => core.clearMyWeek(sb, groupId, await currentUserId(), weekStart),

  followupAgendas: (groupId, eventIds) => core.listAgendas(sb, groupId, eventIds),
  followupAgendaGet: (eventId) => core.getAgenda(sb, eventId),
  followupAgendaSave: (eventId, input) => core.saveAgenda(sb, eventId, input),
  followupAgendaSetVisible: (agendaId, visible) => core.setAgendaVisible(sb, agendaId, visible),
  followupAgendaDelete: (agendaId) => core.deleteAgenda(sb, agendaId),
  followupAgendaMarkOpened: async (agendaId) => core.markAgendaOpened(sb, agendaId, await currentUserId()),

  followupSessions: (groupId) => core.listSessions(sb, groupId),
  followupAttendance: (groupId, eventId) => core.getAttendance(sb, groupId, eventId),
  followupVodMoments: (groupId) => core.listVodMoments(sb, groupId),
  followupKpiSeries: async (groupId, teamId, opts) => {
    const [kpis, me] = await Promise.all([core.trackedKpiRefs(sb, groupId), currentUserId()])
    return computeFollowupKpiSeriesWeb(groupId, teamId, kpis, me, opts ?? {})
  },
  followupAgendaOpenRates: (groupId, weeks) => core.getAgendaOpenRates(sb, groupId, weeks),
}
