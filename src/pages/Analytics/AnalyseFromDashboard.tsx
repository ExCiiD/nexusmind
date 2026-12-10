import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FootprintRadar } from '@/components/Charts/FootprintRadar'
import { buildFundamentalsRadar, overallRadarScore, radarAxesForRole } from '@/lib/fundamentalsRadarCore'
import { currentReference } from '@/lib/rankReference'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useProgress } from '@/hooks/useProgress'
import { nf, appLocale } from '@/lib/format'
import { cn } from '@/lib/utils'

/*
 * What left the dashboard for Statistiques › Analyse (DIRECTION « Lot 14 », table « Ce qui quitte le tableau de
 * bord »), laid out in tabs by Lot 16 rév. 2 (StatsSections): the « Progrès » lines (tab « Ta semaine ») and the
 * complete performance footprint with its breakdown dialog (tab « Profil »). The weekly assistant, its Codex priority
 * and the coaching patterns are placed by StatsSections itself. Nothing was deleted.
 */

/** « Progrès sur ton objectif »: the best mistake going down, and the weekly review streak. */
export function ProgressBlock({ title }: { title?: React.ReactNode }) {
  const { t } = useTranslation()
  const progress = useProgress({}).data ?? null
  const streak = useCachedQuery<{ weeks: number; minPerWeek: number; thisWeek: number } | null>('games:review-streak', async () => (window.api.reviewStreakGet ? await window.api.reviewStreakGet() : null)).data ?? null
  const better = (progress?.mistakes ?? []).filter((m) => m.trend.better && m.trend.previous != null && m.trend.recent != null).sort((a, b) => (b.trend.previous! - b.trend.recent!) - (a.trend.previous! - a.trend.recent!))[0]
  if (!better && !(streak && streak.weeks > 0)) return null
  return (
    <section className="space-y-1" aria-label={t('dashboard.progress.title')}>
      {title}
      {better && (
        <p className="text-sm text-ink">
          {better.label}{' '}
          <span className="st-num text-[24px] font-bold leading-none tabular-nums text-ink-hi">{nf(better.trend.previous!, 1)}</span>
          <span className="mx-1 text-ink-low" aria-hidden>→</span>
          <span className="st-num text-[24px] font-bold leading-none tabular-nums text-win">{nf(better.trend.recent!, 1)}</span>{' '}
          <span className="text-xs text-ink-low">{t('dashboard.progress.perGame', { count: progress!.window })}</span>
        </p>
      )}
      {streak && streak.weeks > 0 && <p className="text-xs text-ink-low">{t('dashboard.progress.streak', { count: streak.weeks, min: streak.minPerWeek })}</p>}
    </section>
  )
}

function fmtNum(v: number | null): string {
  // Large values (gold, XP) read better as whole numbers: 6 277 g, not 6 277.4.
  return v != null ? v.toLocaleString(appLocale(), { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 }) : '—'
}

/**
 * « Empreinte », complete (tab « Profil »): the recent form (last 15 games, gold) over the longer snapshot (last 40,
 * dashed), large and centred, the values on hover / tap (the 9-figure list is gone: DIRECTION Lot 16), the weakest axis
 * named with its move, and the breakdown dialog. Desktop only (local Riot reads); loads on its own.
 */
export function ProfileFootprint({ role }: { role: string | null }) {
  const { t } = useTranslation()
  const radar = useCachedQuery<{ recent: any; recentGameCount: number; snapshot: any; snapshotGameCount: number } | null>(
    'games:radar', () => window.api.getFundamentalsRadar(),
  )
  const data = radar.error ? null : radar.data
  const [showModal, setShowModal] = useState(false)
  const [active, setActive] = useState<string | null>(null)
  const touch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none)').matches

  if (data === undefined) {
    return <p className="flex items-center gap-2 p-2 text-sm text-ink-low"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t('dashboard.radar.loading')}</p>
  }
  if (!data) return <p className="p-2 text-sm text-ink-low">{t('dashboard.v3.print.none')}</p>

  const reference = currentReference()
  const points = buildFundamentalsRadar(data.recent, data.snapshot, radarAxesForRole(role), reference ? { table: reference, role } : null)
    .map((p) => ({ ...p, label: t(`dashboard.radar.axis.${p.key}`, { defaultValue: p.label }) }))
  const score = overallRadarScore(points)
  const weakest = points.filter((p) => p.recentScore != null).sort((x, y) => (x.recentScore ?? 0) - (y.recentScore ?? 0))[0] ?? null
  const counts = { recent: data.recentGameCount || 15, older: data.snapshotGameCount || 40 }
  const move = weakest && weakest.snapshotScore != null && weakest.recentScore != null ? weakest.recentScore - weakest.snapshotScore : null

  return (
    <>
      <div className="flex h-full min-h-0 flex-col items-center gap-2 text-center">
        <p className="text-xs text-ink-low">
          {score !== null && t('dashboard.radar.score', { score })}
          {reference && points.some((p) => p.scale === 'percentile') && <span title={t('refonte.reference.help')}>{score !== null && ' · '}{t('dashboard.radar.percentileOf', { label: t(`refonte.reference.${reference.source}`) })}</span>}
        </p>
        {/* Contre-audit N8 (10/12): under 1280 px the narrow column draws the radar ~190 px high; the box no longer reserves 240. */}
        <div className="relative min-h-[190px] w-full flex-1 xl:min-h-[240px]">
          <FootprintRadar points={points} counts={counts} weakest={weakest?.key ?? null} active={active} onActive={setActive} maxLabelPx={14} />
        </div>
        <p className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-ink-low">
          <span className="flex items-center gap-1.5 whitespace-nowrap"><span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[var(--series-gold)] bg-[color-mix(in_srgb,var(--series-gold)_30%,transparent)]" />{t('dashboard.radar.recentLabel', { count: data.recentGameCount })}</span>
          <span className="flex items-center gap-1.5 whitespace-nowrap"><span className="inline-block h-0 w-4 border-t border-dashed border-[var(--text-low)]" />{t('dashboard.radar.snapshotLabel', { count: data.snapshotGameCount })}</span>
        </p>
        {weakest && (
          <p className="text-sm text-ink">
            {t('dashboard.v3.print.weakestLead')} <b className="font-semibold text-grave">{weakest.label}</b> ({weakest.recentScore}).
            {move != null && move !== 0 && <> {t(move < 0 ? 'statsSections.profile.falls' : 'statsSections.profile.rises', { older: weakest.snapshotScore, count: counts.older })}</>}
          </p>
        )}
        <p className="text-xs text-ink-low">
          {touch ? t('dashboard.v3.print.hintTap') : t('dashboard.v3.print.hintHover')}{' '}
          <button type="button" onClick={() => setShowModal(true)} className="font-medium text-ink hover:text-ink-hi hover:underline">{t('dashboard.radar.fullBreakdown')}</button>
        </p>
      </div>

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
