import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, Check, Loader2 } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey } from '@/lib/collab'
import { cn } from '@/lib/utils'

/**
 * Coaching › Joueurs (DECISIONS 10/12 « Réévaluation des fondamentaux »): the coach asks the player for a full
 * reassessment. It lands in the player's tasks and as a banner on their Dashboard and Mon plan; it closes itself once the
 * player has saved the reassessment.
 */
export function RequestReassessmentButton({ groupId, playerId, playerName, className }: { groupId: string; playerId: string; playerName: string; className?: string }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle')
  if (!window.api.reassessmentRequest) return null
  const ask = async () => {
    setState('busy')
    try {
      await window.api.reassessmentRequest!(groupId, playerId, i18n.language)
      setState('sent')
      toast({ title: t('coaching.reassessRequest.sent', { name: playerName }) })
    } catch (err) {
      setState('idle')
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }
  return (
    <button type="button" onClick={() => { void ask() }} disabled={state !== 'idle'} data-testid="request-reassessment"
      title={t('coaching.reassessRequest.hint')} aria-label={t(state === 'sent' ? 'coaching.reassessRequest.done' : 'coaching.reassessRequest.ask')}
      className={cn('inline-flex h-7 items-center gap-1 rounded-md border border-rule px-2 text-xs font-semibold text-ink hover:text-ink-hi disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', className)}>
      {state === 'busy' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : state === 'sent' ? <Check className="h-3.5 w-3.5" aria-hidden /> : <ClipboardList className="h-3.5 w-3.5" aria-hidden />}
      {/* Under 1600 px the icon alone, so the player's header stays on one line (its name and tooltip still say it). */}
      <span className="hidden min-[1600px]:inline">{t(state === 'sent' ? 'coaching.reassessRequest.done' : 'coaching.reassessRequest.ask')}</span>
    </button>
  )
}
