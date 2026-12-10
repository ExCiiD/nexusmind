import { useCallback, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useToastState } from '@/hooks/useToast'
import { useDockSlot } from '@/components/Layout/NoticeDock'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast'

/*
 * Final check v2.0 F-2 (10/12): in the recording player a toast in the dock made the page scroll (49-55 px, the filter
 * row left the screen): the player cannot get shorter. A screen like it mounts <ToastAnchor /> in a corner of its own
 * (over the video, away from the controls): while it is mounted, the toasts float there, outside the layout.
 */
let anchor: HTMLElement | null = null
const anchorListeners = new Set<() => void>()
const subscribeAnchor = (l: () => void) => { anchorListeners.add(l); return () => { anchorListeners.delete(l) } }
const setAnchor = (el: HTMLElement | null) => { if (anchor !== el) { anchor = el; anchorListeners.forEach((l) => l()) } }

/** Where the toasts float on this screen (absolute in a positioned parent: the corner given by className). */
export function ToastAnchor({ className }: { className?: string }) {
  const ref = useCallback((el: HTMLDivElement | null) => setAnchor(el), [])
  return <div ref={ref} data-testid="toast-anchor" className={className ?? 'pointer-events-none absolute right-3 top-3 z-toast flex w-[340px] max-w-[calc(100%-24px)] flex-col items-end gap-2'} />
}

export function Toaster() {
  const { toasts } = useToastState()
  // 07/12: on desktop the toasts stack in the notice dock (below the page, never over it); elsewhere, their corner.
  const dock = useDockSlot('end')
  const floatAt = useSyncExternalStore(subscribeAnchor, () => anchor, () => null)

  return (
    <ToastProvider>
      {toasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      {floatAt
        ? createPortal(<ToastViewport className="pointer-events-auto static z-auto flex max-h-none w-full flex-col gap-2 p-0 empty:hidden sm:static sm:flex-col md:max-w-none" />, floatAt)
        : dock
        ? createPortal(<ToastViewport className="static z-auto flex max-h-none w-[380px] flex-col gap-2 p-0 empty:hidden sm:static sm:flex-col md:max-w-[380px]" />, dock)
        : <ToastViewport />}
    </ToastProvider>
  )
}
