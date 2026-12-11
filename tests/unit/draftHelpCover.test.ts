import { describe, expect, it } from 'vitest'
import { coverHeight } from '../../web/src/draft/HelpBubbles'

// Audit beta.3 (firm rule: a bubble or a pill never covers anything half): the help stack hides whole empty cards only.
describe('help stack covers whole cards', () => {
  const ends = [80, 166, 252] // bottoms of the trailing empty cards, from the margin's top (80 px cards, 6 px gaps)
  it('ends at the bottom of the first card that holds the bubbles and the « +N aides » pill', () => {
    expect(coverHeight(ends, 60, 252)).toBe(80)
    expect(coverHeight(ends, 81, 252)).toBe(166)
    expect(coverHeight(ends, 166, 252)).toBe(166)
  })
  it('never goes past the margin', () => {
    expect(coverHeight(ends, 300, 252)).toBe(252)
    expect(coverHeight([], 60, 120)).toBe(120)
  })
})
