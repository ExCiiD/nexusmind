/**
 * DECISIONS 06/12 « Fonds Midjourney : partout »: the one picker of the shared background catalog
 * (src/lib/backgroundCatalog.ts), in Settings › Apparence, the LFT « Style ▾ » pop-up and Profil › Bannière.
 * The current palette's own backgrounds come first, badged « Ta palette » (one grid: a row of its own left dead space);
 * every background can be picked anywhere.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Check, Star, Sun } from 'lucide-react'
import { cn } from '@/lib/utils'
import { backgroundsFor, currentPalette, type BackgroundDef } from '@/lib/backgroundCatalog'

export const backgroundName = (t: TFunction, b: BackgroundDef): string =>
  `${t(`backgrounds.name.${b.base}`)}${b.variant > 1 ? ` ${b.variant}` : ''}`

interface Props {
  value: string | null
  onPick: (b: BackgroundDef) => void
  /** The palette whose backgrounds are suggested first; default: the app's current one. */
  palette?: string | null
  /** Tiles placed before the catalog in « Tous les fonds » (the user's own picture, the profile's own banners…). */
  leading?: ReactNode
  /** Tiles placed after the catalog. */
  trailing?: ReactNode
  /** Grid columns: Tailwind classes. */
  cols?: string
  /** Smaller captions (pop-ups). */
  dense?: boolean
  /** Catalog ids not offered here (the LFT has Ascend's own swirl already). */
  exclude?: string[]
  className?: string
}

/** The app's palette, kept current when the theme changes (theme.ts sets data-theme on <html>). */
export function useCurrentPalette(): string | null {
  const [palette, setPalette] = useState(currentPalette)
  useEffect(() => {
    const obs = new MutationObserver(() => setPalette(currentPalette()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  return palette
}

export function BackgroundPicker({ value, onPick, palette, leading, trailing, cols = 'grid-cols-3 sm:grid-cols-5', dense, exclude, className }: Props) {
  const { t } = useTranslation()
  const appPalette = useCurrentPalette()
  const { suggested, others } = backgroundsFor(palette === undefined ? appPalette : palette)
  const keep = (b: BackgroundDef) => !exclude?.includes(b.id)
  const tile = (b: BackgroundDef, mine: boolean) => <BackgroundTile key={b.id} b={b} mine={mine} active={value === b.id} onPick={onPick} dense={dense} />
  return (
    <div role="radiogroup" aria-label={t('backgrounds.pickerLabel')} className={cn('grid content-start gap-2', cols, className)}>
      {suggested.filter(keep).map((b) => tile(b, true))}
      {leading}
      {others.filter(keep).map((b) => tile(b, false))}
      {trailing}
    </div>
  )
}

export function BackgroundTile({ b, active, mine, onPick, dense }: { b: BackgroundDef; active: boolean; mine?: boolean; onPick: (b: BackgroundDef) => void; dense?: boolean }) {
  const { t } = useTranslation()
  const name = backgroundName(t, b)
  return (
    <button type="button" role="radio" aria-checked={active} onClick={() => onPick(b)} title={mine ? `${name} · ${t('backgrounds.suggested')}` : name}
      className={cn('relative aspect-video overflow-hidden rounded-md border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'border-brand' : 'border-transparent hover:border-rule-strong')}>
      <img src={b.thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      <span className={cn('absolute inset-x-0 bottom-0 truncate bg-black/70 px-1.5 py-0.5 text-left font-medium text-white', dense ? 'text-[10px]' : 'text-xs')}>{name}</span>
      <span className="absolute left-1 top-1 flex items-center gap-1">
        {mine && (
          <span className={cn('inline-flex items-center gap-0.5 rounded-full bg-black/70 py-px font-semibold text-white', dense ? 'px-1 text-[9px]' : 'px-1.5 text-[10px]')}>
            <Star aria-label={dense ? t('backgrounds.suggested') : undefined} aria-hidden={dense ? undefined : true} className="h-2.5 w-2.5 fill-current" />{!dense && t('backgrounds.suggested')}
          </span>
        )}
        {b.light && <Sun aria-label={t('backgrounds.light')} className="h-3.5 w-3.5 rounded-full bg-black/70 p-0.5 text-white" />}
      </span>
      {active && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-brand p-0.5 text-brand-on" />}
    </button>
  )
}
