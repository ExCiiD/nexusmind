import * as React from 'react'
import { cn } from '@/lib/utils'
import './chamfer-box.css'

/**
 * 07/12: the box with a cut top-right corner (staff dashboard players, trial candidates…). The frame is drawn by the
 * outer element (its colour as background, 1 px of padding) because clip-path cuts a CSS border off at the chamfer;
 * the inner element carries the content and a coloured edge on the left.
 * - `tone`: 'alert' (red frame and edge), 'muted' (quiet, no figures yet), default (gold edge);
 * - `active`: the selected one (gold frame, lit background).
 * Rendered as a `div`, or as a `button` when `onClick` is given (then keyboard and focus come with it).
 */
type Props = Omit<React.HTMLAttributes<HTMLElement>, 'className'> & {
  tone?: 'default' | 'alert' | 'muted'
  active?: boolean
  className?: string
  innerClassName?: string
  children: React.ReactNode
}

export const ChamferBox = React.forwardRef<HTMLElement, Props>(({ tone = 'default', active = false, className, innerClassName, children, onClick, ...rest }, ref) => {
  const shared = {
    className: cn('cb-box', className),
    'data-tone': tone === 'default' ? undefined : tone,
    'data-active': active || undefined,
  }
  const inner = <span className={cn('cb-in', innerClassName)}>{children}</span>
  return onClick
    ? <button ref={ref as React.Ref<HTMLButtonElement>} type="button" onClick={onClick} {...shared} {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}>{inner}</button>
    : <div ref={ref as React.Ref<HTMLDivElement>} {...shared} {...(rest as React.HTMLAttributes<HTMLDivElement>)}>{inner}</div>
})
ChamferBox.displayName = 'ChamferBox'
