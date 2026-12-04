/**
 * DECISIONS 04/12 « Liserés et fonds du Lobby débloqués par niveau »: the user's Midjourney renders (webp 800 × 1400,
 * white on pure black), sorted by the Chief (index: assets/sources/midjourney-04-12/INDEX.tsv):
 *  - trims/        : 63 liserés, 16 styles (classique, ornement, egyptien, solaire, nuages, hextech, celeste, asiatique,
 *                    arcane, baroque, sigils, eclat, cristal, celtique, art-deco, gothique), 3 or 4 variants each;
 *  - backgrounds/  : line backgrounds (bracket ×4, rayons ×4, arene-hextech, lauriers, couronnes);
 *  - reward-frames/: the reward cards' frames (or, argent, bronze, acier).
 * Each file is its own asset (hashed by Vite, fetched only when shown): the id is the file name without « .webp ».
 */
const byName = (files: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]))

export const TRIM_ART_URLS = byName(import.meta.glob('../../assets/cards/trims/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
export const BACKGROUND_ART_URLS = byName(import.meta.glob('../../assets/cards/backgrounds/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
export const REWARD_FRAME_URLS = byName(import.meta.glob('../../assets/cards/reward-frames/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
/** The same frames cut out (the black around them transparent: .harness/_frameshapes.mjs); their alpha is the card's silhouette. */
/** The same frames with their central window transparent too (the metal opaque): drawn over the liseré. */
export const REWARD_FRAME_WIN_URLS = byName(import.meta.glob('../../assets/cards/reward-frames/win/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
export const REWARD_FRAME_CUT_URLS = byName(import.meta.glob('../../assets/cards/reward-frames/cut/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
/**
 * A verso's own frame (the user's renders, reward-frames/back; the 1st place's, 04/12), cut out by .harness/_frameshapes.mjs:
 * back/cut = the frame alone (outside and central window transparent, the metal's hollows opaque), back/shape = its outer
 * silhouette (clips the background).
 */
export const REWARD_FRAME_BACK_URLS = byName(import.meta.glob('../../assets/cards/reward-frames/back/cut/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
export const REWARD_FRAME_BACK_SHAPE_URLS = byName(import.meta.glob('../../assets/cards/reward-frames/back/shape/*.webp', { eager: true, import: 'default' }) as Record<string, string>)

/** A white-on-black render drawn over a card: the black goes (screen blend), the white stays. */
export const RENDER_BLEND = 'screen' as const
