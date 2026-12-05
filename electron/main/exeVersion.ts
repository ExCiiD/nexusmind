/**
 * 05/12: the « FileVersion » of a Windows executable, read in its version resource without running it (as ReplayBook
 * reads League of Legends.exe's version to check a replay's patch with the client closed). Reads the file once per
 * modification time; null when the resource is not found. Never throws.
 */
import { readFileSync, statSync } from 'node:fs'

const cache = new Map<string, { mtimeMs: number; version: string | null }>()
const KEY = Buffer.from('FileVersion\0', 'utf16le')

/** The version string that follows « FileVersion » in a VS_VERSION_INFO block (UTF-16LE, 4-byte aligned). */
export function fileVersionIn(buf: Buffer): string | null {
  let at = buf.lastIndexOf(KEY)
  while (at >= 0) {
    let i = at + KEY.length
    while (i % 4 !== 0) i++ // the value starts on a 32-bit boundary
    const end = buf.indexOf(Buffer.from([0, 0]), i)
    if (end > i) {
      // An odd index would split a UTF-16 unit: align the end on the code unit.
      const stop = (end - i) % 2 === 0 ? end : end + 1
      const v = buf.subarray(i, stop).toString('utf16le').trim()
      if (/^\d{1,3}(\.\d{1,6}){1,3}$/.test(v)) return v
    }
    at = at > 0 ? buf.lastIndexOf(KEY, at - 1) : -1
  }
  return null
}

export function exeFileVersion(path: string): string | null {
  try {
    const { mtimeMs, size } = statSync(path)
    const hit = cache.get(path)
    if (hit && hit.mtimeMs === mtimeMs) return hit.version
    // The version resource is in the resource section, near the end of the file: the last 8 MB are enough.
    const buf = readFileSync(path)
    const tail = size > 8 * 1024 * 1024 ? buf.subarray(size - 8 * 1024 * 1024) : buf
    const version = fileVersionIn(tail) ?? fileVersionIn(buf)
    cache.set(path, { mtimeMs, version })
    return version
  } catch {
    return null
  }
}
