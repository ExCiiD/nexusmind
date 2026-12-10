import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HeartPulse, Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { useRealtimeRefresh } from '@/hooks/useRealtimeRefresh'
import { collabErrorKey } from '@/lib/collab'
import { DockPortal } from '@/components/Layout/NoticeDock'
import type { WellbeingEventAlert, WellbeingRecoveryAnswer } from '@/lib/wellbeing'

const POLL_MS = 5 * 60_000
/** Audit v2 B6: « fermer » hides the question for 2 hours (per alert, this device); it comes back until answered. */
const HIDE_KEY = 'ascend:wellbeing-prompt-hidden'
const HIDE_MS = 2 * 3_600_000
const hiddenUntil = (id: string): number => { try { return (JSON.parse(localStorage.getItem(HIDE_KEY) ?? '{}') as Record<string, number>)[id] ?? 0 } catch { return 0 } }
const hide = (id: string) => { try { const m = JSON.parse(localStorage.getItem(HIDE_KEY) ?? '{}') as Record<string, number>; m[id] = Date.now() + HIDE_MS; localStorage.setItem(HIDE_KEY, JSON.stringify(m)) } catch { /* private mode */ } }

interface Prompt { alert: WellbeingEventAlert; title: string | null; scheduledAt: string | null }

/**
 * 07/12 (Bien-être : alertes sur le planning): the day before an event, a player who declared a 0 is asked « Tu vas
 * mieux ? » (also by Discord DM when linked). Oui → the event is back to normal; Non / Je ne sais pas → the staff is
 * told a sub may be needed. Without an answer by the deadline a scrim is cancelled, anything else asks for a sub. Bottom
 * right like the check-in toast, never a modal; the question stays until it is answered or closed by the server.
 * Audit v2 B6: one line in the dock (about 44 px), the deadline in its tooltip, closable for 2 hours.
 */
export function WellbeingRecoveryPrompt() {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [busy, setBusy] = useState<WellbeingRecoveryAnswer | null>(null)

  const load = useCallback(async () => {
    if (!window.api.wellbeingMyRecoveryChecks) return
    const [first] = (await window.api.wellbeingMyRecoveryChecks().catch(() => [] as WellbeingEventAlert[])).filter((a) => hiddenUntil(a.id) < Date.now())
    if (!first) { setPrompt(null); return }
    // The event's title and time come with the question's notification (read or not).
    const notes = await window.api.notificationsList?.().catch(() => []) ?? []
    const n = notes.find((x) => x.type === 'wellbeing_recovery_check' && x.data.alertId === first.id)
    setPrompt({ alert: first, title: typeof n?.data.eventTitle === 'string' ? n.data.eventTitle : null, scheduledAt: typeof n?.data.scheduledAt === 'string' ? n.data.scheduledAt : null })
  }, [])
  useRealtimeRefresh(['notifications'], load, POLL_MS)

  if (!prompt) return null
  const fmt = (iso: string | null, opts: Intl.DateTimeFormatOptions) => (iso ? new Date(iso).toLocaleString(i18n.language, opts) : '')
  const when = fmt(prompt.scheduledAt, { weekday: 'long', hour: '2-digit', minute: '2-digit' })
  const deadline = fmt(prompt.alert.deadlineAt, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

  const answer = async (a: WellbeingRecoveryAnswer) => {
    if (!window.api.wellbeingAnswerRecovery) return
    setBusy(a)
    try {
      await window.api.wellbeingAnswerRecovery(prompt.alert.id, a)
      toast({ title: t(a === 'yes' ? 'wellbeingAlerts.prompt.doneYes' : 'wellbeingAlerts.prompt.doneSub'), variant: 'gold' })
      setPrompt(null)
      void load()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(null) }
  }

  const question = prompt.title ? t('wellbeingAlerts.prompt.line', { title: prompt.title, when }) : t('wellbeingAlerts.prompt.title')
  const tip = deadline ? t('wellbeingAlerts.prompt.deadline', { deadline }) : undefined
  return (
    <DockPortal side="end" role="dialog" aria-modal="false" aria-label={t('wellbeingAlerts.prompt.title')} fixedClassName="fixed bottom-4 right-4 z-toast"
      data-testid="wellbeing-recovery-prompt"
      className="flex h-11 w-[500px] min-w-0 max-w-full items-center gap-2 rounded-lg border border-hextech-gold/50 bg-hextech-dark px-3 shadow-2xl animate-fade-in">
      <HeartPulse className="h-4 w-4 shrink-0 text-hextech-gold" aria-hidden />
      <p className="min-w-0 flex-1 truncate text-sm text-hextech-text-bright" title={tip ? `${question} ${tip}` : question}>{question}</p>
      {(['yes', 'no', 'unsure'] as const).map((a) => (
        <Button key={a} size="sm" className="h-7 shrink-0 px-2.5 text-xs" variant={a === 'yes' ? 'default' : 'outline'} disabled={busy !== null} onClick={() => { void answer(a) }}>
          {busy === a && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}{t(`wellbeingAlerts.prompt.${a}`)}
        </Button>
      ))}
      <button type="button" aria-label={t('common.close')} title={t('wellbeingAlerts.prompt.hide')} className="shrink-0 text-hextech-text-dim hover:text-hextech-text-bright"
        onClick={() => { hide(prompt.alert.id); setPrompt(null) }}>
        <X className="h-4 w-4" />
      </button>
    </DockPortal>
  )
}
