import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { ChampName } from '@/components/ChampName'
import { mvpScoreOf, type CompetitiveGame } from '@/lib/playerProfileStatsCore'
import { fmt } from './shared'

/** The player's games (newest first): date, champion vs the one facing them, K/D/A, CS/min, MVP score, result. */
export function GamesTable({ games, showTeam = false, limit = 50 }: { games: readonly CompetitiveGame[]; showTeam?: boolean; limit?: number }) {
  const { t, i18n } = useTranslation()
  const list = [...games].sort((a, b) => b.playedAt - a.playedAt).slice(0, limit)
  if (list.length === 0) return null
  return (
    <table className="w-full whitespace-nowrap text-[11px]" data-testid="profile-games">
      <thead className="text-ink-low">
        <tr>
          <th className="pb-1 text-left font-medium">{t('playerProfile.gamesTable.date')}</th>
          <th className="pb-1 text-left font-medium">{t('playerProfile.gamesTable.matchup')}</th>
          {showTeam && <th className="hidden pb-1 text-left font-medium xl:table-cell">{t('playerProfile.scrims.team')}</th>}
          <th className="pb-1 pl-2 text-right font-medium">{t('playerProfile.gamesTable.kda')}</th>
          <th className="pb-1 pl-2 text-right font-medium">{t('playerProfile.kpi.csPerMin')}</th>
          <th className="pb-1 pl-2 text-right font-medium">{t('playerProfile.kpiShort.avgScore')}</th>
          <th className="pb-1 pl-2 text-right font-medium">{t('playerProfile.gamesTable.result')}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-rule tabular-nums">
        {list.map((g) => {
          const score = mvpScoreOf(g)
          const min = g.durationSec / 60
          return (
            <tr key={g.id}>
              <td className="py-1 pr-2 text-ink-low">{new Date(g.playedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}</td>
              <td className="py-1 pr-2">
                <span className="inline-flex items-center gap-1 text-ink">
                  <ChampName id={g.champion} size={18} />
                  {g.opponentChampion && <><span className="text-ink-low">{t('playerProfile.scrims.vs')}</span><ChampName id={g.opponentChampion} size={18} /></>}
                </span>
              </td>
              {showTeam && <td className="hidden max-w-[10rem] truncate py-1 pr-2 text-ink-low xl:table-cell">{g.groupName ?? '—'}</td>}
              <td className="py-1 pl-2 text-right text-ink">{g.kills}/{g.deaths}/{g.assists}</td>
              <td className="py-1 pl-2 text-right text-ink">{min > 0 ? fmt(g.cs / min, 1) : '—'}</td>
              <td className="py-1 pl-2 text-right text-ink">{fmt(score, 1)}</td>
              <td className={cn('py-1 pl-2 text-right font-semibold', g.win ? 'text-win' : 'text-fatale')}>{t(g.win ? 'playerProfile.gamesTable.win' : 'playerProfile.gamesTable.loss')}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
