import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Download, GitBranch, Loader2, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceRail } from '@/components/ui/game-controls'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import {
  EDGES, MATCHUP_LIMITS, SPELL_SLOTS, VERDICTS, emptyContent, groupPagesByKeystone, pagesForMatchup, prefillFromLastCard, resolveMatchupPage, stepsFilled, variantDiff, variantOf,
  type Lane, type MatchupContent, type MatchupRow, type RuneInfo, type RunePageInput, type RunePageRow, type RuneStyle, type Verdict,
} from '@/lib/matchupBoardCore'
import { KeystoneRail, RunePageStrip } from './RuneBits'
import { RunePageEditor } from './RunePageEditor'
import { useRuneImport } from './RunesPanel'
import { TimingRow, useItems } from './TimingRow'
import { GuideLinks, SkillOrderGrid } from './LaneExtras'
import { BuildField, SummonerPicker } from './IconText'
import { VERDICT_VAR } from './verdict'
import { ItemSlotPicker } from './ItemSlotPicker'
import { MatchupTile } from './MatchupTile'
import type { ItemClass } from '@/lib/matchupIconsCore'

type Tab = 'recap' | 'build' | 'timings' | 'wincon'
const TABS: Tab[] = ['recap', 'build', 'timings', 'wincon']
const STEP_OF: Record<Tab, 'essentials' | 'build' | 'lane' | 'wincon'> = { recap: 'essentials', build: 'build', timings: 'lane', wincon: 'wincon' }

/**
 * One matchup sheet, opened as its own view inside Fiches matchup (Chief 10/12, user: not a pop-up, there is not enough
 * room): a header with the way back, the matchup, the verdict, the four tabs and Enregistrer; the tab's content fills
 * the page and scrolls inside (two columns from 1280 px). Saved with « Enregistrer » (matchupsSave normalizes and caps
 * everything again), then back to where the sheet was opened from.
 *
 * Runes (Chief 10/12): a saved build, or a variant of it made for this matchup only (« Ajuster pour ce matchup »); a
 * variant shows what it changes and can be « appliquée à tous les matchups ».
 */
export function MatchupEditor({ champion, lane, opponent, opponentName, championName, row, rows, itemClass, pages, styles, index, backLabel, onClose, onSaved, onDeleted, onPagesChange }: {
  champion: string
  lane: Lane
  opponent: string
  opponentName: string
  championName: string
  row: MatchupRow | null
  /** Every card, for the pre-fill of a new one. */
  rows: MatchupRow[]
  /** The class the item lists open on (from the champion's Data Dragon tags and the lane). */
  itemClass: ItemClass | null
  pages: RunePageRow[]
  styles: RuneStyle[]
  index: Map<number, RuneInfo>
  backLabel: string
  onClose: () => void
  onSaved: (r: MatchupRow) => void
  onDeleted: (id: string) => void
  onPagesChange: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const importPage = useRuneImport()
  const items = useItems()
  const [tab, setTab] = useState<Tab>('recap')
  const [c, setC] = useState<MatchupContent>(emptyContent())
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [pageId, setPageId] = useState<string | null>(null)
  const [keystone, setKeystone] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [runeEditor, setRuneEditor] = useState<(RunePageInput & { id: string | null }) | null | 'new'>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [prefilledFrom, setPrefilledFrom] = useState<string | null>(null)

  useEffect(() => {
    setTab('recap')
    // User 10/12 (« le moins d'effort possible »): a new card starts from the last card of this champion and lane.
    const pre = row ? null : prefillFromLastCard(rows, pages, champion, lane, opponent)
    setPrefilledFrom(pre?.from ?? null)
    setC(row ? row.content : pre?.content ?? emptyContent())
    setVerdict(row?.verdict ?? null)
    const startPage = row?.runePageId ?? pre?.runePageId ?? null
    setPageId(startPage)
    setKeystone(startPage ? pages.find((p) => p.id === startPage)?.keystoneId ?? null : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset when another card opens
  }, [row?.id, opponent])

  const usable = useMemo(() => pagesForMatchup(pages, champion, lane, opponent), [pages, champion, lane, opponent])
  const grouped = useMemo(() => groupPagesByKeystone(usable, styles), [usable, styles])
  const counts = useMemo(() => new Map(grouped.groups.map((g) => [g.keystone.id, g.pages.length])), [grouped])
  // This matchup's variants first, then this champion's builds for the lane, the generic ones, other champions'.
  const choices = useMemo(() => {
    const list = keystone == null ? usable : usable.filter((p) => p.keystoneId === keystone)
    const rank = (p: RunePageRow) => (p.baseId ? -1 : p.champion === champion ? (p.lane === lane ? 0 : 1) : p.champion == null ? 2 : 3)
    return [...list].sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 14)
  }, [usable, keystone, champion, lane])
  const used = resolveMatchupPage({ runePageId: pageId }, pages)
  const filled = stepsFilled(c, pageId)

  const set = <K extends keyof MatchupContent>(k: K, v: MatchupContent[K]) => setC((x) => ({ ...x, [k]: v }))
  const save = async () => {
    if (!window.api?.matchupsSave) return
    setBusy(true)
    try {
      const saved = await window.api.matchupsSave({ champion, lane, opponent, verdict, runePageId: pageId, content: c })
      if (saved) onSaved(saved)
      toast({ title: t('matchups.sheet.saved') })
      onClose()
    } catch {
      toast({ title: t('matchups.saveError'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!row) return
    await window.api?.matchupsDelete?.(row.id).catch(() => {})
    onDeleted(row.id)
    onClose()
  }
  const applyAll = async () => {
    if (!used?.variant) return
    const ok = await window.api?.runePagesApplyVariant?.(used.page.id).catch(() => false)
    if (ok && used.base) setPageId(used.base.id)
    toast({ title: t(ok ? 'matchups.variant.applied' : 'matchups.runes.saveError', { name: used.base?.name ?? '' }), variant: ok ? 'default' : 'destructive' })
    onPagesChange()
  }

  const L = MATCHUP_LIMITS
  /**
   * A text field sized to what is written (DECISIONS 11/12: « on ne voit quasiment que ça »): one line empty, grows with
   * the text up to ten lines, then scrolls. Empty room is filled by the layout, never by a stretched field.
   */
  const area = (k: 'trades' | 'patterns' | 'watch' | 'abuse' | 'never' | 'general', max: number) => (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-low">
      {t(`matchups.field.${k}`)}
      <Textarea value={c[k]} maxLength={max} rows={2} onChange={(e) => set(k, e.target.value)} placeholder={t(`matchups.placeholder.${k}`)}
        className="min-h-[38px] max-h-[14rem] resize-none overflow-y-auto text-sm font-normal normal-case tracking-normal [field-sizing:content]" data-testid={`area-${k}`} />
    </label>
  )
  /** A card of the sheet, as tall as its content. */
  const col = 'flex min-w-0 flex-col gap-3 rounded-xl border border-rule bg-surface/40 p-3'
  const draft: MatchupRow = { id: row?.id ?? 'draft', champion, lane, opponent, verdict, runePageId: pageId, content: c, updatedAt: row?.updatedAt ?? '' }
  /** User 11/12: the board's real tile, drawn from the draft as fields change, with what feeds which part. */
  const preview = (
    <section className={col} data-testid="sheet-tile-preview">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-brand">{t('matchups.tilePreview.title')}</h4>
        <span className="ml-auto text-[11px] text-ink-low">{t('matchups.tilePreview.live')}</span>
      </div>
      <div className="grid items-center gap-x-4 gap-y-3 sm:grid-cols-[minmax(232px,280px)_minmax(0,1fr)]">
        <MatchupTile row={draft} name={opponentName} page={used?.page} index={index} onOpen={() => {}} preview />
        <dl className="grid content-center gap-1 text-xs">
          {(['recap', 'verdict', 'runes', 'core', 'edges', 'timings', 'fill'] as const).map((k) => (
            <div key={k} className="flex min-w-0 flex-wrap gap-x-1.5">
              <dt className="font-semibold text-brand">{t(`matchups.tilePreview.legend.${k}.field`)}</dt>
              <dd className="text-ink"><span aria-hidden className="text-ink-low">→ </span>{t(`matchups.tilePreview.legend.${k}.part`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
  const label = (s: string) => <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{s}</span>

  const runes = (
    <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-rule bg-surface/40 p-3" data-testid="sheet-runes">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.runes')}</h4>
        <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setRuneEditor('new')}><Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.add')}</Button>
      </div>
      {/* The build this matchup uses: a saved build, or this matchup's variant of one. */}
      {used ? (
        <div className={cn('flex flex-col gap-2 rounded-md border p-2.5', used.variant ? 'border-series-violet/60' : 'border-brand/60 bg-brand/5')}
          style={used.variant ? { boxShadow: 'inset 3px 0 0 var(--series-violet)' } : undefined} data-testid="sheet-used-build">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.variant.used')}</span>
            <span className="min-w-0 truncate text-sm font-semibold text-ink-hi">{used.page.name}</span>
            {used.variant && (
              <span className="flex items-center gap-1 rounded bg-series-violet/20 px-1.5 py-0.5 text-[11px] font-bold uppercase text-ink-hi" data-testid="variant-badge"><GitBranch className="h-3 w-3" />{t('matchups.variant.badge')}</span>
            )}
            {used.variant && used.base && (
              <span className="text-[11px] text-ink-low">{t('matchups.variant.of', { name: used.base.name })}{(() => { const d = variantDiff(used.base, used.page); return d.length ? ` · ${d.map((x) => t(`matchups.variant.part.${x}`)).join(', ')}` : '' })()}</span>
            )}
          </div>
          <RunePageStrip page={used.page} index={index} />
          <div className="flex flex-wrap gap-1.5">
            {used.variant ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setRuneEditor({ ...used.page })} data-testid="variant-edit"><Pencil className="mr-1 h-3.5 w-3.5" />{t('matchups.variant.edit')}</Button>
                {used.base && <Button size="sm" variant="outline" onClick={() => void applyAll()} data-testid="variant-apply-all"><Upload className="mr-1 h-3.5 w-3.5" />{t('matchups.variant.applyAll')}</Button>}
                {used.base && <Button size="sm" variant="ghost" onClick={() => setPageId(used.base!.id)}>{t('matchups.variant.useBase')}</Button>}
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setRuneEditor(variantOf(used.page, champion, lane, opponent, opponentName))} data-testid="variant-create">
                <GitBranch className="mr-1 h-3.5 w-3.5" />{t('matchups.variant.create')}
              </Button>
            )}
            {typeof window.api?.runePagesImport === 'function' && (
              <Button size="sm" variant="outline" onClick={() => void importPage(used.page)}><Download className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.import')}</Button>
            )}
          </div>
        </div>
      ) : <p className="text-xs text-ink-low">{t('matchups.variant.none')}</p>}
      <KeystoneRail styles={styles} index={index} selected={keystone} onSelect={setKeystone} counts={counts} />
      <div className="grid content-start gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]" role="radiogroup" aria-label={t('matchups.field.runes')}>
        {choices.length === 0 && <p className="text-xs text-ink-low">{t('matchups.runes.noneForKeystone')}</p>}
        {choices.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={pageId === p.id} onClick={() => setPageId(pageId === p.id ? null : p.id)}
            className={cn('flex min-w-0 flex-col gap-1.5 rounded-md border p-2 text-left', pageId === p.id ? 'border-brand bg-brand/10' : 'border-rule hover:bg-raised')}
            style={p.baseId ? { boxShadow: 'inset 3px 0 0 var(--series-violet)' } : undefined}>
            <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink-hi">
              {p.champion && <ChampIcon championKey={p.champion} size={16} />}<span className="truncate">{p.name}</span>
              {p.baseId && <GitBranch className="h-3 w-3 shrink-0 text-ink-low" aria-label={t('matchups.variant.badge')} />}
            </span>
            <RunePageStrip page={p} index={index} compact />
          </button>
        ))}
      </div>
    </section>
  )

  return (
    <div className="animate-fade-in flex h-full min-h-0 flex-col gap-3" data-testid="matchup-editor">
      {/* Header: way back, the matchup, the verdict, Enregistrer. */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <Button variant="ghost" size="sm" onClick={onClose} data-testid="sheet-back"><ArrowLeft className="mr-1 h-4 w-4" />{backLabel}</Button>
        <ChampIcon championKey={champion} size={36} />
        <span className="text-xs font-bold uppercase text-ink-low">vs</span>
        <ChampIcon championKey={opponent} size={44} />
        <div className="min-w-0">
          <h1 className="truncate font-['Big_Shoulders_Display'] text-2xl font-extrabold uppercase leading-none tracking-wide text-ink-hi">{championName} vs {opponentName}</h1>
          <p className="mt-0.5 text-xs text-ink-low">{t(`matchups.lanes.${lane}`)} · {t('matchups.editorHint')}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {row && <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 className="mr-1 h-3.5 w-3.5" />{t('matchups.delete')}</Button>}
          <Button variant="ghost" size="sm" onClick={onClose}>{t('common.cancel')}</Button>
          <Button size="sm" onClick={() => void save()} disabled={busy} data-testid="matchup-save">{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t('matchups.save')}</Button>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={t('matchups.verdict')}>
          {label(t('matchups.verdict'))}
          {VERDICTS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={verdict === v} onClick={() => setVerdict(verdict === v ? null : v)}
              className={cn('rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors', verdict === v ? 'text-ground' : 'border-rule text-ink hover:bg-raised')}
              style={verdict === v ? { background: VERDICT_VAR[v], borderColor: VERDICT_VAR[v] } : { boxShadow: `inset 3px 0 0 ${VERDICT_VAR[v]}` }}>
              {t(`matchups.verdicts.${v}`)}
            </button>
          ))}
        </div>
        <ChoiceRail size="sm" className="ml-auto" label={t('matchups.tabsLabel')} value={tab} onChange={setTab}
          options={TABS.map((id, i) => ({ id, label: <span className="flex items-center gap-1"><span className={cn('flex h-4 w-4 items-center justify-center rounded-full text-[9px] font-bold', filled[STEP_OF[id]] ? 'bg-win text-ground' : 'border border-current opacity-60')}>{filled[STEP_OF[id]] ? '✓' : i + 1}</span>{t(`matchups.step.${id}`)}</span> }))} />
        {TABS.indexOf(tab) < TABS.length - 1 && (
          <Button size="sm" variant="outline" onClick={() => setTab(TABS[TABS.indexOf(tab) + 1])} data-testid="sheet-next">{t('matchups.step.next')} <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
        )}
      </div>

      {/* key: each tab opens at its top. */}
      <div key={tab} className="relative min-h-0 flex-1 overflow-y-auto pr-1">
        {tab === 'recap' && (
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            {/* Left: the essentials, then the live tile they draw. Right: the runes, then the general notes. */}
            <div className="flex min-w-0 flex-col gap-3">
            <div className={col}>
              {prefilledFrom && (
                <p className="flex flex-wrap items-center gap-2 rounded-md border border-series-teal/50 bg-series-teal/10 px-2.5 py-1.5 text-xs text-ink-hi" data-testid="sheet-prefilled">
                  <ChampIcon championKey={prefilledFrom} size={18} />{t('matchups.prefill.note', { name: prefilledFrom })}
                  <button type="button" className="ml-auto font-semibold text-link hover:underline" onClick={() => { setC(emptyContent()); setPageId(null); setPrefilledFrom(null) }}>{t('matchups.prefill.clear')}</button>
                </p>
              )}
              <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-low">
                {t('matchups.field.recap')} <span className="font-normal normal-case tracking-normal">{t('matchups.recapHint')}</span>
                <Input value={c.recap} maxLength={L.recap} onChange={(e) => set('recap', e.target.value)} placeholder={t('matchups.placeholder.recap')} className="text-sm font-semibold normal-case tracking-normal" data-testid="matchup-recap" />
              </label>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <div className="flex flex-col gap-1">
                  {label(t('matchups.field.earlyPrio'))}
                  <ChoiceRail size="sm" label={t('matchups.field.earlyPrio')} value={c.earlyPrio ?? 'none'} onChange={(v) => set('earlyPrio', v === 'none' ? null : v)}
                    options={[{ id: 'none' as const, label: '—' }, ...EDGES.map((e) => ({ id: e, label: t(`matchups.edge.${e}`) }))]} />
                </div>
                <div className="flex flex-col gap-1">
                  {label(t('matchups.field.lvl6'))}
                  <ChoiceRail size="sm" label={t('matchups.field.lvl6')} value={c.lvl6 ?? 'none'} onChange={(v) => set('lvl6', v === 'none' ? null : v)}
                    options={[{ id: 'none' as const, label: '—' }, ...EDGES.map((e) => ({ id: e, label: t(`matchups.edge.${e}`) }))]} />
                </div>
                <Input value={c.lvl6Note} maxLength={L.lvl6Note} onChange={(e) => set('lvl6Note', e.target.value)} placeholder={t('matchups.placeholder.lvl6Note')} aria-label={t('matchups.field.lvl6Note')} className="h-8 min-w-[200px] flex-1 text-sm" />
              </div>
              <SummonerPicker label={t('matchups.field.summoners')} picks={c.summonerPicks} text={c.summoners} onChange={(p, text) => setC((x) => ({ ...x, summonerPicks: p, summoners: text }))} />
            </div>
            {preview}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              {runes}
              <div className={col}>{area('general', L.text)}</div>
            </div>
          </div>
        )}

        {tab === 'build' && (
          // Two columns of item fields: the start and the first reset, then the core and the situational items.
          <div className="grid items-start gap-3 xl:grid-cols-2">
            {([['start', 'firstBack'], ['core']] as const).map((slots, colIndex) => (
              <div key={colIndex} className="flex min-w-0 flex-col gap-3">
                {slots.map((k) => (
                  <ItemSlotPicker key={k} slot={k} label={t(`matchups.field.build_${k}`)} ids={c.buildItems[k]} text={c.build[k]} defaultClass={itemClass}
                    onChange={(ids, text) => setC((x) => ({ ...x, buildItems: { ...x.buildItems, [k]: ids }, build: { ...x.build, [k]: text } }))} />
                ))}
                {colIndex === 1 && (
                  <div className="rounded-lg border border-rule bg-surface/50 p-3">
                    <BuildField label={t('matchups.field.build_situational')} value={c.build.situational} placeholder={t('matchups.placeholder.build_situational')}
                      onChange={(v) => set('build', { ...c.build, situational: v })} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {tab === 'timings' && (
          // DECISIONS 11/12: the skill order and the trades live here, with the patterns; the strong timings beside them.
          <div className="grid items-start gap-3 xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3">
              <SkillOrderGrid value={c.skillOrder} onChange={(v) => set('skillOrder', v)} />
              <div className={col}>
                {area('trades', L.text)}
                {area('patterns', L.text)}
              </div>
            </div>
            <div className={cn(col, 'gap-2')}>
            <p className="text-xs text-ink-low">{t('matchups.timingsHint')}</p>
            <div className="grid gap-2 2xl:grid-cols-2">
              {c.timings.map((tm, i) => (
                <TimingRow key={i} value={tm} items={items} onChange={(v) => set('timings', c.timings.map((x, j) => (j === i ? v : x)))} onRemove={() => set('timings', c.timings.filter((_, j) => j !== i))} />
              ))}
            </div>
            {c.timings.length < L.timings && (
              <Button size="sm" variant="outline" className="w-fit" onClick={() => set('timings', [...c.timings, { at: 'lvl 6', kind: 'level', who: 'me', note: '', level: 6, itemId: null, endLevel: null }])} data-testid="add-timing">
                <Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.addTiming')}
              </Button>
            )}
          </div>
          </div>
        )}

        {tab === 'wincon' && (
          // Two cards from 1280 px: the key spells and the guides; what to watch, abuse and never do, one under the other.
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className={col}>
            <section className="grid gap-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.spells')}</h4>
              {c.spells.map((s, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <ChoiceRail size="sm" label={t('matchups.spellSlot')} value={s.slot} onChange={(v) => set('spells', c.spells.map((x, j) => (j === i ? { ...x, slot: v } : x)))}
                    options={SPELL_SLOTS.map((k) => ({ id: k, label: k === 'S' ? t('matchups.summonerShort') : k, title: t(`matchups.slot.${k}`) }))} />
                  <Input value={s.cd} maxLength={L.spellCd} onChange={(e) => set('spells', c.spells.map((x, j) => (j === i ? { ...x, cd: e.target.value } : x)))}
                    placeholder={t('matchups.placeholder.cd')} className="h-8 w-24 text-sm" aria-label={t('matchups.cooldown')} />
                  <Input value={s.note} maxLength={L.spellNote} onChange={(e) => set('spells', c.spells.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))}
                    placeholder={t('matchups.placeholder.spellNote')} className="h-8 min-w-[160px] flex-1 text-sm" aria-label={t('matchups.spellNote')} />
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={t('matchups.remove')} onClick={() => set('spells', c.spells.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
                </div>
              ))}
              {c.spells.length < L.spells && (
                <Button size="sm" variant="outline" className="w-fit" onClick={() => set('spells', [...c.spells, { slot: 'E', cd: '', note: '' }])}>
                  <Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.addSpell')}
                </Button>
              )}
            </section>
            <GuideLinks value={c.guides} onChange={(v) => set('guides', v)} />
          </div>
          <div className={cn(col, 'md:grid md:grid-cols-3 md:items-start xl:flex xl:items-stretch')}>
            {area('watch', L.winconText)}
            {area('abuse', L.winconText)}
            {area('never', L.winconText)}
          </div>
          </div>
        )}
      </div>

      <RunePageEditor open={runeEditor !== null} onOpenChange={(v) => { if (!v) setRuneEditor(null) }} styles={styles} index={index}
        initial={runeEditor === 'new' ? null : runeEditor}
        defaults={{ champion, lane, keystoneId: keystone }}
        onSaved={(p) => { setPageId(p.id); setKeystone(p.keystoneId); onPagesChange() }} />
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} destructive title={t('matchups.deleteConfirm', { name: opponentName })}
        confirmLabel={t('matchups.delete')} onConfirm={() => void remove()} />
    </div>
  )
}
