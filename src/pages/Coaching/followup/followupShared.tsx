import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DatePickerChip } from '@/components/ui/date-picker'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { FollowupHandle } from './useTeamFollowup'
import type { AgendaItem, FollowupPoint, PlanningSession, TeamFollowup, TrackedKpi } from './followupTypes'
import { KindChip, kpiReading, useDayMonth, useKpiFormat } from './followupUi'

/** What every Suivi équipe screen gets from the section. */
export interface FollowupCtx {
  groupId: string
  myUserId: string
  nameOf: (userId: string) => string
  /** Coach (or owner): writes. The other staff read (« Lecture seule · seul le coach modifie »). */
  canEdit: boolean
  f: FollowupHandle
  data: TeamFollowup
  goTab: (tab: CoachSubTab) => void
  openAgenda: (eventId: string) => void
}

export type CoachSubTab = 'week' | 'points' | 'notes' | 'agendas'

export const kpiOf = (data: TeamFollowup, id: string | null) => (id ? data.kpis.find((k) => k.id === id) ?? null : null)
export const pointOf = (data: TeamFollowup, id: string | null) => (id ? data.points.find((p) => p.id === id) ?? null : null)

/** The session to prepare: the first one that has not started yet (a session of today counts until its start). */
export function nextSession(sessions: PlanningSession[], now: Date = new Date()): PlanningSession | null {
  return [...sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).find((s) => new Date(s.startsAt).getTime() >= now.getTime()) ?? null
}

/** Open points first by reminder, then by deadline. */
export function sortPoints(points: FollowupPoint[]): FollowupPoint[] {
  const rank = (p: FollowupPoint) => (p.status === 'reached' ? 2 : p.status === 'dropped' ? 3 : 0)
  return [...points].sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
}

/** « mar. 03/12 · 19:00 · Scrim vs Karmine Academy ». */
export function useSessionLine() {
  const { i18n } = useTranslation()
  return (s: PlanningSession, withTitle = true) => {
    const d = new Date(s.startsAt)
    const day = d.toLocaleDateString(i18n.language, { weekday: 'short', day: '2-digit', month: '2-digit' })
    const time = d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
    return [day, time, withTitle ? s.title : null].filter(Boolean).join(' · ')
  }
}

/** « 48 % → 61 % », green when it goes the right way, orange otherwise. */
export function Evolution({ kpi }: { kpi: TrackedKpi | null }) {
  const fmt = useKpiFormat()
  if (!kpi) return <span className="text-ink-low">—</span>
  const vals = kpi.weekly
  const from = (kpi.pointSetWeek == null ? kpi.pinnedValue : null) ?? vals.slice(kpi.pointSetWeek ?? 0).find((v) => v != null) ?? null
  const last = [...vals].reverse().find((v) => v != null) ?? null
  if (from == null || last == null) return <span className="text-ink-low">—</span>
  const { good } = kpiReading(kpi)
  return <span className={cn('tabular-nums', good ? 'text-win' : 'text-grave')}>{fmt(kpi, from)} → {fmt(kpi, last)}</span>
}

/** One agenda line: kind, label, minutes (or « à voir avant » for a resource). */
/** `oneLine`: the label truncates (its full text in the tooltip), so a row keeps 40 px in a list that fits its panel. */
export function AgendaRow({ item, lead, trail, className, oneLine }: { item: AgendaItem; lead?: React.ReactNode; trail?: React.ReactNode; className?: string; oneLine?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className={cn('flex min-h-10 items-center gap-3 border-b border-rule py-1.5', className)}>
      {lead}
      <KindChip kind={item.kind} />
      <span className={cn('min-w-0 flex-1 text-[14px] text-ink-hi', oneLine && 'truncate')} title={oneLine ? item.label : undefined}>{item.label}</span>
      <span className="shrink-0 text-[12px] tabular-nums text-ink-low">{item.minutes != null ? t('followup.minutes', { n: item.minutes }) : item.kind === 'resource' ? t('followup.seeBefore') : ''}</span>
      {trail}
    </div>
  )
}

/** Five stars, 1-5 (read-only when `onChange` is absent). */
export function Stars({ value, onChange, size = 'sm', label }: { value: number | null; onChange?: (v: number) => void; size?: 'sm' | 'lg'; label: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  const cls = size === 'lg' ? 'h-7 w-7' : 'h-4 w-4'
  return (
    <div className="flex items-center gap-0.5" role={onChange ? 'radiogroup' : 'img'} aria-label={label} onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((n) => {
        const icon = <Star className={cn(cls, n <= shown ? 'fill-[var(--series-gold)] text-[var(--series-gold)]' : 'text-ink-low')} aria-hidden />
        return onChange
          ? <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={String(n)} onMouseEnter={() => setHover(n)} onClick={() => onChange(n)} className="rounded p-0.5">{icon}</button>
          : <span key={n}>{icon}</span>
      })}
    </div>
  )
}

/** « + Point »: title, deadline, linked KPI. */
export function PointForm({ ctx, onDone, initialTitle = '' }: { ctx: FollowupCtx; onDone: () => void; initialTitle?: string }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState(initialTitle)
  const [due, setDue] = useState('')
  const [kpiId, setKpiId] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!title.trim()) return
    setBusy(true)
    const ok = await ctx.f.run('teamFollowupAddPoint', ctx.groupId, { title: title.trim(), dueDate: due || null, kpiId: kpiId || null })
    setBusy(false)
    if (ok) onDone()
  }
  return (
    <form className="flex flex-wrap items-center gap-2 border-b border-rule pb-2" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="h-8 min-w-[12rem] flex-1 text-[13px]"
        placeholder={t('followup.points.titlePlaceholder')} aria-label={t('followup.points.titlePlaceholder')} />
      <DatePickerChip value={due} onChange={setDue} drop="down" label={t('followup.points.due')} />
      <Select value={kpiId || 'none'} onValueChange={(v) => setKpiId(v === 'none' ? '' : v)}>
        <SelectTrigger aria-label={t('followup.points.kpi')} className="h-8 w-auto max-w-[12rem] text-[13px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{t('followup.points.noKpi')}</SelectItem>
          {ctx.data.kpis.map((k) => <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="submit" size="sm" disabled={busy || !title.trim() || !ctx.f.can('teamFollowupAddPoint')}>
        {busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{t('common.add')}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
    </form>
  )
}

/** A one-line composer (note, link, text item). */
export function LineComposer({ placeholder, action, onSubmit, disabled, extra }: {
  placeholder: string; action: string; onSubmit: (text: string) => Promise<boolean>; disabled?: boolean; extra?: React.ReactNode
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form className="flex shrink-0 items-center gap-2 pt-2" onSubmit={async (e) => {
      e.preventDefault()
      if (!text.trim()) return
      setBusy(true)
      const ok = await onSubmit(text.trim())
      setBusy(false)
      if (ok) setText('')
    }}>
      <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={placeholder} aria-label={placeholder} className="h-9 min-w-0 flex-1 text-[13px]" disabled={disabled} />
      {extra}
      <Button type="submit" size="sm" className="h-9" disabled={disabled || busy || !text.trim()}>{busy && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}{action}</Button>
    </form>
  )
}

export const useDm = useDayMonth
