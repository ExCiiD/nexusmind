import { describe, expect, it } from 'vitest'
import { takeSlot, utcDay } from '../../cloudflare/draft-room/src/budgetCore'
import { authorizeToken, cur, reduce, score } from '../../cloudflare/draft-room/src/machine'
import { constantTimeEqual, rateCheck } from '../../cloudflare/draft-room/src/util'
import { T0, capB, fresh, fullDraft, holder, ok, rand0, send } from '../../cloudflare/draft-room/test/kit'

describe('draft room · 9. game-ended', () => {
  it('compares the secret in constant time (wrong secret refused)', () => {
    expect(constantTimeEqual('s3cret', 's3cret')).toBe(true)
    expect(constantTimeEqual('s3cret', 's3creT')).toBe(false)
    expect(constantTimeEqual('s3cret', 's3cret2')).toBe(false)
    expect(constantTimeEqual('', 's3cret')).toBe(false)
  })

  it('a duplicate match_id has no effect', () => {
    const s = fullDraft(fresh({ format: 'bo3' }))
    const first = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0)
    expect(first.state.game).toBe(2)
    const dup = reduce(first.state, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'B' }, T0 + 201_000, rand0)
    expect(dup.state).toBe(first.state)
    expect(dup.error).toBeUndefined()
    expect(dup.effects).toEqual([])
    expect(first.state.games[0].matchId).toBe('EUW1_1')
    expect(first.state.phase).toBe('side')
  })

  it('moves to the next game on its own, with the result read from the winning side', () => {
    const s = fullDraft(fresh({ sideAGame1: 'red' }))
    const r = reduce(s, { type: 'gameEnded', matchId: 'M1', winnerSide: 'blue' }, T0 + 200_000, rand0).state
    expect(r.games[0].winner).toBe('B') // A was red
    expect(r.phase).toBe('side')
    expect(r.needWinner).toBe(false)
    expect(cur(r).n).toBe(2)
  })

  it('refuses the report while the game is not being played', () => {
    expect(reduce(fresh(), { type: 'gameEnded', matchId: 'M1', winner: 'A' }, T0 + 200_000, rand0).error).toBe('bad_phase')
  })

  it('ends the series at the right number of games', () => {
    const play = (format: 'bo1' | 'bo3' | 'bo5' | 'libre', games: number | undefined, winners: ('A' | 'B')[]) => {
      let s = fresh({ format, ...(games ? { games } : {}) })
      let from = 0
      let played = 0
      for (const w of winners) {
        s = fullDraft(s, from)
        from += 20
        s = reduce(s, { type: 'gameEnded', matchId: `M${played + 1}`, winner: w }, T0 + 200_000, rand0).state
        played++
        if (s.winnerProposal) s = ok(s, holder, { type: 'confirmWinner' }) // a result that ends the series waits for one click (L5-1)
        if (s.phase === 'review') break
        s = ok(s, w === 'A' ? capB : holder, { type: 'chooseSide', side: 'blue' })
      }
      return { s, played }
    }
    expect(play('bo1', undefined, ['A', 'B', 'A']).played).toBe(1)
    expect(play('bo3', undefined, ['A', 'B', 'A', 'B']).played).toBe(3) // alternating: all 3 games
    expect(play('bo3', undefined, ['A', 'A', 'A']).played).toBe(2) // 2-0 clinches
    expect(play('bo5', undefined, ['A', 'B', 'A', 'B', 'A', 'B']).played).toBe(5)
    const libre = play('libre', 4, ['A', 'A', 'A', 'A', 'A'])
    expect(libre.played).toBe(4) // a free series plays every game
    expect(libre.s.phase).toBe('review')
    expect(score(libre.s)).toEqual({ A: 4, B: 0 })
  })

  it('the holder can skip a game by hand ("Game suivante") and close the series', () => {
    const s = fullDraft(fresh({ format: 'bo3' }))
    expect(send(s, capB, { type: 'nextGame' }).error).toBe('forbidden')
    const n = ok(s, holder, { type: 'nextGame' })
    expect(n.game).toBe(2)
    expect(n.needWinner).toBe(true)
    expect(n.games[0].matchId).toBeNull()
    expect(ok(n, holder, { type: 'closeSeries' }).phase).toBe('review')
  })
})

describe('draft room · budget and rate limits', () => {
  it('refuses new series past the daily limit', () => {
    expect(takeSlot(299, 300)).toEqual({ allowed: true, count: 300 })
    expect(takeSlot(300, 300)).toEqual({ allowed: false, count: 300 })
    expect(utcDay(Date.UTC(2026, 11, 11, 23, 59))).toBe('2026-12-11')
    expect(utcDay(Date.UTC(2026, 11, 12, 0, 0))).toBe('2026-12-12')
  })

  it('limits to 10 messages per second and flags abuse', () => {
    let r = { windowStart: 0, count: 0 }
    const verdicts: string[] = []
    for (let i = 0; i < 31; i++) {
      const c = rateCheck(r, 5000)
      r = c.r
      verdicts.push(c.verdict)
    }
    expect(verdicts.slice(0, 10).every((v) => v === 'ok')).toBe(true)
    expect(verdicts[10]).toBe('limited')
    expect(verdicts[30]).toBe('abuse')
    expect(rateCheck(r, 6001).verdict).toBe('ok')
  })

  it('closed links accept no token', () => {
    expect(authorizeToken({ ...fresh(), tokensClosed: true }, 'hashB', T0)).toBeNull()
  })
})
