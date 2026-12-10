/**
 * Lot 20 rév. 2 (DIRECTION « Révision 2 », maquette v2/46-stats-coach-1-stats, menu ouvert): « Joueurs » is a menu again,
 * like the old « Joueurs affichés », but it decides who COUNTS: an unchecked player leaves the team's averages, which are
 * computed again (collectiveRecapCore), and stays in the table, greyed, « hors moyenne ». Three groups (Titulaires, Subs,
 * En essai) with each player's games, two shortcuts (Titulaires, Tous). The choice is the one the old picker saved
 * (statsSelectionGet / Set: it follows me on every device); by default the starters, or everyone without a starter.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStatsSelection } from '@/components/team/StatsPlayerPicker'
import { statsPlayerKeys } from '@/lib/tryoutsLogic'
import type { RosterEntry } from '@/lib/trials'
import type { TeamMember } from '@/lib/ipc'

type StatsRow = { memberId: string; displayName: string; gamesPlayed: number; guestId?: string | null }
export type MenuGroup = 'starters' | 'subs' | 'trials'

/** The roster entry of a stats row: by guest id, else by the member's puuid or Riot ID key. */
export function entryOfRow(row: StatsRow, members: readonly TeamMember[], roster: readonly RosterEntry[]): RosterEntry | null {
  if (row.guestId) { const e = roster.find((r) => r.guestId === row.guestId); if (e) return e }
  const m = members.find((x) => x.id === row.memberId)
  if (!m) return null
  const keys = statsPlayerKeys(m)
  return roster.find((r) => !!r.key && (keys.includes(r.key) || (!!r.puuid && keys.includes(r.puuid)))) ?? null
}

const groupOf = (r: RosterEntry): MenuGroup | null =>
  r.lineup === 'starter' ? 'starters' : r.lineup === 'sub' ? 'subs' : r.roles?.includes('tryout') || r.kind === 'guest' ? 'trials' : r.plays ? 'trials' : null

/**
 * Who counts. `counted(row)` for a table row; `entries` the menu's players (with their group and games); `defaultKeys` the
 * starters (or everyone). Without a roster (no group yet): every member counts, the guests do not.
 */
export function useCountedPlayers(groupId: string | null | undefined, rows: readonly StatsRow[], members: readonly TeamMember[], isGuest: (row: StatsRow) => boolean) {
  const { roster, save } = useStatsSelection(groupId)
  const [saved, setSaved] = useState<string[] | null | undefined>(undefined)
  // The saved choice as the picker reads it (null = the default); kept here so a click shows at once.
  useEffect(() => {
    let alive = true
    if (!groupId) return
    void window.api.statsSelectionGet(groupId).then((k) => { if (alive) setSaved(k ?? null) }).catch(() => { if (alive) setSaved(null) })
    return () => { alive = false }
  }, [groupId])

  const entries = useMemo(() => {
    if (!roster) return []
    const withKey = roster.filter((r) => !!r.key)
    return withKey.flatMap((r) => {
      const group = groupOf(r)
      const row = rows.find((x) => entryOfRow(x, members, roster)?.key === r.key) ?? null
      if (!group && !row) return []
      return [{ entry: r, group: group ?? 'trials' as MenuGroup, games: row?.gamesPlayed ?? 0, memberId: row?.memberId ?? null }]
    })
  }, [roster, rows, members])

  const defaultKeys = useMemo(() => {
    const starters = entries.filter((e) => e.group === 'starters').map((e) => e.entry.key as string)
    return starters.length ? starters : entries.map((e) => e.entry.key as string)
  }, [entries])
  const keys = useMemo(() => {
    const all = new Set(entries.map((e) => e.entry.key as string))
    const mine = (saved ?? []).filter((k) => all.has(k) || entries.some((e) => statsPlayerKeys(e.entry).includes(k)))
      .map((k) => entries.find((e) => e.entry.key === k || statsPlayerKeys(e.entry).includes(k))!.entry.key as string)
    return new Set(mine.length ? mine : defaultKeys)
  }, [saved, entries, defaultKeys])

  const counted = useCallback((row: StatsRow) => {
    if (!roster || entries.length === 0) return !isGuest(row)
    const e = entryOfRow(row, members, roster)
    return e?.key ? keys.has(e.key) : !isGuest(row)
  }, [roster, entries.length, members, keys, isGuest])

  const set = useCallback((next: string[] | null) => {
    setSaved(next)
    void save(next)
  }, [save])
  const isDefault = keys.size === defaultKeys.length && defaultKeys.every((k) => keys.has(k))
  return { entries, keys, defaultKeys, counted, set, isDefault, ready: !!roster }
}

export function PlayersMenu({ entries, keys, isDefault, onChange, roleOf, footer, badge }: {
  entries: ReturnType<typeof useCountedPlayers>['entries']
  keys: Set<string>
  isDefault: boolean
  onChange: (keys: string[] | null) => void
  /** v2 (10/12): the role picker of a player seen at several roles in team games (null for the others). */
  roleOf?: (memberId: string | null) => ReactNode | null
  /** v2: what else decides the games counted (« sessions non planifiées »), under the players. */
  footer?: ReactNode
  /** v2: a short note on the button when a role or the unplanned toggle narrows the games. */
  badge?: string | null
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  // Audit 10/12 (I-10.6): at 1024 the 20 rem menu ran ~90 px past the window's right and bottom edges (page scroll).
  // It now opens under the button, shifted left as much as the window needs, and scrolls inside below the window's bottom.
  const [place, setPlace] = useState<CSSProperties>({})
  useLayoutEffect(() => {
    if (!open) return
    const fit = () => {
      const r = root.current?.getBoundingClientRect(), b = trigger.current?.getBoundingClientRect()
      if (!r || !b) return
      const width = Math.min(320, window.innerWidth - 24)
      const left = Math.min(b.left - r.left, window.innerWidth - 12 - width - r.left)
      setPlace({ left, width, maxHeight: Math.max(160, window.innerHeight - b.bottom - 16) })
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [open])
  if (entries.length === 0) return null

  const toggle = (key: string) => {
    const next = new Set(keys)
    if (next.has(key)) next.delete(key); else next.add(key)
    // Never an empty choice (it would mean « back to the default »).
    if (next.size > 0) onChange([...next])
  }
  const allKeys = entries.map((e) => e.entry.key as string)
  // The line beside the menu names the unchecked players who have games (the others change nothing).
  const out = entries.filter((e) => !keys.has(e.entry.key as string) && e.games > 0)
  const groups: MenuGroup[] = ['starters', 'subs', 'trials']
  const tag = (g: MenuGroup) => t(`team.lot20.players.tag.${g}`)

  return (
    <div ref={root} className="relative flex min-w-[12rem] flex-1 items-center gap-2" data-players-menu>
      <span className="text-xs text-ink-low">{t('team.lot20.players.label')}</span>
      <button ref={trigger} type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-rule-strong bg-surface px-2.5 text-xs font-semibold text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        {t('team.lot20.players.count', { n: keys.size, total: entries.length })}
        <span className="font-normal text-ink-low">{isDefault ? t('team.lot20.players.starters') : t('team.lot20.players.mine')}</span>
        {badge && <span className="rounded bg-brand/15 px-1 text-[10.5px] font-semibold text-brand">{badge}</span>}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      {out.length > 0 && (
        <span className="hidden min-w-0 truncate text-xs text-ink-low min-[1200px]:inline" title={out.map((e) => `${e.entry.displayName} (${tag(e.group)})`).join(', ')}>
          {t('team.lot20.players.out', { list: out.map((e) => `${e.entry.displayName} (${tag(e.group)})`).join(', ') })}
        </span>
      )}
      {open && (
        <div role="group" aria-label={t('team.lot20.players.menuLabel')} style={place} className="absolute left-0 top-full z-40 mt-1 w-80 overflow-y-auto overscroll-contain rounded-lg border border-rule-strong bg-surface p-2 shadow-2xl" data-players-popup>
          {groups.map((g) => {
            const list = entries.filter((e) => e.group === g)
            if (!list.length) return null
            return (
              <div key={g} className="mb-1">
                <p className="px-1.5 pb-0.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-ink-low">{t(`team.lot20.players.group.${g}`)}</p>
                {list.map((e) => {
                  const k = e.entry.key as string
                  const on = keys.has(k)
                  const last = on && keys.size === 1
                  const role = roleOf?.(e.memberId) ?? null
                  return (
                    <div key={k}>
                    <label className={cn('flex h-7 cursor-pointer items-center gap-2 rounded px-1.5 text-xs hover:bg-raised', on && 'bg-raised/60')} title={last ? t('statsPicker.atLeastOne') : undefined}>
                      <input type="checkbox" className="peer sr-only" checked={on} disabled={last} onChange={() => toggle(k)} />
                      <span aria-hidden className={cn('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border peer-focus-visible:ring-2 peer-focus-visible:ring-link', on ? 'border-brand bg-brand' : 'border-rule-strong bg-ground')}>{on && <Check className="h-2.5 w-2.5 text-ground" />}</span>
                      <span className="min-w-0 truncate font-semibold text-ink-hi">{e.entry.displayName}</span>
                      {e.entry.lane && <span className="shrink-0 text-ink-low">{t(`tryouts.roles.${e.entry.lane}`)}</span>}
                      <span className="ml-auto shrink-0 tabular-nums text-ink-low">
                        {t('team.lot20.players.games', { count: e.games })}{e.entry.kind === 'guest' ? ` · ${t('team.lot20.players.guest')}` : ''}
                      </span>
                    </label>
                    {role && <div className="flex min-h-7 items-center gap-2 py-0.5 pl-7 pr-1.5 text-xs" data-role-filter>{role}</div>}
                    </div>
                  )
                })}
              </div>
            )
          })}
          {footer && <div className="mt-1 border-t border-rule px-1.5 pt-2">{footer}</div>}
          <div className="mt-1 flex items-center gap-2 border-t border-rule px-1.5 pt-2">
            <p className="min-w-0 flex-1 text-[11px] leading-snug text-ink-low">{t('team.lot20.players.hint')}</p>
            <button type="button" onClick={() => onChange(null)} disabled={isDefault} className="h-7 shrink-0 rounded-md border border-rule px-2 text-xs text-ink hover:text-ink-hi disabled:opacity-50">{t('team.lot20.players.starterShortcut')}</button>
            <button type="button" onClick={() => onChange(allKeys)} disabled={keys.size === allKeys.length} className="h-7 shrink-0 rounded-md border border-rule px-2 text-xs text-ink hover:text-ink-hi disabled:opacity-50">{t('team.lot20.players.all')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
