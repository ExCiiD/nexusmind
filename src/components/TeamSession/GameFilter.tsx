import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { FramedTabs, type FramedTabItem } from '@/components/ui/framed-tabs'

/**
 * « Toute la session / G1 / G2… » segmented filter (docs/DESIGN_STATE.md § 15.2 and § 24), shared by the session page
 * and the player sheet. `value` is a game index (HistoryGame.index) or null for the whole session. Scrolls sideways
 * past a few games (solo sessions can have many). DECISIONS 10/12 « Onglets »: the shared framed tabs, not pills.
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
  const items: Array<FramedTabItem<string>> = [
    { id: 'all', label: allLabel ?? t('teamSessions.detail.whole') },
    ...games.map((g) => ({
      id: `g${g.index}`,
      label: `G${g.index}`,
      trail: g.win != null
        ? <span className={cn('text-[11px] font-semibold', g.win ? 'text-hextech-green' : 'text-hextech-red')}>{g.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span>
        : undefined,
    })),
  ]
  const tabs = (
    <FramedTabs role="radiogroup" label={t('teamSessions.detail.gameFilter')} items={items} value={value == null ? 'all' : `g${value}`}
      onChange={(id) => onPick(id === 'all' ? null : Number(id.slice(1)))} />
  )
  if (inline) return tabs
  return (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-2 border-b border-hextech-border-dim/40 bg-hextech-black px-1 py-2">
      {tabs}
      {right && <p className="font-mono text-[11px] text-hextech-text-dim">{right}</p>}
    </div>
  )
}
