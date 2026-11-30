import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { confirmGameEnded, failureOfError, type LiveClientProbe } from '../../electron/main/gameEndConfirmCore'
import { clockOf, isTruncatedRecording } from '../../src/lib/recordingCoverage'

/**
 * 29/11/2026, "some games are not recorded properly": 0:06, 0:08, 0:23 and 2:21 videos for 24-32 min games (28-29/11).
 * The capture stopped on its own (wgcRecorderResume.test.ts); here, the hardening of the game end detection and the
 * player's notice for a recording much shorter than its game.
 */
const run = async (first: Parameters<typeof confirmGameEnded>[0], answers: LiveClientProbe[]) => {
  const waits: number[] = []
  let probes = 0
  const ended = await confirmGameEnded(first, async () => answers[probes++] ?? { ok: false, reason: 'refused' }, async (ms) => { waits.push(ms) })
  return { ended, probes, waited: waits.reduce((a, b) => a + b, 0) }
}

describe('game end confirmation (gameEndConfirmCore)', () => {
  it('a loading-screen blip (timeout, then the API answers) is not a game end', async () => {
    const r = await run('timeout', [{ ok: false, reason: 'status' }, { ok: true }])
    expect(r.ended).toBe(false)
  })

  it('the game process gone (connection refused twice) ends the game within a second', async () => {
    const r = await run('refused', [{ ok: false, reason: 'refused' }])
    expect(r).toEqual({ ended: true, probes: 1, waited: 750 })
  })

  it('a refused probe answered right after is a restart of the API, not an end', async () => {
    expect((await run('refused', [{ ok: true }])).ended).toBe(false)
  })

  it('a busy server must stay down for several probes (~8 s) before the end is confirmed', async () => {
    const busy: LiveClientProbe = { ok: false, reason: 'timeout' }
    const r = await run('timeout', [busy, busy, busy, busy])
    expect(r.ended).toBe(true)
    expect(r.probes).toBe(4)
    expect(r.waited).toBeGreaterThanOrEqual(8_000)
  })

  it('a busy server that then refuses ends sooner', async () => {
    const r = await run('status', [{ ok: false, reason: 'refused' }, { ok: false, reason: 'refused' }])
    expect(r.ended).toBe(true)
    expect(r.probes).toBe(2)
  })

  it('classifies request errors', () => {
    expect(failureOfError({ code: 'ECONNREFUSED' })).toBe('refused')
    expect(failureOfError({ code: 'ECONNRESET' })).toBe('error')
    expect(failureOfError(null)).toBe('error')
  })
})

describe('recording coverage (player notice)', () => {
  it('flags the real cases: 0:08 for a 24:30 game, 2:21 for 24:17', () => {
    expect(isTruncatedRecording(8, 1470)).toBe(true)
    expect(isTruncatedRecording(141, 1457)).toBe(true)
  })

  it('leaves full recordings, remakes and unknown durations alone', () => {
    expect(isTruncatedRecording(1965, 1845)).toBe(false)
    expect(isTruncatedRecording(299, 69)).toBe(false) // remake: game under 5 min
    expect(isTruncatedRecording(0, 1470)).toBe(false)
    expect(isTruncatedRecording(8, undefined)).toBe(false)
  })

  it('formats the durations', () => {
    expect(clockOf(8)).toBe('0:08')
    expect(clockOf(1470)).toBe('24:30')
    expect(clockOf(3725)).toBe('1:02:05')
  })
})

describe('source contracts', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')

  it('a failed poll goes through the confirmation, never straight to the game end', () => {
    const src = read('electron/main/gameDetector.ts')
    expect(src).not.toMatch(/else \{\s*void this\.handleGameNotActive\(\)/)
    expect(src).toMatch(/void this\.onLiveClientDown\(res\.reason/)
    expect(src).toMatch(/if \(ended\) await this\.handleGameNotActive\(\)/)
  })

  it('a start during a stop waits for it instead of returning the old file', () => {
    const src = read('electron/main/wgcRecorder.ts')
    const wait = src.indexOf('if (this.isRecording && this.isStopping)')
    const early = src.indexOf('if (this.isRecording) return this.currentFilePath')
    expect(wait).toBeGreaterThan(-1)
    expect(wait).toBeLessThan(early)
  })

  it('the notice text exists in both languages', () => {
    for (const lang of ['en', 'fr']) {
      const json = JSON.parse(read(`src/i18n/locales/${lang}.json`))
      expect(json.recording.truncated).toMatch(/\{\{video\}\}.*\{\{game\}\}/)
    }
  })
})
