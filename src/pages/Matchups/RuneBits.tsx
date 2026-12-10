import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { STAT_SHARDS, keystonesOf, runeIconUrl, type RuneInfo, type RunePageRow, type RuneStyle } from '@/lib/matchupBoardCore'

/** id → rune (runes, keystones and styles) of the current tree. */
export function useRuneIndex(styles: RuneStyle[]) {
  return useMemo(() => {
    const m = new Map<number, RuneInfo & { styleId: number }>()
    for (const s of styles) {
      m.set(s.id, { id: s.id, key: s.key, name: s.name, icon: s.icon, styleId: s.id })
      for (const sl of s.slots) for (const r of sl) m.set(r.id, { ...r, styleId: s.id })
    }
    return m
  }, [styles])
}

/** One rune's icon (Data Dragon), round, with its name as the accessible label. Shards come from CommunityDragon. */
export function RuneIcon({ id, index, size = 24, className, dim = false }: {
  id: number
  index: Map<number, RuneInfo>
  size?: number
  className?: string
  dim?: boolean
}) {
  const { t } = useTranslation()
  const rune = index.get(id)
  const shard = STAT_SHARDS[id]
  const src = rune ? runeIconUrl(rune.icon) : shard?.icon
  const label = rune?.name ?? (shard ? t(`matchups.shard.${shard.key}`) : String(id))
  return src
    ? <img src={src} alt={label} title={label} width={size} height={size} decoding="async"
        className={cn('shrink-0 rounded-full', dim && 'opacity-55 grayscale-[70%]', className)} style={{ width: size, height: size }} />
    : <span className={cn('inline-block shrink-0 rounded-full bg-raised', className)} style={{ width: size, height: size }} title={label} aria-label={label} />
}

/** A saved page at a glance: keystone big, the 3 primary runes, the 2 secondary, the 3 shards small. */
export function RunePageStrip({ page, index, compact = false }: { page: RunePageRow; index: Map<number, RuneInfo>; compact?: boolean }) {
  const [k, a, b, c, s1, s2, ...sh] = page.perkIds
  if (k == null) return null
  const small = compact ? 16 : 20
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <RuneIcon id={k} index={index} size={compact ? 26 : 34} className="ring-1 ring-[var(--series-gold)]" />
      <span className="flex items-center gap-1">{[a, b, c].map((id, i) => <RuneIcon key={i} id={id} index={index} size={small} />)}</span>
      <span className="mx-0.5 h-4 w-px bg-rule" aria-hidden />
      <span className="flex items-center gap-1">{[s1, s2].map((id, i) => <RuneIcon key={i} id={id} index={index} size={small} />)}</span>
      {!compact && (
        <>
          <span className="mx-0.5 h-4 w-px bg-rule" aria-hidden />
          <span className="flex items-center gap-0.5">{sh.map((id, i) => <RuneIcon key={i} id={id} index={index} size={14} />)}</span>
        </>
      )}
    </div>
  )
}

/**
 * The rune selector's first row (DECISIONS 10/12): every keystone, grouped by style. Clicking one selects it (the pages
 * that use it show below); clicking it again clears the selection. The count badge = saved pages with that keystone.
 */
export function KeystoneRail({ styles, index, selected, onSelect, counts, className }: {
  styles: RuneStyle[]
  index: Map<number, RuneInfo>
  selected: number | null
  onSelect: (id: number | null) => void
  counts: Map<number, number>
  className?: string
}) {
  const { t } = useTranslation()
  const ks = useMemo(() => keystonesOf(styles), [styles])
  if (ks.length === 0) return <p className="text-xs text-ink-low">{t('matchups.runes.loading')}</p>
  return (
    <div className={cn('flex flex-wrap items-stretch gap-2', className)} role="radiogroup" aria-label={t('matchups.runes.keystones')}>
      {styles.map((s) => (
        <div key={s.id} className="flex items-center gap-1 rounded-lg border border-rule bg-surface/60 px-1.5 py-1">
          <RuneIcon id={s.id} index={index} size={16} className="mr-0.5 opacity-80" />
          {ks.filter((k) => k.styleId === s.id).map((k) => {
            const on = selected === k.id
            const n = counts.get(k.id) ?? 0
            return (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={on}
                title={`${k.name} · ${t('matchups.runes.pagesCount', { count: n })}`}
                onClick={() => onSelect(on ? null : k.id)}
                className={cn(
                  'relative rounded-full p-0.5 transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-link',
                  on ? 'bg-brand/25 ring-2 ring-brand' : 'hover:bg-raised',
                )}
              >
                <RuneIcon id={k.id} index={index} size={30} dim={n === 0 && !on} />
                {n > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 min-w-[15px] rounded-full bg-brand px-1 text-center text-[9px] font-bold leading-[15px] text-brand-on">{n}</span>
                )}
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )
}
