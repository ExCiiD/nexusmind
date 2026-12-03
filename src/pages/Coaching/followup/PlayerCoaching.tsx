import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { DevPlanCard } from '@/components/Coaching/DevPlanCard'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import { FitList, KpiCurve, LinkChip, Panel, StatusPill, useDayMonth, useKpiFormat } from './followupUi'
import { AgendaRow, Evolution, Stars, kpiOf, nextSession, pointOf, sortPoints, useSessionLine, type FollowupCtx } from './followupShared'
import { EXAMPLE_KPI, KpiHead, lastValue } from './FollowupWeek'
import type { DevPlanCheckin } from '@/lib/devPlan'
import { ResourcesPanel } from './FollowupNotes'

/**
 * The player's Coaching (Lot 19, maquettes 45-joueur-*): what the staff prepares for them and the team.
 * - Mon plan de développement: the dev plan (moved from Management on 03/12) and the objectives the coach assigned.
 * - Équipe: next session's agenda, the team's points, the coach's notes | their weekly pulse, the KPIs the coach follows.
 * - Ressources: the links the coach shared.
 * On a phone (45-joueur-mobile) the Équipe tab is one column: next session, points, « Ta semaine », a KPI, notes.
 */
export function PlayerPlanTab({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const fmt = useKpiFormat()
  // « Retours de ton coach »: the 1:1 notes of my plan (the card above no longer lists them) and the notes my coach
  // left on my micro-review answers in this group, newest first.
  const [feedback, setFeedback] = useState<Array<{ id: string; at: string; text: string }> | null>(null)
  useEffect(() => {
    let alive = true
    const plan = window.api.devPlanGetMine ? window.api.devPlanGetMine(ctx.groupId).then((p) => p?.checkins ?? []).catch((): DevPlanCheckin[] => []) : Promise.resolve([] as DevPlanCheckin[])
    const verdicts = window.api.microReviewCloudMyVerdicts ? window.api.microReviewCloudMyVerdicts().catch(() => []) : Promise.resolve([])
    void Promise.all([plan, verdicts]).then(([checkins, answers]) => {
      if (!alive) return
      const rows = [
        ...checkins.map((c) => ({ id: c.id, at: c.createdAt, text: c.note })),
        ...(answers ?? []).flatMap((a) => a.verdicts.filter((v) => v.groupId === ctx.groupId && v.note).map((v) => ({ id: v.id, at: v.createdAt || a.createdAt, text: v.note as string }))),
      ]
      setFeedback(rows.sort((a, b) => b.at.localeCompare(a.at)))
    })
    return () => { alive = false }
  }, [ctx.groupId])
  const curves = ctx.data.myCurves ?? (ctx.data.myProgress ? [ctx.data.myProgress] : [])
  const [curveKey, setCurveKey] = useState<string | null>(null)
  const progress = curves.find((c) => c.key === curveKey) ?? curves[0] ?? null

  return (
    <div className="grid gap-3 md:min-h-0 md:flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" data-testid="player-plan">
      <div className="flex min-h-0 flex-col gap-3">
        {/* Under 1200 px the plan scrolls in its own box and « Ta progression » steps aside (no page scroll). */}
        <div className="min-h-0 overflow-y-auto min-[1200px]:shrink-0 min-[1200px]:overflow-visible"><DevPlanCard key={`plan-${ctx.groupId}`} groupId={ctx.groupId} playerId={ctx.myUserId} mode="player" hideCheckins /></div>
        <Panel grow title={t('followup.player.progress')} meta={progress ? t('followup.player.progressMeta') : undefined} className="hidden min-h-[12rem] min-[1200px]:flex" testId="player-progress">
          {progress ? (
            <>
              {curves.length > 1 && (
                <div className="mb-1.5 flex flex-wrap gap-1.5" role="group" aria-label={t('followup.player.progress')}>
                  {curves.map((c) => (
                    <button key={c.key} type="button" aria-pressed={c.key === progress.key} onClick={() => setCurveKey(c.key)}
                      className={cn('h-7 rounded-full border px-2.5 text-[12px] font-medium', c.key === progress.key ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule-strong text-ink-low hover:text-ink')}>
                      {c.label}
                    </button>
                  ))}
                </div>
              )}
              <KpiHead kpi={progress} value={fmt(progress, lastValue(progress))} />
              <KpiCurve kpi={progress} className="min-h-[8rem]" />
            </>
          ) : (
            <>
              <p className="text-[13px] text-ink">{t('followup.player.noProgress')}</p>
              <div className="mt-2 flex min-h-[6rem] flex-1 opacity-[.38]" aria-hidden><KpiCurve kpi={EXAMPLE_KPI} ghost /></div>
            </>
          )}
        </Panel>
      </div>
      <div className="flex min-h-0 flex-col gap-3">
        <div className="shrink-0"><AssignedObjectivesCard /></div>
        <Panel grow title={t('followup.player.feedback')} className="min-h-[10rem]" testId="player-feedback">
          {feedback === null ? null : feedback.length === 0 ? <p className="text-[13px] text-ink">{t('followup.player.noFeedback')}</p> : (
            <FitList more={(n) => t('followup.player.moreFeedback', { n })}>
              {feedback.map((c) => (
                <div key={c.id} className="flex gap-3 border-b border-rule py-2">
                  <span className="w-11 shrink-0 text-[12px] tabular-nums text-ink-low">{dm(c.at)}</span>
                  <p className="min-w-0 flex-1 text-[14px] text-ink-hi">{c.text}</p>
                </div>
              ))}
            </FitList>
          )}
        </Panel>
      </div>
    </div>
  )
}

export function PlayerTeamTab({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const fmt = useKpiFormat()
  const line = useSessionLine()
  const { data } = ctx
  const next = nextSession(data.sessions)
  const agenda = next ? data.agendas[next.eventId] : undefined
  const shownAgenda = agenda?.visibleToPlayers ? agenda : undefined
  const points = sortPoints(data.points).filter((p) => p.status === 'todo' || p.status === 'active')
  const notes = [...data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  // « ouvert par 4 joueurs sur 5 »: once per agenda, when the player sees it.
  const marked = useRef<string | null>(null)
  useEffect(() => {
    if (!next || !shownAgenda || shownAgenda.openedBy.includes(ctx.myUserId) || marked.current === next.eventId) return
    marked.current = next.eventId
    void ctx.f.run('teamFollowupMarkAgendaOpened', ctx.groupId, next.eventId)
  }, [next, shownAgenda, ctx])

  return (
    <div className="flex flex-col gap-3 md:grid md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" data-testid="player-team">
      <div className="contents md:flex md:min-h-0 md:flex-col md:gap-3">
        <Panel title={<><span className="md:hidden">{t('followup.player.nextShort')}</span><span className="hidden md:inline">{t('followup.agenda.nextTitle')}</span></>}
          meta={next ? line(next) : undefined} className="order-1">
          {!next ? <p className="text-[13px] text-ink">{t('followup.player.noSession')}</p>
            : !shownAgenda || shownAgenda.items.length === 0 ? <p className="text-[13px] text-ink">{t('followup.player.agendaSoon')}</p>
            : (
              <>
                {shownAgenda.items.map((it) => <AgendaRow key={it.id} item={it} />)}
                <p className="hidden pt-1.5 text-[12px] text-ink-low min-[1200px]:block">{t('followup.player.preparedBy')}</p>
              </>
            )}
        </Panel>
        <Panel title={<><span className="md:hidden">{t('followup.player.pointsShort')}</span><span className="hidden md:inline">{t('followup.player.points')}</span></>} className="order-2">
          {points.length === 0 ? <p className="text-[13px] text-ink">{t('followup.player.noPoints')}</p> : points.slice(0, 4).map((p) => (
            <div key={p.id} className="flex min-h-10 items-center gap-3 border-b border-rule py-1.5 text-[13px]">
              <span className="min-w-0 flex-1 font-semibold text-ink-hi">{p.title}</span>
              {/* « Sans nouvelle » is for the staff: the players see « En cours » (DIRECTION, Rappel). */}
              <span className="hidden md:inline-flex"><StatusPill status={p.status} /></span>
              <span className="shrink-0 tabular-nums text-ink-low"><span className="hidden md:inline">{t('followup.player.due')} </span>{dm(p.dueDate)}</span>
              <span className="hidden w-28 shrink-0 text-right min-[1200px]:inline"><Evolution kpi={kpiOf(data, p.kpiId)} /></span>
            </div>
          ))}
        </Panel>
        <Panel grow title={t('followup.player.notes')} className="order-5">
          {notes.length === 0 ? <p className="text-[13px] text-ink">{t('followup.player.noNotes')}</p> : (
            <FitList more={(n) => t('followup.notes.moreOlder', { n })}>
              {notes.map((n, i) => {
                const p = pointOf(data, n.pointId)
                return (
                  // On a phone, the 3 latest (45-joueur-mobile).
                  <div key={n.id} className={cn('flex min-h-10 items-center gap-3 border-b border-rule py-1.5', i >= 3 && 'max-md:hidden')}>
                    <span className="w-11 shrink-0 text-[12px] tabular-nums text-ink-low">{dm(n.createdAt)}</span>
                    <p className="min-w-0 flex-1 text-[14px] text-ink-hi">{n.body}</p>
                    {p && <LinkChip className="hidden md:inline-block">{t('followup.linkPoint', { title: p.title })}</LinkChip>}
                  </div>
                )
              })}
            </FitList>
          )}
        </Panel>
      </div>
      <div className="contents md:flex md:min-h-0 md:flex-col md:gap-3">
        <PlayerPulse ctx={ctx} />
        <Panel grow title={t('followup.player.kpis')} className="order-4">
          {data.kpis.length === 0 ? <p className="text-[13px] text-ink">{t('followup.player.noKpis')}</p> : data.kpis.slice(0, 2).map((k, i) => (
            <div key={k.id} className={cn('flex min-h-0 flex-1 flex-col', i > 0 && 'mt-2 hidden min-[1200px]:flex')}>
              <span className="hidden md:block"><KpiHead kpi={k} value={fmt(k, lastValue(k))} /></span>
              <KpiCurve kpi={k} className="h-36 flex-none md:h-auto md:min-h-[7rem] md:flex-1" />
            </div>
          ))}
        </Panel>
      </div>
    </div>
  )
}

function PlayerPulse({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const mine = ctx.data.pulse?.mine
  const [rating, setRating] = useState<number | null>(mine?.rating ?? null)
  const [word, setWord] = useState(mine?.word ?? '')
  useEffect(() => { setRating(mine?.rating ?? null); setWord(mine?.word ?? '') }, [mine])
  const can = ctx.f.can('teamFollowupSaveMyPulse')
  const send = (skipped: boolean) => ctx.f.run('teamFollowupSaveMyPulse', ctx.groupId, { rating: skipped ? null : rating, word: skipped ? null : word.trim() || null, skipped })
  const sent = !!mine && (mine.skipped || mine.rating != null)
  return (
    <Panel title={<><span className="md:hidden">{t('followup.player.weekShort')}</span><span className="hidden md:inline">{t('followup.player.week')}</span></>}
      meta={<span className="hidden md:inline">{t('followup.player.weekMeta')}</span>} className="order-3" testId="player-pulse">
      <div className="flex items-center justify-between gap-2">
        <span className="hidden text-[14px] text-ink-hi md:inline">{t('followup.player.howWasIt')}</span>
        <span className="md:hidden"><Stars value={rating} onChange={setRating} size="lg" label={t('followup.player.howWasIt')} /></span>
        <span className="hidden md:inline"><Stars value={rating} onChange={setRating} label={t('followup.player.howWasIt')} /></span>
        <Button size="sm" className="md:hidden" onClick={() => void send(false)} disabled={!can || !rating}>{t('followup.player.send')}</Button>
      </div>
      <div className="mt-2 hidden space-y-2 md:block">
        <Input value={word} onChange={(e) => setWord(e.target.value)} maxLength={140} className="h-9 text-[13px]" placeholder={t('followup.player.word')} aria-label={t('followup.player.word')} />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={() => void send(false)} disabled={!can || !rating}>{t('followup.player.send')}</Button>
          <Button size="sm" variant="outline" onClick={() => void send(true)} disabled={!can}>{t('followup.pulse.skip')}</Button>
          {sent && <span className="text-[12px] text-ink-low">{t('followup.player.sent')}</span>}
        </div>
      </div>
    </Panel>
  )
}

export function PlayerResourcesTab({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1" data-testid="player-resources">
      <ResourcesPanel ctx={ctx} readOnly title={t('followup.player.resources')} />
    </div>
  )
}
