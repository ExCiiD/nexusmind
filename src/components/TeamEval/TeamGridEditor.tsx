import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { invalidateCached } from '@/lib/queryCache'
import { groupKey } from '@/lib/groupQueries'
import type { TrialRole } from '@/lib/trials'
import { EVAL_LANES, MAX_CRITERIA, MAX_FAMILIES, gridProblems, newCriterionKey, newFamilyKey, type TeamGrid, type TeamGridCriterion } from '@/lib/teamEval'
import { teamEvalErrorKey } from './teamEvalErrors'

const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position
const inputCls = 'h-7 w-full min-w-0 rounded border border-[#262C3A] bg-[#11141C] px-2 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none disabled:opacity-70'

/**
 * The group's team-play grid (12/12, mock-ups docs/notes/eval-joueurs/editor-*): shared by Essais and Coaching ›
 * Joueurs. Categories and criteria are added, renamed, reordered, retired (archived: their scores stay in the
 * history) and restored; a criterion has a common label, a label per lane when wanted, and the lanes it applies to.
 * Only the owner and the head coach save it (the server checks); the others read it.
 */
export function TeamGridEditor({ groupId, grid, canEdit, onClose, onDirty }: {
  groupId: string
  grid: TeamGrid
  canEdit: boolean
  onClose: () => void
  onDirty?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [draft, setDraft] = useState<TeamGrid>(() => structuredClone(grid))
  const [laneView, setLaneView] = useState<TrialRole | null>('TOP')
  const [retiredOpen, setRetiredOpen] = useState(false)
  const [lanesFor, setLanesFor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const popRef = useRef<HTMLDivElement>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(grid)
  useEffect(() => { onDirty?.(dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!retiredOpen && !lanesFor) return
    const close = (e: MouseEvent) => { if (!popRef.current?.contains(e.target as Node)) { setRetiredOpen(false); setLanesFor(null) } }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [retiredOpen, lanesFor])

  const families = useMemo(() => draft.families.filter((f) => !f.archived).sort(byPos), [draft])
  const critOf = (fam: string) => draft.criteria.filter((c) => c.family === fam && !c.archived).sort(byPos)
  const retired = [...draft.families.filter((f) => f.archived).map((f) => ({ kind: 'family' as const, key: f.key, label: f.label, family: null as string | null })),
    ...draft.criteria.filter((c) => c.archived || draft.families.find((f) => f.key === c.family)?.archived).filter((c) => c.archived).map((c) => ({ kind: 'criterion' as const, key: c.key, label: c.label, family: c.family }))]
  const problems = gridProblems(draft)

  const patchCrit = (key: string, p: Partial<TeamGridCriterion>) => setDraft((d) => ({ ...d, criteria: d.criteria.map((c) => (c.key === key ? { ...c, ...p } : c)) }))
  const patchFam = (key: string, p: { label?: string; archived?: boolean }) => setDraft((d) => ({ ...d, families: d.families.map((f) => (f.key === key ? { ...f, ...p } : f)) }))
  const move = (list: Array<{ key: string; position: number }>, key: string, dir: -1 | 1, kind: 'family' | 'criterion') => {
    const i = list.findIndex((x) => x.key === key); const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return
    const order = list.map((x) => x.key); [order[i], order[j]] = [order[j], order[i]]
    const pos = new Map(order.map((k, n) => [k, n]))
    setDraft((d) => kind === 'family'
      ? { ...d, families: d.families.map((f) => (pos.has(f.key) ? { ...f, position: pos.get(f.key) as number } : f)) }
      : { ...d, criteria: d.criteria.map((c) => (pos.has(c.key) ? { ...c, position: pos.get(c.key) as number } : c)) })
  }
  const addCriterion = (fam: string) => setDraft((d) => {
    const label = t('teamEval.editor.newCriterion')
    const key = newCriterionKey(fam, `${label} ${d.criteria.length + 1}`, new Set(d.criteria.map((c) => c.key)))
    return { ...d, criteria: [...d.criteria, { key, family: fam, label, laneLabels: null, lanes: null, position: Math.max(-1, ...d.criteria.filter((c) => c.family === fam).map((c) => c.position)) + 1, archived: false }] }
  })
  const addFamily = () => setDraft((d) => {
    const label = t('teamEval.editor.newFamily')
    const key = newFamilyKey(`${label} ${d.families.length + 1}`, new Set(d.families.map((f) => f.key)))
    return { ...d, families: [...d.families, { key, label, position: Math.max(-1, ...d.families.map((f) => f.position)) + 1, archived: false }] }
  })
  const setLaneLabel = (c: TeamGridCriterion, lane: TrialRole, value: string) => {
    const next = { ...(c.laneLabels ?? {}) }
    if (value.trim() === '') delete next[lane]; else next[lane] = value
    patchCrit(c.key, { laneLabels: Object.keys(next).length ? next : null })
  }
  const toggleLane = (c: TeamGridCriterion, lane: TrialRole) => {
    const cur = c.lanes ?? [...EVAL_LANES]
    const next = cur.includes(lane) ? cur.filter((l) => l !== lane) : [...cur, lane]
    patchCrit(c.key, { lanes: next.length === 0 || next.length === EVAL_LANES.length ? null : EVAL_LANES.filter((l) => next.includes(l)) })
  }
  const lanesText = (c: TeamGridCriterion) => (!c.lanes ? t('teamEval.editor.allLanes') : c.lanes.map((l) => t(`tryouts.roles.${l}`)).join(' · '))

  const save = async () => {
    setBusy(true)
    try {
      await window.api.teamGridSave(groupId, { ...draft, custom: true })
      invalidateCached(groupKey(groupId, 'team-grid'))
      onDirty?.(false)
      toast({ title: t('teamEval.editor.saved'), variant: 'gold' })
      onClose()
    } catch (err) { toast({ title: t(teamEvalErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }

  const nRows = families.reduce((n, f) => n + 1 + critOf(f.key).length, 0)
  const cell = 'flex items-center border-b border-rule/50 px-2 text-[13px]'
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5" data-testid="team-grid-editor">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={onClose} className="inline-flex items-center text-[13px] text-ink-low hover:text-ink-hi"><ChevronLeft className="h-3.5 w-3.5" />{t('teamEval.editor.back')}</button>
        <h3 className="font-display text-2xl font-bold normal-case text-ink-hi">{t('teamEval.editor.title')}</h3>
        <span className="hidden text-[12.5px] text-ink-low xl:inline">{t('teamEval.editor.sub')}</span>
        <span className="ml-auto text-[12.5px] text-ink-low">{t('teamEval.editor.labels')}</span>
        <div role="radiogroup" aria-label={t('teamEval.editor.labels')} className="flex gap-0.5 rounded-md border border-rule p-[3px] font-display">
          {([null, ...EVAL_LANES] as Array<TrialRole | null>).map((l) => (
            <button key={l ?? 'common'} type="button" role="radio" aria-checked={laneView === l} onClick={() => setLaneView(l)}
              className={cn('rounded px-2.5 py-1 text-[13px]', laneView === l ? 'bg-[#1E2330] font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>{l ? t(`tryouts.roles.${l}`) : t('teamEval.editor.common')}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {canEdit && <Button size="sm" variant="outline" onClick={addFamily} disabled={draft.families.length >= MAX_FAMILIES}><Plus className="mr-1 h-3.5 w-3.5" />{t('teamEval.editor.addFamily')}</Button>}
        <div className="relative" ref={retiredOpen ? popRef : undefined}>
          <Button size="sm" variant="outline" aria-expanded={retiredOpen} onClick={() => setRetiredOpen((v) => !v)}>{t('teamEval.editor.retired', { count: retired.length })}<ChevronDown className="ml-1 h-3.5 w-3.5" /></Button>
          {retiredOpen && (
            <div className="absolute left-0 top-full z-30 mt-1.5 w-80 rounded-lg border border-rule bg-[#121620] p-3 text-[13px] shadow-[0_12px_30px_rgba(0,0,0,.55)]">
              <p className="pb-1.5 text-[11px] font-bold uppercase text-ink-low">{t('teamEval.editor.retiredTitle')}</p>
              {retired.length === 0 && <p className="text-xs text-ink-low">{t('teamEval.editor.retiredNone')}</p>}
              {retired.map((r) => (
                <div key={r.kind + r.key} className="flex items-center justify-between gap-2 border-t border-rule/50 py-1.5">
                  <span className="min-w-0 truncate text-ink-hi">{r.label}{r.family && <span className="text-ink-low"> · {draft.families.find((f) => f.key === r.family)?.label}</span>}</span>
                  {canEdit && <button type="button" className="shrink-0 font-semibold text-brand" onClick={() => (r.kind === 'family' ? patchFam(r.key, { archived: false }) : patchCrit(r.key, { archived: false }))}>{t('teamEval.editor.restore')}</button>}
                </div>
              ))}
              <p className="pt-1.5 text-[11.5px] text-ink-low">{t('teamEval.editor.retiredHint')}</p>
            </div>
          )}
        </div>
        <span className="text-xs text-ink-low">{canEdit ? t('teamEval.editor.hint') : t('teamEval.editor.readOnly')}</span>
        {canEdit && (
          <span className="ml-auto flex items-center gap-2">
            {problems.length > 0 && <span className="text-xs text-[#F0A35E]">{t(`teamEval.editor.problem.${problems[0]}`, { max: problems[0] === 'tooManyFamilies' ? MAX_FAMILIES : MAX_CRITERIA })}</span>}
            <Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
            <Button size="sm" onClick={() => { void save() }} disabled={busy || !dirty || problems.length > 0} data-testid="team-grid-save">{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t('teamEval.editor.save')}</Button>
          </span>
        )}
      </div>
      <div role="table" aria-label={t('teamEval.editor.title')} className="grid min-h-0 flex-1 overflow-auto rounded-[10px] border border-rule bg-[#0B0D13]"
        style={{ gridTemplateColumns: `52px minmax(0,1fr) ${laneView ? 'minmax(0,1fr) ' : ''}128px 36px`, gridTemplateRows: `minmax(32px,auto) repeat(${nRows}, minmax(28px, 1fr))` }}>
        <div role="columnheader" className="border-b border-rule" />
        <div role="columnheader" className="flex items-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('teamEval.editor.commonLabel')}</div>
        {laneView && <div role="columnheader" className="flex items-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('teamEval.editor.laneLabel', { lane: t(`tryouts.roles.${laneView}`) })}<span className="ml-1.5 text-brand">● {t('teamEval.editor.ownLabel')}</span></div>}
        <div role="columnheader" className="flex items-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('teamEval.editor.lanes')}</div>
        <div role="columnheader" className="border-b border-rule" />
        {families.map((f, fi) => {
          const crits = critOf(f.key)
          return (
            <div key={f.key} role="rowgroup" className="contents">
              <div role="row" className="contents">
                <div className={cn(cell, 'gap-0.5 bg-surface')}>{canEdit && <><button type="button" aria-label={t('teamEval.editor.up')} disabled={fi === 0} onClick={() => move(families, f.key, -1, 'family')} className="text-ink-low hover:text-ink-hi disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button><button type="button" aria-label={t('teamEval.editor.down')} disabled={fi === families.length - 1} onClick={() => move(families, f.key, 1, 'family')} className="text-ink-low hover:text-ink-hi disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button></>}</div>
                <div className={cn(cell, 'gap-3 bg-surface font-bold text-ink-hi', laneView ? 'col-span-2' : '')}>
                  <input value={f.label} disabled={!canEdit} maxLength={40} onChange={(e) => patchFam(f.key, { label: e.target.value })} aria-label={t('teamEval.editor.familyName')} className={cn(inputCls, 'max-w-[16rem] border-transparent bg-transparent font-bold')} />
                  <span className="shrink-0 text-xs font-normal text-ink-low">{t('teamEval.editor.count', { count: crits.length })}</span>
                  {canEdit && <button type="button" onClick={() => addCriterion(f.key)} disabled={draft.criteria.length >= MAX_CRITERIA} className="ml-auto shrink-0 text-xs font-semibold text-brand hover:text-ink-hi disabled:opacity-40">+ {t('teamEval.editor.addCriterion')}</button>}
                </div>
                <div className={cn(cell, 'bg-surface')} />
                <div className={cn(cell, 'justify-end bg-surface')}>{canEdit && <button type="button" aria-label={t('teamEval.editor.retireFamily', { name: f.label })} onClick={() => patchFam(f.key, { archived: true })} className="text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>}</div>
              </div>
              {crits.map((c, ci) => {
                const own = laneView ? c.laneLabels?.[laneView] : undefined
                return (
                  <div key={c.key} role="row" className="contents">
                    <div className={cn(cell, 'gap-0.5 pl-3')}>{canEdit && <><button type="button" aria-label={t('teamEval.editor.up')} disabled={ci === 0} onClick={() => move(crits, c.key, -1, 'criterion')} className="text-ink-low hover:text-ink-hi disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button><button type="button" aria-label={t('teamEval.editor.down')} disabled={ci === crits.length - 1} onClick={() => move(crits, c.key, 1, 'criterion')} className="text-ink-low hover:text-ink-hi disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button></>}</div>
                    <div className={cell}><input value={c.label} disabled={!canEdit} maxLength={80} onChange={(e) => patchCrit(c.key, { label: e.target.value })} aria-label={t('teamEval.editor.commonLabel')} title={c.label} className={inputCls} /></div>
                    {laneView && <div className={cell}><input value={own ?? ''} disabled={!canEdit} maxLength={80} placeholder={t('teamEval.editor.sameAsCommon')} onChange={(e) => setLaneLabel(c, laneView, e.target.value)} aria-label={t('teamEval.editor.laneLabel', { lane: t(`tryouts.roles.${laneView}`) })} title={own ?? c.label} className={cn(inputCls, own && 'border-brand/50')} /></div>}
                    <div className={cn(cell, 'relative')}>
                      <button type="button" disabled={!canEdit} onClick={() => setLanesFor((k) => (k === c.key ? null : c.key))} className="max-w-full truncate rounded border border-rule px-1.5 py-0.5 text-[11px] text-ink-low hover:text-ink-hi disabled:hover:text-ink-low">{lanesText(c)}</button>
                      {lanesFor === c.key && (
                        <div ref={popRef} className="absolute right-0 top-full z-30 mt-1 w-40 rounded-lg border border-rule bg-[#121620] p-2 shadow-[0_12px_30px_rgba(0,0,0,.55)]">
                          {EVAL_LANES.map((l) => (
                            <label key={l} className="flex items-center gap-2 py-0.5 text-[13px] text-ink-hi"><input type="checkbox" checked={!c.lanes || c.lanes.includes(l)} onChange={() => toggleLane(c, l)} className="accent-[#FDC056]" />{t(`tryouts.roles.${l}`)}</label>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className={cn(cell, 'justify-end')}>{canEdit && <button type="button" aria-label={t('teamEval.editor.retireCriterion', { name: c.label })} onClick={() => patchCrit(c.key, { archived: true })} className="text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>}</div>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      <p className="flex flex-wrap gap-x-4 text-[11.5px] text-ink-low">
        {laneView && <span>{t('teamEval.editor.legendOwn', { lane: t(`tryouts.roles.${laneView}`) })}</span>}
        <span>{t('teamEval.editor.legendLanes')}</span>
      </p>
    </div>
  )
}
