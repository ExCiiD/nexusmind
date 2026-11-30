/**
 * The rank reference frozen in the app (src/lib/rankReference.json, built by scripts/build-rank-reference.ts). Read
 * locally on the desktop and the web: no request, no hosting. See rankReferenceCore.ts for the sources and the rules.
 */
import file from './rankReference.json'
import { pickReference, type RankReferenceFile, type RankReferenceTable } from './rankReferenceCore'

export * from './rankReferenceCore'

/**
 * The reference of the current season: the Emerald II sample when it exists, else the cache lobbies (« joueurs de ton
 * niveau »). Null when no table is for this season (the radar then keeps its fixed scales).
 */
export function currentReference(now: Date = new Date()): RankReferenceTable | null {
  return pickReference(file as unknown as RankReferenceFile, now.getUTCFullYear())
}
