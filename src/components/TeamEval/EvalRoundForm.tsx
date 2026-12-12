import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { TrialRole } from '@/lib/trials'
import { EVAL_LANES, laneGrid, type EvalRound, type EvalScore, type TeamGrid } from '@/lib/teamEval'
import { teamEvalErrorKey } from './teamEvalErrors'

interface Cell { score: number | null; note: string; noteOpen: boolean }

/**
 * A staff member's evaluation of a player (12/12): the lane's team grid, 1 to 5 per criterion, an optional note, the
 * evaluation's own note, and « Visible par le joueur » (off by default). Editing one's own round keeps its date.
 */
export function EvalRoundForm({ groupId, grid, player, defaultLane, round, onDirty, onDone, onCancel }: {
  groupId: string
  grid: TeamGrid
  player: { userId: string; name: string }
  defaultLane: TrialRole | null
  /** My round being edited, else a new one. */
  round?: EvalRound | null
  onDirty?: (dirty: boolean) => void
  onDone: () => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [lane, setLane] = useState<TrialRole | null>(round?.lane ?? defaultLane)
  const [visible, setVisible] = useState(round?.visible ?? false)
  const [note, setNote] = useState(round?.note ?? '')
  const [cells, setCells] = useState<Record<string, Cell>>(() => Object.fromEntries((round?.scores ?? []).map((s) => [s.criterion, { score: s.score, note: s.note ?? '', noteOpen: !!s.note }])))
  const [busy, setBusy] = useState(false)
  const g = useMemo(() => laneGrid(grid, lane), [grid, lane])
  const set = (k: string, patch: Partial<Cell>) => setCells((c) => ({ ...c, [k]: { ...(c[k] ?? { score: null, note: '', noteOpen: false }), ...patch } }))
  const scores: EvalScore[] = g.criteria.filter((c) => cells[c.key]?.score != null).map((c) => ({ criterion: c.key, score: cells[c.key].score as number, note: cells[c.key].note.trim() || null }))
  const dirty = scores.length > 0 || note.trim() !== (round?.note ?? '') || visible !== (round?.visible ?? false)
  useEffect(() => { onDirty?.(dirty) }, [dirty]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onDirty?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true)
    try {
      if (round) {
        await window.api.playerEvalScoresSet(round.id, scores)
        await window.api.playerEvalUpdate(round.id, { visible, note: note.trim() || null, lane })
      } else {
        await window.api.playerEvalCreate(groupId, { playerId: player.userId, lane, visible, note: note.trim() || null, scores })
      }
      onDirty?.(false)
      toast({ title: scores.length ? t('teamEval.form.saved', { count: scores.length }) : t('teamEval.form.savedNote'), variant: 'gold' })
      onDone()
    } catch (err) { toast({ title: t(teamEvalErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="eval-round-form">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={onCancel} className="inline-flex items-center text-[13px] text-ink-low hover:text-ink-hi"><ChevronLeft className="h-3.5 w-3.5" />{t('teamEval.form.back')}</button>
        <h3 className="font-display text-xl font-bold normal-case text-ink-hi">{round ? t('teamEval.form.editTitle', { name: player.name }) : t('teamEval.form.title', { name: player.name })}</h3>
        <label className="flex items-center gap-1.5 rounded border border-rule px-2.5 py-1 text-[13px] text-ink">
          {t('teamEval.lane')}
          <select value={lane ?? ''} onChange={(e) => setLane((e.target.value || null) as TrialRole | null)} className="bg-transparent font-semibold text-ink-hi focus:outline-none">
            <option value="" className="bg-[#121620]">{t('teamEval.anyLane')}</option>
            {EVAL_LANES.map((l) => <option key={l} value={l} className="bg-[#121620]">{t(`tryouts.roles.${l}`)}</option>)}
          </select>
        </label>
        <label className="ml-auto flex items-center gap-2 text-[13px] text-ink-hi">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 accent-[#5FC98A]" />
          {t('teamEval.visibleTo', { name: player.name })}
        </label>
      </div>
      <p className="text-xs text-ink-low">{t('teamEval.form.hint')}</p>
      {/* The families share the height: their rows spread evenly, so a tall window shows air, not a hole. */}
      <div className="grid min-h-0 flex-1 auto-rows-[minmax(min-content,1fr)] gap-x-6 gap-y-3 overflow-y-auto pr-1 xl:grid-cols-2">
        {g.families.map((f) => (
          <section key={f.key} aria-label={f.label} className="flex flex-col border-t border-rule pt-1.5">
            <h4 className="pb-0.5 text-xs font-bold normal-case text-ink-low">{f.label}</h4>
            <div className="flex flex-1 flex-col justify-evenly">
            {g.criteria.filter((c) => c.family === f.key).map((c) => {
              const cell = cells[c.key]
              return (
                <div key={c.key}>
                  <div className="flex items-center justify-between gap-2 py-0.5">
                    <span className={cn('min-w-0 truncate text-sm', cell?.score != null ? 'text-ink-hi' : 'text-ink')} title={c.label}>{c.label}</span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span role="radiogroup" aria-label={c.label} className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} type="button" role="radio" aria-checked={cell?.score === n} onClick={() => set(c.key, { score: cell?.score === n ? null : n })}
                            className={cn('h-6 w-7 rounded border text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', cell?.score === n ? 'border-brand bg-brand font-bold text-black' : 'border-rule text-ink hover:border-brand/60')}>{n}</button>
                        ))}
                      </span>
                      <button type="button" onClick={() => set(c.key, { noteOpen: !cell?.noteOpen })} className={cn('w-12 text-right text-xs', cell?.note ? 'text-ink-hi' : 'text-ink-low hover:text-brand')}>
                        {cell?.note ? t('tryouts.grid.noteDone') : t('tryouts.grid.addNote')}
                      </button>
                    </span>
                  </div>
                  {cell?.noteOpen && <Input value={cell.note} maxLength={500} onChange={(e) => set(c.key, { note: e.target.value })} aria-label={t('tryouts.grid.noteFor', { criterion: c.label })} className="mb-1 h-8" />}
                </div>
              )
            })}
            </div>
          </section>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-2">
        <Input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={t('teamEval.form.notePlaceholder')} aria-label={t('teamEval.form.note')} className="h-8 min-w-[16rem] flex-1" />
        <span className="text-xs text-ink-low">{t('teamEval.form.rated', { rated: scores.length, total: g.criteria.length })}</span>
        <Button onClick={() => { void save() }} disabled={busy || (scores.length === 0 && !note.trim())} data-testid="eval-round-save">{busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t('teamEval.form.save')}</Button>
        <Button variant="outline" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
      </div>
    </div>
  )
}
