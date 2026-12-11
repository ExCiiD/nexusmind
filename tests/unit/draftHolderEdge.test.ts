import { describe, expect, it } from 'vitest'
import { RateLimiter, bearerOf, parseBody, secretMatches, statusOfRpcError, subMatches } from '../../supabase/functions/draft-holder/core'

const UID = '00000000-0000-4000-8000-000000000001'
const SECRET = 'x'.repeat(40)

describe('draft-holder Edge Function core', () => {
  it('compares the dedicated secret in constant time and refuses a short one', () => {
    expect(secretMatches(SECRET, SECRET)).toBe(true)
    expect(secretMatches(SECRET + 'y', SECRET)).toBe(false)
    expect(secretMatches('y'.repeat(40), SECRET)).toBe(false)
    expect(secretMatches(null, SECRET)).toBe(false)
    expect(secretMatches(SECRET, undefined)).toBe(false)
    expect(secretMatches('short', 'short')).toBe(false) // under 32 characters: never accepted
  })

  it('does one thing: exactly { seriesId, holderUid }, validated', () => {
    expect(parseBody(JSON.stringify({ seriesId: 'abcdEFGH_-123456', holderUid: UID }))).toEqual({ seriesId: 'abcdEFGH_-123456', holderUid: UID })
    for (const bad of [
      { seriesId: 'abcdEFGH_-123456' },
      { seriesId: 'abcdEFGH_-123456', holderUid: UID, extra: 1 },
      { seriesId: 'short', holderUid: UID },
      { seriesId: 'abcdEFGH_-123456', holderUid: 'not-a-uuid' },
      { seriesId: 'abcd efgh', holderUid: UID },
      [1, 2],
    ]) expect(parseBody(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull()
    expect(parseBody('nope')).toBeNull()
    expect(parseBody('x'.repeat(600))).toBeNull()
  })

  it('reads a bearer JWT and checks its owner is the new holder', () => {
    expect(bearerOf('Bearer aaa.bbb.ccc')).toBe('aaa.bbb.ccc')
    expect(bearerOf('Bearer nodots')).toBeNull()
    expect(bearerOf('Basic aaa.bbb.ccc')).toBeNull()
    expect(bearerOf(null)).toBeNull()
    expect(subMatches(UID, UID)).toBe(true)
    expect(subMatches('00000000-0000-4000-8000-000000000002', UID)).toBe(false)
    expect(subMatches(undefined, UID)).toBe(false)
  })

  it('maps the function\'s errors to statuses', () => {
    expect(statusOfRpcError('NOT_FOUND')).toBe(404)
    expect(statusOfRpcError('SERIES_ENDED')).toBe(409)
    expect(statusOfRpcError('NOT_A_MEMBER')).toBe(403)
    expect(statusOfRpcError('boom')).toBe(500)
  })

  it('limits the rate per series and overall, and resets with the window', () => {
    const l = new RateLimiter(8, 3, 60_000)
    expect([1, 2, 3, 4].map(() => l.allow('s1', 0))).toEqual([true, true, true, false])
    expect([1, 2, 3].map(() => l.allow('s2', 1000))).toEqual([true, true, true])
    expect([1, 2].map(() => l.allow('s3', 2000))).toEqual([true, true])
    expect(l.allow('s4', 3000)).toBe(false) // 8 in total
    expect(l.allow('s1', 60_000)).toBe(true) // new window
  })
})
