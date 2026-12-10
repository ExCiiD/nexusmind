/**
 * Weekly award announcement on Discord (DECISIONS 05/12, user: « c'est le bot discord qui s'occupera des maj hebdo en
 * faisant une annonce chaque semaine "xxx est le mvp+grinder de la semaine ! il a obtenu +xx lp et a atteint une
 * moyenne de xx pts sur 3 parties d'équipes !" avec une image de la carte du joueur en question avec le cadre et fond
 * et liseré qu'il a choisi dans son application. il le fera pour chaque joueur qui a obtenu un cadre »).
 *
 * Pure, shared by the app (which draws and uploads the winner's card) and the Discord bot (which posts):
 *  - the week announced is the last completed week (weeklyAwardsCore weeks, Europe/Paris), read from the group's shared
 *    results (group_weekly_awards), one post per winner, whatever awards they took;
 *  - the card is drawn by the WINNER's own app (the frame, background and liseré they chose live on their PC) and
 *    stored at award-cards/<group>/<week>/<puuid>.png;
 *  - the bot posts as soon as the card is there, or without it CARD_WAIT_MS after the week ended (the winner did not
 *    open the app): never silently skipped.
 */
import { shiftWeekKey, weekKeyOf, weekRange, type AwardKind } from './weeklyAwardsCore'
import { plainDiscordText } from './discordBotCore'

export const AWARD_CARDS_BUCKET = 'award-cards'
/** How long the bot waits for the winner's card after the week ends, then posts the text alone. */
export const CARD_WAIT_MS = 48 * 3_600_000
/** The card picture's size (the Lobby card's 4:7 box, sharp on Discord). */
export const AWARD_CARD_SIZE = { width: 480, height: 840 } as const
/**
 * 10/12 (user: « l'image doit être UNIQUEMENT la carte »): the picture is the card alone, at AWARD_CARD_SIZE.width,
 * transparent outside its silhouette. The award frame's crown rises above the card (AwardFrame « over », up to ~19 % of
 * the card's width for the triple frame), so the height is the card's 840 plus that crown: 840 to this.
 */
export const AWARD_CARD_MAX_HEIGHT = 960
/** Whether a stored picture has the size the app draws (the bot posts nothing else). */
export const isAwardCardSize = (width: number, height: number) =>
  width === AWARD_CARD_SIZE.width && height >= AWARD_CARD_SIZE.height && height <= AWARD_CARD_MAX_HEIGHT

export interface WeekAwardRow {
  kind: AwardKind
  winnerPuuid: string | null
  value: number | null
  games: number | null
}

export interface WinnerAwards {
  puuid: string
  /** The awards won that week, in MVP, Grinder, Addicted order. */
  kinds: AwardKind[]
  mvp?: { avg: number; games: number }
  grinder?: { lp: number; games: number }
  addicted?: { games: number }
}

const ORDER: readonly AwardKind[] = ['mvp', 'grinder', 'addicted']
const LABEL: Record<AwardKind, string> = { mvp: 'MVP', grinder: 'Grinder', addicted: 'Addicted' }

/** The last completed week (its key: its Monday). */
export function announcedWeekKey(now: number): string {
  return shiftWeekKey(weekKeyOf(now), -1)
}

/** The week's winners, one entry per player. */
export function winnersOf(rows: readonly WeekAwardRow[]): WinnerAwards[] {
  const by = new Map<string, WinnerAwards>()
  for (const kind of ORDER) {
    const r = rows.find((x) => x.kind === kind)
    if (!r?.winnerPuuid || r.value == null) continue
    const w = by.get(r.winnerPuuid) ?? { puuid: r.winnerPuuid, kinds: [] }
    w.kinds.push(kind)
    if (kind === 'mvp') w.mvp = { avg: r.value, games: r.games ?? 0 }
    else if (kind === 'grinder') w.grinder = { lp: r.value, games: r.games ?? 0 }
    else w.addicted = { games: r.value }
    by.set(r.winnerPuuid, w)
  }
  return [...by.values()]
}

const fr1 = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

/**
 * The post, in the user's words: « **Ayura** est le **Grinder + Addicted** de la semaine ! Il a obtenu **+75 LP**, et a
 * joué **64 parties** ! ». Discord markdown; the name never pings (allowed_mentions off when posted).
 */
export function awardAnnouncementText(name: string, w: WinnerAwards): string {
  const parts: string[] = []
  if (w.grinder) parts.push(`a obtenu **${w.grinder.lp >= 0 ? '+' : ''}${fr1(w.grinder.lp)} LP**`)
  if (w.mvp) parts.push(`a atteint une moyenne de **${fr1(w.mvp.avg)} pts** sur ${w.mvp.games} ${plural(w.mvp.games, "partie d'équipe", "parties d'équipe")}`)
  if (w.addicted) parts.push(`a joué **${w.addicted.games} ${plural(w.addicted.games, 'partie', 'parties')}**`)
  const facts = parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`
  const title = w.kinds.map((k) => LABEL[k]).join(' + ')
  // Cyber AC2 (05/12): the name is typed by a member: the bot's usual inert text (masked links, URLs, headings…).
  const safe = plainDiscordText(name, 40)
  return `🏆 **${safe}** est le **${title}** de la semaine ! Il ${facts} !`
}

/** Where the winner's app stores the card: <group>/<week>/<puuid>.png in AWARD_CARDS_BUCKET. */
export function awardCardPath(groupId: string, weekKey: string, puuid: string): string {
  return `${groupId}/${weekKey}/${puuid}.png`
}

/** Post now? With the card as soon as it is there; without it once CARD_WAIT_MS have passed since the week ended. */
export function shouldAnnounce(now: number, weekKey: string, hasCard: boolean): boolean {
  const end = weekRange(weekKey).end
  if (now < end) return false
  return hasCard || now >= end + CARD_WAIT_MS
}
