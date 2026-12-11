import * as React from 'react'
import { Check, Copy, Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import './game-controls.css'

/**
 * 06/12 (user: « arrêter d'utiliser des formulaires génériques… on dirait une vieille app de ressources humaines »):
 * the app's own controls, in place of raw selects, checkboxes and number fields. Theme tokens only (the default
 * palette is « Obsidian & Molten Gold », `obsidian` in src/lib/themeV4.ts; every other theme follows). Every control is a real form control for assistive tech: radio
 * groups move with the arrow keys, toggles carry aria-pressed / aria-checked, everything has a visible focus ring.
 */

/** Moves focus and value inside a radio group with ← → ↑ ↓, Home and End. */
function radioKeys<T>(e: React.KeyboardEvent<HTMLElement>, ids: readonly T[], current: T, pick: (v: T) => void, enabled: (v: T) => boolean = () => true) {
  const order = ids.filter(enabled)
  if (order.length === 0) return
  const i = Math.max(0, order.indexOf(current))
  let next: T | null = null
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = order[(i + 1) % order.length]
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = order[(i - 1 + order.length) % order.length]
  else if (e.key === 'Home') next = order[0]
  else if (e.key === 'End') next = order[order.length - 1]
  if (next === null) return
  e.preventDefault()
  pick(next)
  const group = e.currentTarget.closest('[role=radiogroup]')
  const idx = ids.indexOf(next)
  requestAnimationFrame(() => group?.querySelectorAll<HTMLElement>('[role=radio]')[idx]?.focus())
}

/**
 * A min-to-N score (1 by default; 0 for the wellbeing check-in since 07/12) as rising segments (like a signal meter), not a dropdown: one click, the arrow keys, or the digit
 * keys. The fill runs from the low tone to the high tone so the value reads at a glance.
 */
export function PipScale({ label, value, onChange, min = 1, max = 5, lowLabel, highLabel, disabled, className, id }: {
  label: string
  value: number
  onChange: (v: number) => void
  /** The lowest step (1 by default). */
  min?: number
  max?: number
  lowLabel?: string
  highLabel?: string
  disabled?: boolean
  className?: string
  id?: string
}) {
  const steps = Array.from({ length: max - min + 1 }, (_, i) => i + min)
  const tone = value <= Math.ceil(max * 0.4) ? 'low' : value >= Math.ceil(max * 0.8) ? 'high' : 'mid'
  return (
    <div className={cn('gc-pips', className)} data-tone={tone}>
      <div className="flex items-baseline justify-between gap-2">
        <span id={id ? `${id}-label` : undefined} className="text-[13px] font-semibold text-ink-hi">{label}</span>
        <span className="gc-pips-value" aria-hidden>{value < min ? '–' : value}<span className="text-ink-low">/{max}</span></span>
      </div>
      <div
        role="radiogroup"
        aria-label={id ? undefined : label}
        aria-labelledby={id ? `${id}-label` : undefined}
        className="gc-pips-row"
      >
        {steps.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n}/${max}`}
            tabIndex={value === n || (value < min && n === min) ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(n)}
            onKeyDown={(e) => {
              const d = Number(e.key)
              if (Number.isInteger(d) && d >= min && d <= max) { e.preventDefault(); onChange(d); return }
              radioKeys(e, steps, value, onChange)
            }}
            className="gc-pip"
            data-on={n <= value || undefined}
            style={{ '--gc-h': `${40 + (60 * (n - min)) / Math.max(1, max - min)}%` } as React.CSSProperties}
          />
        ))}
      </div>
      {(lowLabel || highLabel) && (
        <div className="flex justify-between text-[11px] text-ink-low" aria-hidden><span>{lowLabel}</span><span>{highLabel}</span></div>
      )}
    </div>
  )
}

/** A role or option that is on or off: a chip with a check, gold when on. Replaces a checkbox and its label. */
export const ToggleChip = React.forwardRef<HTMLButtonElement, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> & {
  pressed: boolean
  onPressedChange: (next: boolean) => void
}>(({ pressed, onPressedChange, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-pressed={pressed}
    onClick={() => onPressedChange(!pressed)}
    className={cn('gc-chip', className)}
    data-on={pressed || undefined}
    {...props}
  >
    <span className="gc-chip-box" aria-hidden>{pressed && <Check className="h-3 w-3" strokeWidth={3} />}</span>
    {children}
  </button>
))
ToggleChip.displayName = 'ToggleChip'

export interface ChoiceOption<T extends string> { id: T; label: React.ReactNode; title?: string; disabled?: boolean }

/** One choice among a few, all visible: an angled rail of options, the picked one lit. Replaces a small select. */
export function ChoiceRail<T extends string>({ label, options, value, onChange, disabled, size = 'md', className, busy }: {
  label: string
  options: readonly ChoiceOption<T>[]
  value: T
  onChange: (v: T) => void
  disabled?: boolean
  size?: 'sm' | 'md'
  className?: string
  busy?: boolean
}) {
  const ids = options.map((o) => o.id)
  const enabled = (id: T) => !options.find((o) => o.id === id)?.disabled
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-busy={busy || undefined}
      className={cn('gc-rail', size === 'sm' && 'gc-rail-sm', className)}
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          // Nothing chosen yet (11/12, the hand-over): the first option takes the focus stop.
          tabIndex={value === o.id || (!ids.includes(value) && o.id === ids[0]) ? 0 : -1}
          title={o.title}
          disabled={disabled || o.disabled}
          onClick={() => onChange(o.id)}
          onKeyDown={(e) => { if (!disabled) radioKeys(e, ids, value, onChange, enabled) }}
          className="gc-rail-opt"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A number with − and + around it (and typing still works). Replaces a bare number field. */
export function Stepper({ label, value, onChange, onCommit, min, max, step = 1, suffix, disabled, className }: {
  label: string
  value: number
  onChange: (v: number) => void
  /** Called with the final value when a button is pressed or the field loses focus. */
  onCommit?: (v: number) => void
  min: number
  max: number
  step?: number
  suffix?: string
  disabled?: boolean
  className?: string
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const bump = (d: number) => { const v = clamp(value + d); onChange(v); onCommit?.(v) }
  return (
    <span className={cn('gc-stepper', className)}>
      <button type="button" aria-label={`${label} −${step}`} disabled={disabled || value <= min} onClick={() => bump(-step)}><Minus className="h-3 w-3" aria-hidden /></button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={Number.isFinite(value) ? String(value) : ''}
        disabled={disabled}
        onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, '')); if (Number.isFinite(n)) onChange(n) }}
        onBlur={() => { const v = clamp(value || min); onChange(v); onCommit?.(v) }}
        onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); bump(step) } else if (e.key === 'ArrowDown') { e.preventDefault(); bump(-step) } }}
      />
      {suffix && <span className="gc-stepper-suffix" aria-hidden>{suffix}</span>}
      <button type="button" aria-label={`${label} +${step}`} disabled={disabled || value >= max} onClick={() => bump(step)}><Plus className="h-3 w-3" aria-hidden /></button>
    </span>
  )
}

/** A setting that is on or off, as a whole clickable panel (title, hint, a lit switch). Replaces a checkbox row. */
export function TogglePanel({ checked, onCheckedChange, title, hint, disabled, className, describedBy, children }: {
  checked: boolean
  onCheckedChange: (v: boolean) => void
  title: React.ReactNode
  hint?: React.ReactNode
  disabled?: boolean
  className?: string
  describedBy?: string
  children?: React.ReactNode
}) {
  const hintId = React.useId()
  return (
    <div className={cn('gc-panel', className)} data-on={checked || undefined}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={[hint ? hintId : null, describedBy].filter(Boolean).join(' ') || undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className="gc-panel-btn"
      >
        <span className="min-w-0 flex-1 text-left">
          <span className="block text-sm font-semibold text-ink-hi">{title}</span>
          {hint && <span id={hintId} className="mt-0.5 block text-xs text-ink-low">{hint}</span>}
        </span>
        <span className="gc-switch" aria-hidden><i /></span>
      </button>
      {children}
    </div>
  )
}

/** A code to hand over (an invitation): big, spaced, monospaced, with its copy button. */
export function CodeTicket({ code, copyLabel, onCopy, className }: { code: string; copyLabel: string; onCopy: () => void; className?: string }) {
  return (
    <span className={cn('gc-ticket', className)}>
      <span className="gc-ticket-code">{code}</span>
      <button type="button" className="gc-ticket-copy" title={copyLabel} aria-label={copyLabel} onClick={onCopy}><Copy className="h-3.5 w-3.5" aria-hidden /></button>
    </span>
  )
}

/** The frame of a small settings block (logo, Discord, invitations…): a panel with a chamfered corner and a title. */
export function GamePanel({ title, icon, aside, className, children }: {
  title?: React.ReactNode
  icon?: React.ReactNode
  aside?: React.ReactNode
  className?: string
  children?: React.ReactNode
}) {
  return (
    <section className={cn('gc-block', className)}>
      {(title || aside) && (
        <div className="mb-2 flex items-center gap-2">
          {icon && <span className="text-brand" aria-hidden>{icon}</span>}
          {title && <h4 className="gc-block-title">{title}</h4>}
          {aside && <div className="ml-auto">{aside}</div>}
        </div>
      )}
      {children}
    </section>
  )
}

/** A task or a step that is done or not: a round check that lights up. Replaces a bare checkbox in a list. */
export function DoneCheck({ checked, onCheckedChange, label, disabled, className }: {
  checked: boolean
  onCheckedChange: (v: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} title={label} disabled={disabled}
      onClick={() => onCheckedChange(!checked)} className={cn('gc-done', className)} data-on={checked || undefined}>
      {checked && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
    </button>
  )
}
