/**
 * « Traitement du micro » (DECISIONS 10/12: a player heard himself breathe on Ascend recordings, not on Medal).
 * The mic track goes through a noise gate (lowers the mic while nobody speaks, without muting it) and a compressor
 * (evens loud and quiet speech). On by default, with an intensity. A synced UserPreference (key MIC_PROCESSING_KEY),
 * read by getUser and written by updateUser({ micProcessing }).
 *
 * The same presets drive both recorders: the WGC capture (WebAudio graph in src/wgc-capture.ts) and the legacy
 * ffmpeg one (electron/main/recorder.ts, `micFfmpegFilter`). CPU cost: a few biquad/compressor nodes, no GPU.
 */
export const MIC_PROCESSING_KEY = 'micProcessing'

export type MicIntensity = 'light' | 'medium' | 'strong'
export const MIC_INTENSITIES: readonly MicIntensity[] = ['light', 'medium', 'strong']

export interface MicProcessingPref {
  enabled: boolean
  intensity: MicIntensity
}

export const DEFAULT_MIC_PROCESSING: MicProcessingPref = { enabled: true, intensity: 'medium' }

/** Stored value (JSON text, object or nothing) → a complete setting; bad values fall back to the default. */
export function normalizeMicProcessing(raw: unknown): MicProcessingPref {
  let v: unknown = raw
  if (typeof v === 'string') {
    try { v = JSON.parse(v) } catch { v = null }
  }
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  return {
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_MIC_PROCESSING.enabled,
    intensity: MIC_INTENSITIES.includes(o.intensity as MicIntensity) ? (o.intensity as MicIntensity) : DEFAULT_MIC_PROCESSING.intensity,
  }
}

export interface MicPreset {
  /** High-pass cut-off (Hz): removes desk thumps and breath rumble below the voice. */
  highpassHz: number
  /** The gate opens above this level (dBFS, RMS) and closes 6 dB below it (hysteresis). */
  gateOpenDb: number
  /** How much the mic is lowered while the gate is closed (dB, negative). Not a mute: sounds stay natural. */
  gateFloorDb: number
  /** Time the gate stays open after the voice drops (ms), so word endings are not cut. */
  gateHoldMs: number
  gateAttackMs: number
  gateReleaseMs: number
  compThresholdDb: number
  compRatio: number
  compAttackMs: number
  compReleaseMs: number
  /** ffmpeg only: afftdn noise reduction (dB). */
  denoiseDb: number
}

export const MIC_PRESETS: Record<MicIntensity, MicPreset> = {
  light: { highpassHz: 80, gateOpenDb: -41, gateFloorDb: -12, gateHoldMs: 250, gateAttackMs: 5, gateReleaseMs: 150, compThresholdDb: -22, compRatio: 3, compAttackMs: 5, compReleaseMs: 150, denoiseDb: 8 },
  medium: { highpassHz: 90, gateOpenDb: -36, gateFloorDb: -24, gateHoldMs: 200, gateAttackMs: 5, gateReleaseMs: 120, compThresholdDb: -24, compRatio: 4, compAttackMs: 5, compReleaseMs: 120, denoiseDb: 12 },
  strong: { highpassHz: 100, gateOpenDb: -33, gateFloorDb: -40, gateHoldMs: 180, gateAttackMs: 4, gateReleaseMs: 100, compThresholdDb: -28, compRatio: 6, compAttackMs: 4, compReleaseMs: 100, denoiseDb: 18 },
}

export const GATE_HYSTERESIS_DB = 6

export const dbToLin = (db: number): number => Math.pow(10, db / 20)
export const linToDb = (lin: number): number => (lin > 0 ? 20 * Math.log10(lin) : -Infinity)

/** RMS level of a block of samples, in dBFS (−Infinity for silence). */
export function rmsDb(samples: ArrayLike<number>): number {
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return samples.length ? linToDb(Math.sqrt(sum / samples.length)) : -Infinity
}

export interface GateState {
  open: boolean
  /** Last time (ms) the level was above the close threshold while open. */
  lastLoudAt: number
}

export const initialGateState = (): GateState => ({ open: false, lastLoudAt: -Infinity })

/**
 * One gate step: the measured level (dBFS) at `now` (ms) → the next state and the gain to aim for (linear).
 * Opens at gateOpenDb, stays open while the level is above gateOpenDb − 6 dB, then for gateHoldMs more.
 */
export function gateStep(state: GateState, levelDb: number, now: number, p: MicPreset): { state: GateState; gain: number } {
  const closeDb = p.gateOpenDb - GATE_HYSTERESIS_DB
  let { open, lastLoudAt } = state
  if (!open && levelDb >= p.gateOpenDb) { open = true; lastLoudAt = now }
  else if (open && levelDb >= closeDb) lastLoudAt = now
  else if (open && now - lastLoudAt > p.gateHoldMs) open = false
  return { state: { open, lastLoudAt }, gain: open ? 1 : dbToLin(p.gateFloorDb) }
}

/** The ffmpeg `-af` chain for the mic (legacy ddagrab recorder): high-pass, denoise, gate, compressor. */
export function micFfmpegFilter(pref: MicProcessingPref): string | null {
  if (!pref.enabled) return null
  const p = MIC_PRESETS[pref.intensity]
  const f = (n: number) => Number(n.toFixed(6)).toString()
  return [
    `highpass=f=${p.highpassHz}`,
    `afftdn=nr=${p.denoiseDb}:nf=-50`,
    `agate=threshold=${f(dbToLin(p.gateOpenDb))}:range=${f(dbToLin(p.gateFloorDb))}:ratio=10:attack=${p.gateAttackMs}:release=${p.gateReleaseMs + p.gateHoldMs}`,
    `acompressor=threshold=${f(dbToLin(p.compThresholdDb))}:ratio=${p.compRatio}:attack=${p.compAttackMs}:release=${p.compReleaseMs}:makeup=1.4`,
  ].join(',')
}
