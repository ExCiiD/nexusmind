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
import { laneOf, type Lane } from '@/lib/roleOrder'
import { PlayerStatusBadge, STATUS_COLOR } from '@/components/team/PlayerStatusBadge'
import { initialsOf } from '@/lib/playerCard'
import { cn } from '@/lib/utils'

export const TRIALS_PATH = '/management?tab=trials'

/** 11/12 (several roles per player): a member the staff can add to a lane, and whether an off-role pick was added by hand. */
export interface LaneRoleEditing {
  addable: (lane: Lane) => Array<{ id: string; name: string }>
  onAdd: (lane: Lane, memberId: string) => void
  isManual: (o: LaneOption, lane: Lane) => boolean
  onRemove: (lane: Lane, memberId: string) => void
}

export function LaneSlotsRow({ slots, selectedLane, onSelect, onChoose, iconOf, countsOf, metaOf, roles }: {
  /** 11/12: adding a player to another lane by hand (staff). */
  roles?: LaneRoleEditing
  slots: LaneSlot[]
  selectedLane: Lane | null
  onSelect: (lane: Lane) => void
  onChoose: (lane: Lane, key: string) => void
  /** A member's profile icon URL, when known. */
  iconOf: (o: LaneOption) => string | null
  /** The pool counts line of an option in a lane (« 3 main · 4 comfort »), or why there is none. */
  countsOf: (o: LaneOption, lane: Lane) => string
  /** The picker's second line for an option (a trial's dates and games). */
  metaOf: (o: LaneOption) => string | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pickerFor, setPickerFor] = useState<Lane | null>(null)
  return (
    <div role="tablist" aria-label={t('team.pool.player')} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-lane-slots>
      {slots.map(({ lane, options, shown }, i) => {
        const laneLabel = t(`team.pool.board.role.${lane}`)
        const addable = roles?.addable(lane) ?? []
        const picker = pickerFor === lane && (
          <SlotPicker alignRight={i >= slots.length - 2} lane={lane} options={options} currentKey={shown?.key ?? ''} iconOf={iconOf} countsOf={(o) => countsOf(o, lane)} metaOf={metaOf}
            addable={addable} isManual={(o) => roles?.isManual(o, lane) ?? false}
            onAdd={(id) => { roles?.onAdd(lane, id); onChoose(lane, `member:${id}`); onSelect(lane); setPickerFor(null) }}
            onRemove={(id) => roles?.onRemove(lane, id)}
            onPick={(key) => { onChoose(lane, key); onSelect(lane); setPickerFor(null) }} onClose={() => setPickerFor(null)} />
        )
        if (!shown) {
          return (
            <div key={lane} className="relative flex min-h-[92px] flex-col rounded-lg border border-dashed border-rule-strong p-3" data-lane={lane}>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-ink-low">{laneLabel}</span>
              <span className="mt-1.5 text-xs text-ink-low">{t('team.pool.slots.empty')}</span>
              <span className="mt-auto flex flex-wrap gap-x-3 pt-1">
                {(options.length > 0 || addable.length > 0) && (
                  <button type="button" aria-haspopup="listbox" aria-expanded={pickerFor === lane} onClick={() => setPickerFor((cur) => (cur === lane ? null : lane))}
                    className="w-fit text-left text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    {t('team.pool.slots.pickOther')} ›
                  </button>
                )}
                <button type="button" onClick={() => navigate(TRIALS_PATH)} className="w-fit text-left text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                  {t('team.pool.slots.add')} ›
                </button>
              </span>
              {picker}
            </div>
          )
        }
        const on = selectedLane === lane
        const icon = iconOf(shown)
        return (
          <div key={lane} className="relative min-w-0" data-lane={lane}>
            <button type="button" role="tab" aria-selected={on} onClick={() => onSelect(lane)} title={`${shown.name} · ${countsOf(shown, lane)}`}
              className={cn('flex h-full min-h-[92px] w-full min-w-0 flex-col rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                on ? 'border-brand bg-raised' : 'panel-surface border-rule hover:border-rule-strong')}>
              {/* Beta.2 audit: the header keeps room for « Changer » (the status badge touched it); « Hors rôle » goes on the counts line. */}
              <span className="flex min-w-0 items-center gap-1.5 pr-5 xl:pr-16">
                <span className={cn('font-mono text-[10px] font-semibold uppercase tracking-widest', on ? 'text-brand' : 'text-ink-low')}>{laneLabel}</span>
                {shown.status && <PlayerStatusBadge status={shown.status} />}
              </span>
              <span className="mt-2 flex min-w-0 items-center gap-2.5">
                <Avatar name={shown.name} icon={icon} status={shown.status} />
                <span className="min-w-0">
                  <span className="block truncate font-display text-base uppercase leading-tight text-ink-hi">{shown.name}</span>
                  {/* Beta.2 audit (« 2 main · 2 co… » cut at 1024): the counts wrap on as many lines as they need, never cut. */}
                  <span className="block break-words font-mono text-[10px] leading-snug text-ink-low">
                    {shown.kind === 'member' && shown.offRole && <span className="font-semibold text-ink" title={t('team.pool.slots.offRoleHint', { role: t(`team.pool.board.role.${laneOf(shown.member.role) ?? 'MID'}`) })} data-off-role>{t('team.pool.slots.offRole')} · </span>}
                    {countsOf(shown, lane)}
                  </span>
                </span>
              </span>
            </button>
            {/* 07/12 audit (1024: « Changer ⌄ » covered the status badge): the chevron alone under 1280 px, its word from 1280. */}
            {(options.length > 1 || addable.length > 0) && (
              <button type="button" aria-haspopup="listbox" aria-expanded={pickerFor === lane} onClick={() => setPickerFor((cur) => (cur === lane ? null : lane))}
                aria-label={t('team.pool.slots.change')} className="absolute right-1.5 top-2 flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                <span className="hidden xl:inline" aria-hidden>{t('team.pool.slots.change')}</span><ChevronDown className="h-3.5 w-3.5 xl:h-3 xl:w-3" aria-hidden />
              </button>
            )}
            {picker}
          </div>
        )
      })}
    </div>
  )
}

/** 11/12: a player shown in a lane that is not their main one. */
function OffRoleTag({ main }: { main: string }) {
  const { t } = useTranslation()
  const lane = laneOf(main)
  return (
    <span className="truncate rounded border border-rule px-1 text-[10px] font-semibold text-ink-low" title={t('team.pool.slots.offRoleHint', { role: lane ? t(`team.pool.board.role.${lane}`) : main })} data-off-role>
      {t('team.pool.slots.offRole')}
    </span>
  )
}

function Avatar({ name, icon, status }: { name: string; icon: string | null; status: LaneOption['status'] }) {
  // The ring takes the status colour: the row reads starter / sub / trial at a glance (a rule colour without status).
  const ring = { boxShadow: `0 0 0 2px ${status ? STATUS_COLOR[status] : 'var(--rule-strong)'}` }
  return icon
    ? <img src={icon} alt="" draggable={false} style={ring} className="h-10 w-10 shrink-0 rounded-full object-cover" />
    : <span aria-hidden style={ring} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-raised font-display text-base text-ink-hi">{initialsOf(name)}</span>
}

function SlotPicker({ lane, options, currentKey, iconOf, countsOf, metaOf, onPick, onClose, addable, isManual, onAdd, onRemove, alignRight = false }: {
  /** The last lanes open their menu leftwards (it ran past the window's right edge from the Support slot). */
  alignRight?: boolean
  addable: Array<{ id: string; name: string }>
  isManual: (o: LaneOption) => boolean
  onAdd: (memberId: string) => void
  onRemove: (memberId: string) => void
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
      <div className={cn('absolute top-full z-dropdown mt-1.5 w-[300px] max-w-[calc(100vw-2rem)] rounded-lg border border-rule-strong bg-surface p-1.5 shadow-2xl', alignRight ? 'right-0' : 'left-0')} data-slot-picker>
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
                    <span className="flex items-center gap-1.5"><span className="truncate text-sm font-semibold text-ink-hi">{o.name}</span>{o.status && <PlayerStatusBadge status={o.status} />}{o.kind === 'member' && o.offRole && <OffRoleTag main={o.member.role} />}</span>
                    <span className="block truncate text-[11px] leading-snug text-ink-low">{meta ?? countsOf(o)}</span>
                  </span>
                  {on && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden />}
                </button>
                {o.kind === 'member' && o.offRole && isManual(o) && (
                  <button type="button" onClick={() => onRemove(o.member.id)} className="ml-12 text-[11px] font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    {t('team.pool.slots.removeRole')}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        {/* 11/12: the staff adds a player of another lane to this one (they then fill their pool for it). */}
        {addable.length > 0 && (
          <div className="mt-1.5 border-t border-rule px-2 pb-1 pt-1.5" data-lane-add>
            <p className="text-[11px] text-ink-low">{t('team.pool.slots.addRole', { role: t(`team.pool.board.role.${lane}`) })}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {addable.map((m) => (
                <button key={m.id} type="button" onClick={() => onAdd(m.id)} className="rounded border border-rule px-2 py-0.5 text-xs text-ink-hi hover:border-rule-strong hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                  + {m.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
