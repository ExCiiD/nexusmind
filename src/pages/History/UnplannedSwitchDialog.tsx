import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Users } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { UnplannedGroupChoice } from '@/lib/unplannedTeamSessionCore'

/**
 * Historique (10/12, « sessions d'équipe non planifiées »): turn a solo / automatic session into a team session of one of
 * my groups. The groups come best first, with the teammates found on my side in the session's games; the player picks
 * one (several groups: a choice, one group: preselected). Desktop only (window.api.unplannedGroupChoices).
 */
export function UnplannedSwitchDialog({ sessionId, onClose, onConfirm }: {
  sessionId: string
  onClose: () => void
  onConfirm: (groupId: string) => Promise<void>
}) {
  const { t } = useTranslation()
  const [choices, setChoices] = useState<UnplannedGroupChoice[] | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    const load = window.api.unplannedGroupChoices
    void (load ? load(sessionId) : Promise.resolve([])).catch(() => [] as UnplannedGroupChoice[]).then((list) => {
      if (!alive) return
      setChoices(list)
      setPicked(list[0]?.groupId ?? null)
    })
    return () => { alive = false }
  }, [sessionId])

  const confirm = async () => {
    if (!picked) return
    setBusy(true)
    try { await onConfirm(picked) } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose() }}>
      <DialogContent className="max-w-md" data-testid="unplanned-switch-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-brand" aria-hidden />{t('history.unplanned.toTeamTitle')}</DialogTitle>
          <DialogDescription>{t('history.unplanned.toTeamHint')}</DialogDescription>
        </DialogHeader>
        {choices === null ? (
          <p className="flex items-center gap-2 text-sm text-ink-low"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{t('history.unplanned.loading')}</p>
        ) : choices.length === 0 ? (
          <p className="text-sm text-ink-low">{t('history.unplanned.noGroup')}</p>
        ) : (
          <div role="radiogroup" aria-label={t('history.unplanned.group')} className="space-y-1.5">
            {choices.map((c) => (
              <button key={c.groupId} type="button" role="radio" aria-checked={picked === c.groupId} onClick={() => setPicked(c.groupId)}
                className={cn('flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors',
                  picked === c.groupId ? 'border-brand bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] font-semibold text-ink-hi' : 'border-rule text-ink hover:border-rule-strong')}>
                <span className="truncate">{c.groupName}</span>
                <span className={cn('shrink-0 text-xs', c.teammates > 0 ? 'text-ink' : 'text-ink-low')}>
                  {c.teammates > 0 ? t('history.unplanned.teammates', { count: c.teammates }) : t('history.unplanned.noneDetected')}
                </span>
              </button>
            ))}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>{t('history.unplanned.cancel')}</Button>
          <Button onClick={() => void confirm()} disabled={!picked || busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}{t('history.unplanned.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
