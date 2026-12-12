import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { defaultTeamGrid, type TeamGrid } from '@/lib/teamEval'

const DEFAULT = defaultTeamGrid()

/**
 * The group's team-play grid (12/12), shared by Essais and Coaching › Joueurs. The default grid while it loads, on an
 * error or before the migration: the screens never wait for it.
 */
export function useTeamGrid(groupId: string | null | undefined): { grid: TeamGrid; reload: () => Promise<unknown> } {
  const q = useCachedResource<TeamGrid>(groupId ? groupKey(groupId, 'team-grid') : null, () => window.api.teamGridGet(groupId as string))
  return { grid: q.data ?? DEFAULT, reload: q.load }
}
