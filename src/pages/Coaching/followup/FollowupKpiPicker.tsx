/**
 * « Ajouter un KPI suivi » (10/12): a searchable picker grouped by category (Résultats, Objectifs, Gold, Combats,
 * Vision, Carte) instead of a bare input. Every KPI shows its current team value and its trend over the 6 weeks
 * BEFORE it is followed, and the target comes prefilled with a suggestion in the KPI's unit (followupKpiSeriesCore
 * suggestTarget), so the coach never sets a target blind. Values: the series' catalogue (Stats collectives shared
 * filters applied), « — » while it loads or without a game.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownRight, ArrowUpRight, Check, ChevronDown, Minus, Search, Target } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FOLLOWUP_KPI_CATEGORIES, type FollowupKpiCategory, type FollowupKpiUnit } from '@/lib/teamFollowup'
import { currentOf, suggestTarget, trendOf } from '@/lib/followupKpiSeriesCore'
import type { KpiCatalogEntry } from './followupTypes'
import { kpiCatalog } from './useTeamFollowup'
import { useKpiFormat } from './followupUi'
import type { FollowupCtx } from './followupShared'

type Cat = 'all' | FollowupKpiCategory

/** The unit written after a value (« % » is part of the formatted value already). */
function useUnit() {
  const { t } = useTranslation()
  return (u: FollowupKpiUnit) => (u === 'pct' ? '' : t(`followup.kpiCat.unit.${u}`))
}

function Trend({ entry, delta }: { entry: KpiCatalogEntry; delta: number | null }) {
  const { t } = useTranslation()
  if (delta == null || Math.abs(delta) < 1e-9) return <Minus className="h-3.5 w-3.5 text-ink-low" aria-label={t('followup.kpiCat.flat')} />
  const good = entry.better === 'up' ? delta > 0 : delta < 0
  const Icon = delta > 0 ? ArrowUpRight : ArrowDownRight
  return <Icon className={cn('h-3.5 w-3.5', good ? 'text-win' : 'text-grave')} aria-label={t(good ? 'followup.kpiCat.better' : 'followup.kpiCat.worse')} />
}

export function FollowKpiPicker({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const fmt = useKpiFormat()
  const unit = useUnit()
  const catalog = useMemo(() => kpiCatalog(t), [t])
  const followed = useMemo(() => new Set(ctx.data.kpis.map((k) => k.key)), [ctx.data.kpis])
  const weekly = ctx.data.catalogWeekly
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<Cat>('all')
  const [picked, setPicked] = useState<KpiCatalogEntry | null>(null)
  const [target, setTarget] = useState('')
  const [touched, setTouched] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const valueOf = (e: KpiCatalogEntry) => currentOf(weekly?.[e.key] ?? [])
  const show = (e: KpiCatalogEntry, v: number | null) => (v == null ? '—' : `${fmt(e, v)}${unit(e.unit) ? ` ${unit(e.unit)}` : ''}`)
  const q = query.trim().toLowerCase()
  const options = catalog.filter((c) => !followed.has(c.key) && (cat === 'all' || c.category === cat) && (!q || c.label.toLowerCase().includes(q)))
  const groups = FOLLOWUP_KPI_CATEGORIES.map((g) => ({ g, items: options.filter((o) => o.category === g) })).filter((x) => x.items.length)

  const current = picked ? valueOf(picked) : null
  const delta = picked ? trendOf(weekly?.[picked.key] ?? []) : null
  const suggestion = picked ? suggestTarget(picked, current) : null
  const choose = (e: KpiCatalogEntry) => {
    setPicked(e); setOpen(false); setQuery('')
    const s = suggestTarget(e, valueOf(e))
    setTarget(s == null ? '' : String(s)); setTouched(false)
  }
  const follow = async () => {
    if (!picked) return
    const n = target.trim() ? Number(target.replace(',', '.')) : null
    const ok = await ctx.f.run('teamFollowupFollowKpi', ctx.groupId, { key: picked.key, target: n != null && Number.isFinite(n) ? n : null })
    if (ok) { setPicked(null); setTarget(''); setTouched(false) }
  }
  const unitLabel = picked ? (picked.unit === 'pct' ? '%' : unit(picked.unit)) : ''

  return (
    // One row (no taller than the input it replaced: the KPI cards above keep their room); the hint is the tooltip.
    <section aria-label={t('followup.kpis.addTitle')} title={t('followup.kpiCat.hint')} className="relative shrink-0 rounded-lg border border-rule bg-surface px-3 py-2" data-testid="followup-follow-kpi">
      <form className="grid items-stretch gap-2 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.9fr)_auto]" onSubmit={(e) => { e.preventDefault(); void follow() }}>
        {/* The KPI: a button opening the grouped, searchable list (upwards: the row sits at the bottom of the page). */}
        <div ref={root} className="relative min-w-0" data-kpi-picker>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
            className={cn('flex h-full min-h-[2.75rem] w-full items-center gap-2 rounded-md border px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              open ? 'border-[var(--series-gold)] bg-raised' : 'border-rule-strong bg-ground hover:border-[var(--series-gold)]/60')}>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 truncate text-[11px] font-semibold uppercase tracking-wide text-[var(--series-gold)]">
                <Target className="h-3 w-3 shrink-0" aria-hidden />{t('followup.kpis.addTitle')}
                {picked && <span className="truncate font-normal normal-case tracking-normal text-ink-low">· {t(`followup.kpiCat.cat.${picked.category}`)}</span>}
              </span>
              <span className={cn('block truncate text-[13.5px] font-semibold', picked ? 'text-ink-hi' : 'text-ink')}>{picked ? picked.label : t('followup.kpiCat.choose', { count: catalog.length - followed.size })}</span>
            </span>
            <ChevronDown className={cn('h-4 w-4 shrink-0 text-ink-low transition-transform', open && 'rotate-180')} aria-hidden />
          </button>
          {open && (
            <div role="listbox" aria-label={t('followup.kpiCat.listLabel')} className="absolute bottom-full left-0 z-40 mb-1.5 flex max-h-[min(26rem,70vh)] w-[min(34rem,calc(100vw-2rem))] flex-col rounded-lg border border-rule-strong bg-surface shadow-2xl">
              <div className="flex shrink-0 items-center gap-2 border-b border-rule px-3 py-2">
                <Search className="h-4 w-4 shrink-0 text-ink-low" aria-hidden />
                <input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('followup.kpis.search')} aria-label={t('followup.kpis.search')}
                  className="h-7 min-w-0 flex-1 bg-transparent text-[13px] text-ink-hi placeholder:text-ink-low focus:outline-none" />
              </div>
              <div className="flex shrink-0 flex-wrap gap-1 border-b border-rule px-3 py-2" role="group" aria-label={t('followup.kpiCat.categories')}>
                {(['all', ...FOLLOWUP_KPI_CATEGORIES] as const).map((c) => (
                  <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}
                    className={cn('h-6 rounded-full border px-2.5 text-[11.5px] font-medium', cat === c ? 'border-[var(--series-gold)] bg-[var(--series-gold)]/10 text-ink-hi' : 'border-rule text-ink-low hover:text-ink')}>
                    {c === 'all' ? t('followup.kpiCat.all') : t(`followup.kpiCat.cat.${c}`)}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto py-1">
                {groups.length === 0 && <p className="px-3 py-3 text-[12.5px] text-ink-low">{t('followup.kpiCat.none')}</p>}
                {groups.map(({ g, items }) => (
                  <div key={g}>
                    <p className="sticky top-0 bg-surface px-3 pb-0.5 pt-1.5 text-[10.5px] font-bold uppercase tracking-wider text-ink-low">{t(`followup.kpiCat.cat.${g}`)}</p>
                    {items.map((e) => {
                      const v = valueOf(e)
                      const on = picked?.key === e.key
                      return (
                        <button key={e.key} type="button" role="option" aria-selected={on} onClick={() => choose(e)}
                          className={cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] hover:bg-raised focus-visible:bg-raised focus-visible:outline-none', on && 'bg-raised')}>
                          <span className="w-4 shrink-0">{on && <Check className="h-3.5 w-3.5 text-[var(--series-gold)]" aria-hidden />}</span>
                          <span className="min-w-0 flex-1 truncate text-ink-hi">{e.label}</span>
                          <span className="shrink-0 tabular-nums text-ink">{show(e, v)}</span>
                          <span className="w-4 shrink-0"><Trend entry={e} delta={trendOf(weekly?.[e.key] ?? [])} /></span>
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Where the team is now: the current value over the last weeks, and which way it goes. */}
        <div className="flex min-w-0 flex-col justify-center rounded-md border border-rule bg-ground px-3 py-1.5" data-kpi-current>
          <span className="text-[11px] uppercase tracking-wide text-ink-low">{t('followup.kpiCat.now')}</span>
          {picked ? (
            <span className="flex items-baseline gap-1.5">
              <span className="whitespace-nowrap text-[15px] font-bold tabular-nums text-ink-hi">{show(picked, current)}</span>
              <Trend entry={picked} delta={delta} />
              <span className="hidden min-w-0 truncate text-[11.5px] text-ink-low xl:inline">{delta == null ? t('followup.kpiCat.noTrend') : t('followup.kpiCat.trend', { delta: fmt({ ...picked, format: 'signed' }, delta) + (picked.unit === 'pct' ? ` ${t('followup.kpis.pts')}` : unit(picked.unit) ? ` ${unit(picked.unit)}` : '') })}</span>
            </span>
          ) : <span className="text-[13px] text-ink-low">{weekly ? t('followup.kpiCat.pickFirst') : t('followup.kpiCat.loading')}</span>}
        </div>

        {/* The target, in the KPI's unit, prefilled with the suggestion. */}
        <label className="flex min-w-0 flex-col justify-center rounded-md border border-rule bg-ground px-3 py-1.5" data-kpi-target>
          <span className="text-[11px] uppercase tracking-wide text-ink-low">{t('followup.kpiCat.target')}</span>
          <span className="flex items-baseline gap-1.5">
            <input value={target} onChange={(e) => { setTarget(e.target.value); setTouched(true) }} inputMode="decimal" disabled={!picked}
              aria-label={t('followup.kpis.target')} placeholder="—"
              className="w-20 min-w-0 bg-transparent text-[15px] font-bold tabular-nums text-ink-hi placeholder:text-ink-low focus:outline-none disabled:opacity-60" />
            {/* Audit 10/12: « / partie » broke over two lines at 1024. */}
            {unitLabel && <span className="shrink-0 whitespace-nowrap text-[12px] text-ink-low">{unitLabel}</span>}
            {picked && suggestion != null && (touched
              ? <button type="button" onClick={() => { setTarget(String(suggestion)); setTouched(false) }} className="ml-auto truncate text-[11.5px] font-semibold text-link hover:underline">{t('followup.kpiCat.useSuggestion', { v: show(picked, suggestion) })}</button>
              : <span className="ml-auto truncate text-[11.5px] text-ink-low">{t('followup.kpiCat.suggested')}</span>)}
          </span>
        </label>

        <Button type="submit" className="h-auto min-h-[2.75rem] px-5" disabled={!picked || !ctx.f.can('teamFollowupFollowKpi')}>{t('followup.kpis.follow')}</Button>
      </form>
    </section>
  )
}
