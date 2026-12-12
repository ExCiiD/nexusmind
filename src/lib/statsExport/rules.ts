/**
 * Export des stats: the rules every export goes through (notes/export-stats/README.md § 2.4), in the shared code so no
 * screen can forget one.
 *  1. Rights: a source is built from what the screen holds (the screens do it, documented on their builder).
 *  2. No draft preparation: only the screens of EXPORT_SCREENS can build a source (types.ts).
 *  3. No opponent name in a public image unless the person ticks it, each time (not remembered).
 *  4. Transformative only (Riot rules): the Riot notice rides on every file; no raw match data is ever a column.
 */
import { EXPORT_SCREENS, type CardSpec, type ExportScreen } from './types'

export const RIOT_NOTICE = "Ascend isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."

export const isExportScreen = (s: string): s is ExportScreen => (EXPORT_SCREENS as readonly string[]).includes(s)

/** Column keys that would carry raw Riot data or draft preparation: refused by assertSafeColumns. */
const FORBIDDEN_KEY = /^(puuid|summonerId|accountId|raw|timeline|events|participants|matchJson|draft_?prep|prep|answers|comps|dossier)/i

export function assertSafeColumns(keys: readonly string[]): void {
  const bad = keys.find((k) => FORBIDDEN_KEY.test(k))
  if (bad) throw new Error(`statsExport: column « ${bad} » may not be exported`)
}

/** Rule 3: the card as it will be drawn, opponents' names replaced by the generic word unless `showOpponents`. */
export function publicCard(card: CardSpec, showOpponents: boolean, opponentWord: string): CardSpec {
  if (showOpponents || !card.table) return card
  return { ...card, table: { ...card.table, rows: card.table.rows.map((r) => (r.opponent ? { ...r, name: opponentWord, sub: undefined } : r)) } }
}

/** The KPIs the person kept on the card (« Personnaliser »), in the source's order; all of them by default. */
export function withKpis(card: CardSpec, keep: readonly number[] | null): CardSpec {
  if (!card.kpis || !keep) return card
  return { ...card, kpis: card.kpis.filter((_, i) => keep.includes(i)) }
}
