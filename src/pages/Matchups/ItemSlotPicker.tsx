import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { ChoiceRail } from '@/components/ui/game-controls'
import { cn } from '@/lib/utils'
import { MATCHUP_LIMITS, buildItemsText, type BuildSlot } from '@/lib/matchupBoardCore'
import { ITEM_CLASSES, filterItems, readIconText, type ItemClass, type ItemTier } from '@/lib/matchupIconsCore'
import { useItems, type ItemMeta } from './TimingRow'

/** The tier the list opens on for each field: starters for the start, components for the first reset, finished items for the core. */
const DEFAULT_TIER: Record<BuildSlot, ItemTier> = { start: 'starter', firstBack: 'component', core: 'complete' }
const MAX: Record<BuildSlot, number> = { start: MATCHUP_LIMITS.startItems, firstBack: MATCHUP_LIMITS.buildItems, core: MATCHUP_LIMITS.buildItems }

/**
 * An item field of the sheet (Chief 10/12, user feedback): « Départ », « Premier retour », « Core ». The chosen items sit
 * in their own framed zone (in order, « + » or « → », remove ×, the core can be reordered); under a divider, the item
 * icons of the current patch to pick from, filtered by tier (starters / components / boots / finished), by class
 * (bruiser, tank, adc, ap, supp) and by a search. The stored text is derived from the choice. An older card's text
 * (« Tabi → Hearthbound Axe → Trinity ») becomes picks once the item list is known.
 */
export function ItemSlotPicker({ slot, label, ids, text, onChange, defaultClass }: {
  slot: BuildSlot
  label: string
  ids: number[]
  text: string
  onChange: (ids: number[], text: string) => void
  /** The class the list opens on (the champion's usual one), null: all. */
  defaultClass?: ItemClass | null
}) {
  const { t } = useTranslation()
  const items = useItems()
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const [tier, setTier] = useState<ItemTier | 'all'>(DEFAULT_TIER[slot])
  const [cls, setCls] = useState<ItemClass | null>(defaultClass ?? null)
  const [q, setQ] = useState('')
  const nameOf = (id: number) => byId.get(id)?.name ?? String(id)
  const set = (next: number[]) => onChange(next, buildItemsText(next, slot, nameOf))
  // Older cards: their text read once into ids.
  useEffect(() => {
    if (ids.length || !text.trim() || items.length === 0) return
    const found = readIconText(text, 'item', items, []).flatMap((p) => (p.kind === 'item' ? [p.id] : []))
    if (found.length) set(found.slice(0, MAX[slot]))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the items arrive
  }, [items.length])
  const full = ids.length >= MAX[slot]
  const list = useMemo(() => filterItems(items, { tier: tier === 'all' ? null : tier, cls, q }).slice(0, 80), [items, tier, cls, q])
  const add = (it: ItemMeta) => {
    if (full || (slot !== 'start' && ids.includes(it.id))) return
    set([...ids, it.id])
  }
  const move = (i: number, d: -1 | 1) => { const l = [...ids]; const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; set(l) }
  const icon = (id: number, size: number) => {
    const m = byId.get(id)
    return m ? <img src={m.icon} alt="" width={size} height={size} className="rounded-[5px]" style={{ width: size, height: size }} /> : <span className="inline-block rounded-[5px] bg-raised" style={{ width: size, height: size }} />
  }

  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-lg border border-rule bg-surface/50 p-3" data-testid={`items-${slot}`}>
      <div className="flex items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</h4>
        <span className="text-[11px] text-ink-low">{t('matchups.items.count', { n: ids.length, max: MAX[slot] })}</span>
      </div>
      {/* The choice. */}
      <div className="flex min-h-[46px] flex-wrap items-center gap-1.5 rounded-md bg-brand/[0.06] p-2 ring-1 ring-inset ring-brand/30" data-testid="items-chosen-zone">
        {ids.length === 0 && <span className="text-xs text-ink-low">{t('matchups.items.empty')}</span>}
        {ids.map((id, i) => (
          <span key={`${id}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <b className="text-ink-low">{slot === 'core' ? '→' : '+'}</b>}
            <span className="flex items-center gap-1 rounded-md border border-rule-strong bg-ground/50 py-0.5 pl-0.5 pr-1" data-testid="item-chosen" title={nameOf(id)}>
              {slot === 'core' && i > 0 && <button type="button" onClick={() => move(i, -1)} aria-label={t('matchups.items.left')} className="rounded text-ink-low hover:text-ink-hi"><ChevronLeft className="h-3.5 w-3.5" /></button>}
              {icon(id, 30)}
              <span className="max-w-[110px] truncate text-xs font-semibold text-ink-hi">{nameOf(id)}</span>
              {slot === 'core' && i < ids.length - 1 && <button type="button" onClick={() => move(i, 1)} aria-label={t('matchups.items.right')} className="rounded text-ink-low hover:text-ink-hi"><ChevronRight className="h-3.5 w-3.5" /></button>}
              <button type="button" onClick={() => set(ids.filter((_, j) => j !== i))} aria-label={`${t('matchups.summ.remove')} · ${nameOf(id)}`} className="rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
            </span>
          </span>
        ))}
      </div>
      <div className="border-t border-rule" role="separator" />
      {/* The list to pick from. */}
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceRail size="sm" label={t('matchups.items.tier')} value={tier} onChange={setTier}
          options={(['starter', 'component', 'boots', 'complete', 'all'] as const).map((id) => ({ id, label: t(`matchups.items.tiers.${id}`) }))} />
        {/* DECISIONS 10/12 « Onglets »: the same framed rail as the tier filter beside it, no more pills. */}
        <ChoiceRail size="sm" label={t('matchups.items.class')} value={cls ?? 'all'} onChange={(c) => setCls(c === 'all' ? null : c)}
          options={(['all', ...ITEM_CLASSES] as Array<ItemClass | 'all'>).map((c) => ({ id: c, label: t(`matchups.items.classes.${c}`) }))} />
        <div className="relative min-w-[150px] flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-low" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('matchups.placeholder.item')} aria-label={t('matchups.item')} className="h-7 pl-7 text-sm" />
        </div>
      </div>
      {full ? <p className="text-xs text-ink-low">{t('matchups.items.full')}</p> : (
        <div className="grid max-h-[150px] grid-cols-[repeat(auto-fill,minmax(34px,1fr))] gap-1 overflow-y-auto pr-1" role="listbox" aria-label={label} data-testid="items-list">
          {list.map((it) => (
            <button key={it.id} type="button" role="option" aria-selected={ids.includes(it.id)} title={`${it.name} · ${it.gold}`} onClick={() => add(it)} data-testid="item-option"
              className={cn('rounded-[5px] transition hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-link', ids.includes(it.id) && slot !== 'start' ? 'opacity-30' : 'opacity-90 hover:opacity-100')}>
              <img src={it.icon} alt={it.name} width={32} height={32} loading="lazy" className="rounded-[5px]" />
            </button>
          ))}
          {list.length === 0 && <span className="col-span-full text-xs text-ink-low">{t('matchups.items.none')}</span>}
        </div>
      )}
    </section>
  )
}

/** Read-only: the picked items (« + » or « → »), else the field's text as icons (older cards). */
export function ItemsView({ ids, text, slot, size = 24 }: { ids: number[]; text: string; slot: BuildSlot; size?: number }) {
  const items = useItems()
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const list = ids.length ? ids : readIconText(text, 'item', items, []).flatMap((p) => (p.kind === 'item' ? [p.id] : []))
  if (list.length === 0) return text.trim() ? <span className="text-sm text-ink-hi">{text}</span> : null
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-testid={`items-view-${slot}`}>
      {list.map((id, i) => {
        const m = byId.get(id)
        return (
          <span key={`${id}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span className="text-[11px] text-ink-low">{slot === 'core' ? '›' : '+'}</span>}
            {m ? <img src={m.icon} alt={m.name} title={m.name} width={size} height={size} className="rounded-[4px] ring-1 ring-rule" style={{ width: size, height: size }} /> : null}
          </span>
        )
      })}
    </span>
  )
}

