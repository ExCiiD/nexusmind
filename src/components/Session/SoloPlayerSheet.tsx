import { useEffect, useMemo, useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildSessionSource } from '@/lib/statsExport/sources/screens'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { GameFilter } from '@/components/TeamSession/GameFilter'
import { PlayerSheet } from '@/components/TeamSession/PlayerSheet'
import { buildSoloPlayerStatsSheet, type SoloGameInput } from '@/lib/playerStatsSheetCore'
import type { IndivState } from '@/components/TeamSession/PlayerIndivBlocks'
import type { PlayerSessionStats } from '@/lib/playerSessionStatsCore'
import { sheetFromPlayerStats } from '@/lib/playerSheetView'
import { useUserStore } from '@/store/useUserStore'
import { formatClock } from '@/lib/teamSessionHistoryView'
import { championDisplayName } from '@/lib/championDisplay'

/** Rank (1-based) of a stored solo game in the order played, as buildSoloPlayerStatsSheet numbers them. */
export function soloGameRank(games: ReadonlyArray<Pick<SoloGameInput, 'id' | 'gameEndAt'>>, id: string): number {
  return [...games].sort((a, b) => Date.parse(a.gameEndAt) - Date.parse(b.gameEndAt)).findIndex((g) => g.id === id) + 1
}

/**
 * The player sheet of the signed-in player for the current solo session (docs/DESIGN_STATE.md § 24.2): shown by
 * SessionPage when `?sheet=1` is in the URL (`&game=N` for one game). Same full sheet as a team's, from
 * `window.api.soloSessionPlayerStats` (local match + timeline cache, never a Riot call; docs/contracts/player-session-stats.md § B7).
 * Without that API (older build) it falls back to the stored games (buildSoloPlayerStatsSheet): the fields it lists in
 * `missing` are hidden, not shown as 0, and the timeline blocks say why they are empty.
 */
export function SoloPlayerSheet({ games, onBack, sessionId = null, live = true, backLabel }: { games: SoloGameInput[]; onBack: () => void; sessionId?: string | null; live?: boolean; backLabel?: string }) {
  const { t, i18n } = useTranslation()
  const user = useUserStore((s) => s.user)
  const [params, setParams] = useSearchParams()
  const userId = user?.id ?? 'me'
  const name = user ? `${user.summonerName}${user.tagLine ? `#${user.tagLine}` : ''}` : t('playerSheet.me')
  const raw = Number(params.get('game'))
  const gameIndex = Number.isInteger(raw) && raw >= 1 && raw <= games.length ? raw : null
  const hasApi = typeof window.api?.soloSessionPlayerStats === 'function'
  const [stats, setStats] = useState<PlayerSessionStats | null>(null)
  const [state, setState] = useState<IndivState>(hasApi ? 'loading' : 'unavailable')
  const [reload, setReload] = useState(0)
  // One call per session; the games count is a dependency so a game that just ended shows up.
  useEffect(() => {
    const load = window.api.soloSessionPlayerStats
    if (!hasApi || !load) { setState('unavailable'); return }
    let alive = true
    setState('loading')
    load(sessionId).then((rows) => { if (alive) { setStats(rows.find((r) => r.memberId === userId) ?? rows[0] ?? null); setState('ready') } })
      .catch(() => { if (alive) setState('error') })
    return () => { alive = false }
  }, [hasApi, sessionId, userId, games.length, reload])
  const sheet = useMemo(
    () => (stats ? sheetFromPlayerStats(stats, gameIndex) : buildSoloPlayerStatsSheet(games, userId, gameIndex)),
    [stats, games, userId, gameIndex],
  )
  const pick = (index: number | null) => setParams((p) => {
    const n = new URLSearchParams(p)
    if (index == null) n.delete('game'); else n.set('game', String(index))
    return n
  }, { replace: true })

  const played = sheet.series.filter((p) => p.played)
  const wins = played.filter((p) => p.win === true).length, losses = played.filter((p) => p.win === false).length
  const champs = [...played.reduce((m, p) => m.set(p.championKey ?? '', (m.get(p.championKey ?? '') ?? 0) + 1), new Map<string, number>())].filter(([c]) => c).map(([c, n]) => `${championDisplayName(c)} ×${n}`).join(', ')
  const seconds = played.reduce((n, p) => n + (p.durationSec ?? 0), 0)
  const role = sheet.line?.role ?? games[0]?.role ?? ''

  const roleShort = role === 'SUPPORT' ? 'SUP' : role === 'JUNGLE' ? 'JGL' : role
  const context = [champs, t('teamSessions.detail.gamesCount', { count: played.length }), `${wins} ${t('teamSessions.winShort')} – ${losses} ${t('teamSessions.lossShort')}`, seconds > 0 ? formatClock(seconds) : null].filter(Boolean).join(' · ')
  const exportSource = useMemo(() => (games.length ? buildSessionSource(games.map((g) => ({ matchId: g.id, champion: g.champion, kills: g.kills ?? 0, deaths: g.deaths ?? 0, assists: g.assists ?? 0, cs: g.cs ?? 0, visionScore: g.visionScore ?? 0, duration: g.duration ?? 0, win: g.win, gameEndAt: g.gameEndAt })), user?.summonerName || name, context, t, exportLang(i18n.language), championDisplayName) : null), [games, user?.summonerName, name, context, t, i18n.language])

  return (
    // Layout audit 02/12: the team player sheet's layout (one-line header, figures band, 4 tabs), max 1280 px.
    <div className="w-full max-w-[1280px] space-y-3 pb-3 pt-1 animate-fade-in">
      <header className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="breadcrumb" className="flex h-7 shrink-0 items-center rounded-full border border-hextech-border-dim px-3 text-xs">
          <button type="button" onClick={onBack} className="rounded text-hextech-gold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">← {backLabel ?? t('playerSheet.soloBack')}</button>
        </nav>
        <h1 className="font-condensed text-[26px] font-extrabold leading-none tracking-[0.02em] text-ink-hi">{name}</h1>
        {roleShort && <span className="rounded border border-hextech-gold/70 px-1.5 text-[11px] font-bold text-hextech-gold">{roleShort}</span>}
        <span className="rounded bg-hextech-gold/15 px-1.5 py-0.5 text-[11px] font-bold text-hextech-gold">{t(live ? 'playerSheet.soloLive' : 'playerSheet.soloEnded')}</span>
        <p className="min-w-0 truncate text-[13px] text-ink-low">{context}</p>
        {/* Export des stats (12/12): this session's games (the player's own), the last button of the header, kept on the right with the filter. */}
        <div className="ml-auto flex items-center gap-2">
          {games.length > 0 && <GameFilter inline games={sheet.series} value={gameIndex} onPick={pick} />}
          <ExportMenu source={exportSource} />
        </div>
      </header>

      {state === 'error' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hextech-red/40 bg-hextech-red/10 px-3.5 py-2">
          <p className="text-sm text-hextech-text-bright">{t('playerSheet.errorTitle', { name })}</p>
          <Button size="sm" variant="outline" onClick={() => setReload((n) => n + 1)}>{t('dataState.retry')}</Button>
        </div>
      )}

      <PlayerSheet sheet={sheet} name={name} role={role} teamPlayers={[]} indiv={stats} indivState={state} onPickGame={pick} />
    </div>
  )
}
