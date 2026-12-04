/**
 * 03/12 · « Garder en vidéo avant la mise à jour »: which replays can still be kept (the client's patch) and which are
 * lost (an older patch: no client can play them any more), and the queue: one replay at a time, waits without using an
 * attempt while the player is busy, gives up a file that is not the game, resumes after a restart, cancels.
 */
import { describe, it, expect } from 'vitest'
import {
  KEEP_MAX_ATTEMPTS, KEEP_WAIT_MS, cancelKeep, enqueueKeep, failKeep, finishKeep, keepPatchStatus, keepTick, maxWallMs, nextKeep, parseKeepQueue,
  patchOf, requeueKeep, retryKeep, startKeep, stopAtSec, trashableOf, type KeepCandidate,
} from '../../electron/main/replayKeepCore'
import { isReplayPlayback, setReplayPlayback } from '../../electron/main/replayPlayback'
import { featuresFromEnv, replayKeepOn, replayLaunchOn, REPLAY_KEEP_ENABLED, REPLAY_LAUNCH_ENABLED } from '../../src/lib/featureFlags'

const T0 = Date.UTC(2026, 11, 3, 20, 0, 0)
const cand = (key: string, gameVersion: string, recorded = false): KeepCandidate => ({
  key, source: key.startsWith('ext:') ? 'external' : 'replays', matchId: key.startsWith('match:') ? key.slice(6) : null,
  externalGameId: key.startsWith('ext:') ? key.slice(4) : null, fileName: `${key}.rofl`, gameVersion, durationSec: 1800, recorded,
})

describe('which replays can still be kept', () => {
  const list = [cand('match:EUW1_1', '16.23.735.1'), cand('match:EUW1_2', '16.23.735.1', true), cand('ext:g1', '16.23.700.9'), cand('match:EUW1_0', '16.22.1.1'), cand('ext:old', '16.21.5.5', true)]

  it('patchOf reads the major and minor only', () => {
    expect(patchOf('16.23.735.1234')).toBe('16.23')
    expect(patchOf('16.3.1')).toBe('16.3')
    expect(patchOf('garbage')).toBeNull()
  })

  it('the client patch: its replays not kept yet are « ending »; older ones not kept are « lost »', () => {
    const s = keepPatchStatus(list, '16.23.736.5', false)
    expect(s.clientPatch).toBe('16.23')
    expect(s.ending.map((c) => c.key)).toEqual(['match:EUW1_1', 'ext:g1'])
    expect(s.lost.map((c) => c.key)).toEqual(['match:EUW1_0'])
    expect(s.updating).toBe(false)
  })

  it('the client downloading an update: the last moment, said so', () => {
    expect(keepPatchStatus(list, '16.23.736.5', true).updating).toBe(true)
  })

  it('after the update (16.24): every 16.23 replay not kept is lost, nothing is « ending »', () => {
    const s = keepPatchStatus(list, '16.24.1.1', false)
    expect(s.ending).toEqual([])
    expect(s.lost.map((c) => c.key).sort()).toEqual(['ext:g1', 'match:EUW1_0', 'match:EUW1_1'])
  })

  it('the client closed: no status (nothing guessed)', () => {
    expect(keepPatchStatus(list, null, false)).toEqual({ clientPatch: null, ending: [], lost: [], updating: false })
  })
})

describe('the queue', () => {
  it('one replay at a time, oldest first, never twice', () => {
    let q = enqueueKeep([], ['match:A', 'ext:B'], T0)
    q = enqueueKeep(q, ['match:A', 'match:C'], T0 + 1)
    expect(q.map((i) => i.key)).toEqual(['match:A', 'ext:B', 'match:C'])
    expect(nextKeep(q, T0)?.key).toBe('match:A')
    q = startKeep(q, 'match:A')
    expect(nextKeep(q, T0)).toBeNull() // one running: nothing else starts
    q = finishKeep(q, 'match:A')
    expect(nextKeep(q, T0)?.key).toBe('ext:B')
  })

  it('in a game, in a queue, client closed or busy: waits a minute, without using an attempt', () => {
    let q = startKeep(enqueueKeep([], ['match:A'], T0), 'match:A')
    q = failKeep(q, 'match:A', 'in-game', T0)
    expect(q[0]).toMatchObject({ state: 'pending', attempts: 0, lastError: 'in-game', nextAt: T0 + KEEP_WAIT_MS })
    expect(nextKeep(q, T0 + 1000)).toBeNull()
    expect(nextKeep(q, T0 + KEEP_WAIT_MS)?.key).toBe('match:A')
  })

  it('a file that is not the game, or of another patch: given up at once; other failures after a few attempts', () => {
    let q = startKeep(enqueueKeep([], ['match:A', 'match:B'], T0), 'match:A')
    q = failKeep(q, 'match:A', 'mismatch', T0)
    expect(q[0].state).toBe('failed')
    for (let i = 0; i < KEEP_MAX_ATTEMPTS; i++) { q = startKeep(q, 'match:B'); q = failKeep(q, 'match:B', 'no-start', T0) }
    expect(q[1]).toMatchObject({ state: 'failed', lastError: 'no-start' })
    q = retryKeep(q, 'match:B', T0 + 5)
    expect(q[1]).toMatchObject({ state: 'pending', attempts: 0 })
  })

  it('cancel: every waiting or running replay leaves the run; done ones stay done', () => {
    let q = enqueueKeep([], ['match:A', 'match:B', 'match:C'], T0)
    q = finishKeep(startKeep(q, 'match:A'), 'match:A')
    q = startKeep(q, 'match:B')
    q = cancelKeep(q)
    expect(q.map((i) => i.state)).toEqual(['done', 'canceled', 'canceled'])
    expect(nextKeep(q, T0)).toBeNull()
    // Queued again later: back to pending.
    expect(enqueueKeep(q, ['match:C'], T0 + 9).find((i) => i.key === 'match:C')?.state).toBe('pending')
  })

  it('after a restart: the replay that was playing starts again; bad rows are dropped', () => {
    const q = parseKeepQueue([
      { key: 'match:EUW1_1', state: 'running', attempts: 1, addedAt: 5 },
      { key: 'ext:abc', state: 'done', attempts: 1 },
      { key: '../etc', state: 'pending' }, { key: 'match:x', state: 'pending', attempts: 99 }, 'junk', null,
    ])
    expect(q.map((i) => [i.key, i.state])).toEqual([['match:EUW1_1', 'pending'], ['ext:abc', 'done'], ['match:x', 'pending']])
    expect(q[2].attempts).toBe(KEEP_MAX_ATTEMPTS)
    expect(parseKeepQueue('nope')).toEqual([])
  })
})

describe('one replay being recorded', () => {
  it('stops a few seconds after the game end, when the window closes, on cancel, or past the wall-clock limit', () => {
    expect(stopAtSec(1800)).toBe(1804)
    expect(keepTick(1700, 1800, T0, T0 + 60_000, false)).toBe('continue')
    expect(keepTick(1804, 1800, T0, T0 + 60_000, false)).toBe('stop-done')
    expect(keepTick(null, 1800, T0, T0 + 60_000, false)).toBe('stop-closed')
    expect(keepTick(10, 1800, T0, T0 + 60_000, true)).toBe('stop-canceled')
    expect(keepTick(10, 1800, T0, T0 + maxWallMs(1800) + 1, false)).toBe('stop-timeout')
  })

  it('a replay launched by Ascend is marked, and the mark ends by itself after 4 h at most', () => {
    setReplayPlayback(true, T0)
    expect(isReplayPlayback(T0 + 60_000)).toBe(true)
    expect(isReplayPlayback(T0 + 5 * 3600_000)).toBe(false)
    setReplayPlayback(true, T0)
    setReplayPlayback(false)
    expect(isReplayPlayback(T0)).toBe(false)
  })
})

describe('ASCEND_FEATURES: testing on one PC before the release', () => {
  it('unset or empty: the shipped flags decide (off in beta.36)', () => {
    expect(replayLaunchOn(undefined)).toBe(REPLAY_LAUNCH_ENABLED)
    expect(replayKeepOn('')).toBe(REPLAY_KEEP_ENABLED)
  })
  it('a comma list turns the named features on; unknown names are ignored; case and spaces do not matter', () => {
    expect([...featuresFromEnv(' Replay-Launch , replay-keep,foo')].sort()).toEqual(['replay-keep', 'replay-launch'])
    expect(replayLaunchOn('replay-launch')).toBe(true)
    expect(replayKeepOn('replay-launch')).toBe(REPLAY_KEEP_ENABLED)
    expect(replayKeepOn('replay-keep')).toBe(true)
    expect(featuresFromEnv('all,*,1').size).toBe(0)
  })
})

describe('lot 23: pause and the Recycle Bin', () => {
  it('« Pause »: the replay that was playing waits again from its start, no attempt used, still first in line', () => {
    let q = enqueueKeep([], ['match:A', 'match:B'], T0)
    q = startKeep(q, 'match:A')
    q = requeueKeep(q, 'match:A')
    expect(q[0]).toMatchObject({ state: 'pending', attempts: 0, nextAt: null })
    expect(nextKeep(q, T0)?.key).toBe('match:A')
    // A replay that was not running is left alone.
    expect(requeueKeep(finishKeep(q, 'match:B'), 'match:B')[1].state).toBe('done')
  })

  it('only Replays-folder files already kept as a video may go to the Bin; an outside series never', () => {
    const list = [cand('match:EUW1_1', '16.23.1.1', true), cand('match:EUW1_2', '16.23.1.1', false), cand('ext:g1', '16.23.1.1', true), cand('match:EUW1_0', '16.22.1.1', true)]
    expect(trashableOf(list).map((c) => c.key)).toEqual(['match:EUW1_1', 'match:EUW1_0'])
    expect(trashableOf(list, '16.23').map((c) => c.key)).toEqual(['match:EUW1_1'])
  })
})
