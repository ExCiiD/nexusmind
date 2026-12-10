import { describe, expect, it } from 'vitest'
import { DEFAULT_MIC_PROCESSING, MIC_PRESETS, dbToLin, gateStep, initialGateState, micFfmpegFilter, normalizeMicProcessing, rmsDb } from '../../src/lib/micProcessingPref'

describe('micProcessingPref', () => {
  it('defaults to on, medium, and repairs bad values', () => {
    expect(normalizeMicProcessing(null)).toEqual(DEFAULT_MIC_PROCESSING)
    expect(DEFAULT_MIC_PROCESSING.enabled).toBe(true)
    expect(normalizeMicProcessing('{"enabled":false,"intensity":"loud"}')).toEqual({ enabled: false, intensity: 'medium' })
    expect(normalizeMicProcessing({ intensity: 'strong' })).toEqual({ enabled: true, intensity: 'strong' })
    expect(normalizeMicProcessing('not json')).toEqual(DEFAULT_MIC_PROCESSING)
  })

  it('measures RMS in dBFS', () => {
    expect(rmsDb(new Float32Array(256).fill(0.5))).toBeCloseTo(-6.02, 1)
    expect(rmsDb(new Float32Array(16))).toBe(-Infinity)
  })

  it('gate: opens on voice, holds, then lowers the mic to the floor (no mute)', () => {
    const p = MIC_PRESETS.medium
    let s = initialGateState()
    let r = gateStep(s, -60, 0, p)
    expect(r.gain).toBeCloseTo(dbToLin(p.gateFloorDb))
    expect(r.gain).toBeGreaterThan(0)
    r = gateStep(r.state, -20, 20, p); s = r.state
    expect(r.gain).toBe(1)
    // Within the hysteresis band: stays open.
    r = gateStep(s, p.gateOpenDb - 3, 40, p)
    expect(r.gain).toBe(1)
    // Below the band but inside the hold: still open.
    r = gateStep(r.state, -70, 40 + p.gateHoldMs - 1, p)
    expect(r.gain).toBe(1)
    // After the hold: closed.
    r = gateStep(r.state, -70, 40 + p.gateHoldMs + 21, p)
    expect(r.gain).toBeCloseTo(dbToLin(p.gateFloorDb))
    // Breath-level noise below the open threshold never opens it.
    r = gateStep(initialGateState(), p.gateOpenDb - 1, 0, p)
    expect(r.state.open).toBe(false)
  })

  it('ffmpeg chain: none when off, gate + compressor when on', () => {
    expect(micFfmpegFilter({ enabled: false, intensity: 'medium' })).toBeNull()
    const f = micFfmpegFilter({ enabled: true, intensity: 'strong' })!
    expect(f).toMatch(/^highpass=f=100,afftdn=nr=18:nf=-50,agate=threshold=[\d.]+:range=[\d.]+.*,acompressor=threshold=[\d.]+:ratio=6/)
  })
})
