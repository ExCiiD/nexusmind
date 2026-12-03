import { describe, expect, it } from 'vitest'
import { convExtras } from '@/components/TeamSession/conversionExtras'

describe('conversionExtras', () => {
  it('keeps null as « not read » (custom game without plates), never 0', () => {
    expect(convExtras({ enemyCampsTaken: 2, platesTaken: null })).toEqual({ enemyCamps: 2, plates: null })
    expect(convExtras({ enemyCampsTaken: 0, platesTaken: 0 })).toEqual({ enemyCamps: 0, plates: 0 })
  })
})
