/**
 * 05/12 (DECISIONS « Annonce hebdo des cadres par le bot Discord », src/lib/awardAnnouncementCore.ts): the signed-in
 * player's app draws their own Lobby card when they won an award of their group's last completed week, and stores it
 * for the Discord bot (bucket award-cards, migration 20261205150000: the server checks it is their verified puuid and
 * that it won that week). The frame, background and liseré they chose live on this PC only, hence here.
 *
 *  - team:award-card-pending (teamId): what to draw, or null (no group, not a winner, already stored, or too late:
 *    the bot posted the text alone);
 *  - team:award-card-upload (req): renders the card's markup off screen (lftPoster.renderPoster, JavaScript off) at
 *    AWARD_CARD_SIZE and uploads the PNG. The path comes from the main process's own pending read, never the renderer.
 */
import { z } from 'zod'
import { validatedHandle, id as idSchema } from './validate'
import { getPrisma } from '../database'
import { getSupabase, isCloudConfigured, requireSessionUserId } from '../cloud/supabase'
import { renderPoster } from '../lftPoster'
import { AWARD_CARD_SIZE, AWARD_CARDS_BUCKET, announcedWeekKey, awardCardPath, CARD_WAIT_MS } from '../../../src/lib/awardAnnouncementCore'
import { weekRange, type AwardKind } from '../../../src/lib/weeklyAwardsCore'

export interface AwardCardPending {
  weekKey: string
  /** The awards won that week, MVP, Grinder, Addicted order: the card's frame. */
  kinds: AwardKind[]
}

/** The last pending answer per team: the upload writes exactly there. */
const pendingPaths = new Map<string, string>()

async function myPuuids(groupId: string, uid: string): Promise<string[]> {
  const sb = getSupabase()
  const out: string[] = []
  const { data } = await sb.from('group_members').select('puuid, puuid_status').eq('group_id', groupId).eq('user_id', uid).maybeSingle()
  if (data?.puuid && data.puuid_status === 'verified') out.push(String(data.puuid))
  // Linked accounts (20261202160000), when the table exists: an error just leaves the main account.
  const linked = await sb.from('member_riot_accounts').select('puuid').eq('user_id', uid).eq('puuid_status', 'verified').then((r) => r.data ?? [], () => [])
  for (const r of linked as Array<{ puuid: string | null }>) if (r.puuid && !out.includes(r.puuid)) out.push(r.puuid)
  return out
}

export async function awardCardPending(teamId: string, now = Date.now()): Promise<AwardCardPending | null> {
  pendingPaths.delete(teamId)
  if (!isCloudConfigured()) return null
  const team = await getPrisma().team.findUnique({ where: { id: teamId }, select: { groupId: true, isOpponent: true } })
  if (!team?.groupId || team.isOpponent) return null
  const weekKey = announcedWeekKey(now)
  if (now >= weekRange(weekKey).end + CARD_WAIT_MS) return null
  const uid = await requireSessionUserId().catch(() => null)
  if (!uid) return null
  const puuids = await myPuuids(team.groupId, uid)
  if (puuids.length === 0) return null
  const sb = getSupabase()
  const { data } = await sb.from('group_weekly_awards').select('kind, winner_puuid').eq('group_id', team.groupId).eq('week_key', weekKey).in('winner_puuid', puuids)
  const rows = (data ?? []) as Array<{ kind: AwardKind; winner_puuid: string }>
  if (rows.length === 0) return null
  const puuid = rows[0].winner_puuid
  const kinds = (['mvp', 'grinder', 'addicted'] as AwardKind[]).filter((k) => rows.some((r) => r.kind === k && r.winner_puuid === puuid))
  const path = awardCardPath(team.groupId, weekKey, puuid)
  // Already stored (this PC or another of the player's): nothing to draw.
  const listed = await sb.storage.from(AWARD_CARDS_BUCKET).list(`${team.groupId}/${weekKey}`, { search: `${puuid}.png` }).then((r) => r.data ?? [], () => [])
  if (listed.some((f) => f.name === `${puuid}.png`)) return null
  pendingPaths.set(teamId, path)
  return { weekKey, kinds }
}

const uploadInput = z.object({
  teamId: idSchema,
  markup: z.string().min(1).max(2_000_000),
  css: z.string().max(4_000_000),
}).strict()

export function registerAwardCardHandlers(): void {
  validatedHandle('team:award-card-pending', z.tuple([idSchema]), (_e, teamId: string) => awardCardPending(teamId))
  validatedHandle('team:award-card-upload', z.tuple([uploadInput]), async (event, req) => {
    const path = pendingPaths.get(req.teamId)
    if (!path) return { ok: false as const }
    const baseUrl = new URL('.', event.sender.getURL()).href
    const image = await renderPoster({ markup: req.markup, css: req.css, width: AWARD_CARD_SIZE.width, height: AWARD_CARD_SIZE.height, baseUrl })
    const { error } = await getSupabase().storage.from(AWARD_CARDS_BUCKET)
      .upload(path, new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' }), { contentType: 'image/png', upsert: true })
    if (error) return { ok: false as const }
    pendingPaths.delete(req.teamId)
    return { ok: true as const }
  })
}
