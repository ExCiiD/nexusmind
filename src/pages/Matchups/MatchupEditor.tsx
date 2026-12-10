import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Download, Loader2, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChoiceRail } from '@/components/ui/game-controls'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import {
  EDGES, MATCHUP_LIMITS, SPELL_SLOTS, VERDICTS, emptyContent, groupPagesByKeystone,
  type Lane, type MatchupContent, type MatchupRow, type RuneInfo, type RunePageRow, type RuneStyle, type Verdict,
} from '@/lib/matchupBoardCore'
import { KeystoneRail, RunePageStrip } from './RuneBits'
import { RunePageEditor } from './RunePageEditor'
import { useRuneImport } from './RunesPanel'
import { TimingRow, useItems } from './TimingRow'
import { GuideLinks, SkillOrderGrid } from './LaneExtras'
import { BuildField, SummonerField } from './IconText'
import { VERDICT_VAR } from './verdict'

type Tab = 'recap' | 'build' | 'timings' | 'wincon'

/**
 * One matchup card, opened (DECISIONS 10/12): four tabs so nothing scrolls a long form — Récap & runes, Build & trades,
 * Timings clés, Win condition. Saved with « Enregistrer » (matchupsSave normalizes and caps everything again).
 */
export function MatchupEditor({ open, onOpenChange, champion, lane, opponent, opponentName, row, pages, styles, index, onSaved, onDeleted, onPagesChange }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  champion: string
  lane: Lane
  opponent: string
  opponentName: string
  row: MatchupRow | null
  pages: RunePageRow[]
  styles: RuneStyle[]
  index: Map<number, RuneInfo>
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
  const [editorOpen, setEditorOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!open) return
    setTab('recap')
    setC(row ? row.content : emptyContent())
    setVerdict(row?.verdict ?? null)
    setPageId(row?.runePageId ?? null)
    setKeystone(row?.runePageId ? pages.find((p) => p.id === row.runePageId)?.keystoneId ?? null : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row])

  const grouped = useMemo(() => groupPagesByKeystone(pages, styles), [pages, styles])
  const counts = useMemo(() => new Map(grouped.groups.map((g) => [g.keystone.id, g.pages.length])), [grouped])
  // This champion's pages first (then the generic ones, then other champions'), for the chosen keystone.
  const choices = useMemo(() => {
    const list = keystone == null ? pages : pages.filter((p) => p.keystoneId === keystone)
    const rank = (p: RunePageRow) => (p.champion === champion ? (p.lane === lane ? 0 : 1) : p.champion == null ? 2 : 3)
    return [...list].sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 12)
  }, [pages, keystone, champion, lane])
  const selected = pages.find((p) => p.id === pageId)

  const set = <K extends keyof MatchupContent>(k: K, v: MatchupContent[K]) => setC((x) => ({ ...x, [k]: v }))
  const save = async () => {
    if (!window.api?.matchupsSave) return
    setBusy(true)
    try {
      const saved = await window.api.matchupsSave({ champion, lane, opponent, verdict, runePageId: pageId, content: c })
      if (saved) onSaved(saved)
      onOpenChange(false)
    } catch {
      toast({ title: t('matchups.saveError'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!row) return
    await window.api?.matchupsDelete?.(row.id).catch(() => {})
    onDeleted(row.id)
    onOpenChange(false)
  }

  const L = MATCHUP_LIMITS
  const area = (k: 'trades' | 'patterns' | 'watch' | 'abuse' | 'never' | 'general', max: number, rows = 4) => (
    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-low">
      {t(`matchups.field.${k}`)}
      <Textarea value={c[k]} maxLength={max} rows={rows} onChange={(e) => set(k, e.target.value)} placeholder={t(`matchups.placeholder.${k}`)}
        className="resize-none text-sm font-normal normal-case tracking-normal" />
    </label>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(700px,92vh)] max-w-4xl flex-col gap-3 overflow-hidden p-5" data-testid="matchup-editor">
        <div className="flex shrink-0 items-center gap-3 pr-8">
          <ChampIcon championKey={champion} size={36} />
          <span className="text-xs font-bold uppercase text-ink-low">vs</span>
          <ChampIcon championKey={opponent} size={44} />
          <div className="min-w-0">
            <DialogTitle className="truncate text-lg font-bold text-ink-hi">{opponentName}</DialogTitle>
            <DialogDescription className="text-xs text-ink-low">{t(`matchups.lanes.${lane}`)} · {t('matchups.editorHint')}</DialogDescription>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2" role="radiogroup" aria-label={t('matchups.verdict')}>
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.verdict')}</span>
          {VERDICTS.map((v) => (
            <button key={v} type="button" role="radio" aria-checked={verdict === v} onClick={() => setVerdict(verdict === v ? null : v)}
              className={cn('rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors', verdict === v ? 'text-ground' : 'border-rule text-ink hover:bg-raised')}
              style={verdict === v ? { background: VERDICT_VAR[v], borderColor: VERDICT_VAR[v] } : { boxShadow: `inset 3px 0 0 ${VERDICT_VAR[v]}` }}>
              {t(`matchups.verdicts.${v}`)}
            </button>
          ))}
        </div>

        <ChoiceRail size="sm" className="shrink-0 self-start" label={t('matchups.tabsLabel')} value={tab} onChange={setTab}
          options={(['recap', 'build', 'timings', 'wincon'] as Tab[]).map((id) => ({ id, label: t(`matchups.tab.${id}`) }))} />

        {/* key: each tab opens at its top (audit 10/12: the build tab opened scrolled down). */}
        <div key={tab} className="relative min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === 'recap' && (
            <div className="grid gap-3">
              <label className="flex flex-col gap-1 text-[11px] font-bold uppercase tracking-wider text-ink-low">
                {t('matchups.field.recap')} <span className="font-normal normal-case tracking-normal">{t('matchups.recapHint')}</span>
                <Input value={c.recap} maxLength={L.recap} onChange={(e) => set('recap', e.target.value)} placeholder={t('matchups.placeholder.recap')} className="text-sm font-semibold normal-case tracking-normal" data-testid="matchup-recap" />
              </label>
              <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.earlyPrio')}</span>
                  <ChoiceRail size="sm" label={t('matchups.field.earlyPrio')} value={c.earlyPrio ?? 'none'} onChange={(v) => set('earlyPrio', v === 'none' ? null : v)}
                    options={[{ id: 'none' as const, label: '—' }, ...EDGES.map((e) => ({ id: e, label: t(`matchups.edge.${e}`) }))]} />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.lvl6')}</span>
                  <ChoiceRail size="sm" label={t('matchups.field.lvl6')} value={c.lvl6 ?? 'none'} onChange={(v) => set('lvl6', v === 'none' ? null : v)}
                    options={[{ id: 'none' as const, label: '—' }, ...EDGES.map((e) => ({ id: e, label: t(`matchups.edge.${e}`) }))]} />
                </div>
                <Input value={c.lvl6Note} maxLength={L.lvl6Note} onChange={(e) => set('lvl6Note', e.target.value)} placeholder={t('matchups.placeholder.lvl6Note')} aria-label={t('matchups.field.lvl6Note')} className="h-8 min-w-[200px] flex-1 text-sm" />
              </div>
              <section className="rounded-lg border border-rule bg-surface/50 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.field.runes')}</h4>
                  <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setEditorOpen(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.add')}</Button>
                </div>
                <KeystoneRail styles={styles} index={index} selected={keystone} onSelect={setKeystone} counts={counts} />
                <div className="mt-2 grid gap-1.5 md:grid-cols-2" role="radiogroup" aria-label={t('matchups.field.runes')}>
                  {choices.length === 0 && <p className="text-xs text-ink-low">{t('matchups.runes.noneForKeystone')}</p>}
                  {choices.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={pageId === p.id} onClick={() => setPageId(pageId === p.id ? null : p.id)}
                      className={cn('flex min-w-0 flex-col gap-1.5 rounded-md border p-2 text-left', pageId === p.id ? 'border-brand bg-brand/10' : 'border-rule hover:bg-raised')}>
                      <span className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-ink-hi">
                        {p.champion && <ChampIcon championKey={p.champion} size={16} />}<span className="truncate">{p.name}</span>
                      </span>
                      <RunePageStrip page={p} index={index} compact />
                    </button>
                  ))}
                </div>
                {selected && typeof window.api?.runePagesImport === 'function' && (
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => void importPage(selected)}><Download className="mr-1 h-3.5 w-3.5" />{t('matchups.runes.import')}</Button>
                )}
              </section>
              <SummonerField label={t('matchups.field.summoners')} value={c.summoners} placeholder={t('matchups.placeholder.summoners')} onChange={(v) => set('summoners', v)} />
              <GuideLinks value={c.guides} onChange={(v) => set('guides', v)} />
            </div>
          )}

          {tab === 'build' && (
            <div className="grid gap-3">
              <div className="grid gap-2 md:grid-cols-3">
                {(['start', 'core', 'situational'] as const).map((k) => (
                  <BuildField key={k} label={t(`matchups.field.build_${k}`)} value={c.build[k]} placeholder={t(`matchups.placeholder.build_${k}`)}
                    onChange={(v) => set('build', { ...c.build, [k]: v })} />
                ))}
              </div>
              <SkillOrderGrid value={c.skillOrder} onChange={(v) => set('skillOrder', v)} />
              <div className="grid gap-3 md:grid-cols-2">
                {area('trades', L.text, 5)}
                {area('patterns', L.text, 5)}
              </div>
              {area('general', L.text, 4)}
            </div>
          )}

          {tab === 'timings' && (
            <div className="grid gap-2">
              <p className="text-xs text-ink-low">{t('matchups.timingsHint')}</p>
              {c.timings.map((tm, i) => (
                <TimingRow key={i} value={tm} items={items} onChange={(v) => set('timings', c.timings.map((x, j) => (j === i ? v : x)))} onRemove={() => set('timings', c.timings.filter((_, j) => j !== i))} />
              ))}
              {c.timings.length < L.timings && (
                <Button size="sm" variant="outline" className="w-fit" onClick={() => set('timings', [...c.timings, { at: 'lvl 6', kind: 'level', who: 'me', note: '', level: 6, itemId: null, endLevel: null }])} data-testid="add-timing">
                  <Plus className="mr-1 h-3.5 w-3.5" />{t('matchups.addTiming')}
                </Button>
              )}
            </div>
          )}

          {tab === 'wincon' && (
            <div className="grid gap-3">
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
              <div className="grid gap-3 md:grid-cols-3">
                {area('watch', L.winconText, 5)}
                {area('abuse', L.winconText, 5)}
                {area('never', L.winconText, 5)}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-rule pt-3">
          {row && (
            <Button variant="destructive" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 className="mr-1 h-3.5 w-3.5" />{t('matchups.delete')}</Button>
          )}
          <Button variant="ghost" className="ml-auto" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={() => void save()} disabled={busy} data-testid="matchup-save">
            {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t('matchups.save')}
          </Button>
        </div>
      </DialogContent>
      <RunePageEditor open={editorOpen} onOpenChange={setEditorOpen} styles={styles} index={index} initial={null}
        defaults={{ champion, lane, keystoneId: keystone }}
        onSaved={(p) => { setPageId(p.id); setKeystone(p.keystoneId); onPagesChange() }} />
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} destructive title={t('matchups.deleteConfirm', { name: opponentName })}
        confirmLabel={t('matchups.delete')} onConfirm={() => void remove()} />
    </Dialog>
  )
}
