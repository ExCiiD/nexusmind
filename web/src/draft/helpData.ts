// Where the help gets its rows (Drafter lot 8). The help is built in the browser of the HOLDER from what the holder's own
// Supabase session can read (spec 4.1): the preparations of group A (lot 11, `draft_preps`), the answers library (lot 7,
// `draft_answers`) and the compositions (lot 7, `draft_compositions`). RLS is the barrier: the captain B and the
// spectators have no session of this group, so none of these reads could ever answer for them, and the hook does not even
// ask unless the person is the holder. The suggestions table of the players is NEVER read here (spec 6.8): a suggestion
// that the staff did not keep must not enter the help.
//
// In a development build only, a JSON fixture in localStorage replaces the database so the bubbles can be tried and
// captured without one (a production build never reads it).
import { useEffect, useState } from 'react'
import { sb } from '../supabase'
import { getMatchEvent } from '@/lib/matchEventCore'
import { opponentKeyOf } from '@/lib/analyst'
import { listPreps } from '@/lib/draftPrepData'
import { loadDraftLibrary } from '@/lib/draftLibraryCore'
import type { AnswerEntry, Composition, Prep, RoomLink } from './draftHelpCore'

export interface HelpData {
  preps: Prep[]
  answers: AnswerEntry[]
  comps: Composition[]
  link: RoomLink
}

export const EMPTY_HELP: HelpData = { preps: [], answers: [], comps: [], link: { eventId: null, eventOpponentKey: null, teamBKey: null } }

export const DEV_HELP_KEY = 'ascend-draft-dev-help'

/** Development builds only: a fixture of `HelpData` kept in localStorage. */
function devFixture(): HelpData | null {
  if (!import.meta.env.DEV) return null
  try {
    const raw = localStorage.getItem(DEV_HELP_KEY)
    return raw ? ({ ...EMPTY_HELP, ...(JSON.parse(raw) as Partial<HelpData>) } as HelpData) : null
  } catch {
    return null
  }
}

/** The rows for this series, under the holder's own session: the series row gives the group, the event and team B's name. */
export async function loadHelpData(seriesId: string, teamBName: string): Promise<HelpData> {
  const { data } = await sb.from('draft_series').select('team_a_group_id, event_id').eq('id', seriesId).maybeSingle()
  const row = data as { team_a_group_id?: string | null; event_id?: string | null } | null
  const groupId = row?.team_a_group_id
  if (!groupId) return EMPTY_HELP
  const eventId = row?.event_id ?? null
  const [preps, lib, event] = await Promise.all([
    listPreps(sb, groupId).catch(() => []),
    loadDraftLibrary(sb, groupId).catch(() => ({ threats: [], compositions: [] })),
    eventId ? getMatchEvent(sb, eventId).catch(() => null) : Promise.resolve(null),
  ])
  return {
    // only the active preparations are candidates for a room (the others never reach the core)
    preps: preps.filter((p) => p.active),
    answers: lib.threats,
    comps: lib.compositions,
    link: { eventId, eventOpponentKey: event?.opponent?.key ?? null, teamBKey: teamBName ? opponentKeyOf(teamBName) : null },
  }
}

/**
 * The rows of the help for this series, for the current holder only (`enabled` false: nothing is read at all). They are
 * read when the room opens and read again when the tab comes back to the front, so a library edited meanwhile is seen.
 */
export function useHelpData(seriesId: string, enabled: boolean, teamBName: string): HelpData {
  const [data, setData] = useState<HelpData>(EMPTY_HELP)
  useEffect(() => {
    if (!enabled) { setData(EMPTY_HELP); return }
    const fx = devFixture()
    if (fx) { setData(fx); return }
    let alive = true
    const load = () => { void loadHelpData(seriesId, teamBName).then((d) => { if (alive) setData(d) }).catch(() => { /* no session or no access: no help */ }) }
    load()
    // at most one reload every 30 s when the tab comes back to the front
    let last = Date.now()
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - last > 30_000) { last = Date.now(); load() } }
    document.addEventListener('visibilitychange', onVisible)
    return () => { alive = false; document.removeEventListener('visibilitychange', onVisible) }
  }, [seriesId, enabled, teamBName])
  return data
}
