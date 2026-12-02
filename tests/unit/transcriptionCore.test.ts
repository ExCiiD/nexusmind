import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  MAX_SEGMENT_S, SAMPLE_RATE, buildDomainPrompt, cleanSegments, collapseRepeats, speechSegments,
} from '../../electron/main/transcriptionCore'

/** 02/12/2026: voice comm transcripts (gibberish, bursts of repeated fragments): segments, prompt, filters. */
function audio(parts: Array<{ s: number; voice: boolean }>): Float32Array {
  const total = parts.reduce((a, p) => a + p.s, 0)
  const out = new Float32Array(Math.round(total * SAMPLE_RATE))
  let i = 0
  for (const p of parts) {
    const n = Math.round(p.s * SAMPLE_RATE)
    for (let k = 0; k < n; k++, i++) {
      // Speech: a loud tone with a varying envelope; silence: faint noise.
      out[i] = p.voice ? 0.3 * Math.sin((2 * Math.PI * 220 * k) / SAMPLE_RATE) * (0.6 + 0.4 * Math.sin(k / 800)) : (Math.random() - 0.5) * 0.002
    }
  }
  return out
}

describe('speech segments (no 30 s windows with overlapping strides any more)', () => {
  it('cuts at silences, each segment stamped with its own start', () => {
    const segs = speechSegments(audio([{ s: 1, voice: false }, { s: 3, voice: true }, { s: 2, voice: false }, { s: 4, voice: true }, { s: 1, voice: false }]))
    expect(segs).toHaveLength(2)
    expect(segs[0].start).toBeGreaterThan(0.6)
    expect(segs[0].start).toBeLessThan(1)
    expect(segs[1].start).toBeGreaterThan(5.6)
    expect(segs[1].end).toBeLessThanOrEqual(10.3)
  })

  it('keeps short pauses inside one segment and never exceeds the model window', () => {
    expect(speechSegments(audio([{ s: 2, voice: true }, { s: 0.3, voice: false }, { s: 2, voice: true }]))).toHaveLength(1)
    const long = speechSegments(audio([{ s: 70, voice: true }]))
    expect(long.length).toBeGreaterThanOrEqual(3)
    for (const s of long) expect(s.end - s.start).toBeLessThanOrEqual(MAX_SEGMENT_S + 1e-6)
    // Contiguous: nothing is lost or transcribed twice.
    for (let i = 1; i < long.length; i++) expect(long[i].start).toBeCloseTo(long[i - 1].end, 5)
  })

  it('a silent recording has no speech', () => {
    expect(speechSegments(audio([{ s: 5, voice: false }]))).toEqual([])
    expect(speechSegments(new Float32Array(0))).toEqual([])
  })
})

describe('domain prompt', () => {
  it('names the players, the champions and the jargon, in one plain sentence (labels were echoed back)', () => {
    const p = buildDomainPrompt({ language: 'fr', players: ['Njörd', 'HAB Blàst', 'x', '<script>'], champions: ['Sejuani', 'KSante'] })
    expect(p).toMatch(/^Comm vocale League of Legends en français entre Njörd, HAB Blàst, script avec Sejuani, KSante\./)
    for (const w of ['gank', 'drake', 'grubs', 'herald', 'baron', 'smite', 'freeze', 'roam', 'jgl', 'supp']) expect(p).toContain(w)
    expect(p).not.toMatch(/Joueurs|Players|<|>/)
    expect(buildDomainPrompt({ language: 'en' })).toMatch(/^League of Legends voice comms\./)
  })

  it('stays within Whisper\'s prompt budget', () => {
    const p = buildDomainPrompt({ language: 'fr', players: Array.from({ length: 80 }, (_, i) => `Player${i}`), maxChars: 300 })
    expect(p.length).toBeLessThanOrEqual(301)
  })
})

describe('hallucination and repeat filters', () => {
  it('drops subtitle credits, empty lines, the prompt read back and repeats of the previous line', () => {
    const prompt = buildDomainPrompt({ language: 'fr', players: ['Njörd'] })
    const out = cleanSegments([
      { start: 0, text: ' Je crois que Exit se fait First Blood assez fast. ' },
      { start: 2, text: 'Sous-titrage Société Radio-Canada' },
      { start: 3, text: '...' },
      { start: 4, text: 'Je crois que exit se fait first blood assez fast' },
      { start: 5, text: 'Sous-titres réalisés par la communauté d\'Amara.org' },
      { start: 6, text: 'gank, drake, dragon, grubs, herald, baron' },
      { start: 7, text: 'Ouais.' },
      { start: 8, text: 'Merci d\'avoir regardé !' },
    ], prompt)
    expect(out).toEqual([
      { start: 0, text: 'Je crois que Exit se fait First Blood assez fast.' },
      { start: 7, text: 'Ouais.' },
    ])
  })

  it('cuts a looped word or phrase back to one', () => {
    expect(collapseRepeats('non non non non non on y va')).toBe('non on y va')
    expect(collapseRepeats('il est là, il est là, il est là, il est là')).toBe('il est là')
    // Two in a row is normal speech.
    expect(collapseRepeats('non non, on reste')).toBe('non non, on reste')
  })
})

describe('model choice and wiring', () => {
  it('turbo where the PC has the memory, small otherwise', async () => {
    vi.mock('electron', () => ({ app: { getPath: () => '/tmp', isPackaged: false } }))
    vi.mock('../../electron/main/recorder', () => ({ getFfmpegBinaryPath: () => null, waitUntilReadable: async () => 1 }))
    const { pickWhisperModel, WHISPER_MODELS } = await import('../../electron/main/transcription')
    expect(pickWhisperModel(16 * 1024 ** 3)).toBe(WHISPER_MODELS.turbo)
    expect(pickWhisperModel(8 * 1024 ** 3)).toBe(WHISPER_MODELS.small)
    expect(WHISPER_MODELS.turbo.id).toBe('onnx-community/whisper-large-v3-turbo')
  })

  const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('never during a game, never the old 30 s stride pipeline, the window kept on screen meanwhile', () => {
    const t = src('electron/main/transcription.ts')
    expect(t).toContain('await waitOutsideGame()')
    expect(t).not.toMatch(/stride_length_s/)
    expect(t).toContain('beginBusy(KEEP_IN_FRONT_WORK)')
    const w = src('electron/main/windowFocus.ts')
    expect(w).toContain('if (busyLabels().includes(KEEP_IN_FRONT_WORK)) return')
  })

  it('a meeting / review capture keeps Ascend on screen; a recorded game still goes to the background', () => {
    const r = src('electron/main/ipc/recording.ipc.ts')
    const start = r.slice(r.indexOf("'recording:start-capture'"), r.indexOf("'audio:list-devices'"))
    expect(start).not.toContain('enterRecordingBackground(')
    expect(src('electron/main/index.ts')).toContain('enterRecordingBackground(mainWindow)')
  })
})
