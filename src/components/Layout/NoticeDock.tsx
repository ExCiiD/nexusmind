import { useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

/**
 * 07/12 (user: « arrête de niquer le foutu layering »): the reserved area for notices and toasts. A strip at the bottom
 * of the main column, in the layout's flow: when a notice shows, the page above gets shorter instead of being covered.
 * Two slots: `start` (about the page: the auto-session prompt) and `end` (the rest: announcements, banners, jobs,
 * toasts). Notices render through <DockPortal>; outside the desktop layout (web app) they keep their fixed corner.
 */
type Side = 'start' | 'end'
const slots: Record<Side, HTMLElement | null> = { start: null, end: null }
const listeners = new Set<() => void>()
const setSlot = (side: Side) => (el: HTMLElement | null) => {
  if (slots[side] === el) return
  slots[side] = el
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function NoticeDock() {
  return (
    <div className="notice-dock relative z-dock flex shrink-0 items-end justify-between gap-3 px-6" data-testid="notice-dock">
      <div ref={setSlot('start')} className="flex min-w-0 flex-wrap items-end gap-2" />
      <div ref={setSlot('end')} className="ml-auto flex min-w-0 flex-wrap-reverse items-end justify-end gap-2" />
    </div>
  )
}

/**
 * Renders a notice in the dock's slot. `className` styles the wrapper in the dock; `fixedClassName` is the corner it
 * takes where there is no dock (it should carry `fixed` and a `z-toast`/`z-popover` layer from the shared scale).
 */
export function DockPortal({ side, className, fixedClassName, children, ...rest }: {
  side: Side
  className?: string
  fixedClassName: string
  children: ReactNode
} & Omit<React.HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  const slot = useSyncExternalStore(subscribe, () => slots[side], () => null)
  if (!slot) return <div className={cn(fixedClassName, className)} {...rest}>{children}</div>
  return createPortal(<div className={className} {...rest}>{children}</div>, slot)
}

/** The dock's slot element on this screen, or null (web app, tests): for components that portal by themselves. */
export function useDockSlot(side: Side): HTMLElement | null {
  return useSyncExternalStore(subscribe, () => slots[side], () => null)
}
