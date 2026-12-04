/**
 * Lot 26 · a group's tournaments (Back: tournamentsList, one call for series, tournaments, teams, matches, weeks,
 * records), cached per group and refreshed with the calendar. `bundle` is null while the server has not the tables
 * (the screens then keep the old « Officiel » flow).
 */
import { useCallback } from 'react'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { groupKey } from '@/lib/groupQueries'
import { invalidateCached } from '@/lib/queryCache'
import { tournamentLogoUrl } from '@/lib/tournamentsCore'
import type { Group } from '@/lib/collab'
import type { TournamentBundle } from '@/lib/tournaments'

export const tournamentsKey = (groupId: string) => groupKey(groupId, 'tournaments')
export const invalidateTournaments = (groupId: string) => invalidateCached(tournamentsKey(groupId))

/** Whether this build has the tournament calls (an older main process does not). */
export const hasTournamentsApi = () => typeof window !== 'undefined' && typeof (window.api as { tournamentsList?: unknown }).tournamentsList === 'function'

export function useTournaments(groupId: string | null) {
  const q = useCachedResource<TournamentBundle | null>(groupId && hasTournamentsApi() ? tournamentsKey(groupId) : null,
    () => window.api.tournamentsList(groupId!).catch(() => null))
  const reload = useCallback(() => { void q.load() }, [q])
  useSharedDataRefresh(['calendar'], reload, { groupId, enabled: !!groupId && hasTournamentsApi() })
  return { bundle: q.data ?? null, loading: q.loading && q.data === undefined, reload }
}

/**
 * A tournament logo's address (Cyber 04/12: built from logo_path on the Supabase host the CSP allows, never a URL from
 * the base). The host is read from the group's own logo address (the same bucket); none → no logo (the pill shows).
 */
export function tournamentLogoOf(logoPath: string | null | undefined, group: Pick<Group, 'logoUrl'> | null | undefined): string | null {
  if (!logoPath || !group?.logoUrl) return null
  try {
    const origin = new URL(group.logoUrl).origin
    return /\.supabase\.co$/.test(new URL(origin).hostname) ? tournamentLogoUrl(origin, logoPath) : null
  } catch { return null }
}
