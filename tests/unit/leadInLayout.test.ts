import { describe, it, expect } from 'vitest'
import { dotAt, EVENT_DOT_GAP_PX, EVENT_LEAD_SEC, leadInLayout } from '../../src/lib/playerLayers'

const ev = (time: number, label = 'Kill', lead = EVENT_LEAD_SEC) => ({ time, label, leadFrom: Math.max(0, time - lead) })

describe('leadInLayout (10/12: lead-in band + event point)', () => {
  it('draws a band from the seek point to the event, and a point at the event', () => {
    const { bands, dots } = leadInLayout([ev(100, 'Kill', 20)], 0, 200, 1000)
    expect(bands).toEqual([{ left: 40, width: 10 }])
    expect(dots).toEqual([{ pct: 50, time: 100, items: [expect.objectContaining({ label: 'Kill' })] }])
  })
  it('a short lead-in on a long game keeps a visible band (5 px at least)', () => {
    const { bands } = leadInLayout([ev(1200)], 0, 2400, 700) // 5 s on 40 min: < 2 px
    expect(bands[0].width).toBeCloseTo((5 / 700) * 100, 5)
  })
  it('markers without a lead-in draw nothing', () => {
    expect(leadInLayout([{ time: 50, label: 'Note' }], 0, 100, 500)).toEqual({ bands: [], dots: [] })
  })
  it('a fight-heavy game: overlapping bands join, close points merge, nothing overlaps', () => {
    // 60 events: bursts of 6 kills within 12 s, every 40 s, over 40 minutes, on a 700 px track.
    const markers = Array.from({ length: 60 }, (_, i) => ev(Math.floor(i / 6) * 240 + 120 + (i % 6) * 2, `Kill ${i}`))
    const width = 700
    const { bands, dots } = leadInLayout(markers, 0, 2400, width)
    for (let i = 1; i < bands.length; i++) expect(bands[i].left).toBeGreaterThan(bands[i - 1].left + bands[i - 1].width)
    for (let i = 1; i < dots.length; i++) expect(((dots[i].pct - dots[i - 1].pct) / 100) * width).toBeGreaterThanOrEqual(EVENT_DOT_GAP_PX)
    expect(dots.reduce((n, d) => n + d.items.length, 0)).toBe(60)
    expect(dots).toHaveLength(10)
  })
  it('zoom: only the window is laid out, a band entering it is clipped at 0', () => {
    const { bands, dots } = leadInLayout([ev(105, 'A', 20), ev(500)], 100, 100, 400)
    expect(bands[0].left).toBe(0)
    expect(dots.map((d) => d.time)).toEqual([105])
  })
  it('dotAt finds the point under the pointer, not a far one', () => {
    const { dots } = leadInLayout([ev(100), ev(300)], 0, 400, 800)
    expect(dotAt(dots, 25.4, 800)?.items[0].time).toBe(100)
    expect(dotAt(dots, 40, 800)).toBeNull()
  })
})
