import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LobbyForm, LobbyPlayerForm, Result } from '@/lib/lobbyFormCore'
import { championLabel } from '@/lib/statsInsights'
import { cn } from '@/lib/utils'

/** The group's team form (docs/contracts/refonte-v2-data.md § 6), null while loading or when it can't be read. */
export function useLobbyForm(groupId: string | null | undefined): LobbyForm | null {
  const [form, setForm] = useState<LobbyForm | null>(null)
  useEffect(() => {
    setForm(null)
    const get = window.api.lobbyFormGet
    if (!groupId || typeof get !== 'function') return
    let alive = true
    get(groupId).then((f) => { if (alive) setForm(f) }).catch(() => { if (alive) setForm(null) })
    return () => { alive = false }
  }, [groupId])
  return form
}

/** Results as small boxed letters, newest first: V / D in French, W / L in English; the word for screen readers. */
export function ResultPills({ results, className }: { results: Result[]; className?: string }) {
  const { t } = useTranslation()
  return (
    <span role="img" className={cn('inline-flex gap-1', className)} aria-label={results.map((r) => t(r === 'W' ? 'teamV2.form.win' : 'teamV2.form.loss')).join(', ')}>
      {results.map((r, i) => (
        <span key={i} aria-hidden className={cn('flex h-4 w-4 items-center justify-center rounded-[3px] border text-[10px] font-bold leading-none',
          r === 'W' ? 'border-win/60 text-win' : 'border-fatale/60 text-fatale')}>
          {t(r === 'W' ? 'teamV2.form.w' : 'teamV2.form.l')}
        </span>
      ))}
    </span>
  )
}

/**
 * Under a starter's card in the Lobby (refonte v2, v2/27-lobby-desktop.png): their two most played champions in the
 * team's games, the last 5 results and the KDA. Nothing for a player without a team game yet.
 */
export function LobbyCardFooter({ player }: { player: LobbyPlayerForm }) {
  const { t, i18n } = useTranslation()
  if (player.games === 0) return null
  return (
    <div className="space-y-1.5 px-0.5" data-testid="lobby-card-footer">
      <p className="truncate text-[13px] text-ink-hi">{player.champions.slice(0, 2).map((c) => championLabel(c.champion)).join(' · ') || '—'}</p>
      <div className="flex items-center justify-between gap-2">
        <ResultPills results={player.lastResults.slice(0, 5)} />
        {player.kda != null && (
          <span className="text-xs font-medium tabular-nums text-ink-low">KDA {player.kda.toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
        )}
      </div>
      <span className="sr-only">{t('teamV2.form.games', { count: player.games })}</span>
    </div>
  )
}
