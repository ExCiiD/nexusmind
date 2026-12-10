import { useEffect, useState } from 'react'

/**
 * Counter-audit N19 (10/12): whether the server keeps the Tournois v2 fields (team_count, bo_by_phase, import_source,
 * migration 20261206000000). Before it, they are not kept: the screens say so instead of dropping them silently, and a
 * league is not marked « à compléter : équipes » for a field the server cannot keep. One probe a session; true when the
 * app cannot tell (an older main process without the call).
 */
let known: boolean | null = null
let pending: Promise<boolean> | null = null

export function useTournamentsV2(): boolean {
  const [v2, setV2] = useState<boolean>(known ?? true)
  useEffect(() => {
    if (known !== null) { setV2(known); return }
    const api = typeof window !== 'undefined' ? (window.api as { tournamentsServerV2?: () => Promise<boolean> } | undefined) : undefined
    if (typeof api?.tournamentsServerV2 !== 'function') return
    let alive = true
    pending ??= api.tournamentsServerV2().then((v) => { known = v; return v }).catch(() => { pending = null; return true })
    void pending.then((v) => { if (alive) setV2(v) })
    return () => { alive = false }
  }, [])
  return v2
}
