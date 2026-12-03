/**
 * GameIcon (DECISIONS 03/12): the game's own icon for an objective, a structure or a scoreboard stat, in place of its
 * name. Official PNGs bundled in src/assets/game-icons (no network, no CSP change); the choice of file is
 * lib/gameIconCore. The name stays as the image's alt text and tooltip; screens keep a word next to it only where the
 * icon alone would not be understood (a legend).
 */
import { forwardRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { LucideIcon, LucideProps } from 'lucide-react'
import { gameIconPath, type DragonElement, type GameIconKind, type GameIconTeam } from '@/lib/gameIconCore'
import { cn } from '@/lib/utils'

const FILES = import.meta.glob('../assets/game-icons/*/*.png', { eager: true, import: 'default', query: '?url' }) as Record<string, string>
const urlOf = (p: string) => FILES[`../assets/game-icons/${p}`]

/** The bundled PNG's URL (an SVG map's <image>, a background). */
export function gameIconUrl(kind: GameIconKind, opts: { team?: GameIconTeam | null; element?: DragonElement | null } = {}): string {
  return urlOf(gameIconPath(kind, opts))
}

/** The icon's name in the UI language (literal keys: the i18n check reads them). */
export function gameIconLabel(t: TFunction, kind: GameIconKind, element?: DragonElement | null): string {
  if (kind === 'dragon' && element) {
    switch (element) {
      case 'infernal': return t('gameIcon.dragonInfernal')
      case 'ocean': return t('gameIcon.dragonOcean')
      case 'mountain': return t('gameIcon.dragonMountain')
      case 'cloud': return t('gameIcon.dragonCloud')
      case 'hextech': return t('gameIcon.dragonHextech')
      case 'chemtech': return t('gameIcon.dragonChemtech')
    }
  }
  switch (kind) {
    case 'baron': return t('gameIcon.baron')
    case 'dragon': return t('gameIcon.dragon')
    case 'elder': return t('gameIcon.elder')
    case 'herald': return t('gameIcon.herald')
    case 'grubs': return t('gameIcon.grubs')
    case 'atakhan': return t('gameIcon.atakhan')
    case 'tower': return t('gameIcon.tower')
    case 'inhibitor': return t('gameIcon.inhibitor')
    case 'nexus': return t('gameIcon.nexus')
    case 'kills': return t('gameIcon.kills')
    case 'gold': return t('gameIcon.gold')
    case 'minions': return t('gameIcon.minions')
  }
}

/**
 * A drop-in for a lucide icon in the maps of glyphs some screens keep (the replay's markers and filter chips): the grey
 * game icon, sized by the caller's classes (h-3 w-3…). Decorative: those screens name the event next to it or in a tooltip.
 * Build it once per kind, at module level.
 */
export function gameIconGlyph(kind: GameIconKind): LucideIcon {
  const src = urlOf(gameIconPath(kind))
  const Glyph = forwardRef<HTMLImageElement, LucideProps>(({ className }, ref) => (
    <img ref={ref} src={src} alt="" aria-hidden draggable={false} data-game-icon={kind} className={cn('inline-block shrink-0 select-none object-contain', className)} />
  ))
  Glyph.displayName = `GameIcon(${kind})`
  return Glyph as unknown as LucideIcon
}

/**
 * The icon with its word, for a table row whose name alone would not say it with an icon (« Plaques de tourelle @ 15 »,
 * « Première tour »): the icon is decorative there, the word is the name.
 */
export function GameIconLabel({ kind, team, element, size = 14, children, className }: {
  kind: GameIconKind
  team?: GameIconTeam | null
  element?: DragonElement | null
  size?: number
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <GameIcon kind={kind} team={team} element={element} size={size} label="" />
      <span className="min-w-0 truncate">{children}</span>
    </span>
  )
}

export function GameIcon({ kind, team, element, size = 16, label, className }: {
  kind: GameIconKind
  team?: GameIconTeam | null
  element?: DragonElement | null
  /** px, square. */
  size?: number
  /** The accessible name and tooltip; default: the icon's own name. '' = decorative (a word next to it says it). */
  label?: string
  className?: string
}) {
  const { t } = useTranslation()
  const name = label ?? gameIconLabel(t, kind, element)
  const src = urlOf(gameIconPath(kind, { team, element }))
  return (
    <img
      src={src}
      alt={name}
      title={name || undefined}
      aria-hidden={name ? undefined : true}
      width={size}
      height={size}
      draggable={false}
      data-game-icon={kind}
      className={cn('inline-block shrink-0 select-none object-contain align-[-0.2em]', className)}
      style={{ width: size, height: size }}
    />
  )
}
