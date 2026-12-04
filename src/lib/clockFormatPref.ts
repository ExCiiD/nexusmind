/**
 * Lot 25 (04/12/2026, DECISIONS « Lot 25 validé »): the clock format chosen by the player, 12 h (AM/PM) or 24 h.
 * App-side only. Desktop: a synced UserPreference (key CLOCK_FORMAT_KEY), read by getUser and written by
 * updateUser({ clockFormat }), so it follows the player on their devices like the Review player's filters. Web: the
 * browser's localStorage (the web app has no preference storage), read and written with the helpers below.
 * 'auto' follows the app's language: 24 h in French, 12 h in English.
 */
export const CLOCK_FORMAT_KEY = 'clockFormat'
export const CLOCK_FORMAT_STORAGE_KEY = 'ascend.clockFormat'

export type ClockFormat = 'auto' | '24h' | '12h'
export const DEFAULT_CLOCK_FORMAT: ClockFormat = 'auto'

/** Stored value (JSON text, plain text or nothing) → a format; anything else is the default. */
export function normalizeClockFormat(raw: unknown): ClockFormat {
  let v: unknown = raw
  if (typeof v === 'string' && v.startsWith('"')) {
    try { v = JSON.parse(v) } catch { v = null }
  }
  return v === '24h' || v === '12h' || v === 'auto' ? v : DEFAULT_CLOCK_FORMAT
}

/** The format to draw: the player's, or the language's for 'auto' (English → 12 h, anything else → 24 h). */
export function resolveClockFormat(pref: ClockFormat | null | undefined, language: string | undefined): '24h' | '12h' {
  const p = normalizeClockFormat(pref)
  if (p !== 'auto') return p
  return /^en\b/i.test(language ?? '') ? '12h' : '24h'
}

/** Intl options for a time of day in that format ({ hour, minute } plus the 12 / 24 h cycle). */
export function clockOptions(pref: ClockFormat | null | undefined, language: string | undefined): Intl.DateTimeFormatOptions {
  return resolveClockFormat(pref, language) === '12h'
    ? { hour: 'numeric', minute: '2-digit', hour12: true }
    : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
}

/** A time of day in the player's format: « 21:30 » or « 9:30 PM ». */
export function formatClock(date: Date | number | string, pref: ClockFormat | null | undefined, language: string | undefined): string {
  return new Intl.DateTimeFormat(language || undefined, clockOptions(pref, language)).format(new Date(date))
}

/** An hour on the Planning's axis: « 21h » / « 21:00 » in 24 h, « 9 PM » in 12 h. `hour` 0–23 (24 reads as midnight). */
export function formatAxisHour(hour: number, pref: ClockFormat | null | undefined, language: string | undefined): string {
  const h = ((Math.floor(hour) % 24) + 24) % 24
  if (resolveClockFormat(pref, language) === '24h') return /^fr\b/i.test(language ?? '') ? `${h}h` : `${String(h).padStart(2, '0')}:00`
  const twelve = h % 12 === 0 ? 12 : h % 12
  return `${twelve} ${h < 12 ? 'AM' : 'PM'}`
}

/** Web: the stored format (localStorage can be missing or throw: the default then). */
export function readClockFormatLocal(storage: Pick<Storage, 'getItem'> | null | undefined = globalThis.localStorage): ClockFormat {
  try { return normalizeClockFormat(storage?.getItem(CLOCK_FORMAT_STORAGE_KEY) ?? null) } catch { return DEFAULT_CLOCK_FORMAT }
}

/** Web: saves the format (a storage error loses it, never breaks the screen). */
export function writeClockFormatLocal(format: ClockFormat, storage: Pick<Storage, 'setItem'> | null | undefined = globalThis.localStorage): void {
  try { storage?.setItem(CLOCK_FORMAT_STORAGE_KEY, normalizeClockFormat(format)) } catch { /* private window, blocked storage */ }
}
