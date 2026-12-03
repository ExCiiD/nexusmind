import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, RotateCw, Trash2 } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey } from '@/lib/collab'
import { cn } from '@/lib/utils'

/*
 * 02/12/2026 (« il faut pouvoir supprimer les notes et transcriptions… la transcription ancienne version de la G1 du
 * scrim, je ne veux pas la garder »): the actions under a team review's transcript, for the session's staff (the same
 * people the review row's RLS lets write): « Retranscrire » (desktop, the recording on this PC: the old transcript is
 * cleared and the new pipeline runs) and « Supprimer ». Both ask first and say it cannot be undone.
 */

/** A small text action, the size of the surrounding meta text. */
function Action({ onClick, disabled, children, danger }: { onClick: () => void; disabled?: boolean; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn('inline-flex items-center gap-1 text-[11.5px] font-medium underline-offset-2 hover:underline disabled:opacity-50',
        danger ? 'text-ink-low hover:text-fatale' : 'text-ink-low hover:text-ink-hi')}
    >
      {children}
    </button>
  )
}

export function TranscriptActions({ review, canManage, onChanged, className }: {
  review: { id: string; transcript: string | null; recordingLocalPath: string | null }
  canManage: boolean
  /** The new transcript (null: deleted), after the cloud row changed. */
  onChanged: (transcript: string | null) => void
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [confirm, setConfirm] = useState<'delete' | 'redo' | null>(null)
  const [busy, setBusy] = useState<'delete' | 'redo' | null>(null)
  const [pct, setPct] = useState<number | null>(null)
  useEffect(() => {
    if (busy !== 'redo') return
    return window.api.onTranscriptionProgress?.((p) => setPct(p.phase === 'transcribe' ? Math.round((p.done / Math.max(1, p.total)) * 100) : null))
  }, [busy])
  if (!canManage) return null
  // Only on the desktop that has the recording (the cloud keeps a file name; it is resolved when the file is here).
  const canRedo = !!window.api.retranscribeTeamReview && !!review.recordingLocalPath && /[\\/]/.test(review.recordingLocalPath)

  const fail = (err: unknown) => {
    const msg = (err as Error)?.message ?? ''
    toast({
      title: /RECORDING_NOT_ON_THIS_PC/.test(msg) ? t('teamSession.review.notOnThisPc') : t(collabErrorKey(err)),
      description: /RECORDING_NOT_ON_THIS_PC/.test(msg) ? undefined : msg.slice(0, 200),
      variant: 'destructive',
    })
  }
  const doDelete = async () => {
    setBusy('delete')
    try {
      await window.api.teamSessionReviewUpdate(review.id, { transcript: null })
      onChanged(null)
      toast({ title: t('teamSession.review.transcriptDeleted') })
    } catch (err) { fail(err) } finally { setBusy(null) }
  }
  const doRedo = async () => {
    if (!review.recordingLocalPath) return
    setBusy('redo')
    onChanged(null)
    try {
      // Desktop only (the button is not shown on the web).
      const res = await window.api.retranscribeTeamReview?.(review.id, review.recordingLocalPath, i18n.language.slice(0, 2))
      if (!res) return
      onChanged(res.text)
      toast({ title: t('teamSession.review.transcribed'), variant: 'gold' })
    } catch (err) { fail(err) } finally { setBusy(null); setPct(null) }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      {busy === 'redo' ? (
        <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink-low" role="status">
          <Loader2 className="h-3 w-3 animate-spin" />{pct != null ? t('teamSession.review.transcribingProgress', { pct }) : t('teamSession.review.transcribing')}
        </span>
      ) : (
        <>
          {canRedo && <Action onClick={() => setConfirm('redo')} disabled={!!busy}><RotateCw className="h-3 w-3" />{t('teamSession.review.retranscribe')}</Action>}
          {review.transcript && (
            <Action danger onClick={() => setConfirm('delete')} disabled={!!busy}>
              {busy === 'delete' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}{t('teamSession.review.deleteTranscript')}
            </Action>
          )}
        </>
      )}
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => { if (!o) setConfirm(null) }}
        title={t('teamSession.review.deleteTranscriptTitle')}
        description={t('teamSession.review.deleteTranscriptDesc')}
        onConfirm={() => { setConfirm(null); void doDelete() }}
      />
      <ConfirmDialog
        open={confirm === 'redo'}
        onOpenChange={(o) => { if (!o) setConfirm(null) }}
        title={t('teamSession.review.retranscribeTitle')}
        description={t('teamSession.review.retranscribeDesc')}
        confirmLabel={t('teamSession.review.retranscribe')}
        onConfirm={() => { setConfirm(null); void doRedo() }}
      />
    </div>
  )
}

/** A trash icon that deletes one note after a confirmation saying what goes and that it cannot be undone. */
export function DeleteNoteButton({ what, onDelete, description, className }: {
  what: string
  onDelete: () => Promise<void>
  /** What deleting means for this note (default: my own note, local and in my online copy). */
  description?: string
  className?: string
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={t('notesDelete.aria', { what })}
        title={t('notesDelete.aria', { what })}
        disabled={busy}
        onClick={(e) => { e.stopPropagation(); setOpen(true) }}
        className={cn('inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-low hover:bg-[color-mix(in_srgb,var(--fatale)_12%,transparent)] hover:text-fatale disabled:opacity-50', className)}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('notesDelete.title', { what })}
        description={description ?? t('notesDelete.desc')}
        onConfirm={() => {
          setOpen(false)
          setBusy(true)
          onDelete()
            .then(() => toast({ title: t('notesDelete.done') }))
            .catch((err) => toast({ title: t(collabErrorKey(err)), description: (err as Error)?.message?.slice(0, 200), variant: 'destructive' }))
            .finally(() => setBusy(false))
        }}
      />
    </>
  )
}
