import { useEffect, useState } from 'react'

let cached: Promise<0 | 1> | null = null

/**
 * Audit v2 B3: the lowest check-in value the server accepts. 0 once the migration 20261207120000 is applied
 * (wellbeing_scale answers), 1 before it or on any error, so the app never offers a 0 the server would refuse.
 * Asked once per app run.
 */
export function useWellbeingScaleMin(): 0 | 1 {
  const [min, setMin] = useState<0 | 1>(1)
  useEffect(() => {
    let alive = true
    cached ??= (window.api.wellbeingScaleMin?.() ?? Promise.resolve(1 as const)).catch(() => 1 as const)
    void cached.then((m) => { if (alive) setMin(m === 0 ? 0 : 1) })
    return () => { alive = false }
  }, [])
  return min
}
