import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { nf } from '@/lib/format'

/**
 * The score band (V6), the dashboard's strong moment: V or D (the letter doubles the colour), the champion, K/D/A in
 * Condensed 44/800, CS per minute, the length, then the 3 moments as annotated lines (`children`). « Score de la
 * game », never a rank (R49).
 */
export function ScoreBand({ win, champion, kills, deaths, assists, csPerMin, duration, figures, children, className }: {
  win: boolean
  champion: ReactNode
  kills: number
  deaths: number
  assists: number
  csPerMin?: number | null
  /** « 31:05 » */
  duration?: string
  /** Figures of the game against the player's base (« 8,1 CS/min · ta base 7,4 »); a missing base shows nothing. */
  figures?: Array<{ label: string; value: string; base?: string | null }>
  children?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <section aria-label={t('scoreBand.label')} className={cn('rounded-lg bg-surface p-4', className)}>
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <span className={cn('text-xl font-bold', win ? 'text-win' : 'text-fatale')} title={win ? t('scoreBand.win') : t('scoreBand.loss')}>{win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span>
        <span className="text-base font-semibold text-ink-hi">{champion}</span>
        <span className="t-score tabular-nums">{kills}/{deaths}/{assists}</span>
        <span className="text-[13px] font-medium tabular-nums text-ink">
          {csPerMin != null && <>{nf(csPerMin, 1)}&nbsp;CS/min</>}
          {duration && <span className="ml-3 text-ink-low">{duration}</span>}
        </span>
      </div>
      {figures && figures.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-2">
          {figures.map((f) => (
            <div key={f.label} className="flex flex-col">
              <dt className="order-2 text-xs text-ink-low">{f.label}</dt>
              <dd className="t-key order-1 tabular-nums">{f.value}</dd>
              {f.base && <dd className="order-3 text-xs text-ink-low">{t('scoreBand.base', { value: f.base })}</dd>}
            </div>
          ))}
        </dl>
      )}
      {children && <div className="mt-3 border-t border-rule pt-2">{children}</div>}
    </section>
  )
}
