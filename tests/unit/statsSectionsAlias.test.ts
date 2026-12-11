import { describe, expect, it } from 'vitest'
import { STATS_SECTIONS, toStatsSection } from '@/pages/DetailedStats/StatsSections'

// DECISIONS 11/12 « Statistiques »: 8 → 6 sections; the merged ids still open their section.
describe('Statistiques › Analyse sections', () => {
  it('has the 6 sections in reading order', () => {
    expect(STATS_SECTIONS).toEqual(['semaine', 'gagner', 'champions', 'habitudes', 'tempo', 'moyennes'])
  })
  it('maps the merged ids to the section that holds them', () => {
    expect(toStatsSection('leviers')).toBe('gagner')
    expect(toStatsSection('profil')).toBe('habitudes')
    expect(toStatsSection('champions')).toBe('champions')
  })
  it('rejects anything else', () => {
    expect(toStatsSection('progress')).toBeNull()
    expect(toStatsSection('toString')).toBeNull()
    expect(toStatsSection(null)).toBeNull()
  })
})
