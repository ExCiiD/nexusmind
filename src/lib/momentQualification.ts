/**
 * « C'était quoi ? » (refonte v2, mock-up 15): the player qualifies each moment of a review with one of four causes,
 * keys 1 to 4. The server has no field for it yet, so the choice is kept on this device only (to be moved to the
 * mistake itself when Back adds it, see the report of 30/11).
 */
export const CAUSES = ['vision', 'rotation', 'mechanics', 'team'] as const
export type Cause = (typeof CAUSES)[number]

const key = (mistakeId: string) => `ascend_qualify:${mistakeId}`

export function readCause(mistakeId: string): Cause | null {
  try {
    const v = localStorage.getItem(key(mistakeId))
    return (CAUSES as readonly string[]).includes(v ?? '') ? (v as Cause) : null
  } catch { return null }
}

export function writeCause(mistakeId: string, cause: Cause | null): void {
  try { if (cause) localStorage.setItem(key(mistakeId), cause); else localStorage.removeItem(key(mistakeId)) } catch { /* per-device convenience */ }
}

/** The cause for a pressed key, « 1 » to « 4 » (or null). */
export function causeOfKey(k: string): Cause | null {
  const i = Number(k)
  return Number.isInteger(i) && i >= 1 && i <= CAUSES.length ? CAUSES[i - 1] : null
}
