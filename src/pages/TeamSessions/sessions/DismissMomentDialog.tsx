/**
 * « Ce n'est pas un moment à revoir » (DECISIONS 05/12): the small box that asks why, optional. Confirming removes the
 * moment for the whole group; the toast that follows offers « Annuler » (MomentsTab).
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { REASON_MAX } from '@/lib/reviewDismissalsCore'

export function DismissMomentDialog({ open, title, where, onConfirm, onClose }: {
  open: boolean
  /** « Toi · Mort isolée » */
  title: string
  /** « Scrim 02/12 · G2 · 12:30 » */
  where: string
  /** Resolves with an error message to show, or null when done (the dialog then closes). */
  onConfirm: (reason: string) => Promise<string | null>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (open) { setReason(''); setFailure(null); setBusy(false) } }, [open])

  const confirm = async () => {
    setBusy(true); setFailure(null)
    const err = await onConfirm(reason)
    setBusy(false)
    if (err) setFailure(err); else onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <DialogContent className="max-w-md" data-testid="dismiss-moment-dialog"
        onOpenAutoFocus={(e) => { e.preventDefault(); field.current?.focus() }}>
        <DialogHeader>
          <DialogTitle>{t('sessionsPage.dismiss.title')}</DialogTitle>
          <DialogDescription>{t('sessionsPage.dismiss.desc')}</DialogDescription>
        </DialogHeader>
        <p className="truncate text-[13px] text-ink-hi">{title}<span className="ml-2 text-[12px] text-ink-low">{where}</span></p>
        <label className="flex flex-col gap-1.5 text-[13px] text-ink">
          {t('sessionsPage.dismiss.why')}
          <textarea ref={field} value={reason} maxLength={REASON_MAX} rows={3} disabled={busy}
            onChange={(e) => setReason(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void confirm() } }}
            placeholder={t('sessionsPage.dismiss.placeholder')}
            className="min-h-[4.5rem] resize-none rounded-md border border-rule-strong bg-ground px-2.5 py-2 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none" />
        </label>
        <p className="text-[12px] text-ink-low">{t('sessionsPage.dismiss.hint')}</p>
        {failure && <p role="alert" className="text-[12px] text-hextech-red">{failure}</p>}
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="destructive" onClick={() => { void confirm() }} disabled={busy} data-testid="dismiss-moment-confirm">
            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {t('sessionsPage.dismiss.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
