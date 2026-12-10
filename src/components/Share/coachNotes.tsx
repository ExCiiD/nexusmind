/**
 * 10/12 (user: « le coach quand il reçoit et regarde la review doit pouvoir y ajouter ses propres notes. la review se
 * mettra à jour toute seule sur l'app de celui qui a envoyé la review au coach »): the coach notes of shared reviews
 * (migration 20261210214500, public.shared_review_notes). Each coach note inserts a notification for the sender, and
 * the notifications table is on the user's Realtime channel: the screens below reload on it (~1 s), else every 2 min.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Film, GraduationCap } from 'lucide-react'
import { secLabel } from '@/lib/sharedReviewsCore'
import { cn } from '@/lib/utils'
import '@/pages/Coaching/VodReviewSection.css'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useCollab } from '@/hooks/useCollab'
import type { SharedReviewCoachNote, SharedReviewSource } from '@/lib/sharedReviews'

/** The coach notes of these shared reviews, kept fresh. `reload` after one's own write. */
export function useCoachNotes(reviewIds: readonly string[]): { notes: SharedReviewCoachNote[]; reload: () => Promise<void> } {
  const key = [...reviewIds].sort().join(',')
  const [notes, setNotes] = useState<SharedReviewCoachNote[]>([])
  const reload = useCallback(async () => {
    if (!key || !window.api.sharedReviewNotes) { setNotes([]); return }
    try { setNotes(await window.api.sharedReviewNotes(key.split(','))) } catch { /* keep what is shown */ }
  }, [key])
  useEffect(() => { void reload() }, [reload])
  useSharedDataRefresh(['notifications', 'coaching'], reload, { enabled: !!key })
  return { notes, reload }
}

/** The sender's side: the coach notes of my sends of one local review (any group). */
export function useMyCoachNotes(source: SharedReviewSource, localRef: string | null | undefined) {
  const [ids, setIds] = useState<string[]>([])
  const loadIds = useCallback(async () => {
    if (!localRef || !window.api.sharedReviewsMine) return
    try { setIds((await window.api.sharedReviewsMine(source, localRef)).map((r) => r.id)) } catch { /* none */ }
  }, [source, localRef])
  useEffect(() => { void loadIds() }, [loadIds])
  // A review sent or taken back from this screen, or by the coach's first note: the list of my sends changes too.
  useSharedDataRefresh(['notifications'], loadIds, { enabled: !!localRef })
  const { notes } = useCoachNotes(ids)
  return { notes, sharedIds: ids }
}

/** « Coach · Vexa »: whose note it is. */
export function CoachNoteTag({ authorId }: { authorId: string }) {
  const { t } = useTranslation()
  const { nameOf } = useCollab()
  const name = useMemo(() => nameOf(authorId), [nameOf, authorId])
  return (
    <span className="mr-1.5 inline-flex items-center gap-1 rounded bg-brand/15 px-1.5 py-px align-[1px] text-[10.5px] font-semibold text-brand" data-testid="coach-note-tag">
      <GraduationCap className="h-3 w-3" aria-hidden />{t('coachNotes.tag', { name })}
    </span>
  )
}

/**
 * The sender's card where the review is played from the local recording (a game's Review, an external review of a
 * file): the coach's notes in video order, and a link to watch them with the YouTube video
 * (Coaching › Review VOD › Reviews des joueurs, full review). Nothing when there are none.
 */
export function CoachNotesCard({ source, localRef, className }: { source: SharedReviewSource; localRef: string | null | undefined; className?: string }) {
  const { t } = useTranslation()
  const { notes, sharedIds } = useMyCoachNotes(source, localRef)
  if (notes.length === 0) return null
  const target = notes[0]?.reviewId ?? sharedIds[0]
  return (
    <section className={cn('gc-block', className)} aria-label={t('coachNotes.cardTitle')} data-testid="coach-notes-card">
      <div className="mb-2 flex items-center gap-2">
        <GraduationCap className="h-4 w-4 text-brand" aria-hidden />
        <h4 className="gc-block-title">{t('coachNotes.cardTitle')}</h4>
        <span className="font-mono text-xs text-ink-low">{notes.length}</span>
        <Link to={`/coaching?tab=vod&vodView=shared&shared=${target}&full=1`} className="ml-auto inline-flex items-center gap-1 text-[12px] font-semibold text-link hover:underline">
          <Film className="h-3.5 w-3.5" aria-hidden />{t('coachNotes.watch')}
        </Link>
      </div>
      <ul className="max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
        {notes.map((n) => (
          <li key={n.id} className="flex items-start gap-2 rounded-md border-l-2 border-brand bg-brand/[0.06] px-2 py-1.5 text-[13px] text-ink">
            <span className="vod-time" data-static>{secLabel(n.sec)}</span>
            <span className="min-w-0 flex-1 whitespace-pre-line break-words">
              <CoachNoteTag authorId={n.authorId} />
              {n.kind && <span className="gc-tag mr-1.5" data-kind={n.kind}>{t(`externalReview.youtube.kind.${n.kind}`)}</span>}
              {n.note}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
