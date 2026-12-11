// Drafter lot 10, Cyber L10-3: one open of the file, then every check and the read go through that handle. A file that grows
// between the size check and the read cannot slip past the cap, and a special file (a pipe, a device) is refused.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs'

export type CappedRead = { text: string } | { error: 'tooBig' | 'notFile' }

export function readCappedFile(path: string, maxBytes: number): CappedRead {
  const fd = openSync(path, 'r')
  try {
    const st = fstatSync(fd)
    if (!st.isFile()) return { error: 'notFile' }
    if (st.size > maxBytes) return { error: 'tooBig' }
    // never more than the cap plus one byte, whatever the file becomes meanwhile
    const buf = Buffer.alloc(maxBytes + 1)
    let n = 0
    for (;;) {
      const r = readSync(fd, buf, n, buf.length - n, null)
      if (r === 0) break
      n += r
      if (n > maxBytes) return { error: 'tooBig' }
    }
    return { text: buf.subarray(0, n).toString('utf8') }
  } finally {
    closeSync(fd)
  }
}
