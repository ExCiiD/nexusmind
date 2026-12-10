/**
 * 06/12 « second Midjourney batch »: the tournament header banner (bracket lines converging to a gold node, 4:1), behind
 * the Tournois tab's intro and the tournament window's header. The picture is dark on every palette, so the frame is a
 * small dark island: it sets the text tokens to light values for its children.
 * Audit v2 (10/12): on a light palette (Latte) that island read as a black box. There the veil is the theme's own surface
 * (the bracket lines show through it on the right) and the text keeps the palette's tokens; dark palettes are unchanged.
 */
import type { ReactNode } from 'react'
import banner from '@/assets/art/tournament-banner.webp'
import { cn } from '@/lib/utils'
import { isLightTheme } from '@/lib/backgroundCatalog'
import { DARK_INK } from './darkInk'


export function TournamentBannerFrame({ children, className, testId }: { children: ReactNode; className?: string; testId?: string }) {
  if (isLightTheme()) {
    return (
      <div data-testid={testId} data-banner-tone="light" className={cn('relative overflow-hidden rounded-lg border border-rule bg-surface text-ink', className)}
        style={{
          backgroundImage: `linear-gradient(90deg, color-mix(in srgb, var(--surface) 96%, transparent) 0%, color-mix(in srgb, var(--surface) 86%, transparent) 50%, color-mix(in srgb, var(--surface) 76%, transparent) 100%), url("${banner}")`,
          backgroundSize: 'cover', backgroundPosition: 'center 40%',
        }}>
        {children}
      </div>
    )
  }
  return (
    <div data-testid={testId} className={cn('relative overflow-hidden rounded-lg border border-rule bg-[#07080C] text-ink', className)}
      style={{
        ...DARK_INK,
        // The left part carries the text: a veil keeps it on the picture's darkest band, the gold node shows on the right.
        backgroundImage: `linear-gradient(90deg, rgb(7 8 12 / 0.82) 0%, rgb(7 8 12 / 0.55) 45%, rgb(7 8 12 / 0.1) 100%), url("${banner}")`,
        backgroundSize: 'cover', backgroundPosition: 'center 40%',
      }}>
      {children}
    </div>
  )
}
