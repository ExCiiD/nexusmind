import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ChampName } from '@/components/ChampName'
import { careerTotals, placeOf, tournamentLines, type CompetitiveProfile, type TournamentLine } from '@/lib/playerProfileStatsCore'
import { Kpi, ProfileEmpty, box, fmt, metricPairs, placeLabel, shortDate } from './shared'
import { GamesTable } from './GamesTable'

/**
 * Profil › Tournois (07/12, DECISIONS 07/12 « Profil joueur »): the career at the top, every tournament the player took
 * part in (all groups) on the left, the chosen one's detail on the right: team, dates, place, games played, the
 * player's stats and champions in it, and the team's matches. The page does not scroll: the list and the detail do.
 * Counter-audit 10/12 (the list's frame was stretched, ~320 px empty at 1920): the list keeps its rows' height; on a
 * window tall enough (from 1000 px) the chosen tournament's team matches sit under it, out of the detail.
 */
export function PlayerTournamentsPanel({ profile, self }: { profile: CompetitiveProfile; self: boolean }) {
  const { t, i18n } = useTranslation()
  const lines = useMemo(() => tournamentLines(profile), [profile])
  const career = useMemo(() => careerTotals(lines), [lines])
  const [pick, setPick] = useState(0)
  const current = lines[Math.min(pick, lines.length - 1)]

  if (lines.length === 0) {
    return <ProfileEmpty testId="profile-tournaments-empty" art="empty-tournament" title={t('playerProfile.tournaments.emptyTitle')} description={t(self ? 'playerProfile.tournaments.empty' : 'playerProfile.tournaments.emptyOther')} />
  }
  const k = (key: string) => t(`playerProfile.kpi.${key}`)
  const careerKpis: Array<[string, string]> = [
    ['tournaments', String(career.tournaments)],
    ['titles', String(career.titles)],
    ['podiums', String(career.podiums)],
    ['bestPlace', career.bestPlace === null ? '—' : placeLabel(career.bestPlace, career.bestPlace, i18n.language)],
    ['gamesPlayed', String(career.gamesPlayed)],
    ['winRate', fmt(career.stats.winRate, 0, ' %')],
    ['kda', fmt(career.stats.kda, 2)],
    ['avgScore', fmt(career.stats.avgScore, 1)],
  ]

  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]" data-testid="profile-tournaments">
      <div className="flex min-h-0 flex-col gap-3">
        <section aria-label={t('playerProfile.tournaments.career')} className="grid shrink-0 grid-cols-4 gap-2 lg:grid-cols-2">
          <h2 className="col-span-full text-xs font-semibold uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.career')}</h2>
          {careerKpis.map(([key, v]) => <Kpi key={key} label={k(key)} value={v} hint={key === 'avgScore' ? t('playerProfile.scoreHint') : undefined} />)}
        </section>
        <ul className={cn(box, 'min-h-0 shrink divide-y divide-rule overflow-y-auto lg:flex-1')} aria-label={t('playerProfile.tournaments.list')}>
          {lines.map((l, i) => {
            const tr = l.tournament
            const place = placeOf(tr)
            const active = l === current
            return (
              <li key={tr.tournamentId ?? `${tr.name}-${i}`}>
                <button type="button" onClick={() => setPick(i)} aria-current={active ? 'true' : undefined}
                  className={cn('flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link',
                    active ? 'bg-[color-mix(in_srgb,var(--series-gold)_10%,transparent)]' : 'hover:bg-raised')}>
                  <span aria-hidden className="h-8 w-1 shrink-0 rounded-full" style={{ background: tr.color ?? 'var(--series-gold)' }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink-hi">{tr.name}</span>
                    <span className="block truncate text-xs text-ink-low">{[tr.groupName, shortDate(tr.finishedOn ?? tr.endsOn ?? tr.startsOn, i18n.language)].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-bold tabular-nums text-ink-hi">
                      {place ? placeLabel(place.from, place.to, i18n.language) : t(`playerProfile.tournaments.status.${tr.status ?? 'ongoing'}`)}
                    </span>
                    <span className="block text-[11px] tabular-nums text-ink-low">{t('playerProfile.tournaments.played', { played: tr.gamesPlayed, total: tr.gamesTotal })}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        {/* Audit 10/12 (Divers): both columns reach the panel bottom (the list grows, the detail stretches); opponents wrap instead of « Orion Gami… ». */}
        {current && (
          <section className={cn(box, 'hidden shrink-0 p-3 lg:[@media(min-height:1000px)]:block')} aria-label={t('playerProfile.tournaments.matches')} data-testid="profile-tournament-matches-side">
            <TeamMatches line={current} />
          </section>
        )}
      </div>
      {current && <TournamentDetail line={current} />}
    </div>
  )
}

function TournamentDetail({ line }: { line: TournamentLine }) {
  const { t, i18n } = useTranslation()
  const tr = line.tournament
  const place = placeOf(tr)
  return (
    <section className={cn(box, 'max-h-full min-h-0 space-y-3 self-start overflow-y-auto p-4 lg:self-stretch')} aria-label={tr.name} data-testid="profile-tournament-detail">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 truncate font-condensed text-xl font-extrabold text-ink-hi">
            <Trophy className="h-4 w-4 shrink-0" style={{ color: tr.color ?? 'var(--series-gold)' }} aria-hidden />{tr.name}
          </h2>
          <p className="text-xs text-ink-low">
            {[tr.groupName, tr.startsOn ? t('playerProfile.tournaments.dates', { from: shortDate(tr.startsOn, i18n.language), to: shortDate(tr.endsOn ?? tr.finishedOn, i18n.language) }) : shortDate(tr.finishedOn, i18n.language)].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="flex items-center gap-4 text-right text-sm">
          <span><span className="block text-[11px] uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.place')}</span>
            <b className="tabular-nums text-ink-hi">{place ? placeLabel(place.from, place.to, i18n.language) : t(`playerProfile.tournaments.status.${tr.status ?? 'ongoing'}`)}</b></span>
          <span><span className="block text-[11px] uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.gamesLabel')}</span>
            <b className="tabular-nums text-ink-hi">{t('playerProfile.tournaments.played', { played: tr.gamesPlayed, total: tr.gamesTotal })}</b></span>
          <span><span className="block text-[11px] uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.seriesLabel')}</span>
            <b className="tabular-nums text-ink-hi">{t('playerProfile.tournaments.series', { won: line.seriesWon, lost: line.seriesLost })}</b></span>
        </div>
      </header>

      {line.games.length === 0 ? (
        <p className="text-sm text-ink-low">{t('playerProfile.tournaments.noGames')}</p>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2 xl:grid-cols-8">
            {metricPairs(line.stats).map(([key, v]) => <Kpi key={key} label={t(`playerProfile.kpi.${key}`)} value={v} hint={key === 'avgScore' ? t('playerProfile.scoreHint') : undefined} />)}
          </div>
          <div>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.champions')}</h3>
            <ul className="flex flex-wrap gap-2">
              {line.champions.map((c) => (
                <li key={c.champion} className="flex items-center gap-1.5 rounded-md border border-rule px-2 py-1 text-xs text-ink">
                  <ChampName id={c.champion} size={22} inline />
                  <span className="tabular-nums text-ink-low">{t('playerProfile.gamesWr', { count: c.games, wr: c.winRate })}</span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}

      <div className="lg:[@media(min-height:1000px)]:hidden"><TeamMatches line={line} /></div>
      {line.games.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.myGames')}</h3>
          <GamesTable games={line.games} />
        </div>
      )}
    </section>
  )
}

/** The team's matches in the chosen tournament (in the detail, or under the list on a tall window). */
function TeamMatches({ line }: { line: TournamentLine }) {
  const { t, i18n } = useTranslation()
  const tr = line.tournament
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-low">{t('playerProfile.tournaments.matches')}</h3>
      {tr.matches.length === 0 ? <p className="text-sm text-ink-low">{t('playerProfile.tournaments.noMatches')}</p> : (
        <table className="w-full whitespace-nowrap text-xs">
          <tbody className="divide-y divide-rule">
            {tr.matches.map((m) => {
              const won = m.result === 'win' || m.result === 'forfeit_win'
              return (
                <tr key={m.id}>
                  <td className="py-1.5 pr-3 tabular-nums text-ink-low">{m.playedAt === null ? '—' : new Date(m.playedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}</td>
                  <td className="w-full max-w-0 whitespace-normal break-words py-1.5 pr-3 text-sm leading-tight text-ink-hi">{m.opponent ?? t('playerProfile.tournaments.unknownOpponent')}</td>
                  <td className="py-1.5 pr-3 text-ink-low">{m.phase ? t(`playerProfile.tournaments.phase.${m.phase}`, { defaultValue: m.phase }) : ''}</td>
                  <td className="py-1.5 pr-3 text-right tabular-nums text-ink">{m.ourScore !== null && m.theirScore !== null ? `${m.ourScore}–${m.theirScore}` : ''}</td>
                  <td className={cn('py-1.5 text-right font-semibold', m.result ? (won ? 'text-win' : 'text-fatale') : 'text-ink-low')}>
                    {t(`playerProfile.tournaments.result.${m.result ?? 'pending'}`)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
