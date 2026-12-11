// What the room shows about the event and about team A's players (lot 4 server). It comes from the RPC
// public.draft_series_context, read with the holder's own JWT when the room opens, and is kept as received for the
// life of the series. Names and lanes only: never a Riot ID, and never anything about the opponent's players (spec 1.2).
export type Lane = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
const LANES: readonly string[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

export interface RoomPlayer {
  name: string
  lane: Lane
  status: 'starter' | 'substitute'
}

export interface RoomContext {
  event: { kind: string; title: string; startsAt: string } | null
  teamA: RoomPlayer[]
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim().length >= 1 && v.length <= max ? v : null)

/** Whatever the RPC answered, reduced to the shape above. Anything unexpected is dropped, never passed on. */
export function parseContext(raw: unknown): RoomContext | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  let event: RoomContext['event'] = null
  if (o.event && typeof o.event === 'object') {
    const e = o.event as Record<string, unknown>
    const kind = str(e.kind, 30)
    const title = str(e.title, 120)
    const startsAt = str(e.startsAt, 40)
    if (kind && title && startsAt && !Number.isNaN(Date.parse(startsAt))) event = { kind, title, startsAt }
  }
  const teamA: RoomPlayer[] = []
  if (Array.isArray(o.teamA)) {
    for (const p of o.teamA.slice(0, 12)) {
      if (!p || typeof p !== 'object') continue
      const r = p as Record<string, unknown>
      const name = str(r.name, 64)
      if (name && typeof r.lane === 'string' && LANES.includes(r.lane) && (r.status === 'starter' || r.status === 'substitute')) {
        teamA.push({ name, lane: r.lane as Lane, status: r.status })
      }
    }
  }
  return { event, teamA }
}
