import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { DDRAGON_BASE, getDdragonVersion } from '@/lib/ddragon'
import { cn } from '@/lib/utils'
import { MATCHUP_LIMITS, addSummoner, removeSummoner, summonerText, type SummonerPicks } from '@/lib/matchupBoardCore'
import { appendName, readIconText, summonerKeysFromText } from '@/lib/matchupIconsCore'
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

/**
 * Summoner spells (Chief 10/12, user feedback): exactly two, joined by « + », then up to two alternatives joined by
 * « ou », each one optionally « à la place de » one of the pair. The chosen spells sit in their own zone; the list to
 * pick from sits under a divider and hides once three or four are chosen (« Modifier » reopens it). No free text: the
 * stored text (`summoners`) is derived from the choice.
 */
export function SummonerPicker({ label, picks, text, onChange }: {
  label: string
  picks: SummonerPicks
  /** The card's older free text, read once into picks when the card has none yet. */
  text: string
  onChange: (picks: SummonerPicks, text: string) => void
}) {
  const { t } = useTranslation()
  const spells = useSummonerSpells()
  const byKey = useMemo(() => new Map(spells.map((s) => [s.key, s])), [spells])
  const nameOf = (k: string) => byKey.get(k)?.name ?? k.replace(/^Summoner/, '')
  const words = { or: t('matchups.summ.or'), insteadOf: t('matchups.summ.insteadOf') }
  const set = (p: SummonerPicks) => onChange(p, summonerText(p, nameOf, words))
  // An older card (« Flash + TP ») becomes picks once the spell list is known.
  useEffect(() => {
    if (picks.main.length || !text.trim() || spells.length === 0) return
    const keys = summonerKeysFromText(text, spells)
    if (keys.length) set(keys.reduce(addSummoner, { main: [], alts: [] } as SummonerPicks))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the spells arrive
  }, [spells.length])
  const total = picks.main.length + picks.alts.length
  const [editing, setEditing] = useState(false)
  // Audit beta.2: the list closes once the pair is chosen; « + Alternative » reopens it (up to 4 spells, × removes).
  const listOpen = total < 4 && (picks.main.length < 2 || editing)
  const chosen = new Set([...picks.main, ...picks.alts.map((a) => a.key)])
  const icon = (k: string, size: number) => {
    const s = byKey.get(k)
    return s ? <img src={s.icon} alt="" width={size} height={size} className="rounded-[5px]" style={{ width: size, height: size }} /> : <span className="inline-block rounded-[5px] bg-raised" style={{ width: size, height: size }} />
  }
  const chip = (k: string, extra?: ReactNode) => (
    <span key={k} className="flex items-center gap-1.5 rounded-md border border-rule-strong bg-ground/50 py-1 pl-1 pr-1.5" data-testid="summoner-chosen">
      {icon(k, 30)}
      <span className="flex flex-col leading-tight">
        <span className="text-xs font-semibold text-ink-hi">{nameOf(k)}</span>
        {extra}
      </span>
      <button type="button" onClick={() => set(removeSummoner(picks, k))} aria-label={`${t('matchups.summ.remove')} · ${nameOf(k)}`} title={t('matchups.summ.remove')}
        className="ml-0.5 rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
    </span>
  )
  return (
    <section className="rounded-lg border border-rule bg-surface/50 p-3" data-testid="summoner-field">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{label}</h4>
        <span className="text-[11px] text-ink-low">{t('matchups.summ.hint')}</span>
        {picks.main.length === 2 && total < 4 && (
          <button type="button" onClick={() => setEditing((v) => !v)} aria-expanded={editing} className="ml-auto rounded border border-rule px-2 py-0.5 text-[11px] font-semibold text-ink-hi hover:border-brand" data-testid="summoner-edit">
            {editing ? t('matchups.summ.done') : t('matchups.summ.more')}
          </button>
        )}
      </div>
      {/* The choice: the pair, then the alternatives. */}
      <div className="flex min-h-[46px] flex-wrap items-center gap-2 rounded-md bg-brand/[0.06] p-2 ring-1 ring-inset ring-brand/30" data-testid="summoner-chosen-zone">
        {total === 0 && <span className="text-xs text-ink-low">{t('matchups.summ.empty')}</span>}
        {picks.main.map((k, i) => (
          <span key={k} className="flex items-center gap-2">{i > 0 && <b className="text-ink-low">+</b>}{chip(k)}</span>
        ))}
        {picks.main.length === 1 && <span className="rounded-md border border-dashed border-rule px-3 py-2 text-[11px] text-ink-low">{t('matchups.summ.second')}</span>}
        {picks.alts.map((a) => (
          <span key={a.key} className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase text-ink-low">{t('matchups.summ.or')}</span>
            {chip(a.key, (
              <span className="flex items-center gap-1 text-[10px] text-ink-low" role="radiogroup" aria-label={t('matchups.summ.insteadOf')}>
                {t('matchups.summ.insteadOf')}
                {picks.main.map((m, i) => (
                  <button key={m} type="button" role="radio" aria-checked={a.replaces === i} title={nameOf(m)} aria-label={nameOf(m)}
                    onClick={() => set({ ...picks, alts: picks.alts.map((x) => (x.key === a.key ? { ...x, replaces: x.replaces === i ? null : (i as 0 | 1) } : x)) })}
                    className={cn('rounded-[4px] p-px', a.replaces === i ? 'ring-2 ring-brand' : 'opacity-50 hover:opacity-100')}>
                    {icon(m, 16)}
                  </button>
                ))}
              </span>
            ))}
          </span>
        ))}
      </div>
      {listOpen && total < 4 && (
        <>
          <div className="my-2.5 border-t border-rule" role="separator" />
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('matchups.summ.add')}>
            <span className="mr-1 text-[11px] text-ink-low">{picks.main.length < 2 ? t('matchups.summ.add') : t('matchups.summ.addAlt')}</span>
            {spells.filter((s) => !chosen.has(s.key)).map((s) => (
              <button key={s.key} type="button" title={s.name} aria-label={s.name} onClick={() => set(addSummoner(picks, s.key))} data-testid="summoner-option"
                className="rounded-[5px] opacity-70 grayscale-[40%] transition hover:opacity-100 hover:grayscale-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-link">
                <img src={s.icon} alt="" width={24} height={24} className="rounded-[5px]" />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** The chosen summoners, read-only (board views, second screen): « [Flash] + [TP] ou [Barrière] ». Older cards: from their text. */
export function SummonerPicksView({ picks, text, size = 24 }: { picks: SummonerPicks; text: string; size?: number }) {
  const { t } = useTranslation()
  const spells = useSummonerSpells()
  const byKey = useMemo(() => new Map(spells.map((s) => [s.key, s])), [spells])
  const p = picks.main.length ? picks : summonerKeysFromText(text, spells).reduce(addSummoner, { main: [], alts: [] } as SummonerPicks)
  if (p.main.length === 0) return text.trim() ? <span className="text-sm text-ink-hi">{text}</span> : null
  const img = (k: string, s = size) => {
    const m = byKey.get(k)
    return m ? <img src={m.icon} alt={m.name} title={m.name} width={s} height={s} className="rounded-[4px] ring-1 ring-rule" style={{ width: s, height: s }} /> : null
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-sm" data-testid="summoner-view">
      {p.main.map((k, i) => <span key={k} className="flex items-center gap-1.5">{i > 0 && <b className="text-ink-low">+</b>}{img(k)}</span>)}
      {p.alts.map((a) => (
        <span key={a.key} className="flex items-center gap-1.5">
          <span className="text-[11px] font-bold uppercase text-ink-low">{t('matchups.summ.or')}</span>
          {img(a.key, Math.round(size * 0.85))}
          {a.replaces != null && p.main[a.replaces] && <span className="text-[10px] text-ink-low">({t('matchups.summ.insteadOf')} {byKey.get(p.main[a.replaces])?.name ?? ''})</span>}
        </span>
      ))}
    </span>
  )
}
