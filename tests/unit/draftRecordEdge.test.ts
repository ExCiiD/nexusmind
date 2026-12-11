import { describe, expect, it } from 'vitest'
import { RateLimiter, parseBody, secretMatches, statusOfRpcError } from '../../supabase/functions/draft-record/core'

const SECRET = 'x'.repeat(40)
const ID = 'abcdEFGH_-123456'

describe('draft-record Edge Function core', () => {
  it('compares the dedicated secret in constant time and refuses a short one', () => {
    expect(secretMatches(SECRET, SECRET)).toBe(true)
    expect(secretMatches(SECRET + 'y', SECRET)).toBe(false)
    expect(secretMatches('y'.repeat(40), SECRET)).toBe(false)
    expect(secretMatches(null, SECRET)).toBe(false)
    expect(secretMatches(SECRET, undefined)).toBe(false)
    expect(secretMatches('short', 'short')).toBe(false)
  })

  it('does one thing: exactly { seriesId, games } with 1 to 7 games', () => {
    expect(parseBody(JSON.stringify({ seriesId: ID, games: [{}] }))?.seriesId).toBe(ID)
    for (const bad of [
      { seriesId: ID },
      { games: [{}] },
      { seriesId: ID, games: [{}], extra: 1 },
      { seriesId: ID, games: [] },
      { seriesId: ID, games: Array.from({ length: 8 }, () => ({})) },
      { seriesId: ID, games: 'x' },
      { seriesId: 'short', games: [{}] },
      { seriesId: 'abcd efgh', games: [{}] },
      [1, 2],
    ]) expect(parseBody(JSON.stringify(bad)), JSON.stringify(bad)).toBeNull()
    expect(parseBody('nope')).toBeNull()
    expect(parseBody(JSON.stringify({ seriesId: ID, games: ['x'.repeat(100_001)] }))).toBeNull()
  })

  it('turns the database errors into statuses, and sends no text back', () => {
    expect(statusOfRpcError('ALREADY_RECORDED')).toBe(409)
    expect(statusOfRpcError('NOT_FOUND')).toBe(404)
    expect(statusOfRpcError('INVALID_GAME')).toBe(422)
    expect(statusOfRpcError('INVALID_GAMES')).toBe(422)
    expect(statusOfRpcError('something else')).toBe(500)
    expect(statusOfRpcError(undefined)).toBe(500)
  })

  it('limits the calls per series and in all', () => {
    const l = new RateLimiter(3, 2, 1000)
    expect([l.allow('a', 0), l.allow('a', 1), l.allow('a', 2)]).toEqual([true, true, false])
    expect(l.allow('b', 3)).toBe(true)
    expect(l.allow('c', 4)).toBe(false) // 3 in all
    expect(l.allow('c', 1500)).toBe(true) // a new window
  })
})
