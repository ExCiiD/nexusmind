import { useTranslation } from 'react-i18next'
import { ChampIcon } from '@/components/analyst/shared'
import { cn } from '@/lib/utils'
import { COMPLETENESS_MAX, completeness, isPlaceholder, type MatchupRow, type RuneInfo, type RunePageRow } from '@/lib/matchupBoardCore'
import { RuneIcon } from './RuneBits'
import { ItemsView } from './ItemSlotPicker'
import { useItemName } from './TimingRow'
import { VERDICT_VAR } from './verdict'

/**
 * One opposing champion on the board: who, the verdict (colour bar on the left, inside the frame), the recap that
 * reads in seconds, the keystone, the first timings (whose: green mine, red theirs) and how filled the card is.
 */
export function MatchupTile({ row, name, page, index, onOpen, preview = false }: {
  row: MatchupRow
  name: string
  page: RunePageRow | undefined
  index: Map<number, RuneInfo>
  onOpen: () => void
  /** The sheet's live preview (user 11/12): the same tile, drawn from the draft, not clickable nor focusable. */
  preview?: boolean
}) {
  const { t } = useTranslation()
  const fill = completeness(row)
  const itemName = useItemName()
  if (isPlaceholder(row)) {
    // A lane opponent with no card yet: a quiet tile, one click opens its sheet.
    return (
      <button type="button" onClick={onOpen} data-testid="matchup-tile-todo"
        className="flex h-full min-h-[64px] w-full min-w-0 items-center gap-2.5 rounded-lg border border-dashed border-rule bg-surface/40 p-2.5 text-left transition-colors hover:border-brand hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-link">
        <span className="opacity-70"><ChampIcon championKey={row.opponent} size={36} /></span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold text-ink">{name}</span>
          <span className="text-[11px] text-ink-low">{t('matchups.todo')}</span>
        </span>
      </button>
    )
  }
  const color = row.verdict ? VERDICT_VAR[row.verdict] : 'var(--rule-strong)'
  const c = row.content
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={preview ? 'matchup-tile-preview' : 'matchup-tile'}
      tabIndex={preview ? -1 : undefined}
      aria-hidden={preview || undefined}
      className={cn(preview && 'pointer-events-none', 'group relative flex h-full min-h-[148px] w-full min-w-0 flex-col gap-2 overflow-hidden rounded-lg border border-rule bg-surface/80 p-3 pl-4 text-left transition-colors hover:border-rule-strong hover:bg-raised/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-link')}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <span className="flex min-w-0 items-center gap-2.5">
        <ChampIcon championKey={row.opponent} size={40} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-bold leading-tight text-ink-hi">{name}</span>
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: row.verdict ? color : undefined }}>
            {row.verdict ? t(`matchups.verdicts.${row.verdict}`) : <span className="text-ink-low">{t('matchups.noVerdict')}</span>}
          </span>
        </span>
        {page && <RuneIcon id={page.keystoneId} index={index} size={30} className="ring-1 ring-[var(--series-gold)]" />}
      </span>
      <span className={cn('line-clamp-2 text-[13px] leading-snug', c.recap ? 'font-medium text-ink' : 'italic text-ink-low')}>
        {c.recap || t('matchups.noRecap')}
      </span>
      {c.buildItems.core.length > 0 && <span className="-mt-1"><ItemsView ids={c.buildItems.core.slice(0, 5)} text="" slot="core" size={18} /></span>}
      <span className="mt-auto flex min-w-0 items-center gap-1.5">
        {c.earlyPrio && <EdgeBadge label={t('matchups.prioShort')} edge={c.earlyPrio} title={t('matchups.field.earlyPrio')} />}
        {c.lvl6 && <EdgeBadge label="6" edge={c.lvl6} title={[t('matchups.field.lvl6'), c.lvl6Note].filter(Boolean).join(' — ')} />}
        {c.timings.slice(0, c.earlyPrio || c.lvl6 ? 2 : 3).map((tm, i) => (
          <span key={i} title={tm.note || undefined}
            className={cn('max-w-[96px] truncate rounded-full border px-1.5 text-[11px] font-semibold leading-4 text-ink-hi',
              tm.who === 'them' ? 'border-fatale bg-fatale/10' : tm.who === 'me' ? 'border-win bg-win/10' : 'border-rule-strong')}>
            {(tm.itemId != null && itemName(tm.itemId)) || tm.at || '—'}
          </span>
        ))}
        <span className="ml-auto flex shrink-0 items-center gap-0.5" title={t('matchups.fill', { n: fill, max: COMPLETENESS_MAX })} aria-label={t('matchups.fill', { n: fill, max: COMPLETENESS_MAX })}>
          {Array.from({ length: COMPLETENESS_MAX }, (_, i) => (
            <span key={i} className={cn('h-2.5 w-1.5 rounded-sm', i < fill ? 'bg-brand' : 'bg-rule')} />
          ))}
        </span>
      </span>
    </button>
  )
}

/** « Prio » / « 6 » with who has the edge: green mine, red theirs, neutral even. */
function EdgeBadge({ label, edge, title }: { label: string; edge: 'me' | 'them' | 'even'; title: string }) {
  const { t } = useTranslation()
  return (
    <span title={`${title} : ${t(`matchups.edge.${edge}`)}`}
      className={cn('shrink-0 rounded border px-1 text-[11px] font-bold uppercase leading-4 text-ink-hi', edge === 'me' ? 'border-win bg-win/15' : edge === 'them' ? 'border-fatale bg-fatale/15' : 'border-rule-strong bg-rule/60')}>
      {label}
    </span>
  )
}
