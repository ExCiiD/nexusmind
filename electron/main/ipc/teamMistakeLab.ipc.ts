/**
 * 05/12/2026 · Team Mistake Lab (src/lib/teamMistakeLabCore.ts, migration 20261205230000_team_mistake_lab.sql).
 * The rights are checked by the RLS and the server functions; these handlers only validate the shapes.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, getSessionUserId } from '../cloud/supabase'
import { loadTeamLab } from '../../../src/lib/teamMistakeLabCore'
import { myRecordingsByMatch, syncTeamLab } from '../teamLabPublish'

const uuid = z.string().uuid()

export function registerTeamMistakeLabHandlers(): void {
  validatedHandle('team-lab:load', z.tuple([uuid, z.number().int().min(1).max(120)]), async (_e, groupId, days) => {
    const uid = await getSessionUserId().catch(() => null)
    const data = await loadTeamLab(getSupabase(), groupId, days, uid)
    const mine = data.games.filter((g) => g.userId === uid).map((g) => g.matchId)
    return { ...data, myRecordings: await myRecordingsByMatch(mine).catch(() => ({})) }
  })
  validatedHandle('team-lab:sync', z.tuple([uuid]), async (_e, groupId) => ({ sent: await syncTeamLab(groupId) }))
}
