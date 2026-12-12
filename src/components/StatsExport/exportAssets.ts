/**
 * Export des stats: what the card SVG embeds, inlined by Vite as data: URLs. Imported only through loadBaseAssets()
 * (a dynamic import), so this chunk loads on the first export and never with the app.
 */
import fontSans from '@/assets/fonts/sofia-sans-latin.woff2?inline'
import fontCond from '@/assets/fonts/sofia-sans-condensed-latin.woff2?inline'
import mark from '@/assets/brand/ascend-marque-or.svg?inline'
import top from '@/assets/roles/top-gold.svg?inline'
import jungle from '@/assets/roles/jungle-gold.svg?inline'
import mid from '@/assets/roles/mid-gold.svg?inline'
import bot from '@/assets/roles/bot-gold.svg?inline'
import support from '@/assets/roles/support-gold.svg?inline'
import type { CardAssets } from '@/lib/statsExport/card'

export const EXPORT_ASSETS: Omit<CardAssets, 'champions'> = { fontSans, fontCond, mark, roles: { top, jungle, mid, bot, support } }
