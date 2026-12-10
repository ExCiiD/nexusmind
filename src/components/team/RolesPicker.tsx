import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { ToggleChip } from '@/components/ui/game-controls'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import { STAFF_ROLES, type RosterEntry, type RosterRole } from '@/lib/trials'
import { checkRosterRoles } from '@/lib/tryoutsLogic'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import { invalidateGroupRoles } from '@/lib/groupQueries'

const PLAY_ROLES: RosterRole[] = ['starter', 'sub', 'tryout']
const playsOf = (roles: readonly RosterRole[]) => roles.some((r) => PLAY_ROLES.includes(r))
const PANEL_W = 288 // px, the popup's width (w-72)

/** The roles of a person as words, « Sub · Analyste » (the cumulative list of docs/contracts/roster.md). */
export function RoleBadges({ roles, skip = [], className }: { roles: readonly RosterRole[]; skip?: readonly RosterRole[]; className?: string }) {
  const { t } = useTranslation()
  const shown = roles.filter((r) => !skip.includes(r))
  if (shown.length === 0) return null
  return <span className={cn('text-xs text-ink-low', className)}>{shown.map((r) => t(`rosterRoles.${r}`)).join(' · ')}</span>
}

/**
 * The roles of one person, cumulative checkboxes (owner, coach, manager: docs/contracts/roster.md). Starter and Sub
 * exclude each other. « Owner » is shown, never editable. The staff roles (coach, manager, analyst) are the owner's
 * alone, and so is turning « plays » on or off for someone who has a staff role or is the owner (Cyber B1): those
 * controls are greyed out, with the reason written under them, never hidden. 02/12: on their own line the owner may
 * tick coach / manager / analyst too, as display labels (« Propriétaire · Coach »): no right comes with them.
 */
export function RolesPicker({ group, entry, onChanged }: { group: Group; entry: RosterEntry; onChanged: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const callerIsOwner = group.myRole === 'owner'
  const isMember = entry.kind === 'member'
  const isStaffOrOwner = isMember && entry.roles.some((r) => r === 'owner' || (STAFF_ROLES as readonly string[]).includes(r))
  const label = (r: RosterRole) => t(`rosterRoles.${r}`)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    const h = panelRef.current?.offsetHeight ?? 320
    const below = r.bottom + 4 + h <= window.innerHeight - 8
    setPos({
      top: below ? r.bottom + 4 : Math.max(8, r.top - 4 - h),
      // Opens to the right of the button (over the table), never over the sidebar.
      left: Math.min(Math.max(8, r.left), window.innerWidth - PANEL_W - 8),
    })
  }, [])
  const toggleOpen = () => { if (!open) place(); setOpen((o) => !o) }
  useLayoutEffect(() => { if (open) place() }, [open, place])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const tgt = e.target as Node
      if (!panelRef.current?.contains(tgt) && !btnRef.current?.contains(tgt)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus() } }
    const onMove = () => place()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, place])

  const apply = async (roles: RosterRole[]) => {
    const check = checkRosterRoles(roles, { kind: entry.kind, currentRoles: entry.roles }, callerIsOwner)
    if (!check.ok) { toast({ title: t(`rosterRoles.errors.${check.code}`), variant: 'destructive' }); return }
    setBusy(true)
    try {
      await window.api.rosterSetRoles(group.id, isMember ? { userId: entry.userId! } : { guestId: entry.guestId! }, check.roles)
      // 03/12: the Planning's starters and the rosters refetch at once (no restart).
      invalidateGroupRoles(group.id)
      onChanged()
    } catch (err) { toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }
  const toggle = (r: RosterRole, on: boolean) => {
    let next = on ? [...entry.roles, r] : entry.roles.filter((x) => x !== r)
    if (on && r === 'starter') next = next.filter((x) => x !== 'sub')
    if (on && r === 'sub') next = next.filter((x) => x !== 'starter')
    void apply(next)
  }
  /** Would this checkbox flip « plays » (none ↔ at least one)? Starter ↔ Sub keeps it. */
  const flipsPlays = (r: RosterRole, on: boolean) => {
    const after = on ? [...entry.roles.filter((x) => !(r === 'starter' && x === 'sub') && !(r === 'sub' && x === 'starter')), r] : entry.roles.filter((x) => x !== r)
    return playsOf(after) !== playsOf(entry.roles)
  }
  const playRoles = entry.kind === 'guest' ? PLAY_ROLES : PLAY_ROLES
  const staffRoles = isMember ? STAFF_ROLES : []
  const blockedByB1 = (r: RosterRole, on: boolean) => !callerIsOwner && isStaffOrOwner && flipsPlays(r, on)
  const reasons: string[] = []
  if (!callerIsOwner && staffRoles.length > 0) reasons.push(t('rosterRoles.staffOwnerOnly'))
  if (!callerIsOwner && isStaffOrOwner) reasons.push(t('rosterRoles.playsOwnerOnly'))

  return (
    <>
      <button ref={btnRef} type="button" onClick={toggleOpen} aria-expanded={open} aria-haspopup="dialog"
        className="inline-flex h-7 cursor-pointer items-center rounded-md border border-rule-strong px-2 text-xs font-medium text-ink hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" aria-label={t('rosterRoles.change', { name: entry.displayName })}>
        {t('rosterRoles.edit')}
      </button>
      {open && pos && createPortal(
      // Rendered on <body> (02/12, user report: the popup was clipped inside the staff table's scroll box).
      <div ref={panelRef} role="dialog" aria-label={t('rosterRoles.change', { name: entry.displayName })}
        style={{ position: 'fixed', top: pos.top, left: pos.left, width: PANEL_W }}
        className="z-popover rounded-md border border-rule-strong bg-surface p-3 shadow-menu">
        <p className="mb-2 text-xs font-semibold text-ink-hi">{entry.displayName}</p>
        {/* 06/12 (« formulaires génériques »): the roles as toggle chips, the play roles and the staff roles on two lines. */}
        <fieldset disabled={busy} className="space-y-2">
          <legend className="sr-only">{t('rosterRoles.change', { name: entry.displayName })}</legend>
          {entry.roles.includes('owner') && (
            <div className="flex items-center gap-2 text-xs text-ink-low"><ToggleChip pressed disabled onPressedChange={() => undefined}>{label('owner')}</ToggleChip>({t('rosterRoles.ownerFixed')})</div>
          )}
          <div className="flex flex-wrap gap-1.5">
          {playRoles.map((r) => {
            const on = entry.roles.includes(r)
            const blocked = blockedByB1(r, !on)
            return (
              <ToggleChip key={r} pressed={on} disabled={blocked} onPressedChange={(next) => toggle(r, next)}>{label(r)}</ToggleChip>
            )
          })}
          </div>
          {staffRoles.length > 0 && <div className="border-t border-rule" role="separator" />}
          {staffRoles.length > 0 && <div className="flex flex-wrap gap-1.5">
          {staffRoles.map((r) => (
            <ToggleChip key={r} pressed={entry.roles.includes(r)} disabled={!callerIsOwner} onPressedChange={(next) => toggle(r, next)}>{label(r)}</ToggleChip>
          ))}
          </div>}
          {callerIsOwner && entry.roles.includes('owner') && <p className="text-xs text-ink-low">{t('rosterRoles.ownerLabels')}</p>}
        </fieldset>
        {reasons.length > 0 && <ul className="mt-2 space-y-1 text-xs text-ink-low">{reasons.map((x) => <li key={x}>{x}</li>)}</ul>}
        <p className="mt-2 text-xs text-ink-low">{t('rosterRoles.exclusive')}</p>
        <Button size="sm" variant="ghost" className="mt-1 h-6 px-1 text-xs" onClick={() => { setOpen(false); btnRef.current?.focus() }}>{t('rosterRoles.close')}</Button>
      </div>, document.body)}
    </>
  )
}
