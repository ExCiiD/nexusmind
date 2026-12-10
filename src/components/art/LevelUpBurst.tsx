/**
 * 06/12 « second Midjourney batch »: the level-up moment, a radial burst in the theme's accent (its square edge is faded
 * out in the mask, scripts/build-assets-06-12.cjs) with the new level written in its empty centre.
 */
import { LineArt } from './LineArt'
import { cn } from '@/lib/utils'

export function LevelUpBurst({ level, size = 176, className }: { level: number; size?: number; className?: string }) {
  return (
    <span className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      <LineArt id="levelup-burst" size={size} className="absolute inset-0 motion-safe:animate-[levelup-burst_900ms_ease-out_both]" />
      <span className="relative font-display font-bold tabular-nums leading-none text-ink-hi" style={{ fontSize: Math.round(size * 0.26) }}>{level}</span>
    </span>
  )
}
