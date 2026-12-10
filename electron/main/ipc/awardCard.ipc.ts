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
import { AWARD_CARD_MAX_HEIGHT, AWARD_CARD_SIZE, AWARD_CARDS_BUCKET, announcedWeekKey, awardCardPath } from '../../../src/lib/awardAnnouncementCore'
import type { AwardKind } from '../../../src/lib/weeklyAwardsCore'

/**
 * 05/12 (user: « il faut que le bot affiche les cartes des joueurs cités avec les bons cadres »): every winner of the
 * group's last completed week whose card is not stored yet, drawn by ANY member's app (migration 20261205210000: a
 * member may create a winner's card; only the winner may replace it). Each card is drawn with its player's shared look.
 */
export interface AwardCardPending {
  weekKey: string
  cards: Array<{ puuid: string; kinds: AwardKind[] }>
}

/** The last pending answer per team: puuid → the path the upload writes (never a path from the renderer). */
const pendingPaths = new Map<string, Map<string, string>>()

export async function awardCardPending(teamId: string, now = Date.now()): Promise<AwardCardPending | null> {
  pendingPaths.delete(teamId)
  if (!isCloudConfigured()) return null
  const team = await getPrisma().team.findUnique({ where: { id: teamId }, select: { groupId: true, isOpponent: true } })
  if (!team?.groupId || team.isOpponent) return null
  const uid = await requireSessionUserId().catch(() => null)
  if (!uid) return null
  // The week the bot announces; drawn even after its 48 h wait (an announcement can be posted again with its cards).
  const weekKey = announcedWeekKey(now)
  const sb = getSupabase()
  const { data } = await sb.from('group_weekly_awards').select('kind, winner_puuid').eq('group_id', team.groupId).eq('week_key', weekKey).not('winner_puuid', 'is', null)
  const rows = (data ?? []) as Array<{ kind: AwardKind; winner_puuid: string }>
  if (rows.length === 0) return null
  // Already stored (by any member's app): not drawn again.
  const listed = await sb.storage.from(AWARD_CARDS_BUCKET).list(`${team.groupId}/${weekKey}`, { limit: 20 }).then((r) => r.data ?? [], () => [])
  const stored = new Set(listed.map((f) => f.name))
  const paths = new Map<string, string>()
  const cards: AwardCardPending['cards'] = []
  for (const puuid of [...new Set(rows.map((r) => r.winner_puuid))]) {
    if (stored.has(`${puuid}.png`)) continue
    paths.set(puuid, awardCardPath(team.groupId, weekKey, puuid))
    cards.push({ puuid, kinds: (['mvp', 'grinder', 'addicted'] as AwardKind[]).filter((k) => rows.some((r) => r.kind === k && r.winner_puuid === puuid)) })
  }
  if (cards.length === 0) return null
  pendingPaths.set(teamId, paths)
  return { weekKey, cards }
}

const uploadInput = z.object({
  teamId: idSchema,
  puuid: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  markup: z.string().min(1).max(2_000_000),
  css: z.string().max(4_000_000),
  /** 10/12: the card plus its frame's crown (AwardCardUploader measures it); absent: the bare card. */
  height: z.number().int().min(AWARD_CARD_SIZE.height).max(AWARD_CARD_MAX_HEIGHT).optional(),
}).strict()

export function registerAwardCardHandlers(): void {
  validatedHandle('team:award-card-pending', z.tuple([idSchema]), (_e, teamId: string) => awardCardPending(teamId))
  validatedHandle('team:award-card-upload', z.tuple([uploadInput]), async (event, req) => {
    const path = pendingPaths.get(req.teamId)?.get(req.puuid)
    if (!path) return { ok: false as const }
    const baseUrl = new URL('.', event.sender.getURL()).href
    // 10/12: the card alone, transparent around its silhouette (no black page behind it).
    const image = await renderPoster({ markup: req.markup, css: req.css, width: AWARD_CARD_SIZE.width, height: req.height ?? AWARD_CARD_SIZE.height, baseUrl, transparent: true })
    const { error } = await getSupabase().storage.from(AWARD_CARDS_BUCKET)
      // No upsert: a teammate creates a missing card, never replaces one (only the winner may: the server checks).
      .upload(path, new Blob([new Uint8Array(image.toPNG())], { type: 'image/png' }), { contentType: 'image/png', upsert: false })
    if (error) return { ok: false as const }
    pendingPaths.get(req.teamId)?.delete(req.puuid)
    return { ok: true as const }
  })
}
