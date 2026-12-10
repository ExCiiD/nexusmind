import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink, Film, Loader2, MessageSquare, Plus, Send, Timer, Trash2, X } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ChoiceRail, DoneCheck, GamePanel } from '@/components/ui/game-controls'
import { ClockField } from '@/components/ui/clock-field'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import { isLegacyStaff } from '@/lib/permissions'
import type { NewVodAssignmentInput, TeamMistakeTag, VodReviewSession } from '@/lib/vodReview'
import type { ScrimSummary } from '@/lib/scrims'
import type { NameOf } from '@/hooks/useCollab'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer'
import { formatClock, parseYouTubeUrl, youTubeEmbedSrc } from '@/lib/youtubeEmbed'
import { cn } from '@/lib/utils'
import './VodReviewSection.css'

const TEAM_TAGS: TeamMistakeTag[] = ['rotation', 'objective_setup', 'communication', 'other']

/** A field, button or editable element has the keyboard: the screen's shortcut stays out of the way. */
const typingIn = (el: Element | null) =>
  !!el && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el as HTMLElement).isContentEditable)

interface Props { groups: Group[]; myUserId: string; nameOf: NameOf }

/**
 * E5 (docs/PLAN_GESTION_EQUIPE.md): a scrim VOD review session — timestamped comments, team-mistake tags, action items,
 * per-player watch assignments.
 * 07/12 (user: « c'est terriblement chiant de mettre les timers à la main »): a YouTube VOD plays in the screen
 * (youtube-nocookie, driven by postMessage: src/hooks/useYouTubePlayer.ts) and gives the times — pausing or typing a
 * comment takes the video's time, « N » comments now, a timer in the list seeks the video, a viewing slot's start and
 * end are « = maintenant ». Any other link keeps typed times, as one « m:ss » field. No steppers.
 */
export function VodReviewSection({ groups, myUserId, nameOf }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const groupId = groups[0]?.id ?? null
  const group = groups.find((g) => g.id === groupId)
  const isStaff = !!group && isLegacyStaff(group.myRole, group.myStaffRoles)

  const [sessions, setSessions] = useState<VodReviewSession[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  // ?vod=<id>: open that review (from Mon plan's « À travailler »).
  const [vodSearch] = useSearchParams()
  const vodParam = vodSearch.get('vod')
  const [scrims, setScrims] = useState<ScrimSummary[]>([])

  // A reload keeps the list on screen: the spinner only for another group.
  useEffect(() => { setSessions(null) }, [groupId])
  const load = useCallback(async () => {
    if (!groupId) return
    try {
      const [s, sc] = await Promise.all([window.api.vodReviewListSessions(groupId), window.api.scrimsListForGroup(groupId).catch(() => [])])
      setSessions(s)
      setScrims(sc)
      const wanted = vodParam && s.some((x) => x.id === vodParam) ? vodParam : null
      setSelectedId((prev) => wanted ?? ((prev && s.some((x) => x.id === prev)) ? prev : (s[0]?.id ?? null)))
    } catch (err) {
      setSessions([])
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [groupId, t, toast, vodParam])

  useEffect(() => { load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['coaching', 'calendar'], load, { groupId, enabled: !!groupId })

  if (groups.length === 0) return null
  const session = sessions?.find((s) => s.id === selectedId) ?? null

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <CardTitle className="flex shrink-0 items-center gap-2 text-base">
            <Film className="h-5 w-5 text-hextech-gold" />{t('vodReview.title', { defaultValue: 'VOD review' })}
          </CardTitle>
          <CardDescription className="min-w-0 flex-1 truncate">{t('vodReview.desc', { defaultValue: 'Review a scrim VOD together: timestamped comments, team mistakes, action items, and watch assignments.' })}</CardDescription>
          {sessions && sessions.length > 0 && (
            <Select value={selectedId ?? ''} onValueChange={setSelectedId}>
              <SelectTrigger aria-label={t('a11y.reviewSession')} className="w-full gap-2 md:w-80 [&>span]:min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent>
                {sessions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.title} — {new Date(s.createdAt).toLocaleDateString(i18n.language)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {isStaff && groupId && (
            <Button size="sm" variant={composing ? 'ghost' : 'default'} onClick={() => setComposing((c) => !c)} aria-expanded={composing} className="gap-1.5">
              {composing ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {composing ? t('common.cancel', { defaultValue: 'Cancel' }) : t('vodReview.newSession', { defaultValue: 'New session' })}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {composing && isStaff && groupId && (
          <NewSessionForm groupId={groupId} scrims={scrims} onCreated={() => { setComposing(false); void load() }} />
        )}
        {sessions === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-hextech-text-dim" />
        ) : sessions.length === 0 ? (
          <p className="text-sm text-hextech-text-dim">{t('vodReview.none', { defaultValue: 'No review session yet.' })}</p>
        ) : session && (
          <SessionDetail key={session.id} session={session} group={group!} isStaff={isStaff} myUserId={myUserId} nameOf={nameOf} scrims={scrims} onChanged={load} />
        )}
      </CardContent>
    </Card>
  )
}

function NewSessionForm({ groupId, scrims, onCreated }: { groupId: string; scrims: ScrimSummary[]; onCreated: () => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [title, setTitle] = useState('')
  const [vodUrl, setVodUrl] = useState('')
  const [scrimId, setScrimId] = useState('')
  const [creating, setCreating] = useState(false)
  const yt = parseYouTubeUrl(vodUrl)

  const create = async () => {
    if (!title.trim() || !vodUrl.trim()) return
    setCreating(true)
    try {
      await window.api.vodReviewCreateSession(groupId, { title: title.trim(), vodUrl: vodUrl.trim(), scrimId: scrimId || null })
      setTitle(''); setVodUrl(''); setScrimId('')
      onCreated()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  return (
    <GamePanel title={t('vodReview.newSessionTitle')} icon={<Film className="h-4 w-4" />}>
      <form className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]" onSubmit={(e) => { e.preventDefault(); void create() }}>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} className="border-rule-strong bg-ground/60"
          placeholder={t('vodReview.sessionTitlePlaceholder', { defaultValue: 'e.g. Scrim vs Rival — game 2' })} aria-label={t('vodReview.sessionTitlePlaceholder', { defaultValue: 'e.g. Scrim vs Rival — game 2' })} />
        <div className="min-w-0 space-y-1">
          <Input value={vodUrl} onChange={(e) => setVodUrl(e.target.value)} maxLength={500} className="border-rule-strong bg-ground/60" aria-describedby="vod-link-kind"
            placeholder={t('vodReview.vodUrlPlaceholder', { defaultValue: 'VOD link (YouTube, clip…)' })} aria-label={t('vodReview.vodUrlPlaceholder', { defaultValue: 'VOD link (YouTube, clip…)' })} />
          {vodUrl.trim() && (
            <p id="vod-link-kind" className={cn('text-[11px] font-medium', yt ? 'text-win' : 'text-ink-low')}>
              {yt ? t('vodReview.linkYoutube') : t('vodReview.linkOther')}
            </p>
          )}
        </div>
        <Button type="submit" disabled={!title.trim() || !vodUrl.trim() || creating} className="gap-1.5">
          {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{t('vodReview.create')}
        </Button>
        {scrims.length > 0 && (
          <div className="md:col-span-3">
            <Select value={scrimId || 'none'} onValueChange={(v) => setScrimId(v === 'none' ? '' : v)}>
              <SelectTrigger className="w-full gap-2 md:w-80 [&>span]:min-w-0 [&>span]:truncate" aria-label={t('vodReview.linkScrim', { defaultValue: 'Link to a scrim (optional)' })}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t('vodReview.linkScrim', { defaultValue: 'Link to a scrim (optional)' })}</SelectItem>
                {scrims.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.title}{s.opponent ? ` vs ${s.opponent}` : ''} — {new Date(s.scheduledAt).toLocaleDateString(i18n.language)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </form>
    </GamePanel>
  )
}

function SessionDetail({ session, group, isStaff, myUserId, nameOf, scrims, onChanged }: {
  session: VodReviewSession; group: Group; isStaff: boolean; myUserId: string; nameOf: NameOf; scrims: ScrimSummary[]; onChanged: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const members = useMemo(() => group.members, [group])
  const linkedScrim = session.scrimId ? scrims.find((s) => s.id === session.scrimId) : null
  const yt = useMemo(() => parseYouTubeUrl(session.vodUrl), [session.vodUrl])
  const err = (e: unknown) => toast({ title: t(collabErrorKey(e)), variant: 'destructive' })

  // comments
  const [commentTime, setCommentTime] = useState<number | null>(null)
  const [commentTag, setCommentTag] = useState<TeamMistakeTag | 'none'>('none')
  const [commentBody, setCommentBody] = useState('')
  const [addingComment, setAddingComment] = useState(false)
  const commentBox = useRef<HTMLTextAreaElement>(null)

  // The player: pausing it takes its time for the comment.
  const player = useYouTubePlayer((time) => setCommentTime(Math.floor(time)))
  const src = useMemo(() => (yt ? youTubeEmbedSrc(yt.id, yt.start, window.location.origin) : null), [yt])

  /** « Commenter maintenant »: pause, take the time, put the caret in the comment. */
  const commentNow = useCallback(() => {
    if (!yt) { commentBox.current?.focus(); return }
    player.pause()
    setCommentTime(Math.floor(player.now()))
    commentBox.current?.focus()
  }, [yt, player])

  // N: the same key as the Revue's « Prise de note » (when no field has the keyboard; inside the video, YouTube has it).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || typingIn(document.activeElement)) return
      e.preventDefault()
      commentNow()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [commentNow])

  const addComment = async () => {
    if (!commentBody.trim()) return
    setAddingComment(true)
    try {
      await window.api.vodReviewAddComment(session.id, {
        videoTimeSec: commentTime,
        teamTag: commentTag === 'none' ? null : commentTag,
        body: commentBody.trim(),
      })
      setCommentTime(null); setCommentBody(''); setCommentTag('none')
      onChanged()
    } catch (e) { err(e) } finally { setAddingComment(false) }
  }

  // action items
  const [newAction, setNewAction] = useState('')
  const addAction = async () => {
    if (!newAction.trim()) return
    try { await window.api.vodReviewAddActionItem(session.id, newAction.trim()); setNewAction(''); onChanged() }
    catch (e) { err(e) }
  }
  const toggleAction = async (id: string, done: boolean) => {
    try { await window.api.vodReviewSetActionItemDone(id, !done); onChanged() } catch (e) { err(e) }
  }
  const removeAction = async (id: string) => {
    try { await window.api.vodReviewDeleteActionItem(id); onChanged() } catch (e) { err(e) }
  }

  // assignments (viewing slots)
  const [assignPlayer, setAssignPlayer] = useState('')
  const [assignStart, setAssignStart] = useState<number | null>(null)
  const [assignEnd, setAssignEnd] = useState<number | null>(null)
  const rangeBad = assignStart != null && assignEnd != null && assignEnd <= assignStart
  const addAssignment = async () => {
    if (!assignPlayer || assignStart == null || assignEnd == null || rangeBad) return
    const input: NewVodAssignmentInput = { playerId: assignPlayer, rangeStartSec: assignStart, rangeEndSec: assignEnd }
    try {
      await window.api.vodReviewSetAssignment(session.id, input)
      setAssignPlayer(''); setAssignStart(null); setAssignEnd(null)
      onChanged()
    } catch (e) { err(e) }
  }
  const markAssignmentDone = async (id: string, status: 'pending' | 'done') => {
    try { await window.api.vodReviewSetAssignmentStatus(id, status === 'done' ? 'pending' : 'done'); onChanged() } catch (e) { err(e) }
  }
  const removeAssignment = async (id: string) => {
    try { await window.api.vodReviewDeleteAssignment(id); onChanged() } catch (e) { err(e) }
  }

  /** A time in a list: it seeks the video when there is one. */
  const TimeLink = ({ sec }: { sec: number }) => (yt
    ? <button type="button" onClick={() => player.seekTo(sec)} className="vod-time" title={t('vodReview.seekTo', { time: formatClock(sec) })}>{formatClock(sec)}</button>
    : <span className="vod-time" data-static>{formatClock(sec)}</span>)

  const clockInvalid = t('vodReview.clockInvalid')

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      {/* Left: the VOD and the comment composer. */}
      <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-center gap-2">
          <a href={session.vodUrl} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-brand hover:underline">
            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden /><span className="truncate">{session.vodUrl}</span>
          </a>
          {linkedScrim && <span className="shrink-0 rounded bg-raised px-1.5 py-0.5 text-[11px] text-ink">{t('vodReview.linkedScrim', { defaultValue: 'Scrim: {{title}}', title: linkedScrim.title })}</span>}
          {isStaff && (
            <button type="button" className="gc-icon-btn ml-auto" data-danger aria-label={t('vodReview.deleteSession')} title={t('vodReview.deleteSession')}
              onClick={async () => { try { await window.api.vodReviewDeleteSession(session.id); onChanged() } catch (e) { err(e) } }}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {yt && src ? (
          <div className="overflow-hidden rounded-lg border border-rule bg-black">
            {/* The composer stays in view under the video: on a short window the video narrows, centred. */}
            <div className="mx-auto aspect-video max-w-[max(20rem,calc((100vh-30rem)*16/9))]">
            <iframe
              ref={player.iframeRef}
              onLoad={player.onLoad}
              title={t('a11y.youtubePlayer')}
              src={src}
              className="h-full w-full"
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-rule px-3 py-2 text-xs text-ink-low">{t('vodReview.linkOther')}</p>
        )}

        <GamePanel title={t('vodReview.addComment')} aside={yt && <span className="text-[11px] text-ink-low">{t('vodReview.shortcutHint')}</span>}>
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void addComment() }}>
            <div className="flex items-start gap-2">
              {yt ? (
                commentTime != null
                  ? <ClockField chip value={commentTime} onChange={setCommentTime} label={t('vodReview.videoTime')} invalidText={clockInvalid} clearLabel={t('vodReview.clearTime')} />
                  : <button type="button" className="gc-chip h-8" onClick={commentNow}><Timer className="h-3.5 w-3.5" aria-hidden />{t('vodReview.takeTime')}</button>
              ) : (
                <ClockField value={commentTime} onChange={setCommentTime} label={t('vodReview.videoTime')} invalidText={clockInvalid} />
              )}
              <Textarea
                ref={commentBox}
                value={commentBody}
                rows={1}
                maxLength={2000}
                onChange={(e) => {
                  // Starting a comment on a YouTube VOD takes the video's time (unless one is set already).
                  if (yt && !commentBody && e.target.value && commentTime == null && player.ready) setCommentTime(Math.floor(player.now()))
                  setCommentBody(e.target.value)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void addComment() } }}
                className="min-h-8 flex-1 resize-none border-rule-strong bg-ground/60 py-1.5 text-[13px]"
                placeholder={t('vodReview.commentPlaceholder', { defaultValue: 'Comment…' })}
                aria-label={t('vodReview.commentPlaceholder', { defaultValue: 'Comment…' })} />
              <button type="submit" className="vod-send" aria-label={t('vodReview.send')} title={t('vodReview.send')} disabled={!commentBody.trim() || addingComment}>
                {addingComment ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            <ChoiceRail size="sm" className="flex-wrap" label={t('a11y.commentTag')} value={commentTag} onChange={setCommentTag}
              options={[{ id: 'none' as const, label: t('vodReview.tag.none', { defaultValue: 'No tag' }) }, ...TEAM_TAGS.map((tag) => ({ id: tag, label: t(`vodReview.tag.${tag}`) }))]} />
          </form>
        </GamePanel>
      </div>

      {/* Right: what came out of the review. Counter-audit 10/12 (a tall, mostly empty comments frame): every panel at its
          content's height, the comments scroll past ~22rem, and the watch assignments sit here to balance the columns. */}
      <div className="flex min-w-0 flex-col gap-3">
        <GamePanel title={t('vodReview.comments', { defaultValue: 'Timestamped comments' })} aside={<span className="font-mono text-xs text-ink-low">{session.comments.length}</span>}>
          {session.comments.length === 0 ? (
            <p className="flex items-center gap-2 rounded-md border border-dashed border-rule px-3 py-3 text-xs text-ink-low">
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden />{t('vodReview.noComments')}
            </p>
          ) : (
            <div><ul className="max-h-[22rem] space-y-1.5 overflow-y-auto pr-1">
              {session.comments.map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-md bg-raised/40 px-2 py-1.5 text-[13px] text-ink">
                  {c.videoTimeSec != null && <TimeLink sec={c.videoTimeSec} />}
                  <span className="min-w-0 flex-1">
                    {c.teamTag && <span className="gc-tag mr-1.5">{t(`vodReview.tag.${c.teamTag}`)}</span>}
                    <span className="text-xs font-semibold text-ink-low">{nameOf(c.authorId)} · </span>{c.body}
                  </span>
                </li>
              ))}
            </ul></div>
          )}
        </GamePanel>

        <GamePanel title={t('vodReview.actionItems', { defaultValue: 'Actions to remember' })}>
          {session.actionItems.length > 0 && (
            <ul className="mb-2 space-y-1">
              {session.actionItems.map((a) => (
                <li key={a.id} className="flex items-start gap-2 text-[13px] text-ink">
                  <DoneCheck checked={a.done} onCheckedChange={() => { void toggleAction(a.id, a.done) }} label={a.text} />
                  <span className={cn('min-w-0 flex-1', a.done && 'text-ink-low line-through')}>{a.text}</span>
                  <button type="button" className="gc-icon-btn h-6 w-6" data-danger aria-label={`${t('common.delete')} · ${a.text}`} onClick={() => { void removeAction(a.id) }}><Trash2 className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          )}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void addAction() }}>
            <Input value={newAction} onChange={(e) => setNewAction(e.target.value)} maxLength={500} className="h-8 flex-1 border-rule-strong bg-ground/60 text-[13px]"
              placeholder={t('vodReview.actionPlaceholder', { defaultValue: 'New action item…' })} aria-label={t('vodReview.actionPlaceholder', { defaultValue: 'New action item…' })} />
            <Button type="submit" size="sm" className="h-8 gap-1" disabled={!newAction.trim()}><Plus className="h-3.5 w-3.5" />{t('common.add')}</Button>
          </form>
        </GamePanel>
        <GamePanel title={t('vodReview.assignments', { defaultValue: 'Watch assignments' })}>
          {session.assignments.length > 0 && (
            <ul className="mb-2 space-y-1">
              {session.assignments.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-2 text-[13px] text-ink">
                  {a.playerId === myUserId && <DoneCheck checked={a.status === 'done'} onCheckedChange={() => { void markAssignmentDone(a.id, a.status) }} label={t(a.status === 'done' ? 'vodReview.markPending' : 'vodReview.markDone', { defaultValue: a.status === 'done' ? 'Mark pending' : 'Mark done' })} />}
                  <span className="font-semibold text-ink-hi">{nameOf(a.playerId)}</span>
                  <span className="flex items-center gap-1"><TimeLink sec={a.rangeStartSec} /><span className="text-ink-low">→</span><TimeLink sec={a.rangeEndSec} /></span>
                  <span className={cn('gc-tag ml-auto', a.status !== 'done' && 'opacity-90')} data-muted={a.status === 'done' ? undefined : true}>{t(`vodReview.status.${a.status}`)}</span>
                  {isStaff && <button type="button" className="gc-icon-btn h-6 w-6" data-danger aria-label={`${t('common.delete')} · ${nameOf(a.playerId)}`} onClick={() => { void removeAssignment(a.id) }}><Trash2 className="h-3.5 w-3.5" /></button>}
                </li>
              ))}
            </ul>
          )}
          {isStaff && (
            <form className={cn('space-y-2', session.assignments.length > 0 && 'border-t border-rule pt-2')} onSubmit={(e) => { e.preventDefault(); void addAssignment() }}>
              <ChoiceRail size="sm" className="flex-wrap" label={t('vodReview.pickPlayer', { defaultValue: 'Pick a player' })} value={assignPlayer}
                onChange={setAssignPlayer} options={members.map((m) => ({ id: m.userId, label: (m.displayName || m.riotId || m.userId).split('#')[0] }))} />
              <div className="flex flex-wrap items-start gap-2">
                <span className="flex items-center gap-1.5">
                  <ClockField value={assignStart} onChange={setAssignStart} label={t('vodReview.start')} invalidText={clockInvalid} placeholder={t('vodReview.start')} />
                  {yt && <button type="button" className="gc-chip h-8" onClick={() => setAssignStart(Math.floor(player.now()))}><Timer className="h-3.5 w-3.5" aria-hidden />{t('vodReview.startNow')}</button>}
                </span>
                <span className="flex items-center gap-1.5">
                  <ClockField value={assignEnd} onChange={setAssignEnd} label={t('vodReview.end')} invalidText={clockInvalid} placeholder={t('vodReview.end')} />
                  {yt && <button type="button" className="gc-chip h-8" onClick={() => setAssignEnd(Math.floor(player.now()))}><Timer className="h-3.5 w-3.5" aria-hidden />{t('vodReview.endNow')}</button>}
                </span>
                <Button type="submit" size="sm" className="ml-auto h-8 gap-1" disabled={!assignPlayer || assignStart == null || assignEnd == null || rangeBad}>
                  <Plus className="h-3.5 w-3.5" />{t('vodReview.assign', { defaultValue: 'Assign' })}
                </Button>
              </div>
              {rangeBad && <p role="alert" className="text-[11px] font-medium text-grave">{t('vodReview.rangeInvalid')}</p>}
            </form>
          )}
        </GamePanel>
      </div>
    </div>
  )
}
