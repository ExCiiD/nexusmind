/**
 * Lot 25 (DECISIONS 04/12): the time format, 0-23 h (« 19:30 ») or AM/PM (« 7:30 PM »), chosen in Paramètres ›
 * Apparence. By default it follows the language: 0-23 h in French, AM/PM in English. It applies to the Planning (Start /
 * End fields, the grid's hours and cards), the session sheets, the reminders and the .ics exports. Pure, tested.
 * Back's preference key is `clockFormat` (rapport Planning, rôles du staff § 5); the hook reads it from the user when
 * present, else from this device.
 */
export type ClockFormat = 'auto' | '24h' | '12h'
export type ClockMode = '24h' | '12h'

export const CLOCK_FORMATS: readonly ClockFormat[] = ['auto', '24h', '12h']

export const isClockFormat = (v: unknown): v is ClockFormat => v === 'auto' || v === '24h' || v === '12h'

/** 'auto' → 0-23 h for French (and any other language but English), AM/PM for English. */
export function clockModeOf(format: ClockFormat | null | undefined, language: string): ClockMode {
  if (format === '24h' || format === '12h') return format
  return language.toLowerCase().startsWith('en') ? '12h' : '24h'
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Minutes since midnight (any day: 1590 is 02:30) → « 19:30 » or « 7:30 PM ». */
export function formatMinutes(min: number, mode: ClockMode): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  const h = Math.floor(m / 60), mm = m % 60
  if (mode === '24h') return `${pad(h)}:${pad(mm)}`
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${pad(mm)} ${h < 12 ? 'AM' : 'PM'}`
}

/** The grid's hour labels: « 19:00 » or « 7 PM ». */
export function formatHour(hour: number, mode: ClockMode): string {
  const h = ((hour % 24) + 24) % 24
  if (mode === '24h') return `${pad(h)}:00`
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`
}

/** A date's clock time in the format. */
export const formatTime = (d: Date, mode: ClockMode) => formatMinutes(d.getHours() * 60 + d.getMinutes(), mode)

/** « 19:00 – 21:00 » / « 7:00 PM – 9:00 PM ». */
export const formatRange = (a: Date, b: Date, mode: ClockMode) => `${formatTime(a, mode)} – ${formatTime(b, mode)}`

/**
 * What a person types in a time field → minutes since midnight, or null when it is not a time: « 19:30 », « 1930 »,
 * « 19h30 », « 19 », « 7:30 PM », « 7pm », « 12 AM » (0:00).
 */
export function parseClock(text: string): number | null {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ')
  const m = s.match(/^(\d{1,2})(?:\s*[:h.]\s*(\d{1,2})|(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?$/)
  if (!m) return null
  let h = Number(m[1])
  const mm = Number(m[2] ?? m[3] ?? 0)
  const ampm = m[4]?.[0] ?? null
  if (mm > 59) return null
  if (ampm) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (ampm === 'p' ? 12 : 0)
  } else if (h > 24 || (h === 24 && mm > 0)) return null
  return h * 60 + mm
}
