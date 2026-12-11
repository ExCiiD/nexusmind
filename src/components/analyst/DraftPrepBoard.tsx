import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, Search, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { championDisplayName } from '@/lib/championDisplay'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import type { ChampionMeta } from '@/hooks/useAllChampions'
import { getChampionRoles, ROLES, type Role } from '@/lib/championRoles'
import { pickLabel } from '@/lib/draftPrep'

/**
 * Drafter lot 11: the visual pieces of Draft Sim › Préparation (mockups 13d, 13i, 13j): the two team columns (bans, 5
 * pick cards that share the column's height), the champion grid that scrolls inside, the search and role filters. The
 * colours are the draft room's: blue #77B7FE, red #FE9790, the active case cyan #3FD8E8.
 */

export const SIDE_COLOR = { blue: '#77B7FE', red: '#FE9790' } as const
export const ACTIVE_CYAN = '#3FD8E8'

export function ChampPortrait({ championKey, className, dim }: { championKey: string; className?: string; dim?: boolean }) {
  const url = useChampionIconUrl(championKey)
  return url
    ? <img src={url} alt="" loading="lazy" decoding="async" className={cn('block rounded object-cover', dim && 'opacity-50 grayscale', className)} />
    : <span className={cn('block rounded bg-hextech-elevated', className)} />
}

type SuggestionProps = { label: string; canAnswer: boolean; canWithdraw: boolean; onKeep: () => void; onRefuse: () => void }

export function SuggestionLabel({ label }: { label: string }) {
  return <span className="inline-block max-w-full truncate rounded-sm border border-dashed border-hextech-text-dim px-1 text-[9px] font-bold uppercase leading-4 tracking-wide text-hextech-text">{label}</span>
}

/** A suggestion's tag and the staff's answer (13j). */
export function SuggestionTag(props: SuggestionProps) {
  return <span className="flex min-w-0 flex-wrap items-center gap-1"><SuggestionLabel label={props.label} /><SuggestionButtons {...props} /></span>
}

export function SuggestionButtons({ canAnswer, canWithdraw, onKeep, onRefuse }: SuggestionProps) {
  const { t } = useTranslation()
  return (
    <span className="flex shrink-0 items-center gap-1 [@media(min-height:820px)]:flex-col [@media(min-height:820px)]:items-stretch">
      {canAnswer && (
        <>
          <button type="button" onClick={(e) => { e.stopPropagation(); onKeep() }} className="rounded-sm bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-hextech-black hover:bg-emerald-400">{t('draftPrep.suggestion.keep')}</button>
          <button type="button" onClick={(e) => { e.stopPropagation(); onRefuse() }} className="rounded-sm border border-hextech-border-dim px-1.5 py-0.5 text-[10px] font-bold text-hextech-text-bright hover:border-hextech-red">{t('draftPrep.suggestion.refuse')}</button>
        </>
      )}
      {!canAnswer && canWithdraw && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onRefuse() }} className="rounded-sm border border-hextech-border-dim px-1.5 py-0.5 text-[10px] text-hextech-text hover:border-hextech-red">{t('draftPrep.suggestion.withdraw')}</button>
      )}
    </span>
  )
}

export interface SlotView {
  champion: string | null
  /** Simulation: the champion hovered but not validated yet on the active step. */
  hover?: string | null
  active?: boolean
  selected?: boolean
  lane?: string | null
  suggestion?: { label: string; canAnswer: boolean; canWithdraw: boolean; onKeep: () => void; onRefuse: () => void; champion: string } | null
}

/** One team: header, the 5 bans, the 5 pick cards. */
export function TeamColumn({ side, title, subtitle, tag, bans, picks, onBan, onPick, onClearBan, onClearPick, canClear }: {
  side: 'blue' | 'red'
  title: string
  subtitle: string
  tag: string
  bans: SlotView[]
  picks: SlotView[]
  onBan: (i: number) => void
  onPick: (i: number) => void
  onClearBan: (i: number) => void
  onClearPick: (i: number) => void
  canClear: boolean
}) {
  const { t } = useTranslation()
  const color = SIDE_COLOR[side]
  return (
    <div className="flex min-h-0 flex-col gap-2" data-testid={`prep-column-${side}`}>
      <div className="flex items-center gap-2 rounded-md border border-hextech-border-dim bg-hextech-dark px-2.5 py-1.5" style={{ borderTop: `2px solid ${color}` }}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border font-mono text-[11px] font-bold" style={{ borderColor: color, color }}>{tag}</span>
        <span className="min-w-0">
          <span className="block font-display text-base font-bold uppercase leading-tight tracking-wide" style={{ color }}>{title}</span>
          <span className="block truncate text-[11px] text-hextech-text-dim">{subtitle}</span>
        </span>
      </div>
      <div className="flex items-center gap-1.5 rounded-md border border-hextech-border-dim bg-hextech-dark px-2 py-1.5">
        <span className="mr-1 text-[10px] font-bold tracking-widest text-hextech-text-dim">{t('draftPrep.bans')}</span>
        {bans.map((b, i) => (
          <button key={i} type="button" onClick={() => onBan(i)} onContextMenu={(e) => { if (canClear && b.champion) { e.preventDefault(); onClearBan(i) } }}
            aria-label={b.champion ? championDisplayName(b.champion) : t('draftPrep.banN', { n: i + 1 })}
            title={b.champion ? championDisplayName(b.champion) : undefined}
            className={cn('relative flex aspect-square min-w-0 flex-1 items-center justify-center overflow-hidden rounded-sm border text-[9px] text-hextech-text-dim',
              b.champion || b.hover ? 'border-hextech-border-dim' : 'border-dashed border-hextech-border-dim',
              b.selected && 'border-hextech-gold', b.active && 'border-[#3FD8E8] shadow-[0_0_8px_rgba(63,216,232,.6)]',
              b.suggestion && 'border-dashed border-hextech-text')} style={{ maxWidth: 40 }}>
            {b.champion || b.hover || b.suggestion
              ? <>
                  <ChampPortrait championKey={(b.champion ?? b.hover ?? b.suggestion?.champion)!} className="h-full w-full" dim={!b.champion} />
                  {b.champion && <span aria-hidden className="absolute left-[-20%] top-1/2 h-px w-[140%] -rotate-45 bg-hextech-red/90" />}
                </>
              : `B${i + 1}`}
          </button>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-5 gap-2">
        {picks.map((p, i) => (
          <PickCard key={i} side={side} label={pickLabel(side, i)} slot={p} onClick={() => onPick(i)} onClear={canClear && p.champion ? () => onClearPick(i) : undefined} />
        ))}
      </div>
    </div>
  )
}

function PickCard({ side, label, slot, onClick, onClear }: { side: 'blue' | 'red'; label: string; slot: SlotView; onClick: () => void; onClear?: () => void }) {
  const { t } = useTranslation()
  const shown = slot.champion ?? slot.hover ?? slot.suggestion?.champion ?? null
  const status = slot.champion ? (slot.lane ? t(`draftPrep.lane.${slot.lane}`) : t('draftPrep.status.set'))
    : slot.hover ? t('draftPrep.status.hover')
      : slot.suggestion ? null : t('draftPrep.status.later')
  return (
    <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      data-testid="prep-pick"
      className={cn('group relative flex min-h-0 items-center gap-2.5 overflow-hidden rounded-md border bg-hextech-dark px-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-hextech-gold',
        shown ? 'border-hextech-border-dim' : 'border-dashed border-hextech-border-dim',
        slot.selected && 'border-hextech-gold',
        slot.active && 'border-[#3FD8E8] bg-[#3FD8E8]/[.06] shadow-[0_0_14px_rgba(63,216,232,.35)]',
        slot.suggestion && 'border-dashed border-hextech-text bg-hextech-dark/60')}
      style={{ borderLeft: `3px solid ${SIDE_COLOR[side]}` }}>
      <span className="w-6 shrink-0 font-mono text-[11px] font-bold" style={{ color: SIDE_COLOR[side] }}>{label}</span>
      {shown
        ? <ChampPortrait championKey={shown} dim={!slot.champion} className="aspect-square h-[min(64px,70%)] w-auto shrink-0 border" />
        : null}
      <span className="min-w-0 flex-1">
        {shown && <span className={cn('block truncate font-display text-[clamp(13px,1.2vw,20px)] font-bold uppercase leading-tight', slot.champion ? 'text-hextech-text-bright' : 'text-hextech-text')}>{championDisplayName(shown)}</span>}
        {status && <span className={cn('block truncate text-[11px] [@media(max-height:820px)]:hidden', slot.hover && !slot.champion ? 'text-[#3FD8E8]' : 'text-hextech-text-dim')}>{status}</span>}
        {slot.suggestion && <span className="block leading-none [@media(max-height:820px)]:hidden"><SuggestionLabel label={slot.suggestion.label} /></span>}
      </span>
      {slot.suggestion && <SuggestionButtons {...slot.suggestion} />}
      {!shown && <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border border-hextech-border-dim text-hextech-text"><Plus className="h-3 w-3" /></span>}
      {onClear && (
        <button type="button" aria-label={t('draftPrep.clearSlot')} onClick={(e) => { e.stopPropagation(); onClear() }}
          className="absolute right-1.5 top-1.5 hidden rounded-sm p-0.5 text-hextech-text-dim hover:text-hextech-red group-hover:block group-focus-within:block"><X className="h-3.5 w-3.5" /></button>
      )}
    </div>
  )
}

export type RoleFilter = Role | 'ALL'

/** Search, role filters and the action button, in one row (the button never moves, as in the room). */
export function GridControls({ query, onQuery, role, onRole, action }: {
  query: string; onQuery: (q: string) => void; role: RoleFilter; onRole: (r: RoleFilter) => void; action?: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-1.5">
      <label className="relative flex h-9 min-w-0 flex-[0_1_180px] items-center">
        <Search aria-hidden className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-hextech-text-dim" />
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder={t('draftPrep.search')} aria-label={t('draftPrep.search')}
          className="h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-dark pl-8 pr-2 text-sm text-hextech-text-bright placeholder:text-hextech-text-dim focus:border-hextech-gold focus:outline-none" />
      </label>
      <div role="radiogroup" aria-label={t('draftPrep.roleFilter')} className="flex min-w-0 gap-1">
        {(['ALL', ...ROLES] as RoleFilter[]).map((r) => (
          <button key={r} type="button" role="radio" aria-checked={role === r} onClick={() => onRole(r)}
            className={cn('h-9 rounded-md border px-2 text-xs font-semibold',
              role === r ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold' : 'border-hextech-border-dim bg-hextech-dark text-hextech-text-bright hover:border-hextech-text-dim',
              'max-[1279px]:hidden')}>
            {t(`draftPrep.role.${r}`)}
          </button>
        ))}
        <select aria-label={t('draftPrep.roleFilter')} value={role} onChange={(e) => onRole(e.target.value as RoleFilter)}
          className="hidden h-9 rounded-md border border-hextech-border-dim bg-hextech-dark px-1.5 text-xs text-hextech-text-bright max-[1279px]:block">
          {(['ALL', ...ROLES] as RoleFilter[]).map((r) => <option key={r} value={r}>{t(`draftPrep.role.${r}`)}</option>)}
        </select>
      </div>
      {action}
    </div>
  )
}

/** The champion grid, scrolling inside its frame. Used champions are greyed with their state. */
export function ChampionGrid({ champions, query, role, used, onPick, selected }: {
  champions: ChampionMeta[]
  query: string
  role: RoleFilter
  used: Map<string, 'pick' | 'ban'>
  selected: string | null
  onPick: (key: string) => void
}) {
  const { t } = useTranslation()
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return champions.filter((c) => (!q || c.name.toLowerCase().includes(q) || c.key.toLowerCase().includes(q))
      && (role === 'ALL' || getChampionRoles(c.key, c.tags).includes(role)))
  }, [champions, query, role])
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden rounded-md border border-hextech-border-dim bg-hextech-dark">
      <div className="absolute inset-0 overflow-y-auto p-2">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-1.5">
          {shown.map((c) => {
            const state = used.get(c.key)
            return (
              <button key={c.key} type="button" disabled={!!state} onClick={() => onPick(c.key)} title={c.name} data-testid="prep-champ"
                className={cn('group flex min-w-0 flex-col items-center gap-0.5 rounded-md p-0.5 text-[11px] text-hextech-text-bright outline-none focus-visible:ring-2 focus-visible:ring-hextech-gold',
                  selected === c.key && 'ring-2 ring-[#3FD8E8]', state && 'cursor-not-allowed')}>
                <span className="relative block w-full">
                  <ChampPortrait championKey={c.key} dim={!!state} className="aspect-square w-full border border-hextech-border-dim group-hover:border-hextech-gold" />
                  {state && <span className={cn('absolute bottom-0.5 right-0.5 rounded-sm px-1 text-[8px] font-bold text-hextech-black', state === 'ban' ? 'bg-[#FE9790]' : 'bg-[#FE9790]/80')}>{t(`draftPrep.used.${state}`)}</span>}
                </span>
                <span className={cn('w-full truncate text-center', state && 'text-hextech-text-dim')}>{c.name}</span>
              </button>
            )
          })}
        </div>
        {shown.length === 0 && <p className="p-4 text-center text-sm text-hextech-text-dim">{t('draftPrep.noChampion')}</p>}
      </div>
    </div>
  )
}

export function IconButton({ label, onClick, children, className, disabled }: { label: string; onClick: () => void; children: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-hextech-border-dim bg-hextech-dark text-hextech-text-bright hover:border-hextech-gold disabled:opacity-40', className)}>
      {children}
    </button>
  )
}

