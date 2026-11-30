import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded-sm border px-2 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-link focus:ring-offset-2 focus:ring-offset-ground',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-brand text-brand-on',
        secondary: 'border-rule bg-transparent text-ink',
        destructive: 'border-rule bg-transparent text-fatale',
        outline: 'text-hextech-text border-hextech-border-dim',
        success: 'border-transparent bg-transparent text-win',
        gold: 'border-rule-strong bg-transparent text-ink-hi',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge, badgeVariants }
