/** Export des stats: number words for cards and KPIs in the export's language (pure, no i18n instance). */
import type { ExportLang } from './types'

export const num = (v: number | null | undefined, digits: number, lang: ExportLang): string =>
  v == null || !Number.isFinite(v) ? '—' : v.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const pct = (v: number | null | undefined, lang: ExportLang): string => (v == null || !Number.isFinite(v) ? '—' : `${num(v, 0, lang)}${lang === 'fr' ? ' %' : '%'}`)

/** Signed delta: « +0,6 », « −2 pts »; null when one side is missing. */
export function delta(now: number | null | undefined, before: number | null | undefined, digits: number, lang: ExportLang, unit = ''): { text: string; up: boolean } | null {
  if (now == null || before == null || !Number.isFinite(now) || !Number.isFinite(before)) return null
  const d = now - before
  const r = Math.round(d * 10 ** digits) / 10 ** digits
  return { text: `${r >= 0 ? '+' : '−'}${num(Math.abs(r), digits, lang)}${unit}`, up: r >= 0 }
}

/** « 2 nov. » / « Nov 2 » for a week's first day. */
export const shortDate = (iso: string | number, lang: ExportLang): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { day: 'numeric', month: 'short' })
}

/** Monday 00:00 (local) of the week holding `t`. */
export function weekStart(t: number): number {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}

/** The role as a word on a card (Riot's TOP / JUNGLE / MIDDLE / BOTTOM / UTILITY and the app's own spellings). */
export function roleWord(r: string | null | undefined): string {
  const k = (r ?? '').toLowerCase()
  if (/top/.test(k)) return 'Top'
  if (/jun|jgl/.test(k)) return 'Jungle'
  if (/mid/.test(k)) return 'Mid'
  if (/bot|adc|carry/.test(k)) return 'ADC'
  if (/sup|util/.test(k)) return 'Support'
  return r ?? ''
}
