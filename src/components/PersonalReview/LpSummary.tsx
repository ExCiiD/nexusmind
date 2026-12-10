import { useTranslation } from 'react-i18next'
import { GamePanel } from '@/components/ui/game-controls'
import { fmtDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { PersonalReviewContext } from '@/lib/personalReviewCore'

/**
 * LP won or lost since the previous review (Rétrospection). A finished review shows what it froze; a draft shows the
 * count up to now. Unranked or never read: says so instead of a zero. `row`: one strip (the figure, then its details).
 */
export function LpSummary({ ctx, frozen, className, row = false }: {
  ctx: PersonalReviewContext | null
  frozen: { lpDelta: number | null; lpFrom: 'review' | 'season' | null; completedAt: string | null } | null
  className?: string
  row?: boolean
}) {
  const { t } = useTranslation()
  const delta = frozen ? frozen.lpDelta : ctx?.lp.delta ?? null
  const from = frozen ? frozen.lpFrom : ctx?.lp.from ?? null
  const lp = ctx?.lp
  const current = ctx?.current
  return (
    <GamePanel title={t('personalReview.lp.title')} className={className}>
      <div data-testid="review-lp" className={cn(row && 'flex flex-wrap items-center gap-x-6 gap-y-1')}>
        {delta == null ? (
          <p className="text-sm text-ink-low">{t(from ? 'personalReview.lp.unknown' : 'personalReview.lp.noBase')}</p>
        ) : (
          <p className={cn('font-display text-4xl font-extrabold leading-none tabular-nums', delta > 0 ? 'text-win' : delta < 0 ? 'text-fatale' : 'text-ink-hi')}>
            {delta > 0 ? '+' : ''}{delta} <span className="text-lg font-bold">LP</span>
          </p>
        )}
        <div className={cn(row ? 'min-w-0' : 'mt-1')}>
          {from && (
            <p className="text-xs text-ink-low">
              {from === 'review' ? t('personalReview.lp.sinceReview') : t('personalReview.lp.sinceSeason')}
              {!frozen && lp?.since ? ` · ${fmtDate(lp.since)}` : ''}
            </p>
          )}
          {!frozen && lp?.games != null && lp.games > 0 && (
            <p className="mt-1 text-sm text-ink tabular-nums">{t('personalReview.lp.games', { count: lp.games, wins: lp.wins, losses: lp.losses })}</p>
          )}
          {!frozen && current && (
            <p className="mt-1 text-sm text-ink">{t('personalReview.lp.now', { rank: `${t(`team.lft.tiers.${current.tier}`)}${current.division ? ` ${current.division}` : ''} · ${current.lp} LP` })}</p>
          )}
        </div>
        <p className={cn('text-xs text-ink-low', row ? 'ml-auto max-w-sm' : 'mt-3')}>{t('personalReview.lp.hint')}</p>
      </div>
    </GamePanel>
  )
}
