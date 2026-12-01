import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AssistantCard } from '@/components/Assistant/AssistantCard'
import { WeeklyCodex } from '@/components/MicroReview/WeeklyCodex'
import { CoachingPatternCard } from '@/components/Coaching/CoachingPatternCard'
import { FundamentalsRadarChart } from '@/components/Charts/FundamentalsRadarChart'
import { buildFundamentalsRadar, overallRadarScore, radarAxesForRole } from '@/lib/fundamentalsRadarCore'
import { currentReference } from '@/lib/rankReference'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useProgress } from '@/hooks/useProgress'
import { useUserStore } from '@/store/useUserStore'
import { nf, appLocale } from '@/lib/format'
import { cn } from '@/lib/utils'

/**
 * What left the dashboard for Analyse (DIRECTION « Lot 14 », table « Ce qui quitte le tableau de bord »): the full
 * weekly assistant (drivers, best / worst, Codex priority), the complete performance footprint (9 values, recent vs
 * snapshot, the breakdown dialog), the coaching patterns and the « Progrès » lines. Nothing was deleted: the
 * dashboard keeps the essentials and links here.
 */
export function AnalyseFromDashboard() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  if (!user) return null
  return (
    <section id="semaine" aria-label={t('dashboard.v3.analyse.title')} className="grid items-start gap-6 xl:grid-cols-12">
      <div className="space-y-6 xl:col-span-7">
        <AssistantCard moment="weekly" footer={<WeeklyCodex role={user.mainRole} />} />
        <ProgressBlock />
        <div className="empty:hidden"><CoachingPatternCard /></div>
      </div>
      <div className="xl:col-span-5">
        <FundamentalsRadarCard role={user.mainRole} />
      </div>
    </section>
  )
}

/** « Progrès »: the best mistake going down, and the weekly review streak. */
function ProgressBlock() {
  const { t } = useTranslation()
  const progress = useProgress({}).data ?? null
  const streak = useCachedQuery<{ weeks: number; minPerWeek: number; thisWeek: number } | null>('games:review-streak', async () => (window.api.reviewStreakGet ? await window.api.reviewStreakGet() : null)).data ?? null
  const better = (progress?.mistakes ?? []).filter((m) => m.trend.better && m.trend.previous != null && m.trend.recent != null).sort((a, b) => (b.trend.previous! - b.trend.recent!) - (a.trend.previous! - a.trend.recent!))[0]
  if (!better && !(streak && streak.weeks > 0)) return null
  return (
    <section className="space-y-2 border-t border-rule pt-4" aria-label={t('dashboard.progress.title')}>
      <h2 className="t-section">{t('dashboard.progress.title')}</h2>
      {better && (
        <div>
          <p className="text-sm text-ink">{better.label}</p>
          <p className="t-key tabular-nums text-win">{nf(better.trend.previous!, 1)} {'→'} {nf(better.trend.recent!, 1)} <span className="text-sm font-normal text-ink-low">{t('dashboard.progress.perGame', { count: progress!.window })}</span></p>
        </div>
      )}
      {streak && streak.weeks > 0 && <p className="text-sm text-ink-low">{t('dashboard.progress.streak', { count: streak.weeks, min: streak.minPerWeek })}</p>}
    </section>
  )
}

function fmtNum(v: number | null): string {
  // Large values (gold, XP) read better as whole numbers: 6 277 g, not 6 277.4.
  return v != null ? v.toLocaleString(appLocale(), { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }) : '—'
}

/**
 * « Empreinte des fondamentaux », complete: the user's recent form (last 15 games) against their longer snapshot
 * (last 40), on the role's 9 axes, with the values and the breakdown dialog. Desktop only (local Riot reads); loads on
 * its own so a slow Riot round-trip never blocks the page. The dashboard shows the simplified one (one shape).
 */
function FundamentalsRadarCard({ role }: { role: string | null }) {
  const { t } = useTranslation()
  const radar = useCachedQuery<{ recent: any; recentGameCount: number; snapshot: any; snapshotGameCount: number } | null>(
    'games:radar', () => window.api.getFundamentalsRadar(),
  )
  const data = radar.error ? null : radar.data
  const [showModal, setShowModal] = useState(false)

  if (data === undefined) {
    return (
      <section className="flex min-h-[22rem] items-center gap-2 border-t border-rule p-2 text-sm text-ink-low">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {t('dashboard.radar.loading')}
      </section>
    )
  }
  if (!data) return null

  const reference = currentReference()
  const points = buildFundamentalsRadar(data.recent, data.snapshot, radarAxesForRole(role), reference ? { table: reference, role } : null)
    .map((p) => ({ ...p, label: t(`dashboard.radar.axis.${p.key}`, { defaultValue: p.label }) }))
  const score = overallRadarScore(points)
  const weakest = points.filter((p) => p.recentScore != null).sort((x, y) => (x.recentScore ?? 0) - (y.recentScore ?? 0))[0] ?? null

  return (
    <>
      <section className="space-y-3 border-t border-rule pt-4" aria-label={t('dashboard.radar.title')}>
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="t-section">{t('dashboard.radar.title')}</h2>
          {score !== null && <span className="text-xs text-ink-low">{t('dashboard.radar.score', { score })}</span>}
        </div>
        {reference && points.some((p) => p.scale === 'percentile') && <p className="text-xs text-ink-low" title={t('refonte.reference.help')}>{t('dashboard.radar.percentileOf', { label: t(`refonte.reference.${reference.source}`) })}</p>}
        <FundamentalsRadarChart points={points} />
        <ul className="text-[13px] font-medium">
          {points.map((p) => (
            <li key={p.key} className="flex items-baseline justify-between gap-3 py-0.5">
              <span className="text-ink">{p.label}</span>
              <span className={cn('tabular-nums', weakest && p.key === weakest.key ? 'text-grave' : 'text-ink-hi')}>{p.recentScore ?? '—'}</span>
            </li>
          ))}
        </ul>
        {weakest && <p className="text-xs text-ink-low">{t('dashboard.radar.weakest', { axis: weakest.label, score: weakest.recentScore })}</p>}
        <div className="flex items-center gap-4 text-xs text-ink-low">
          <span className="flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-ink-hi" />{t('dashboard.radar.recentLabel', { count: data.recentGameCount })}</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-0 w-4 border-t border-dashed border-field" />{t('dashboard.radar.snapshotLabel', { count: data.snapshotGameCount })}</span>
        </div>
        <button type="button" onClick={() => setShowModal(true)} className="text-sm font-medium text-ink hover:text-ink-hi hover:underline">{t('dashboard.radar.fullBreakdown')}</button>
      </section>

      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('dashboard.radar.modalTitle')}</DialogTitle>
          </DialogHeader>
          <div className="max-h-[60vh] space-y-2 overflow-y-auto">
            {points.map((p) => {
              const diff = p.recentScore != null && p.snapshotScore != null ? p.recentScore - p.snapshotScore : null
              return (
                <div key={p.key} className="rounded-lg border border-hextech-border-dim bg-hextech-elevated p-3">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-hextech-text-bright">{p.label}</span>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-hextech-text-dim">
                        {fmtNum(p.snapshotRaw)}{p.unit} → <span className="text-hextech-text-bright">{fmtNum(p.recentRaw)}{p.unit}</span>
                      </span>
                      {diff !== null && (
                        <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold', diff >= 0 ? 'bg-hextech-green/15 text-hextech-green' : 'bg-hextech-red/15 text-hextech-red')}>
                          {diff >= 0 ? `+${diff}` : diff} pts
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="relative h-2 w-full overflow-hidden rounded-full bg-hextech-elevated">
                    <div className="absolute inset-y-0 left-0 rounded-full bg-slate-500/40" style={{ width: `${p.snapshotScore ?? 0}%` }} />
                    <div
                      className={cn('absolute inset-y-0 left-0 rounded-full', (p.recentScore ?? 0) >= 75 ? 'bg-hextech-green' : (p.recentScore ?? 0) >= 50 ? 'bg-hextech-gold' : 'bg-hextech-red')}
                      style={{ width: `${p.recentScore ?? 0}%`, opacity: 0.9 }}
                    />
                  </div>
                  {p.recentParts && (
                    <p className="mt-1.5 font-mono text-[10px] text-hextech-text-dim">
                      {p.recentParts
                        .map((part) => `${t(`dashboard.radar.parts.${part.key}`)} ${fmtNum(Math.round(part.value))}${part.weight === 1 ? '' : ` × ${nf(part.weight)}`}`)
                        .join(' + ')}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
          <DialogFooter>
            <Button onClick={() => setShowModal(false)}>{t('common.close')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
