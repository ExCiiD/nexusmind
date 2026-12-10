import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MonitorUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'

/**
 * « Fiches matchup », the app-wide part (renders nothing most of the time; desktop only):
 *   - a toast when the opt-in automatic import wrote the player's page in champ select (electron/main/matchupRunes.ts);
 *   - the one-time question « Ouvrir la fiche matchup sur le 2e écran ? » when both laners are first known
 *     (electron/main/matchupLive.ts, setting 'ask'). The answer is the setting: Oui = open now and at every game,
 *     Non = never (both changeable in Fiches matchup › Runes).
 */
export function MatchupAutoImportToast() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [ask, setAsk] = useState<{ champion: string | null; opponent: string | null } | null>(null)
  useEffect(() => {
    const on = window.api?.onMatchupAutoImported
    if (typeof on !== 'function') return
    return on((e) => {
      if (e.result === 'ok') toast({ title: t('matchups.auto.done', { name: e.page }), description: e.opponent ? t('matchups.auto.vs', { name: e.opponent }) : undefined })
      else toast({ title: t(`matchups.import.${e.result}`, { name: e.page }), variant: 'destructive' })
    })
  }, [t, toast])
  useEffect(() => {
    const on = window.api?.onMatchupLiveAsk
    if (typeof on !== 'function') return
    return on(setAsk)
  }, [])
  const answer = async (yes: boolean) => {
    setAsk(null)
    await window.api?.matchupsSetSettings?.({ liveWindow: yes ? 'on' : 'off' }).catch(() => {})
    if (yes) await window.api?.matchupsLiveOpen?.().catch(() => {})
  }
  return (
    <Dialog open={!!ask} onOpenChange={(v) => { if (!v) setAsk(null) }}>
      <DialogContent className="max-w-md" data-testid="matchup-live-ask">
        <div className="flex items-center gap-3 pr-6">
          <MonitorUp className="h-6 w-6 shrink-0 text-brand" aria-hidden />
          {ask?.champion && <ChampIcon championKey={ask.champion} size={32} />}
          {ask?.opponent && <><span className="text-xs text-ink-low">vs</span><ChampIcon championKey={ask.opponent} size={32} /></>}
        </div>
        <DialogTitle className="t-section">{t('matchups.live.askTitle')}</DialogTitle>
        <DialogDescription className="text-sm text-ink-low">{t('matchups.live.askHint')}</DialogDescription>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => void answer(false)}>{t('matchups.live.askNo')}</Button>
          <Button onClick={() => void answer(true)} data-testid="matchup-live-yes">{t('matchups.live.askYes')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
