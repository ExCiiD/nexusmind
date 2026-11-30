import { useCachedQuery } from '@/hooks/useCachedQuery'
import type { ProgressData, ProgressQuery } from '@/lib/playerProgressCore'

/**
 * « Ta base », trends and the Stats splits (docs/contracts/refonte-v2-data.md), read once per filter and shared by the
 * Dashboard and Stats. `data` is undefined while loading and null where the call does not exist or returns no game.
 */
export function useProgress(query: ProgressQuery = {}) {
  const key = `progress:${JSON.stringify(query)}`
  return useCachedQuery<ProgressData | null>(key, async () => {
    const api = window.api as unknown as { progressGet?: (q?: ProgressQuery) => Promise<ProgressData> }
    if (!api.progressGet) return null
    const d = await api.progressGet(query)
    return d && d.games > 0 ? d : null
  })
}
