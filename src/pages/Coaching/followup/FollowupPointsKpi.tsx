import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { staleDays, type PointStatus, type TrackedKpi } from './followupTypes'
import { KpiCurve, Panel, StatusPill, kpiReading, useAgo, useDayMonth, useKpiFormat } from './followupUi'
import { Evolution, PointForm, kpiOf, sortPoints, type FollowupCtx } from './followupShared'
import { lastValue } from './FollowupWeek'
import { FollowKpiPicker } from './FollowupKpiPicker'

type Filter = 'all' | 'active' | 'reached'

/** Points et KPI (maquette 45-coach-2-points-kpi): the full points table, 4 KPI cards with their curve, « Ajouter un KPI suivi ». */
export function FollowupPointsKpi({ ctx }: { ctx: FollowupCtx }) {
  const { t } = useTranslation()
  const dm = useDayMonth()
  const ago = useAgo()
  const [filter, setFilter] = useState<Filter>('all')
  const [adding, setAdding] = useState(false)
  const points = sortPoints(ctx.data.points).filter((p) => filter === 'all' || (filter === 'reached' ? p.status === 'reached' : p.status === 'active' || p.status === 'todo'))
  const staleCount = ctx.data.points.filter((p) => staleDays(p) != null).length

  return (
    <div className="flex flex-col gap-3 md:min-h-0 md:flex-1" data-testid="followup-points-kpi">
      <Panel title={t('followup.points.title')} testId="followup-points-table"
        meta={[t('followup.points.count', { count: ctx.data.points.length }), staleCount ? t('followup.points.staleCount', { n: staleCount }) : null].filter(Boolean).join(' · ')}
        action={
          <>
            {(['all', 'active', 'reached'] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                className={cn('h-7 rounded-full border px-3 text-[12px] font-medium', filter === f ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule-strong text-ink-low hover:text-ink')}>
                {t(`followup.points.filter.${f}`)}
              </button>
            ))}
            {ctx.canEdit && <Button size="sm" className="h-7" onClick={() => setAdding(true)} disabled={!ctx.f.can('teamFollowupAddPoint')}><Plus className="mr-1 h-3.5 w-3.5" />{t('followup.points.add')}</Button>}
          </>
        }>
        {adding && <PointForm ctx={ctx} onDone={() => setAdding(false)} />}
        {points.length === 0 ? <p className="text-[13px] text-ink">{t('followup.empty.points')}</p> : (
          <div className="max-h-[6.75rem] overflow-y-auto xl:max-h-[13.5rem]">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="t-colhead text-left [&>th]:px-2 [&>th]:py-1.5 [&>th]:font-medium">
                  <th>{t('followup.points.col.point')}</th>
                  <th>{t('followup.points.col.status')}</th>
                  <th>{t('followup.points.col.due')}</th>
                  <th>{t('followup.points.col.kpi')}</th>
                  <th>{t('followup.points.col.evolution')}</th>
                  <th className={'hidden min-[1200px]:table-cell'}>{t('followup.points.col.last')}</th>
                  {ctx.canEdit && <th className="w-8" />}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.id} className="border-t border-rule [&>td]:px-2 [&>td]:py-1.5">
                    <td className="font-semibold text-ink-hi">{p.title}</td>
                    <td>
                      {ctx.canEdit ? (
                        <label className="relative inline-flex">
                          <StatusPill status={p.status} stale={staleDays(p)} />
                          <select value={p.status} aria-label={t('followup.points.col.status')} className="absolute inset-0 cursor-pointer opacity-0"
                            onChange={(e) => void ctx.f.run('teamFollowupUpdatePoint', p.id, { status: e.target.value as PointStatus })} disabled={!ctx.f.can('teamFollowupUpdatePoint')}>
                            {(['todo', 'active', 'reached', 'dropped'] as const).map((s) => <option key={s} value={s}>{t(`followup.status.${s}`)}</option>)}
                          </select>
                        </label>
                      ) : <StatusPill status={p.status} stale={staleDays(p)} />}
                    </td>
                    <td className="tabular-nums text-ink">{dm(p.dueDate)}</td>
                    <td className="text-ink">{kpiOf(ctx.data, p.kpiId)?.label ?? '—'}</td>
                    <td><Evolution kpi={kpiOf(ctx.data, p.kpiId)} /></td>
                    <td className={'hidden whitespace-nowrap text-ink min-[1200px]:table-cell'}>{ago(p.lastActivityAt)}</td>
                    {ctx.canEdit && (
                      <td><Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t('followup.points.delete')} onClick={() => void ctx.f.run('teamFollowupDeletePoint', p.id)} disabled={!ctx.f.can('teamFollowupDeletePoint')}><Trash2 className="h-3.5 w-3.5" /></Button></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className={'grid gap-3 md:min-h-0 md:flex-1 sm:grid-cols-2 min-[1200px]:grid-cols-4'}>
        {ctx.data.kpis.length === 0
          ? <p className="text-[13px] text-ink-low sm:col-span-2">{t('followup.empty.kpisWhy')}</p>
          : ctx.data.kpis.slice(0, 4).map((k, i) => <KpiCard key={k.id} kpi={k} ctx={ctx} className={i >= 2 ? 'hidden min-[1200px]:flex' : undefined} />)}
      </div>

      {ctx.canEdit && <FollowKpiPicker ctx={ctx} />}
    </div>
  )
}

function KpiCard({ kpi, ctx, className }: { kpi: TrackedKpi; ctx: FollowupCtx; className?: string }) {
  const { t } = useTranslation()
  const fmt = useKpiFormat()
  const r = kpiReading(kpi)
  const point = ctx.data.points.find((p) => p.kpiId === kpi.id) ?? null
  const stale = point ? staleDays(point) : null
  const sources = kpi.sources.map((s) => t(`followup.kpis.source.${s}`)).join(' · ')
  return (
    <section className={cn('flex min-h-[14.5rem] flex-col rounded-lg border border-rule bg-surface px-3.5 py-3 xl:min-h-[16rem]', className)} data-testid="followup-kpi-card">
      <header className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 font-condensed text-[15px] font-bold leading-5 text-ink-hi">{kpi.label}</h3>
        {ctx.canEdit && <Button size="icon" variant="ghost" className="-mr-1.5 -mt-1 h-7 w-7" aria-label={t('followup.kpis.unfollow')} onClick={() => void ctx.f.run('teamFollowupUnfollowKpi', kpi.id)} disabled={!ctx.f.can('teamFollowupUnfollowKpi')}><X className="h-3.5 w-3.5" /></Button>}
      </header>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cn('t-key tabular-nums', r.good === false || r.good == null ? 'text-grave' : 'text-[var(--series-gold)]')}>{fmt(kpi, lastValue(kpi))}</span>
        <span className="truncate text-[12px] text-ink-low">{sources}</span>
      </div>
      <KpiCurve kpi={kpi} className="mt-1 min-h-[7rem]" />
      <div className="mt-1 shrink-0 text-[12px] leading-[18px] text-ink-low">
        <p>
          {r.delta == null ? t('followup.kpis.noData') : r.good == null
            ? <><b className="font-semibold text-ink-hi">{t('followup.kpis.noProgress')}</b> {t('followup.kpis.sincePoint', { n: r.weeks })}</>
            : <><b className="font-semibold text-ink-hi">{fmt({ ...kpi, format: 'signed' }, r.delta)}{kpi.format === 'pct' ? ` ${t('followup.kpis.pts')}` : ''}</b> {t('followup.kpis.sincePoint', { n: r.weeks })}</>}
        </p>
        <p>
          {stale && point ? t('followup.kpis.stalePoint', { title: point.title, days: stale })
            : r.weeksToTarget != null ? (r.weeksToTarget === 0 ? t('followup.kpis.reached') : t('followup.kpis.toTarget', { n: r.weeksToTarget }))
            : kpi.target != null ? t('followup.kpis.offPace') : t('followup.kpis.noTarget')}
        </p>
      </div>
    </section>
  )
}
