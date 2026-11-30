/**
 * Dates typed by hand follow the APP's language, not the browser's (an `<input type="date">` shows the browser's
 * format: mm/dd/yyyy in a French app launched from an English system). French: jj/mm/aaaa, English: mm/dd/yyyy.
 * The value stays ISO (yyyy-mm-dd).
 */
export const dateOrder = (lang: string): 'dmy' | 'mdy' => (lang.toLowerCase().startsWith('en') ? 'mdy' : 'dmy')

export const datePlaceholder = (lang: string): string => (dateOrder(lang) === 'mdy' ? 'mm/dd/yyyy' : 'jj/mm/aaaa')

export function formatDateInput(iso: string, lang: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!m) return ''
  return dateOrder(lang) === 'mdy' ? `${m[2]}/${m[3]}/${m[1]}` : `${m[3]}/${m[2]}/${m[1]}`
}

/** '' for an empty entry, null for one that is not a real date, else the ISO date. */
export function parseDateInput(text: string, lang: string): string | '' | null {
  const s = text.trim()
  if (!s) return ''
  const m = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})$/.exec(s)
  if (!m) return null
  const [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const [day, month] = dateOrder(lang) === 'mdy' ? [b, a] : [a, b]
  const d = new Date(Date.UTC(y, month - 1, day))
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return d.toISOString().slice(0, 10)
}
