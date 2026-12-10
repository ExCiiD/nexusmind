import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey } from '@/lib/collab'
import { localDateKey } from '@/lib/planningView'
import type { AvailabilityException, AvailabilityRule } from '@/lib/calendar'
import { cn } from '@/lib/utils'
import { TimeSelect, hmToMin, minToHm } from './TimeSelect'
import { invalidateGroupCalendar } from '@/lib/groupQueries'
import { formatMinutes } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'

type DayMode = 'usual' | 'available' | 'unavailable'
interface DayState { mode: DayMode; start: number; end: number; note: string }

const MODES: DayMode[] = ['usual', 'available', 'unavailable']
const MODE_STYLE: Record<DayMode, string> = {
  usual: 'bg-hextech-elevated text-hextech-text-bright',
  available: 'bg-hextech-green/[0.18] text-hextech-green',
  unavailable: 'bg-hextech-red/[0.18] text-hextech-red',
}

interface EditorProps {
  groupId: string
  days: Date[]
  myRules: AvailabilityRule[]
  myExceptions: AvailabilityException[]
  onSaved: () => void
}

/**
 * "My availability" (#36, DESIGN_STATE § 8): the keyboard path to what the
 * grid's availability rail does with the mouse. One row per day of the shown
 * week: Usual (no exception) / Available (one slot — the database keeps one
 * exception per player, group and date) / Unavailable (+ note).
 * Saving upserts one exception per changed day and deletes the exceptions of
 * days set back to "Usual". In a dialog on the Planning; in the page in
 * « Mon espace » (§ 16), where saving is enabled once a row changes.
 */
export function MyAvailabilityDialog({ open, onOpenChange, ...editor }: EditorProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const [saving, setSaving] = useState(false)
  // Lot 25 (maquettes v2/51-planning-11, -12): « Cette semaine » and « Mes habitudes » (the weekly rules).
  const [tab, setTab] = useState<'week' | 'habits'>('week')
  useEffect(() => { if (open) setTab('week') }, [open])
  const weekOf = editor.days[0]?.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) ?? ''
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o) }}>
      <DialogContent className="max-h-[90vh] max-w-[760px] overflow-y-auto">
        <DialogHeader>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">{tab === 'week' ? t('planning.myAvailability.weekOf', { date: weekOf }) : t('planning.myAvailability.everyWeek')}</p>
          <DialogTitle>{t('planning.myAvailability.title')}</DialogTitle>
          <DialogDescription className="sr-only">{t('planning.myAvailability.desc')}</DialogDescription>
        </DialogHeader>
        <div role="tablist" aria-label={t('planning.myAvailability.title')} className="flex w-fit overflow-hidden rounded-md border border-hextech-border-dim">
          {(['week', 'habits'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} disabled={saving}
              className={cn('px-3 py-1.5 text-xs font-semibold transition-colors', tab === id ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>
              {t(`planning.myAvailability.tabs.${id}`)}
            </button>
          ))}
        </div>
        {open && tab === 'week' && (
          <MyAvailabilityEditor
            {...editor}
            onSaved={() => { editor.onSaved(); onOpenChange(false) }}
            onCancel={() => onOpenChange(false)}
            onSavingChange={setSaving}
            onDefineHabits={() => setTab('habits')}
          />
        )}
        {open && tab === 'habits' && (
          <HabitsEditor groupId={editor.groupId} myRules={editor.myRules} onSaved={editor.onSaved} onBack={() => setTab('week')} onSavingChange={setSaving} />
        )}
      </DialogContent>
    </Dialog>
  )
}

/** The rows and the save button, without a dialog (« Mon espace »). */
export function MyAvailabilityEditor({ groupId, days, myRules, myExceptions, onSaved, onCancel, onSavingChange, onDefineHabits }: EditorProps & {
  /** In a dialog: the Cancel button. In a page there is none. */
  onCancel?: () => void
  onSavingChange?: (saving: boolean) => void
  /** Lot 25: « Définir mes habitudes » (the dialog's other tab). */
  onDefineHabits?: () => void
}) {
  const { t, i18n } = useTranslation()
  const clock = useClockMode()
  const fmt = (hm: string) => formatMinutes(hmToMin(hm), clock)
  const { toast } = useToast()
  const initial = useMemo(() => {
    const next: Record<string, DayState> = {}
    for (const d of days) {
      const key = localDateKey(d)
      const ex = myExceptions.find((e) => e.date === key)
      const rule = myRules.find((r) => r.weekday === d.getDay())
      const base = { start: rule ? hmToMin(rule.startTime) : 19 * 60, end: rule ? hmToMin(rule.endTime) || 1440 : 23 * 60 }
      next[key] = !ex
        ? { mode: 'usual', ...base, note: '' }
        : ex.available
          ? { mode: 'available', start: ex.startTime ? hmToMin(ex.startTime) : base.start, end: ex.endTime ? hmToMin(ex.endTime) || 1440 : base.end, note: '' }
          : { mode: 'unavailable', ...base, note: ex.note ?? '' }
    }
    return next
  }, [days, myExceptions, myRules])
  const [state, setState] = useState<Record<string, DayState>>(initial)
  const [saving, setSaving] = useState(false)

  // (Re)load from the current exceptions when they change (a save, another week).
  useEffect(() => { setState(initial) }, [initial])
  useEffect(() => { onSavingChange?.(saving) }, [saving, onSavingChange])

  const update = (key: string, patch: Partial<DayState>) => setState((s) => ({ ...s, [key]: { ...s[key], ...patch } }))
  const invalidKeys = Object.entries(state).filter(([, v]) => v.mode === 'available' && v.end <= v.start).map(([k]) => k)
  const dirty = JSON.stringify(state) !== JSON.stringify(initial)

  const save = async () => {
    if (invalidKeys.length > 0) return
    // Audit 10/12: nothing changed → close without a « saved » toast; only the days that changed are written (every
    // day was re-sent, unchanged ones included).
    if (!dirty) { onCancel?.(); return }
    setSaving(true)
    try {
      for (const d of days) {
        const key = localDateKey(d)
        const v = state[key]
        if (!v || JSON.stringify(v) === JSON.stringify(initial[key])) continue
        const existing = myExceptions.find((e) => e.date === key)
        if (v.mode === 'usual') {
          if (existing) await window.api.availabilityDeleteException(existing.id)
        } else if (v.mode === 'available') {
          await window.api.availabilitySetException(groupId, { date: key, available: true, startTime: minToHm(v.start), endTime: minToHm(v.end), note: null })
        } else {
          await window.api.availabilitySetException(groupId, { date: key, available: false, startTime: null, endTime: null, note: v.note.trim() || null })
        }
      }
      toast({ title: t('planning.myAvailability.saved'), variant: 'gold' })
      invalidateGroupCalendar(groupId) // perf gain 3: every cached copy of the availabilities refetches
      onSaved()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const dayLabel = (d: Date) => d.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })
  const usualText = (d: Date) => {
    const r = myRules.filter((x) => x.weekday === d.getDay())
    return r.length
      ? t('planning.myAvailability.usualRule', { slots: r.map((x) => `${fmt(x.startTime)}–${fmt(x.endTime)}`).join(', ') })
      : t('planning.myAvailability.noUsual')
  }
  const noHabits = myRules.length === 0

  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void save() }}>
      {noHabits && onDefineHabits && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2" data-testid="no-habits-banner">
          <p className="min-w-0 flex-1 text-xs text-hextech-text-bright">{t('planning.myAvailability.noHabitsBanner')}</p>
          <Button type="button" size="sm" onClick={onDefineHabits}>{t('planning.myAvailability.defineHabits')}</Button>
        </div>
      )}
      {days.map((d) => {
        const key = localDateKey(d)
        const v = state[key]
        if (!v) return null
        const legendId = `avail-${key}`
        const invalid = invalidKeys.includes(key)
        return (
          <fieldset key={key} className="flex flex-wrap items-center gap-3 rounded-lg border border-hextech-border-dim px-3 py-2">
            <legend id={legendId} className="sr-only">{d.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}</legend>
            <span aria-hidden className="w-[72px] shrink-0 font-mono text-xs font-bold uppercase text-hextech-text-bright">{dayLabel(d)}</span>
            <ModeGroup labelledBy={legendId} value={v.mode} onChange={(mode) => update(key, { mode })} />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {v.mode === 'usual' && (onDefineHabits && !myRules.some((x) => x.weekday === d.getDay())
                ? <span className="text-xs text-grave">{t('planning.myAvailability.nothingSet')} <button type="button" onClick={onDefineHabits} className="font-semibold text-hextech-gold hover:underline">{t('planning.myAvailability.define')} ›</button></span>
                : <span className="text-xs text-hextech-text-dim">{usualText(d)}</span>)}
              {v.mode === 'available' && (
                <>
                  <TimeSelect id={`${key}-start`} value={v.start} to={1425} onChange={(m) => update(key, { start: m })}
                    labelledBy={`${legendId} ${key}-start-label`} />
                  <span id={`${key}-start-label`} className="sr-only">{t('planning.popup.start')}</span>
                  <span aria-hidden className="text-hextech-text-dim">→</span>
                  <TimeSelect id={`${key}-end`} value={v.end} from={15} to={1440} onChange={(m) => update(key, { end: m })}
                    invalid={invalid} describedBy={invalid ? `${key}-err` : undefined} labelledBy={`${legendId} ${key}-end-label`} />
                  <span id={`${key}-end-label`} className="sr-only">{t('planning.popup.end')}</span>
                  {invalid && <span id={`${key}-err`} className="w-full text-xs text-hextech-red">{t('planning.popup.endBeforeStart', { time: minToHm(v.start) })}</span>}
                </>
              )}
              {v.mode === 'unavailable' && (
                <Input value={v.note} maxLength={200} onChange={(e) => update(key, { note: e.target.value })}
                  placeholder={t('planning.myAvailability.notePlaceholder')} aria-label={t('planning.myAvailability.noteLabel')} className="h-8 max-w-xs text-xs" />
              )}
            </div>
          </fieldset>
        )
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
        <p className="text-xs text-hextech-text-dim">{t('planning.myAvailability.keysHint')}</p>
        <div className="flex gap-2">
          {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>{t('common.cancel')}</Button>}
          <Button type="submit" disabled={saving || invalidKeys.length > 0 || (!onCancel && !dirty)} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t('planning.myAvailability.save')}
          </Button>
        </div>
      </div>
    </form>
  )
}

/** Monday first (0 = Sunday, as Date#getDay). */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
interface Slot { id?: string; start: number; end: number }

/**
 * Lot 25 « Mes habitudes » (maquette v2/51-planning-12): the weekly slots, one or more per day — the same rules as
 * Management › Mon espace. Saving deletes the removed or changed rules and adds the new ones.
 */
export function HabitsEditor({ groupId, myRules, onSaved, onBack, onSavingChange }: {
  groupId: string
  myRules: AvailabilityRule[]
  onSaved: () => void
  onBack?: () => void
  onSavingChange?: (saving: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const initial = useMemo(() => {
    const next: Record<number, Slot[]> = {}
    for (const wd of WEEK_ORDER) {
      next[wd] = myRules.filter((r) => r.weekday === wd).sort((a, b) => a.startTime.localeCompare(b.startTime))
        .map((r) => ({ id: r.id, start: hmToMin(r.startTime), end: hmToMin(r.endTime) || 1440 }))
    }
    return next
  }, [myRules])
  const [slots, setSlots] = useState<Record<number, Slot[]>>(initial)
  const [saving, setSaving] = useState(false)
  useEffect(() => { setSlots(initial) }, [initial])
  useEffect(() => { onSavingChange?.(saving) }, [saving, onSavingChange])

  const dayName = (wd: number) => {
    const s = new Date(2026, 10, 29 + wd).toLocaleDateString(i18n.language, { weekday: 'long' }) // 29/11/2026 is a Sunday
    return s.charAt(0).toUpperCase() + s.slice(1)
  }
  const set = (wd: number, list: Slot[]) => setSlots((s) => ({ ...s, [wd]: list }))
  const add = (wd: number) => {
    const list = slots[wd]
    const last = list[list.length - 1]
    const start = last ? Math.min(last.end + 60, 1380) : 19 * 60
    set(wd, [...list, { start, end: Math.min(start + 4 * 60, 1440) }])
  }
  const copyMonday = () => setSlots((s) => ({ ...s, ...Object.fromEntries([2, 3, 4, 5].map((wd) => [wd, s[1].map((x) => ({ start: x.start, end: x.end }))])) }))
  const invalid = (x: Slot) => x.end <= x.start
  const anyInvalid = WEEK_ORDER.some((wd) => slots[wd].some(invalid))
  const days = WEEK_ORDER.filter((wd) => slots[wd].length > 0).length
  const minutes = WEEK_ORDER.reduce((sum, wd) => sum + slots[wd].reduce((a, x) => a + Math.max(0, x.end - x.start), 0), 0)
  const dirty = JSON.stringify(slots) !== JSON.stringify(initial)

  const save = async () => {
    if (anyInvalid) return
    setSaving(true)
    try {
      const kept = new Set<string>()
      const toAdd: Array<{ weekday: number; startTime: string; endTime: string }> = []
      for (const wd of WEEK_ORDER) {
        for (const x of slots[wd]) {
          const was = x.id ? myRules.find((r) => r.id === x.id) : undefined
          if (was && hmToMin(was.startTime) === x.start && (hmToMin(was.endTime) || 1440) === x.end) kept.add(was.id)
          else toAdd.push({ weekday: wd, startTime: minToHm(x.start), endTime: minToHm(x.end) })
        }
      }
      for (const r of myRules) if (!kept.has(r.id)) await window.api.availabilityDeleteRule(r.id)
      for (const r of toAdd) await window.api.availabilitySetRule(groupId, r)
      toast({ title: t('planning.myAvailability.habitsSaved'), variant: 'gold' })
      invalidateGroupCalendar(groupId)
      onSaved()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void save() }} data-testid="habits-editor">
      <p className="text-xs text-hextech-text">{t('planning.myAvailability.habitsIntro')}</p>
      {WEEK_ORDER.map((wd) => {
        const list = slots[wd]
        const legendId = `habit-${wd}`
        return (
          <fieldset key={wd} className="flex min-h-[46px] flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-hextech-border-dim px-3 py-1.5">
            <legend className="sr-only">{dayName(wd)}</legend>
            <span id={legendId} aria-hidden className="w-[88px] shrink-0 font-mono text-xs font-bold uppercase text-hextech-text-bright">{dayName(wd)}</span>
            {list.length === 0 && <span className="text-xs text-hextech-text-dim">{t('planning.myAvailability.notAvailable')}</span>}
            {list.map((x, i) => (
              <span key={i} className="flex items-center gap-1.5">
                <TimeSelect id={`h-${wd}-${i}-s`} value={x.start} to={1425} className="w-[92px]" labelledBy={legendId}
                  onChange={(m) => set(wd, list.map((y, j) => (j === i ? { ...y, start: m } : y)))} />
                <span aria-hidden className="text-hextech-text-dim">→</span>
                <TimeSelect id={`h-${wd}-${i}-e`} value={x.end} from={15} to={1440} className="w-[92px]" labelledBy={legendId} invalid={invalid(x)}
                  onChange={(m) => set(wd, list.map((y, j) => (j === i ? { ...y, end: m } : y)))} />
                <button type="button" onClick={() => set(wd, list.filter((_, j) => j !== i))} aria-label={t('planning.myAvailability.removeSlot', { day: dayName(wd) })}
                  className="rounded p-0.5 text-hextech-text-dim hover:text-hextech-text-bright"><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
            {list.length < 4 && (
              <button type="button" onClick={() => add(wd)} className="flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline">
                <Plus className="h-3 w-3" aria-hidden />{t('planning.myAvailability.addSlot')}
              </button>
            )}
          </fieldset>
        )
      })}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <button type="button" onClick={copyMonday} disabled={slots[1].length === 0} className="font-semibold text-hextech-gold hover:underline disabled:opacity-50 disabled:no-underline">{t('planning.myAvailability.copyMonday')}</button>
        <span className="tabular-nums text-hextech-text-dim">{t('planning.myAvailability.summary', { count: days, hours: Math.round(minutes / 6) / 10 })}</span>
      </div>
      {anyInvalid && <p role="alert" className="text-xs text-hextech-red">{t('planning.myAvailability.slotInvalid')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
        <p className="max-w-[300px] text-xs text-hextech-text-dim">{t('planning.myAvailability.habitsFoot')}</p>
        <div className="flex gap-2">
          {onBack && <Button type="button" variant="outline" onClick={onBack} disabled={saving}>{t('planning.myAvailability.backToWeek')}</Button>}
          <Button type="submit" disabled={saving || anyInvalid || !dirty} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {t('planning.myAvailability.saveHabits')}
          </Button>
        </div>
      </div>
    </form>
  )
}

/** Usual / Available / Unavailable as a radio group: Tab enters it, ← / → change the choice. */
function ModeGroup({ value, onChange, labelledBy }: { value: DayMode; onChange: (m: DayMode) => void; labelledBy: string }) {
  const { t } = useTranslation()
  const refs = useRef<Array<HTMLButtonElement | null>>([])
  const onKey = (e: KeyboardEvent, i: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (i + delta + MODES.length) % MODES.length
    onChange(MODES[next])
    refs.current[next]?.focus()
  }
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex shrink-0 overflow-hidden rounded-md border border-hextech-border-dim">
      {MODES.map((m, i) => {
        const checked = value === m
        return (
          <button
            key={m}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(m)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              'px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link',
              checked ? MODE_STYLE[m] : 'text-hextech-text-dim hover:text-hextech-text',
            )}
          >
            {t(`planning.myAvailability.mode.${m}`)}
          </button>
        )
      })}
    </div>
  )
}
