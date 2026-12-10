/**
 * Weekly award announcement (DECISIONS 05/12, src/lib/awardAnnouncementCore.ts): in each linked server's notify
 * channel, one post per winner of the group's last completed week (group_weekly_awards), with the card their own app
 * drew (bucket award-cards, read with the service role) or, 48 h after the week ended without one, the text alone.
 * Posted once (discord_notifications_sent, key award:<week>:<puuid>); the card is deleted once posted. Never pings.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { AWARD_CARDS_BUCKET, isAwardCardSize, announcedWeekKey, awardAnnouncementText, awardCardPath, shouldAnnounce, winnersOf, type WeekAwardRow } from '../../../src/lib/awardAnnouncementCore'
import { markNotifiedOnce } from '../../../src/lib/discordBotCore'
import { postChannelMessage, postChannelMessageWithFile } from './discordApi'

/**
 * 06/12 (second Midjourney batch): the header picture of the week's awards (podium lines, no text: the post writes it),
 * served by the showcase site (site/public/assets/art/discord-awards.webp, built by scripts/build-assets-06-12.cjs).
 */
export const AWARDS_HEADER_URL = 'https://asc3nd.app/assets/art/discord-awards.webp'
export const AWARDS_HEADER_TEXT = '**Cadres de la semaine**'

/** The display name of a group's player by puuid: member, then guest, else « Un joueur ». */
async function nameOf(sb: SupabaseClient, groupId: string, puuid: string): Promise<string> {
  const { data: m } = await sb.from('group_members').select('display_name').eq('group_id', groupId).eq('puuid', puuid).limit(1).maybeSingle()
  if (m?.display_name) return String(m.display_name)
  const { data: g } = await sb.from('group_guest_players').select('display_name').eq('group_id', groupId).eq('puuid', puuid).limit(1).maybeSingle()
  return g?.display_name ? String(g.display_name) : 'Un joueur'
}

export async function announceWeeklyAwards(
  sb: SupabaseClient,
  botToken: string,
  guild: { guildId: string; groupId: string; notifyChannelId: string },
  now: Date,
): Promise<void> {
  const week = announcedWeekKey(now.getTime())
  if (!shouldAnnounce(now.getTime(), week, true)) return
  const { data, error } = await sb.from('group_weekly_awards')
    .select('kind, winner_puuid, value, games').eq('group_id', guild.groupId).eq('week_key', week)
  if (error) throw new Error(`weekly awards: ${error.message}`)
  const rows: WeekAwardRow[] = (data ?? []).map((r) => ({
    kind: r.kind, winnerPuuid: r.winner_puuid, value: r.value == null ? null : Number(r.value), games: r.games,
  }))
  for (const w of winnersOf(rows)) {
    const path = awardCardPath(guild.groupId, week, w.puuid)
    const card = await sb.storage.from(AWARD_CARDS_BUCKET).download(path).then((r) => r.data ?? null, () => null)
    if (!shouldAnnounce(now.getTime(), week, !!card)) continue
    // Marked before posting, like every other post of the bot: a failed post is never repeated in a loop.
    if (!(await markNotifiedOnce(sb, guild.guildId, 'notification', `award:${week}:${w.puuid}`))) continue
    // 06/12: once per week and server, the header goes before the first winner's post.
    if (await markNotifiedOnce(sb, guild.guildId, 'notification', `award-header:${week}`)) {
      await postChannelMessage(botToken, guild.notifyChannelId, AWARDS_HEADER_TEXT, { noMentions: true, imageUrl: AWARDS_HEADER_URL })
    }
    const text = awardAnnouncementText(await nameOf(sb, guild.groupId, w.puuid), w)
    // Cyber AC3 (05/12): the bucket only checks the declared type; the file is the winner's. Posted only when it really
    // is a PNG (signature), else the text alone.
    const bytes = card ? await card.arrayBuffer() : null
    const png = bytes !== null && isPng(bytes)
    if (png) await postChannelMessageWithFile(botToken, guild.notifyChannelId, text, { name: 'carte.png', type: 'image/png', bytes: bytes! }, { noMentions: true })
    else await postChannelMessage(botToken, guild.notifyChannelId, text, { noMentions: true })
    // Marked above, so never posted again: the card goes whatever the post's outcome.
    if (card) await sb.storage.from(AWARD_CARDS_BUCKET).remove([path]).catch(() => undefined)
  }
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/**
 * A real PNG (signature) of exactly the card's size (Cyber AM2, 05/12: since 20261205210000 any member may store a
 * winner's card; the app draws only isAwardCardSize: 480 wide, the card's height plus its frame's crown since 10/12,
 * transparent outside the card; anything else was not drawn by the app). The IHDR chunk is
 * always first: its width and height are big-endian at bytes 16 and 20.
 */
function isPng(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 24) return false
  const head = new Uint8Array(bytes, 0, 24)
  if (!PNG_SIGNATURE.every((b, i) => head[i] === b)) return false
  if (String.fromCharCode(head[12], head[13], head[14], head[15]) !== 'IHDR') return false
  const view = new DataView(bytes, 16, 8)
  return isAwardCardSize(view.getUint32(0), view.getUint32(4))
}

/**
 * Cyber AC3 (05/12): the cards the bot never posts (a group without a linked Discord server, a guild unlinked
 * meanwhile, a week missed) would stay forever: every week folder older than the announced week is emptied. Few
 * subrequests per run (the free Workers plan allows 50): 5 group folders per run, in turn (the cron runs every
 * 15 minutes, so 100 folders every 5 hours), 100 files per week folder.
 */
export async function purgeOldAwardCards(sb: SupabaseClient, now: Date): Promise<number> {
  const keep = announcedWeekKey(now.getTime())
  const bucket = sb.storage.from(AWARD_CARDS_BUCKET)
  const PER_RUN = 5
  const turn = Math.floor(now.getTime() / (15 * 60_000)) % 20
  const { data: groups } = await bucket.list('', { limit: PER_RUN, offset: turn * PER_RUN, sortBy: { column: 'name', order: 'asc' } })
  let removed = 0
  for (const g of groups ?? []) {
    const { data: weeks } = await bucket.list(g.name, { limit: 100 })
    for (const w of weeks ?? []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(w.name) || w.name >= keep) continue
      const { data: files } = await bucket.list(`${g.name}/${w.name}`, { limit: 100 })
      const paths = (files ?? []).map((f) => `${g.name}/${w.name}/${f.name}`)
      if (paths.length === 0) continue
      const { error } = await bucket.remove(paths)
      if (!error) removed += paths.length
    }
  }
  return removed
}
