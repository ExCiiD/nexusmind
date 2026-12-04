import { describe, expect, it } from 'vitest'
import { mainColorOf } from '@/lib/logoColor'

const px = (list: Array<[number, number, number, number, number]>) => {
  const out: number[] = []
  for (const [r, g, b, a, n] of list) for (let i = 0; i < n; i++) out.push(r, g, b, a)
  return out
}

describe('mainColorOf (the reward frame takes the logo’s main colour)', () => {
  it('a blue logo on a transparent ground: its blue', () => {
    expect(mainColorOf(px([[0, 0, 0, 0, 300], [30, 90, 220, 255, 100]]))).toBe('#1e5adc')
  })
  it('the most present hue wins over a small accent, white and black left out', () => {
    const c = mainColorOf(px([[220, 40, 40, 255, 80], [40, 200, 60, 255, 20], [255, 255, 255, 255, 200], [5, 5, 5, 255, 200]]))
    expect(c).toBe('#dc2828')
  })
  it('a grey, black and white logo, or nothing opaque: no colour (the frame unchanged)', () => {
    expect(mainColorOf(px([[128, 128, 128, 255, 100], [255, 255, 255, 255, 50], [0, 0, 0, 255, 50]]))).toBeNull()
    expect(mainColorOf(px([[200, 30, 30, 0, 100]]))).toBeNull()
  })
  it('a colour on a sliver of the logo only: no colour', () => {
    expect(mainColorOf(px([[220, 40, 40, 255, 2], [128, 128, 128, 255, 200]]))).toBeNull()
  })
})
