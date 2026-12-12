/**
 * Export des stats: the suggested caption under a posted image (maquette 3-image-reseaux.png). Written here from the
 * same figures as the card, no AI and no network; the person edits it freely before copying.
 */
import type { ExportSource } from './types'

export function suggestCaption(src: ExportSource, closing: string): string {
  const facts = (src.captionFacts ?? []).filter(Boolean).slice(0, 3)
  const body = facts.map((f) => (/[.!?]$/.test(f) ? f : `${f}.`)).join(' ')
  return [body, closing, '#LeagueOfLegends'].filter(Boolean).join(' ').trim()
}
