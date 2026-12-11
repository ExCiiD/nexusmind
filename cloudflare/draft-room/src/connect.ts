// Turns a `hello` into a connection role, using the Authorizer. Kept apart from the room so it can be tested.
import type { Authorizer } from './auth'
import { authorizeToken } from './machine'
import type { Actor, SeriesState } from './machine'
import type { ErrorCode } from './protocol'
import { sha256Hex } from './util'

export async function resolveHello(
  hello: { token?: string; jwt?: string },
  s: SeriesState,
  auth: Authorizer,
  now: number,
): Promise<{ ok: true; actor: Actor } | { ok: false; code: ErrorCode }> {
  if (hello.token !== undefined) {
    const kind = authorizeToken(s, await sha256Hex(hello.token), now)
    return kind ? { ok: true, actor: { kind } } : { ok: false, code: 'forbidden' }
  }
  if (hello.jwt !== undefined) {
    const uid = await auth.verifyJwt(hello.jwt)
    if (!uid) return { ok: false, code: 'forbidden' }
    if (await auth.isConfirmedMember(hello.jwt, uid, s.id, 'A')) return { ok: true, actor: { kind: 'A', uid } }
  }
  return { ok: false, code: 'forbidden' }
}

/**
 * DR2: the proof asked at the moment a right moves (accepting a transfer, taking over): a JWT that is valid NOW (the
 * Authorizer checks signature and expiry), whose uid is the connection's own, and whose owner is a confirmed member
 * of group A. The check runs with that person's token, never with a service key.
 */
export async function verifyFreshMember(auth: Authorizer, jwt: string | undefined, expectedUid: string, seriesId: string): Promise<boolean> {
  if (!jwt) return false
  const uid = await auth.verifyJwt(jwt)
  if (!uid || uid !== expectedUid) return false
  return auth.isConfirmedMember(jwt, uid, seriesId, 'A')
}
