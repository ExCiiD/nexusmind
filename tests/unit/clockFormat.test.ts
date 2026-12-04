import { describe, expect, it } from 'vitest'
import { clockModeOf, formatHour, formatMinutes, formatRange, parseClock } from '../../src/lib/clockFormat'

describe('Lot 25 · time format', () => {
  it('follows the language by default: 0-23 h in French, AM/PM in English', () => {
    expect(clockModeOf('auto', 'fr')).toBe('24h')
    expect(clockModeOf('auto', 'en-GB')).toBe('12h')
    expect(clockModeOf(null, 'fr-FR')).toBe('24h')
    expect(clockModeOf('12h', 'fr')).toBe('12h')
    expect(clockModeOf('24h', 'en')).toBe('24h')
  })

  it('writes the minutes, the hours and a range in each format', () => {
    expect(formatMinutes(19 * 60 + 30, '24h')).toBe('19:30')
    expect(formatMinutes(19 * 60 + 30, '12h')).toBe('7:30 PM')
    expect(formatMinutes(0, '12h')).toBe('12:00 AM')
    expect(formatMinutes(12 * 60, '12h')).toBe('12:00 PM')
    expect(formatMinutes(1590, '24h')).toBe('02:30')
    expect(formatHour(19, '12h')).toBe('7 PM')
    expect(formatHour(0, '12h')).toBe('12 AM')
    expect(formatHour(7, '24h')).toBe('07:00')
    expect(formatRange(new Date(2026, 11, 2, 19), new Date(2026, 11, 2, 21), '12h')).toBe('7:00 PM – 9:00 PM')
  })

  it('reads what a person types in either format', () => {
    expect(parseClock('19:30')).toBe(1170)
    expect(parseClock('1930')).toBe(1170)
    expect(parseClock('19h30')).toBe(1170)
    expect(parseClock('19')).toBe(1140)
    expect(parseClock('7:30 PM')).toBe(1170)
    expect(parseClock('7pm')).toBe(1140)
    expect(parseClock('12 am')).toBe(0)
    expect(parseClock('12:15 p.m.')).toBe(735)
    expect(parseClock('24:00')).toBe(1440)
    expect(parseClock('25:00')).toBeNull()
    expect(parseClock('13 pm')).toBeNull()
    expect(parseClock('7:75')).toBeNull()
    expect(parseClock('soir')).toBeNull()
  })
})
