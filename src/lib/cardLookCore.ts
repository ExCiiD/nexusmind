/**
 * Look of the player cards (Espace d'équipe) and of the looking-for-team
 * announcements: which line pattern sits over the glow, and the same
 * filters as Settings → Appearance (colour filter, blur, dark ↔ light).
 * Pure: the styles come from here, the choice is kept per device.
 */

/** Line patterns (src/assets/cards/*.svg), the original first. */
export const CARD_BACKGROUNDS = ['topo', 'hextech', 'ripples', 'currents', 'shards', 'constellation', 'circuit',
  'river', 'jungle-paths', 'pit', 'lane-top', 'lane-mid', 'lane-bot', 'contours', 'strata', 'grid', 'fault', 'waves', 'towers',
] as const
export type CardBackgroundId = (typeof CARD_BACKGROUNDS)[number]

/** How strongly each pattern shows: the sparse ones a little more. */
export const CARD_PATTERN_OPACITY: Record<CardBackgroundId, number> = {
  // Tuned with Graphic Design's new backgrounds (19/11/2026).
  topo: 0.14,
  hextech: 0.12,
  ripples: 0.14,
  currents: 0.15,
  shards: 0.14,
  constellation: 0.16,
  circuit: 0.15,
  // Lot 9 (30/11), Graphic Design: map, terrain and structure patterns.
  river: 0.15,
  'jungle-paths': 0.18,
  pit: 0.14,
  'lane-top': 0.16,
  'lane-mid': 0.16,
  'lane-bot': 0.16,
  contours: 0.13,
  strata: 0.14,
  grid: 0.15,
  fault: 0.15,
  waves: 0.15,
  towers: 0.18,
}

/** Lot 18: the default frame of a card without an award frame, three thin liserés inside the card (02/12: keep the 3).
 *  Asiatique is the default (DECISIONS 03/12), listed first; a look already saved keeps its own choice. */
export const DEFAULT_FRAMES = ['asiatique', 'ancien', 'hextech'] as const
export type DefaultFrameId = (typeof DEFAULT_FRAMES)[number]

/**
 * DECISIONS 04/12 « Liserés et fonds du Lobby débloqués par niveau »: the user's Midjourney renders (white on black,
 * src/assets/cards/trims and backgrounds), extra options of « Apparence des cartes ». They sit in their own fields
 * (`trim`, `artBackground`), which override the classic ones when set: a saved look keeps working, and what reads the
 * classic fields (the LFT poster) is unchanged.
 */
export const CARD_TRIMS = ["arcane-1","arcane-2","arcane-3","arcane-4","art-deco-1","art-deco-2","art-deco-3","art-deco-4","asiatique-1","asiatique-2","asiatique-3","asiatique-4","baroque-1","baroque-2","baroque-3","baroque-4","celeste-1","celeste-2","celeste-3","celeste-4","celtique-1","celtique-2","celtique-3","celtique-4","classique-1","classique-2","classique-3","classique-4","cristal-1","cristal-2","cristal-3","cristal-4","eclat-1","eclat-2","eclat-3","egyptien-1","egyptien-2","egyptien-3","egyptien-4","gothique-1","gothique-2","gothique-3","gothique-4","hextech-1","hextech-2","hextech-3","hextech-4","nuages-1","nuages-2","nuages-3","nuages-4","ornement-1","ornement-2","ornement-3","ornement-4","sigils-1","sigils-2","sigils-3","sigils-4","solaire-1","solaire-2","solaire-3","solaire-4"] as const
export type CardTrimId = (typeof CARD_TRIMS)[number]
export const CARD_ART_BACKGROUNDS = ["arene-hextech-1","bracket-1","bracket-2","bracket-3","bracket-4","couronnes-1","lauriers-1","rayons-1","rayons-2","rayons-3","rayons-4"] as const
export type CardArtBackgroundId = (typeof CARD_ART_BACKGROUNDS)[number]

/** A trim's style (« classique-2 » → « classique »). */
export const trimStyleOf = (id: string) => id.replace(/-\d+$/, '')
export const TRIM_STYLES = [...new Set(CARD_TRIMS.map(trimStyleOf))]

/**
 * The Ascend level each new option opens at (like the profile icons' minLevel; the tiers: recrue 1, initié 3, adepte 6,
 * stratège 10, virtuose 15, sage 20, oracle 27, légende 35). PROPOSAL, to validate. The classic patterns and liserés of
 * the Lobby stay free (level 1): nobody loses a setting.
 */
export const TRIM_STYLE_LEVEL: Record<string, number> = {
  classique: 1, ornement: 1,
  nuages: 3, celtique: 3,
  asiatique: 6, 'art-deco': 6,
  hextech: 10, egyptien: 10,
  baroque: 15, sigils: 15,
  arcane: 20, gothique: 20,
  celeste: 27, cristal: 27,
  solaire: 35, eclat: 35,
}
export const ART_BACKGROUND_LEVEL: Record<string, number> = {
  'bracket-1': 1, 'bracket-2': 1,
  'bracket-3': 3, 'lauriers-1': 3,
  'bracket-4': 6, 'couronnes-1': 6,
  'arene-hextech-1': 10, 'rayons-1': 10,
  'rayons-2': 15,
  'rayons-3': 20,
  'rayons-4': 35,
}
export const trimLevel = (id: string) => TRIM_STYLE_LEVEL[trimStyleOf(id)] ?? 1
export const artBackgroundLevel = (id: string) => ART_BACKGROUND_LEVEL[id] ?? 1

export interface CardLook {
  /** The frame of the cards that wear no award frame. */
  defaultFrame: DefaultFrameId
  /** One of the user's liserés (overrides `defaultFrame` when set). */
  trim?: CardTrimId | null
  /** One of the user's backgrounds (overrides `background` when set). */
  artBackground?: CardArtBackgroundId | null
  background: CardBackgroundId
  /** Colour filter over the background (colour blend), `#rrggbb`. */
  tintColor: string
  /** 0 = none, 100 = fully recoloured. */
  tintStrength: number
  /** px of blur on the background. */
  blur: number
  /** -100 = dark, 0 = as drawn, 100 = light. */
  light: number
}

export const DEFAULT_CARD_LOOK: CardLook = { defaultFrame: 'asiatique', trim: null, artBackground: null, background: 'topo', tintColor: '#3EC2D4', tintStrength: 0, blur: 0, light: 0 }

export const CARD_LOOK_LIMITS = { blur: 12, light: 100 } as const

const HEX = /^#[0-9a-f]{6}$/i
const num = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback

/** A stored look, garbage replaced by the defaults. */
export function sanitizeCardLook(raw: unknown): CardLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof CardLook, unknown>>
  const d = DEFAULT_CARD_LOOK
  return {
    defaultFrame: (DEFAULT_FRAMES as readonly unknown[]).includes(r.defaultFrame) ? (r.defaultFrame as DefaultFrameId) : d.defaultFrame,
    trim: (CARD_TRIMS as readonly unknown[]).includes(r.trim) ? (r.trim as CardTrimId) : null,
    artBackground: (CARD_ART_BACKGROUNDS as readonly unknown[]).includes(r.artBackground) ? (r.artBackground as CardArtBackgroundId) : null,
    background: (CARD_BACKGROUNDS as readonly unknown[]).includes(r.background) ? (r.background as CardBackgroundId) : d.background,
    tintColor: typeof r.tintColor === 'string' && HEX.test(r.tintColor) ? r.tintColor.toUpperCase() : d.tintColor,
    tintStrength: num(r.tintStrength, 0, 100, d.tintStrength),
    blur: num(r.blur, 0, CARD_LOOK_LIMITS.blur, d.blur),
    light: num(r.light, -CARD_LOOK_LIMITS.light, CARD_LOOK_LIMITS.light, d.light),
  }
}

export interface CardLookStyle {
  /** CSS filter on the background layers (not the text). */
  filter: string
  /** Colour layer over the background, blended with `mix-blend-mode: color`. */
  tint: { color: string; opacity: number } | null
}

/**
 * CSS for a look. `scale` turns the blur from card pixels into the size
 * drawn (a 1920 px announcement needs more blur than a 200 px card).
 */
export function cardLookStyle(look: CardLook, scale = 1): CardLookStyle {
  const parts: string[] = []
  if (look.blur > 0) parts.push(`blur(${+(look.blur * scale).toFixed(2)}px)`)
  // Light: 0.4 at -100, 1.6 at +100; a little saturation follows it.
  if (look.light !== 0) parts.push(`brightness(${+(1 + look.light * 0.006).toFixed(3)})`, `saturate(${+(1 + look.light * 0.002).toFixed(3)})`)
  return {
    filter: parts.length ? parts.join(' ') : 'none',
    tint: look.tintStrength > 0 ? { color: look.tintColor, opacity: look.tintStrength / 100 } : null,
  }
}
