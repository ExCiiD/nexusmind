import { useState } from 'react'
import { cn } from '@/lib/utils'
import { initialsOf } from '@/lib/tournamentView'

/**
 * Lot 26 · a tournament's identity (Révision 1): its logo when the staff imported one, else a hexagonal pill with its
 * initials in its colour. `size` in px.
 */
export function TournamentPill({ name, color, logoUrl, size = 22, className }: {
  name: string
  color: string
  logoUrl?: string | null
  size?: number
  className?: string
}) {
  const [broken, setBroken] = useState(false)
  if (logoUrl && !broken) {
    return <img src={logoUrl} alt="" aria-hidden crossOrigin="anonymous" onError={() => setBroken(true)} width={size} height={size}
      className={cn('shrink-0 rounded object-cover', className)} style={{ width: size, height: size }} />
  }
  return (
    <svg aria-hidden viewBox="0 0 40 44" width={size} height={size * 1.1} className={cn('shrink-0', className)}>
      <polygon points="20,2 38,12 38,32 20,42 2,32 2,12" fill={`color-mix(in srgb, ${color} 18%, transparent)`} stroke={color} strokeWidth="2.5" />
      <text x="20" y="27" textAnchor="middle" fontSize="13" fontWeight="800" fill={color} fontFamily="var(--font-condensed, sans-serif)">{initialsOf(name)}</text>
    </svg>
  )
}

/** An opponent team's square badge (its first letter in a small frame), as in the mockups. */
export function TeamBadge({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn('inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] border border-ink-low/60 text-[9px] font-bold uppercase text-ink', className)}>
      {name.trim().charAt(0) || '?'}
    </span>
  )
}
