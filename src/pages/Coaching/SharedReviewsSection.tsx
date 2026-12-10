/**
 * Coaching › Review VOD › « Reviews des joueurs » (10/12/2026, DECISIONS 10/12 « Envoyer une review au coach », migration
 * 20261210214500_shared_reviews.sql): the reviews the players sent from their Partager menu. The staff sees every one
 * of the group, a player their own (and can take one back). The review plays in the embedded YouTube player
 * (youtube-nocookie, driven by postMessage: src/hooks/useYouTubePlayer.ts); its timeline notes seek it — the note being
 * played lights up — and « Ressenti et analyse » sits beside them. The list and the review fill the page (no page
 * scroll): each part scrolls inside.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Check, ClipboardCheck, Film, Gamepad2, Inbox, Loader2, Maximize2, Minimize2, Pencil, Send, Timer, Trash2, Undo2, X } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { ClockField } from '@/components/ui/clock-field'
import { ChoiceRail } from '@/components/ui/game-controls'
import { CoachNoteTag, useCoachNotes } from '@/components/Share/coachNotes'
import { GamePanel } from '@/components/ui/game-controls'
import { Button } from '@/components/ui/button'
import { ChampName } from '@/components/ChampName'
import { useToast } from '@/hooks/useToast'
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer'
import type { NameOf } from '@/hooks/useCollab'
import type { SharedReview, SharedReviewCoachNote } from '@/lib/sharedReviews'
import type { Task } from '@/lib/teamOps'
import { secLabel, shareErrorKey } from '@/lib/sharedReviewsCore'
import { youTubeEmbedSrc } from '@/lib/youtubeEmbed'
import { cn } from '@/lib/utils'
import './VodReviewSection.css'

interface Props { groupId: string; myUserId: string; isStaff: boolean; nameOf: NameOf }

export function SharedReviewsSection({ groupId, myUserId, isStaff, nameOf }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [items, setItems] = useState<SharedReview[] | null>(null)
  const [tasks, setTasks] = useState<Map<string, Task>>(new Map())
  const [unsharing, setUnsharing] = useState(false)
  const selectedParam = params.get('shared')

  const load = useCallback(async () => {
    try {
      const [list, taskList] = await Promise.all([
        window.api.sharedReviewsList(groupId),
        window.api.tasksList(groupId).catch(() => [] as Task[]),
      ])
      setItems(list)
      setTasks(new Map(taskList.map((x) => [x.id, x])))
    } catch {
      setItems([])
    }
  }, [groupId])
  useEffect(() => { setItems(null); void load() }, [load])

  const selected = useMemo(() => (items ?? []).find((r) => r.id === selectedParam) ?? (items ?? [])[0] ?? null, [items, selectedParam])
  // 10/12 (user: « le coach doit pouvoir passer en vue full review, le lecteur et les blocs de notes sont trop petits »):
  // ?full=1 opens the review over the whole window; Échap closes it.
  const full = params.get('full') === '1'
  const setFull = useCallback((on: boolean) => setParams((prev) => { const n = new URLSearchParams(prev); if (on) n.set('full', '1'); else n.delete('full'); return n }, { replace: true }), [setParams])
  const select = (id: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set('shared', id); return n }, { replace: true })

  const unshare = async (r: SharedReview) => {
    setUnsharing(true)
    try {
      await window.api.sharedReviewUnshare(r.id)
      toast({ title: t('shareCoach.unshared'), description: r.taskId ? t('shareCoach.unsharedTask') : undefined })
      await load()
    } catch (err) {
      toast({ title: t(shareErrorKey(err)), variant: 'destructive' })
    } finally {
      setUnsharing(false)
    }
  }

  const when = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })

  if (items === null) return <Loader2 className="h-6 w-6 animate-spin text-brand" aria-label={t('common.loading')} />
  if (items.length === 0) {
    return (
      <div className="grid flex-1 place-items-center rounded-lg border border-dashed border-rule px-6 py-10 text-center" data-testid="shared-reviews-empty">
        <div className="max-w-sm space-y-2">
          <Inbox className="mx-auto h-7 w-7 text-ink-low" aria-hidden />
          <p className="text-[14px] font-semibold text-ink-hi">{isStaff ? t('sharedReviews.emptyStaff') : t('sharedReviews.emptyPlayer')}</p>
          <p className="text-[12.5px] leading-snug text-ink-low">{t('sharedReviews.emptyHint')}</p>
        </div>
      </div>
    )
  }

  return (
    // Audit v2 I-10.13 (10/12: « Ressenti et analyse » empty over 250-420 px, and the list column with it): the reviews
    // are a strip above the review (one card each, scrolling sideways when there are many), the review takes the width.
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="shared-reviews">
      <div className="flex shrink-0 items-stretch gap-2" role="group" aria-label={t('sharedReviews.listTitle')}>
        <div className="flex shrink-0 flex-col justify-center pr-1">
          <span className="gc-block-title">{t('sharedReviews.listTitle')}</span>
          <span className="font-mono text-xs text-ink-low">{items.length}</span>
        </div>
        <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1" data-testid="shared-reviews-strip">
          {items.map((r) => {
            const active = r.id === selected?.id
            const task = r.taskId ? tasks.get(r.taskId) : null
            return (
              <li key={r.id} className="w-[232px] shrink-0">
                <button type="button" onClick={() => select(r.id)} aria-current={active || undefined}
                  className={cn('h-full w-full rounded-md border px-2.5 py-1.5 text-left transition-colors', active ? 'border-brand bg-brand/10' : 'border-rule bg-raised/40 hover:border-rule-strong')}>
                  <span className="flex items-center gap-1.5 text-[11.5px] text-ink-low">
                    {r.source === 'game' ? <Gamepad2 className="h-3 w-3 shrink-0" aria-hidden /> : <Film className="h-3 w-3 shrink-0" aria-hidden />}
                    <span className="min-w-0 flex-1 truncate">{isStaff ? nameOf(r.senderId) : t(`sharedReviews.source.${r.source}`)}</span>
                    {r.taskId && <span title={task ? task.title : t('sharedReviews.taskDone')}><ClipboardCheck className="h-3 w-3 shrink-0 text-win" aria-label={task ? task.title : t('sharedReviews.taskDone')} /></span>}
                    <span className="shrink-0 tabular-nums">{when(r.updatedAt)}</span>
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] font-semibold text-ink-hi">{r.title}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>

      {selected && (
        <SharedReviewViewer key={selected.id} review={selected} task={selected.taskId ? tasks.get(selected.taskId) ?? null : null}
          senderName={nameOf(selected.senderId)} mine={selected.senderId === myUserId} onUnshare={() => unshare(selected)} unsharing={unsharing}
          full={full} onFull={setFull} canAnnotate={isStaff} myUserId={myUserId} />
      )}
    </div>
  )
}

type NoteKind = 'note' | 'moment' | 'mistake'
const KINDS: NoteKind[] = ['note', 'moment', 'mistake']
/** One row of the timeline: the player's note or a coach note. */
/** time: the video clock (every row on one clock, in order); label: the player's own label when it differs (a game clock). */
interface Row { key: string; sec: number | null; time: string; label: string | null; note: string; kind: 'moment' | 'mistake' | null; coach: SharedReviewCoachNote | null }

const typingIn = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

function SharedReviewViewer({ review, task, senderName, mine, onUnshare, unsharing, full, onFull, canAnnotate, myUserId }: {
  review: SharedReview; task: Task | null; senderName: string; mine: boolean; onUnshare: () => void; unsharing: boolean
  full: boolean; onFull: (on: boolean) => void; canAnnotate: boolean; myUserId: string
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  // 10/12: the coach's own notes. Pausing takes the video's time for the next one, like the player's review.
  const [time, setTime] = useState<number | null>(null)
  const player = useYouTubePlayer((sec) => { if (canAnnotate) setTime(Math.floor(sec)) })
  const ids = useMemo(() => [review.id], [review.id])
  const { notes: coachNotes, reload: reloadCoach } = useCoachNotes(ids)
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<NoteKind>('note')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const rows = useMemo<Row[]>(() => [
    ...review.notes.map((n, i) => {
      const time = n.sec != null ? secLabel(n.sec) : n.time
      return { key: `p${i}`, sec: n.sec ?? null, time, label: n.time && n.time !== time ? n.time : null, note: n.note, kind: n.kind ?? null, coach: null }
    }),
    ...coachNotes.map((c) => ({ key: c.id, sec: c.sec, time: secLabel(c.sec), label: null, note: c.note, kind: c.kind, coach: c })),
  ].map((r, i) => ({ r, i })).sort((a, b) => (a.r.sec ?? Infinity) - (b.r.sec ?? Infinity) || a.i - b.i).map((x) => x.r), [review.notes, coachNotes])
  const noteNow = useCallback(() => { player.pause(); setTime(Math.floor(player.now())) }, [player])
  useEffect(() => {
    if (!canAnnotate) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || typingIn(document.activeElement)) return
      e.preventDefault(); noteNow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canAnnotate, noteNow])
  const addNote = async () => {
    const text = body.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      await window.api.sharedReviewNoteAdd(review.id, { sec: time ?? Math.floor(player.now()), kind: kind === 'note' ? null : kind, note: text })
      setBody(''); setTime(null); setKind('note')
      await reloadCoach()
    } catch (err) {
      toast({ title: t(shareErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  const saveEdit = async (c: SharedReviewCoachNote) => {
    const text = editText.trim()
    setEditing(null)
    if (!text || text === c.note) return
    try { await window.api.sharedReviewNoteUpdate(c.id, { sec: c.sec, kind: c.kind, note: text }); await reloadCoach() }
    catch (err) { toast({ title: t(shareErrorKey(err)), variant: 'destructive' }) }
  }
  const removeNote = async (c: SharedReviewCoachNote) => {
    try { await window.api.sharedReviewNoteDelete(c.id); await reloadCoach() }
    catch (err) { toast({ title: t(shareErrorKey(err)), variant: 'destructive' }) }
  }
  const src = useMemo(() => youTubeEmbedSrc(review.youtubeVideoId, review.videoStart, window.location.origin), [review.youtubeVideoId, review.videoStart])
  // Cyber SR1: meta is free text from the sender: shown as text only. The champion icon is drawn only for a plain
  // Data Dragon id (letters and digits); anything else stays text.
  const m = review.meta
  const champId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9]{2,24}$/.test(v) ? v : null)
  // The note being played: the last one whose second is passed (only while the video has started).
  const playing = useMemo(() => {
    if (!player.ready || player.time <= 0) return -1
    let idx = -1
    rows.forEach((n, i) => { if (n.sec != null && n.sec <= player.time + 0.5) idx = i })
    return idx
  }, [player.ready, player.time, rows])
  const facts = [
    m?.role ?? null,
    m && m.kills != null && m.deaths != null && m.assists != null ? `${m.kills}/${m.deaths}/${m.assists}` : null,
    m?.durationSec ? secLabel(m.durationSec) : null,
  ].filter(Boolean).join(' · ')
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onFull(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full, onFull])

  return (
    // Full review: the same element, fixed over the whole window (the iframe is not moved, the video keeps playing).
    <div className={cn('flex min-h-0 min-w-0 flex-1 flex-col gap-3', full && 'fixed inset-0 z-[60] bg-ground p-4')} data-testid="shared-review-viewer"
      role={full ? 'dialog' : undefined} aria-modal={full || undefined} aria-label={full ? review.title : undefined}>
      {/* Row 1: the title and the actions; row 2 (wraps): who, when, the game, the task it answers. */}
      <header className="flex shrink-0 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate font-condensed text-[20px] font-bold leading-tight text-ink-hi">{review.title}</h3>
          <Button variant={full ? 'outline' : 'ghost'} size="sm" onClick={() => onFull(!full)} className="h-8 shrink-0 gap-1.5" data-testid="shared-review-full">
            {full ? <Minimize2 className="h-3.5 w-3.5" aria-hidden /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden />}
            {full ? t('sharedReviews.exitFull') : t('sharedReviews.full')}
          </Button>
          {mine && !full && (
            <Button variant="ghost" size="sm" onClick={onUnshare} disabled={unsharing} className="h-8 shrink-0 gap-1.5 text-ink-low hover:text-fatale">
              {unsharing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Undo2 className="h-3.5 w-3.5" aria-hidden />}
              {t('shareCoach.unshare')}
            </Button>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-low">
          <span>{t('sharedReviews.sentBy', { name: senderName, date: new Date(review.updatedAt).toLocaleString(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })}</span>
          <span className="rounded-full bg-raised px-2 py-px text-[11px] text-ink">{t(`sharedReviews.source.${review.source}`)}</span>
          {m?.champion && (
            <span className="inline-flex items-center gap-1 text-ink">
              {champId(m.champion) ? <ChampName id={champId(m.champion)} size={16} /> : <span>{String(m.champion)}</span>}
              {m.opponentChampion && <><span className="text-ink-low">vs</span>{champId(m.opponentChampion) ? <ChampName id={champId(m.opponentChampion)} size={16} /> : <span>{String(m.opponentChampion)}</span>}</>}
            </span>
          )}
          {m?.win != null && <span className={cn('font-semibold', m.win ? 'text-win' : 'text-fatale')}>{m.win ? t('review.victory') : t('review.defeat')}</span>}
          {facts && <span>{facts}</span>}
          {review.taskId && (
            <span className="inline-flex min-w-0 max-w-[320px] items-center gap-1.5 rounded-full border border-win/50 px-2 py-px text-[11.5px] text-ink" title={task?.title}>
              <ClipboardCheck className="h-3.5 w-3.5 shrink-0 text-win" aria-hidden />
              <span className="truncate">{task ? t('sharedReviews.answersTask', { title: task.title }) : t('sharedReviews.taskDone')}</span>
            </span>
          )}
        </p>
      </header>

      {/* ≥ xl: the video beside the notes; below, the video on top and the notes under it. Full review: the video takes the
          window, the notes and « Ressenti et analyse » a column beside it, at every width. */}
      <div className={cn('grid min-h-0 flex-1 gap-3', full
        ? 'grid-cols-[minmax(0,1fr)_minmax(300px,30%)] grid-rows-1'
        : 'grid-rows-[minmax(200px,1fr)_minmax(150px,38%)] xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)] xl:grid-rows-1')}>
        <div className="flex min-h-0 flex-col gap-3">
        <div className="relative min-h-[200px] flex-1 overflow-hidden rounded-lg border border-rule bg-black">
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
          {/* The coach's note box under the video (like « Prendre une note » of the player's review): the time (pausing or
              typing takes it, « N » notes now), the text, its kind. Below xl outside the full review, the « Note » button of
              the notes opens the full review instead (no room for both). */}
          {canAnnotate && (
            <form className={cn('gc-block shrink-0', !full && 'hidden xl:block')} onSubmit={(e) => { e.preventDefault(); void addNote() }} data-testid="coach-note-form">
              <div className="flex items-start gap-2">
                {time != null
                  ? <ClockField chip value={time} onChange={setTime} label={t('externalReview.youtube.videoTime')} invalidText={t('externalReview.youtube.clockInvalid')} clearLabel={t('externalReview.youtube.clearTime')} />
                  : <button type="button" className="gc-chip h-8 shrink-0" onClick={noteNow} title={t('externalReview.youtube.shortcutHint')}><Timer className="h-3.5 w-3.5" aria-hidden />{t('externalReview.youtube.takeTime')}</button>}
                <Textarea value={body} rows={1} maxLength={2000}
                  onChange={(e) => {
                    if (!body && e.target.value && time == null && player.ready) setTime(Math.floor(player.now()))
                    setBody(e.target.value)
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void addNote() } }}
                  className="min-h-8 min-w-0 flex-1 resize-none border-rule-strong bg-ground/60 py-1.5 text-[13px]"
                  placeholder={t('coachNotes.placeholder')} aria-label={t('coachNotes.placeholder')} />
                <button type="submit" className="vod-send shrink-0" aria-label={t('coachNotes.add')} title={t('coachNotes.add')} disabled={!body.trim() || busy}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </button>
              </div>
              <ChoiceRail size="sm" className="mt-2" label={t('externalReview.youtube.kindLabel')} value={kind} onChange={setKind}
                options={KINDS.map((k) => ({ id: k, label: t(`externalReview.youtube.kind.${k}`) }))} />
            </form>
          )}
        </div>

        <div className={cn('flex min-h-0 flex-col gap-3', !full && 'max-xl:grid max-xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]')}>
        <GamePanel className="flex min-h-0 flex-1 flex-col" title={t('reviewForm.timeline.title')} aside={(
          <span className="flex items-center gap-2">
            {canAnnotate && !full && (
              <span className="xl:hidden">
                <button type="button" className="gc-chip h-7" onClick={() => onFull(true)} data-testid="coach-note-open-full">
                  <Pencil className="h-3.5 w-3.5" aria-hidden />{t('coachNotes.annotate')}
                </button>
              </span>
            )}
            <span className="font-mono text-xs text-ink-low">{rows.length}</span>
          </span>
        )}>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {rows.length === 0 ? (
              <p className="text-xs text-ink-low">{t('sharedReviews.noNotes')}</p>
            ) : (
              <ul className="space-y-1.5" data-testid="shared-review-notes">
                {rows.map((n, i) => (
                  <li key={n.key} data-coach={n.coach ? '' : undefined} className={cn('flex items-start gap-2 rounded-md px-2 py-1.5 text-ink transition-colors', full ? 'text-[14px] leading-snug' : 'text-[13px]',
                    n.coach && 'border-l-2 border-brand',
                    i === playing ? 'bg-brand/12 ring-1 ring-inset ring-brand/50' : n.coach ? 'bg-brand/[0.06]' : 'bg-raised/40', n.kind === 'mistake' && i !== playing && 'ring-1 ring-inset ring-grave/40')}>
                    {n.sec != null
                      ? <button type="button" className="vod-time" onClick={() => { player.seekTo(n.sec!); player.play() }} title={n.label ? t('coachNotes.gameClock', { time: n.label }) : t('externalReview.youtube.seekTo', { time: n.time })}>{n.time}</button>
                      : <span className="vod-time" data-static>{n.time || '—'}</span>}
                    {n.coach && editing === n.coach.id ? (
                      <form className="flex min-w-0 flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); void saveEdit(n.coach!) }}>
                        <input autoFocus value={editText} onChange={(e) => setEditText(e.target.value)} maxLength={2000} aria-label={t('externalReview.youtube.editNote')}
                          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEditing(null) } }}
                          className="h-7 min-w-0 flex-1 rounded border border-rule-strong bg-ground/60 px-2 text-[13px] text-ink focus:border-brand focus:outline-none" />
                        <button type="submit" className="gc-icon-btn h-7 w-7" aria-label={t('externalReview.youtube.saveEdit')}><Check className="h-3.5 w-3.5" /></button>
                        <button type="button" className="gc-icon-btn h-7 w-7" aria-label={t('common.cancel')} onClick={() => setEditing(null)}><X className="h-3.5 w-3.5" /></button>
                      </form>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 whitespace-pre-line break-words">
                          {n.coach && <CoachNoteTag authorId={n.coach.authorId} />}
                          {n.kind && <span className="gc-tag mr-1.5" data-kind={n.kind}>{t(`externalReview.youtube.kind.${n.kind}`)}</span>}
                          {n.note}
                        </span>
                        {n.coach && n.coach.authorId === myUserId && (
                          <>
                            <button type="button" className="gc-icon-btn h-6 w-6" aria-label={`${t('externalReview.youtube.editNote')} · ${n.time}`} onClick={() => { setEditing(n.coach!.id); setEditText(n.coach!.note) }}><Pencil className="h-3.5 w-3.5" /></button>
                            <button type="button" className="gc-icon-btn h-6 w-6" data-danger aria-label={`${t('common.delete')} · ${n.time}`} onClick={() => void removeNote(n.coach!)}><Trash2 className="h-3.5 w-3.5" /></button>
                          </>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </GamePanel>
        {/* « Ressenti et analyse » takes its text's height (I-10.13), up to 42 % of the column, then scrolls. */}
        <GamePanel className="flex min-h-0 shrink-0 flex-col xl:max-h-[42%]" title={t('externalReview.page.thoughts')}>
          <div className="min-h-0 overflow-y-auto pr-1">
            {review.analysis.trim()
              ? <p className={cn('whitespace-pre-line break-words leading-relaxed text-ink', full ? 'text-[14px]' : 'text-[13px]')} data-testid="shared-review-analysis">{review.analysis}</p>
              : <p className="text-xs text-ink-low">{t('sharedReviews.noAnalysis')}</p>}
          </div>
        </GamePanel>
        </div>
      </div>
    </div>
  )
}
