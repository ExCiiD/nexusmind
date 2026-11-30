import { describe, expect, it } from 'vitest'
import { SEVERITY, severityLevelOf, severityOfCost } from '@/lib/severity'

describe('severity vocabulary', () => {
  it('maps the stored values to the one scale', () => {
    expect(severityLevelOf(3)).toBe('fatale')
    expect(severityLevelOf(2)).toBe('grave')
    expect(severityLevelOf(1)).toBe('moyenne')
    expect(severityLevelOf(null)).toBe('grave')
    expect(SEVERITY.fatale.glyph).toBe('??')
    expect(SEVERITY.fatale.markerPx).toBeGreaterThan(SEVERITY.grave.markerPx)
  })
  it('reads the level from the cost, a lost objective weighing in', () => {
    expect(severityOfCost(1200)).toBe('fatale')
    expect(severityOfCost(300, 'major')).toBe('fatale')
    expect(severityOfCost(500)).toBe('grave')
    expect(severityOfCost(100, 'minor')).toBe('grave')
    expect(severityOfCost(200)).toBe('moyenne')
    expect(severityOfCost(50)).toBe('anodine')
  })
  it('keeps a missed opportunity out of the severities', () => {
    expect(SEVERITY.missed.stored).toBeNull()
  })
})
