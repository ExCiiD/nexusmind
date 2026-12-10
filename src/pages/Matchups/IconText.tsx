import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DDRAGON_BASE, getDdragonVersion } from '@/lib/ddragon'
import { cn } from '@/lib/utils'
import { MATCHUP_LIMITS } from '@/lib/matchupBoardCore'
import { appendName, readIconText } from '@/lib/matchupIconsCore'
import { useItems, type ItemMeta } from './TimingRow'

export interface SpellMeta { key: string; name: string; icon: string }

/** Summoner spells of Summoner's Rift (Data Dragon summoner.json, UI language), one request per launch and language. */
const spellLists = new Map<string, Promise<SpellMeta[]>>()
export function useSummonerSpells(): SpellMeta[] {
  const { i18n } = useTranslation()
  const lang = i18n.language?.startsWith('fr') ? 'fr_FR' : 'en_US'
  const [spells, setSpells] = useState<SpellMeta[]>([])
  useEffect(() => {
    let p = spellLists.get(lang)
    if (!p) {
      p = getDdragonVersion().then(async (v) => {
        const r = await fetch(`${DDRAGON_BASE}/cdn/${v}/data/${lang}/summoner.json`)
        const data = (await r.json()) as { data?: Record<string, { id?: string; name?: string; image?: { full?: string }; modes?: string[] }> }
        return Object.values(data.data ?? {})
          .filter((s) => s.id && s.name && s.modes?.includes('CLASSIC'))
          .map((s) => ({ key: s.id as string, name: (s.name as string).slice(0, 40), icon: `${DDRAGON_BASE}/cdn/${v}/img/spell/${s.image?.full ?? `${s.id}.png`}` }))
          .sort((a, b) => a.name.localeCompare(b.name))
      }).catch(() => { spellLists.delete(lang); return [] })
      spellLists.set(lang, p)
    }
    let alive = true
    void p.then((x) => { if (alive) setSpells(x) })
    return () => { alive = false }
  }, [lang])
  return spells
}

/**
 * A build or summoner text with the items / spells it names shown as icons (user 10/12: « remplace l'écrit par des
 * icônes »): « Tabi → Hearthbound Axe → Trinity » reads as three item icons with arrows; words that are not items stay text.
 */
export function IconText({ text, kind, size = 22, className }: { text: string; kind: 'item' | 'spell'; size?: number; className?: string }) {
  const items = useItems()
  const spells = useSummonerSpells()
  const pieces = useMemo(() => readIconText(text, kind, items, spells), [text, kind, items, spells])
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const spellByKey = useMemo(() => new Map(spells.map((s) => [s.key, s])), [spells])
  if (!text.trim()) return null
  return (
    <span className={cn('inline-flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-sm text-ink-hi', className)}>
      {pieces.map((p, i) => {
        if (p.kind === 'text') return <span key={i} className="whitespace-pre-wrap text-ink">{p.text.trim() === '→' || p.text.trim() === '->' ? '›' : p.text}</span>
        const meta = p.kind === 'item' ? itemById.get(p.id) : spellByKey.get(p.key)
        if (!meta) return <span key={i}>{p.text}</span>
        return <img key={i} src={meta.icon} alt={meta.name} title={meta.name} width={size} height={size} className="rounded-[4px] ring-1 ring-rule" style={{ width: size, height: size }} />
      })}
    </span>
  )
}

/** Item search: type a few letters, pick an item; its name is appended to the field (« … → Trinity Force »). */
function ItemPicker({ onPick }: { onPick: (it: ItemMeta) => void }) {
  const { t } = useTranslation()
  const items = useItems()
  const [q, setQ] = useState('')
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const hits = useMemo(() => (q.trim().length < 2 ? [] : items.filter((i) => fold(i.name).includes(fold(q.trim()))).slice(0, 8)), [items, q])
  return (
    <div className="mt-1 rounded-md border border-rule bg-surface p-1.5" data-testid="item-picker">
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('matchups.placeholder.item')} aria-label={t('matchups.item')} className="h-7 text-sm" />
      {hits.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1" role="listbox" aria-label={t('matchups.item')}>
          {hits.map((h) => (
            <button key={h.id} type="button" role="option" aria-selected={false} onClick={() => { onPick(h); setQ('') }} title={h.name}
              className="flex items-center gap-1 rounded border border-rule px-1 py-0.5 text-xs text-ink-hi hover:border-brand">
              <img src={h.icon} alt="" width={20} height={20} className="rounded-[3px]" />{h.name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** A build field (Départ / Core / Situationnel): the text, its icons under it, and « + Objet » to pick items. */
export function BuildField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState(false)
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="build-field">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</span>
        <button type="button" onClick={() => setPicking((v) => !v)} aria-expanded={picking}
          className="ml-auto flex items-center gap-0.5 rounded border border-rule px-1.5 text-[11px] font-semibold text-ink-hi hover:border-brand">
          <Plus className="h-3 w-3" />{t('matchups.icons.addItem')}
        </button>
      </div>
      <Input value={value} maxLength={MATCHUP_LIMITS.buildField} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="text-sm" />
      {picking && <ItemPicker onPick={(it) => onChange(appendName(value, it.name, 'item').slice(0, MATCHUP_LIMITS.buildField))} />}
      <div className="min-h-[24px]"><IconText text={value} kind="item" /></div>
    </div>
  )
}

/** Summoner spells: the text (« Flash + TP »), its icons, and one button per spell of the map to add it. */
export function SummonerField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder: string }) {
  const spells = useSummonerSpells()
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="summoner-field">
      <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={value} maxLength={MATCHUP_LIMITS.summoners} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} className="h-9 min-w-[160px] flex-1 text-sm" />
        <IconText text={value} kind="spell" size={26} />
        <span className="flex flex-wrap gap-1" role="group" aria-label={label}>
          {spells.map((s) => (
            <button key={s.key} type="button" title={s.name} aria-label={s.name} onClick={() => onChange(appendName(value, s.name, 'spell').slice(0, MATCHUP_LIMITS.summoners))}
              className="rounded-[4px] opacity-80 ring-1 ring-rule transition-opacity hover:opacity-100 hover:ring-brand">
              <img src={s.icon} alt="" width={24} height={24} className="rounded-[4px]" />
            </button>
          ))}
        </span>
      </div>
    </div>
  )
}
