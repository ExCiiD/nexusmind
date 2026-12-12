import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { mineByCriterion, othersOn } from '@/lib/tryoutsGrid'
import { laneGrid, type TeamGrid } from '@/lib/teamEval'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import type { TrialCandidate } from '@/lib/trials'

interface Cell { score: number | null; note: string; noteOpen: boolean }

/**
 * « Évaluer » pane (tryouts-6): the lane's grid, 1 to 5 per criterion, an optional note, a free criterion on top.
 * Decision 29/11: each staff member starts from their OWN scores; the others' scores are in a tooltip.
 */
export function EvaluationGrid({ candidate, grid: teamGrid, myUserId, nameOf, locale, context, onDirty, onDone, onCancel }: {
  candidate: TrialCandidate
  /** 12/12: the group's team-play grid (useTeamGrid). */
  grid: TeamGrid
  myUserId: string | null
  nameOf: (userId: string | null) => string
  locale: string
  /** « score du 1 déc. vs Karmine Academy » */
  context?: string
  /** How many criteria changed and are not saved yet (the page asks before leaving). */
  onDirty?: (changed: number) => void
  onDone: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const lane = useMemo(() => laneGrid(teamGrid, candidate.role), [teamGrid, candidate.role])
  const grid = lane.criteria
  const isGridKey = (k: string) => grid.some((g) => g.key === k)
  const initial = useMemo(() => {
    const m: Record<string, Cell> = {}
    for (const [k, e] of mineByCriterion(candidate.evaluations, myUserId)) m[k] = { score: e.score, note: e.note ?? '', noteOpen: !!e.note }
    return m
  }, [candidate.evaluations, myUserId])
  const [cells, setCells] = useState<Record<string, Cell>>(initial)
  const [freeLabel, setFreeLabel] = useState('')
  const [freeOpen, setFreeOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (k: string, patch: Partial<Cell>) => setCells((c) => ({ ...c, [k]: { ...(c[k] ?? { score: null, note: '', noteOpen: false }), ...patch } }))
  const keys = [...grid.map((g) => g.key as string), ...Object.keys(cells).filter((k) => !isGridKey(k))]
  const rated = grid.filter((g) => cells[g.key]?.score != null).length
  const familyAvg = (f: string) => {
    const xs = grid.filter((g) => g.family === f && cells[g.key]?.score != null).map((g) => cells[g.key].score as number)
    return xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1).replace('.', ',') : null
  }
  const dirty = (k: string) => {
    const c = cells[k]; const before = initial[k]
    return !!c && c.score != null && (!before || before.score !== c.score || before.note !== c.note)
  }
  const changed = keys.filter(dirty).length
  useEffect(() => { onDirty?.(changed) }, [changed]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(0), []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true)
    try {
      // Audit v2 (07/12): the changed criteria in one write (it was one call each, ten for a full grid), one toast.
      const inputs = keys.filter(dirty).map((k) => ({ criterion: k, score: cells[k].score as number, note: cells[k].note.trim() || null }))
      if (window.api.trialsAddEvaluations) await window.api.trialsAddEvaluations(candidate.id, inputs)
      else for (const input of inputs) await window.api.trialsAddEvaluation(candidate.id, input)
      onDirty?.(0)
      if (inputs.length) toast({ title: t('tryouts.grid.saved', { count: inputs.length }), variant: 'gold' })
      onDone()
    } catch (err) { toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }
  const addFree = () => {
    const label = freeLabel.trim()
    if (!label) return
    set(label, { score: null }); setFreeLabel(''); setFreeOpen(false)
  }
  /** « 3 · ExCiiD, 28 nov. » for each other member who rated this criterion. */
  const othersTip = (k: string) => othersOn(candidate.evaluations, k, myUserId)
    .map((e) => `${e.score} · ${nameOf(e.createdBy)}, ${new Date(e.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`).join('\n')

  const radios = useRef<Record<string, Array<HTMLButtonElement | null>>>({})
  const onKey = (k: string, e: React.KeyboardEvent) => {
    const cur = cells[k]?.score ?? null
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
    if (step) {
      e.preventDefault()
      const next = Math.min(5, Math.max(1, (cur ?? (step > 0 ? 0 : 6)) + step))
      set(k, { score: next }); radios.current[k]?.[next - 1]?.focus()
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); set(k, { score: null }) }
  }

  const row = (k: string, label: string) => {
    const c = cells[k]
    const tip = othersTip(k)
    return (
      <div key={k}>
        <div className="flex flex-wrap items-center justify-between gap-2 py-1">
          <span title={tip || undefined} className={cn('text-sm', c?.score != null ? 'text-ink-hi' : 'text-ink', tip && 'cursor-help underline decoration-dotted decoration-ink-low underline-offset-4')}>{label}</span>
          <span className="flex items-center gap-3">
            <span role="radiogroup" aria-label={label} className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={c?.score === n} tabIndex={(c?.score ?? 1) === n ? 0 : -1}
                  ref={(el) => { (radios.current[k] ??= [])[n - 1] = el }}
                  onClick={() => set(k, { score: n })} onKeyDown={(e) => onKey(k, e)}
                  className={cn('h-6 w-7 rounded border text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                    c?.score === n ? 'border-brand bg-brand font-bold text-black' : 'border-rule text-ink hover:border-brand/60')}>{n}</button>
              ))}
            </span>
            <button type="button" onClick={() => set(k, { noteOpen: !c?.noteOpen })} className={cn('w-16 text-right text-xs', c?.note ? 'text-ink-hi' : 'text-ink-low hover:text-brand')}>
              {c?.note ? t('tryouts.grid.noteDone') : t('tryouts.grid.addNote')}
            </button>
          </span>
        </div>
        {c?.noteOpen && <Input value={c.note} maxLength={500} onChange={(e) => set(k, { note: e.target.value })} aria-label={t('tryouts.grid.noteFor', { criterion: label })} className="mb-1" />}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-display text-xl font-bold normal-case text-ink-hi">{t('tryouts.grid.title', { name: candidate.displayName })}</h2>
        <p className="mt-1 text-xs text-ink-low">{t('tryouts.grid.sub', { role: t(`tryouts.roles.${candidate.role}`) })}{context ? ` · ${context}` : ''}</p>
        <p className="mt-1 text-xs text-ink-low">{t('tryouts.grid.mine')}</p>
      </div>
      {lane.families.map((fam, i) => (
        <section key={fam.key} className="border-t border-rule pt-2" aria-label={fam.label}>
          <div className="flex items-baseline justify-between text-xs text-ink-low">
            <h3 className="normal-case">{fam.label}</h3>
            {familyAvg(fam.key) && <span>{t('tryouts.grid.average', { value: familyAvg(fam.key) })}</span>}
          </div>
          {grid.filter((g) => g.family === fam.key).map((g) => row(g.key, g.label))}
          {i === lane.families.length - 1 && keys.filter((k) => !isGridKey(k)).map((k) => row(k, k))}
        </section>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2 text-xs text-ink-low">
        <span>{t('tryouts.grid.rated', { rated, total: grid.length })}</span>
        {freeOpen ? (
          <span className="flex gap-1.5"><Input value={freeLabel} onChange={(e) => setFreeLabel(e.target.value)} maxLength={80} className="h-7 w-48" aria-label={t('tryouts.grid.freeLabel')} placeholder={t('trials.criterionPlaceholder')} />
            <Button size="sm" variant="outline" className="h-7" onClick={addFree} disabled={!freeLabel.trim()}>{t('tryouts.grid.freeAdd')}</Button></span>
        ) : <button type="button" className="text-brand hover:text-ink-hi" onClick={() => setFreeOpen(true)}>{t('tryouts.grid.free')}</button>}
      </div>
      <div className="flex gap-2">
        <Button onClick={() => { void save() }} disabled={busy || changed === 0}>{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t('tryouts.grid.save')}</Button>
        <Button variant="outline" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
      </div>
    </div>
  )
}
