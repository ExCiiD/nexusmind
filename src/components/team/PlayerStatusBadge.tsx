/**
 * A player's status in the team (DECISIONS 02/12): titulaire, sub or essai, one colour each, the same in the Champion
 * Pool row and the team tables. Theme tokens `--status-starter`, `--status-sub`, `--status-trial` (themeV4
 * `statusColors`: the 14 palettes and the custom theme, Lc 60 on ground, surface and raised).
 */
import { useTranslation } from 'react-i18next'
import type { PlayerStatus } from '@/lib/laneSlotsCore'
import type { RosterEntry } from '@/lib/trials'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { cn } from '@/lib/utils'

/**
 * The group roster with each player's status (docs/contracts/player-status.md: `RosterEntry.status`). Same cache key and
 * loader as the Lobby's lineup: one read for every screen.
 */
export function useRosterEntries(groupId: string | null | undefined): RosterEntry[] {
  const q = useCachedResource<RosterEntry[]>(groupId ? groupKey(groupId, 'roster-all') : null, () => (window.api.groupRosterList ?? window.api.rosterList)(groupId!))
  return q.data ?? []
}

export const STATUS_COLOR: Record<PlayerStatus, string> = {
  starter: 'var(--status-starter)',
  sub: 'var(--status-sub)',
  trial: 'var(--status-trial)',
}

/** « Titulaire » / « Sub » / « Essai » in the status colour, on a light tint of it. */
export function PlayerStatusBadge({ status, className }: { status: PlayerStatus; className?: string }) {
  const { t } = useTranslation()
  const c = STATUS_COLOR[status]
  return (
    <span data-status={status}
      className={cn('inline-flex shrink-0 items-center rounded px-1.5 py-px text-[10px] font-semibold leading-4', className)}
      style={{ color: c, backgroundColor: `color-mix(in srgb, ${c} 14%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${c} 45%, transparent)` }}>
      {t(`playerStatus.${status}`)}
    </span>
  )
}
