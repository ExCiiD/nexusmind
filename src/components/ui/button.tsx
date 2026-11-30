import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * Buttons (refonte v2, DIRECTION § V6): three looks and two heights. `default` is the principal button (accent fill,
 * one per zone); `outline` and `secondary` the secondary (rule-strong outline); `ghost` and `link` the text button;
 * `destructive` a secondary whose text is `fatale`, never a red fill. Height 36, 32 in a toolbar (`sm`).
 */
const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-semibold transition-[transform,background-color,color,border-color] duration-1 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2 focus-visible:ring-offset-ground disabled:pointer-events-none disabled:border disabled:border-rule disabled:bg-transparent disabled:text-field',
  {
    variants: {
      variant: {
        default: 'bg-brand text-brand-on hover:brightness-110',
        destructive: 'border border-rule-strong bg-transparent text-fatale hover:bg-raised',
        outline: 'border border-rule-strong bg-transparent text-ink-hi hover:bg-raised',
        secondary: 'border border-rule-strong bg-transparent text-ink-hi hover:bg-raised',
        ghost: 'text-ink hover:bg-raised hover:text-ink-hi',
        link: 'text-ink underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-md px-3',
        lg: 'h-10 rounded-md px-8',
        icon: 'h-9 w-9',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
  },
)
Button.displayName = 'Button'

export { Button, buttonVariants }
