import { useEffect, useState } from 'react'
import type { CompetitiveProfile } from '@/lib/playerProfileStatsCore'

/** ready: the profile; private: the server refused (not a mate, profile not public); unavailable: the server has not the
 *  function yet (migration not applied) or the app has no such call. */
export type CompetitiveState =
  | { status: 'loading' }
  | { status: 'ready'; profile: CompetitiveProfile }
  | { status: 'private' }
  | { status: 'unavailable' }
  | { status: 'error' }

const hasApi = () => typeof (window.api as { playerCompetitiveProfile?: unknown } | undefined)?.playerCompetitiveProfile === 'function'

/** A player's tournaments and scrims (get_player_competitive_profile), read once per user id. */
export function usePlayerCompetitive(userId: string | null): CompetitiveState {
  const [state, setState] = useState<CompetitiveState>({ status: 'loading' })
  useEffect(() => {
    if (!userId || !hasApi()) { setState({ status: 'unavailable' }); return }
    let alive = true
    setState({ status: 'loading' })
    window.api.playerCompetitiveProfile(userId)
      .then((profile) => { if (alive) setState(profile ? { status: 'ready', profile } : { status: 'unavailable' }) })
      .catch((e: unknown) => { if (alive) setState({ status: e instanceof Error && e.message.includes('FORBIDDEN') ? 'private' : 'error' }) })
    return () => { alive = false }
  }, [userId])
  return state
}
