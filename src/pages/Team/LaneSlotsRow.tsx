/**
 * Champion Pool's player row (DECISIONS 02/12): five slots, Top to Support. Each shows the lane, the player's status
 * (titulaire / sub / essai, in its colour) and their pool counts; « Changer ▾ » swaps in another player of the lane (a
 * sub or a trial player), remembered per lane. A lane with nobody offers to add a trial player. The logic is
 * src/lib/laneSlotsCore.ts; the trial players' pools load through useTrialPools (TrialPoolSection.tsx).
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, Check } from 'lucide-react'
import type { LaneOption, LaneSlot } from '@/lib/laneSlotsCore'
import type { Lane } from '@/lib/roleOrder'
import { PlayerStatusBadge, STATUS_COLOR } from '@/components/team/PlayerStatusBadge'
import { initialsOf } from '@/lib/playerCard'
import { cn } from '@/lib/utils'

export const TRIALS_PATH = '/management?tab=trials'

export function LaneSlotsRow({ slots, selectedLane, onSelect, onChoose, iconOf, countsOf, metaOf }: {
  slots: LaneSlot[]
  selectedLane: Lane | null
  onSelect: (lane: Lane) => void
  onChoose: (lane: Lane, key: string) => void
  /** A member's profile icon URL, when known. */
  iconOf: (o: LaneOption) => string | null
  /** The pool counts line of an option (« 3 main · 4 comfort »), or why there is none. */
  countsOf: (o: LaneOption) => string
  /** The picker's second line for an option (a trial's dates and games). */
  metaOf: (o: LaneOption) => string | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pickerFor, setPickerFor] = useState<Lane | null>(null)
  return (
    <div role="tablist" aria-label={t('team.pool.player')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-lane-slots>
      {slots.map(({ lane, options, shown }) => {
        const laneLabel = t(`team.pool.board.role.${lane}`)
        if (!shown) {
          return (
            <div key={lane} className="flex min-h-[92px] flex-col rounded-lg border border-dashed border-rule-strong p-3" data-lane={lane}>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-ink-low">{laneLabel}</span>
              <span className="mt-1.5 text-xs text-ink-low">{t('team.pool.slots.empty')}</span>
              <button type="button" onClick={() => navigate(TRIALS_PATH)} className="mt-auto w-fit pt-1 text-left text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                {t('team.pool.slots.add')} ›
              </button>
            </div>
          )
        }
        const on = selectedLane === lane
        const icon = iconOf(shown)
        return (
          <div key={lane} className="relative min-w-0" data-lane={lane}>
            <button type="button" role="tab" aria-selected={on} onClick={() => onSelect(lane)} title={`${shown.name} · ${countsOf(shown)}`}
              className={cn('flex h-full min-h-[92px] w-full min-w-0 flex-col rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                on ? 'border-brand bg-raised' : 'panel-surface border-rule hover:border-rule-strong')}>
              <span className="flex items-center gap-1.5">
                <span className={cn('font-mono text-[10px] font-semibold uppercase tracking-widest', on ? 'text-brand' : 'text-ink-low')}>{laneLabel}</span>
                {shown.status && <PlayerStatusBadge status={shown.status} />}
              </span>
              <span className="mt-2 flex min-w-0 items-center gap-2.5">
                <Avatar name={shown.name} icon={icon} status={shown.status} />
                <span className="min-w-0">
                  <span className="block truncate font-display text-base uppercase leading-tight text-ink-hi">{shown.name}</span>
                  <span className="block truncate font-mono text-[10px] text-ink-low">{countsOf(shown)}</span>
                </span>
              </span>
            </button>
            {/* 07/12 audit (1024: « Changer ⌄ » covered the status badge): the chevron alone under 1280 px, its word from 1280. */}
            {options.length > 1 && (
              <button type="button" aria-haspopup="listbox" aria-expanded={pickerFor === lane} onClick={() => setPickerFor((cur) => (cur === lane ? null : lane))}
                aria-label={t('team.pool.slots.change')} className="absolute right-1.5 top-2 flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                <span className="hidden xl:inline" aria-hidden>{t('team.pool.slots.change')}</span><ChevronDown className="h-3.5 w-3.5 xl:h-3 xl:w-3" aria-hidden />
              </button>
            )}
            {pickerFor === lane && (
              <SlotPicker lane={lane} options={options} currentKey={shown.key} iconOf={iconOf} countsOf={countsOf} metaOf={metaOf}
                onPick={(key) => { onChoose(lane, key); onSelect(lane); setPickerFor(null) }} onClose={() => setPickerFor(null)} />
            )}
          </div>
        )
      })}
    </div>
  )
}

function Avatar({ name, icon, status }: { name: string; icon: string | null; status: LaneOption['status'] }) {
  // The ring takes the status colour: the row reads starter / sub / trial at a glance (a rule colour without status).
  const ring = { boxShadow: `0 0 0 2px ${status ? STATUS_COLOR[status] : 'var(--rule-strong)'}` }
  return icon
    ? <img src={icon} alt="" draggable={false} style={ring} className="h-10 w-10 shrink-0 rounded-full object-cover" />
    : <span aria-hidden style={ring} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-raised font-display text-base text-ink-hi">{initialsOf(name)}</span>
}

function SlotPicker({ lane, options, currentKey, iconOf, countsOf, metaOf, onPick, onClose }: {
  lane: Lane
  options: LaneOption[]
  currentKey: string
  iconOf: (o: LaneOption) => string | null
  countsOf: (o: LaneOption) => string
  metaOf: (o: LaneOption) => string | null
  onPick: (key: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const title = t('team.pool.slots.pickerTitle', { role: t(`team.pool.board.role.${lane}`) })
  return (
    <>
      <div className="fixed inset-0 z-dropdown" onClick={onClose} aria-hidden />
      <div className="absolute left-0 top-full z-dropdown mt-1.5 w-[300px] max-w-[calc(100vw-2rem)] rounded-lg border border-rule-strong bg-surface p-1.5 shadow-2xl">
        <p className="px-2 pb-1.5 pt-1 text-[11px] text-ink-low">{title}</p>
        <ul role="listbox" aria-label={title} className="space-y-0.5">
          {options.map((o) => {
            const on = o.key === currentKey
            const meta = metaOf(o)
            return (
              <li key={o.key}>
                <button type="button" role="option" aria-selected={on} onClick={() => onPick(o.key)}
                  className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on && 'bg-raised')}>
                  <Avatar name={o.name} icon={iconOf(o)} status={o.status} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold text-ink-hi">{o.name}</span>{o.status && <PlayerStatusBadge status={o.status} />}</span>
                    <span className="block truncate text-[11px] leading-snug text-ink-low">{meta ?? countsOf(o)}</span>
                  </span>
                  {on && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden />}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
