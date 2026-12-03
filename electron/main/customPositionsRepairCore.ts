/**
 * 03/12/2026 · local repair of the custom games stored before the position inference (Chief: two custom games of
 * 01/12 show the role « UNKNOWN » in the local History). Pure part: a cached match body of a custom game gets its
 * positions deduced again by the same rule as the capture (src/lib/customPositionsCore.ts), and the PC player's role
 * is read the way extractPlayerStats reads it. Ranked and normal bodies are never touched.
 */
import { applyCustomPositions, isCustomGame, type PositionFrame } from '../../src/lib/customPositionsCore'

/** The flag of this repair in `<userData>/local-repairs.json`: it runs once per PC. */
export const CUSTOM_POSITIONS_REPAIR_KEY = 'customPositions-2026-12-03'

const positionsOf = (match: any): string[] =>
  ((match?.info?.participants ?? []) as any[]).map((p) => `${p?.teamPosition ?? ''}|${p?.individualPosition ?? ''}`)

/**
 * The body with its positions deduced again, and whether a position changed. A body that is not a custom game, or
 * whose positions are already the deduced ones, comes back as it is (`changed: false`): running it twice changes
 * nothing.
 */
export function repairCustomBody(
  match: any, frames: readonly PositionFrame[] | null, rosterRoleOf?: (p: any) => string | null | undefined,
): { changed: boolean; match: any } {
  if (!isCustomGame(match) || !Array.isArray(match?.info?.participants)) return { changed: false, match }
  const copy = structuredClone(match)
  applyCustomPositions(copy, frames, rosterRoleOf)
  const before = positionsOf(match)
  const changed = positionsOf(copy).some((p, i) => p !== before[i])
  return changed ? { changed: true, match: copy } : { changed: false, match }
}

/** The role of the first of the PC's accounts found in the body (extractPlayerStats' rule), null when none plays. */
export function ownRole(match: any, ownPuuids: readonly string[]): string | null {
  const own = new Set(ownPuuids)
  const p = ((match?.info?.participants ?? []) as any[]).find((x) => x?.puuid && own.has(x.puuid))
  return p ? (p.teamPosition || p.individualPosition || 'UNKNOWN') : null
}
