/**
 * Lot 20: shared pieces of « Sessions d'équipe » — the panel, the « Revoir » button, a moment's line and its wording,
 * the small menus of the filter bar. Theme colours only; no curve anywhere on this page (révision 2).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ChevronDown, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { vodHref } from '@/lib/playerSheetView'
import { clockOf, type Moment, type MomentKind } from './sessionsView'

/**
 * Audit I-10.10: an unplanned team session (no Planning slot) reads apart from a planned one of the same kind, in the
 * list and in the preview. Dashed border: nothing was scheduled.
 */
export function UnplannedBadge({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span title={t('teamSessions.unplanned.badgeTitle')} data-testid="unplanned-badge"
      className={cn('inline-flex h-[18px] shrink-0 items-center rounded border border-dashed border-brand/70 px-1.5 font-sans text-[11px] font-semibold normal-case leading-none text-brand', className)}>
      {t('teamSessions.unplanned.badge')}
    </span>
  )
}

export function Panel({ title, meta, action, className, bodyClassName, children, testId }: {
  title: ReactNode
  meta?: ReactNode
  action?: ReactNode
  className?: string
  bodyClassName?: string
  children: ReactNode
  testId?: string
}) {
  return (
    <section data-testid={testId} className={cn('flex min-h-0 min-w-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-3', className)}>
      <header className="flex min-h-7 min-w-0 shrink-0 items-center gap-x-2">
        <h2 className="min-w-0 max-w-[65%] shrink-0 truncate font-condensed text-[15px] font-bold uppercase leading-5 text-ink-hi">{title}</h2>
        {meta && <span className="min-w-0 truncate text-[12px] text-ink-low">{meta}</span>}
        {action && <div className="ml-auto flex items-center gap-1.5">{action}</div>}
      </header>
      <div className={cn('mt-2 flex min-h-0 flex-1 flex-col', bodyClassName)}>{children}</div>
    </section>
  )
}

/** The kind's colour: our deaths and the fights in the warning tone, objectives given up in the link tone. */
export const momentTone = (k: MomentKind) => (k === 'objective' ? 'text-link' : 'text-grave')

/** « Mort isolée », « Objectif cédé sans échange »… */
export function useMomentLabel() {
  const { t } = useTranslation()
  return (m: Moment) => (m.kind === 'objective' && m.objective?.verdict
    ? t(`sessionsPage.moment.objective_${m.objective.verdict}`)
    : t(`sessionsPage.moment.${m.kind}`))
}

/** 05/12: the lanes of our team in a lost fight, LoL words (« Bot · Jungle »). */
export const lostLanes = (lanes: readonly string[]) => lanes.map((l) => l.charAt(0).toUpperCase() + l.slice(1)).join(' · ')
/** 05/12: why the fight counts as lost: the kills, 2 enemy plates or more right after, or an objective given up. */
export function lostWhy(t: (k: string, o?: Record<string, unknown>) => string, l: NonNullable<Moment['lost']>): string {
  if (l.lostBy === 'plates') return t('sessionsPage.lostBy.plates', { count: l.enemyPlates })
  if (l.lostBy === 'objective') return t('sessionsPage.lostBy.objective')
  return t('sessionsPage.lostBy.kills')
}

/** The short reading after the label (« bot river · tué par Vi + 1 »), only from what Engine gave. */
export function useMomentDetail() {
  const { t } = useTranslation()
  return (m: Moment) => {
    if (m.death) {
      const d = m.death
      return [
        d.zone ? t(`playerSheet.zone.${d.zone}`) : null,
        d.killer ? t('sessionsPage.detail.killedBy', { who: d.assisters > 0 ? `${d.killer} + ${d.assisters}` : d.killer }) : null,
        d.reason && d.reason !== 'alone' ? t(`teamCollective.deathReason.${d.reason}`) : null,
      ].filter(Boolean).join(' · ')
    }
    if (m.lost) return [lostLanes(m.lost.lanes), t('sessionsPage.detail.fight', { kills: m.lost.kills, deaths: m.lost.deaths }), lostWhy(t, m.lost)].filter(Boolean).join(' · ')
    if (m.fight) return t('sessionsPage.detail.fight', { kills: m.fight.kills, deaths: m.fight.deaths })
    if (m.objective) {
      const o = m.objective
      return [t(`sessionsPage.objective.${o.kind}`), o.wardsKnown ? t('sessionsPage.detail.wards', { count: o.wardsPlaced }) : null].filter(Boolean).join(' · ')
    }
    return ''
  }
}

/** « ▶ Revoir »: the recording at the moment's seek time; disabled, with the reason, when this PC has no recording. */
export function RevoirButton({ recordingId, seekSec, label, primary, className, iconUnder1200 }: { recordingId: string | null | undefined; seekSec: number; label?: string; primary?: boolean; className?: string; iconUnder1200?: boolean }) {
  const { t } = useTranslation()
  const text = label ?? t('sessionsPage.revoir')
  const look = cn('inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 text-[12px] font-semibold',
    primary ? 'border-brand bg-brand text-brand-on hover:bg-brand/90' : 'border-brand/70 text-brand hover:bg-brand/10', className)
  // Audit v2: in a narrow preview (under 1200 px) the button is its icon, so the moment's label is not cut.
  const shown = iconUnder1200 ? <span className="hidden min-[1200px]:inline">{text}</span> : text
  if (!recordingId) {
    return (
      <span title={t('playerSheet.noVod')} className="inline-flex cursor-not-allowed">
        <button type="button" disabled aria-label={`${text} — ${t('playerSheet.noVod')}`} className={cn(look, 'opacity-50')}><Play className="h-3 w-3 fill-current" aria-hidden />{shown}</button>
      </span>
    )
  }
  return <Link to={vodHref(recordingId, seekSec)} className={look} aria-label={iconUnder1200 ? text : undefined}><Play className="h-3 w-3 fill-current" aria-hidden />{shown}</Link>
}

/** One moment of a list: Revoir, game time, game, who, what, the reading. */
export function MomentLine({ m, recordingId, where, who, selected, onSelect, compact }: {
  m: Moment
  recordingId: string | null | undefined
  /** « Scrim 02/12 · G1 », or « G1 » inside a session. */
  where: string
  who: string
  selected?: boolean
  onSelect?: () => void
  compact?: boolean
}) {
  const label = useMomentLabel()
  const detail = useMomentDetail()
  return (
    <div className={cn('flex min-h-10 min-w-0 items-center gap-2 border-b border-rule/70 pl-1.5 text-[13px] md:h-[34px] md:min-h-0 md:gap-3', selected && 'border-l-2 border-l-brand bg-raised/70')} data-moment={m.id}>
      <RevoirButton recordingId={recordingId} seekSec={m.seekSec} iconUnder1200={compact} />
      <button type="button" onClick={onSelect} disabled={!onSelect} aria-pressed={onSelect ? !!selected : undefined}
        className={cn('flex h-full min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link disabled:cursor-default md:gap-3',
          // 05/12: from 1280 px the list's columns spread over its whole width, aligned row to row; the detail stretches.
          !compact && 'xl:grid xl:grid-cols-[2.75rem_minmax(6.75rem,0.7fr)_minmax(4.5rem,0.6fr)_minmax(8.75rem,0.8fr)_minmax(12rem,2.2fr)]')}>
        <span className="w-11 shrink-0 tabular-nums text-ink-low">{clockOf(m.atSec)}</span>
        <span className={cn('shrink-0 truncate text-[12px] text-ink-low', compact ? 'w-7' : 'hidden w-[7.5rem] xl:block xl:w-auto')}>{where}</span>
        <span className={cn('w-14 shrink-0 truncate font-semibold text-ink-hi md:w-16', !compact && 'xl:w-auto')} title={who}>{who}</span>
        <span className={cn('min-w-0 truncate font-medium md:shrink-0', momentTone(m.kind), compact ? 'shrink-0' : 'md:w-[10.5rem] xl:w-auto xl:block')} title={label(m)}>{label(m)}</span>
        {/* 05/12: under 1280 px the list shares the row with the minimap: where and the detail are in the card beside it. */}
        {/* 05/12: a long detail wraps onto 2 lines (whole words), never cut in the middle of a word. */}
        <span className={cn('hidden min-w-0 flex-1 text-[12px] text-ink-low', compact ? 'truncate sm:inline' : 'xl:line-clamp-2 xl:block xl:leading-[14px]')} title={detail(m) || undefined}>{detail(m)}</span>
      </button>
    </div>
  )
}

/** A filter menu of the bar (« Session : Toutes ▾ », « Joueur : Tous ▾ »): a button and its list. */
export function MenuFilter<T extends string>({ label, value, options, onChange, footer, wide }: {
  label: string
  value: T
  options: Array<{ id: T; label: string; meta?: string }>
  onChange: (v: T) => void
  footer?: string
  wide?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const current = options.find((o) => o.id === value) ?? options[0]
  return (
    <div ref={ref} className="relative flex items-center gap-1.5">
      <span className="text-[12px] text-ink-low">{label}</span>
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex h-8 max-w-[14rem] items-center gap-1.5 rounded-md border border-rule-strong px-2.5 text-[13px] font-semibold text-ink-hi hover:border-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className="truncate">{current?.label}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
      </button>
      {open && (
        <div className={cn('absolute left-0 top-9 z-30 rounded-lg border border-rule-strong bg-raised py-1 shadow-2xl', wide ? 'w-[22rem]' : 'w-56')}>
          <ul role="listbox" aria-label={label} className="max-h-[22rem] overflow-y-auto">
            {options.map((o) => (
              <li key={o.id} role="option" aria-selected={o.id === value}>
                <button type="button" onClick={() => { onChange(o.id); setOpen(false) }}
                  className={cn('flex h-8 w-full items-center gap-2 px-3 text-left text-[13px] hover:bg-surface', o.id === value ? 'font-semibold text-ink-hi' : 'text-ink')}>
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.meta && <span className="shrink-0 text-[12px] text-ink-low">{o.meta}</span>}
                </button>
              </li>
            ))}
          </ul>
          {footer && <p className="border-t border-rule px-3 pb-1 pt-2 text-[12px] leading-4 text-ink-low">{footer}</p>}
        </div>
      )}
    </div>
  )
}

/** A segmented control whose options can be greyed (« Partie : G1 G2 G3 » before a session is picked). */
export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string
  value: T
  options: Array<{ id: T; label: string; disabled?: boolean }>
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-8 items-center rounded-md border border-rule-strong p-0.5">
      {options.map((o) => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={value === o.id} disabled={o.disabled} onClick={() => onChange(o.id)}
          className={cn('h-full rounded px-2.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
            value === o.id ? 'bg-brand/20 text-ink-hi' : 'text-ink hover:text-ink-hi', o.disabled && 'cursor-not-allowed text-ink-low/50 hover:text-ink-low/50')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** V / D chip of a game. */
export function ResultChip({ win }: { win: boolean | null }) {
  const { t } = useTranslation()
  return (
    <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold',
      win === true ? 'bg-win/20 text-win' : win === false ? 'bg-fatale/20 text-fatale' : 'bg-raised text-ink-low')}>
      {win === true ? t('teamSessions.winShort') : win === false ? t('teamSessions.lossShort') : '?'}
    </span>
  )
}

/** « mer. 02/12 » */
export function useDay() {
  const { i18n } = useTranslation()
  return (iso: string | number) => {
    const d = new Date(iso)
    const wd = d.toLocaleDateString(i18n.language, { weekday: 'short' })
    const dm = d.toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
    return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${dm}`
  }
}
export function useShortDate() {
  const { i18n } = useTranslation()
  return (iso: string | number) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
}
export function useTime() {
  const { i18n } = useTranslation()
  return (iso: string | number) => new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
}

/** « exemple » on the ghost preview of an empty state. */
export function ExampleTag() {
  const { t } = useTranslation()
  return <span className="rounded-full border border-dashed border-ink-low px-2 text-[11px] text-ink-low">{t('sessionsPage.example')}</span>
}
