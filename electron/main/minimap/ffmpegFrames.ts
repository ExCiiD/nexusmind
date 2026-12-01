/**
 * Frames out of a video through ffmpeg (bundled `ffmpeg-static`), as raw RGB, one per second, cropped. READ ONLY: the
 * video is only ever an input, output goes to a pipe. Used by the minimap reader (minimapReader.ts) and its validation
 * script.
 *
 * Cyber review 02/12 (docs/audits/CYBER_MINIMAP_02-12.md):
 *  - S1: every ffmpeg goes through `runProcess`, which kills it on a timeout (total, and without output) and records it;
 *    `killAllProcesses()` kills every one still alive at once (a stop, a game start, the app quitting), and the spawn /
 *    exit hooks let the main process track the PIDs (minimapReader.ts kills them itself if the worker does not);
 *  - F2: `-protocol_whitelist file`, the input as `file:<path>` and its format imposed (mp4 / webm / png), so a file
 *    dressed up as something else cannot make ffmpeg open other files or the network;
 *  - I1: an icon is one frame (`-frames:v 1`).
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { extname } from 'node:path'
import { setPriority, constants } from 'node:os'
import type { Rgb } from './minimapCore'
import { trackChild } from '../busyWork'

export const FFMPEG_LIMITS = {
  probeMs: 15_000,
  iconMs: 10_000,
  /** A frame read that produces nothing on stdout for this long is stuck. */
  stallMs: 60_000,
  /** A frame read lasts at most its video span ÷ 4 + 120 s (decoding runs many times faster than real time). */
  spanShare: 0.25,
  spanSlackMs: 120_000,
} as const

// ── Process registry ─────────────────────────────────────────────────────────────────────────────────────────────

const alive = new Set<ChildProcess>()
let hooks: { onSpawn?: (pid: number) => void; onExit?: (pid: number) => void } = {}

/** The worker reports each ffmpeg it starts and ends to the main process, which can then kill them itself. */
export function setProcessHooks(h: typeof hooks): void { hooks = h }

let blocked = false
/** After a stop: no new process starts (a read between two steps would otherwise start its next ffmpeg). */
export function blockProcesses(b: boolean): void { blocked = b }

/** Kills every ffmpeg this thread started that is still running (synchronous: the kill is sent before returning). */
export function killAllProcesses(): number {
  let n = 0
  for (const p of alive) { try { if (p.exitCode == null && p.kill('SIGKILL')) n++ } catch { /* already gone */ } }
  return n
}
export const runningProcesses = (): number => alive.size

export interface RunResult { code: number | null; killed: 'timeout' | 'stall' | 'stopped' | null; error: string | null }
export interface RunHandle { proc: ChildProcess; done: Promise<RunResult>; stop: () => void }
interface BlockedHandle { proc: null; done: Promise<RunResult>; stop: () => void }

/**
 * Starts a process with an overall timeout and a timeout without output; registers it until it ends. `stop()` kills it
 * at once. Never throws: a spawn failure resolves with `error`.
 */
export function runProcess(bin: string, args: string[], o: { timeoutMs: number; stallMs?: number; lowPriority?: boolean; stdout?: (d: Buffer) => void; stderr?: (d: Buffer) => void }): RunHandle | BlockedHandle {
  if (blocked) return { proc: null, done: Promise.resolve({ code: null, killed: 'stopped', error: null }), stop: () => undefined }
  const proc = trackChild(spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, shell: false }), 'minimap read')
  alive.add(proc)
  if (proc.pid) { hooks.onSpawn?.(proc.pid); if (o.lowPriority) { try { setPriority(proc.pid, constants.priority.PRIORITY_BELOW_NORMAL) } catch { /* not allowed: keep the default */ } } }
  let killed: RunResult['killed'] = null
  const kill = (why: NonNullable<RunResult['killed']>) => { if (proc.exitCode == null && !killed) { killed = why; try { proc.kill('SIGKILL') } catch { /* gone */ } } }
  const total = setTimeout(() => kill('timeout'), o.timeoutMs)
  let stall = o.stallMs ? setTimeout(() => kill('stall'), o.stallMs) : null
  const touch = () => { if (stall && o.stallMs) { clearTimeout(stall); stall = setTimeout(() => kill('stall'), o.stallMs) } }
  proc.stdout!.on('data', (d: Buffer) => { touch(); o.stdout?.(d) })
  proc.stderr!.on('data', (d: Buffer) => { o.stderr?.(d) })
  const done = new Promise<RunResult>((resolve) => {
    let settled = false
    const end = (r: RunResult) => {
      if (settled) return
      settled = true
      clearTimeout(total); if (stall) clearTimeout(stall)
      alive.delete(proc)
      if (proc.pid) hooks.onExit?.(proc.pid)
      resolve(r)
    }
    proc.on('close', (code) => end({ code, killed, error: null }))
    proc.on('error', (e) => end({ code: null, killed, error: e.message }))
  })
  return { proc, done, stop: () => kill('stopped') }
}

// ── F2: the input, locked to a local file of the expected format ────────────────────────────────────────────────────

/** ffmpeg input arguments for a local file: no protocol but `file`, the demuxer imposed by the extension. */
export function inputArgs(file: string): string[] {
  const ext = extname(file).toLowerCase()
  const format = ext === '.webm' || ext === '.mkv' ? 'webm' : ext === '.png' ? 'png_pipe' : 'mp4'
  return ['-protocol_whitelist', 'file', '-f', format, '-i', `file:${file}`]
}

// ── Frames ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface FrameJob {
  /** Resolves when ffmpeg ends; `stopped` when `stop()` ended it first. */
  done: Promise<{ frames: number; stopped: boolean; error: string | null }>
  stop: () => void
}

export interface FrameRequest {
  ffmpeg: string
  file: string
  fromSec: number
  durationSec?: number
  /** Crop in the frame normalised to `height` lines: x, y, size (square). */
  crop: { x: number; y: number; w: number; h: number }
  height: number
  fps?: number
  /** Hardware decoding when the machine offers it (`-hwaccel auto`); ffmpeg falls back to software by itself. */
  hwaccel?: boolean
  lowPriority?: boolean
  /** The span of video this read covers at most (seconds), for its timeout; the request's duration by default. */
  spanSec?: number
  onFrame: (frame: Rgb, index: number) => void | 'stop'
}

export function readFrames(req: FrameRequest): FrameJob {
  const { w, h } = req.crop
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin']
  if (req.hwaccel) args.push('-hwaccel', 'auto')
  args.push('-ss', String(Math.max(0, req.fromSec)))
  if (req.durationSec) args.push('-t', String(req.durationSec))
  args.push(...inputArgs(req.file), '-an', '-sn', '-vf', `fps=${req.fps ?? 1},scale=-2:${req.height},crop=${w}:${h}:${req.crop.x}:${req.crop.y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1')
  const span = req.spanSec ?? req.durationSec ?? 3600
  const size = w * h * 3
  let pending: Buffer = Buffer.alloc(0)
  let index = 0
  let stopped = false
  let err = ''
  let handle: { stop: () => void; done: Promise<RunResult> } | null = null
  const stop = () => { if (!stopped) { stopped = true; handle?.stop() } }
  handle = runProcess(req.ffmpeg, args, {
    timeoutMs: span * 1000 * FFMPEG_LIMITS.spanShare + FFMPEG_LIMITS.spanSlackMs, stallMs: FFMPEG_LIMITS.stallMs, lowPriority: req.lowPriority,
    stdout: (d) => {
      pending = pending.length ? Buffer.concat([pending, d]) : d
      while (pending.length >= size && !stopped) {
        const frame: Rgb = { w, h, data: new Uint8Array(pending.subarray(0, size)) }
        pending = pending.subarray(size)
        if (req.onFrame(frame, index++) === 'stop') stop()
      }
    },
    stderr: (d) => { if (err.length < 2000) err += d.toString() },
  })
  const done = handle.done.then((r) => ({
    frames: index, stopped: stopped || r.killed === 'stopped',
    error: r.killed === 'timeout' || r.killed === 'stall' ? `ffmpeg ${r.killed}` : r.error ?? (stopped || r.code === 0 ? null : err.trim() || `ffmpeg exit ${r.code}`),
  }))
  return { done, stop }
}

/** Width and height of the video and its duration (seconds; NaN when the container gives none, as WebM from the browser recorder), from ffmpeg's own banner. */
export async function probeVideo(ffmpeg: string, file: string): Promise<{ w: number; h: number; durationSec: number } | null> {
  let out = ''
  const r = await runProcess(ffmpeg, ['-hide_banner', '-nostdin', ...inputArgs(file)], { timeoutMs: FFMPEG_LIMITS.probeMs, stderr: (d) => { if (out.length < 20_000) out += d.toString() } }).done
  if (r.killed || r.error) return null
  const dur = out.match(/Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/)
  const size = out.match(/Video: .*?(\d{3,5})x(\d{3,5})/)
  if (!size) return null
  return { w: Number(size[1]), h: Number(size[2]), durationSec: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : NaN }
}

/** A still image (a champion icon) decoded and scaled to `size` × `size`, raw RGB (one frame only). */
export async function decodeIcon(ffmpeg: string, file: string, size: number): Promise<Rgb | null> {
  const chunks: Buffer[] = []
  let bytes = 0
  const r = await runProcess(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...inputArgs(file), '-frames:v', '1', '-vf', `scale=${size}:${size}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { timeoutMs: FFMPEG_LIMITS.iconMs, stdout: (d) => { bytes += d.length; if (bytes <= size * size * 3) chunks.push(d) } }).done
  if (r.killed || r.error) return null
  const b = Buffer.concat(chunks)
  return b.length === size * size * 3 ? { w: size, h: size, data: new Uint8Array(b) } : null
}

export type { ChildProcess }
