// Authentication seam. The real implementation (lot 4) verifies Supabase JWTs with `jose` and asks the lot 2 RPC
// `draft_member_check`. Lot 1 only ships a configurable test implementation.
import type { RoomContext } from './context'
import type { SeriesOptions } from './protocol'
import type { Team } from './sequence'

/** What the room needs from a public.draft_series row (lot 2). */
export interface LoadedSeries {
  id: string
  status: 'open' | 'ended'
  holderUid: string
  options: Omit<SeriesOptions, 'champions' | 'ddragonVersion' | 'holderUid'>
}

export interface Authorizer {
  /** Verified user id of a JWT, or null when it is invalid. */
  verifyJwt(jwt: string): Promise<string | null>
  /**
   * Is `uid` a confirmed member of the group linked to `team` of this series? `jwt` is the person's own, verified
   * token: the real implementation calls draft_member_check with it (the caller's identity decides) and never with a
   * service key.
   */
  isConfirmedMember(jwt: string, uid: string, seriesId: string, team: Team): Promise<boolean>
  /**
   * The series row created by create_draft_series, read with the caller's JWT. Row security only returns it to a
   * confirmed member of team A's group: null for anyone else, and for an unknown series.
   */
  loadSeries(jwt: string, seriesId: string): Promise<LoadedSeries | null>
  /** The event and team A's players (RPC draft_series_context, caller's JWT). Null when unavailable: the room still opens. */
  loadContext(jwt: string, seriesId: string): Promise<RoomContext | null>
  /**
   * The link tokens made with the event (series « auto », SPEC_DRAFTER 5.10, RPC draft_series_room_links, caller's JWT).
   * null: a series launched by hand, the worker draws its own. 'forbidden': not the holder, or the RPC is missing (404).
   * 'unavailable': Supabase did
   * not answer, the room is not created (new tokens would break the link shared in advance).
   */
  loadRoomLinks(jwt: string, seriesId: string): Promise<PresetLinks | null | 'forbidden' | 'unavailable'>
}

/** The two tokens of a link shared before the room existed. */
export interface PresetLinks {
  adverse: string
  spectator: string
}

export interface TestAuthorizerConfig {
  /** uids that count as confirmed members of group A (and of B when `teamB` is given) */
  members: string[]
  teamB?: string[]
  /** uids whose JWT is refused even if well formed */
  invalid?: string[]
  /** series the test Authorizer knows, by id */
  series?: Record<string, LoadedSeries>
  contexts?: Record<string, RoomContext>
  /** link tokens made with the event, by series id (series « auto ») */
  roomLinks?: Record<string, PresetLinks>
  /** any unknown id gets a default open series held by the caller (local demo only) */
  defaultSeries?: boolean
}

/** TEST ONLY. A JWT is the string `test:<uid>`. */
export function createTestAuthorizer(cfg: TestAuthorizerConfig): Authorizer {
  return {
    async verifyJwt(jwt) {
      if (!jwt.startsWith('test:')) return null
      const uid = jwt.slice(5)
      return uid && !(cfg.invalid ?? []).includes(uid) ? uid : null
    },
    async isConfirmedMember(jwt, uid, _seriesId, team) {
      if ((await this.verifyJwt(jwt)) !== uid) return false
      return (team === 'A' ? cfg.members : (cfg.teamB ?? [])).includes(uid)
    },
    async loadContext(_jwt, seriesId) {
      return cfg.contexts?.[seriesId] ?? null
    },
    async loadRoomLinks(_jwt, seriesId) {
      return cfg.roomLinks?.[seriesId] ?? null
    },
    async loadSeries(jwt, seriesId) {
      const uid = await this.verifyJwt(jwt)
      if (!uid || !cfg.members.includes(uid)) return null
      const known = cfg.series?.[seriesId]
      if (known) return known
      return cfg.defaultSeries
        ? { id: seriesId, status: 'open', holderUid: uid, options: { format: 'bo3', fearless: 'complet', timerSec: 30, penaltiesProposed: false, sideAGame1: 'blue', teamAName: 'Team A', teamBName: 'Team B' } }
        : null
    },
  }
}

export interface AuthEnv {
  AUTH_MODE?: string
  TEST_MEMBERS?: string
  SUPABASE_URL?: string
  SUPABASE_JWT_SECRET?: string
}

const DENY: Authorizer = { verifyJwt: async () => null, isConfirmedMember: async () => false, loadSeries: async () => null, loadContext: async () => null, loadRoomLinks: async () => 'forbidden' }

/** Test mode (guarded, local only), else the real Authorizer (src/authFactory.ts builds it), else deny. */
export function authorizerFor(env: AuthEnv, makeReal?: (env: AuthEnv) => Authorizer | null): Authorizer {
  if (env.AUTH_MODE === 'test') {
    // DR3: the test Authorizer trusts any `test:<uid>` string. It must never run next to a real project: refuse to
    // start (every request fails) unless SUPABASE_URL points at this machine.
    if (!isLocalSupabaseUrl(env.SUPABASE_URL)) throw new Error('AUTH_MODE=test refused: SUPABASE_URL is not a local address')
    return createTestAuthorizer({ members: (env.TEST_MEMBERS ?? '').split(',').map((x) => x.trim()).filter(Boolean), defaultSeries: true })
  }
  // The real one when the worker is configured for it, else deny everything.
  return makeReal?.(env) ?? DENY
}

/** A Supabase URL that can only be a developer's own machine. Empty or unparsable is NOT local. */
export function isLocalSupabaseUrl(url: string | undefined): boolean {
  if (!url) return false
  try {
    const h = new URL(url).hostname
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost') || h.endsWith('.test')
  } catch {
    return false
  }
}
