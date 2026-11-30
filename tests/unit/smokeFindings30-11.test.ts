import { describe, expect, it, vi } from 'vitest'
import { historyStatsFromGame, mergeHistoryIds, queueTypesFor } from '../../electron/main/matchHistoryCore'
import { isSignedOutError, quietWhenSignedOut, sameRiotId } from '../../electron/main/ipc/quietSignedOut'
import { formatMs, resolveUnknownDuration } from '../../src/lib/mediaCore'

/** 30/11/2026, the three findings of the Electron smoke test on a copy of the real data (local mode, no session). */

describe('Historique without the Riot proxy (matchHistoryCore)', () => {
  it('keeps the Riot order, adds the local games Riot did not return, never a provisional live_ id', () => {
    expect(mergeHistoryIds(['EUW1_3', 'EUW1_2'], ['EUW1_2', 'SG2_9', 'live_1764', 'EUW1_3'])).toEqual(['EUW1_3', 'EUW1_2', 'SG2_9'])
    // No session / offline: Riot gives nothing, the local games are the history.
    expect(mergeHistoryIds([], ['SG2_2', 'SG2_1'])).toEqual(['SG2_2', 'SG2_1'])
  })

  it('takes the same queues as the Riot list', () => {
    // Custom games always (01/12/2026): Riot never lists them, the League client gives their data.
    expect(queueTypesFor('soloq')).toEqual(['soloq', 'custom'])
    expect(queueTypesFor('flex')).toEqual(['flex', 'custom'])
    expect(queueTypesFor('both')).toEqual(['soloq', 'flex', 'custom'])
    expect(queueTypesFor(null)).toEqual(['soloq', 'flex', 'custom'])
  })

  it('builds the history fields of a game from its own row', () => {
    const s = historyStatsFromGame({
      matchId: 'SG2_186207121', champion: 'Jayce', role: 'TOP', kills: 6, deaths: 7, assists: 3, cs: 214, visionScore: 19,
      duration: 1657, win: true, gameEndAt: '2026-11-25T12:21:51.571Z', opponentChampion: 'Locke', queueType: 'soloq',
    })
    expect(s).toMatchObject({ matchId: 'SG2_186207121', champion: 'Jayce', win: true, duration: 1657, queueId: 420, queueType: 'soloq', gameMode: 'CLASSIC' })
    expect(s.gameEndAt).toBeInstanceOf(Date)
  })
})

describe('raw webm with no duration (mediaCore)', () => {
  it('formatMs never prints Infinity:NaN', () => {
    expect(formatMs(Infinity)).toBe('--:--')
    expect(formatMs(NaN)).toBe('--:--')
    expect(formatMs(1_721_957)).toBe('28:41')
  })

  function fakeVideo(duration: number) {
    const listeners = new Set<() => void>()
    const v = {
      duration,
      currentTime: 12,
      seeks: [] as number[],
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      fire: () => listeners.forEach((fn) => fn()),
      listeners,
    }
    return new Proxy(v, {
      set(t, k, val) {
        if (k === 'currentTime') t.seeks.push(val)
        ;(t as any)[k] = val
        return true
      },
    })
  }

  it('reads the real length: seek far past the end, durationchange, back where it was', async () => {
    const v = fakeVideo(Infinity)
    const p = resolveUnknownDuration(v as any)
    expect(v.seeks[0]).toBeGreaterThan(1e100)
    v.duration = 934.2
    v.fire()
    await expect(p).resolves.toBe(934.2)
    expect(v.seeks.at(-1)).toBe(12)
    expect(v.listeners.size).toBe(0)
  })

  it('a known duration is returned at once, without seeking', async () => {
    const v = fakeVideo(1721.9)
    await expect(resolveUnknownDuration(v as any)).resolves.toBe(1721.9)
    expect(v.seeks).toEqual([])
  })

  it('gives up after the timeout (null) and still goes back', async () => {
    vi.useFakeTimers()
    try {
      const v = fakeVideo(Infinity)
      const p = resolveUnknownDuration(v as any, 1000)
      await vi.advanceTimersByTimeAsync(1001)
      await expect(p).resolves.toBeNull()
      expect(v.seeks.at(-1)).toBe(12)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('cloud reads signed out (quietSignedOut)', () => {
  it('recognises only the "no session / no cloud" errors', () => {
    expect(isSignedOutError(new Error('LOGIN_REQUIRED'))).toBe(true)
    expect(isSignedOutError(new Error('CLOUD_NOT_CONFIGURED'))).toBe(true)
    expect(isSignedOutError(Object.assign(new Error('Sign in'), { code: 'LOGIN_REQUIRED' }))).toBe(true)
    expect(isSignedOutError(new Error('FORBIDDEN'))).toBe(false)
    expect(isSignedOutError(new Error('Riot API error 500'))).toBe(false)
    expect(isSignedOutError(null)).toBe(false)
  })

  it('answers the fallback when signed out, rethrows anything else, passes results through', async () => {
    const signedOut = quietWhenSignedOut(async () => { throw new Error('CLOUD_NOT_CONFIGURED') }, () => [] as string[])
    await expect(signedOut()).resolves.toEqual([])
    const broken = quietWhenSignedOut(async () => { throw new Error('boom') }, false)
    await expect(broken()).rejects.toThrow('boom')
    const ok = quietWhenSignedOut(async (_e: unknown, n: number) => n * 2, 0)
    await expect(ok({}, 21)).resolves.toBe(42)
  })

  it('compares Riot IDs like Riot (case and spaces ignored)', () => {
    expect(sameRiotId({ gameName: '3XC AIGRI', tagLine: 'euw' }, { gameName: '3xcaigri', tagLine: 'EUW' })).toBe(true)
    expect(sameRiotId({ gameName: 'Other', tagLine: 'EUW' }, { gameName: '3xcaigri', tagLine: 'EUW' })).toBe(false)
  })
})
