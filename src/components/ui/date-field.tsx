import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { datePlaceholder, formatDateInput, parseDateInput } from '@/lib/dateField'

/** A date typed as jj/mm/aaaa (French) or mm/dd/yyyy (English), whatever the browser's own language. Value: ISO or ''. */
export function DateField({ value, onChange, label, className }: { value: string; onChange: (iso: string) => void; label: string; className?: string }) {
  const { i18n } = useTranslation()
  const lang = i18n.language
  const [text, setText] = useState(formatDateInput(value, lang))
  const [invalid, setInvalid] = useState(false)
  useEffect(() => { setText(formatDateInput(value, lang)); setInvalid(false) }, [value, lang])
  const commit = (raw: string) => {
    const iso = parseDateInput(raw, lang)
    setInvalid(iso === null)
    if (iso !== null) onChange(iso)
  }
  return (
    <Input value={text} inputMode="numeric" autoComplete="off" placeholder={datePlaceholder(lang)} aria-label={label} aria-invalid={invalid} maxLength={10}
      className={`${className ?? ''} ${invalid ? 'border-hextech-red' : ''}`}
      onChange={(e) => { setText(e.target.value); if (!e.target.value.trim()) { setInvalid(false); onChange('') } }}
      onBlur={() => { commit(text); }} />
  )
}
