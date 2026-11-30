/**
 * Beta access requests from the showcase site (decision 29/11, S-2), run by the bot's 15-minute cron:
 *   1. each new request is posted once to the private staff channel, with only Riot ID, region, role and the request
 *      id (Cyber M2, Chief 29/11): the contact and the message stay in Supabase ;
 *   2. the bot deletes its own post from day 175, so it never outlives the row, which the database purges at day 180
 *      once discord_message_id is cleared (private.purge_access_requests, hard stop at day 200).
 * notified_at is claimed first, only if still empty, so two overlapping runs never post twice. A failed post clears
 * the claim and stops the run, the next run retries (Cyber L4).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { ACCESS_REQUEST_POST_COLUMNS, accessRequestText, type StoredAccessRequest } from '../../shared/accessRequest'

export const DELETE_POST_AFTER_DAYS = 175
const BATCH = 25

export interface AccessRequestDiscord {
  post(content: string): Promise<string | null>
  remove(messageId: string): Promise<boolean>
}

export async function relayAccessRequests(sb: SupabaseClient, discord: AccessRequestDiscord, now: Date): Promise<{ posted: number; deleted: number }> {
  let posted = 0
  let deleted = 0

  const { data, error } = await sb.from('access_requests')
    .select(`id, ${ACCESS_REQUEST_POST_COLUMNS}`)
    .is('notified_at', null).order('created_at').limit(BATCH)
  if (error) throw error
  for (const r of (data ?? []) as unknown as StoredAccessRequest[]) {
    const stamp = now.toISOString()
    const { data: claimed, error: claimError } = await sb.from('access_requests')
      .update({ notified_at: stamp }).eq('id', r.id).is('notified_at', null).select('id')
    if (claimError) throw claimError
    if (!claimed || claimed.length === 0) continue
    // A network error counts as a refused post, so the claim is released (Cyber N2).
    const messageId = await discord.post(accessRequestText(r)).catch(() => null)
    if (messageId === null) {
      await sb.from('access_requests').update({ notified_at: null }).eq('id', r.id).eq('notified_at', stamp)
      break
    }
    if (!messageId) {
      // Discord answered without an id (never seen): the post cannot be found again, so it is named for manual deletion.
      console.error('[discord-bot] access request posted without a message id, delete it by hand', r.id)
      posted++
      continue
    }
    // Cyber D1: an id that is not saved would leave the post in Discord for ever. If saving fails, the post just made
    // is deleted and the claim released, so the next run posts it again.
    const { error: saveError } = await sb.from('access_requests').update({ discord_message_id: messageId }).eq('id', r.id)
    if (saveError) {
      const removed = await discord.remove(messageId).catch(() => false)
      if (!removed) console.error('[discord-bot] access request post could not be saved nor deleted, delete it by hand', messageId)
      await sb.from('access_requests').update({ notified_at: null }).eq('id', r.id).eq('notified_at', stamp)
      break
    }
    posted++
  }

  const cutoff = new Date(now.getTime() - DELETE_POST_AFTER_DAYS * 86_400_000).toISOString()
  const { data: old, error: oldError } = await sb.from('access_requests')
    .select('id, discord_message_id')
    .not('discord_message_id', 'is', null).lt('created_at', cutoff).order('created_at').limit(BATCH)
  if (oldError) throw oldError
  for (const o of (old ?? []) as { id: string; discord_message_id: string }[]) {
    if (!(await discord.remove(o.discord_message_id).catch(() => false))) break
    await sb.from('access_requests').update({ discord_message_id: null }).eq('id', o.id)
    deleted++
  }
  return { posted, deleted }
}
