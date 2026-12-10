/**
 * Stats collectives v2 (10/12): where the page's shared filters live (this browser / PC, per team), so other screens
 * (Coaching › Suivi équipe) read the very choice the coach made in Stats collectives. localStorage only: a private
 * window or blocked storage reads the defaults.
 */
export const COLLECTIVE_MIN_KEY = 'ascend.collective.minTogether'
export const COLLECTIVE_UNPLANNED_KEY = 'ascend.collective.unplanned'
export const collectiveRolesKey = (teamId: string) => `ascend.collective.roles:${teamId}`
export const collectiveExcludedKey = (teamId: string) => `ascend.collective.excluded:${teamId}`

export interface CollectiveFilters {
  minTogether: number
  unplanned: boolean
  roles: Record<string, string>
  excluded: string[]
}

const read = (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } }
const json = <T>(k: string, fallback: T): T => { try { const v = read(k); return v ? JSON.parse(v) as T : fallback } catch { return fallback } }

/** The team's shared filters as Stats collectives saved them (defaults: 3 players, unplanned sessions counted). */
export function readCollectiveFilters(teamId: string): CollectiveFilters {
  const min = Number(read(COLLECTIVE_MIN_KEY))
  return {
    minTogether: min >= 2 && min <= 5 ? min : 3,
    unplanned: read(COLLECTIVE_UNPLANNED_KEY) !== '0',
    roles: json<Record<string, string>>(collectiveRolesKey(teamId), {}),
    excluded: json<string[]>(collectiveExcludedKey(teamId), []),
  }
}
