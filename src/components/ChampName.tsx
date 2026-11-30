import { useAllChampions } from '@/hooks/useAllChampions'
import { championDisplayName } from '@/lib/championDisplay'

/** A champion's display name in JSX (re-renders once Data Dragon's names are loaded). */
export function ChampName({ id }: { id: string | null | undefined }) {
  useAllChampions()
  return <>{championDisplayName(id)}</>
}
