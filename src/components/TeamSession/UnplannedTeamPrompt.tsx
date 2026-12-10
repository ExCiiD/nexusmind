import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Users } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { invalidateCached } from '@/lib/queryCache'
import type { TeamPromptAsk, UnplannedSwitchResult } from '@/lib/unplannedTeamSessionCore'

/**
 * When a team session was made from the teammates question or the Historique (10/12): the games it already holds were
 * answered for, so EndOfGamePrompt does not ask « dernière partie ? » about them, only about the next ones.
 */
export const unplannedJoinedAt = new Map<string, number>()

/** The error message of a switch that did not go through. */
export function unplannedErrorKey(res: UnplannedSwitchResult): string {
  if (res.ok) return ''
  if (res.reason === 'offline') return 'history.unplanned.error.offline'
  if (res.reason === 'no-games') return 'history.unplanned.error.noGames'
  if (res.reason === 'forbidden') return 'history.unplanned.error.forbidden'
  if (res.reason === 'staff-only') return 'history.unplanned.error.staffOnly'
  if (res.reason === 'too-many') return 'history.unplanned.error.tooMany'
  if (res.reason === 'too-old') return 'history.unplanned.error.tooOld'
  if (res.reason === 'not-available') return 'history.unplanned.error.notAvailable'
  return 'history.unplanned.error.generic'
}

/**
 * « Vous jouez avec x coéquipiers de votre équipe, est-ce une session d'équipe non planifiée ? » (user request of
 * 10/12/2026). Pushed by the main process (electron/main/unplannedTeamSession.ts) after a game of an automatic session
 * with at least 2 teammates of a group on the player's side; asked once per session. Mounted next to EndOfGamePrompt,
 * which then asks the usual « dernière partie ? » after each next game of the team session. Desktop only.
 */
export function UnplannedTeamPrompt() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [ask, setAsk] = useState<TeamPromptAsk | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => window.api.onTeamPrompt?.((a) => setAsk((cur) => cur ?? a)), [])

  if (!ask) return null

  const answer = async (yes: boolean) => {
    const api = window.api.unplannedAnswer
    if (!api) { setAsk(null); return }
    setBusy(true)
    try {
      const res = await api(ask.sessionId, yes, yes ? ask.groupId : null)
      if (!res.ok) { toast({ title: t(unplannedErrorKey(res)), variant: 'destructive' }); return }
      if (yes) {
        if (res.teamSessionId) unplannedJoinedAt.set(res.teamSessionId, Date.now())
        invalidateCached('games:')
        toast({ title: t('teamSession.unplannedPrompt.done'), variant: 'gold' })
      }
      setAsk(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) void answer(false) }}>
      <DialogContent className="max-w-md" data-testid="unplanned-team-prompt">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-hextech-gold" aria-hidden />{t('teamSession.unplannedPrompt.title')}</DialogTitle>
          <DialogDescription className="text-sm text-hextech-text-bright">{t('teamSession.unplannedPrompt.question', { count: ask.count })}</DialogDescription>
        </DialogHeader>
        <p className="text-xs text-hextech-text-dim">{t('teamSession.unplannedPrompt.detail', { group: ask.groupName })}</p>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => void answer(false)} disabled={busy} className="text-hextech-text-dim">{t('teamSession.unplannedPrompt.no')}</Button>
          <Button onClick={() => void answer(true)} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}{t('teamSession.unplannedPrompt.yes')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
