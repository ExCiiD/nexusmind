import type { LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

export type EventFilterMode = 'mine' | 'all' | 'objectives'

export interface FilterChip {
  key: string
  label: string
  /** Null while the data is on its way (« … », replay instantané 29/11). */
  count: number | null
  on: boolean
  /** Kept for the legacy callers; direction A draws the chips without icons. */
  Icon?: LucideIcon
  /** The count's colour (a data colour, the same in every theme). */
  tone: string
  onToggle: () => void
}

/**
 * The player's filters (beta.20 feedback, every player), direction A (29/11): the scope Les miens · Tous · Objectifs
 * as a segmented control, then one outlined chip per kind of marker with its count in the marker's colour. A pressed
 * chip clicked again hides its markers (dimmed and struck through, « Annuler » by clicking it again).
 */
export function PlayerFilterChips({ mode, onMode, chips, wrap }: { mode: EventFilterMode; onMode: (m: EventFilterMode) => void; chips: FilterChip[]; wrap?: boolean }) {
  const { t } = useTranslation()
  const modes: Array<{ id: EventFilterMode; label: string; title: string }> = [
    { id: 'mine', label: t('record.player.modeMine'), title: t('record.player.modeMineHint') },
    { id: 'all', label: t('record.player.modeAll'), title: t('record.player.modeAllHint') },
    { id: 'objectives', label: t('record.player.modeObjectives'), title: t('record.player.modeObjectivesHint') },
  ]
  return (
    <div className={cn('flex min-w-0 items-center gap-3', wrap ? 'flex-wrap gap-y-1.5' : 'flex-nowrap')} data-testid="player-filter-chips">
      <div className="flex shrink-0 items-center rounded-md border border-rule p-0.5" role="radiogroup" aria-label={t('recording.layers.filters')}>
        {modes.map(({ id, label, title }) => (
          <button key={id} type="button" role="radio" aria-checked={mode === id} onClick={() => onMode(id)} title={title}
            className={cn('h-6 whitespace-nowrap rounded-[4px] px-3 text-[12px] transition-colors',
              mode === id ? 'bg-raised font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>
            {label}
          </button>
        ))}
      </div>
      {/* One line only (review R-4, 29/11): the chips scroll sideways instead of adding a row under the bar. The record
          player wraps them instead (audit v2 07/12: at 1024 the 7th chip was cut and the last ones out of reach). */}
      <div className={cn('flex min-w-0 items-center gap-1.5', wrap ? 'flex-wrap' : 'flex-nowrap overflow-x-auto [scrollbar-width:thin]')}>
        {chips.map((c) => (
          <button key={c.key} type="button" aria-pressed={c.on} onClick={c.onToggle} data-testid={`filter-chip-${c.key}`}
            title={c.on ? t('record.player.hideX', { x: c.label }) : t('record.player.showX', { x: c.label })}
            className={cn('flex h-6 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-[4px] border px-2 text-[12px] transition-colors',
              c.on ? 'border-rule text-ink-hi hover:border-rule-strong' : 'border-rule/60 text-ink-low line-through decoration-ink-low/60 hover:text-ink')}>
            {/* 03/12: an event with its game icon shows the icon (the name in the tooltip and for screen readers). */}
            {c.Icon ? <><c.Icon className="h-4 w-4" aria-hidden /><span className="sr-only">{c.label}</span></> : <span>{c.label}</span>}
            <span className="font-semibold tabular-nums" style={{ color: c.on ? c.tone : undefined }}>{c.count ?? '…'}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
