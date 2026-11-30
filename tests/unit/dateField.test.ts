import { describe, expect, it } from 'vitest'
import { formatDateInput, parseDateInput } from '@/lib/dateField'

describe('date field', () => {
  it('reads the order of the app language', () => {
    expect(parseDateInput('02/12/2026', 'fr')).toBe('2026-12-02')
    expect(parseDateInput('02/12/2026', 'en')).toBe('2026-02-12')
    expect(parseDateInput('2.12.2026', 'fr-FR')).toBe('2026-12-02')
  })
  it('refuses what is not a date and accepts an empty entry', () => {
    expect(parseDateInput('31/02/2026', 'fr')).toBeNull()
    expect(parseDateInput('hier', 'fr')).toBeNull()
    expect(parseDateInput('  ', 'fr')).toBe('')
  })
  it('writes an ISO date in the language order', () => {
    expect(formatDateInput('2026-12-02', 'fr')).toBe('02/12/2026')
    expect(formatDateInput('2026-12-02', 'en')).toBe('12/02/2026')
    expect(formatDateInput('', 'en')).toBe('')
  })
})
