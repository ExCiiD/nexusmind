// DR1: who may hold a socket open. A socket that never says hello is closed after 10 s. The role of a new socket is
// not known before its hello (the token travels in the first message, not in the URL), so places cannot be reserved at
// connection time. Instead:
//   - the pool of sockets that are not identified yet plus the spectators holds at most 30 (the spec's limit). When it
//     is full, a new connection takes the place of the OLDEST socket of the pool: the oldest unidentified one first,
//     then the oldest spectator. Whoever floods the room with silent sockets only evicts their own earlier ones, and the
//     holder, who says hello at once, is never the oldest.
//   - team A (holder and members) has 6 places of its own and the opponent's captain 4, which spectators and silent
//     sockets cannot use. So at most 40 sockets.
export const HELLO_TIMEOUT_MS = 10_000
export const MAX_OPEN = 30
export const MAX_TEAM_A = 6
export const MAX_CAPTAIN_B = 4

export interface Counts {
  pending: number
  spectator: number
  A: number
  captainB: number
}

export type ConnKind = 'A' | 'captainB' | 'spectator'

/** A new socket (role still unknown): room for it, or one place of the pool has to be freed. */
export const connectDecision = (c: Counts): 'ok' | 'evict' => (c.pending + c.spectator < MAX_OPEN ? 'ok' : 'evict')

/** `c` counts the OTHER sockets: the one saying hello is not in it. */
export function canAdmit(kind: ConnKind, c: Counts): boolean {
  if (kind === 'A') return c.A < MAX_TEAM_A
  if (kind === 'captainB') return c.captainB < MAX_CAPTAIN_B
  return c.pending + c.spectator < MAX_OPEN
}

/** `helloing`: the hello was received and is being checked (JWT, then the RPC, up to 5 s each): never evicted. */
export interface PoolSocket {
  id: number
  connectedAt: number
  kind: ConnKind | 'helloing' | null
}

/**
 * Whom to close to make room: the oldest unidentified socket that has not sent its hello, else the oldest spectator,
 * else nobody. A socket whose hello is being checked is left alone (DL1): a burst of connections cannot evict a member
 * in the middle of proving who they are.
 */
export function chooseEviction(sockets: PoolSocket[]): number | null {
  const oldest = (xs: PoolSocket[]) => xs.reduce<PoolSocket | null>((m, s) => (!m || s.connectedAt < m.connectedAt ? s : m), null)
  return (oldest(sockets.filter((s) => s.kind === null)) ?? oldest(sockets.filter((s) => s.kind === 'spectator')))?.id ?? null
}

/** A hello being checked has up to this long (two calls of 5 s, plus a margin) before the socket is closed anyway. */
export const HELLO_CHECK_MS = 15_000

export const helloDeadline = (connectedAt: number, helloAt?: number): number => (helloAt ? Math.max(connectedAt + HELLO_TIMEOUT_MS, helloAt + HELLO_CHECK_MS) : connectedAt + HELLO_TIMEOUT_MS)
export const helloExpired = (connectedAt: number, now: number, helloAt?: number): boolean => now >= helloDeadline(connectedAt, helloAt)
