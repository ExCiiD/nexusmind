import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Group, GroupMember } from '@/lib/collab'
import { staffTagOf, tagChoicesOf, isCoach, type StaffTag } from '@/lib/planningStaffView'

/** The pill of a staff tag (manager référent, head coach, assistant coach), in the colours of maquette 51-6. */
export function StaffTagPill({ tag, className }: { tag: StaffTag; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={cn('whitespace-nowrap rounded-full border px-1.5 py-px text-[11px] font-semibold',
      tag === 'referent' ? 'border-brand/60 text-brand' : tag === 'head' ? 'border-side/60 text-side' : 'border-win/60 text-win', className)}>
      {t(`staffTags.tag.${tag}`)}
    </span>
  )
}

/** Lot 25: the group has the tags (the migration is in: a level on the members or a referent field on the group). */
export const hasStaffTags = (g: Group) => g.referentManager !== undefined || g.members.some((m) => m.coachLevel !== undefined)

type Choice = StaffTag | 'none'

/**
 * Lot 25 « Tag de staff » (maquette v2/51-planning-6): the member's tag and, for the owner, « Changer » — the tags this
 * member may get (référent for a manager, head / assistant for a coach) and « Aucun tag », each with what it allows.
 * A coach without a level is a head coach, so a coach has no « Aucun tag ».
 */
export function StaffTagMenu({ group, member, canEdit, busy, onPick }: {
  group: Group
  member: GroupMember
  canEdit: boolean
  busy: boolean
  onPick: (choice: Choice) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // Opens upward when the bottom of the list (or of the window) would cut it.
  const [up, setUp] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const toggle = () => {
    if (!open && box.current) {
      const r = box.current.getBoundingClientRect()
      let el: HTMLElement | null = box.current.parentElement
      while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement
      const bottom = Math.min(el ? el.getBoundingClientRect().bottom : window.innerHeight, window.innerHeight)
      setUp(r.bottom + 280 > bottom)
    }
    setOpen((v) => !v)
  }
  const tag = staffTagOf(group, member)
  const choices: Choice[] = [...tagChoicesOf(member), ...(isCoach(member) ? [] : ['none' as const])]
  const current: Choice = tag ?? 'none'
  const name = (member.displayName || member.riotId || '—').split('#')[0]
  const referentName = (() => {
    const r = group.members.find((m) => m.userId === group.referentManager)
    return r ? (r.displayName || r.riotId || '—').split('#')[0] : null
  })()

  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  if (!canEdit || (choices.length < 2 && current === choices[0])) {
    return tag ? <StaffTagPill tag={tag} /> : <span className="text-xs text-hextech-text-dim">—</span>
  }
  return (
    <div ref={box} className="relative flex items-center gap-1.5" data-staff-tag={member.userId}>
      {tag && <StaffTagPill tag={tag} />}
      <button type="button" onClick={toggle} disabled={busy} aria-haspopup="true" aria-expanded={open}
        aria-label={t('staffTags.change', { name })}
        className={cn('flex h-7 items-center gap-1 rounded border px-2 text-xs text-hextech-text-bright hover:border-hextech-border', open ? 'border-hextech-gold' : 'border-hextech-border-dim')}>
        {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : t('staffTags.changeShort')}<ChevronDown className="h-3 w-3" aria-hidden />
      </button>
      {open && (
        <div role="radiogroup" aria-label={t('staffTags.menuTitle', { name })}
          className={cn('absolute right-0 z-dropdown w-[320px] rounded-lg border border-hextech-border bg-hextech-dark p-2 shadow-xl', up ? 'bottom-full mb-1' : 'top-full mt-1')}>
          <p className="px-2 pb-1.5 pt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text">{t('staffTags.menuTitle', { name })}</p>
          {choices.map((c) => {
            const on = c === current
            return (
              <button key={c} type="button" role="radio" aria-checked={on}
                onClick={() => { setOpen(false); if (!on) onPick(c) }}
                className={cn('flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hextech-elevated', on && 'bg-hextech-elevated')}>
                <span aria-hidden className={cn('mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border', on ? 'border-hextech-gold' : 'border-hextech-text-dim')}>
                  {on && <span className="h-1.5 w-1.5 rounded-full bg-hextech-gold" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-hextech-text-bright">{t(`staffTags.option.${c}.label`)}</span>
                  <span className="block text-xs text-hextech-text-dim">
                    {c === 'referent' && referentName && group.referentManager !== member.userId
                      ? t('staffTags.option.referent.hintTaken', { name: referentName })
                      : t(`staffTags.option.${c}.hint`)}
                  </span>
                </span>
              </button>
            )
          })}
          {/* Cyber L3: a coach named again or re-invited comes back as head coach. */}
          {isCoach(member) && <p className="px-2 pb-1 pt-1.5 text-[11px] text-hextech-text-dim">{t('staffTags.reinviteNote')}</p>}
        </div>
      )}
    </div>
  )
}

/** Lot 25 « Qui peut quoi » (maquette 51-6): what each tag and role allows, the same for everyone. */
export function WhoCanWhatCard() {
  const { t } = useTranslation()
  const rows: Array<{ id: string; pill: React.ReactNode }> = [
    { id: 'referent', pill: <StaffTagPill tag="referent" /> },
    { id: 'head', pill: <StaffTagPill tag="head" /> },
    { id: 'assistant', pill: <StaffTagPill tag="assistant" /> },
    { id: 'analyst', pill: <span className="whitespace-nowrap rounded-full border border-hextech-border px-1.5 py-px text-[11px] font-semibold text-hextech-text">{t('coaching.roles.analyst')}</span> },
    { id: 'player', pill: <span className="whitespace-nowrap rounded-full border border-hextech-border px-1.5 py-px text-[11px] font-semibold text-hextech-text">{t('coaching.roles.player')}</span> },
  ]
  return (
    <section className="rounded-xl border border-hextech-border-dim p-4" data-testid="who-can-what">
      <h3 className="mb-2 font-condensed text-lg font-extrabold uppercase text-hextech-text-bright">{t('staffTags.whoTitle')}</h3>
      <ul className="divide-y divide-hextech-border-dim">
        {rows.map((r) => (
          <li key={r.id} className="grid grid-cols-[minmax(0,auto)_1fr] items-start gap-3 py-2">
            <span className="pt-0.5">{r.pill}</span>
            <span className="text-xs leading-5 text-hextech-text">{t(`staffTags.who.${r.id}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
