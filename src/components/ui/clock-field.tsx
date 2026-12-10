import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatClock, parseClock } from '@/lib/youtubeEmbed'
import './game-controls.css'

/**
 * 07/12 (user: « devoir cliquer sur minute et seconde »): a video time typed as « m:ss » or « h:mm:ss » — no steppers.
 * Value: seconds or null (empty). Invalid text stays as typed, outlined red, with its reason under it (aria-invalid,
 * aria-describedby). `chip`: shown as a gold time chip (the captured time) that becomes the field on a click.
 */
export function ClockField({ value, onChange, label, invalidText, placeholder = 'm:ss', chip = false, clearLabel, className, id }: {
  value: number | null
  onChange: (sec: number | null) => void
  label: string
  invalidText: string
  placeholder?: string
  chip?: boolean
  clearLabel?: string
  className?: string
  id?: string
}) {
  const [text, setText] = useState(value == null ? '' : formatClock(value))
  const [editing, setEditing] = useState(!chip)
  const [invalid, setInvalid] = useState(false)
  useEffect(() => { setText(value == null ? '' : formatClock(value)); setInvalid(false) }, [value])
  const errId = `${id ?? label.replace(/\W+/g, '-')}-err`

  const commit = () => {
    const raw = text.trim()
    if (!raw) { setInvalid(false); onChange(null); if (chip) setEditing(false); return }
    const sec = parseClock(raw)
    if (sec == null) { setInvalid(true); return }
    setInvalid(false)
    onChange(sec)
    if (chip) setEditing(false)
  }

  if (chip && !editing && value != null) {
    return (
      <span className={cn('cf-chip', className)}>
        <button type="button" className="cf-chip-time" aria-label={`${label} : ${formatClock(value)}`} onClick={() => setEditing(true)}>{formatClock(value)}</button>
        {clearLabel && <button type="button" className="cf-chip-x" aria-label={clearLabel} title={clearLabel} onClick={() => onChange(null)}><X className="h-3 w-3" /></button>}
      </span>
    )
  }
  return (
    <span className={cn('relative inline-flex flex-col', className)}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        autoFocus={chip && editing}
        value={text}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errId : undefined}
        onChange={(e) => { setText(e.target.value); if (invalid) setInvalid(false) }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } if (e.key === 'Escape' && chip) { setText(value == null ? '' : formatClock(value)); setEditing(false) } }}
        className={cn('cf-input', invalid && 'cf-invalid')}
      />
      {invalid && <span id={errId} role="alert" className="absolute left-0 top-full mt-0.5 whitespace-nowrap text-[11px] font-medium text-grave">{invalidText}</span>}
    </span>
  )
}
