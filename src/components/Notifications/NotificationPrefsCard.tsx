import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, Loader2 } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ToggleChip } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { NOTIFICATION_TYPES, type NotificationPrefs, type NotificationType } from '@/lib/notifications'
import '@/components/ui/game-controls.css'

/** « 23:30 », « 2330 », « 23h30 », « 23h », « 8 » → « 23:30 » / « 08:00 »; null when it is not an hour of the day. */
export function parseHourText(raw: string): string | null {
  const m = raw.trim().toLowerCase().match(/^(\d{1,2})(?:\s*[:h.]\s*(\d{1,2})?)?$/) ?? raw.trim().match(/^(\d{2})(\d{2})$/)
  if (!m) return null
  const h = Number(m[1])
  const min = m[2] ? Number(m[2]) : 0
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** Audit v2 (07/12): the native time input showed « 11:30 PM »; a typed 24 h « HH:MM » field instead (no steppers). */
function HourField({ value, onChange, label, invalidText }: { value: string | null; onChange: (v: string | null) => void; label: string; invalidText: string }) {
  const [text, setText] = useState(value ?? '')
  const [invalid, setInvalid] = useState(false)
  const errId = useId()
  useEffect(() => { setText(value ?? ''); setInvalid(false) }, [value])
  const commit = () => {
    if (!text.trim()) { setInvalid(false); onChange(null); return }
    const v = parseHourText(text)
    if (!v) { setInvalid(true); return }
    setInvalid(false)
    setText(v)
    onChange(v)
  }
  return (
    <span className="relative inline-flex flex-col">
      <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} value={text} placeholder="hh:mm" aria-label={label}
        aria-invalid={invalid || undefined} aria-describedby={invalid ? errId : undefined}
        onChange={(e) => { setText(e.target.value); if (invalid) setInvalid(false) }} onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
        className={cn('cf-input', invalid && 'cf-invalid')} />
      {invalid && <span id={errId} role="alert" className="absolute left-0 top-full mt-0.5 whitespace-nowrap text-[11px] font-medium text-grave">{invalidText}</span>}
    </span>
  )
}

/** Final check 10/12 (F6): the 31 types in 4 families, so the list reads by subject instead of one long wrap. */
const FAMILIES: Array<{ id: 'coaching' | 'planning' | 'tournaments' | 'wellbeing'; types: NotificationType[] }> = [
  { id: 'coaching', types: ['review_comment', 'mention', 'review_pending', 'objective_assigned', 'objective_overdue', 'task_assigned', 'review_shared', 'review_coach_note', 'staff_account_linked', 'player_inactive', 'dev_plan_period_ending'] },
  { id: 'planning', types: ['scrim_created', 'scrim_updated', 'scrim_reminder_24h', 'scrim_reminder_1h', 'scrim_low_availability', 'scrim_availability_missing', 'calendar_event_request', 'event_confirmed', 'event_declined', 'event_response_reminder', 'event_request_accepted', 'event_request_declined'] },
  { id: 'tournaments', types: ['tournament_week_reminder', 'tournament_result_question'] },
  { id: 'wellbeing', types: ['wellbeing_alert', 'weekly_load_alert', 'wellbeing_low_suggestion', 'wellbeing_event_at_risk', 'wellbeing_recovery_check', 'wellbeing_scrim_cancel_planned', 'wellbeing_sub_needed', 'wellbeing_event_cleared', 'wellbeing_scrim_auto_cancelled'] },
]
/** Every type in a family (a new type the list above forgets lands in « Coaching »). */
function familiesOf(all: readonly NotificationType[]) {
  const known = new Set(FAMILIES.flatMap((f) => f.types))
  return FAMILIES.map((f) => ({ ...f, types: [...f.types.filter((x) => all.includes(x)), ...(f.id === 'coaching' ? all.filter((x) => !known.has(x)) : [])] }))
    .filter((f) => f.types.length > 0)
}

/** E8 (docs/PLAN_GESTION_EQUIPE.md): per-user mute-by-type + quiet hours, shared desktop/web. */
export function NotificationPrefsCard({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    window.api.notificationPrefsGet().then(setPrefs).catch(() => setPrefs({ mutedTypes: [], quietStart: null, quietEnd: null }))
  }, [])

  if (!prefs) return <Loader2 className="h-5 w-5 animate-spin text-hextech-text-dim" />

  const toggleType = (type: NotificationType) => {
    setPrefs((p) => p && ({
      ...p,
      mutedTypes: p.mutedTypes.includes(type) ? p.mutedTypes.filter((t2) => t2 !== type) : [...p.mutedTypes, type],
    }))
  }

  const save = async () => {
    setSaving(true)
    try {
      await window.api.notificationPrefsSet(prefs)
      toast({ title: t('notificationPrefs.saved', { defaultValue: 'Preferences saved' }), variant: 'gold' })
    } catch {
      toast({ title: t('notificationPrefs.saveFailed'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const quietOn = !!(prefs.quietStart || prefs.quietEnd)
  const received = NOTIFICATION_TYPES.length - prefs.mutedTypes.filter((m) => (NOTIFICATION_TYPES as readonly string[]).includes(m)).length

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-hextech-gold" aria-hidden />{t('notificationPrefs.title', { defaultValue: 'Notification preferences' })}
        </CardTitle>
        <CardDescription>{t('notificationPrefs.desc')}</CardDescription>
      </CardHeader>
      {/* Audit v2 (07/12): not one long column. Audit beta.2 I12: the quiet hours beside the types left a 350 × 350 hole
          under them (1024-1920); the types take the card's width, the quiet hours and the save button close it on one row. */}
      <CardContent className="space-y-4">
        <div className="min-w-0">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h4 id="notif-types" className="text-sm font-medium text-hextech-text-bright">{t('notificationPrefs.receivedTypes')}</h4>
            <span className="text-xs tabular-nums text-ink-low">{t('notificationPrefs.receivedCount', { n: received, total: NOTIFICATION_TYPES.length })}</span>
          </div>
          <p className="mb-2 text-xs text-ink-low">{t('notificationPrefs.receivedHint')}</p>
          {/* 07/12 (« formulaires génériques »): a type that reaches me is a lit chip; a muted one is off. */}
          <div className="space-y-3" role="group" aria-labelledby="notif-types">
            {familiesOf(NOTIFICATION_TYPES).map((fam) => {
              const on = fam.types.filter((x) => !prefs.mutedTypes.includes(x)).length
              return (
                <section key={fam.id} aria-labelledby={`notif-fam-${fam.id}`} className="min-w-0">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 border-b border-rule pb-1">
                    <h5 id={`notif-fam-${fam.id}`} className="text-[12px] font-semibold uppercase tracking-wide text-ink-low">{t(`notificationPrefs.family.${fam.id}`)}</h5>
                    <span className="text-[11px] tabular-nums text-ink-low">{on} / {fam.types.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {fam.types.map((type) => {
                      const muted = prefs.mutedTypes.includes(type)
                      return (
                        <ToggleChip key={type} pressed={!muted} onPressedChange={() => toggleType(type)} className={muted ? 'text-ink-low line-through' : undefined}>
                          {t(`notifications.types.${type}.prefLabel`, { defaultValue: t(`notifications.types.${type}.title`) })}
                        </ToggleChip>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3 border-t border-rule pt-4">
          <div className="min-w-0 max-w-[46rem] flex-1 basis-[22rem]">
            <h4 id="notif-quiet" className="text-sm font-medium text-hextech-text-bright">{t('notificationPrefs.quietHours', { defaultValue: 'Quiet hours' })}</h4>
            <p className="mt-0.5 text-xs text-ink-low">{t('notificationPrefs.quietHoursDesc', { defaultValue: 'No notifications are created for you during this window (UTC).' })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="group" aria-labelledby="notif-quiet" className="flex flex-wrap items-center gap-2 text-sm text-hextech-text">
              <span>{t('notificationPrefs.from', { defaultValue: 'From' })}</span>
              <HourField value={prefs.quietStart} label={t('notificationPrefs.fromAria')} invalidText={t('notificationPrefs.invalidHour')}
                onChange={(v) => setPrefs((p) => p && ({ ...p, quietStart: v }))} />
              <span>{t('notificationPrefs.to', { defaultValue: 'To' })}</span>
              <HourField value={prefs.quietEnd} label={t('notificationPrefs.toAria')} invalidText={t('notificationPrefs.invalidHour')}
                onChange={(v) => setPrefs((p) => p && ({ ...p, quietEnd: v }))} />
            </div>
            <div className="flex items-center gap-2 text-xs text-ink-low">
              {quietOn
                ? <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs" onClick={() => setPrefs((p) => p && ({ ...p, quietStart: null, quietEnd: null }))}>{t('notificationPrefs.quietHoursClear')}</Button>
                : <span>{t('notificationPrefs.quietHoursOff')}</span>}
            </div>
          </div>
          <Button size="sm" onClick={save} disabled={saving} className="ml-auto">
            {saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden />}{t('notificationPrefs.save', { defaultValue: 'Save preferences' })}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
