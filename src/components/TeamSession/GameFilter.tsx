import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/**
 * « Toute la session / G1 / G2… » segmented filter (docs/DESIGN_STATE.md § 15.2 and § 24), shared by the session page
 * and the player sheet. `value` is a game index (HistoryGame.index) or null for the whole session. Scrolls sideways
 * past a few games (solo sessions can have many).
 */
export function GameFilter({ games, value, onPick, right, inline, allLabel }: {
  games: ReadonlyArray<{ index: number; win: boolean | null }>
  value: number | null
  onPick: (index: number | null) => void
  right?: ReactNode
  /** Player sheet (layout audit 02/12): the chips alone, in the page's one-line header. */
  inline?: boolean
  /** The « all games » chip (default « Toute la session »; the trial sheet says « Tout l’essai »). */
  allLabel?: string
}) {
  const { t } = useTranslation()
  if (inline) {
    return (
      <div role="radiogroup" aria-label={t('teamSessions.detail.gameFilter')} className="flex max-w-full gap-1.5 overflow-x-auto">
        {[null, ...games.map((g) => g.index)].map((idx) => {
          const g = idx == null ? null : games.find((x) => x.index === idx)!
          const active = value === idx
          return (
            <button key={idx ?? 'all'} type="button" role="radio" aria-checked={active} onClick={() => onPick(idx)}
              className={cn('flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                active ? 'border-hextech-gold font-semibold text-hextech-gold' : 'border-hextech-border-dim text-ink hover:text-ink-hi')}>
              {g ? `G${g.index}` : allLabel ?? t('teamSessions.detail.whole')}
              {g && g.win != null && <span className={cn('font-semibold', g.win ? 'text-hextech-green' : 'text-hextech-red')}>{g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span>}
            </button>
          )
        })}
      </div>
    )
  }
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 border-b border-hextech-border-dim/40 bg-hextech-black px-1 py-2">
      <div role="radiogroup" aria-label={t('teamSessions.detail.gameFilter')} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-md border border-hextech-border-dim bg-hextech-dark p-1">
        {[null, ...games.map((g) => g.index)].map((idx) => {
          const g = idx == null ? null : games.find((x) => x.index === idx)!
          const active = value === idx
          return (
            <button key={idx ?? 'all'} type="button" role="radio" aria-checked={active} onClick={() => onPick(idx)}
              className={cn('flex shrink-0 items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                active ? 'bg-hextech-gold text-hextech-black' : 'text-hextech-text hover:bg-hextech-elevated')}>
              {g ? `G${g.index}` : t('teamSessions.detail.whole')}
              {g && g.win != null && (
                <span className={cn('rounded px-1 font-mono text-[10px] font-bold', active ? 'bg-black/20' : g.win ? 'bg-hextech-green/20 text-hextech-green' : 'bg-hextech-red/20 text-hextech-red')}>
                  {g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {right && <p className="font-mono text-[11px] text-hextech-text-dim">{right}</p>}
    </div>
  )
}
