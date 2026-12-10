/**
 * 06/12 « second Midjourney batch »: the line-art illustrations (empty-state pictos, achievement medallions, tournament
 * crests, level-up burst) drawn in the THEME's colours. Each picture ships as alpha masks (scripts/build-assets-06-12.cjs):
 * `<id>.webp` for the neutral lines, painted with the text colour, and `<id>-accent.webp` for the coloured detail, painted
 * with the accent (or a given colour). So every palette, light Latte included, draws them in its own ink.
 */
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

const files = import.meta.glob('../../assets/art/*.webp', { eager: true, import: 'default' }) as Record<string, string>
const URLS: Record<string, string> = Object.fromEntries(Object.entries(files).map(([p, url]) => [p.split('/').pop()!.replace(/\.webp$/, ''), url]))

export type EmptyArtId = 'empty-games' | 'empty-moments' | 'empty-tournament' | 'empty-tasks' | 'empty-team' | 'empty-search' | 'empty-offline'
export type MedalArtId = `medal-${'combat' | 'vision' | 'economie' | 'defense' | 'couronne' | 'serie' | 'regularite' | 'precision' | 'rotations'}`
export type CrestArtId = `crest-${'bouclier' | 'chevron' | 'losange' | 'tour' | 'cercle' | 'hexagone'}`
export type LineArtId = EmptyArtId | MedalArtId | CrestArtId | 'levelup-burst'

export const lineArtUrl = (id: string): string | undefined => URLS[id]

const layer = (url: string, color: string): CSSProperties => ({
  backgroundColor: color,
  WebkitMaskImage: `url("${url}")`, maskImage: `url("${url}")`,
  WebkitMaskSize: 'contain', maskSize: 'contain',
  WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
  WebkitMaskPosition: 'center', maskPosition: 'center',
})

export function LineArt({ id, size, ink = 'var(--text)', accent = 'var(--accent)', locked, className, label }: {
  id: LineArtId
  /** px, or any CSS length. */
  size: number | string
  /** The neutral lines' colour (default: the theme's text). */
  ink?: string
  /** The coloured detail's colour (default: the theme's accent). */
  accent?: string
  /** Greyscale and dim (a locked achievement). */
  locked?: boolean
  className?: string
  /** Accessible name; without it the picture is decorative. */
  label?: string
}) {
  const base = URLS[id], acc = URLS[`${id}-accent`] ?? (id === 'levelup-burst' ? base : undefined)
  const grey = 'var(--text-low)'
  return (
    <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} data-line-art={id}
      className={cn('relative inline-block shrink-0', locked && 'opacity-40', className)} style={{ width: size, height: size }}>
      {base && id !== 'levelup-burst' && <span className="absolute inset-0" style={layer(base, locked ? grey : ink)} />}
      {acc && <span className="absolute inset-0" style={layer(acc, locked ? grey : accent)} />}
    </span>
  )
}

/** The six default crests (circle and hexagon added 07/12) and their inner-line hues. Gold stays ours. */
const CRESTS: CrestArtId[] = ['crest-bouclier', 'crest-chevron', 'crest-losange', 'crest-tour', 'crest-cercle', 'crest-hexagone']
const CREST_HUES = ['var(--blue)', 'var(--series-violet)', 'var(--text-low)']

/** A stable hash of the team's id or name (FNV-1a), so a team keeps its crest everywhere and across sessions. */
function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
  return h
}

export function crestFor(key: string): { id: CrestArtId; hue: string } {
  const h = hash(key.trim().toLowerCase())
  return { id: CRESTS[h % CRESTS.length], hue: CREST_HUES[Math.floor(h / CRESTS.length) % CREST_HUES.length] }
}

/** A team without a logo: its default crest, picked from its id or name. 48 px by default (the lines vanish below 40). */
export function TeamCrest({ teamKey, size = 48, className, label }: { teamKey: string; size?: number; className?: string; label?: string }) {
  const { id, hue } = crestFor(teamKey)
  return <LineArt id={id} size={size} accent={hue} ink="var(--text-hi)" className={className} label={label} />
}
