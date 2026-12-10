import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { ChampName } from '@/components/ChampName'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  MATCHUP_MIN_GAMES, PROFILE_PERIODS, championPool, filterGames, matchups, monthlyTrend, roleLines, statLine, teamsOf,
  type CompetitiveProfile, type MatchupLine, type ProfilePeriod,
} from '@/lib/playerProfileStatsCore'
import { Kpi, ProfileEmpty, box, fmt, metricPairs } from './shared'
import { GamesTable } from './GamesTable'

/**
 * Profil › Scrims (07/12, DECISIONS 07/12 « Profil joueur »): every scrim of the player, all teams together by default.
 * Filters: period, team. Then the totals, per role, the champion pool in scrims, the best and worst matchups and the
 * month-by-month trend (bars: games and win rate, not a decorative curve). Three columns that scroll on their own.
 */
export function PlayerScrimsPanel({ profile, self }: { profile: CompetitiveProfile; self: boolean }) {
  const { t, i18n } = useTranslation()
  const [period, setPeriod] = useState<ProfilePeriod>('all')
  const [team, setTeam] = useState<string>('all')
  const scrims = useMemo(() => profile.games.filter((g) => g.kind === 'scrim'), [profile.games])
  const teams = useMemo(() => teamsOf(scrims), [scrims])
  const now = useMemo(() => Date.now(), [])
  const games = useMemo(() => filterGames(scrims, { period, team: team === 'all' ? null : team }, now), [scrims, period, team, now])
  const total = useMemo(() => statLine(games), [games])
  const roles = useMemo(() => roleLines(games), [games])
  const pool = useMemo(() => championPool(games), [games])
  const mu = useMemo(() => matchups(games), [games])
  const trend = useMemo(() => monthlyTrend(games), [games])

  if (scrims.length === 0) {
    return <ProfileEmpty testId="profile-scrims-empty" art="empty-games" title={t('playerProfile.scrims.emptyTitle')} description={t(self ? 'playerProfile.scrims.empty' : 'playerProfile.scrims.emptyOther')} />
  }
  const h3 = 'mb-2 text-xs font-semibold uppercase tracking-wide text-ink-low'
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="profile-scrims">
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={t('playerProfile.scrims.periodLabel')} className="flex rounded-md border border-rule p-0.5">
          {PROFILE_PERIODS.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={period === p} onClick={() => setPeriod(p)}
              className={cn('h-7 rounded px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                period === p ? 'bg-brand text-brand-on' : 'text-ink hover:text-ink-hi')}>
              {t(`playerProfile.scrims.period.${p}`)}
            </button>
          ))}
        </div>
        <Select value={team} onValueChange={setTeam}>
          <SelectTrigger className="h-8 w-auto min-w-[180px] text-xs" aria-label={t('playerProfile.scrims.team')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('playerProfile.scrims.allTeams')}</SelectItem>
            {teams.map((x) => <SelectItem key={x.key} value={x.key}>{t('playerProfile.scrims.teamOption', { name: x.name, count: x.games })}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {games.length === 0 ? <p className="py-6 text-sm text-ink">{t('playerProfile.scrims.emptyFilter')}</p> : (<>
        <section aria-label={t('playerProfile.scrims.totals')} className="grid grid-cols-4 gap-2 lg:grid-cols-8">
          {metricPairs(total).map(([key, v]) => <Kpi key={key} label={t(`playerProfile.kpi.${key}`)} value={v} hint={key === 'avgScore' ? t('playerProfile.scoreHint') : undefined} />)}
        </section>
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
          <section className={cn(box, 'min-h-0 overflow-y-auto p-3')} aria-label={t('playerProfile.scrims.roles')} data-testid="profile-scrims-left">
            <h3 className={h3}>{t('playerProfile.scrims.roles')}</h3>
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead className="text-ink-low">
                <tr>
                  <th className="pb-1 text-left font-medium">{t('playerProfile.scrims.role')}</th>
                  {(['games', 'winRate', 'kda', 'csPerMin', 'kp', 'avgScore'] as const).map((c) => <th key={c} className="pb-1 pl-1.5 text-right font-medium">{t(`playerProfile.kpiShort.${c}`)}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule tabular-nums">
                {roles.map((r) => (
                  <tr key={r.role}>
                    <td className="py-1.5 font-semibold text-ink-hi">{t(`playerProfile.roles.${r.role}`)}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{r.games}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{fmt(r.winRate, 0, '%')}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{fmt(r.kda, 2)}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{fmt(r.csPerMin, 1)}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{fmt(r.kp, 0, '%')}</td>
                    <td className="py-1.5 pl-1.5 text-right text-ink">{fmt(r.avgScore, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className={cn(h3, 'mt-4')}>{t('playerProfile.scrims.trend')}</h3>
            <ul className="space-y-1.5" aria-label={t('playerProfile.scrims.trend')}>
              {trend.map((p) => (
                <li key={p.key} className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-2 whitespace-nowrap text-[11px]">
                  <span className="text-ink-low">{new Date(p.from).toLocaleDateString(i18n.language, { month: 'short', year: '2-digit', timeZone: 'UTC' })}</span>
                  <span className="h-2 overflow-hidden rounded-full bg-raised" title={t('playerProfile.winRateOf', { wr: p.winRate ?? 0 })}>
                    <span className="block h-full rounded-full bg-brand" style={{ width: `${p.winRate ?? 0}%` }} />
                  </span>
                  <span className="text-right tabular-nums text-ink">{t('playerProfile.trendLine', { count: p.games, wr: p.winRate ?? 0 })}</span>
                </li>
              ))}
            </ul>
            <h3 className={cn(h3, 'mt-4')}>{t('playerProfile.scrims.matchups')} <span className="normal-case tracking-normal">· {t('playerProfile.scrims.matchupsMin', { count: MATCHUP_MIN_GAMES })}</span></h3>
            <MatchupList title={t('playerProfile.scrims.best')} lines={mu.best} />
            <MatchupList title={t('playerProfile.scrims.worst')} lines={mu.worst} className="mt-3" />
          </section>

          <section className={cn(box, 'min-h-0 overflow-y-auto p-3')} aria-label={t('playerProfile.scrims.pool')}>
            <h3 className={h3}>{t('playerProfile.scrims.pool')}</h3>
            <table className="w-full whitespace-nowrap text-[11px]">
              <thead className="text-ink-low">
                <tr>
                  <th className="pb-1 text-left font-medium">{t('playerProfile.scrims.champion')}</th>
                  {(['games', 'winRate', 'kda'] as const).map((c) => <th key={c} className="pb-1 pl-2 text-right font-medium">{t(`playerProfile.kpiShort.${c}`)}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule tabular-nums">
                {pool.map((c) => (
                  <tr key={c.champion}>
                    <td className="max-w-0 truncate py-1 text-xs text-ink-hi"><ChampName id={c.champion} size={22} inline /></td>
                    <td className="py-1 pl-2 text-right text-ink">{c.games}</td>
                    <td className={cn('py-1 pl-2 text-right font-semibold', c.winRate >= 50 ? 'text-win' : 'text-fatale')}>{c.winRate}%</td>
                    <td className="py-1 pl-2 text-right text-ink">{fmt(c.kda, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className={cn(h3, 'mt-4')}>{t('playerProfile.scrims.latest')}</h3>
            <GamesTable games={games} showTeam={team === 'all'} limit={30} />
          </section>

        </div>
      </>)}
    </div>
  )
}

function MatchupList({ title, lines, className }: { title: string; lines: MatchupLine[]; className?: string }) {
  const { t } = useTranslation()
  return (
    <div className={className}>
      <p className="mb-1 text-xs font-semibold text-ink-hi">{title}</p>
      {lines.length === 0 ? <p className="text-xs text-ink-low">{t('playerProfile.scrims.noMatchups')}</p> : (
        <ul className="divide-y divide-rule">
          {lines.map((m) => (
            <li key={`${m.champion}-${m.opponent}`} className="flex items-center gap-2 py-1.5 text-xs">
              <ChampName id={m.champion} size={22} />
              <span className="text-ink-low">{t('playerProfile.scrims.vs')}</span>
              <span className="min-w-0 flex-1 truncate text-ink"><ChampName id={m.opponent} size={22} inline /></span>
              <span className="whitespace-nowrap tabular-nums text-ink">{t('playerProfile.games', { count: m.games })}</span>
              <span className={cn('w-10 text-right tabular-nums font-semibold', m.winRate >= 50 ? 'text-win' : 'text-fatale')}>{m.winRate}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
