/**
 * 05/12 · « À revoir » : retirer un faux moment (src/lib/reviewDismissalsCore.ts, migration 20261205235000_team_review_dismissals.sql).
 * The rights are checked by the RPCs (staff, or a player of the game for the team's moments and their own deaths);
 * these handlers only validate the shapes.
 */
import { z } from 'zod'
import { validatedHandle } from './validate'
import { getSupabase } from '../cloud/supabase'
import * as core from '../../../src/lib/reviewDismissalsCore'

const uuid = z.string().uuid()

const dismissInput = z.object({
  gameId: uuid,
  momentKey: z.string().min(3).max(200),
  kind: z.enum(core.DISMISS_KINDS),
  rule: z.string().regex(/^[a-z][A-Za-z0-9_.-]{0,63}$/),
  ruleTag: z.string().regex(/^[A-Za-z0-9_.:-]{1,64}$/).nullable(),
  ruleVersion: z.string().regex(/^[A-Za-z0-9_.:/-]{1,64}$/).nullable(),
  atSec: z.number().finite().min(0).max(14_400),
  subject: z.string().min(1).max(80).nullable(),
  reason: z.string().max(2000).nullable(),
}).strict()

export function registerReviewDismissalsHandlers(): void {
  validatedHandle('review-dismissals:keys', z.tuple([uuid]), (_e, groupId) => core.listDismissedKeys(getSupabase(), groupId))
  validatedHandle('review-dismissals:dismiss', z.tuple([dismissInput]), (_e, input) => core.dismissMoment(getSupabase(), input))
  validatedHandle('review-dismissals:undo', z.tuple([uuid]), (_e, id) => core.undoDismissal(getSupabase(), id))
  validatedHandle('review-dismissals:restore', z.tuple([uuid]), (_e, id) => core.restoreDismissal(getSupabase(), id))
}
