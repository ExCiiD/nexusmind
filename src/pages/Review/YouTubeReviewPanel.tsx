import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Pencil, Send, Timer, Trash2, X } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceRail, GamePanel } from '@/components/ui/game-controls'
import { ClockField } from '@/components/ui/clock-field'
import type { TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer'
import { formatClock, youTubeEmbedSrc } from '@/lib/youtubeEmbed'
import { cn } from '@/lib/utils'
import '@/pages/Coaching/VodReviewSection.css'
import type { SharedReviewCoachNote } from '@/lib/sharedReviews'
import { CoachNoteTag } from '@/components/Share/coachNotes'

type NoteKind = 'note' | 'moment' | 'mistake'
const KINDS: NoteKind[] = ['note', 'moment', 'mistake']

const typingIn = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

interface Props {
  video: { id: string; start: number | null }
  notes: TimelineNote[]
  onChange: (notes: TimelineNote[]) => void
  /** The « Analyse » tab beside the notes: KPI scores and the summary (« Ressenti et analyse »). */
  analysis: ReactNode
  /** One line under the note box: what needs the local file, and the button to link one. */
  localOnly?: ReactNode
  /** 10/12: the coach's notes on this review once sent (read only, kept fresh by the caller). */
  coachNotes?: SharedReviewCoachNote[]
  className?: string
}

/**
 * 07/12 (user: « faire une review externe avec un lien URL YouTube »): the external review of a YouTube video.
 * The Revue's note tools, without a local file: the player (youtube-nocookie, src/hooks/useYouTubePlayer.ts) gives the
 * time — pausing or typing takes it, « N » notes now (the Revue's key) — a note is a note, a key moment or a mistake,
 * and clicking a time seeks the video. Notes are the review's timelineNotes (time « m:ss », videoTime in seconds).
 * 07/12 (audit v2: the page scrolled 112 to 429 px): it fills the page's height — the video takes what the note box
 * leaves, and the notes and the analysis are two tabs of the right panel, each scrolling inside.
 */
export function YouTubeReviewPanel({ video, notes, onChange, analysis, localOnly, coachNotes = [], className }: Props) {
  const { t } = useTranslation()
  const [time, setTime] = useState<number | null>(null)
  const [kind, setKind] = useState<NoteKind>('note')
  const [body, setBody] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const player = useYouTubePlayer((sec) => setTime(Math.floor(sec)))
  const src = useMemo(() => youTubeEmbedSrc(video.id, video.start, window.location.origin), [video.id, video.start])

  const noteNow = useCallback(() => {
    player.pause()
    setTime(Math.floor(player.now()))
    box.current?.focus()
  }, [player])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || typingIn(document.activeElement)) return
      e.preventDefault()
      noteNow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [noteNow])

  const add = () => {
    const text = body.trim()
    if (!text) return
    const sec = time ?? Math.floor(player.now())
    const note: TimelineNote = { time: formatClock(sec), note: text, videoTime: sec, ...(kind !== 'note' ? { kind } : {}) }
    onChange([...notes, note])
    setBody(''); setTime(null); setKind('note')
  }

  // The list in video order; each row keeps its index in `notes` for edit/delete.
  // 10/12: the coach's notes join the list in video order (c set), read only.
  const ordered = useMemo(() => [
    ...notes.map((n, i) => ({ n, i, c: null as SharedReviewCoachNote | null, at: n.videoTime ?? Infinity })),
    ...coachNotes.map((c) => ({ n: { time: formatClock(c.sec), note: c.note, videoTime: c.sec, ...(c.kind ? { kind: c.kind } : {}) } as TimelineNote, i: -1, c, at: c.sec })),
  ].sort((a, b) => a.at - b.at), [notes, coachNotes])
  const saveEdit = (i: number) => {
    const text = editText.trim()
    if (text) onChange(notes.map((n, j) => (j === i ? { ...n, note: text, auto: false } : n)))
    setEditing(null)
  }

  const kindLabel = (k: NoteKind) => t(`externalReview.youtube.kind.${k}`)

  return (
    <div className={cn('grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]', className)}>
      <div className="flex min-h-0 flex-col gap-3">
        {/* The video takes the height the note box leaves; YouTube letterboxes it inside its frame. */}
        <div className="relative min-h-[220px] flex-1 overflow-hidden rounded-lg border border-rule bg-black">
          <iframe
            ref={player.iframeRef}
            onLoad={player.onLoad}
            title={t('a11y.youtubePlayer')}
            src={src}
            className="absolute inset-0 h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>

        <GamePanel className="shrink-0" title={t('externalReview.youtube.addNote')} aside={<span className="text-[11px] text-ink-low">{t('externalReview.youtube.shortcutHint')}</span>}>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); add() }}>
            <div className="flex items-start gap-2">
              {time != null
                ? <ClockField chip value={time} onChange={setTime} label={t('externalReview.youtube.videoTime')} invalidText={t('externalReview.youtube.clockInvalid')} clearLabel={t('externalReview.youtube.clearTime')} />
                : <button type="button" className="gc-chip h-8" onClick={noteNow}><Timer className="h-3.5 w-3.5" aria-hidden />{t('externalReview.youtube.takeTime')}</button>}
              <Textarea
                ref={box}
                value={body}
                rows={1}
                maxLength={2000}
                onChange={(e) => {
                  // Starting a note takes the video's time (unless one is set already).
                  if (!body && e.target.value && time == null && player.ready) setTime(Math.floor(player.now()))
                  setBody(e.target.value)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add() } }}
                className="min-h-8 flex-1 resize-none border-rule-strong bg-ground/60 py-1.5 text-[13px]"
                placeholder={t('externalReview.youtube.notePlaceholder')}
                aria-label={t('externalReview.youtube.notePlaceholder')}
              />
              <button type="submit" className="vod-send" aria-label={t('externalReview.youtube.send')} title={t('externalReview.youtube.send')} disabled={!body.trim()}>
                <Send className="h-4 w-4" />
              </button>
            </div>
            <ChoiceRail size="sm" label={t('externalReview.youtube.kindLabel')} value={kind} onChange={setKind}
              options={KINDS.map((k) => ({ id: k, label: kindLabel(k) }))} />
          </form>
        </GamePanel>
        {localOnly && <div className="shrink-0">{localOnly}</div>}
      </div>

      {/* 10/12 (counter-audit N4: as a tab, the notes ran the full height with 3 notes): the notes take their height (up to
          half the column, then they scroll), the analysis — KPI and summary, real input room — takes the rest. */}
      <div className="flex min-h-0 flex-col gap-3">
      <GamePanel className="flex min-h-0 shrink-0 flex-col lg:max-h-[55%]" title={t('reviewForm.timeline.title')} aside={<span className="font-mono text-xs text-ink-low">{ordered.length}</span>}>
        <div className="min-h-0 overflow-y-auto pr-1">
          <div>
            {ordered.length === 0 ? (
              <p className="text-xs text-ink-low">{t('externalReview.youtube.noNotes')}</p>
            ) : (
              <ul className="space-y-1.5">
                {ordered.map(({ n, i, c }) => (
                  <li key={c ? c.id : i} data-coach={c ? '' : undefined} className={cn('flex items-start gap-2 rounded-md px-2 py-1.5 text-[13px] text-ink', c ? 'border-l-2 border-brand bg-brand/[0.06]' : 'bg-raised/40', n.kind === 'mistake' && 'ring-1 ring-inset ring-grave/40')}>
                    {n.videoTime != null
                      ? <button type="button" className="vod-time" onClick={() => player.seekTo(n.videoTime!)} title={t('externalReview.youtube.seekTo', { time: n.time })}>{n.time}</button>
                      : <span className="vod-time" data-static>{n.time || '—'}</span>}
                    {c ? (
                      <span className="min-w-0 flex-1 whitespace-pre-line break-words">
                        <CoachNoteTag authorId={c.authorId} />
                        {n.kind && <span className="gc-tag mr-1.5" data-kind={n.kind}>{kindLabel(n.kind)}</span>}
                        {n.note}
                      </span>
                    ) : editing === i ? (
                      <form className="flex min-w-0 flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); saveEdit(i) }}>
                        <input autoFocus value={editText} onChange={(e) => setEditText(e.target.value)} maxLength={2000} aria-label={t('externalReview.youtube.editNote')}
                          onKeyDown={(e) => { if (e.key === 'Escape') setEditing(null) }}
                          className="h-7 min-w-0 flex-1 rounded border border-rule-strong bg-ground/60 px-2 text-[13px] text-ink focus:border-brand focus:outline-none" />
                        <button type="submit" className="gc-icon-btn h-7 w-7" aria-label={t('externalReview.youtube.saveEdit')}><Check className="h-3.5 w-3.5" /></button>
                        <button type="button" className="gc-icon-btn h-7 w-7" aria-label={t('common.cancel')} onClick={() => setEditing(null)}><X className="h-3.5 w-3.5" /></button>
                      </form>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1">
                          {n.kind && <span className="gc-tag mr-1.5" data-kind={n.kind}>{kindLabel(n.kind)}</span>}
                          {n.note}
                        </span>
                        <button type="button" className="gc-icon-btn h-6 w-6" aria-label={`${t('externalReview.youtube.editNote')} · ${n.time}`} onClick={() => { setEditing(i); setEditText(n.note) }}><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" className="gc-icon-btn h-6 w-6" data-danger aria-label={`${t('common.delete')} · ${n.time}`} onClick={() => onChange(notes.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </GamePanel>
      <GamePanel className="flex min-h-[240px] flex-1 flex-col lg:min-h-0" title={t('externalReview.page.thoughts')}>
        {analysis}
      </GamePanel>
      </div>
    </div>
  )
}
