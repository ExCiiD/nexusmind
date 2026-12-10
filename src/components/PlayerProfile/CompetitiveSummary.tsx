import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Swords } from 'lucide-react'
import { cn } from '@/lib/utils'
import { careerTotals, statLine, tournamentLines } from '@/lib/playerProfileStatsCore'
import { Kpi, box, fmt } from './shared'
import type { CompetitiveState } from './usePlayerCompetitive'

/**
 * Mon profil › « Compétition » (v2.0 audit, 07/12: the left column ended in a gap): the tournaments and scrims in four
 * figures, each half opening its tab. Nothing while the stats are not served (the tabs say why).
 */
export function CompetitiveSummary({ state, onOpen, className }: { state: CompetitiveState; onOpen: (v: 'tournaments' | 'scrims') => void; className?: string }) {
  const { t } = useTranslation()
  const profile = state.status === 'ready' ? state.profile : null
  const figures = useMemo(() => {
    if (!profile) return null
    const career = careerTotals(tournamentLines(profile))
    const scrims = statLine(profile.games.filter((g) => g.kind === 'scrim'))
    return { career, scrims }
  }, [profile])
  if (!figures) return null
  const link = 'text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link rounded'
  return (
    <section className={cn(box, 'flex flex-col gap-3 p-4', className)} aria-label={t('playerProfile.summary.title')} data-testid="profile-competitive-summary">
      <h3 className="flex items-center gap-2 text-sm font-bold text-hextech-text-bright"><Swords className="h-4 w-4 text-hextech-gold" aria-hidden />{t('playerProfile.summary.title')}</h3>
      <div className="grid flex-1 grid-cols-2 content-center gap-3">
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Kpi label={t('playerProfile.kpi.tournaments')} value={String(figures.career.tournaments)} />
            <Kpi label={t('playerProfile.kpi.podiums')} value={String(figures.career.podiums)} />
          </div>
          <button type="button" className={link} onClick={() => onOpen('tournaments')}>{t('playerProfile.summary.openTournaments')}</button>
        </div>
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Kpi label={t('playerProfile.summary.scrimGames')} value={String(figures.scrims.games)} />
            <Kpi label={t('playerProfile.kpi.winRate')} value={fmt(figures.scrims.winRate, 0, ' %')} />
          </div>
          <button type="button" className={link} onClick={() => onOpen('scrims')}>{t('playerProfile.summary.openScrims')}</button>
        </div>
      </div>
    </section>
  )
}
