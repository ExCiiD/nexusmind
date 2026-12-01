import { useState } from 'react'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import { championDisplayName } from '@/lib/championDisplay'
import { cn } from '@/lib/utils'

/**
 * A champion in a list, table, chip or card (DECISIONS 30/11: icons instead of names): the icon alone, from the same Data
 * Dragon image source as the pool tiles. The name stays as `alt`, tooltip and screen-reader label, so a row whose name
 * was its only label is still read. `inline` is for running sentences: a small icon BEFORE the name, which stays
 * (swapping words of a sentence for pictures would make it unreadable). Until the icon is known (or if it fails to
 * load) the name is shown: a champion is never blank.
 * `size` is the icon's side in px (20 fits a 13-14 px line without making it taller).
 */
export function ChampName({ id, inline = false, size = 20, className }: { id: string | null | undefined; inline?: boolean; size?: number; className?: string }) {
  useAllChampions()
  const url = useChampionIconUrl(id)
  const [failed, setFailed] = useState(false)
  const name = championDisplayName(id)
  if (!id) return null
  if (!url || failed) return <>{name}</>
  const img = (
    <img
      src={url} alt={inline ? '' : name} title={name} width={size} height={size} loading="lazy" decoding="async"
      onError={() => setFailed(true)}
      className={cn('inline-block shrink-0 rounded-sm bg-raised object-cover align-middle', className)}
      style={{ width: size, height: size }}
    />
  )
  if (inline) return <span className="inline-flex items-center gap-1 align-middle">{img}<span>{name}</span></span>
  return img
}
