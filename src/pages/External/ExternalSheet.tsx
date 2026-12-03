/**
 * Lot 21 « Replays extérieurs » › the sheet of a series (maquettes v2/47-scouting-4-fiche, -5-fiche-adversaire), the
 * essentials first: the score and one pill per game (result, side, length, ▶ Replay); Série complète or G1, G2…, and the
 * followed team or the opponent; the objectives band (us in gold, them in grey, Riot icons); the players' tiles in the
 * order of the roles (a table under 1200 px); « Par partie »; « Parts dans l'équipe » and « Résultats ». End-of-game data
 * only (« fiche de fin de partie ⓘ »): no prio, isolated deaths, conversion or gaps at 15 min. No curve.
 * The players' figures, drakes, barons, towers and results are the engine's sheet (Back: buildExternalSheet).
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Info, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { nf } from '@/lib/format'
import { ChampIcon } from '@/components/analyst/shared'
import { GameIcon } from '@/components/GameIcon'
import type { GameIconKind } from '@/lib/gameIconCore'
import type { SessionCollective } from '@/lib/teamCollectiveStatsCore'
import type { PlayerSessionStats } from '@/lib/playerSessionStatsCore'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import { Panel, PageHeader, ReplayButton, ResultChip, sideTone } from './externalUi'
import { SeriesActions } from './ExternalReplaysPage'
import { useSeries } from './useExternal'
import { bandOf, clockOf, followedColumns, gameRows, perGame, riotKeyOf, seriesScore, sheetPlayers, teamTagOf, type BandSide, type GameRow } from './externalView'

interface Sheet { team: SessionCollective | null; players: PlayerSessionStats[] }
type Who = 'followed' | 'opponent'

export function ExternalSheet() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { seriesId = '' } = useParams<{ seriesId: string }>()
  const { view, loading } = useSeries(seriesId)
  const [game, setGame] = useState<number | null>(null)
  const [who, setWho] = useState<Who>('followed')
  const rows = useMemo(() => (view ? gameRows(view) : []), [view])
  if (loading && !view) return <Loader2 className="m-4 h-5 w-5 animate-spin text-brand" />
  if (!view) return <p className="py-6 text-sm text-ink-low">{t('external.notFound')} <Link to="/external" className="text-brand hover:underline">{t('external.back')}</Link></p>

  const raw = view.sheet as Sheet & { opponent?: Sheet }
  // Back's sheet of the other side (03/12); a series where no game has a known side has none.
  const opponent = raw.opponent && raw.opponent.players.length > 0 ? raw.opponent : null
  const sheet: Sheet = who === 'opponent' && opponent ? opponent : raw
  const score = seriesScore(rows)
  const us = rows.map((r) => teamTagOf(r.ours)).find(Boolean) ?? t('external.followed')
  const them = rows.map((r) => teamTagOf(r.theirs)).find(Boolean) ?? t('external.opponent')
  // The opponent's view: its side of each game is the other one.
  const mine: GameRow[] = who === 'opponent' ? rows.map((r) => ({ ...r, ours: r.theirs, theirs: r.ours, win: r.win == null ? null : !r.win, side: r.side == null ? null : r.side === 100 ? 200 : 100 })) : rows
  const band = bandOf(mine, sheet.team, game)
  const players = sheetPlayers(sheet.players)
  const keys = who === 'opponent' ? [...new Set(rows.flatMap((r) => r.theirs.map(riotKeyOf)).filter((k): k is string => !!k))] : view.followedRiotIds
  const cols = followedColumns(mine, keys)
  const label = who === 'opponent' ? them : us

  return (
    <div className="flex w-full max-w-[1600px] flex-col gap-3 py-3 lg:h-full" data-testid="external-sheet">
      <PageHeader title={view.name} subtitle={t('external.sheet.subtitle', { us, them, n: rows.length, patch: rows[0]?.patch ?? '—' })}>
        <button type="button" className="inline-flex cursor-help items-center gap-1 text-[12px] text-ink-low" title={t('external.sheet.endOfGameHint')} aria-label={`${t('external.sheet.endOfGame')} : ${t('external.sheet.endOfGameHint')}`}>{t('external.sheet.endOfGame')}<Info className="h-3.5 w-3.5" aria-hidden /></button>
        <SeriesActionsInline seriesId={view.id} />
        <button type="button" onClick={() => navigate('/external')} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">‹ {t('external.title')}</button>
      </PageHeader>

      <section className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-rule bg-surface px-3.5 py-2" data-testid="sheet-score">
        <span className="font-condensed text-[22px] font-bold uppercase text-brand">{us}</span>
        <span className="font-condensed text-[34px] font-bold leading-9 tabular-nums text-ink-hi">{score.wins} – {score.losses}</span>
        <span className="mr-2 font-condensed text-[22px] font-bold uppercase text-ink-low">{them}</span>
        {rows.map((r) => (
          <span key={r.id} className="inline-flex h-9 items-center gap-2 rounded-md border border-rule-strong px-2 text-[13px]">
            <span className="font-condensed text-[15px] font-bold text-ink-hi">G{r.index}</span><ResultChip win={r.win} />
            <span className={cn('hidden min-[1200px]:inline', sideTone(r.side))}>{r.side ? t(`external.side.${r.side}`) : '—'}</span>
            <span className="hidden tabular-nums text-ink min-[1200px]:inline">{clockOf(r.durationSec)}</span>
            <ReplayButton gameId={r.id} short />
          </span>
        ))}
      </section>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div role="radiogroup" aria-label={t('external.sheet.scope')} className="inline-flex h-8 items-center rounded-md border border-rule-strong p-0.5">
          {[null, ...rows.map((r) => r.index)].map((g) => (
            <button key={String(g)} type="button" role="radio" aria-checked={game === g} onClick={() => setGame(g)}
              className={cn('h-full rounded px-2.5 text-[13px] font-medium', game === g ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')}>{g == null ? t('external.sheet.whole') : `G${g}`}</button>
          ))}
        </div>
        <span className="hidden text-[12px] text-ink-low md:inline">{t('external.sheet.legend', { us: label, them: who === 'opponent' ? us : them })}</span>
        <span className="ml-auto flex items-center gap-2">
          <span className="text-[12px] text-ink-low">{t('external.sheet.players')}</span>
          <span role="radiogroup" aria-label={t('external.sheet.players')} className="inline-flex h-8 items-center rounded-md border border-rule-strong p-0.5">
            <button type="button" role="radio" aria-checked={who === 'followed'} onClick={() => setWho('followed')} className={cn('h-full rounded px-2.5 text-[13px] font-medium', who === 'followed' ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')}>{t('external.sheet.followedName', { name: us })}</button>
            <button type="button" role="radio" aria-checked={who === 'opponent'} disabled={!opponent} title={opponent ? undefined : t('external.sheet.opponentSoon')} onClick={() => setWho('opponent')}
              className={cn('h-full rounded px-2.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-50', who === 'opponent' ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi')}>{them}</button>
          </span>
        </span>
      </div>

      <BandRow ours={band.ours} theirs={band.theirs} games={band.games} />

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <Panel title={t('external.sheet.playersOf', { name: label })} meta={t('external.sheet.playersMeta')} className="shrink-0 min-[1200px]:min-h-0 min-[1200px]:flex-1" testId="sheet-players">
            {players.length === 0 ? <p className="text-[13px] text-ink-low">{t('external.sheet.noPlayers')}</p> : (
              <>
                <div className="hidden min-h-0 flex-1 grid-cols-5 gap-2 min-[1200px]:grid">{players.map((p) => <PlayerTile key={p.memberId} p={p} game={game} />)}</div>
                <PlayerTable players={players} game={game} className="min-[1200px]:hidden" />
              </>
            )}
          </Panel>
          <Panel title={t('external.sheet.perGame')} meta={t('external.sheet.perGameMeta')} className="min-h-[9rem] flex-1 min-[1200px]:flex-none" testId="sheet-per-game">
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[26rem] whitespace-nowrap text-[13px]">
                <thead><tr className="text-left text-[12px] text-ink-low"><th className="w-24 pb-1 font-normal" />{cols.map((c) => <th key={c.key} className="pb-1 font-normal">{c.name}</th>)}</tr></thead>
                <tbody>
                  {mine.filter((r) => game == null || r.index === game).map((r) => (
                    <tr key={r.id} className="h-8 border-t border-rule/70">
                      <td><span className="flex items-center gap-1.5"><span className="font-condensed text-[15px] font-bold text-ink-hi">G{r.index}</span><ResultChip win={r.win} /><span className="text-[12px] tabular-nums text-ink-low">{clockOf(r.durationSec)}</span></span></td>
                      {cols.map((c) => {
                        const line = perGame([r], c.key)[0]
                        return <td key={c.key}>{line ? <span className="flex items-center gap-1.5"><ChampIcon championKey={line.champion} size={18} /><b className="font-semibold tabular-nums text-ink-hi">{line.k}/{line.d}/{line.a}</b></span> : <span className="text-ink-low">—</span>}</td>
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
        <div className="flex min-h-0 min-w-0 flex-col gap-3">
          <Panel title={t('external.sheet.shares')} meta={label} className="shrink-0 min-[1200px]:min-h-0 min-[1200px]:flex-1" testId="sheet-shares">
            <div className="flex items-center gap-2 text-[12px] text-ink-low"><span className="w-16" /><span className="flex-1 text-right min-[1200px]:text-left">{t('external.sheet.goldToDmg')}</span><span className="w-14 text-right">KP</span></div>
            <ul className="flex min-h-0 flex-1 flex-col justify-evenly">
              {players.map((p) => {
                const s = statsOf(p, game).shares
                return (
                  <li key={p.memberId} className="flex min-h-8 items-center gap-2 text-[13px]">
                    <span className="w-16 truncate font-semibold text-ink-hi">{p.displayName}</span>
                    <span className="relative hidden h-1.5 flex-1 rounded bg-rule min-[1200px]:block" aria-hidden>
                      <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-low" style={{ left: `${Math.min(100, s.goldPct * 2.5)}%` }} />
                      <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" style={{ left: `${Math.min(100, s.damagePct * 2.5)}%` }} />
                    </span>
                    <span className="ml-auto w-[4.5rem] shrink-0 text-right tabular-nums text-ink">{Math.round(s.goldPct)} → {Math.round(s.damagePct)} %</span>
                    <span className="w-14 shrink-0 text-right tabular-nums text-ink-hi">{Math.round(s.kpPct)} %</span>
                  </li>
                )
              })}
            </ul>
            <p className="hidden shrink-0 text-[11px] text-ink-low min-[1200px]:block">{t('external.sheet.sharesHint')}</p>
          </Panel>
          <Panel title={t('external.sheet.results')} meta={label} className="min-h-0 flex-1 min-[1200px]:flex-none" testId="sheet-results">
            <Results team={sheet.team} />
          </Panel>
        </div>
      </div>
    </div>
  )
}

function SeriesActionsInline({ seriesId }: { seriesId: string }) {
  return <div className="[&>div]:mt-0 [&>div]:border-t-0 [&>div]:pt-0"><SeriesActions seriesId={seriesId} /></div>
}

const statsOf = (p: PlayerSessionStats, game: number | null): SynergyPlayerStats => (game == null ? p.total.base : p.games.find((g) => g.gameIndex === game)?.base ?? p.total.base)

const BAND: Array<{ k: keyof BandSide; icon: GameIconKind; digits: number }> = [
  { k: 'kills', icon: 'kills', digits: 0 }, { k: 'goldPerMin', icon: 'gold', digits: 0 }, { k: 'dragons', icon: 'dragon', digits: 0 },
  { k: 'barons', icon: 'baron', digits: 0 }, { k: 'towers', icon: 'tower', digits: 0 }, { k: 'inhibitors', icon: 'inhibitor', digits: 0 }, { k: 'csPerMin', icon: 'minions', digits: 1 },
]

function BandRow({ ours, theirs, games }: { ours: BandSide; theirs: BandSide; games: number }) {
  const { t } = useTranslation()
  const v = (x: number | null, d: number) => (x == null ? '—' : nf(x, d))
  return (
    <div className="grid shrink-0 grid-cols-4 overflow-hidden rounded-lg border border-rule bg-surface lg:grid-cols-7" role="group" aria-label={t('external.sheet.band')} data-testid="sheet-band">
      {BAND.map((b, i) => (
        <div key={b.k} className={cn('min-w-0 border-rule px-2 py-1.5 min-[1200px]:px-3', i < BAND.length - 1 && 'lg:border-r', i >= 4 && 'max-lg:border-t')}>
          <p className="flex items-center gap-1.5 truncate text-[12px] text-ink-low"><GameIcon kind={b.icon} size={14} label="" />{t(`external.band.${b.k}`)}</p>
          <p className="whitespace-nowrap font-condensed text-[15px] font-bold leading-6 tabular-nums min-[1200px]:text-[22px] min-[1200px]:leading-7"><span className="text-brand">{v(ours[b.k], b.digits)}</span><span className="text-ink-low"> – {v(theirs[b.k], b.digits)}</span></p>
          <p className="hidden truncate text-[11px] text-ink-low min-[1200px]:block">{b.k === 'goldPerMin' || b.k === 'csPerMin' ? t('external.band.team') : t('external.band.over', { count: games })}</p>
        </div>
      ))}
    </div>
  )
}

const ROLE_SHORT: Record<string, string> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MID', MIDDLE: 'MID', ADC: 'ADC', BOTTOM: 'ADC', SUPPORT: 'SUPPORT', UTILITY: 'SUPPORT' }

function PlayerTile({ p, game }: { p: PlayerSessionStats; game: number | null }) {
  const { t } = useTranslation()
  const s = statsOf(p, game)
  const a = s.averages
  const champs = game == null ? p.total.base.byChampion.map((c) => c.championKey) : p.games.filter((g) => g.gameIndex === game).map((g) => g.championKey)
  const lines: Array<[string, string]> = [
    [t('external.tile.cs'), nf(a.csPerMin, 1)], [t('external.tile.gold'), nf(Math.round(a.goldPerMin))], [t('external.tile.dmg'), nf(Math.round(a.damagePerMin))],
    [t('external.tile.vision'), nf(a.visionScore, 1)], [t('external.tile.dmgShare'), `${Math.round(s.shares.damagePct)} %`], ['KP', `${Math.round(s.shares.kpPct)} %`],
    [t('external.tile.deaths'), nf(a.deaths, 1)], [t('external.tile.goldVsTeam'), game == null && p.total.goldVsTeamAvgPct != null ? `${p.total.goldVsTeamAvgPct > 0 ? '+' : ''}${Math.round(p.total.goldVsTeamAvgPct)} %` : '—'],
  ]
  return (
    <article className="flex min-h-0 min-w-0 flex-col rounded-md border border-rule px-2.5 py-2" data-player-tile>
      <header className="flex items-baseline justify-between gap-2 text-[12px]"><span className="text-ink-low">{ROLE_SHORT[p.role.toUpperCase()] ?? p.role}</span><b className="truncate text-[14px] text-ink-hi">{p.displayName}</b></header>
      <div className="mt-1 flex gap-1">{champs.slice(0, 4).map((c) => <ChampIcon key={c} championKey={c} size={20} />)}</div>
      <p className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap"><span className="font-condensed text-[24px] font-bold leading-7 tabular-nums text-ink-hi">{nf(a.kda, 1)}</span><span className="truncate text-[11px] tabular-nums text-ink-low">KDA {nf(a.kills, 1)}/{nf(a.deaths, 1)}/{nf(a.assists, 1)}</span></p>
      <dl className="mt-1 flex min-h-0 flex-1 flex-col justify-evenly">
        {lines.map(([k, v]) => <div key={k} className="flex min-h-[1.3rem] items-center justify-between border-b border-rule/60 text-[12px] last:border-b-0"><dt className="text-ink-low">{k}</dt><dd className="font-semibold tabular-nums text-ink-hi">{v}</dd></div>)}
      </dl>
    </article>
  )
}

function PlayerTable({ players, game, className }: { players: PlayerSessionStats[]; game: number | null; className?: string }) {
  const { t } = useTranslation()
  const head = ['KDA', t('external.tile.cs'), t('external.tile.gold'), t('external.tile.dmg'), t('external.tile.vision'), t('external.tile.dmgShare'), 'KP', t('external.tile.deaths')]
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full whitespace-nowrap text-[12px]">
        <thead><tr className="text-left text-[11px] text-ink-low"><th className="pb-1 font-normal">{t('external.tile.player')}</th>{head.map((h) => <th key={h} className="pb-1 pl-2 text-right font-normal">{h}</th>)}</tr></thead>
        <tbody>
          {players.map((p) => {
            const s = statsOf(p, game)
            const a = s.averages
            return (
              <tr key={p.memberId} className="h-8 border-t border-rule/70">
                <td><span className="flex items-center gap-1.5"><span className="w-11 text-[10px] text-ink-low">{ROLE_SHORT[p.role.toUpperCase()] ?? p.role}</span><b className="truncate text-ink-hi">{p.displayName}</b></span></td>
                {[nf(a.kda, 1), nf(a.csPerMin, 1), nf(Math.round(a.goldPerMin)), nf(Math.round(a.damagePerMin)), nf(a.visionScore, 1), `${Math.round(s.shares.damagePct)} %`, `${Math.round(s.shares.kpPct)} %`, nf(a.deaths, 1)]
                  .map((v, i) => <td key={i} className="pl-2 text-right tabular-nums text-ink-hi">{v}</td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function Results({ team }: { team: SessionCollective | null }) {
  const { t } = useTranslation()
  if (!team) return <p className="text-[13px] text-ink-low">—</p>
  const rows: Array<[string, { games: number; wins: number }, string?]> = [
    [t('external.side.long100'), team.bySide.blue, 'text-side'], [t('external.side.long200'), team.bySide.red, 'text-fatale'],
    [t('external.results.short'), team.byDuration.short], [t('external.results.medium'), team.byDuration.medium], [t('external.results.long'), team.byDuration.long],
  ]
  return (
    <ul>
      {rows.map(([label, c, tone]) => (
        <li key={label} className="flex h-8 items-center justify-between border-b border-rule/70 text-[13px] last:border-b-0">
          <span className={tone ?? 'text-ink'}>{label}</span><b className="tabular-nums text-ink-hi">{c.games ? `${c.wins} – ${c.games - c.wins}` : '—'}</b>
        </li>
      ))}
    </ul>
  )
}
