import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChoiceRail, Stepper, ToggleChip } from '@/components/ui/game-controls'
import { DDRAGON_BASE, getDdragonVersion } from '@/lib/ddragon'
import type { PickItem } from '@/lib/matchupIconsCore'
import { MATCHUP_LIMITS, MAX_LEVEL, TIMING_KINDS, TIMING_WHO, type MatchupTiming } from '@/lib/matchupBoardCore'

/** An item of the current patch: name (UI language), icon, and what the picker filters on (matchupIconsCore.PickItem). */
export interface ItemMeta extends PickItem { icon: string }

/** Items buyable on Summoner's Rift (Data Dragon item.json, UI language), one request per launch and language. */
const itemLists = new Map<string, Promise<ItemMeta[]>>()
export function useItems(): ItemMeta[] {
  const { i18n } = useTranslation()
  const lang = i18n.language?.startsWith('fr') ? 'fr_FR' : 'en_US'
  const [items, setItems] = useState<ItemMeta[]>([])
  useEffect(() => {
    let p = itemLists.get(lang)
    if (!p) {
      p = getDdragonVersion().then(async (v) => {
        const r = await fetch(`${DDRAGON_BASE}/cdn/${v}/data/${lang}/item.json`)
        const data = (await r.json()) as { data?: Record<string, { name?: string; image?: { full?: string }; gold?: { purchasable?: boolean; total?: number }; maps?: Record<string, boolean>; tags?: string[]; from?: string[]; into?: string[]; requiredChampion?: string; requiredAlly?: string; inStore?: boolean; hideFromAll?: boolean }> }
        const seen = new Set<string>()
        const out: ItemMeta[] = []
        for (const [id, it] of Object.entries(data.data ?? {})) {
          const n = Number(id)
          if (!Number.isInteger(n) || !it.name || !it.gold?.purchasable || !it.maps?.['11'] || (it.gold.total ?? 0) <= 0 || seen.has(it.name) || it.requiredChampion || it.requiredAlly || it.inStore === false || it.hideFromAll) continue
          seen.add(it.name)
          out.push({ id: n, name: it.name.replace(/<[^>]*>/g, '').slice(0, 60), tags: (it.tags ?? []).slice(0, 30), gold: it.gold.total ?? 0, from: !!it.from?.length, into: !!it.into?.length, icon: `${DDRAGON_BASE}/cdn/${v}/img/item/${it.image?.full ?? `${n}.png`}` })
        }
        return out.sort((a, b) => a.name.localeCompare(b.name))
      }).catch(() => { itemLists.delete(lang); return [] })
      itemLists.set(lang, p)
    }
    let alive = true
    void p.then((x) => { if (alive) setItems(x) })
    return () => { alive = false }
  }, [lang])
  return items
}

/** Item id → its name in the UI's language (strong timings store the id; the label written at the time may be in another language). */
export function useItemName(): (id: number) => string | null {
  const items = useItems()
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i.name])), [items])
  return useCallback((id: number) => byId.get(id) ?? null, [byId])
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * One strong timing (DECISIONS 10/12 « Fiches matchup en partie et en review »): a start — a level, an item, or free
 * text — whose it is, and, for a level or an item, « Se termine à un niveau ? » with that level. The label (`at`) follows
 * the start (« lvl 4 », the item's name) so the tile and the exports read the same.
 */
export function TimingRow({ value, onChange, onRemove, items }: {
  value: MatchupTiming
  onChange: (t: MatchupTiming) => void
  onRemove: () => void
  items: ItemMeta[]
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const item = value.itemId != null ? items.find((i) => i.id === value.itemId) : undefined
  const hits = useMemo(() => {
    const q = fold(query.trim())
    return q.length < 2 ? [] : items.filter((i) => fold(i.name).includes(q)).slice(0, 6)
  }, [items, query])
  const L = MATCHUP_LIMITS
  const setKind = (kind: MatchupTiming['kind']) => {
    if (kind === 'level') onChange({ ...value, kind, itemId: null, level: value.level ?? 6, at: `lvl ${value.level ?? 6}` })
    else if (kind === 'item') onChange({ ...value, kind, level: null, at: item?.name ?? '' })
    else onChange({ ...value, kind, level: null, itemId: null, endLevel: null })
  }
  const startLevel = value.kind === 'level' ? value.level ?? 1 : 1
  const hasEnd = value.endLevel != null

  return (
    <div className="flex flex-col gap-2 rounded-md border border-rule bg-surface/50 p-2" data-testid="timing-row">
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceRail size="sm" label={t('matchups.timingKind')} value={value.kind} onChange={setKind}
          options={TIMING_KINDS.map((k) => ({ id: k, label: t(`matchups.kind.${k}`) }))} />
        {value.kind === 'level' && (
          <Stepper label={t('matchups.startLevel')} value={startLevel} min={1} max={MAX_LEVEL}
            onChange={(n) => onChange({ ...value, level: n, at: `lvl ${n}`, endLevel: value.endLevel != null && value.endLevel <= n ? Math.min(MAX_LEVEL, n + 1) : value.endLevel })} />
        )}
        {value.kind === 'item' && (
          <div className="relative min-w-[180px] flex-1">
            {item && !query ? (
              <button type="button" onClick={() => setQuery(item.name)} className="flex h-8 w-full items-center gap-2 rounded-md border border-rule-strong bg-ground/60 px-2 text-left text-sm font-semibold text-ink-hi">
                <img src={item.icon} alt="" width={20} height={20} className="rounded" />{item.name}
              </button>
            ) : (
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('matchups.placeholder.item')} aria-label={t('matchups.item')} className="h-8 text-sm" />
            )}
            {hits.length > 0 && (
              <ul className="mt-1 grid gap-0.5 rounded-md border border-rule bg-surface p-1" role="listbox" aria-label={t('matchups.item')}>
                {hits.map((h) => (
                  <li key={h.id}>
                    <button type="button" role="option" aria-selected={h.id === value.itemId} onClick={() => { onChange({ ...value, itemId: h.id, at: h.name.slice(0, L.timingAt) }); setQuery('') }}
                      className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-raised">
                      <img src={h.icon} alt="" width={20} height={20} className="rounded" />{h.name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {value.kind === 'other' && (
          <Input value={value.at} maxLength={L.timingAt} onChange={(e) => onChange({ ...value, at: e.target.value })}
            placeholder={t('matchups.placeholder.timingAt')} className="h-8 w-40 text-sm font-semibold" aria-label={t('matchups.timingAt')} />
        )}
        <ChoiceRail size="sm" label={t('matchups.timingWho')} value={value.who} onChange={(v) => onChange({ ...value, who: v })}
          options={TIMING_WHO.map((k) => ({ id: k, label: t(`matchups.who.${k}`) }))} />
        <Button variant="ghost" size="icon" className="ml-auto h-8 w-8" aria-label={t('matchups.remove')} onClick={onRemove}><X className="h-4 w-4" /></Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {value.kind !== 'other' && (
          <>
            <ToggleChip pressed={hasEnd} onPressedChange={(on) => onChange({ ...value, endLevel: on ? Math.min(MAX_LEVEL, startLevel + 2) : null })} data-testid="timing-end">
              {t('matchups.endsAtLevel')}
            </ToggleChip>
            {hasEnd && (
              <Stepper label={t('matchups.endLevel')} value={value.endLevel ?? startLevel + 1} min={value.kind === 'level' ? startLevel + 1 : 2} max={MAX_LEVEL}
                onChange={(n) => onChange({ ...value, endLevel: n })} />
            )}
          </>
        )}
        <Input value={value.note} maxLength={L.timingNote} onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder={t('matchups.placeholder.timingNote')} className="h-8 min-w-[160px] flex-1 text-sm" aria-label={t('matchups.timingNote')} />
      </div>
    </div>
  )
}
