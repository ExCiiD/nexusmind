import { HeatmapCarousel } from '@/components/team/HeatmapCarousel'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { staleDays, type FollowupPoint, type TrackedKpi } from './followupTypes'
import { ExampleTag, FitList, KindChip, KpiCurve, LinkChip, Panel, StatusPill, useAgo, useDayMonth, useKpiFormat } from './followupUi'
import { AgendaRow, Evolution, LineComposer, PointForm, Stars, kpiOf, nextSession, pointOf, sortPoints, useSessionLine, type FollowupCtx } from './followupShared'


/** Cette semaine (maquette 45-coach-1-semaine): points + next session's agenda + recent notes | weekly pulse + 2 KPIs. */
export function FollowupWeek({ ctx }: { ctx: FollowupCtx }) {
  const { data } = ctx
  const empty = data.points.length === 0 && data.kpis.length === 0 && !nextSession(data.sessions) && !data.pulse?.players.count && !data.pulse?.coach
  if (empty) return <FollowupWeekEmpty ctx={ctx} />
  return (
    <div className="grid gap-3 md:min-h-0 md:flex-1 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" data-testid="followup-week">
      <div className="flex min-h-0 flex-col gap-3">
        <PointsCard ctx={ctx} />
        <AgendaCard ctx={ctx} />
        <RecentNotes ctx={ctx} />
      </div>
      <div className="flex min-h-0 flex-col gap-3">
        <PulseCard ctx={ctx} />
        <KpisCard ctx={ctx} />
      </div>
    </div>
  )
}

function PointsCard({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const ago = useAgo()
  const fmt = useKpiFormat()
  const [adding, setAdding] = useState(false)
  const [noting, setNoting] = useState(false)
  const open = sortPoints(ctx.data.points).filter((p) => p.status === 'todo' || p.status === 'active')
  const shown = open.slice(0, 3)
  const alert = open.map((p) => ({ p, days: staleDays(p) })).filter((x) => x.days != null).sort((a, b) => (b.days ?? 0) - (a.days ?? 0))[0]
  const alertKpi = alert ? kpiOf(ctx.data, alert.p.kpiId) : null

  const postpone = (p: FollowupPoint) => {
    const base = p.dueDate ? new Date(`${p.dueDate}T12:00:00`) : new Date()
    base.setDate(base.getDate() + 7)
    const iso = `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`
    void ctx.f.run('teamFollowupUpdatePoint', p.id, { dueDate: iso })
  }

  return (
    <Panel title={t('followup.points.title')} meta={t('followup.points.visibleMeta')} testId="followup-points"
      action={ctx.canEdit && !adding && <Button size="sm" className="h-7" onClick={() => setAdding(true)} disabled={!ctx.f.can('teamFollowupAddPoint')}><Plus className="mr-1 h-3.5 w-3.5" />{t('followup.points.add')}</Button>}>
      {adding && <PointForm ctx={ctx} onDone={() => setAdding(false)} />}
      {open.length === 0 ? (
        <SuggestPoints ctx={ctx} />
      ) : (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="t-colhead text-left [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
              <th>{t('followup.points.col.point')}</th>
              <th>{t('followup.points.col.status')}</th>
              <th>{t('followup.points.col.due')}</th>
              <th className={'hidden min-[1200px]:table-cell'}>{t('followup.points.col.kpi')}</th>
              <th>{t('followup.points.col.evolution')}</th>
              <th className="hidden min-[1200px]:table-cell">{t('followup.points.col.last')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className="border-t border-rule [&>td]:px-2 [&>td]:py-1.5">
                <td className="font-semibold text-ink-hi">{p.title}</td>
                <td><StatusPill status={p.status} stale={staleDays(p)} /></td>
                <td className="whitespace-nowrap tabular-nums text-ink">{dm(p.dueDate)}</td>
                <td className="hidden max-w-[8.5rem] text-ink min-[1200px]:table-cell">{kpiOf(ctx.data, p.kpiId)?.label ?? '—'}</td>
                <td className="max-w-[6.5rem]"><Evolution kpi={kpiOf(ctx.data, p.kpiId)} /></td>
                <td className={'hidden whitespace-nowrap text-ink min-[1200px]:table-cell'}>{ago(p.lastActivityAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open.length > shown.length && (
        <button type="button" onClick={() => ctx.goTab('points')} className="self-start pt-1 text-[12px] text-ink-low hover:text-ink">{t('followup.points.more', { n: open.length - shown.length })}</button>
      )}
      {alert && (
        <div className="mt-2 rounded-md border border-grave px-3 py-2 text-[13px] text-ink" role="status" data-testid="followup-stale-alert">
          <b className="font-semibold text-grave">{t('followup.alert.lead', { days: alert.days, title: alert.p.title })}</b>{' '}
          {alertKpi
            ? t('followup.alert.kpi', { kpi: alertKpi.label, value: fmt(alertKpi, [...alertKpi.weekly].reverse().find((v) => v != null) ?? null), target: alertKpi.target != null ? fmt(alertKpi, alertKpi.target) : '—' })
            : t('followup.alert.noKpi')}
          {ctx.canEdit && (
            noting ? (
              <LineComposer placeholder={t('followup.notes.placeholder')} action={t('common.add')} disabled={!ctx.f.can('teamFollowupAddNote')}
                onSubmit={async (body) => { const ok = await ctx.f.run('teamFollowupAddNote', ctx.groupId, { body, pointId: alert.p.id }); if (ok) setNoting(false); return ok }} />
            ) : (
              <span className="ml-1 inline-flex flex-wrap gap-1.5 align-middle">
                <Button size="sm" variant="outline" className="h-7" onClick={() => setNoting(true)}>{t('followup.alert.addNote')}</Button>
                <Button size="sm" variant="ghost" className="h-7 border border-rule" onClick={() => postpone(alert.p)} disabled={!ctx.f.can('teamFollowupUpdatePoint')}>{t('followup.alert.postpone')}</Button>
              </span>
            )
          )}
        </div>
      )}
    </Panel>
  )
}

/** No open point: a sentence, suggested points as chips, « + Point ». */
function SuggestPoints({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState<string | null>(null)
  if (title != null) return <PointForm ctx={ctx} initialTitle={title} onDone={() => setTitle(null)} />
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-ink">{t('followup.empty.points')}</p>
      {ctx.canEdit && (
        <div className="flex flex-wrap gap-1.5">
          {(['p1', 'p2', 'p3'] as const).map((k) => (
            <Button key={k} size="sm" variant="outline" className="h-7 rounded-full" onClick={() => setTitle(t(`followup.ex.${k}`))}>+ {t(`followup.ex.${k}`)}</Button>
          ))}
        </div>
      )}
    </div>
  )
}

function AgendaCard({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const line = useSessionLine()
  const ago = useAgo()
  const next = nextSession(ctx.data.sessions)
  const agenda = next ? ctx.data.agendas[next.eventId] : undefined
  const players = next ? ctx.data.attendance[next.eventId] ?? [] : []
  const notYet = players.filter((p) => !p.agendaOpened).map((p) => p.name)

  return (
    <Panel grow className="min-[1200px]:flex-initial" title={t('followup.agenda.nextTitle')} meta={next ? line(next) : undefined} testId="followup-next-agenda"
      action={next && ctx.canEdit && <Button size="sm" variant="outline" className="h-7" onClick={() => ctx.openAgenda(next.eventId)}>{t('followup.agenda.edit')}</Button>}>
      {!next ? (
        <div className="space-y-2">
          <p className="text-[13px] text-ink">{t('followup.empty.session')}</p>
          <Button size="sm" variant="outline" className="h-8" onClick={() => navigate('/planning')}>{t('followup.empty.openPlanning')}</Button>
        </div>
      ) : !agenda || agenda.items.length === 0 ? (
        <div className="space-y-2">
          <p className="text-[13px] text-ink">{t('followup.agenda.emptyFor')}</p>
          {ctx.canEdit && <Button size="sm" variant="outline" className="h-8" onClick={() => ctx.openAgenda(next.eventId)}>{t('followup.agenda.prepare')}</Button>}
        </div>
      ) : (
        <>
          {/* 07/12 audit (1024: the first line was cut under « +3 autres éléments »): one-line rows, room for one at least. */}
          <FitList className="min-h-16" more={(n) => t('followup.agenda.moreItems', { n })}>
            {agenda.items.map((it) => <AgendaRow key={it.id} item={it} oneLine />)}
          </FitList>
          <p className={'hidden shrink-0 pt-1.5 text-[12px] text-ink-low min-[1200px]:block'}>
            {agenda.visibleToPlayers
              ? [
                  agenda.visibleSince ? t('followup.agenda.visibleSince', { ago: ago(agenda.visibleSince) }) : t('followup.agenda.visible'),
                  players.length ? t('followup.agenda.openedBy', { n: agenda.openedBy.length, total: players.length }) : null,
                  notYet.length && notYet.length <= 2 ? t('followup.agenda.notYet', { names: notYet.join(', ') }) : null,
                ].filter(Boolean).join(' · ')
              : t('followup.agenda.hidden')}
          </p>
        </>
      )}
    </Panel>
  )
}

function RecentNotes({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const notes = [...ctx.data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <Panel grow title={t('followup.notes.recent')} meta={t('followup.notes.forTeam')} className="hidden min-h-[8rem] min-[1200px]:flex" testId="followup-recent-notes">
      {notes.length === 0 ? <p className="text-[13px] text-ink">{t('followup.empty.notes')}</p> : (
        <FitList more={(n) => <button type="button" className="hover:text-ink" onClick={() => ctx.goTab('notes')}>{t('followup.notes.moreLink', { n })}</button>}>
          {notes.map((n) => {
            const p = pointOf(ctx.data, n.pointId)
            return (
              <div key={n.id} className="flex items-center gap-3 border-b border-rule py-2">
                <span className="w-11 shrink-0 text-[12px] tabular-nums text-ink-low">{dm(n.createdAt)}</span>
                <p className="min-w-0 flex-1 truncate text-[14px] text-ink-hi" title={n.body}>{n.body}</p>
                {p && <LinkChip>{t('followup.linkPoint', { title: p.title })}</LinkChip>}
              </div>
            )
          })}
        </FitList>
      )}
    </Panel>
  )
}

export function PulseCard({ ctx }: { ctx: FollowupCtx }) {
  const { t, i18n } = useTranslation()
  const dm = useDayMonth()
  const pulse = ctx.data.pulse
  const [rating, setRating] = useState<number | null>(pulse?.coach?.rating ?? null)
  const [word, setWord] = useState(pulse?.coach?.word ?? '')
  const save = (skipped: boolean) => ctx.f.run('teamFollowupSavePulse', ctx.groupId, { rating: skipped ? null : rating, word: skipped ? null : word.trim() || null, skipped })
  const avg = pulse?.players.avg
  return (
    <Panel title={t('followup.pulse.title')} meta={pulse ? t('followup.pulse.week', { date: dm(pulse.weekStart) }) : undefined} testId="followup-pulse">
      {ctx.canEdit ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] text-ink-hi">{t('followup.pulse.yours')}</span>
            <Stars value={rating} onChange={setRating} label={t('followup.pulse.yours')} />
          </div>
          <Input value={word} onChange={(e) => setWord(e.target.value)} maxLength={140} className="h-9 text-[13px]" placeholder={t('followup.pulse.wordTeam')} aria-label={t('followup.pulse.wordTeam')} />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save(false)} disabled={!rating || !ctx.f.can('teamFollowupSavePulse')}>{t('followup.pulse.save')}</Button>
            <Button size="sm" variant="outline" onClick={() => void save(true)} disabled={!ctx.f.can('teamFollowupSavePulse')}>{pulse?.coach?.skipped ? `${t('followup.pulse.skip')} ✓` : t('followup.pulse.skip')}</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[14px] text-ink-hi">{t('followup.pulse.coach')}</span>
            {pulse?.coach?.skipped ? <span className="text-[12px] text-ink-low">{t('followup.pulse.skipped')}</span> : <Stars value={pulse?.coach?.rating ?? null} label={t('followup.pulse.coach')} />}
          </div>
          {pulse?.coach?.word && <p className="text-[12px] text-ink-low">« {pulse.coach.word} »</p>}
        </div>
      )}
      <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-rule pt-2">
        <span className="text-[14px] text-ink-hi">{t('followup.pulse.players')}</span>
        {pulse && pulse.players.count > 0 && avg != null ? (
          <span className="flex items-baseline gap-1.5">
            <b className="t-key">{new Intl.NumberFormat(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(avg)}</b>
            <span className="text-[12px] text-ink-low">{t('followup.pulse.answers', { n: pulse.players.count, total: pulse.players.total })}</span>
          </span>
        ) : <span className="text-[12px] text-ink-low">{t('followup.pulse.noAnswer')}</span>}
      </div>
      {pulse && pulse.players.words.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {pulse.players.words.map((w, i) => <LinkChip key={i} className="max-w-full">« {w} »</LinkChip>)}
        </div>
      )}
    </Panel>
  )
}

type KpisView = 'kpis' | 'maps'
const KPIS_VIEW_KEY = 'ascend.followup.kpisView'

function KpisCard({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const fmt = useKpiFormat()
  const kpis = ctx.data.kpis.slice(0, 2)
  // 10/12: the heatmap carousel (the same as Stats collectives › Récap), this week against the weeks before, as a second
  // view of this panel: the page keeps one screen at 1024 and 1440.
  const heats = ctx.data.heats
  const [view, setViewState] = useState<KpisView>(() => { try { return localStorage.getItem(KPIS_VIEW_KEY) === 'maps' ? 'maps' : 'kpis' } catch { return 'kpis' } })
  const setView = (v: KpisView) => { setViewState(v); try { localStorage.setItem(KPIS_VIEW_KEY, v) } catch { /* convenience */ } }
  const shown: KpisView = heats ? view : 'kpis'
  const switcher = heats && (
    <div role="tablist" aria-label={t('followup.kpis.views')} className="flex overflow-hidden rounded-md border border-rule">
      {(['kpis', 'maps'] as const).map((v) => (
        <button key={v} type="button" role="tab" aria-selected={shown === v} onClick={() => setView(v)}
          className={cn('h-7 px-2.5 text-[12px] font-medium', shown === v ? 'bg-[var(--series-gold)]/15 text-ink-hi' : 'text-ink-low hover:text-ink')}>
          {t(`followup.kpis.view.${v}`)}
        </button>
      ))}
    </div>
  )
  return (
    <Panel grow title={shown === 'maps' ? t('followup.kpis.mapsTitle') : t('followup.kpis.title')} meta={shown === 'maps' ? t('followup.kpis.mapsMeta') : t('followup.kpis.meta')} testId="followup-kpis"
      action={<>{switcher}{shown === 'kpis' && ctx.data.kpis.length > 0 && <Button size="sm" variant="outline" className="h-7" onClick={() => ctx.goTab('points')}>{t('followup.kpis.all')}</Button>}</>}>
      {shown === 'maps' && heats ? <HeatmapCarousel heats={heats.thisWeek} compare={heats.before} bare className="min-h-0 flex-1" /> : kpis.length === 0 ? (
        <KpiEmpty ctx={ctx} />
      ) : kpis.map((k, i) => (
        <div key={k.id} className={cn('flex min-h-0 flex-1 flex-col', i > 0 && 'mt-2 hidden min-[1200px]:flex')}>
          <KpiHead kpi={k} value={fmt(k, lastValue(k))} />
          <KpiCurve kpi={k} className="min-h-[7rem]" />
        </div>
      ))}
    </Panel>
  )
}

export const lastValue = (k: TrackedKpi) => [...k.weekly].reverse().find((v) => v != null) ?? null

export function KpiHead({ kpi, value }: { kpi: TrackedKpi; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[14px] font-semibold text-ink-hi">{kpi.label}</span>
      <span className="text-[14px] font-semibold tabular-nums text-[var(--series-gold)]">{value}</span>
    </div>
  )
}

/** The ghost KPI of the empty states (opacity 38 %). */
export const EXAMPLE_KPI: TrackedKpi = {
  id: 'example', key: 'example', label: '', sources: ['collective'], format: 'pct', decimals: 0, better: 'up', target: 65,
  weekly: [44, 48, 52, 55, 58, 61], pointSetWeek: 2,
}

function KpiEmpty({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <p className="text-[13px] text-ink">{t('followup.empty.kpis')}</p>
      {ctx.canEdit && <Button size="sm" variant="outline" className="h-8 self-start" onClick={() => ctx.goTab('points')}>{t('followup.empty.pickKpis')}</Button>}
      <div className="flex min-h-[6rem] flex-1 opacity-[.38]" aria-hidden><KpiCurve kpi={EXAMPLE_KPI} ghost /></div>
    </div>
  )
}

/** 45-coach-vide: four cards, each says what it is for in a sentence and offers one action, over a ghost example. */
function FollowupWeekEmpty({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [title, setTitle] = useState<string | null>(null)
  const ghostRow = 'flex min-h-9 items-center gap-3 border-b border-rule text-[13px]'
  const pulseKpi: TrackedKpi = { ...EXAMPLE_KPI, format: 'num', decimals: 1, target: null, pointSetWeek: null, weekly: [3.3, 3.5, 3.1, 3.8, 3.6, 3.9] }
  return (
    <div className="grid gap-3 md:min-h-0 md:flex-1 md:grid-cols-2 md:grid-rows-2" data-testid="followup-empty">
      <Panel title={t('followup.points.title')} action={<ExampleTag />} className="md:min-h-0">
        <p className="text-[14px] font-medium text-ink-hi">{t('followup.empty.pointsTitle')}</p>
        <p className="mt-1 text-[12px] text-ink-low">{t('followup.empty.pointsWhy')}</p>
        {ctx.canEdit && (title != null ? <PointForm ctx={ctx} initialTitle={title} onDone={() => setTitle(null)} /> : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(['p1', 'p2', 'p3'] as const).map((k) => <Button key={k} size="sm" variant="outline" className="h-7 rounded-full" onClick={() => setTitle(t(`followup.ex.${k}`))}>+ {t(`followup.ex.${k}`)}</Button>)}
            <Button size="sm" className="h-7" onClick={() => setTitle('')}><Plus className="mr-1 h-3.5 w-3.5" />{t('followup.points.add')}</Button>
          </div>
        ))}
        <div className="mt-2 min-h-0 flex-1 overflow-hidden opacity-[.38]" aria-hidden>
          {(['p1', 'p2', 'p3', 'p4', 'p5'] as const).map((k, i) => (
            <div key={k} className={ghostRow}>
              <span className="flex-1 font-semibold text-ink-hi">{t(`followup.ex.${k}`)}</span>
              <StatusPill status={i % 2 ? 'active' : 'todo'} />
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={t('followup.pulse.title')} action={<ExampleTag />} className="md:min-h-0">
        <p className="text-[14px] font-medium text-ink-hi">{t('followup.empty.pulseTitle')}</p>
        <p className="mt-1 text-[12px] text-ink-low">{t('followup.empty.pulseWhy')}</p>
        <div className="mt-2 flex min-h-[6rem] flex-1 opacity-[.38]" aria-hidden><KpiCurve kpi={pulseKpi} ghost /></div>
      </Panel>
      <Panel title={t('followup.agenda.nextShort')} action={<ExampleTag />} className="md:min-h-0">
        <p className="text-[14px] font-medium text-ink-hi">{t('followup.empty.sessionTitle')}</p>
        <p className="mt-1 text-[12px] text-ink-low">{t('followup.empty.sessionWhy')}</p>
        <Button size="sm" variant="outline" className="mt-2 h-8 self-start" onClick={() => navigate('/planning')}>{t('followup.empty.openPlanning')}</Button>
        <div className="mt-2 min-h-0 flex-1 overflow-hidden opacity-[.38]" aria-hidden>
          {(['vod', 'point', 'resource', 'text', 'vod'] as const).map((kind, i) => (
            <div key={i} className={ghostRow}><KindChip kind={kind} /><span className="flex-1 text-ink-hi">{t(`followup.ex.a${i + 1}`)}</span></div>
          ))}
        </div>
      </Panel>
      <Panel title={t('followup.kpis.title')} action={<ExampleTag />} className="md:min-h-0">
        <p className="text-[14px] font-medium text-ink-hi">{t('followup.empty.kpisTitle')}</p>
        <p className="mt-1 text-[12px] text-ink-low">{t('followup.empty.kpisWhy')}</p>
        {ctx.canEdit && <Button size="sm" variant="outline" className="mt-2 h-8 self-start" onClick={() => ctx.goTab('points')}>{t('followup.empty.pickKpis')}</Button>}
        <div className="mt-2 flex min-h-[6rem] flex-1 opacity-[.38]" aria-hidden><KpiCurve kpi={EXAMPLE_KPI} ghost /></div>
      </Panel>
    </div>
  )
}
