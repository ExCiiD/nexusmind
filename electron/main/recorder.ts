import { spawn, ChildProcess, spawnSync } from 'child_process'
import { app, screen } from 'electron'
import { DEFAULT_MIC_PROCESSING, micFfmpegFilter, type MicProcessingPref } from '../../src/lib/micProcessingPref'
import { join } from 'path'
import { existsSync, mkdirSync, statSync, writeFileSync, unlinkSync, renameSync } from 'fs'
import os from 'os'
import { getPrisma } from './database'
import { clipFfmpegTimeoutMs } from './clipCore'
import { clipAudioArgs, parseAudioCodec } from './remuxCore'
import { trackChild } from './busyWork'
import { mb, secs, youtubeLog } from './youtubeLog'

/**
 * Resolves which ffmpeg binary to use, in priority order:
 *   1. Custom bundled FFmpeg 8.1 at `resources/ffmpeg-bin/` (dev) or
 *      `process.resourcesPath/ffmpeg-bin/` (packaged). Preferred because it
 *      includes the upstream ddagrab recovery patch landed in 7.0.
 *   2. `ffmpeg-static` fallback (6.1.1 — no recovery patch).
 *
 * Returns null if neither is available.
 */
function resolveFfmpegBinary(): { path: string; source: 'bundled' | 'ffmpeg-static'; version: string } | null {
  const bundledPath = app.isPackaged
    ? join(process.resourcesPath, 'ffmpeg-bin', 'ffmpeg.exe')
    : join(app.getAppPath(), 'resources', 'ffmpeg-bin', 'win-x64', 'ffmpeg.exe')

  if (existsSync(bundledPath)) {
    const version = probeFfmpegVersion(bundledPath)
    if (version) {
      return { path: bundledPath, source: 'bundled', version }
    }
    console.warn(`[recorder] Bundled ffmpeg found but failed to report version: ${bundledPath}`)
  }

  try {
    const mod = require('ffmpeg-static')
    let staticBin: string | null = typeof mod === 'string' ? mod : (mod?.default ?? null)
    if (staticBin && app.isPackaged) {
      staticBin = staticBin.replace('app.asar', 'app.asar.unpacked')
    }
    if (staticBin && existsSync(staticBin)) {
      const version = probeFfmpegVersion(staticBin) ?? 'unknown'
      return { path: staticBin, source: 'ffmpeg-static', version }
    }
  } catch {
    /* ignore */
  }

  return null
}

function probeFfmpegVersion(binPath: string): string | null {
  try {
    const res = spawnSync(binPath, ['-version'], { encoding: 'utf-8', timeout: 5000, windowsHide: true })
    const first = (res.stdout || res.stderr || '').split('\n')[0] || ''
    const match = first.match(/ffmpeg version (\S+)/)
    return match ? match[1] : null
  } catch {
    return null
  }
}

/**
 * Audit E03 (19/11/2026): the binary used to be resolved, and its version probed with a blocking spawnSync
 * (up to 5 s while an antivirus scans it), when this module was imported, i.e. before the window opened.
 * It is now resolved on first use, once.
 */
let resolution: { path: string | null } | null = null

function ffmpegBinPath(): string | null {
  if (!resolution) {
    const resolved = resolveFfmpegBinary()
    resolution = { path: resolved?.path ?? null }
    if (resolved) {
      console.log(`[recorder] ffmpeg resolved → ${resolved.source} (v${resolved.version}) @ ${resolved.path}`)
    } else {
      console.warn('[recorder] No ffmpeg binary available — auto-record disabled')
    }
  }
  return resolution.path
}

function ffmpegExists(): boolean {
  const bin = ffmpegBinPath()
  return bin !== null && existsSync(bin)
}

export function isFfmpegAvailable(): boolean {
  return ffmpegExists()
}

/** Path to the resolved ffmpeg binary (bundled 8.1 preferred, ffmpeg-static fallback). */
export function getFfmpegBinaryPath(): string | null {
  return ffmpegBinPath()
}

export interface RecordingSettings {
  recordingPath?: string | null
  recordQuality?: string
  recordFps?: number
  recordEncoder?: string
  audioDesktopEnabled?: boolean
  audioDesktopDevice?: string | null
  audioMicEnabled?: boolean
  audioMicDevice?: string | null
  /** 10/12 « Traitement du micro »: gate + compressor on the mic (src/lib/micProcessingPref.ts); absent = default (on). */
  micProcessing?: MicProcessingPref
  /**
   * 10/12 (team replay review): capture this whole display (Electron display id) instead of the game window, so a
   * windowed replay, an alt-tab and annotation tools drawn over it are all filmed. WGC backend; ddagrab maps it to the
   * display's output index.
   */
  captureDisplayId?: string | null
  /** 10/12 (team replay review): false = no loopback of the PC's sound (WGC); absent = as before (recorded). */
  captureDesktopAudio?: boolean
}

/** Output height per recording quality setting (0 = source); shared with the WGC backend. */
export const QUALITY_HEIGHT: Record<string, number> = {
  source: 0,
  '1440p': 1440,
  '1080p': 1080,
  /** Same picture size as 1080p at half the bitrate (wgcRecorder.ts): ~0.45 GB per game instead of ~0.9 (28/11/2026). */
  '1080p-eco': 1080,
  '720p': 720,
}

/**
 * 10/12 (team replay review): the ddagrab output index of a chosen display (its place in Electron's display list,
 * which follows the adapter's output order on a single GPU); 0, the primary, when none was chosen or it is gone.
 */
export function outputIndexOf(displayId: string | null | undefined): number {
  if (!displayId) return 0
  try {
    const i = screen.getAllDisplays().findIndex((d) => String(d.id) === String(displayId))
    return i > 0 ? i : 0
  } catch {
    return 0
  }
}

/**
 * Converts a Web API `MediaDeviceInfo.label` into a dshow-compatible device name.
 * Strips "Default - " prefix and trailing USB vendor:product IDs like " (046d:0aaa)".
 */
function sanitizeDshowName(label: string): string {
  let name = label.replace(/^Default\s*-\s*/i, '')
  name = name.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
  return name.trim()
}

function encoderArgs(encoder: string): string[] {
  switch (encoder) {
    case 'nvenc': return ['-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'cbr', '-b:v', '6000k', '-maxrate', '8000k', '-bufsize', '16000k']
    case 'amf':   return ['-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cbr', '-b:v', '6000k']
    case 'qsv':   return ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-b:v', '6000k']
    default:      return ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-threads', '4', '-tune', 'zerolatency']
  }
}

export class RecordingManager {
  private process: ChildProcess | null = null
  private currentFilePath: string | null = null
  private isRecording = false
  private pendingRecording: string | null = null
  private lastOutputPath: string | null = null
  private donePromise: Promise<void> | null = null
  private doneResolve: (() => void) | null = null
  private startedAt = 0
  private lastSettings: RecordingSettings = {}
  private isStopping = false
  private retryCount = 0
  private static readonly MAX_RETRIES = 1
  private static readonly EARLY_CRASH_THRESHOLD_MS = 15_000

  getRecordingsDir(customPath?: string | null): string {
    return ensureRecordingsDir(customPath)
  }

  /**
   * Uses DXGI Desktop Duplication (`ddagrab`) instead of GDI (`gdigrab`).
   * DXGI captures directly from the GPU compositor — no GDI BitBlt calls,
   * which eliminates hardware-cursor flickering in DirectX games.
   *
   * If ddagrab crashes early (display mode transition), it automatically
   * retries once after a short delay.
   */
  async startRecording(settings: RecordingSettings = {}): Promise<string | null> {
    if (this.isRecording) return this.currentFilePath
    if (!ffmpegExists()) {
      console.warn('[recorder] ffmpeg binary not found, skipping auto-record')
      return null
    }

    this.pendingRecording = null
    this.lastSettings = settings
    this.isStopping = false
    this.retryCount = 0

    return this.spawnDdagrab(settings)
  }

  private spawnDdagrab(settings: RecordingSettings): string | null {
    const {
      recordingPath = null,
      recordQuality = 'source',
      recordFps = 30,
      recordEncoder = 'cpu',
      audioDesktopEnabled = false,
      audioMicEnabled = false,
      audioMicDevice = null,
      micProcessing = DEFAULT_MIC_PROCESSING,
    } = settings

    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const filePath = join(this.getRecordingsDir(recordingPath), `lol_${ts}.mp4`)

    const primary = screen.getPrimaryDisplay()
    const { width, height } = primary.bounds
    const scaleFactor = primary.scaleFactor ?? 1
    const capH = Math.round(height * scaleFactor)

    const targetH = QUALITY_HEIGHT[recordQuality] ?? 0
    const needsScale = targetH > 0 && capH > targetH

    const filterChain = needsScale
      ? `hwdownload,format=bgra,scale=-2:${targetH},format=yuv420p`
      : 'hwdownload,format=bgra,format=yuv420p'

    const micDshow = audioMicEnabled && audioMicDevice ? sanitizeDshowName(audioMicDevice) : null
    const hasAudio = !!micDshow

    if (audioDesktopEnabled) {
      console.log('[recorder] Desktop audio: capture handled by native-audio-node (WASAPI loopback)')
    }

    console.log(`[recorder] Using ddagrab (DXGI) — display: ${Math.round(width * scaleFactor)}x${capH}, scale=${scaleFactor}`)
    console.log(`[recorder] Settings — quality: ${recordQuality}, fps: ${recordFps}, encoder: ${recordEncoder}`)
    if (micDshow) console.log(`[recorder] Audio mic dshow: "${micDshow}"`)
    if (!hasAudio) console.log('[recorder] Audio: no capturable device configured')

    const audioInputArgs: string[] = []
    if (micDshow) {
      // audio_buffer_size: 500 ms is safe under gaming + AMF encoding load
      //   (ex-50 ms caused dshow underruns → robot-voice crackling).
      // rtbufsize: 150 MB absorbs bursts when dshow flushes post-open packets
      //   (device start-PTS of 12 800 s observed in logs indicated buffered samples).
      audioInputArgs.push(
        '-thread_queue_size', '4096',
        '-rtbufsize', '150M',
        '-f', 'dshow',
        '-audio_buffer_size', '500',
        '-i', `audio=${micDshow}`,
      )
    }

    const mappingArgs: string[] = []
    if (hasAudio) {
      mappingArgs.push('-map', '0:v', '-map', '1:a')
    }

    const audioEncoderArgs = hasAudio
      ? ['-c:a', 'aac', '-b:a', '128k', '-af', [micFfmpegFilter(micProcessing), 'asetpts=PTS-STARTPTS'].filter(Boolean).join(',')]
      : []

    const args = [
      '-thread_queue_size', '1024',
      '-f', 'lavfi',
      '-i', `ddagrab=output_idx=${outputIndexOf(settings.captureDisplayId)}:draw_mouse=1:framerate=${recordFps}`,
      ...audioInputArgs,
      '-vf', filterChain,
      ...mappingArgs,
      ...encoderArgs(recordEncoder),
      ...audioEncoderArgs,
      '-movflags', '+faststart',
      '-y',
      filePath,
    ]

    this.currentFilePath = filePath
    this.lastOutputPath = filePath
    this.isRecording = true
    this.startedAt = Date.now()

    this.donePromise = new Promise<void>((resolve) => { this.doneResolve = resolve })

    this.process = trackChild(spawn(ffmpegBinPath()!, args, { stdio: ['pipe', 'pipe', 'pipe'], detached: false, windowsHide: true }), 'ffmpeg')

    if (this.process.pid) {
      try { os.setPriority(this.process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* ignore */ }
    }

    this.process.stderr?.on('data', (data: Buffer) => {
      const text = data.toString()
      if (!app.isPackaged) process.stdout.write('[recorder] ' + text)
    })

    this.process.on('exit', (code) => {
      console.log(`[recorder] ffmpeg exited (code ${code}), file: ${filePath}`)
      this.isRecording = false
      this.process = null

      const elapsed = Date.now() - this.startedAt
      const willRetry =
        code !== 0 &&
        elapsed < RecordingManager.EARLY_CRASH_THRESHOLD_MS &&
        !this.isStopping &&
        this.retryCount < RecordingManager.MAX_RETRIES

      if (willRetry) {
        this.retryCount++
        // NOTE (beta.26): audio is preserved on retry. The previous beta.25
        // behavior (disabling mic + desktop on retry) was a speculative fallback
        // with no runtime evidence behind it — all early crashes observed were
        // in `Parsed_ddagrab_0` (DXGI video path), not dshow/audio.
        console.warn(`[recorder] ddagrab crashed after ${elapsed}ms — retry ${this.retryCount}/${RecordingManager.MAX_RETRIES} in 3s (audio preserved)`)
        setTimeout(() => {
          if (this.isStopping) { this.doneResolve?.(); return }
          this.spawnDdagrab(this.lastSettings)
          console.log(`[recorder] ddagrab retry started → ${this.currentFilePath}`)
        }, 3_000)
        return
      }

      this.doneResolve?.()
    })

    this.process.on('error', (err) => {
      console.error('[recorder] spawn error:', err.message)
      this.isRecording = false
      this.process = null
      this.currentFilePath = null
      this.doneResolve?.()
    })

    console.log(`[recorder] Started → ${filePath}`)
    return filePath
  }

  stopRecording(): string | null {
    this.isStopping = true

    if (!this.process || !this.isRecording) {
      const path = this.currentFilePath ?? this.lastOutputPath
      if (path) this.pendingRecording = path
      return path
    }

    const path = this.currentFilePath
    this.pendingRecording = path

    const proc = this.process
    this.process = null

    try {
      proc.stdin?.write('q\n')
      proc.stdin?.end()
    } catch {
      proc.kill('SIGTERM')
    }

    const killTimer = setTimeout(() => {
      if (!proc.killed) {
        console.warn('[recorder] ffmpeg did not exit gracefully — force killing')
        try { proc.kill('SIGTERM') } catch { /* ignore */ }
      }
    }, 8_000)
    proc.on('exit', () => clearTimeout(killTimer))

    return path
  }

  async waitForDone(timeoutMs = 30_000): Promise<void> {
    if (!this.donePromise) return
    await Promise.race([
      this.donePromise,
      new Promise<void>((r) => setTimeout(r, timeoutMs)),
    ])
  }

  getPendingRecording(): string | null {
    return this.pendingRecording
  }

  clearPendingRecording() {
    this.pendingRecording = null
    this.lastOutputPath = null
  }

  getStatus(): { isRecording: boolean; filePath: string | null; ffmpegAvailable: boolean } {
    return {
      isRecording: this.isRecording,
      filePath: this.currentFilePath,
      ffmpegAvailable: isFfmpegAvailable(),
    }
  }
}

export const recordingManager = new RecordingManager()

// ── Audio merge ──────────────────────────────────────────────────────────────

export interface PcmAudioFormat {
  encoding: string
  sampleRate: number
  channels: number
}

/**
 * Merges raw PCM system audio into an existing MP4 video file.
 * If the video already has a mic audio track, both are mixed via amix.
 * Video stream is copied (no re-encode), audio is transcoded to AAC.
 */
/**
 * A copy of a video without any audio track (21/11/2026, automatic YouTube upload "no audio"). The video stream is
 * copied, not re-encoded. The microphone is mixed into the game's audio track, so the voice cannot be removed alone.
 */
export function stripAudioCopy(srcPath: string, destPath: string): Promise<void> {
  const bin = ffmpegBinPath()
  if (!bin || !existsSync(bin)) return Promise.reject(new Error('FFMPEG_UNAVAILABLE'))
  return new Promise((resolve, reject) => {
    const proc = trackChild(spawn(bin, ['-i', srcPath, '-map', '0:v:0', '-c:v', 'copy', '-an', '-movflags', '+faststart', '-y', destPath], { stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true }), 'ffmpeg')
    proc.on('error', () => reject(new Error('AUDIO_STRIP_FAILED')))
    proc.on('close', (code) => (code === 0 && existsSync(destPath) ? resolve() : reject(new Error('AUDIO_STRIP_FAILED'))))
  })
}

export function mergeAudioIntoVideo(videoPath: string, audioBuffer: Buffer, format?: PcmAudioFormat): Promise<string> {
  if (!ffmpegExists()) return Promise.reject(new Error('ffmpeg not available'))

  const rawEnc = format?.encoding ?? 'pcm_f32le'
  const ffFmt = rawEnc.replace(/^pcm_/, '')
  const sr = format?.sampleRate ?? 44100
  const ch = format?.channels ?? 2
  const ext = rawEnc.startsWith('pcm_') ? 'raw' : 'webm'

  const dir = join(videoPath, '..')
  const audioTempPath = join(dir, `_temp_audio_${Date.now()}.${ext}`)
  const mergedPath = join(dir, `_temp_merged_${Date.now()}.mp4`)

  writeFileSync(audioTempPath, audioBuffer)

  return new Promise((resolve) => {
    const audioInputArgs = ext === 'raw'
      ? ['-f', ffFmt, '-ar', String(sr), '-ac', String(ch), '-i', audioTempPath]
      : ['-i', audioTempPath]

    const args = [
      '-i', videoPath,
      ...audioInputArgs,
      '-c:v', 'copy',
      // normalize=0 keeps each input at its original level (default 1/N scaling
      //   attenuated by ~6 dB). alimiter gently caps any resulting peak >0.95
      //   so summed loud mic + loud game audio never clip — transparent below.
      '-filter_complex', '[0:a][1:a]amix=inputs=2:duration=shortest:normalize=0,alimiter=limit=0.95[aout]',
      '-map', '0:v:0', '-map', '[aout]',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', mergedPath,
    ]

    const proc = trackChild(spawn(ffmpegBinPath()!, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), 'ffmpeg')
    proc.stderr?.on('data', (d: Buffer) => {
      if (!app.isPackaged) process.stdout.write('[merge] ' + d.toString())
    })

    proc.on('exit', (code) => {
      try { unlinkSync(audioTempPath) } catch { /* ignore */ }

      if (code === 0 && existsSync(mergedPath)) {
        try {
          unlinkSync(videoPath)
          renameSync(mergedPath, videoPath)
          console.log(`[recorder] Audio merged → ${videoPath}`)
          resolve(videoPath)
        } catch (err) {
          console.error('[recorder] Failed to replace video with merged file:', err)
          try { unlinkSync(mergedPath) } catch { /* ignore */ }
          resolve(videoPath)
        }
      } else {
        console.warn(`[recorder] Audio merge failed (code ${code}) — keeping video without audio`)
        try { unlinkSync(mergedPath) } catch { /* ignore */ }
        resolve(videoPath)
      }
    })

    proc.on('error', (err) => {
      console.error('[recorder] Audio merge spawn error:', err)
      try { unlinkSync(audioTempPath) } catch { /* ignore */ }
      resolve(videoPath)
    })

    setTimeout(() => { try { proc.kill() } catch { /* ignore */ } }, 60_000)
  })
}

// ── Thumbnail generation ──────────────────────────────────────────────────────

export async function generateThumbnail(
  filePath: string,
  outputPath: string,
  offsetSecs: number,
): Promise<string | null> {
  if (!ffmpegExists()) return null
  if (!existsSync(filePath)) return null

  return new Promise((resolve) => {
    const args = [
      '-ss', String(Math.max(0, offsetSecs)),
      '-i', filePath,
      '-frames:v', '1',
      '-q:v', '2',
      '-y',
      outputPath,
    ]
    const proc = trackChild(spawn(ffmpegBinPath()!, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }), 'ffmpeg')
    proc.stderr?.resume()
    proc.on('exit', (code) => resolve(code === 0 && existsSync(outputPath) ? outputPath : null))
    proc.on('error', () => resolve(null))
    setTimeout(() => { try { proc.kill() } catch { /* ok */ } resolve(null) }, 15_000)
  })
}

export function probeDuration(filePath: string): Promise<number> {
  if (!ffmpegBinPath() || !existsSync(filePath)) return Promise.resolve(0)
  return new Promise((resolve) => {
    let resolved = false
    const done = (val: number) => { if (!resolved) { resolved = true; clearTimeout(timer); resolve(val) } }
    const args = ['-i', filePath, '-hide_banner']
    const proc = trackChild(spawn(ffmpegBinPath()!, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }), 'ffmpeg')
    let output = ''
    proc.stderr?.on('data', (d: Buffer) => { output += d.toString() })
    proc.stdout?.on('data', (d: Buffer) => { output += d.toString() })
    proc.on('exit', () => {
      const match = output.match(/Duration:\s*(\d+):(\d+):(\d+)\.(\d+)/)
      if (match) {
        done(
          parseInt(match[1]) * 3600 +
          parseInt(match[2]) * 60 +
          parseInt(match[3]) +
          parseInt(match[4]) / 100,
        )
      } else {
        done(0)
      }
    })
    proc.on('error', () => done(0))
    const timer = setTimeout(() => { try { proc.kill() } catch { /* ok */ } done(0) }, 10_000)
  })
}

/**
 * Quick file-readiness probe. Returns `{ ok, durationSec }`.
 *
 * Used to detect when an in-flight/just-finalized recording is actually playable
 * (moov atom present, demuxable). HTML <video> tags will silently show 0:00 for
 * a webm/mp4 without proper metadata, so we use ffmpeg's ability to read the
 * Duration line as a stand-in for "the file is finalized".
 *
 * Heuristic for "ok":
 *   - ffmpeg can parse a Duration line, AND
 *   - duration >= minDurationSec (default 0.5s) — guards against partial moov
 *     writes where ffmpeg sees the header but no real content yet.
 */
export async function probeReadable(
  filePath: string,
  minDurationSec = 0.5,
): Promise<{ ok: boolean; durationSec: number }> {
  const dur = await probeDuration(filePath)
  return { ok: dur >= minDurationSec, durationSec: dur }
}

/**
 * Polls `probeReadable` until the file is playable or the timeout expires.
 * Returns the final duration (0 if never became ready).
 *
 * Used as a backstop after `waitForDone` timeouts: the ffmpeg/remux process
 * may still be writing the moov atom in the background, so we give it more
 * time before declaring the recording broken.
 */
export async function waitUntilReadable(
  filePath: string,
  opts: { timeoutMs?: number; intervalMs?: number; minDurationSec?: number } = {},
): Promise<number> {
  const timeoutMs = opts.timeoutMs ?? 60_000
  const intervalMs = opts.intervalMs ?? 2_000
  const minDurationSec = opts.minDurationSec ?? 0.5
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(filePath)) {
      const { ok, durationSec } = await probeReadable(filePath, minDurationSec)
      if (ok) return durationSec
    }
    await new Promise<void>((r) => setTimeout(r, intervalMs))
  }
  return 0
}

export async function generateThumbnailForRecording(
  recordingId: string,
  filePath: string,
): Promise<string | null> {
  if (!existsSync(filePath)) {
    console.warn('[recorder] Thumbnail skipped — file not found:', filePath)
    return null
  }
  const thumbDir = join(app.getPath('userData'), 'thumbnails')
  if (!existsSync(thumbDir)) mkdirSync(thumbDir, { recursive: true })
  const thumbPath = join(thumbDir, `${recordingId}.thumb.jpg`)

  const duration = await probeDuration(filePath)
  const offset = duration > 0
    ? Math.min(120, Math.max(1, duration * 0.1))
    : 5

  const result = await generateThumbnail(filePath, thumbPath, offset)
  if (result) {
    try {
      const prisma = getPrisma()
      await prisma.$executeRawUnsafe(
        `UPDATE "Recording" SET "thumbnailPath" = ? WHERE "id" = ?`,
        result,
        recordingId,
      )
    } catch (err) {
      console.warn('[recorder] Failed to persist thumbnail path:', err)
    }
  }
  return result
}

// ── Clip creation ─────────────────────────────────────────────────────────────

export interface ClipOptions {
  recordingId: string
  filePath: string
  title?: string
  startMs: number
  endMs: number
  linkedNoteText?: string
  outputDir: string
}

/** The audio codec of a video file (`opus`, `aac`…), null when unknown or no audio. Never throws. */
export function probeAudioCodec(filePath: string): Promise<string | null> {
  if (!ffmpegBinPath() || !existsSync(filePath)) return Promise.resolve(null)
  return new Promise((resolve) => {
    let resolved = false
    const done = (val: string | null) => { if (!resolved) { resolved = true; clearTimeout(timer); resolve(val) } }
    const proc = trackChild(spawn(ffmpegBinPath()!, ['-hide_banner', '-i', filePath], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }), 'ffmpeg')
    let output = ''
    proc.stderr?.on('data', (d: Buffer) => { output += d.toString() })
    proc.on('exit', () => done(parseAudioCodec(output)))
    proc.on('error', () => done(null))
    const timer = setTimeout(() => { try { proc.kill() } catch { /* ok */ } done(null) }, 10_000)
  })
}

/**
 * Run ffmpeg with the given args and resolve with the exit code (or
 * `null` on spawn failure). Captures stderr into a circular buffer so
 * callers can log it on failure without keeping the whole stream in
 * memory for long clips.
 */
function runFfmpeg(args: string[], timeoutMs = 120_000): Promise<{ code: number | null; stderrTail: string }> {
  return new Promise((resolve) => {
    if (!ffmpegBinPath()) { resolve({ code: null, stderrTail: 'ffmpeg binary not found' }); return }
    const proc = trackChild(spawn(ffmpegBinPath()!, args, { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }), 'ffmpeg')
    let stderrTail = ''
    proc.stderr?.on('data', (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4096)
    })
    const killer = setTimeout(() => {
      try { proc.kill('SIGKILL') } catch { /* ok */ }
      resolve({ code: null, stderrTail: 'timeout' })
    }, timeoutMs)
    proc.on('exit', (code) => { clearTimeout(killer); resolve({ code, stderrTail }) })
    proc.on('error', () => { clearTimeout(killer); resolve({ code: null, stderrTail: 'spawn error' }) })
  })
}

export async function createClip(options: ClipOptions): Promise<string | null> {
  if (!ffmpegExists()) return null
  if (!existsSync(options.filePath)) return null
  if (
    !Number.isFinite(options.startMs) || !Number.isFinite(options.endMs) ||
    options.startMs < 0 || options.endMs <= options.startMs
  ) return null

  const clipId = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  if (!existsSync(options.outputDir)) mkdirSync(options.outputDir, { recursive: true })

  const outputPath = join(options.outputDir, `${clipId}.mp4`)
  const startSecs = options.startMs / 1000
  const endSecs = options.endMs / 1000

  // Fast path — `-c copy` rewraps without re-encoding. Cheap (a few
  // hundred ms even for long clips) but the cut snaps to the nearest
  // keyframe, which can produce a slightly different start time or, in
  // pathological cases (e.g. open-GOP captures), fail outright.
  // Recordings finalised since 29/11/2026 keep their Opus audio (remuxCore.ts): a clip, which leaves Ascend, gets AAC.
  const audioArgs = clipAudioArgs(await probeAudioCodec(options.filePath))
  const cutStarted = Date.now()
  const copyAttempt = await runFfmpeg([
    '-ss', String(startSecs),
    '-to', String(endSecs),
    '-i', options.filePath,
    '-c:v', 'copy',
    ...audioArgs,
    '-movflags', '+faststart',
    '-avoid_negative_ts', 'make_zero',
    '-y',
    outputPath,
  ], clipFfmpegTimeoutMs(options.endMs - options.startMs, false))
  if (copyAttempt.code === 0 && existsSync(outputPath) && getFileSize(outputPath) > 0) {
    youtubeLog(`clip cut: copied in ${secs(Date.now() - cutStarted)} s, ${secs(options.endMs - options.startMs)} s of video, ${mb(getFileSize(outputPath))} MB`)
    return outputPath
  }
  // The copy attempt left a junk file behind (zero-byte or invalid).
  try { if (existsSync(outputPath)) unlinkSync(outputPath) } catch { /* ignore */ }
  console.warn('[createClip] -c copy failed (code=%s), falling back to re-encode:', copyAttempt.code, copyAttempt.stderrTail.slice(-300))

  // Fallback — re-encode with libx264. Slower but frame-accurate.
  // 03/12/2026 (a 13 s clip took over 3 minutes): `-ss` BEFORE `-i`. After `-i`, ffmpeg decoded the whole game up
  // to the clip's start (minutes for a clip late in a game). Before `-i` while re-encoding, ffmpeg jumps to the
  // keyframe before the start and drops the frames up to it (accurate_seek, on by default): the same exact frame,
  // in seconds. `-t` (a duration) because `-to` would then count from the jump.
  const reStarted = Date.now()
  const reAttempt = await runFfmpeg([
    '-ss', String(startSecs),
    '-i', options.filePath,
    '-t', String(endSecs - startSecs),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    '-c:a', 'aac', '-b:a', '160k',
    '-movflags', '+faststart',
    '-y',
    outputPath,
  ], clipFfmpegTimeoutMs(options.endMs - options.startMs, true))
  if (reAttempt.code === 0 && existsSync(outputPath) && getFileSize(outputPath) > 0) {
    youtubeLog(`clip cut: copy failed (code ${copyAttempt.code}), re-encoded in ${secs(Date.now() - reStarted)} s, ${mb(getFileSize(outputPath))} MB`)
    return outputPath
  }
  youtubeLog(`clip cut: failed (copy code ${copyAttempt.code}, re-encode code ${reAttempt.code})`)
  console.warn('[createClip] re-encode fallback failed too (code=%s):', reAttempt.code, reAttempt.stderrTail.slice(-300))
  try { if (existsSync(outputPath)) unlinkSync(outputPath) } catch { /* ignore */ }
  return null
}

/** The recordings folder (custom path, else userData/recordings), created if missing. */
export function ensureRecordingsDir(customPath?: string | null): string {
  const dir = customPath && customPath.trim()
    ? customPath.trim()
    : join(app.getPath('userData'), 'recordings')
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  return dir
}

export function getFileSize(filePath: string): number {
  try {
    return statSync(filePath).size
  } catch {
    return 0
  }
}
