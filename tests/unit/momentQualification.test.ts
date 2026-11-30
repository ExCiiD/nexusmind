import { describe, expect, it } from 'vitest'
import { causeOfKey, CAUSES } from '@/lib/momentQualification'

describe('moment qualification keys', () => {
  it('maps 1 to 4 to the four causes, in order', () => {
    expect([1, 2, 3, 4].map((n) => causeOfKey(String(n)))).toEqual([...CAUSES])
  })
  it('ignores any other key', () => {
    for (const k of ['0', '5', 'a', 'Enter', '']) expect(causeOfKey(k)).toBeNull()
  })
})
