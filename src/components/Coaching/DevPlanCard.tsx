import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Loader2, Plus, Trash2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/useToast'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import { collabErrorKey } from '@/lib/collab'
import type { DevPlan, NewAxisInput } from '@/lib/devPlan'
import { devPlanPhase } from '@/lib/devPlanCore'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'

interface Props {
  groupId: string
  /** Plan owner. In staff mode this is the player being coached; in player mode it is always the signed-in user. */
  playerId: string
  mode: 'staff' | 'player'
  /** A line under the description (« Mon plan »: the group, the plan's update, the last note's author). */
  meta?: (plan: DevPlan) => ReactNode
  /** Coaching › Joueurs (refonte v2 lot 3): a plain section with its 16/600 heading, no card. */
  bare?: boolean
  /** Coaching › Mon plan de développement (Lot 19): the 1:1 notes are listed beside the plan (« Retours de ton coach »). */
  hideCheckins?: boolean
}

/** E3 (docs/PLAN_GESTION_EQUIPE.md): one quarterly dev plan per (group, player), shared desktop/web. */
export function DevPlanCard({ groupId, playerId, mode, meta, bare, hideCheckins }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const fundamentals = useLocalizedFundamentals()
  const allFundamentals = useMemo(() => fundamentals.flatMap((c) => c.fundamentals.map((f) => ({ id: f.id, label: f.label }))), [fundamentals])
  const labelOf = (id: string) => allFundamentals.find((f) => f.id === id)?.label ?? id

  const [plan, setPlan] = useState<DevPlan | null | undefined>(undefined)
  // 03/12: the staff starting the next plan once the last one is over (« Nouveau plan », « Créer un plan »).
  const [renewing, setRenewing] = useState(false)

  // A reload keeps the plan on screen: the spinner only for another player or group.
  useEffect(() => { setPlan(undefined); setRenewing(false) }, [groupId, playerId, mode])
  const load = useCallback(async () => {
    try {
      const p = mode === 'staff' ? await window.api.devPlanGetForPlayer(groupId, playerId) : await window.api.devPlanGetMine(groupId)
      setPlan(p)
    } catch (err) {
      setPlan(null)
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [groupId, playerId, mode, t, toast])

  useEffect(() => { load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['coaching'], load, { groupId })

  if (plan === undefined) return <Loader2 className="h-5 w-5 animate-spin text-hextech-text-dim" />

  // Decision of 03/12: a plan past its end date is no longer shown as current. Empty → « Aucun plan en cours » and a
  // button to make one; with content → « Terminé le JJ/MM » and « Nouveau plan » (the content stays, read as history).
  const phase = plan ? devPlanPhase(plan) : null
  const endedOn = plan?.periodEnd ? new Date(`${plan.periodEnd.slice(0, 10)}T12:00:00`).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : ''
  const onRenewed = () => { setRenewing(false); void load() }
  const renewForm = <CreatePlanForm groupId={groupId} playerId={playerId} allFundamentals={allFundamentals} onCreated={onRenewed} onCancel={() => setRenewing(false)} />
  const endedBadge = phase === 'ended' && (
    <span className="inline-flex items-center gap-2">
      <span className="rounded-full border border-rule px-2 py-0.5 text-xs font-medium text-ink-low" data-testid="dev-plan-ended">{t('devPlan.endedOn', { date: endedOn })}</span>
      {mode === 'staff' && !renewing && <Button size="sm" variant="outline" className="h-7" onClick={() => setRenewing(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t('devPlan.newPlan')}</Button>}
    </span>
  )
  const noCurrent = (
    <div className="space-y-2" data-testid="dev-plan-none-current">
      <p className="text-sm text-ink">{t('devPlan.noCurrent')}</p>
      {mode === 'staff' && (renewing ? renewForm : <Button size="sm" onClick={() => setRenewing(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t('devPlan.createOne')}</Button>)}
    </div>
  )

  if (bare) {
    const dm = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' }) : '…')
    return (
      <section data-testid="dev-plan">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="t-panel">{t('devPlan.title', { defaultValue: 'Development plan' })}{plan?.title && phase !== 'endedEmpty' && <span className="ml-2 text-sm font-medium text-ink-low">· {plan.title}</span>}</h3>
          {plan && phase !== 'endedEmpty' && (plan.periodStart || plan.periodEnd) && <span className="ml-auto text-xs font-medium tabular-nums text-ink-low">{dm(plan.periodStart)} → {dm(plan.periodEnd)}</span>}
          {endedBadge}
        </div>
        {phase === 'endedEmpty' ? (
          <div className="mt-3">{noCurrent}</div>
        ) : renewing && plan ? (
          <div className="mt-3">{renewForm}</div>
        ) : plan === null ? (
          <div className="mt-3">
            {mode === 'staff'
              ? <CreatePlanForm groupId={groupId} playerId={playerId} allFundamentals={allFundamentals} onCreated={load} />
              : <p className="text-sm text-ink">{t('devPlan.none', { defaultValue: 'No development plan yet.' })}</p>}
          </div>
        ) : (
          <div className="mt-2 space-y-3">
            <div className={mode === 'staff' ? '' : 'space-y-2'}>
              {plan.axes.map((axis) => (
                <AxisRow key={axis.id} axis={axis} mode={mode} label={labelOf(axis.fundamentalId)} onChanged={load} />
              ))}
              {plan.axes.length === 0 && <p className="text-sm text-ink">{t('devPlan.noAxes', { defaultValue: 'No axis this quarter.' })}</p>}
            </div>
            {mode === 'staff' && phase === 'current' && plan.axes.length < 3 && (
              <AddAxisForm planId={plan.id} usedPositions={plan.axes.map((a) => a.position)} allFundamentals={allFundamentals} onAdded={load} />
            )}
            {!hideCheckins && <CheckinSection planId={plan.id} checkins={plan.checkins} locale={i18n.language} mode={mode} onAdded={load} />}
          </div>
        )}
      </section>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ClipboardList className="h-5 w-5 text-hextech-gold" />{t('devPlan.title', { defaultValue: 'Development plan' })}
        </CardTitle>
        <CardDescription>{t('devPlan.desc', { defaultValue: '2-3 focus axes for the quarter, with progress and 1:1 notes.' })}</CardDescription>
        {plan && meta && <div className="text-xs text-hextech-text-dim">{meta(plan)}</div>}
      </CardHeader>
      <CardContent className="space-y-4">
        {phase === 'endedEmpty' ? noCurrent : renewing && plan ? renewForm : plan === null ? (
          mode === 'staff'
            ? <CreatePlanForm groupId={groupId} playerId={playerId} allFundamentals={allFundamentals} onCreated={load} />
            : <p className="text-sm text-hextech-text-dim">{t('devPlan.none', { defaultValue: 'No development plan yet.' })}</p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-medium text-hextech-text-bright">{plan.title}</h3>
              <span className="flex flex-wrap items-center gap-2">
                {(plan.periodStart || plan.periodEnd) && (
                  <span className="text-xs text-hextech-text-dim">
                    {plan.periodStart ?? '…'} → {plan.periodEnd ?? '…'}
                  </span>
                )}
                {endedBadge}
              </span>
            </div>
            <div className={mode === 'staff' ? '' : 'space-y-2'}>
              {plan.axes.map((axis) => (
                <AxisRow key={axis.id} axis={axis} mode={mode} label={labelOf(axis.fundamentalId)} onChanged={load} />
              ))}
              {plan.axes.length === 0 && <p className="text-sm text-hextech-text-dim">{t('devPlan.noAxes', { defaultValue: 'No axis this quarter.' })}</p>}
            </div>
            {mode === 'staff' && phase === 'current' && plan.axes.length < 3 && (
              <AddAxisForm planId={plan.id} usedPositions={plan.axes.map((a) => a.position)} allFundamentals={allFundamentals} onAdded={load} />
            )}
            {!hideCheckins && <CheckinSection planId={plan.id} checkins={plan.checkins} locale={i18n.language} mode={mode} onAdded={load} />}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function AxisRow({ axis, mode, label, onChanged }: { axis: DevPlan['axes'][number]; mode: 'staff' | 'player'; label: string; onChanged: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [note, setNote] = useState(axis.progress?.playerNote ?? '')
  const [saving, setSaving] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const remove = async () => {
    if (!confirmingDelete) { setConfirmingDelete(true); return }
    try {
      await window.api.devPlanDeleteAxis(axis.id)
      onChanged()
    } catch (err) {
      setConfirmingDelete(false)
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  const setStatus = async (status: 'active' | 'done' | 'dropped') => {
    try {
      await window.api.devPlanSetAxisStatus(axis.id, status)
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  const toggleDone = async () => {
    try {
      await window.api.devPlanSetProgress(axis.id, { playerMarkedDone: !axis.progress?.playerMarkedDone })
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  const saveNote = async () => {
    setSaving(true)
    try {
      await window.api.devPlanSetProgress(axis.id, { playerNote: note.trim() || null })
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  // Layout audit 02/12 (Coaching › Joueurs): for the staff, one row per axis (fundamental, target, state, delete) and
  // the player's note under it, instead of a card each.
  if (mode === 'staff') {
    return (
      <div className="border-b border-rule py-1.5 last:border-b-0">
        <div className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto] items-center gap-3">
          <span className="truncate text-[13px] font-semibold text-ink-hi">{label}</span>
          <p className="min-w-0 text-[13px] text-ink">{axis.targetText}</p>
          <div className="flex items-center gap-1.5">
            <Select value={axis.status} onValueChange={(v) => setStatus(v as 'active' | 'done' | 'dropped')}>
              <SelectTrigger aria-label={t('a11y.axisStatus')} className="h-8 w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">{t('devPlan.status.active', { defaultValue: 'Active' })}</SelectItem>
                <SelectItem value="done">{t('devPlan.status.done', { defaultValue: 'Done' })}</SelectItem>
                <SelectItem value="dropped">{t('devPlan.status.dropped', { defaultValue: 'Dropped' })}</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" variant="ghost" onClick={remove} onBlur={() => setConfirmingDelete(false)}
              aria-label={t('devPlan.deleteAxis', { defaultValue: 'Delete this axis' })}
              className={cn('h-8 gap-1 text-hextech-red hover:text-hextech-red', !confirmingDelete && 'px-2')}>
              <Trash2 className="h-3.5 w-3.5" />{confirmingDelete && t('devPlan.confirmDeleteAxis', { defaultValue: 'Delete?' })}
            </Button>
          </div>
        </div>
        {axis.progress?.playerNote && <p className="mt-0.5 pl-[calc(11rem+0.75rem)] text-xs italic text-ink-low">« {axis.progress.playerNote} »</p>}
      </div>
    )
  }

  // Layout audit 02/12 (Mon plan): the axis on one line (fundamental, target, state), then « done » + my note + save
  // on one line (the 2-row text area and its button under it took 210 px an axis).
  return (
    <div className="space-y-1.5 rounded-lg border border-hextech-border-dim px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-xs font-medium uppercase tracking-wide text-hextech-gold">{label}</span>
        <p className="min-w-0 flex-1 text-sm text-hextech-text">{axis.targetText}</p>
        <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium', axis.status === 'done' ? 'bg-hextech-green/10 text-hextech-green' : axis.status === 'dropped' ? 'bg-hextech-text-dim/10 text-hextech-text-dim' : 'bg-hextech-gold/10 text-hextech-gold')}>
          {t(`devPlan.status.${axis.status}`)}
        </span>
      </div>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void saveNote() }}>
        <label className="flex shrink-0 items-center gap-2 text-[13px] text-hextech-text">
          <input type="checkbox" checked={axis.progress?.playerMarkedDone ?? false} onChange={toggleDone} className="h-4 w-4 accent-hextech-gold" />
          {t('devPlan.markedDone', { defaultValue: 'I consider this done' })}
        </label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="h-8 min-w-[12rem] flex-1 text-[13px]"
          placeholder={t('devPlan.notePlaceholder', { defaultValue: 'How is it going? (visible to your coach)' })} aria-label={t('devPlan.notePlaceholder', { defaultValue: 'How is it going? (visible to your coach)' })} />
        <Button type="submit" size="sm" variant="outline" className="h-8" disabled={saving}>
          {saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t('devPlan.saveNote', { defaultValue: 'Save note' })}
        </Button>
      </form>
    </div>
  )
}

/** Staff: a new axis on an existing plan, at the first free position. */
function AddAxisForm({ planId, usedPositions, allFundamentals, onAdded }: {
  planId: string; usedPositions: number[]; allFundamentals: { id: string; label: string }[]; onAdded: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [fundamentalId, setFundamentalId] = useState('')
  const [targetText, setTargetText] = useState('')
  const [adding, setAdding] = useState(false)
  const position = ([1, 2, 3] as const).find((p) => !usedPositions.includes(p))

  if (!position) return null
  if (!open) {
    return <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1 h-3.5 w-3.5" />{t('devPlan.addAxis', { defaultValue: 'Add axis' })}</Button>
  }

  const add = async () => {
    setAdding(true)
    try {
      await window.api.devPlanAddAxis(planId, { fundamentalId, targetText: targetText.trim(), position })
      setOpen(false); setFundamentalId(''); setTargetText('')
      onAdded()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-2 rounded-lg border border-dashed border-hextech-border-dim p-3">
      <Select value={fundamentalId} onValueChange={setFundamentalId}>
        <SelectTrigger className="w-56"><SelectValue placeholder={t('devPlan.pickFundamental', { defaultValue: 'Pick a fundamental' })} /></SelectTrigger>
        <SelectContent>
          {allFundamentals.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Input value={targetText} onChange={(e) => setTargetText(e.target.value)} maxLength={500} className="flex-1 min-w-[12rem]"
        placeholder={t('devPlan.targetPlaceholder', { defaultValue: 'Target for this axis…' })} />
      <Button size="sm" onClick={add} disabled={adding || !fundamentalId || !targetText.trim()}>
        {adding ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1 h-3.5 w-3.5" />}{t('devPlan.addAxis', { defaultValue: 'Add axis' })}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel', { defaultValue: 'Cancel' })}</Button>
    </div>
  )
}

function CheckinSection({ planId, checkins, locale, mode, onAdded }: { planId: string; checkins: DevPlan['checkins']; locale: string; mode: 'staff' | 'player'; onAdded: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)

  const add = async () => {
    if (!note.trim()) return
    setAdding(true)
    try {
      await window.api.devPlanAddCheckin(planId, note.trim())
      setNote('')
      onAdded()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-1.5 border-t border-hextech-border-dim pt-2">
      <h4 className="text-sm font-medium text-hextech-text-bright">{t('devPlan.checkins', { defaultValue: '1:1 check-ins' })}</h4>
      {checkins.length > 0 && (
        <ul className="space-y-1 text-xs text-hextech-text-dim">
          {checkins.map((c) => (
            <li key={c.id}><span className="text-hextech-text">{new Date(c.createdAt).toLocaleDateString(locale)}</span> — {c.note}</li>
          ))}
        </ul>
      )}
      {mode === 'staff' && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void add() }}>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} className="h-9 flex-1" placeholder={t('devPlan.checkinPlaceholder', { defaultValue: 'Note from the 1:1…' })} aria-label={t('devPlan.checkinPlaceholder', { defaultValue: 'Note from the 1:1…' })} />
          <Button type="submit" size="sm" className="h-9" aria-label={t('common.add')} disabled={adding || !note.trim()}>
            {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          </Button>
        </form>
      )}
    </div>
  )
}

function CreatePlanForm({ groupId, playerId, allFundamentals, onCreated, onCancel }: {
  groupId: string; playerId: string; allFundamentals: { id: string; label: string }[]; onCreated: () => void; onCancel?: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [title, setTitle] = useState('')
  const [axes, setAxes] = useState<NewAxisInput[]>([{ fundamentalId: '', targetText: '', position: 1 }])
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [creating, setCreating] = useState(false)

  const setAxis = (i: number, patch: Partial<NewAxisInput>) =>
    setAxes((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)))

  const addAxis = () => setAxes((prev) => (prev.length >= 3 ? prev : [...prev, { fundamentalId: '', targetText: '', position: (prev.length + 1) as 1 | 2 | 3 }]))

  const canCreate = title.trim().length > 0 && axes.every((a) => a.fundamentalId && a.targetText.trim())

  const create = async () => {
    setCreating(true)
    try {
      await window.api.devPlanCreate(groupId, playerId, title.trim(), axes.map((a) => ({ ...a, targetText: a.targetText.trim() })),
        { periodStart: periodStart || null, periodEnd: periodEnd || null })
      toast({ title: t('devPlan.created', { defaultValue: 'Plan created' }), variant: 'gold' })
      onCreated()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="flex-1 min-w-[12rem]" placeholder={t('devPlan.titlePlaceholder', { defaultValue: 'e.g. Q1 2027 focus' })} />
        <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} className="w-40" aria-label={t('devPlan.periodStart', { defaultValue: 'Period start' })} />
        <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} className="w-40" aria-label={t('devPlan.periodEnd', { defaultValue: 'Period end' })} />
      </div>
      {axes.map((axis, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          <Select value={axis.fundamentalId} onValueChange={(v) => setAxis(i, { fundamentalId: v })}>
            <SelectTrigger className="w-56"><SelectValue placeholder={t('devPlan.pickFundamental', { defaultValue: 'Pick a fundamental' })} /></SelectTrigger>
            <SelectContent>
              {allFundamentals.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input value={axis.targetText} onChange={(e) => setAxis(i, { targetText: e.target.value })} maxLength={500} className="flex-1 min-w-[12rem]"
            placeholder={t('devPlan.targetPlaceholder', { defaultValue: 'Target for this axis…' })} />
        </div>
      ))}
      {axes.length < 3 && (
        <Button size="sm" variant="outline" onClick={addAxis}><Plus className="mr-1 h-3.5 w-3.5" />{t('devPlan.addAxis', { defaultValue: 'Add axis' })}</Button>
      )}
      <Button size="sm" onClick={create} disabled={!canCreate || creating}>
        {creating && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t('devPlan.create', { defaultValue: 'Create plan' })}
      </Button>
      {onCancel && <Button size="sm" variant="ghost" className="ml-2" onClick={onCancel}>{t('common.cancel', { defaultValue: 'Cancel' })}</Button>}
    </div>
  )
}
