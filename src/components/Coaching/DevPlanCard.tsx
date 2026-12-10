import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ClipboardList, Loader2, MoreHorizontal, Plus, Send, Trash2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DoneCheck } from '@/components/ui/game-controls'
import './DevPlanCard.css'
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
            {/* 07/12: the staff sees the axes as cards side by side, the « add an axis » card among them. */}
            <div className={mode === 'staff' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>
              {plan.axes.map((axis) => (
                <AxisRow key={axis.id} axis={axis} mode={mode} label={labelOf(axis.fundamentalId)} onChanged={load} />
              ))}
              {plan.axes.length === 0 && mode !== 'staff' && <p className="text-sm text-ink">{t('devPlan.noAxes', { defaultValue: 'No axis this quarter.' })}</p>}
              {mode === 'staff' && phase === 'current' && plan.axes.length < 3 && (
                <AddAxisForm planId={plan.id} usedPositions={plan.axes.map((a) => a.position)} allFundamentals={allFundamentals} onAdded={load} />
              )}
            </div>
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
                    {/* Audit v2 (07/12): « 27 nov. → 27 déc. », not the ISO dates. */}
                    {periodDay(plan.periodStart, i18n.language)} → {periodDay(plan.periodEnd, i18n.language)}
                  </span>
                )}
                {endedBadge}
              </span>
            </div>
            <div className={mode === 'staff' ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : 'space-y-2'}>
              {plan.axes.map((axis) => (
                <AxisRow key={axis.id} axis={axis} mode={mode} label={labelOf(axis.fundamentalId)} onChanged={load} />
              ))}
              {plan.axes.length === 0 && mode !== 'staff' && <p className="text-sm text-hextech-text-dim">{t('devPlan.noAxes', { defaultValue: 'No axis this quarter.' })}</p>}
              {mode === 'staff' && phase === 'current' && plan.axes.length < 3 && (
                <AddAxisForm planId={plan.id} usedPositions={plan.axes.map((a) => a.position)} allFundamentals={allFundamentals} onAdded={load} />
              )}
            </div>
            {!hideCheckins && <CheckinSection planId={plan.id} checkins={plan.checkins} locale={i18n.language} mode={mode} onAdded={load} />}
          </>
        )}
      </CardContent>
    </Card>
  )
}

/** A plan's period bound (« 2026-11-27 ») as the reader says it (« 27 nov. »), at noon so no time zone moves the day. */
function periodDay(d: string | null | undefined, lang: string): string {
  if (!d) return '…'
  const at = new Date(`${d.slice(0, 10)}T12:00:00`)
  return Number.isNaN(at.getTime()) ? d : at.toLocaleDateString(lang, { day: 'numeric', month: 'short' })
}

function AxisRow({ axis, mode, label, onChanged }: { axis: DevPlan['axes'][number]; mode: 'staff' | 'player'; label: string; onChanged: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [note, setNote] = useState(axis.progress?.playerNote ?? '')
  const [saving, setSaving] = useState(false)
  const savedNote = axis.progress?.playerNote ?? ''
  const dirty = note.trim() !== savedNote.trim()
  const doneOn = axis.progress?.playerMarkedDone ?? false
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

  // 07/12 (user: « formulaire encore trop générique ici »): for the staff, each axis is a card — its name, the
  // instruction, the player's quote; the state is the card's look (active: gold edge; done: muted with a check;
  // dropped: struck and dim), changed from the card's own menu, where delete lives too.
  if (mode === 'staff') {
    return (
      <article className="dp-axis" data-status={axis.status} data-testid="dev-plan-axis">
        <header className="flex items-start gap-2">
          {axis.status === 'done' && <Check className="mt-0.5 h-4 w-4 shrink-0 text-win" aria-hidden />}
          <h4 className="dp-axis-name min-w-0 flex-1">{label}</h4>
          <AxisMenu status={axis.status} label={label} confirmingDelete={confirmingDelete}
            onStatus={(v) => { void setStatus(v) }} onDelete={() => { void remove() }} onClose={() => setConfirmingDelete(false)} />
        </header>
        <p className="dp-axis-target">{axis.targetText}</p>
        {axis.progress?.playerNote
          ? <blockquote className="dp-axis-quote">« {axis.progress.playerNote} »</blockquote>
          : <p className="text-xs text-ink-low">{t('devPlan.noPlayerNote')}</p>}
        <span className="dp-axis-state">{t(`devPlan.status.${axis.status}`)}{axis.progress?.playerMarkedDone && ` · ${t('devPlan.playerSaysDone')}`}</span>
      </article>
    )
  }

  // 10/12 (user: no generic forms on Mon plan): the axis is the same card as the staff view (name, instruction, state
  // as its edge), « acquis pour moi » is a check that lights up, and the note is the plan's chat-style composer — it
  // grows with the text and its round send lights up only when the note changed (Entrée sends, Maj+Entrée = new line).
  return (
    <article className="dp-axis" data-status={axis.status} data-testid="dev-plan-axis">
      <header className="flex items-start gap-2">
        <h4 className="dp-axis-name min-w-0 flex-1">{label}</h4>
        <span className="dp-axis-state shrink-0">{t(`devPlan.status.${axis.status}`)}</span>
      </header>
      <p className="dp-axis-target">{axis.targetText}</p>
      <div className="flex items-center gap-2">
        <DoneCheck checked={doneOn} onCheckedChange={() => { void toggleDone() }} label={t('devPlan.markedDone', { defaultValue: 'I consider this done' })} />
        <button type="button" className={cn('text-xs font-semibold', doneOn ? 'text-win' : 'text-ink hover:text-ink-hi')} onClick={() => { void toggleDone() }} tabIndex={-1} aria-hidden>
          {t('devPlan.markedDoneShort', { defaultValue: 'Done for me' })}
        </button>
        <span className="ml-auto text-[11px] text-ink-low" aria-live="polite">
          {dirty ? t('devPlan.noteUnsaved', { defaultValue: 'Not sent yet' }) : savedNote ? t('devPlan.noteSent', { defaultValue: 'Seen by your coach' }) : ''}
        </span>
      </div>
      <form className="dp-composer" data-testid="dev-plan-composer" onSubmit={(e) => { e.preventDefault(); if (dirty) void saveNote() }}>
        <textarea value={note} rows={1} maxLength={1000} className="[field-sizing:content]"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (dirty) void saveNote() } }}
          placeholder={t('devPlan.notePlaceholder', { defaultValue: 'How is it going? (visible to your coach)' })} aria-label={t('devPlan.notePlaceholder', { defaultValue: 'How is it going? (visible to your coach)' })} />
        <button type="submit" className="dp-send" disabled={!dirty || saving}
          aria-label={t('devPlan.saveNote', { defaultValue: 'Save note' })} title={t('devPlan.saveNote', { defaultValue: 'Save note' })}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        </button>
      </form>
    </article>
  )
}

/** 07/12: the axis card's own menu — its state (radio items) and, apart, deleting it (asked twice). */
function AxisMenu({ status, label, confirmingDelete, onStatus, onDelete, onClose }: {
  status: 'active' | 'done' | 'dropped'
  label: string
  confirmingDelete: boolean
  onStatus: (s: 'active' | 'done' | 'dropped') => void
  onDelete: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); onClose() } }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); onClose() } }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open, onClose])
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" className="gc-icon-btn" aria-haspopup="menu" aria-expanded={open} aria-label={t('devPlan.axisMenu', { name: label })} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" aria-label={t('devPlan.axisMenu', { name: label })} className="absolute right-0 top-full z-dropdown mt-1 w-48 rounded-md border border-rule-strong bg-surface p-1 shadow-menu">
          {(['active', 'done', 'dropped'] as const).map((s) => (
            <button key={s} type="button" role="menuitemradio" aria-checked={status === s} onClick={() => { setOpen(false); if (s !== status) onStatus(s) }}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] text-ink hover:bg-raised hover:text-ink-hi">
              <span className="flex h-3.5 w-3.5 items-center justify-center">{status === s && <Check className="h-3.5 w-3.5 text-brand" />}</span>
              {t(`devPlan.status.${s}`)}
            </button>
          ))}
          <div role="separator" className="my-1 border-t border-rule" />
          <button type="button" role="menuitem" onClick={onDelete}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[13px] font-semibold text-grave hover:bg-grave/10">
            <Trash2 className="h-3.5 w-3.5" />{confirmingDelete ? t('devPlan.confirmDeleteAxis', { defaultValue: 'Delete?' }) : t('devPlan.deleteAxis', { defaultValue: 'Delete this axis' })}
          </button>
        </div>
      )}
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
    return (
      <button type="button" onClick={() => setOpen(true)} className="dp-axis dp-axis-add">
        <Plus className="h-5 w-5" aria-hidden />{t('devPlan.addAxis', { defaultValue: 'Add axis' })}
      </button>
    )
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
    <div className="dp-axis flex flex-col gap-2" data-status="draft">
      <Select value={fundamentalId} onValueChange={setFundamentalId}>
        <SelectTrigger className="w-full"><SelectValue placeholder={t('devPlan.pickFundamental', { defaultValue: 'Pick a fundamental' })} /></SelectTrigger>
        <SelectContent>
          {allFundamentals.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Textarea value={targetText} onChange={(e) => setTargetText(e.target.value)} maxLength={500} rows={2} className="min-h-0 resize-none border-rule-strong bg-ground/60 text-[13px]"
        placeholder={t('devPlan.targetPlaceholder', { defaultValue: 'Target for this axis…' })} aria-label={t('devPlan.targetPlaceholder', { defaultValue: 'Target for this axis…' })} />
      <div className="mt-auto flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('common.cancel', { defaultValue: 'Cancel' })}</Button>
        <Button size="sm" onClick={add} disabled={adding || !fundamentalId || !targetText.trim()}>
          {adding ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1 h-3.5 w-3.5" />}{t('devPlan.addAxis', { defaultValue: 'Add axis' })}
        </Button>
      </div>
    </div>
  )
}

/** The 1:1 notes as a timeline (exported 07/12: Mon plan shows them as their own card on its one-view layout). */
export function CheckinSection({ planId, checkins, locale, mode, onAdded }: { planId: string; checkins: DevPlan['checkins']; locale: string; mode: 'staff' | 'player'; onAdded: () => void }) {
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

  // 07/12 (user: « trop générique »): the 1:1 points as a timeline (a dot and its date, the note), and at its end a
  // composer like a chat: a text area that grows, today's date written for you, a round send button. Enter sends,
  // Shift+Enter goes to a new line.
  const grow = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px` }
  const todayLabel = new Date().toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  return (
    <section className="dp-checkins" aria-labelledby={`checkins-${planId}`}>
      <h4 id={`checkins-${planId}`} className="t-panel text-sm">{t('devPlan.checkins', { defaultValue: '1:1 check-ins' })}</h4>
      <ol className="dp-timeline">
        {checkins.length === 0 && mode !== 'staff' && <li className="text-xs text-ink-low">{t('devPlan.noCheckins')}</li>}
        {checkins.map((c) => (
          <li key={c.id} className="dp-tl-item">
            <span className="dp-tl-dot" aria-hidden />
            <time dateTime={c.createdAt} className="dp-tl-date">{new Date(c.createdAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
            <p className="dp-tl-note">{c.note}</p>
          </li>
        ))}
        {mode === 'staff' && (
          <li className="dp-tl-item dp-tl-compose">
            <span className="dp-tl-dot" data-new aria-hidden />
            <span className="dp-tl-date">{t('devPlan.todayDate', { date: todayLabel })}</span>
            <form className="dp-composer" onSubmit={(e) => { e.preventDefault(); void add() }}>
              <textarea value={note} rows={1} maxLength={4000}
                onChange={(e) => { setNote(e.target.value); grow(e.currentTarget) }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void add() } }}
                placeholder={t('devPlan.checkinPlaceholder', { defaultValue: 'Note from the 1:1…' })} aria-label={t('devPlan.checkinPlaceholder', { defaultValue: 'Note from the 1:1…' })} />
              <button type="submit" className="dp-send" aria-label={t('devPlan.sendCheckin')} title={t('devPlan.sendCheckin')} disabled={adding || !note.trim()}>
                {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </form>
          </li>
        )}
      </ol>
    </section>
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
