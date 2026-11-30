/**
 * 01/12/2026: a .rofl picked in Team › Scrim/Tournament stats is never sent whole (10-25 MB): only its first 64 bytes
 * and its last ≤ 4 MB + 4 bytes (the metadata JSON and its length), parsed in the main process
 * (electron/main/customGameImportCore.ts, same sizes).
 */
export const ROFL_HEAD_BYTES = 64
export const ROFL_TAIL_BYTES = 4 * 1024 * 1024 + 4

export const isRoflFileName = (name: string): boolean => /\.rofl$/i.test(name)

/** The two slices of a replay file, its size and last-modified time (≈ the end of the game). */
export async function roflSlices(file: Blob & { lastModified?: number }): Promise<{ head: Uint8Array; tail: Uint8Array; size: number; lastModified?: number }> {
  const head = new Uint8Array(await file.slice(0, ROFL_HEAD_BYTES).arrayBuffer())
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - ROFL_TAIL_BYTES)).arrayBuffer())
  return { head, tail, size: file.size, ...(typeof file.lastModified === 'number' ? { lastModified: file.lastModified } : {}) }
}
