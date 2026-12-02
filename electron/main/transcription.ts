import { spawn } from 'child_process'
import { existsSync, readFileSync, rmSync, unlinkSync } from 'fs'
import { totalmem } from 'os'
import { app } from 'electron'
import { join } from 'path'
import { getFfmpegBinaryPath, waitUntilReadable } from './recorder'
import { beginBusy, trackChild } from './busyWork'
import { KEEP_IN_FRONT_WORK } from './windowFocus'
import { SAMPLE_RATE, buildDomainPrompt, cleanSegments, speechSegments } from './transcriptionCore'

/**
 * Local Whisper transcription (Phase 5, Planning rework §9 — team session
 * reviews/meetings). Runs fully on-device via @huggingface/transformers
 * (ONNX Runtime, CPU) — no per-request cloud API call, consistent with
 * this app's "no paid AI" rules-engine philosophy. The one network touch
 * is the model weights themselves (whisper-large-v3-turbo or -small, see WHISPER_MODELS),
 * downloaded once on first use and cached under userData/whisper-cache —
 * every transcription after that is fully offline. Bundling that model
 * inside the installer for every user, even the ones who never touch team
 * sessions, was judged disproportionate (see the Phase 5 note in
 * docs/PLAN_GESTION_EQUIPE.md) — a deliberate scope call, not an oversight.
 *
 * `@huggingface/transformers` is ESM-only; this file compiles into the
 * (CJS) main bundle, so the package is loaded via a runtime `import()`
 * rather than a static import, which Node's CJS loader supports natively.
 */

/**
 * 02/12/2026 (voice comms came out as gibberish with whisper-base): measured on a real 2 min 48 s French comm
 * (champ select + early game), on this project's dev PC:
 *   whisper-base, 30 s windows (before):        ~18 s, 2.0 GB; « 1 000 goals de sur un mouvement de moto »
 *   whisper-small, speech segments + prompt:     ~60 s, 2.2 GB, 560 MB download; better, still many wrong words
 *   whisper-large-v3-turbo (q8 enc / q4 dec):   ~165 s, 3.0 GB, 940 MB download; « Sivir prend 1000 gold sur un move
 *                                                random », « Exit se fait First Blood assez fast »
 * Turbo where the PC has the memory for it, small otherwise. It runs after the game (never during one).
 */
export const WHISPER_MODELS = {
  turbo: { id: 'onnx-community/whisper-large-v3-turbo', dtype: { encoder_model: 'q8', decoder_model_merged: 'q4' }, downloadMb: 940 },
  small: { id: 'onnx-community/whisper-small', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, downloadMb: 560 },
} as const
/** Below this much RAM, the smaller model (turbo peaks at ~3 GB on top of the app). */
export const TURBO_MIN_RAM_BYTES = 12 * 1024 ** 3
export const pickWhisperModel = (totalRamBytes: number) => (totalRamBytes >= TURBO_MIN_RAM_BYTES ? WHISPER_MODELS.turbo : WHISPER_MODELS.small)

/** Progress shown while transcribing: the model download (first use only), then the speech segments done. */
export type TranscriptionProgress =
  | { phase: 'download'; loadedMb: number; totalMb: number }
  | { phase: 'transcribe'; done: number; total: number }

type Loaded = { processor: any; tokenizer: any; model: any; modelId: string }
let loading: Promise<Loaded> | null = null
let onDownload: ((p: TranscriptionProgress) => void) | null = null

async function getWhisper(): Promise<Loaded> {
  if (!loading) {
    loading = (async () => {
      const T = await import('@huggingface/transformers')
      const cacheDir = join(app.getPath('userData'), 'whisper-cache')
      T.env.cacheDir = cacheDir
      const choice = pickWhisperModel(totalmem())
      // Bytes per file, summed: the files download one after another.
      const files = new Map<string, { loaded: number; total: number }>()
      const progress_callback = (e: any) => {
        if (e?.status !== 'progress' || typeof e.file !== 'string') return
        files.set(e.file, { loaded: Number(e.loaded) || 0, total: Number(e.total) || 0 })
        let loaded = 0, total = 0
        for (const v of files.values()) { loaded += v.loaded; total += v.total }
        onDownload?.({ phase: 'download', loadedMb: Math.round(loaded / 2 ** 20), totalMb: Math.max(choice.downloadMb, Math.round(total / 2 ** 20)) })
      }
      const [processor, tokenizer, model] = await Promise.all([
        T.AutoProcessor.from_pretrained(choice.id, { progress_callback }),
        T.AutoTokenizer.from_pretrained(choice.id, { progress_callback }),
        T.WhisperForConditionalGeneration.from_pretrained(choice.id, { dtype: choice.dtype as any, progress_callback }),
      ])
      // The model used before (whisper-base, 145 MB) is never read again.
      try { rmSync(join(cacheDir, 'Xenova', 'whisper-base'), { recursive: true, force: true }) } catch { /* best effort */ }
      console.log(`[transcribe] model ${choice.id} ready`)
      return { processor, tokenizer, model, modelId: choice.id }
    })()
    // 26/11/2026: a failed load (first-use download cut, offline for a moment) used to stay cached as a rejected
    // promise, so every later transcription failed the same way until the app was restarted.
    loading.catch(() => { loading = null })
  }
  return loading
}

/** Set by index.ts: a game is running (the transcription waits for its end: it would take CPU from the game). */
let isInGame: () => boolean = () => false
export function setTranscriptionGameCheck(check: () => boolean): void { isInGame = check }

async function waitOutsideGame(): Promise<void> {
  while (isInGame()) await new Promise((r) => setTimeout(r, 15_000))
}

/** Extracts 16kHz mono PCM (Whisper's required input) from any video/audio
 *  file ffmpeg can read, to a temp .wav file the caller must clean up. */
function extractAudioWav(sourcePath: string): Promise<string> {
  const ffmpegBin = getFfmpegBinaryPath()
  if (!ffmpegBin || !existsSync(ffmpegBin)) return Promise.reject(new Error('ffmpeg not available'))
  const outPath = join(app.getPath('temp'), `nxm-transcribe-${Date.now()}.wav`)
  return new Promise((resolve, reject) => {
    const args = ['-i', sourcePath, '-ar', '16000', '-ac', '1', '-f', 'wav', '-y', outPath]
    const proc = trackChild(spawn(ffmpegBin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), 'ffmpeg transcription')
    let stderrTail = ''
    proc.stderr?.on('data', (d: Buffer) => {
      stderrTail = (stderrTail + d.toString()).slice(-600)
      if (!app.isPackaged) process.stdout.write('[transcribe] ' + d.toString())
    })
    proc.on('exit', (code) => {
      if (code === 0 && existsSync(outPath)) resolve(outPath)
      else {
        // The real cause (no audio track, unreadable file) is in ffmpeg's last lines, not in the exit code.
        const noAudio = /does not contain any stream|Stream map .* matches no streams|no audio/i.test(stderrTail)
        const detail = stderrTail.trim().split('\n').slice(-2).join(' | ')
        reject(new Error(noAudio ? 'NO_AUDIO_TRACK: the recording has no audio to transcribe' : `ffmpeg audio extraction failed (code ${code}): ${detail}`))
      }
    })
    proc.on('error', reject)
    setTimeout(() => { try { proc.kill() } catch { /* ignore */ } }, 120_000)
  })
}

/** Decodes a 16kHz mono WAV into the Float32 PCM samples the Whisper
 *  pipeline expects. */
async function readWavSamples(wavPath: string): Promise<Float32Array> {
  // wavefile ships a bundled CommonJS build: through import() its class is
  // only on the default export (no named export detected) — reading the
  // named one gave "WaveFile is not a constructor" and every transcription
  // failed (19/11/2026).
  const mod = await import('wavefile') as unknown as { WaveFile?: WaveFileCtor; default?: { WaveFile?: WaveFileCtor } }
  const WaveFile = mod.WaveFile ?? mod.default?.WaveFile
  if (!WaveFile) throw new Error('wavefile not loadable')
  const wav = new WaveFile(readFileSync(wavPath))
  wav.toBitDepth('32f')
  const samples = wav.getSamples(false, Float32Array)
  return samples instanceof Float32Array ? samples : Float32Array.from(samples as unknown as number[])
}

type WaveFileCtor = typeof import('wavefile').WaveFile

export interface TranscriptionResult {
  text: string
}

export interface TranscriptionContext {
  /** Players' names for the prompt (the user's rosters). */
  players?: readonly string[]
  /** The game's champions, when the recording is a game's. */
  champions?: readonly string[]
  onProgress?: (p: TranscriptionProgress) => void
}

/**
 * Transcribes any recording ffmpeg can read (video or audio) — extracts
 * 16kHz mono audio, runs it through the local Whisper pipeline, and cleans
 * up the temp WAV either way. `language` is required, not auto-detected:
 * transformers.js 4.x has no language detection implemented yet (its own
 * source says so — `modeling_whisper.js`'s `_retrieve_init_tokens` has a
 * literal `// TODO: Implement language detection` and silently defaults to
 * English otherwise), so skipping it would mis-transcribe French audio as
 * English. The caller passes the app's current UI language.
 */
export async function transcribeFile(sourcePath: string, language: string, ctx: TranscriptionContext = {}): Promise<TranscriptionResult> {
  // A recording just stopped may still be remuxed (the capture finishes in the background, 26/11/2026): wait until
  // ffmpeg can read it instead of failing on a half-written file.
  const readable = await waitUntilReadable(sourcePath, { timeoutMs: 60_000, intervalMs: 1_500 })
  if (readable <= 0) throw new Error('RECORDING_NOT_READY: the recording is still being finalised or is empty, retry in a moment')
  await waitOutsideGame()
  // The window stays on screen while the user waits for this (windowFocus.ts).
  const endBusy = beginBusy(KEEP_IN_FRONT_WORK)
  const wavPath = await extractAudioWav(sourcePath).catch((err) => { endBusy(); throw err })
  try {
    const samples = await readWavSamples(wavPath)
    onDownload = ctx.onProgress ?? null
    const { processor, tokenizer, model } = await getWhisper()
    onDownload = null
    const lang = /^[a-z]{2}$/.test(language) ? language : 'en'
    const prompt = buildDomainPrompt({ language: lang, players: ctx.players, champions: ctx.champions })
    const special = (t: string): number => {
      const ids = tokenizer.encode(t, { add_special_tokens: false })
      if (ids.length !== 1) throw new Error(`not a Whisper token: ${t}`)
      return Number(ids[0])
    }
    let langToken: number
    try { langToken = special(`<|${lang}|>`) } catch { langToken = special('<|en|>') }
    // Whisper reads the prompt as the previous text (<|startofprev|>), at most ~220 tokens of it.
    const promptIds: number[] = tokenizer.encode(' ' + prompt, { add_special_tokens: false }).slice(-220).map(Number)
    const init = [special('<|startofprev|>'), ...promptIds, special('<|startoftranscript|>'), langToken, special('<|transcribe|>'), special('<|notimestamps|>')]

    const segments = speechSegments(samples)
    const raw: Array<{ start: number; text: string }> = []
    for (let i = 0; i < segments.length; i++) {
      await waitOutsideGame()
      const seg = segments[i]
      const chunk = samples.subarray(Math.floor(seg.start * SAMPLE_RATE), Math.floor(seg.end * SAMPLE_RATE))
      const { input_features } = await processor(chunk)
      // Forbidding repeated 4-grams and a light repetition penalty stop Whisper's loops on noise.
      const out = await model.generate({ inputs: input_features, decoder_input_ids: [init], max_new_tokens: 200, no_repeat_ngram_size: 4, repetition_penalty: 1.1 })
      const ids = (out.tolist()[0] as Array<number | bigint>).map(Number).slice(init.length)
      raw.push({ start: seg.start, text: tokenizer.decode(ids, { skip_special_tokens: true }) })
      ctx.onProgress?.({ phase: 'transcribe', done: i + 1, total: segments.length })
    }
    const lines = cleanSegments(raw, prompt)
    return { text: lines.map((l) => clockPrefix(l.start) + l.text).join('\n') }
  } finally {
    onDownload = null
    endBusy()
    try { unlinkSync(wavPath) } catch { /* best-effort cleanup */ }
  }
}

/** "[mm:ss]" or "[h:mm:ss]" for a segment start in seconds (null when unknown). */
export function clockPrefix(sec: unknown): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return ''
  const t = Math.floor(sec)
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `[${h}:${pad(m)}:${pad(x)}] ` : `[${pad(m)}:${pad(x)}] `
}

/** One line per Whisper segment, prefixed with its start time when Whisper gave one
 *  (the meeting history page makes it clickable); blank segments skipped. */
export function joinTranscript(result: unknown): string {
  const one = (r: unknown) => {
    const o = r as { text?: string; chunks?: Array<{ text?: string; timestamp?: [number | null, number | null] }> } | null
    if (Array.isArray(o?.chunks) && o.chunks.length > 0) {
      return o.chunks.map((c) => { const text = String(c.text ?? '').trim(); return text ? clockPrefix(c.timestamp?.[0]) + text : '' }).filter(Boolean).join('\n')
    }
    return String(o?.text ?? '').trim()
  }
  return (Array.isArray(result) ? result.map(one) : [one(result)]).filter(Boolean).join('\n').trim()
}
