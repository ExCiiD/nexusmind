/**
 * Coaching / Équipe side of the micro-review (docs/PLAN_MICRO_REVIEW.md):
 *   PlayerMicroReviewsCard  staff: a player's QCM answers per VOD timestamp,
 *                           validate or correct each diagnosis;
 *   MyMicroVerdictsCard     player: what the coach validated / corrected;
 *   TeamCodexCard           staff: team rules added to the AscendCodex (TeamCodexCard.tsx).
 * Backed by supabase/migrations/20261117210000_micro_review_coach.sql; until
 * that migration is applied every card shows a "not enabled yet" note.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ExternalLink, Loader2, Pencil, ShieldCheck, Timer, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey } from '@/lib/collab'
import { fmtClock } from '@/lib/mistakeInsights'
import { UNAVAILABLE } from '@/lib/microReviewCloudCore'
import { clipWindow } from '@/lib/microReview/vodTiming'
import type { CloudMicroAnswer } from '@/lib/microReview/types'
import { championLabel } from '@/lib/statsInsights'
import { summaryText, tagLabel } from './text'
import { fmtDate } from '@/lib/format'
import { laneLabel } from '@/lib/laneLabel'
import type { GameVodLink, Task } from '@/lib/teamOps'
import { youtubeAt } from '@/lib/taskRequestsCore'

const panel = 'panel-surface rounded-xl border border-hextech-border-dim p-5'
const kicker = 'font-mono text-xs font-bold uppercase tracking-[0.14em] text-hextech-gold'
const isUnavailable = (err: unknown) => (err as Error)?.message === UNAVAILABLE

/** Diagnosis label of one answer ("Justifié" / tag). */
function useAnswerLabel() {
  const { t } = useTranslation()
  return useCallback((a: { outcome: string; tagSlug: string | null; reason: string | null }) => (
    a.outcome === 'justified'
      ? `${t('microReview.justifiedOutcome')}${a.reason ? ` — ${t(`microReview.reason.${a.reason}`, { tag: '' })}` : ''}`
      : tagLabel(t, a.tagSlug)
  ), [t])
}

/** `videoId` (05/12): the game's video the player shared; the VOD time opens it at that moment. */
function AnswerLine({ a, videoId }: { a: CloudMicroAnswer; videoId?: string | null }) {
  const { t } = useTranslation()
  const label = useAnswerLabel()
  const s = a.summary ? summaryText(t, a.summary) : null
  // Answers saved before 20/11 carry the old 12 s start; newer ones the clip's start (vodTiming.clipWindow).
  const vod = a.videoTimeSec ?? clipWindow(a).startSec
  return (
    <div className="min-w-0">
      <p className="text-xs text-hextech-text-bright">
        <span className="font-mono font-semibold text-hextech-gold">{fmtClock(clipWindow(a).headerSec)}</span>
        {videoId ? (
          <a href={youtubeAt(videoId, vod)} target="_blank" rel="noreferrer" title={t('coachMicro.openAt')}
            className="ml-1.5 font-mono text-xs text-link underline-offset-2 hover:underline">{t('coachMicro.vodAt', { time: fmtClock(vod) })}</a>
        ) : (
          <span className="ml-1.5 font-mono text-xs text-hextech-text-dim">{t('coachMicro.vodAt', { time: fmtClock(vod) })}</span>
        )}
        {s && <span className="text-hextech-text"> — {s.zone ? `${s.zone}, ` : ''}{s.line}</span>}
      </p>
      <p className="mt-0.5 text-xs">
        <span className={cn('font-medium', a.outcome === 'justified' ? 'text-hextech-green' : 'text-hextech-red')}>{label(a)}</span>
        {a.note && <span className="text-hextech-text-dim"> · “{a.note}”</span>}
      </p>
    </div>
  )
}

/** `bare`: Coaching › Joueurs (refonte v2 lot 3), a plain section with its 16/600 heading, no card, no kicker. */
export function PlayerMicroReviewsCard({ playerId, groupId, bare }: { playerId: string; groupId: string; bare?: boolean }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [rows, setRows] = useState<CloudMicroAnswer[] | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setRows(await window.api.microReviewCloudPlayerAnswers(playerId)); setUnavailable(false) } catch (err) {
      setRows([])
      if (isUnavailable(err)) setUnavailable(true)
      else toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [playerId, t, toast])
  useEffect(() => { load() }, [load])

  const validate = async (a: CloudMicroAnswer) => {
    setBusy(a.id)
    try { await window.api.microReviewCloudSetVerdict({ answerId: a.id, groupId, status: 'validated' }); await load() } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(null) }
  }

  // 05/12 (user: « il faut un lien vers la vod youtube car le coach ne peut pas corriger alors qu'il ne peut pas voir
  // de quelle action il s'agit »): the videos the player shared for these games, and the POV requests still open.
  const [vods, setVods] = useState<Map<string, GameVodLink>>(new Map())
  const [povAsked, setPovAsked] = useState<Set<string>>(new Set())
  const [asking, setAsking] = useState<string | null>(null)
  const matchIds = useMemo(() => [...new Set((rows ?? []).map((r) => r.matchId).filter((m): m is string => !!m))], [rows])
  const loadRequests = useCallback(async () => {
    if (matchIds.length === 0) return
    const [links, tasks] = await Promise.all([
      window.api.gameVodLinks(playerId, matchIds).catch(() => [] as GameVodLink[]),
      window.api.tasksList(groupId).catch(() => [] as Task[]),
    ])
    setVods(new Map(links.map((l) => [l.matchId, l])))
    setPovAsked(new Set(tasks.filter((x) => x.kind === 'pov_request' && x.status === 'open' && x.assigneeId === playerId && x.payload?.matchId).map((x) => x.payload!.matchId)))
  }, [groupId, matchIds, playerId])
  useEffect(() => { void loadRequests() }, [loadRequests])
  const askPov = async (matchId: string, label: string) => {
    setAsking(matchId)
    try {
      await window.api.tasksRequestPov(groupId, playerId, { matchId, label })
      setPovAsked((s) => new Set(s).add(matchId))
      toast({ title: t('coachMicro.povAsked') })
    } catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
    finally { setAsking(null) }
  }

  // Group by game (match id), newest first, moments in game order.
  const games = useMemo(() => {
    const by = new Map<string, CloudMicroAnswer[]>()
    for (const r of rows ?? []) {
      const k = r.matchId ?? r.localId
      by.set(k, [...(by.get(k) ?? []), r])
    }
    return [...by.entries()].map(([k, list]) => ({ key: k, list: list.sort((a, b) => a.gameTimeSec - b.gameTimeSec) }))
  }, [rows])

  return (
    <section className={bare ? undefined : panel} data-testid="coach-micro-reviews">
      {bare ? (
        <>
          <h3 className="t-panel">{t('coachMicro.title')}</h3>
          <p className="mt-1 text-xs font-medium text-ink-low">{t('coachMicro.desc')}</p>
        </>
      ) : (
        <>
          <p className={kicker}>{t('coachMicro.kicker')}</p>
          <h3 className="mt-1 flex items-center gap-2 text-base font-bold text-hextech-text-bright"><Timer className="h-4 w-4 text-hextech-gold" />{t('coachMicro.title')}</h3>
          <p className="mt-0.5 text-xs text-hextech-text">{t('coachMicro.desc')}</p>
        </>
      )}
      {rows === null ? (
        <Loader2 className="mt-4 h-4 w-4 animate-spin text-hextech-text-dim" />
      ) : unavailable ? (
        <p className="mt-3 text-xs text-hextech-text-dim">{t('coachMicro.unavailable')}</p>
      ) : games.length === 0 ? (
        <p className="mt-3 text-xs text-hextech-text-dim">{t('coachMicro.empty')}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {games.map((g) => (
            <div key={g.key} className="rounded-lg border border-hextech-border-dim">
              {(() => {
                const first = g.list[0]
                const label = `${championLabel(first.champion)} · ${laneLabel(first.role) ?? '—'} · ${fmtDate(first.createdAt)}`
                const vod = first.matchId ? vods.get(first.matchId) : undefined
                return (
                  <div className="flex items-center gap-2 border-b border-hextech-border-dim/60 px-3 py-1.5 text-[11px] text-hextech-text-dim">
                    <span className="min-w-0 truncate">{label}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1.5">
                      {vod ? (
                        <a href={youtubeAt(vod.youtubeVideoId, null)} target="_blank" rel="noreferrer" data-testid="game-vod-link"
                          className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
                          <Video className="h-3 w-3" />{t('coachMicro.vodLink')}<ExternalLink className="h-3 w-3" />
                        </a>
                      ) : first.matchId && povAsked.has(first.matchId) ? (
                        <span className="rounded-full bg-hextech-gold/15 px-2 py-0.5 font-semibold text-hextech-gold-bright">{t('coachMicro.povPending')}</span>
                      ) : first.matchId ? (
                        <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" data-testid="request-pov"
                          disabled={asking === first.matchId} onClick={() => askPov(first.matchId!, label)}>
                          {asking === first.matchId ? <Loader2 className="h-3 w-3 animate-spin" /> : <Video className="h-3 w-3" />}{t('coachMicro.requestPov')}
                        </Button>
                      ) : null}
                    </span>
                  </div>
                )
              })()}
              <ul className="divide-y divide-hextech-border-dim/50">
                {g.list.map((a) => {
                  const v = a.verdicts[0]
                  return (
                    <li key={a.id} className="px-3 py-2">
                      <div className="flex items-start gap-3">
                        <AnswerLine a={a} videoId={a.matchId ? vods.get(a.matchId)?.youtubeVideoId : null} />
                        <div className="ml-auto flex shrink-0 gap-1.5">
                          {v ? (
                            <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', v.status === 'validated' ? 'bg-hextech-green/15 text-hextech-green' : 'bg-hextech-gold/15 text-hextech-gold-bright')}>
                              {v.status === 'validated' ? t('coachMicro.validated') : t('coachMicro.corrected', { tag: v.correctedOutcome === 'justified' ? t('microReview.justifiedOutcome') : tagLabel(t, v.correctedTag) })}
                            </span>
                          ) : (
                            <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" disabled={busy === a.id} onClick={() => validate(a)}>
                              {busy === a.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}{t('coachMicro.validate')}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="h-7 gap-1 text-[11px]" onClick={() => setEditing(editing === a.id ? null : a.id)}>
                            <Pencil className="h-3 w-3" />{t('coachMicro.correct')}
                          </Button>
                        </div>
                      </div>
                      {editing === a.id && <CorrectForm answer={a} groupId={groupId} onDone={async () => { setEditing(null); await load() }} />}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function CorrectForm({ answer, groupId, onDone }: { answer: CloudMicroAnswer; groupId: string; onDone: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [tags, setTags] = useState<Array<{ slug: string; label: string; isBuiltIn: boolean }>>([])
  const [choice, setChoice] = useState<string>(answer.outcome === 'justified' ? 'justified' : answer.tagSlug ?? '')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => { window.api.listMistakeTags().then((x) => setTags(x.filter((tg) => tg.isBuiltIn))).catch(() => {}) }, [])
  const save = async () => {
    setSaving(true)
    try {
      await window.api.microReviewCloudSetVerdict({
        answerId: answer.id, groupId, status: 'corrected',
        correctedOutcome: choice === 'justified' ? 'justified' : 'mistake',
        correctedTag: choice === 'justified' ? null : choice || null,
        note: note.trim() || null,
      })
      onDone()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setSaving(false) }
  }
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-hextech-black/20 p-2.5">
      <p className="block text-[11px] text-hextech-text-dim" id={`cm-${answer.id}`}>{t('coachMicro.correctTo')}</p>
      <Select value={choice} onValueChange={setChoice}>
        <SelectTrigger aria-labelledby={`cm-${answer.id}`} className="h-8 px-2 text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="justified">{t('microReview.justifiedOutcome')}</SelectItem>
          {tags.map((tg) => <SelectItem key={tg.slug} value={tg.slug}>{tagLabel(t, tg.slug, tg.label)}</SelectItem>)}
        </SelectContent>
      </Select>
      <Textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('coachMicro.notePlaceholder')} className="text-xs" />
      <div className="flex justify-end"><Button size="sm" disabled={saving} onClick={save}>{saving && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}{t('coachMicro.save')}</Button></div>
    </div>
  )
}

/** Player side: the coach's verdicts on my micro-review answers. Hidden when there is nothing to show. */
export function MyMicroVerdictsCard() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<CloudMicroAnswer[]>([])
  useEffect(() => { window.api.microReviewCloudMyVerdicts().then(setRows).catch(() => setRows([])) }, [])
  if (rows.length === 0) return null
  return (
    <section className={panel} data-testid="my-micro-verdicts">
      <h3 className="flex items-center gap-2 text-sm font-bold text-hextech-text-bright"><ShieldCheck className="h-4 w-4 text-hextech-gold" />{t('coachMicro.myTitle')}</h3>
      <ul className="mt-2 divide-y divide-hextech-border-dim/50">
        {rows.slice(0, 8).map((a) => {
          const v = a.verdicts[0]
          return (
            <li key={a.id} className="py-2">
              <AnswerLine a={a} />
              <p className="mt-0.5 text-[11px] text-hextech-text">
                {v.status === 'validated' ? t('coachMicro.validated') : t('coachMicro.corrected', { tag: v.correctedOutcome === 'justified' ? t('microReview.justifiedOutcome') : tagLabel(t, v.correctedTag) })}
                {v.note && <span className="text-hextech-text-dim"> · “{v.note}”</span>}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// The Team Codex card (staff: team rules) lives in its own file; re-exported here for its importers.
export { TeamCodexCard } from './TeamCodexCard'
