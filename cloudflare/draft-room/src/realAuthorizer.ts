// The real Authorizer (lot 4). Pure apart from `fetch`, so it is tested with a fake Supabase.
//   verifyJwt          jose (src/jwtVerify.ts), injected here
//   isConfirmedMember  the lot 2 RPC draft_member_check, called WITH THE PERSON'S OWN JWT: the answer is about the
//                      caller, nobody can ask about someone else, and no service key exists in this worker
//   loadSeries         the series row read under the caller's JWT: row security only shows it to a confirmed member of
//                      the group of team A, so a row coming back is itself the proof of membership
//   loadRoomLinks      the RPC draft_series_room_links (SPEC_DRAFTER 5.10): the tokens of a link made with the event,
//                      given to the holder only
import type { Authorizer, LoadedSeries, PresetLinks } from './auth'
import { parseContext } from './context'
import type { RoomContext } from './context'
import type { Team } from './sequence'

export type JwtVerifier = (jwt: string) => Promise<string | null>

export interface RealAuthEnv {
  SUPABASE_URL: string
  /** the project's public (anon / publishable) key: sent as `apikey`, never a secret */
  SUPABASE_ANON_KEY: string
}

const SERIES_ID = /^[A-Za-z0-9_-]{8,32}$/
const COLUMNS = 'id,status,holder_a_user_id,format,games,fearless,timer_sec,penalties_proposed,side_a_game1,team_a_name,team_b_name'
const TIMEOUT_MS = 5000

export function createRealAuthorizer(env: RealAuthEnv, verify: JwtVerifier, fetchFn: typeof fetch = fetch): Authorizer {
  const base = env.SUPABASE_URL.replace(/\/+$/, '')
  const headers = (jwt: string): Record<string, string> => ({ apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${jwt}`, 'content-type': 'application/json' })
  return {
    verifyJwt: verify,

    async isConfirmedMember(jwt: string, uid: string, seriesId: string, team: Team): Promise<boolean> {
      if (!SERIES_ID.test(seriesId)) return false
      // the token must be the one of `uid`: the RPC answers for whoever the token belongs to
      if ((await verify(jwt)) !== uid) return false
      try {
        const r = await fetchFn(`${base}/rest/v1/rpc/draft_member_check`, {
          method: 'POST',
          headers: headers(jwt),
          body: JSON.stringify({ p_series: seriesId, p_team: team }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        return r.ok && (await r.json()) === true
      } catch {
        return false // an unreachable Supabase refuses: never let someone in because the check failed
      }
    },

    async loadSeries(jwt: string, seriesId: string): Promise<LoadedSeries | null> {
      if (!SERIES_ID.test(seriesId)) return null
      try {
        const r = await fetchFn(`${base}/rest/v1/draft_series?id=eq.${encodeURIComponent(seriesId)}&select=${COLUMNS}&limit=1`, {
          headers: headers(jwt),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (!r.ok) return null
        const rows = (await r.json()) as Record<string, unknown>[]
        const row = Array.isArray(rows) ? rows[0] : undefined
        return row ? rowToSeries(row) : null
      } catch {
        return null
      }
    },
    async loadContext(jwt: string, seriesId: string): Promise<RoomContext | null> {
      if (!SERIES_ID.test(seriesId)) return null
      try {
        const r = await fetchFn(`${base}/rest/v1/rpc/draft_series_context`, {
          method: 'POST',
          headers: headers(jwt),
          body: JSON.stringify({ p_series: seriesId }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        return r.ok ? parseContext(await r.json()) : null
      } catch {
        return null // the room opens without the event and the players
      }
    },
    async loadRoomLinks(jwt: string, seriesId: string): Promise<PresetLinks | null | 'forbidden' | 'unavailable'> {
      if (!SERIES_ID.test(seriesId)) return 'forbidden'
      let r: Response
      try {
        r = await fetchFn(`${base}/rest/v1/rpc/draft_series_room_links`, {
          method: 'POST',
          headers: headers(jwt),
          body: JSON.stringify({ p_series: seriesId }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
      } catch {
        return 'unavailable'
      }
      // Cyber: a missing function (404) refuses. The migration 20261218000000 goes to production before this worker.
      if (r.status === 401 || r.status === 403 || r.status === 404) return 'forbidden'
      if (!r.ok) return 'unavailable'
      return parsePresetLinks(await r.json().catch(() => undefined))
    },
  }
}

const TOKEN = /^[A-Za-z0-9_-]{32}$/

/** The RPC's answer: null for a manual series, else both tokens. Anything else refuses (never a room with a half link). */
export function parsePresetLinks(body: unknown): PresetLinks | null | 'unavailable' {
  if (body === null) return null
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'unavailable'
  const b = body as Record<string, unknown>
  if (typeof b.adverse !== 'string' || typeof b.spectator !== 'string' || !TOKEN.test(b.adverse) || !TOKEN.test(b.spectator) || b.adverse === b.spectator) {
    return 'unavailable'
  }
  return { adverse: b.adverse, spectator: b.spectator }
}

/** A row of public.draft_series as the room needs it. Anything unexpected gives null. */
export function rowToSeries(row: Record<string, unknown>): LoadedSeries | null {
  if (typeof row.id !== 'string' || typeof row.holder_a_user_id !== 'string' || (row.status !== 'open' && row.status !== 'ended')) return null
  return {
    id: row.id,
    status: row.status,
    holderUid: row.holder_a_user_id,
    options: {
      format: row.format as LoadedSeries['options']['format'],
      ...(row.games === null || row.games === undefined ? {} : { games: row.games as number }),
      fearless: row.fearless as LoadedSeries['options']['fearless'],
      timerSec: (row.timer_sec ?? null) as number | null,
      penaltiesProposed: row.penalties_proposed as boolean,
      sideAGame1: row.side_a_game1 as LoadedSeries['options']['sideAGame1'],
      teamAName: row.team_a_name as string,
      teamBName: row.team_b_name as string,
    },
  }
}
