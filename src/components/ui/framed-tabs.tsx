import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * DECISIONS 10/12 « Onglets »: the one framed tab bar of the app, in the style of the manager dashboard's switch
 * (Management › Vue d'ensemble « Équipe · Moi »): a `rule-strong` frame, the options inside it, the chosen one on a
 * `raised` fill. It replaces every rounded pill used as tabs or as a one-choice filter. `role` says what it is:
 * `tablist` (it swaps a panel) or `radiogroup` (it picks a value or a filter). One tab stop (the chosen option),
 * ← / → (or ↑ / ↓) move the choice, Home / End jump to the ends.
 */
export type FramedTabItem<T extends string> = {
  id: T
  label: React.ReactNode
  /** Shown before the label (an icon, a colour dot). */
  lead?: React.ReactNode
  /** Shown after the label (a count). */
  trail?: React.ReactNode
  title?: string
  ariaLabel?: string
  disabled?: boolean
  testId?: string
  /** The panel this tab controls (tablist only). */
  controls?: string
  /** The element id of the tab (tablist only). */
  domId?: string
}

export function FramedTabs<T extends string>({
  items, value, onChange, label, role = 'tablist', size = 'md', wrap = false, fill = false, className, itemClassName, testId,
}: {
  items: ReadonlyArray<FramedTabItem<T>>
  /** The chosen option; `null` when none is (a filter that can be cleared). */
  value: T | null
  onChange: (id: T) => void
  label: string
  role?: 'tablist' | 'radiogroup'
  /** sm: 24 px (dense panels, dialogs); md: 28 px. */
  size?: 'sm' | 'md'
  /** Many options: they wrap inside the frame instead of overflowing it. */
  wrap?: boolean
  /** The frame takes the row's width and the options share it equally. */
  fill?: boolean
  className?: string
  itemClassName?: string
  testId?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const isTab = role === 'tablist'
  const enabled = items.filter((x) => !x.disabled)
  const focusId = value != null && enabled.some((x) => x.id === value) ? value : enabled[0]?.id
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>, id: T) => {
    const i = enabled.findIndex((x) => x.id === id)
    const n = enabled.length
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? enabled[(i + 1) % n]
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? enabled[(i - 1 + n) % n]
        : e.key === 'Home' ? enabled[0] : e.key === 'End' ? enabled[n - 1] : null
    if (!next) return
    e.preventDefault()
    onChange(next.id)
    const idx = items.indexOf(next)
    requestAnimationFrame(() => ref.current?.querySelectorAll<HTMLButtonElement>('[data-framed-tab]')[idx]?.focus())
  }
  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      data-testid={testId}
      className={cn(
        'max-w-full gap-0.5 rounded-md border border-rule-strong p-0.5',
        fill ? 'flex w-full' : 'inline-flex',
        wrap ? 'flex-wrap' : 'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        className,
      )}
    >
      {items.map((x) => {
        const on = value === x.id
        return (
          <button
            key={x.id}
            id={x.domId}
            type="button"
            data-framed-tab=""
            role={isTab ? 'tab' : 'radio'}
            aria-selected={isTab ? on : undefined}
            aria-checked={isTab ? undefined : on}
            aria-controls={isTab ? x.controls : undefined}
            aria-label={x.ariaLabel}
            title={x.title}
            disabled={x.disabled}
            tabIndex={x.id === focusId ? 0 : -1}
            data-testid={x.testId}
            onClick={() => onChange(x.id)}
            onKeyDown={(e) => onKey(e, x.id)}
            className={cn(
              'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium transition-colors duration-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:pointer-events-none disabled:opacity-40',
              size === 'sm' ? 'h-6 px-2.5 text-[11.5px]' : 'h-7 px-3 text-[13px]',
              fill && 'min-w-0 flex-1',
              on ? 'bg-raised font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi',
              itemClassName,
            )}
          >
            {x.lead}
            {x.label}
            {x.trail}
          </button>
        )
      })}
    </div>
  )
}
