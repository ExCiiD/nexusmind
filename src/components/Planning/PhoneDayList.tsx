import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import type { CalendarEvent } from '@/lib/calendar'
import { cn } from '@/lib/utils'

const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const MATCH_KINDS = new Set(['scrim', 'tournament', 'flex'])

/**
 * The planning on a phone (refonte v2 lot 4, v2/9-tel-planning.png, A-5 / S-4): the week as a list, one block per day,
 * today in the accent, « Rien de prévu » instead of an empty box, a scrim marked by an accent rule; a tap opens the
 * event (the same inspector as the week grid); « Ajouter un événement » as the principal button at the bottom.
 */
export function PhoneDayList({ days, events, selectedId, onSelect, onAdd, className }: {
  days: Date[]
  events: CalendarEvent[]
  selectedId: string | null
  onSelect: (e: CalendarEvent) => void
  onAdd?: () => void
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const today = toKey(new Date())
  const time = (iso: string) => new Date(iso).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  return (
    <div className={cn('space-y-5', className)} data-testid="phone-day-list">
      {days.map((d) => {
        const key = toKey(d)
        const isToday = key === today
        const list = events.filter((e) => toKey(new Date(e.startsAt)) === key).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
        return (
          <section key={key} aria-label={d.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })}>
            <h3 className={cn('text-sm font-semibold', isToday ? 'text-brand' : 'text-ink-hi')}>
              {isToday ? `${t('teamV2.planning.today')} · ` : ''}{d.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'short' })}
            </h3>
            {list.length === 0 ? (
              <p className="mt-1.5 text-[13px] text-ink-low">{t('teamV2.planning.nothing')}</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {list.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => onSelect(e)} aria-pressed={selectedId === e.id}
                      className={cn('flex min-h-12 w-full items-center gap-3 rounded-md bg-surface px-3 text-left',
                        MATCH_KINDS.has(e.kind) && 'border-l-2 border-brand', selectedId === e.id && 'bg-raised')}>
                      <span className="w-12 shrink-0 text-[13px] font-medium tabular-nums text-ink-hi">{time(e.startsAt)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink-hi">{e.title}</span>
                        <span className="block truncate text-xs font-medium text-ink-low">
                          {t(`planning.tag.${e.kind}`, { defaultValue: e.kind })} · {time(e.startsAt)} – {time(e.endsAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
      {onAdd && <Button className="h-11 w-full" onClick={onAdd} data-testid="phone-add-event">{t('teamV2.planning.add')}</Button>}
    </div>
  )
}
