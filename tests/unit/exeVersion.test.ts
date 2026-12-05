import { describe, expect, it } from 'vitest'
import { fileVersionIn } from '../../electron/main/exeVersion'

// 05/12: the game executable's version, read in its version resource (a replay opens with the League client closed).
describe('fileVersionIn', () => {
  /** A version resource entry as Windows writes it: the key, then zeros up to a 4-byte boundary, then the value. */
  const entry = (prefixBytes: number, version: string) => {
    const key = Buffer.from('FileVersion\0', 'utf16le')
    const before = prefixBytes + key.length
    const padding = (4 - (before % 4)) % 4
    return Buffer.concat([Buffer.alloc(prefixBytes, 7), key, Buffer.alloc(padding), Buffer.from(`${version}\0`, 'utf16le')])
  }

  it('reads the version after « FileVersion », aligned or not', () => {
    expect(fileVersionIn(entry(0, '16.23.841.8428'))).toBe('16.23.841.8428')
    expect(fileVersionIn(entry(102, '16.23.841.8428'))).toBe('16.23.841.8428')
  })

  it('gives nothing without a version resource', () => {
    expect(fileVersionIn(Buffer.from('no version here'))).toBeNull()
  })
})
