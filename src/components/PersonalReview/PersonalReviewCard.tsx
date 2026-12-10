import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ClipboardCheck, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { fmtDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { isoDay } from '@/components/ui/date-picker'
import { autoSessionGoals, planDeadline, planPhase, REVIEW_STEPS, type PersonalReviewRow } from '@/lib/personalReviewCore'
import { PersonalReviewHelp } from './PersonalReviewHelp'

const panel = 'panel-surface flex flex-col gap-3 rounded-lg border border-rule p-4'

function lpText(delta: number | null) {
  return delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta} LP`
}

/**
 * Mon plan › Mon bilan (10/12/2026): the latest personal review read back (focus, plan with its deadlines, what the
 * automatic sessions take from it), the button to write a new one, and the history of the previous ones. The blocks flow
 * in the tab's columns like the other tabs (`flow`); with no review yet, one block explains and starts it.
 */
export function PersonalReviewTab({ flow }: { flow: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const cats = useLocalizedFundamentals()
  const [rows, setRows] = useState<PersonalReviewRow[] | null>(null)
  const [deleting, setDeleting] = useState<PersonalReviewRow | null>(null)
  const load = useCallback(() => {
    if (!window.api.personalReviewList) { setRows([]); return }
    window.api.personalReviewList().then(setRows).catch(() => setRows([]))
  }, [])
  useEffect(() => { load() }, [load])

  const names = useMemo(() => {
    const f = new Map<string, string>()
    const k = new Map<string, string>()
    for (const c of cats) for (const x of c.fundamentals) {
      f.set(x.id, x.label)
      for (const kpi of [...x.kpis, ...(x.subcategories ?? []).flatMap((s) => s.kpis)]) k.set(`${x.id}:${kpi.id}`, kpi.label)
    }
    return { f: (id: string | null) => (id ? f.get(id) ?? id : ''), k: (fid: string | null, kid: string) => k.get(`${fid}:${kid}`) ?? kid }
  }, [cats])

  if (rows === null) return null
  const draft = rows.find((r) => r.status === 'draft') ?? null
  const done = rows.filter((r) => r.status === 'done')
  const latest = done[0] ?? null
  const today = isoDay(new Date())
  const start = (
    <Button onClick={() => navigate(draft ? `/plan/bilan/${draft.id}` : '/plan/bilan')} data-testid="personal-review-start">
      <ClipboardCheck className="mr-1.5 h-4 w-4" />{t(draft ? 'personalReview.card.resume' : 'personalReview.card.start')}
    </Button>
  )

  if (!latest) {
    return (
      <section className={cn(panel, 'max-w-3xl')} aria-label={t('personalReview.card.title')} data-testid="personal-review-empty">
        <div className="flex items-center gap-2"><h2 className="t-section">{t('personalReview.card.title')}</h2><PersonalReviewHelp /></div>
        <p className="text-sm text-ink">{t('personalReview.card.emptyIntro')}</p>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-low">
          {REVIEW_STEPS.map((s, i) => <li key={s}>{i + 1}. {t(`personalReview.steps.${s}.title`)}</li>)}
        </ul>
        {draft && <p className="text-xs text-ink-low">{t('personalReview.card.draftSaved', { date: fmtDate(Date.parse(draft.updatedAt)) })}</p>}
        <div>{start}</div>
      </section>
    )
  }

  const c = latest.content
  const goals = autoSessionGoals(c, today)
  return (
    <>
      <div className={flow}>
        <section className={panel} aria-label={t('personalReview.card.latest')} data-testid="personal-review-latest">
          <div className="flex items-center gap-2">
            <h2 className="t-section">{t('personalReview.card.latest')}</h2>
            <PersonalReviewHelp />
            <span className="ml-auto text-xs text-ink-low tabular-nums">{latest.completedAt ? fmtDate(Date.parse(latest.completedAt)) : ''}</span>
          </div>
          <p className={cn('font-display text-3xl font-extrabold tabular-nums', (latest.lpDelta ?? 0) > 0 ? 'text-win' : (latest.lpDelta ?? 0) < 0 ? 'text-fatale' : 'text-ink-hi')}>
            {lpText(latest.lpDelta)}
            <span className="ml-2 align-middle text-xs font-normal text-ink-low">{latest.lpFrom === 'season' ? t('personalReview.lp.sinceSeason') : t('personalReview.lp.sinceReview')}</span>
          </p>
          {(c.retrospective.costMe || c.retrospective.wentWell) && (
            <p className="line-clamp-3 text-sm text-ink">{c.retrospective.costMe || c.retrospective.wentWell}</p>
          )}
          <div className="flex flex-wrap gap-2">
            {start}
            <Button variant="outline" onClick={() => navigate(`/plan/bilan/${latest.id}`)}>{t('personalReview.card.open')}</Button>
          </div>
          {draft && <p className="text-xs text-ink-low">{t('personalReview.card.draftSaved', { date: fmtDate(Date.parse(draft.updatedAt)) })}</p>}
        </section>

        <section className={panel} aria-label={t('personalReview.card.focusTitle')}>
          <h2 className="t-section">{t('personalReview.card.focusTitle')}</h2>
          <ul className="space-y-1.5 text-sm">
            {c.focus.map((f) => (
              <li key={f.id} className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-ink-hi">{f.kpiId ? names.k(f.fundamentalId, f.kpiId) : f.text}
                  {f.fundamentalId && <span className="text-xs text-ink-low"> · {names.f(f.fundamentalId)}</span>}</span>
                <span className="shrink-0 text-xs text-ink-low">{t(`personalReview.focus.judge.${f.judge}`)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={panel} aria-label={t('personalReview.card.planTitle')}>
          <h2 className="t-section">{t('personalReview.card.planTitle')}</h2>
          <ol className="space-y-2 text-sm">
            {[...c.plan].sort((a, b) => a.startOn.localeCompare(b.startOn)).map((p) => {
              const phase = planPhase(p, today)
              return (
                <li key={p.id} className={cn('rounded-md border px-3 py-2', phase === 'current' ? 'border-brand' : 'border-rule', phase === 'past' && 'opacity-60')}>
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink-hi">{names.f(p.fundamentalId)}</span>
                    <span className="shrink-0 text-xs text-ink-low">{t(`personalReview.card.phase.${phase}`)}</span>
                  </p>
                  <p className="text-xs text-ink-low tabular-nums">{t('personalReview.card.window', { from: fmtDate(Date.parse(`${p.startOn}T12:00:00`)), to: fmtDate(Date.parse(`${planDeadline(p.startOn, p.weeks)}T12:00:00`)), count: p.weeks })}</p>
                  {p.kpiIds.length > 0 && <p className="text-xs text-ink">{p.kpiIds.map((k) => names.k(p.fundamentalId, k)).join(' · ')}</p>}
                  {p.note && <p className="text-xs text-ink">{p.note}</p>}
                </li>
              )
            })}
          </ol>
          {goals && (
            <p className="border-t border-rule pt-2 text-xs text-ink-low" data-testid="personal-review-session-goals">
              {t('personalReview.card.sessionGoals', { list: [...goals.objectiveIds.map((id) => names.f(id)), ...goals.customObjectives.map((o) => o.text)].join(', ') })}
            </p>
          )}
        </section>

        {done.length > 1 && (
          <section className={panel} aria-label={t('personalReview.card.historyTitle')} data-testid="personal-review-history">
            <h2 className="t-section">{t('personalReview.card.historyTitle')}</h2>
            <ul className="space-y-1">
              {done.slice(1).map((r) => (
                <li key={r.id} className="flex items-center gap-2 text-sm">
                  <button type="button" onClick={() => navigate(`/plan/bilan/${r.id}`)} className="flex min-w-0 flex-1 items-baseline gap-3 rounded px-1 py-1 text-left hover:bg-raised">
                    <span className="w-16 shrink-0 text-xs text-ink-low tabular-nums">{r.completedAt ? fmtDate(Date.parse(r.completedAt)) : ''}</span>
                    <span className={cn('w-16 shrink-0 font-semibold tabular-nums', (r.lpDelta ?? 0) > 0 ? 'text-win' : (r.lpDelta ?? 0) < 0 ? 'text-fatale' : 'text-ink-hi')}>{lpText(r.lpDelta)}</span>
                    <span className="min-w-0 truncate text-ink">{[...new Set(r.content.plan.map((p) => names.f(p.fundamentalId)))].join(' · ')}</span>
                  </button>
                  <Button variant="ghost" size="icon" aria-label={t('personalReview.card.delete')} title={t('personalReview.card.delete')} onClick={() => setDeleting(r)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <ConfirmDialog open={!!deleting} onOpenChange={(o) => { if (!o) setDeleting(null) }} title={t('personalReview.card.deleteTitle')}
        description={t('personalReview.card.deleteDesc')}
        onConfirm={() => { if (deleting) void window.api.personalReviewDelete?.(deleting.id).then(load); setDeleting(null) }} />
    </>
  )
}
