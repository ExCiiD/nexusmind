/**
 * 05/12/2026 · Team Mistake Lab (src/lib/teamMistakeLabCore.ts, migration 20261205230000_team_mistake_lab.sql).
 * The rights are checked by the RLS and the server functions; these handlers only validate the shapes.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase, getSessionUserId } from '../cloud/supabase'
import { getTeamLabPeerDetection, loadTeamLab, reviewTeamLabDetection, setTeamLabPeerDetection } from '../../../src/lib/teamMistakeLabCore'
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
  // 11/12 (migration 20261211120000): the player's verdicts on what teammates detected for them, and the setting.
  const verdict = z.union([
    z.object({ kind: z.literal('dismiss') }),
    z.object({ kind: z.literal('dismissGame') }),
    z.object({ kind: z.literal('tier'), tier: z.enum(['fatal', 'critical', 'medium', 'trivial']) }),
  ])
  validatedHandle('team-lab:review', z.tuple([uuid, z.string().regex(/^[A-Z0-9]{2,6}_[0-9]{4,20}$/), z.string().regex(/^[a-z0-9-]{1,64}$/).nullable(), z.number().int().min(0).max(7200).nullable(), verdict]),
    async (_e, groupId, matchId, slug, t, v) => reviewTeamLabDetection(getSupabase(), groupId, matchId, slug, t, v))
  validatedHandle('team-lab:peer-get', z.tuple([]), async () => getTeamLabPeerDetection(getSupabase(), await getSessionUserId().catch(() => null)))
  validatedHandle('team-lab:peer-set', z.tuple([z.boolean()]), async (_e, allow) => setTeamLabPeerDetection(getSupabase(), allow))
}
