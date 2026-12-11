import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ChampName } from '@/components/ChampName'
import type { InsightGame } from '@/lib/statsInsights'
import { fmtDate, nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { outcomeOf, outcomeShort, outcomeText, outcomeTitle } from '@/lib/gameOutcomeView'
import { useInsightGames } from './StatsInsightsTab'

const kda = (g: InsightGame) => (g.deaths > 0 ? (g.kills + g.assists) / g.deaths : g.kills + g.assists)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
// Contre-audit N8 (10/12): the fixed columns sized to their content, so the champion keeps ~7rem in a half-width panel.
const COLS = 'grid grid-cols-[3.75rem_minmax(0,1fr)_1.5rem_5.25rem_2.75rem_3.25rem_3rem_3rem] items-center gap-x-2.5'

/**
 * Audit v2 (07/12, « no empty frame »): the latest games (the history the tabs' figures come from) as the last block of
 * a Statistiques section. It takes the height left under the section's panels and scrolls inside; with less than
 * ~110 px left it hides (no squeezed frame). contain:size: its 50 rows never lengthen the section, it only takes the room left. A row opens the game's detail.
 */
export function StatsRecentGames({ className }: { className?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const games = useInsightGames()
  const ref = useRef<HTMLElement>(null)
  const [room, setRoom] = useState(true)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Hidden, it also takes back the 12 px gap above it (-mt-3): it shows again once that room is 122 px (110 + the gap).
    const ro = new ResizeObserver(() => { const h = el.getBoundingClientRect().height; setRoom((was) => h >= (was ? 110 : 122)) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [games])
  if (!games || games.length === 0) return null

  return (
    // Contre-audit N8 (10/12): hidden, it keeps no padding, border, gap nor overflow (its 38 px used to push the panel into a scroll).
    <section ref={ref} aria-label={t('dashboard.v3.recent.title')}
      className={cn('st-panel flex min-h-0 flex-1 flex-col px-4 py-3 [contain:size]', !room && 'invisible -mt-3 overflow-hidden py-0', className)} style={room ? undefined : { borderWidth: 0 }}>
      <div className="mb-1.5 flex shrink-0 items-baseline gap-2.5">
        <h2 className="st-title">{t('dashboard.v3.recent.title')}</h2>
        <span className="text-xs text-ink-low">{t('statsSections.recent.hint', { count: games.length })}</span>
        <Link to="/history" className="ml-auto text-xs text-ink-low hover:text-ink-hi hover:underline">{t('dashboard.v3.recent.all')}</Link>
      </div>
      <div className={cn(COLS, 'shrink-0 border-b border-rule pb-1 text-xs font-semibold text-ink-low')}>
        <span>{t('statsSections.recent.date')}</span>
        <span>{t('statsInsights.pool.champion')}</span>
        <span>{t('statsSections.recent.result')}</span>
        <span className="text-right">K / D / A</span>
        <span className="text-right">KDA</span>
        <span className="text-right">CS/min</span>
        <span className="text-right">{t('statsSections.recent.vision')}</span>
        <span className="text-right">{t('statsSections.recent.duration')}</span>
      </div>
      <ul className="relative min-h-0 flex-1 overflow-y-auto">
        {games.map((g) => (
          <li key={g.matchId}>
            <button type="button" onClick={() => navigate(`/stats/${g.matchId}`)}
              className={cn(COLS, 'h-8 w-full border-b border-rule text-left text-[13px] transition-colors hover:bg-raised/60')}>
              <span className="tabular-nums text-ink-low">{fmtDate(g.gameEndAt)}</span>
              <span className="flex min-w-0 items-center gap-2 truncate text-ink"><ChampName id={g.champion} size={20} inline /></span>
              {(() => { const o = outcomeOf(g); return <span className={cn('font-semibold', outcomeText(o))} title={outcomeTitle(t, o)}>{o === 'win' ? t('teamSessions.winShort') : o === 'loss' ? t('teamSessions.lossShort') : outcomeShort(t, o)}</span> })()}
              <span className="text-right tabular-nums text-ink-hi">{g.kills} / <span className="text-fatale">{g.deaths}</span> / {g.assists}</span>
              <span className="text-right font-semibold tabular-nums text-ink-hi">{nf(kda(g), 2)}</span>
              <span className="text-right tabular-nums text-ink">{nf(g.cs / Math.max(g.duration / 60, 1), 1)}</span>
              <span className="text-right tabular-nums text-ink">{nf(g.visionScore, 0)}</span>
              <span className="text-right tabular-nums text-ink-low">{mmss(g.duration)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
