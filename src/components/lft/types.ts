import type { TFunction } from 'i18next'
import type { LftFormat, LftMode, LftRole } from '@/lib/lftCore'
import type { QueueRank } from '@/lib/rankCore'
import type { LftAccent } from './theme'
import type { CardLook, DefaultFrameId } from '@/lib/cardLookCore'
import type { AwardFrameId } from '@/lib/cardAwardCore'
import type { LftMinRank, LftQueue, LftRankSetting } from '@/lib/lftEditorCore'

/** Lot 22: the liseré of a lobby card: one of the 3 default liserés, or an award frame the player won. */
export type LftCardFrame = DefaultFrameId | AwardFrameId

/** Lot 22: what sits behind the whole announcement (« Fond de l'annonce »), apart from the cards' own background. */
export interface LftBackdrop {
  /** cards: as the cards (art or pattern, `LftDesign.art`); ascend: one of Ascend's pictures; image: a picture from the PC; color: plain. */
  kind: 'cards' | 'ascend' | 'image' | 'color'
  /** 'swirl-1' | 'swirl-2' | 'hero' (Ascend's own), or an id of the shared background catalog (06/12, backgroundCatalog.ts). */
  ascend: string
  /** `#rrggbb`. */
  color: string
  /** The picture (a data: URL, downscaled) and its framing: zoom 1 = cover, x / y the focus in % of the picture. */
  image: { src: string; zoom: number; x: number; y: number } | null
}

/** Lot 22: a searched seat's minimum rank and short text (« DIAMANT IV+ », « Lane dominante »). */
export interface LftSeatInfo {
  minRank: LftMinRank | null
  text: string
}

export interface LftChampionView {
  key: string
  name: string
  games: number
  winRate: number | null
}

/** loading: asked to Riot; none: no full Riot ID; error: Riot didn't answer. */
export type LftRankState = 'loading' | 'ok' | 'none' | 'error'

export interface LftPlayerView {
  id: string
  /** 03/12: the Ascend name of a member with an account, else the Riot game name (guest), else the roster name. */
  name: string
  tag: string | null
  /** The Riot ID shown small under the name where there is room: "gameName#TAG", or "#TAG" when the name is the
   *  game name (lftPlayerName). */
  riotLine: string | null
  region: string | null
  /** The roster role (solo) or the lobby seat (multi search). */
  role: LftRole
  rank: QueueRank | null
  rankState: LftRankState
  champions: LftChampionView[]
  /** Skin of the art champion for the background art (0: base skin). */
  skin: number
  /** 21/11: the champion of the art, picked like on the Lobby card (any of the player's champions); null: the first one. */
  artKey: string | null
  /** 21/11 (spec § 22): the art champion's hosted cut-out for that skin; null: the splash art. */
  artCutoutUrl: string | null
  /** Fundamentals picked as strengths / weaknesses, already named. */
  strengths: string[]
  weaknesses: string[]
  /** The profile icon the player shared; null: the first champion stands in. */
  avatarUrl: string | null
  /** Lot 22: the shown rank (`rank`) is the season's peak. */
  peak: boolean
  /** Lot 22: what this card shows of the rank (the common setting, or the card's own). */
  rankSetting: LftRankSetting
  /** Lot 22: the lobby card's liseré; null: none. */
  frame: LftCardFrame | null
  /** Lot 22: the card's own background (the common one unless set apart). */
  cardArt: 'splash' | 'pattern'
  /** Lot 22: champions shown on the lobby card (0 to 3). */
  championCount: number
}

export interface LftContent {
  lookingFor: string
  languages: string
  discord: string
  tags: string[]
  message: string
}

export interface LftPosterProps {
  mode: LftMode
  format: LftFormat
  /** Solo: the first one. */
  players: LftPlayerView[]
  /** Multi search: the seats shown with a "+". */
  wanted: LftRole[]
  /** Multi search: the profile wanted for those seats (fundamentals, named). */
  profile: { strengths: string[]; required: string[] }
  region: string | null
  content: LftContent
  accent: LftAccent
  /** Data Dragon version, for the champion icons. */
  version: string
  design: LftDesign
  /** Lot 22: the searched seats' minimum rank and text. */
  seatInfo?: Partial<Record<LftRole, LftSeatInfo>>
  /** Lot 22: drawn in the editor: the empty zones get an invisible box to click (data-lft-ghost, never exported). */
  editor?: boolean
  /** Translations in the announcement's language. */
  t: TFunction
}

/** How the announcement is drawn, beyond its colour. */
export interface LftDesign {
  /** Behind everything: the main champion's splash art, or a card pattern
   *  (`look.background`) over the colour's glow. */
  art: 'splash' | 'pattern'
  /** Pattern, colour filter, blur and light of the background. */
  look: CardLook
  show: { rankDetails: boolean; mains: boolean; champStats: boolean; frame: boolean; region: boolean }
  /** Replaces the small line above the region / lobby title when set. */
  kicker: string
  /** Multi search: replaces "On cherche N joueurs" when set. */
  title: string
  /** Champions listed per player (the lobby seats show 3 at most). */
  championCount: number
  /** Lot 22: the announcement's background, apart from the cards'. Filter, light and blur (`look`) touch it alone. */
  backdrop: LftBackdrop
  /** Lot 22: « Rangs ▾ »: what every card shows of the rank, unless set apart. */
  ranks: LftRankSetting
  /** Lot 22: the solo poster's queue (auto: Solo/Duo, else Flex). */
  queue: LftQueue
}
