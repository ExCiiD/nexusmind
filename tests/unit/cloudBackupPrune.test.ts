import { describe, it, expect } from 'vitest'
import { backupsToPrune } from '../../electron/main/cloud/cloudBackupPrune'

const MB = 1024 * 1024
const b = (id: string, mb: number) => ({ id, storage_path: `u/${id}`, size_bytes: mb * MB })

describe('backupsToPrune', () => {
  it('keeps at most maxCount copies', () => {
    const rows = Array.from({ length: 12 }, (_, i) => b(`b${i}`, 0.02))
    expect(backupsToPrune(rows, 10, 250 * MB).map((r) => r.id)).toEqual(['b10', 'b11'])
  })

  it('keeps the account under the total, oldest pruned first', () => {
    const rows = [b('new', 100), b('mid', 100), b('old', 100), b('older', 10)]
    expect(backupsToPrune(rows, 10, 250 * MB).map((r) => r.id)).toEqual(['old'])
  })

  it('always keeps the newest copy, even alone above the total', () => {
    expect(backupsToPrune([b('big', 200), b('prev', 100)], 10, 150 * MB).map((r) => r.id)).toEqual(['prev'])
  })

  it('treats a missing size as 0', () => {
    expect(backupsToPrune([{ id: 'a', storage_path: 'u/a', size_bytes: null }, b('b', 1)], 10, 250 * MB)).toEqual([])
  })
})
