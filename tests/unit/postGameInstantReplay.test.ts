import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { clipAudioArgs, parseAudioCodec, remuxArgs } from '../../electron/main/remuxCore'
import { ENRICH_DELAYS_MS, enrichTryTimesMs } from '../../electron/main/postGameTimingCore'
import { createTimelinePrefetcher } from '../../electron/main/timelinePrefetch'
import { currentRecordingFinalize, isRecordingFinalizing, trackRecordingFinalize } from '../../electron/main/recordingFinalizeState'
import { isProvisionalMatchId } from '../../src/lib/provisionalMatch'

vi.mock('../../electron/main/riotClient', () => ({ getMatchTimeline: vi.fn() }))

/**
 * 29/11/2026 (user: "the review opens but the replay only plays after 30 s to 1 min"). Measured: the WGC remux
 * re-encoded the audio to AAC (~37 s for a 30 min game) and both the review page and the Riot lookup waited for it.
 */
describe('post-game video finalisation (remuxCore)', () => {
  it('copies the video AND the Opus audio by default, with the index at the front', () => {
    const args = remuxArgs('a.webm', 'a.mp4', 'copy-audio')
    expect(args).toEqual(expect.arrayContaining(['-i', 'a.webm', '-c:v', 'copy', '-c:a', 'copy', '-movflags', '+faststart', 'a.mp4']))
    expect(args).not.toContain('aac')
    expect(args.at(-1)).toBe('a.mp4')
  })

  it('falls back to the AAC re-encode', () => {
    const args = remuxArgs('a.webm', 'a.mp4', 'aac')
    expect(args.join(' ')).toContain('-c:v copy -c:a aac -b:a 160k')
  })

  it('reads the audio codec ffmpeg reports', () => {
    const opus = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'x.mp4':
  Duration: 00:05:01.57, start: 0.000000, bitrate: 4500 kb/s
  Stream #0:0[0x1](eng): Video: h264 (Baseline) (avc1 / 0x31637661), yuv420p, 1920x1080, 4300 kb/s, 21.44 fps (default)
  Stream #0:1[0x2](eng): Audio: opus (Opus / 0x7375704F), 48000 Hz, stereo, fltp, 128 kb/s (default)`
    expect(parseAudioCodec(opus)).toBe('opus')
    expect(parseAudioCodec(opus.replace('opus (Opus', 'aac (LC) (mp4a'))).toBe('aac')
    expect(parseAudioCodec('  Stream #0:0: Video: h264')).toBeNull()
  })

  it('gives clips an AAC track unless the source already has one', () => {
    expect(clipAudioArgs('aac')).toEqual(['-c:a', 'copy'])
    expect(clipAudioArgs(null)).toEqual(['-c:a', 'copy'])
    expect(clipAudioArgs('opus')).toEqual(['-c:a', 'aac', '-b:a', '160k'])
  })
})

describe('Riot lookup timing (postGameTimingCore)', () => {
  it('tries within 5 s, then often in the first 20 s, and keeps the ~270 s budget', () => {
    const times = enrichTryTimesMs()
    expect(ENRICH_DELAYS_MS[0]).toBeLessThanOrEqual(5_000)
    expect(times.filter((t) => t <= 20_000).length).toBeGreaterThanOrEqual(3)
    expect(times.at(-1)).toBeGreaterThanOrEqual(270_000)
    expect(times.at(-1)).toBeLessThanOrEqual(300_000)
  })
})

describe('timeline prefetch (one request per match)', () => {
  it('shares one request between the enrich and the analysis', async () => {
    const fetcher = vi.fn(async () => ({ info: { frames: [1, 2] } }))
    const p = createTimelinePrefetcher(fetcher, 50)
    const a = p.prefetch('SG2_1', 'SG2')
    const b = p.prefetch('SG2_1', 'SG2')
    expect(a).toBe(b)
    expect(await p.pending('SG2_1')).toEqual({ info: { frames: [1, 2] } })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('keeps a settled result a short while, then forgets it', async () => {
    vi.useFakeTimers()
    try {
      const p = createTimelinePrefetcher(async () => ({ ok: 1 }), 1_000)
      await p.prefetch('SG2_2', 'SG2')
      expect(p.pending('SG2_2')).toBeDefined()
      await vi.advanceTimersByTimeAsync(1_001)
      expect(p.pending('SG2_2')).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })

  it('resolves null on failure and does not keep it, so the next caller asks Riot', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const p = createTimelinePrefetcher(async () => { throw new Error('404') })
    expect(await p.prefetch('SG2_3', 'SG2')).toBeNull()
    expect(p.pending('SG2_3')).toBeUndefined()
    warn.mockRestore()
  })
})

describe('recording finalisation state', () => {
  it('is running until the work settles, and never rejects for its waiters', async () => {
    let fail!: (e: Error) => void
    const work = new Promise<void>((_, rej) => { fail = rej })
    void trackRecordingFinalize(work).catch(() => {})
    expect(isRecordingFinalizing()).toBe(true)
    const waiter = currentRecordingFinalize()
    fail(new Error('remux'))
    await expect(waiter).resolves.toBeUndefined()
    await Promise.resolve()
    expect(isRecordingFinalizing()).toBe(false)
    expect(currentRecordingFinalize()).toBeNull()
  })
})

describe('provisional match ids', () => {
  it('recognises the live_ placeholder only', () => {
    expect(isProvisionalMatchId('live_1764400000000')).toBe(true)
    expect(isProvisionalMatchId('SG2_186655418')).toBe(false)
    expect(isProvisionalMatchId(null)).toBe(false)
  })
})

describe('the game end no longer waits for the video (source contract)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')

  it('the detector does not await onGameRawEnd before the instant game end and the Riot lookup', () => {
    const src = read('electron/main/gameDetector.ts')
    expect(src).not.toMatch(/await Promise\.resolve\(this\.onGameRawEnd/)
    const raw = src.indexOf('this.onGameRawEnd?.()')
    expect(raw).toBeGreaterThan(-1)
    expect(raw).toBeLessThan(src.indexOf('await this.fireInstantGameEnd('))
  })

  it('onGameEnd sends game:ended before it waits for the finalisation, then links the video', () => {
    const src = read('electron/main/index.ts')
    const ended = src.indexOf("mainWindow?.webContents.send('game:ended', matchData)")
    const wait = src.indexOf('const finalizing = currentRecordingFinalize()')
    const link = src.indexOf("mainWindow?.webContents.send('recording:linked'")
    expect(ended).toBeGreaterThan(-1)
    expect(ended).toBeLessThan(wait)
    expect(wait).toBeLessThan(link)
  })

  it('the WGC remux tries the audio copy first', () => {
    const src = read('electron/main/wgcRecorder.ts')
    expect(src).toMatch(/let mode: RemuxMode = 'copy-audio'/)
    expect(src).toMatch(/mode = 'aac'/)
  })
})
