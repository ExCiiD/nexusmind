/**
 * The looking-for-team announcement being made: what the editor changes,
 * kept per team on this device so the next one starts from it.
 * Lot 22 (03/12): per-card options, searched seats' minimum rank and text,
 * free-text strengths, the announcement's background and the rank setting.
 */
import { asLftRole, cleanLine, LFT_LIMITS, LFT_ROLES, LFT_TRAITS, parseTags, type LftFormat, type LftMode, type LftRole, type SeatRoles } from '@/lib/lftCore'
import { CARD_BACKGROUNDS, DEFAULT_CARD_LOOK, DEFAULT_FRAMES, sanitizeCardLook } from '@/lib/cardLookCore'
import { cleanFreeTraits, DEFAULT_RANK_SETTING, FREE_TRAIT_MAX, sanitizeMinRank, sanitizeRankSetting, type LftRankSetting } from '@/lib/lftEditorCore'
import { isBackgroundId } from '@/lib/backgroundCatalog'
import { accentOf, type LftAccentId } from './theme'
import type { LftBackdrop, LftCardFrame, LftDesign, LftSeatInfo } from './types'
import type { SkinChoice } from './useLftData'

export type PosterLang = 'fr' | 'en'

/** Lot 22: what a lobby card shows, set in its own pop-up (unset: the common choice). */
export interface CardOptions {
  /** « Afficher le Riot ID en petit » (members only; a guest always shows their game name). */
  riotId?: boolean
  /** The liseré; 'none': no liseré; unset: the one of the Lobby. */
  frame?: LftCardFrame | 'none'
  /** The card's own rank setting; unset: « Rangs ▾ ». */
  rank?: LftRankSetting
  /** Champions shown, 0 to 3; unset: 3. */
  champions?: number
  /** The card's own background; unset: « Fond des cartes ». */
  art?: 'splash' | 'pattern'
}

export interface Draft {
  mode: LftMode
  format: LftFormat
  accent: LftAccentId
  lang: PosterLang
  soloId: string | null
  /** Lot 22: the solo poster's role when it isn't the roster's. */
  soloRole: LftRole | null
  /** Multi search: seat of each searching player. */
  seats: SeatRoles
  /** Free seats the user doesn't search. */
  unwanted: LftRole[]
  /** Skin of each player's art champion, by member id. */
  skins: Record<string, SkinChoice>
  /** Strengths / weaknesses of each player (fundamental ids or written labels), by member id. */
  traits: Record<string, { strengths: string[]; weaknesses: string[] }>
  /** Multi search: strengths wanted and minimum required (fundamental ids or written labels). */
  profile: { strengths: string[]; required: string[] }
  /** Lot 22: per lobby card. */
  cards: Record<string, CardOptions>
  /** Lot 22: per searched seat. */
  seatInfo: Partial<Record<LftRole, LftSeatInfo>>
  design: LftDesign
  lookingFor: string
  languages: string
  discord: string
  tags: string[]
  message: string
}

/** Lot 22: 4 labels at most for the profile wanted (« 4 étiquettes au plus »). */
export const PROFILE_MAX = 4
export const SEAT_TEXT_MAX = 40

export const DEFAULT_BACKDROP: LftBackdrop = { kind: 'cards', ascend: 'swirl-1', color: '#12262A', image: null }

export const DEFAULT_DESIGN: LftDesign = {
  art: 'splash',
  look: DEFAULT_CARD_LOOK,
  show: { rankDetails: true, mains: true, champStats: true, frame: true, region: true },
  kicker: '',
  title: '',
  championCount: 5,
  backdrop: DEFAULT_BACKDROP,
  ranks: DEFAULT_RANK_SETTING,
  queue: 'auto',
}
const SHOW_KEYS = Object.keys(DEFAULT_DESIGN.show) as Array<keyof LftDesign['show']>

const draftKey = (teamId: string) => `ascend_lft_draft:${teamId}`
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined)
const HEX = /^#[0-9a-f]{6}$/i
const ASCEND = ['swirl-1', 'swirl-2', 'hero'] as const
const FRAMES: readonly string[] = [...DEFAULT_FRAMES, 'mvp', 'grinder', 'addicted', 'mvp-grinder', 'mvp-addicted', 'grinder-addicted', 'triple', 'none']

function readBackdrop(v: unknown): LftBackdrop {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const img = r.image as { src?: unknown; zoom?: unknown; x?: unknown; y?: unknown } | null | undefined
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d)
  return {
    kind: r.kind === 'ascend' || r.kind === 'image' || r.kind === 'color' ? r.kind : 'cards',
    ascend: (ASCEND as readonly unknown[]).includes(r.ascend) || isBackgroundId(r.ascend) ? (r.ascend as string) : 'swirl-1',
    color: typeof r.color === 'string' && HEX.test(r.color) ? r.color.toUpperCase() : DEFAULT_BACKDROP.color,
    image: img && typeof img.src === 'string' && img.src.startsWith('data:image/')
      ? { src: img.src, zoom: num(img.zoom, 1, 3, 1), x: num(img.x, 0, 100, 50), y: num(img.y, 0, 100, 50) }
      : null,
  }
}

export function readDesign(v: unknown): LftDesign {
  const r = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof LftDesign, unknown>>
  const show = (r.show && typeof r.show === 'object' ? r.show : {}) as Record<string, unknown>
  const count = typeof r.championCount === 'number' ? Math.round(r.championCount) : 5
  const shows = Object.fromEntries(SHOW_KEYS.map((k) => [k, typeof show[k] === 'boolean' ? show[k] : true])) as LftDesign['show']
  // Before Lot 22 « Détails du rang » was a show flag: it becomes the stats of the rank setting.
  const ranks = sanitizeRankSetting(r.ranks, { ...DEFAULT_RANK_SETTING, stats: shows.rankDetails })
  return {
    art: r.art === 'pattern' ? 'pattern' : 'splash',
    look: sanitizeCardLook(r.look),
    show: shows,
    kicker: cleanLine(typeof r.kicker === 'string' ? r.kicker : '', LFT_LIMITS.lookingFor),
    title: cleanLine(typeof r.title === 'string' ? r.title : '', LFT_LIMITS.lookingFor),
    championCount: Math.min(5, Math.max(0, count)),
    backdrop: readBackdrop(r.backdrop),
    ranks,
    queue: r.queue === 'solo' || r.queue === 'flex' ? r.queue : 'auto',
  }
}

function readSkins(v: unknown): Record<string, SkinChoice> {
  const out: Record<string, SkinChoice> = {}
  if (!v || typeof v !== 'object') return out
  for (const [id, c] of Object.entries(v as Record<string, unknown>)) {
    const { key, num } = (c ?? {}) as { key?: unknown; num?: unknown }
    if (typeof key === 'string' && /^[A-Za-z0-9]{1,40}$/.test(key) && typeof num === 'number' && Number.isInteger(num) && num >= 0) out[id] = { key, num }
  }
  return out
}

function readTraits(v: unknown): Draft['traits'] {
  const out: Draft['traits'] = {}
  if (!v || typeof v !== 'object') return out
  for (const [id, p] of Object.entries(v as Record<string, unknown>)) {
    const { strengths, weaknesses } = (p ?? {}) as { strengths?: unknown; weaknesses?: unknown }
    out[id] = { strengths: cleanFreeTraits(strengths, LFT_TRAITS.strengths), weaknesses: cleanFreeTraits(weaknesses, LFT_TRAITS.weaknesses) }
  }
  return out
}

function readCards(v: unknown): Record<string, CardOptions> {
  const out: Record<string, CardOptions> = {}
  if (!v || typeof v !== 'object') return out
  for (const [id, c] of Object.entries(v as Record<string, unknown>)) {
    const o = (c ?? {}) as Record<string, unknown>
    const card: CardOptions = {}
    if (typeof o.riotId === 'boolean') card.riotId = o.riotId
    if (typeof o.frame === 'string' && FRAMES.includes(o.frame)) card.frame = o.frame as CardOptions['frame']
    if (o.rank && typeof o.rank === 'object') card.rank = sanitizeRankSetting(o.rank)
    if (typeof o.champions === 'number') card.champions = Math.min(3, Math.max(0, Math.round(o.champions)))
    if (o.art === 'splash' || o.art === 'pattern') card.art = o.art
    out[id] = card
  }
  return out
}

function readSeatInfo(v: unknown): Draft['seatInfo'] {
  const out: Draft['seatInfo'] = {}
  if (!v || typeof v !== 'object') return out
  for (const role of LFT_ROLES) {
    const s = (v as Record<string, unknown>)[role] as { minRank?: unknown; text?: unknown } | undefined
    if (!s) continue
    out[role] = { minRank: sanitizeMinRank(s.minRank), text: cleanLine(typeof s.text === 'string' ? s.text : '', SEAT_TEXT_MAX) }
  }
  return out
}

/** The last announcement of this team, so the next one starts from it. Per device only (a convenience). */
export function loadDraft(teamId: string, fallback: Draft): Draft {
  try {
    const raw = JSON.parse(localStorage.getItem(draftKey(teamId)) ?? 'null') as Record<string, unknown> | null
    if (!raw || typeof raw !== 'object') return fallback
    const seats: SeatRoles = {}
    if (raw.seats && typeof raw.seats === 'object') {
      for (const [id, r] of Object.entries(raw.seats as Record<string, unknown>)) {
        const role = asLftRole(typeof r === 'string' ? r : null)
        if (role) seats[id] = role
      }
    }
    const profile = (raw.profile ?? {}) as { strengths?: unknown; required?: unknown }
    return {
      mode: raw.mode === 'multi' ? 'multi' : 'solo',
      format: raw.format === 'card' ? 'card' : 'banner',
      accent: accentOf(str(raw.accent, 20)).id,
      lang: raw.lang === 'en' || raw.lang === 'fr' ? raw.lang : fallback.lang,
      soloId: str(raw.soloId, 64) ?? fallback.soloId,
      soloRole: asLftRole(typeof raw.soloRole === 'string' ? raw.soloRole : null),
      seats,
      skins: readSkins(raw.skins),
      design: readDesign(raw.design),
      traits: readTraits(raw.traits),
      profile: { strengths: cleanFreeTraits(profile.strengths, PROFILE_MAX), required: cleanFreeTraits(profile.required, PROFILE_MAX) },
      cards: readCards(raw.cards),
      seatInfo: readSeatInfo(raw.seatInfo),
      unwanted: Array.isArray(raw.unwanted) ? raw.unwanted.map((r) => asLftRole(typeof r === 'string' ? r : null)).filter((r): r is LftRole => !!r) : [],
      lookingFor: str(raw.lookingFor, 200) ?? fallback.lookingFor,
      languages: str(raw.languages, 200) ?? fallback.languages,
      discord: str(raw.discord, 100) ?? fallback.discord,
      tags: parseTags(Array.isArray(raw.tags) ? raw.tags.filter((x): x is string => typeof x === 'string') : []),
      message: str(raw.message, 600) ?? fallback.message,
    }
  } catch {
    return fallback
  }
}

export function saveDraft(teamId: string, draft: Draft): void {
  try {
    localStorage.setItem(draftKey(teamId), JSON.stringify(draft))
  } catch {
    // Private mode or full storage (a big PC picture): keep the rest without the picture.
    try {
      const light = { ...draft, design: { ...draft.design, backdrop: { ...draft.design.backdrop, image: null } } }
      localStorage.setItem(draftKey(teamId), JSON.stringify(light))
    } catch { /* the next announcement starts blank */ }
  }
}

export { CARD_BACKGROUNDS, FREE_TRAIT_MAX }
