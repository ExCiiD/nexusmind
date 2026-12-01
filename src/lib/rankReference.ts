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
  const t = pickReference(file as unknown as RankReferenceFile, now.getUTCFullYear())
  // 02/12: the frozen lobbies are the developer's lobbies, not the user's level. They are labelled as a sample, and
  // « joueurs de ton niveau » belongs to the table each user builds from their own lobbies (source 'local').
  return t && t.source === 'lobbies' ? { ...t, labelKey: 'refonte.reference.frozen' } : t
}

/**
 * 02/12: the reference the screens should show. On the desktop, the user's own (built from their cached SoloQ lobbies,
 * electron/main/localRankReference.ts) once it has enough games; else, and on the web, the frozen table labelled as a
 * sample. Use this instead of currentReference() in the screens.
 */
export async function loadRankReference(): Promise<RankReferenceTable | null> {
  try {
    const api = (globalThis as { window?: { api?: { rankReferenceGet?: () => Promise<{ table: RankReferenceTable | null }> } } }).window?.api
    const got = await api?.rankReferenceGet?.()
    if (got?.table) return got.table
  } catch { /* the frozen table below */ }
  return currentReference()
}
