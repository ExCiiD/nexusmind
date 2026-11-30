import i18n from '@/i18n/config'

/**
 * Numbers and dates as the APP writes them. The language is the app's (i18n), never the browser's or Windows':
 * an English Windows with the app in French must still show « 7,4 » and « 29 nov. » (REVUE_V2 V-4, V-7).
 * Use these everywhere a number or a date reaches the screen; `.toFixed()` / `toLocaleString(undefined)` are for code.
 */
export const appLocale = (): string => (i18n.language || 'fr').slice(0, 2) === 'en' ? 'en-US' : 'fr-FR'

/** `nf(7.43, 1)` → « 7,4 » (fr) / « 7.4 » (en). Without `digits`: at most 2 decimals, thousands grouped. */
export function nf(v: number, digits?: number): string {
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString(appLocale(), digits == null ? { maximumFractionDigits: 2 } : { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

/** A date in the app's language. Default: « 29 nov. » (day + short month); pass options for another shape. */
export function fmtDate(d: Date | string | number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string {
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(appLocale(), opts)
}

/** Date and time in the app's language. */
export function fmtDateTime(d: Date | string | number, opts: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }): string {
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(appLocale(), opts)
}

/** A file size: « 4,8 Mo » in French, « 4.8 MB » in English. */
export function fmtBytes(bytes: number): string {
  const fr = appLocale().startsWith('fr')
  const [kb, mb, gb] = fr ? ['Ko', 'Mo', 'Go'] : ['KB', 'MB', 'GB']
  if (bytes < 1024) return `${nf(bytes, 0)} ${fr ? 'o' : 'B'}`
  if (bytes < 1048576) return `${nf(bytes / 1024, 1)} ${kb}`
  if (bytes < 1073741824) return `${nf(bytes / 1048576, 1)} ${mb}`
  return `${nf(bytes / 1073741824, 1)} ${gb}`
}
