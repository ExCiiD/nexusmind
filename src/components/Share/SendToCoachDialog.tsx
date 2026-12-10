/**
 * « Envoyer au coach » (10/12/2026, DECISIONS 10/12 « Envoyer une review au coach », migration
 * 20261210214500_shared_reviews.sql), from the Partager menu of an external review or of a game's Review.
 * The player either completes one of their open tasks with the review, or sends it directly; the coach sees it in
 * Coaching › Review VOD › Reviews des joueurs, with the YouTube player, the notes that seek it and « Ressenti et
 * analyse ». A game's recording never leaves the PC: its YouTube link stands in for it (unlisted is fine).
 * Sending the same review again updates it; « Retirer l'envoi » takes it back (its task opens again).
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckCircle2, ClipboardCheck, Loader2, Send, Undo2, Video, XCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ChoiceRail } from '@/components/ui/game-controls'
import { useCollab } from '@/hooks/useCollab'
import { useToast } from '@/hooks/useToast'
import { playsInGroup } from '@/lib/permissions'
import type { Task } from '@/lib/teamOps'
import type { TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import type { SharedReview, SharedReviewMeta, SharedReviewSource } from '@/lib/sharedReviews'
import { SHARED_ANALYSIS_MAX, SHARED_TITLE_MAX, isReviewTask, shareErrorKey, toSharedNotes, youtubeVideoOf } from '@/lib/sharedReviewsCore'
import { cn } from '@/lib/utils'

/** What a review page hands the menu. */
export interface SendToCoachSource {
  source: SharedReviewSource
  /** The external review's id, or the game's id. */
  localRef: string
  title: string
  /** The review's YouTube link (external) or the recording's, when it was uploaded (game); else the player gives one. */
  youtubeUrl: string | null
  notes: TimelineNote[]
  analysis: string
  matchId: string | null
  meta: SharedReviewMeta | null
  /** A game's review: the recording's start offset (video second = game second − offset) for notes without video time. */
  gameOffsetSec?: number | null
}

type Dest = 'task' | 'direct'
type Sent = Pick<SharedReview, 'id' | 'groupId' | 'taskId' | 'updatedAt'>

export function SendToCoachDialog({ open, onOpenChange, src }: { open: boolean; onOpenChange: (v: boolean) => void; src: SendToCoachSource }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const { groups, myUserId, nameOf } = useCollab()
  const myGroups = useMemo(() => groups.filter((g) => playsInGroup({ role: g.myRole, alsoPlays: g.myAlsoPlays })), [groups])
  const [groupId, setGroupId] = useState('')
  const [url, setUrl] = useState(src.youtubeUrl ?? '')
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [dest, setDest] = useState<Dest>('direct')
  const [taskId, setTaskId] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent[]>([])
  const [busy, setBusy] = useState<'send' | 'unshare' | null>(null)

  useEffect(() => { if (open) setUrl(src.youtubeUrl ?? '') }, [open, src.youtubeUrl])
  useEffect(() => { if (!myGroups.some((g) => g.id === groupId) && myGroups[0]) setGroupId(myGroups[0].id) }, [myGroups, groupId])

  // My open review tasks of the group (audit v2: not every open task; a review request is the coach's own task).
  useEffect(() => {
    if (!open || !groupId) return
    let alive = true
    setTasks(null)
    window.api.tasksList(groupId)
      .then((list) => { if (alive) setTasks(list.filter((x) => x.status === 'open' && x.assigneeId === myUserId && isReviewTask(x))) })
      .catch(() => { if (alive) setTasks([]) })
    return () => { alive = false }
  }, [open, groupId, myUserId])
  useEffect(() => {
    if (!tasks) return
    if (taskId && !tasks.some((x) => x.id === taskId)) setTaskId(null)
    if (tasks.length === 0 && dest === 'task') setDest('direct')
  }, [tasks, taskId, dest])

  useEffect(() => {
    if (!open) return
    let alive = true
    window.api.sharedReviewsMine(src.source, src.localRef).then((r) => { if (alive) setSent(r) }).catch(() => { if (alive) setSent([]) })
    return () => { alive = false }
  }, [open, src.source, src.localRef])

  const video = youtubeVideoOf(url)
  const urlTyped = url.trim().length > 0
  const notes = useMemo(() => toSharedNotes(src.notes, { gameOffsetSec: src.source === 'game' ? src.gameOffsetSec : null }), [src.notes, src.source, src.gameOffsetSec])
  const already = sent.find((s) => s.groupId === groupId) ?? null
  const groupName = myGroups.find((g) => g.id === groupId)?.name ?? ''
  const canSend = !!groupId && !!video && (dest === 'direct' || !!taskId) && busy === null
  const fmtDue = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })

  const send = async () => {
    if (!canSend || !video) return
    setBusy('send')
    try {
      const r = await window.api.sharedReviewSend({
        groupId, taskId: dest === 'task' ? taskId : null, source: src.source, localRef: src.localRef,
        title: src.title.trim().slice(0, SHARED_TITLE_MAX) || t('shareCoach.untitled'),
        youtubeVideoId: video.id, videoStart: video.start, notes, analysis: src.analysis.slice(0, SHARED_ANALYSIS_MAX),
        matchId: src.matchId, meta: src.meta,
      })
      toast({
        title: r.taskDone ? t('shareCoach.sentTask') : r.created ? t('shareCoach.sent') : t('shareCoach.updated'),
        description: t('shareCoach.sentDesc', { group: groupName }),
        variant: 'gold',
      })
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(shareErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const unshare = async () => {
    if (!already) return
    setBusy('unshare')
    try {
      await window.api.sharedReviewUnshare(already.id)
      setSent((s) => s.filter((x) => x.id !== already.id))
      toast({ title: t('shareCoach.unshared'), description: already.taskId ? t('shareCoach.unsharedTask') : undefined })
    } catch (err) {
      toast({ title: t(shareErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  const option = (id: Dest, icon: React.ReactNode, title: string, desc: string, disabled = false) => (
    <button
      type="button"
      role="radio"
      aria-checked={dest === id}
      disabled={disabled}
      onClick={() => setDest(id)}
      data-testid={`share-coach-dest-${id}`}
      className={cn(
        'flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        dest === id ? 'border-brand bg-brand/10' : 'border-rule hover:border-rule-strong hover:bg-raised/60',
      )}
    >
      <span className={cn('mt-0.5 shrink-0', dest === id ? 'text-brand' : 'text-ink-low')} aria-hidden>{icon}</span>
      <span className="min-w-0">
        <span className="block text-[13px] font-semibold text-ink-hi">{title}</span>
        <span className="block text-[11.5px] leading-snug text-ink-low">{desc}</span>
      </span>
    </button>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px]" data-testid="share-coach-dialog">
        <DialogHeader>
          <DialogTitle>{t('shareCoach.title')}</DialogTitle>
          <DialogDescription>{t('shareCoach.desc')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {myGroups.length > 1 && (
            <ChoiceRail size="sm" label={t('shareCoach.group')} value={groupId} onChange={setGroupId}
              options={myGroups.map((g) => ({ id: g.id, label: g.name }))} />
          )}

          {/* The video: the external review's own, or the game's on YouTube (the recording stays on this PC). */}
          {src.source === 'external' && src.youtubeUrl && video ? (
            <div className="flex items-center gap-2 rounded-lg border border-rule bg-raised/40 px-3 py-2 text-[12.5px] text-ink">
              <Video className="h-4 w-4 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{t('shareCoach.videoOfReview')} <span className="font-mono text-ink-low">youtu.be/{video.id}</span></span>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="share-coach-url" className="block text-[13px] font-semibold text-ink-hi">{t('shareCoach.urlLabel')}</label>
              <p className="text-[11.5px] leading-snug text-ink-low">{src.source === 'game' ? t('shareCoach.urlHintGame') : t('shareCoach.urlHintExternal')}</p>
              <div className="relative">
                <Input id="share-coach-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtu.be/…" maxLength={300}
                  aria-invalid={urlTyped && !video} className={cn('pr-9', urlTyped && !video && 'border-fatale/70')} spellCheck={false} />
                {urlTyped && (video
                  ? <CheckCircle2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-win" aria-label={t('shareCoach.urlOk')} />
                  : <XCircle className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-fatale" aria-hidden />)}
              </div>
              {urlTyped && !video && <p className="text-[11.5px] text-fatale" role="alert">{t('shareCoach.urlBad')}</p>}
            </div>
          )}

          {/* Cyber SR3: the video's privacy is its link. */}
          <p className="-mt-2 text-[11.5px] leading-snug text-ink-low" data-testid="share-coach-unlisted">{t('shareCoach.unlistedNote')}</p>

          <div className="space-y-2">
            <div role="radiogroup" aria-label={t('shareCoach.destLabel')} className="flex flex-col gap-2 sm:flex-row">
              {option('task', <ClipboardCheck className="h-4 w-4" />, t('shareCoach.destTask'),
                tasks === null ? t('shareCoach.loadingTasks') : tasks.length === 0 ? t('shareCoach.noTasks') : t('shareCoach.destTaskDesc', { count: tasks.length }),
                !tasks || tasks.length === 0)}
              {option('direct', <Send className="h-4 w-4" />, t('shareCoach.destDirect'), t('shareCoach.destDirectDesc'))}
            </div>
            {dest === 'task' && tasks && tasks.length > 0 && (
              <ul role="radiogroup" aria-label={t('shareCoach.taskPicker')} className="max-h-[188px] space-y-1 overflow-y-auto rounded-lg border border-rule p-1" data-testid="share-coach-tasks">
                {tasks.map((x) => (
                  <li key={x.id}>
                    <button type="button" role="radio" aria-checked={taskId === x.id} onClick={() => setTaskId(x.id)}
                      className={cn('flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors', taskId === x.id ? 'bg-brand/12 ring-1 ring-inset ring-brand/60' : 'hover:bg-raised')}>
                      <span className={cn('grid h-4 w-4 shrink-0 place-items-center rounded-full border', taskId === x.id ? 'border-brand' : 'border-rule-strong')} aria-hidden>
                        {taskId === x.id && <span className="h-2 w-2 rounded-full bg-brand" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-ink-hi">{x.title}</span>
                        {x.createdBy && <span className="block truncate text-[11px] text-ink-low">{t('shareCoach.taskFrom', { name: nameOf(x.createdBy) })}</span>}
                      </span>
                      {x.dueDate && <span className="shrink-0 rounded-full border border-rule px-2 py-0.5 text-[11px] tabular-nums text-ink">{fmtDue(x.dueDate)}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* What leaves: the video's id, the notes, the text. Never the recording. */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-low">
            <span>{t('shareCoach.contains')}</span>
            <span className="rounded-full bg-raised px-2 py-0.5 text-ink">{t('shareCoach.notesCount', { count: notes.length })}</span>
            {src.analysis.trim() && <span className="rounded-full bg-raised px-2 py-0.5 text-ink">{t('shareCoach.withAnalysis')}</span>}
            <span className="rounded-full bg-raised px-2 py-0.5 text-ink">{t('shareCoach.withVideo')}</span>
          </div>

          {already && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[color-mix(in_oklab,var(--series-gold)_45%,var(--rule))] bg-raised/40 px-3 py-2" data-testid="share-coach-already">
              <p className="min-w-0 flex-1 text-[12px] leading-snug text-ink">
                {t('shareCoach.already', { group: groupName, date: new Date(already.updatedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) })}
              </p>
              <Button variant="ghost" size="sm" onClick={unshare} disabled={busy !== null} className="h-7 gap-1.5 text-ink-low hover:text-fatale">
                {busy === 'unshare' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Undo2 className="h-3.5 w-3.5" aria-hidden />}
                {t('shareCoach.unshare')}
              </Button>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={send} disabled={!canSend} className="gap-1.5" data-testid="share-coach-send">
            {busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
            {already ? t('shareCoach.update') : dest === 'task' ? t('shareCoach.sendTask') : t('shareCoach.send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The groups where I play: « Envoyer au coach » shows only when there is one. */
export function useCanSendToCoach(): boolean {
  const { groups } = useCollab()
  return groups.some((g) => playsInGroup({ role: g.myRole, alsoPlays: g.myAlsoPlays }))
}
