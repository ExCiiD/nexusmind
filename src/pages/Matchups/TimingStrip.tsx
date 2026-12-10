import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { formatClock } from '@/lib/youtubeEmbed'

const TONE: Record<'me' | 'them' | 'both', string> = { me: 'bg-win/60', them: 'bg-fatale/60', both: 'bg-series-gold/60' }

/**
 * « Fiches matchup » for a video without Ascend's bar (the YouTube version of a recording): a thin strip, game time,
 * with the strong-timing windows and the playhead; a click on a window seeks to its start. Same tones as the bar.
 */
export function TimingStrip({ windows, gameSec, gameEndSec, onSeek }: {
  windows: Array<{ startSec: number; endSec: number; tone: 'me' | 'them' | 'both'; label: string }>
  gameSec: number
  gameEndSec: number
  onSeek: (gameSec: number) => void
}) {
  const { t } = useTranslation()
  if (windows.length === 0 || gameEndSec <= 0) return null
  const pct = (s: number) => Math.min(100, Math.max(0, (s / gameEndSec) * 100))
  return (
    <div className="flex shrink-0 items-center gap-3 rounded-md border border-rule bg-surface px-3 py-2" data-testid="timing-strip">
      <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.review.strip')}</span>
      <div className="relative h-4 flex-1">
        <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-rule" />
        {windows.map((w, i) => (
          <button key={i} type="button" onClick={() => onSeek(w.startSec)} title={`${formatClock(w.startSec)} · ${w.label}`} aria-label={`${formatClock(w.startSec)} · ${w.label}`}
            data-testid="timing-window" data-tone={w.tone}
            className={cn('absolute top-1/2 h-[7px] -translate-y-1/2 rounded-[2px] hover:brightness-125', TONE[w.tone])}
            style={{ left: `${pct(w.startSec)}%`, width: `${Math.max(0.6, pct(w.endSec) - pct(w.startSec))}%` }} />
        ))}
        <span aria-hidden className="pointer-events-none absolute top-0 h-4 w-[2px] -translate-x-1/2 rounded bg-ink-hi" style={{ left: `${pct(gameSec)}%` }} />
      </div>
      <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-low">{formatClock(gameSec)}</span>
    </div>
  )
}
