import { app, BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron'
import { spawn } from 'child_process'
import { appendFile, createWriteStream, mkdirSync, renameSync, statSync, unlinkSync, writeFileSync, WriteStream } from 'fs'
import { join } from 'path'
import { ensureRecordingsDir, getFfmpegBinaryPath, getFileSize, QUALITY_HEIGHT, type RecordingSettings } from './recorder'
import { concatArgs, concatListText, remuxArgs, type RecordingSegment, type RemuxMode } from './remuxCore'
import { trackChild } from './busyWork'
import { DEFAULT_MIC_PROCESSING } from '../../src/lib/micProcessingPref'

/**
 * 10/12: the mic part of the capture window's start message. The WGC capture used to open the default mic whatever
 * the settings said (switch off and chosen device ignored); it now gets the switch, the device name and the
 * « Traitement du micro » setting (gate + compressor, src/wgc-capture.ts).
 */
function micPayload(settings: RecordingSettings) {
  return {
    micEnabled: settings.audioMicEnabled ?? true,
    micDeviceName: settings.audioMicDevice ?? null,
    micProcessing: settings.micProcessing ?? DEFAULT_MIC_PROCESSING,
    // 10/12 (team replay review): the PC's sound left out when the coach chose « Micro seul ».
    desktopAudio: settings.captureDesktopAudio !== false,
  }
}

/**
 * 29/11/2026: the recorder's events also go to `<userData>/logs/recording.log` (the main console is not kept): the 0:08
 * recordings could only be diagnosed from file timestamps. Small lines, rotated at 1 MB. Never throws.
 */
let recLogFile: string | null = null
export function recLog(message: string): void {
  try {
    if (!recLogFile) {
      const dir = join(app.getPath('userData'), 'logs')
      mkdirSync(dir, { recursive: true })
      recLogFile = join(dir, 'recording.log')
    }
    try { if (statSync(recLogFile).size > 1_000_000) renameSync(recLogFile, recLogFile + '.1') } catch { /* no file yet */ }
    appendFile(recLogFile, `${new Date().toISOString()} ${message}\n`, () => { /* best effort */ })
  } catch { /* logging never breaks a recording */ }
}

/** How many times a capture that stopped on its own is started again, and the wait between tries. */
const RESUME_TRIES = 6
const RESUME_GAP_MS = 2_000

const ENCODER_BITRATE_KBPS: Record<string, number> = {
  source: 12000,
  '1440p': 10000,
  '1080p': 6000,
  // Health check 28/11/2026, measured on a real mid-game minute re-encoded as H.264 Baseline: 3 Mb/s halves the
  // file (SSIM 0.946 against the 6 Mb/s source, 0.949 at 4 Mb/s); HUD numbers, minimap icons and health bars stay
  // readable, only fast teamfight effects get slightly softer.
  '1080p-eco': 3000,
  '720p': 3500,
}

/**
 * WgcRecorder — video capture via Windows Graphics Capture (WGC).
 *
 * Architecture:
 *   main process (this class)
 *     └── owns a hidden BrowserWindow (capture renderer)
 *         └── uses `desktopCapturer` + `getUserMedia` + `MediaRecorder`
 *         └── streams WebM chunks back through IPC
 *
 * Why WGC over ddagrab:
 *   ddagrab (DXGI Desktop Duplication) loses its duplication handle whenever
 *   the capture target changes presentation mode (FSE flip-model transitions
 *   are frequent during a League of Legends match). There is no recovery path
 *   in `ddagrab.c` — the filter returns `AVERROR_EXTERNAL` on ACCESS_LOST and
 *   is effectively dead for the rest of the session. WGC uses a different API
 *   (`Windows.Graphics.Capture`) that is stateless vs. the target's swap chain
 *   and is explicitly designed to handle presentation-mode flips.
 *
 * Phase 1 scope: video only. Audio (mic + desktop) arrives in Phase 2.
 */
export class WgcRecorder {
  private captureWindow: BrowserWindow | null = null
  private writeStream: WriteStream | null = null
  private currentFilePath: string | null = null
  private lastOutputPath: string | null = null
  private pendingRecording: string | null = null

  private isRecording = false
  private isStopping = false
  private startedAt = 0
  private lastSettings: RecordingSettings = {}

  private donePromise: Promise<void> | null = null
  private doneResolve: (() => void) | null = null

  private rendererReadyResolver: (() => void) | null = null
  private rendererReadyPromise: Promise<void> | null = null

  private ipcBound = false

  /** 29/11/2026: the files of this recording, one more each time the capture had to be started again. */
  private segments: RecordingSegment[] = []
  /** A capture is running in the renderer for the current segment. */
  private segmentActive = false
  /** Settles when the renderer reports the capture started (true) or failed to start (false). */
  private segmentStartResolver: ((ok: boolean) => void) | null = null
  private resuming = false
  private lastSourceName = ''

  getRecordingsDir(customPath?: string | null): string {
    return ensureRecordingsDir(customPath)
  }

  /**
   * Wire IPC handlers exactly once per app lifetime. We cannot register them
   * lazily inside `startRecording` because a second recording session would
   * throw `Attempted to register a second handler`.
   */
  private bindIpcOnce() {
    if (this.ipcBound) return
    this.ipcBound = true

    ipcMain.handle('wgc:list-screen-sources', async () => {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      return sources.map((s) => ({ id: s.id, name: s.name, display_id: s.display_id }))
    })

    ipcMain.on(
      'wgc:started',
      (
        _event,
        info: {
          mimeType: string
          width: number
          height: number
          audioTracks?: number
          audioDesktop?: boolean
          audioMic?: boolean
        },
      ) => {
        const audioTracks = info.audioTracks ?? 0
        const audioInfo = `audioTracks=${audioTracks} desktop=${info.audioDesktop ?? false} mic=${info.audioMic ?? false}`
        console.log(
          `[wgcRecorder] capture renderer signalled started — ${info.width}x${info.height} mimeType=${info.mimeType} ${audioInfo}`,
        )
        if (audioTracks === 0) {
          console.warn('[wgcRecorder] no audio tracks in combined stream — VOD will be silent')
        }
        recLog(`capture started ${info.width}x${info.height} ${info.mimeType} ${audioInfo}`)
        this.segmentActive = true
        this.segmentStartResolver?.(true)
        this.segmentStartResolver = null
        this.rendererReadyResolver?.()
      },
    )

    ipcMain.on('wgc:chunk', (_event, chunk: ArrayBuffer, _isLast: boolean) => {
      if (!this.writeStream || !this.currentFilePath) return
      this.writeStream.write(Buffer.from(chunk))
    })

    ipcMain.on('wgc:stopped', (_event, reason?: string) => {
      console.log(`[wgcRecorder] capture renderer signalled stopped${reason ? ` (${reason})` : ''}`)
      this.segmentActive = false
      // 29/11/2026 (0:08 videos): a stop nobody asked for (the encoder failed, the game window was recreated on an
      // alt-tab or a fullscreen switch…) used to end the recording for good while the game went on. The capture now
      // starts again in a new segment; the segments are joined when the game ends.
      if (this.isRecording && !this.isStopping) {
        recLog(`capture stopped on its own (${reason ?? 'unknown'}) after ${Math.round((Date.now() - this.startedAt) / 1000)} s — resuming`)
        void this.resumeCapture()
        return
      }
      recLog('capture stopped (requested)')
      this.finalizeStop()
    })

    // 29/11/2026: the black-frame relay (src/wgc-capture.ts) asks for the game window again after it was recreated.
    ipcMain.handle('wgc:pick-source', async () => {
      if (!this.isRecording) return null
      const chosen = await this.pickSource().catch(() => null)
      // Only the game window: never fall back to the whole screen in the middle of a game.
      // 10/12: a whole-display review capture asks for its display again.
      if (this.lastSettings.captureDisplayId) return chosen?.kind === 'screen' ? chosen.source.id : null
      return chosen?.kind === 'window' ? chosen.source.id : null
    })

    ipcMain.on('wgc:log', (_event, message: string) => {
      recLog(`capture: ${String(message).slice(0, 500)}`)
    })

    ipcMain.on('wgc:error', (_event, message: string) => {
      console.error(`[wgcRecorder] capture renderer error: ${message}`)
      recLog(`capture error: ${message}`)
      if (/startCapture failed/.test(message)) {
        this.segmentStartResolver?.(false)
        this.segmentStartResolver = null
      }
    })
  }

  private async ensureCaptureWindow(): Promise<BrowserWindow> {
    if (this.captureWindow && !this.captureWindow.isDestroyed()) return this.captureWindow

    const win = new BrowserWindow({
      show: false,
      width: 320,
      height: 240,
      frame: false,
      skipTaskbar: true,
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    })

    this.captureWindow = win

    if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
      await win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/wgc-capture.html`)
    } else {
      await win.loadFile(join(__dirname, '../renderer/wgc-capture.html'))
    }

    win.on('closed', () => {
      this.captureWindow = null
    })

    return win
  }

  /**
   * Starts a WGC recording. Resolves with the path of the destination `.webm`
   * file (Phase 1). Returns `null` if the capture renderer fails to start.
   */
  async startRecording(settings: RecordingSettings = {}): Promise<string | null> {
    // 29/11/2026: a start while the previous recording is still stopping used to get the OLD file back, and the new
    // game would not be recorded. Wait for that stop (and its remux) first, then record a new file.
    if (this.isRecording && this.isStopping) {
      console.warn('[wgcRecorder] start requested while the previous recording is stopping — waiting for it first')
      await this.waitForDone(15_000)
    }
    if (this.isRecording) return this.currentFilePath

    this.bindIpcOnce()
    this.lastSettings = settings
    this.isStopping = false
    this.pendingRecording = null

    const {
      recordingPath = null,
      recordQuality = 'source',
      recordFps = 30,
    } = settings

    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const filePath = join(this.getRecordingsDir(recordingPath), `lol_${ts}.webm`)

    const targetHeight = QUALITY_HEIGHT[recordQuality] ?? 0
    const bitrateKbps = ENCODER_BITRATE_KBPS[recordQuality] ?? 8000

    const chosen = await this.pickSource()
    if (!chosen) {
      console.error('[wgcRecorder] no capture source available — aborting recording')
      recLog('no capture source — recording aborted')
      return null
    }
    const { source: chosenSource, kind: sourceKind } = chosen
    console.log(`[wgcRecorder] Using WGC — source: ${chosenSource.name} (${chosenSource.id}) [kind=${sourceKind}]`)
    console.log(`[wgcRecorder] Settings — quality: ${recordQuality}, targetHeight: ${targetHeight || 'native'}, fps: ${recordFps}, bitrate: ${bitrateKbps}kbps`)
    recLog(`start → ${filePath} source="${chosenSource.name}" kind=${sourceKind} quality=${recordQuality} fps=${recordFps}`)

    const win = await this.ensureCaptureWindow()

    this.currentFilePath = filePath
    this.lastOutputPath = filePath
    this.writeStream = createWriteStream(filePath)
    this.isRecording = true
    this.startedAt = Date.now()
    this.segments = [{ path: filePath, startedAt: this.startedAt }]
    this.segmentActive = false
    this.resuming = false

    this.donePromise = new Promise<void>((resolve) => { this.doneResolve = resolve })
    this.rendererReadyPromise = new Promise<void>((resolve) => { this.rendererReadyResolver = resolve })

    win.webContents.send('wgc:start', {
      recordFps,
      targetHeight,
      bitrateKbps,
      sourceId: chosenSource.id,
      mainWindowId: win.webContents.id,
      ...micPayload(settings),
    })
    this.lastSourceName = chosenSource.name

    // Bound wait: if the renderer never signals started, we still return the
    // file path so the caller (index.ts) has something to reference in logs.
    await Promise.race([
      this.rendererReadyPromise,
      new Promise<void>((r) => setTimeout(r, 5_000)),
    ])

    console.log(`[wgcRecorder] Started → ${filePath}`)
    return filePath
  }

  /** The game window when there is one, else the primary screen (asked again at each segment: the window may be new). */
  private async pickSource(): Promise<{ source: Electron.DesktopCapturerSource; kind: 'window' | 'screen' } | null> {
    // Prefer capturing the League of Legends game window (HWND) via WGC rather
    // than the whole monitor. WGC's frame pool is tied to the target's swap
    // chain; when the target is a fullscreen-exclusive game, screen-level
    // capture sees the DWM compositor lose its backbuffer every time LoL flips
    // presentation mode (loading → in-game → result → client), producing
    // `ProcessFrame failed 0x80004005 E_FAIL` bursts and frame duplication in
    // the output. HWND-level capture attaches directly to LoL's swap chain and
    // survives those transitions (same technique OBS uses for "Window Capture
    // (WGC)" on FSE games).
    const primary = screen.getPrimaryDisplay()
    // 10/12 (team replay review): the whole display the coach chose, never the game window.
    const wanted = this.lastSettings.captureDisplayId
    if (wanted) {
      const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      const display = screens.find((s) => String(s.display_id) === String(wanted))
      return display ? { source: display, kind: 'screen' } : null
    }
    const [screenSources, windowSources] = await Promise.all([
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }),
      desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } }),
    ])

    // Window title is "League of Legends (TM) Client" during an active game.
    // We match on the leading "League of Legends" substring to also tolerate
    // lobby states and any Riot-side wording tweaks.
    // 29/11/2026: the game window first when the client window ("League of Legends") is listed too.
    const lolWindow = windowSources.find((s) => /^league of legends \(tm\) client/i.test(s.name))
      ?? windowSources.find((s) => /^league of legends/i.test(s.name))

    const primaryScreen =
      screenSources.find((s) => String(s.display_id) === String(primary.id)) ?? screenSources[0]

    const chosenSource = lolWindow ?? primaryScreen
    if (!chosenSource) return null
    return { source: chosenSource, kind: lolWindow ? 'window' : 'screen' }
  }

  /**
   * 29/11/2026: the capture stopped while the game goes on. The current segment file is closed and a new one starts,
   * with the game window picked again, up to RESUME_TRIES times RESUME_GAP_MS apart. A stop asked meanwhile ends it.
   */
  private async resumeCapture(): Promise<void> {
    if (this.resuming) return
    this.resuming = true
    try {
      const ws = this.writeStream
      this.writeStream = null
      if (ws) await new Promise<void>((r) => ws.end(() => r()))
      for (let attempt = 1; attempt <= RESUME_TRIES; attempt++) {
        if (!this.isRecording || this.isStopping) break
        // 01/12/2026: only the game window, never the whole screen (it filmed the desktop for ~2 s at a game's end).
        // 10/12: except a whole-display review capture, which resumes on its display.
        const picked = await this.pickSource().catch(() => null)
        const chosen = picked?.kind === (this.lastSettings.captureDisplayId ? 'screen' : 'window') ? picked : null
        const win = await this.ensureCaptureWindow().catch(() => null)
        if (chosen && win && this.isRecording && !this.isStopping) {
          const first = this.segments[0]?.path ?? this.currentFilePath ?? ''
          const path = first.replace(/\.webm$/i, `_part${this.segments.length + 1}.webm`)
          const startedAt = Date.now()
          this.writeStream = createWriteStream(path)
          this.segments.push({ path, startedAt })
          const started = new Promise<boolean>((r) => {
            this.segmentStartResolver = r
            setTimeout(() => r(false), 8_000)
          })
          const { recordQuality = 'source', recordFps = 30 } = this.lastSettings
          win.webContents.send('wgc:start', {
            recordFps,
            targetHeight: QUALITY_HEIGHT[recordQuality] ?? 0,
            bitrateKbps: ENCODER_BITRATE_KBPS[recordQuality] ?? 8000,
            sourceId: chosen.source.id,
            mainWindowId: win.webContents.id,
            ...micPayload(this.lastSettings),
          })
          if (await started) {
            recLog(`capture resumed (try ${attempt}) → ${path} source="${chosen.source.name}"${chosen.source.name !== this.lastSourceName ? ' (new source)' : ''}`)
            this.lastSourceName = chosen.source.name
            // A stop asked while this segment was starting: stop it now.
            if (this.isStopping) this.captureWindow?.webContents.send('wgc:stop')
            return
          }
          // This try wrote nothing: drop its empty segment.
          const failed = this.writeStream
          this.writeStream = null
          this.segments = this.segments.filter((x) => x.path !== path)
          if (failed) await new Promise<void>((r) => failed.end(() => r()))
          try { unlinkSync(path) } catch { /* nothing written */ }
          recLog(`capture resume try ${attempt} failed`)
        }
        await new Promise((r) => setTimeout(r, RESUME_GAP_MS))
      }
      recLog('capture could not be resumed — the recording ends here')
      if (this.isRecording && !this.segmentActive) this.finalizeStop()
    } finally {
      this.resuming = false
    }
  }

  /** 10/12 (team replay review): paused, the recording keeps its file; the paused time is left out of it. */
  private paused = false

  pauseRecording(): boolean {
    if (!this.isRecording || this.isStopping || this.paused || !this.segmentActive) return false
    this.captureWindow?.webContents.send('wgc:pause')
    this.paused = true
    recLog('pause')
    return true
  }

  resumeRecording(): boolean {
    if (!this.isRecording || this.isStopping || !this.paused) return false
    this.captureWindow?.webContents.send('wgc:resume')
    this.paused = false
    recLog('resume')
    return true
  }

  isPaused(): boolean { return this.isRecording && this.paused }

  stopRecording(): string | null {
    // A paused recorder stops as usual (MediaRecorder flushes from the paused state).
    this.paused = false
    this.isStopping = true

    if (!this.isRecording) {
      const path = this.currentFilePath ?? this.lastOutputPath
      if (path) this.pendingRecording = path
      return path
    }

    const path = this.currentFilePath
    this.pendingRecording = path
    recLog(`stop requested after ${Math.round((Date.now() - this.startedAt) / 1000)} s, ${this.segments.length} segment(s)`)

    // No capture running (it stopped on its own and is being resumed): nothing will confirm a stop, finalize now.
    if (!this.segmentActive && !this.resuming) {
      this.finalizeStop()
      return path
    }

    try {
      this.captureWindow?.webContents.send('wgc:stop')
    } catch (err) {
      console.warn('[wgcRecorder] failed to send stop signal to renderer:', (err as Error).message)
    }

    // Safety timer: if renderer never replies, force-finalize after 8s.
    setTimeout(() => {
      if (this.isRecording) {
        console.warn('[wgcRecorder] renderer did not confirm stop in 8s — force finalizing')
        this.finalizeStop()
      }
    }, 8_000)

    return path
  }

  private finalizeStop() {
    if (!this.isRecording) {
      this.doneResolve?.()
      return
    }
    this.isRecording = false

    const ws = this.writeStream
    this.writeStream = null
    const closed = ws ? new Promise<void>((r) => ws.end(() => r())) : Promise.resolve()
    if (ws || this.segments.length) {
      void closed.then(() => {
        const elapsed = Date.now() - this.startedAt
        const webmPath = this.currentFilePath
        const rawSize = this.segments.reduce((n, seg) => n + getFileSize(seg.path), 0)
        console.log(`[wgcRecorder] raw webm written → ${webmPath} (${rawSize} bytes, ${elapsed}ms, ${this.segments.length} segment(s))`)
        recLog(`finalize: ${this.segments.length} segment(s), ${rawSize} bytes, ${Math.round(elapsed / 1000)} s`)

        // MediaRecorder produces a "live" WebM stream without a Duration field,
        // without a SeekHead and without Cues. Players open it but report 0:00
        // and seeking is broken. Remux through ffmpeg (`-c copy`, no re-encode)
        // to MP4 with `-movflags +faststart` — this writes a real moov atom and
        // makes the output navigable + aligned with the existing Record Hub
        // (which expects `.mp4`). On success the original `.webm` is deleted.
        if (webmPath) {
          this.remuxToMp4(webmPath, elapsed, rawSize)
            .catch((err) => {
              console.warn(`[wgcRecorder] remux failed, keeping raw webm: ${(err as Error).message}`)
            })
            .finally(() => this.doneResolve?.())
        } else {
          this.doneResolve?.()
        }
      })
    } else {
      this.doneResolve?.()
    }
  }

  /**
   * Rewraps a MediaRecorder `.webm` (H.264 + Opus) in an `.mp4` with `-movflags +faststart`, no re-encode: the
   * video and (since 29/11/2026) the Opus audio are copied, ~3 s for a 30 min game instead of ~37 s when the audio was
   * re-encoded to AAC (measures in remuxCore.ts). When the copy fails, the AAC re-encode is tried once.
   *
   * On success:
   *   - `this.currentFilePath` and `this.lastOutputPath` are rewritten to the mp4 path
   *   - the original `.webm` is deleted
   *   - `this.pendingRecording` is updated (so `getPendingRecording()` returns mp4)
   */
  private async remuxToMp4(webmPath: string, recElapsedMs: number, rawBytes: number): Promise<void> {
    const bin = getFfmpegBinaryPath()
    if (!bin) {
      throw new Error('ffmpeg binary not available for remux')
    }
    const mp4Path = webmPath.replace(/\.webm$/i, '.mp4')
    const t0 = Date.now()

    const run = (mode: RemuxMode) => new Promise<void>((resolve, reject) => {
      const proc = trackChild(spawn(bin, argsFor(mode), { windowsHide: true }), 'ffmpeg remux')
      let stderr = ''
      proc.stderr.on('data', (d) => { stderr += d.toString() })
      proc.on('error', (err) => reject(err))
      proc.on('exit', (code) => {
        if (code === 0 && getFileSize(mp4Path) > 0) resolve()
        else reject(new Error(`ffmpeg remux (${mode}) exited with code ${code}: ${stderr.slice(-500)}`))
      })
    })

    // 29/11/2026: several segments (the capture was resumed) are joined, gaps kept (remuxCore.ts concatListText).
    const parts = this.segments.filter((seg) => getFileSize(seg.path) > 0)
    const listPath = webmPath.replace(/\.webm$/i, '.segments.txt')
    if (parts.length > 1) writeFileSync(listPath, concatListText(parts))
    const argsFor = (mode: RemuxMode) => (parts.length > 1 ? concatArgs(listPath, mp4Path, mode) : remuxArgs(parts[0]?.path ?? webmPath, mp4Path, mode))

    let mode: RemuxMode = 'copy-audio'
    try {
      await run(mode)
    } catch (err) {
      console.warn(`[wgcRecorder] audio copy remux failed, re-encoding the audio to AAC: ${(err as Error).message}`)
      recLog(`remux copy-audio failed: ${(err as Error).message.slice(0, 300)}`)
      mode = 'aac'
      await run(mode)
    }

    const mp4Size = getFileSize(mp4Path)
    for (const seg of this.segments) { try { unlinkSync(seg.path) } catch { /* ignore */ } }
    try { unlinkSync(webmPath) } catch { /* ignore */ }
    if (parts.length > 1) { try { unlinkSync(listPath) } catch { /* ignore */ } }
    recLog(`remuxed → ${mp4Path} (${mp4Size} bytes, ${mode}, ${parts.length} segment(s))`)

    this.currentFilePath = mp4Path
    this.lastOutputPath = mp4Path
    if (this.pendingRecording === webmPath) this.pendingRecording = mp4Path

    console.log(`[wgcRecorder] remuxed → ${mp4Path} (${mp4Size} bytes, ${mode}, remux ${Date.now() - t0}ms, rec ${recElapsedMs}ms, raw ${rawBytes} bytes)`)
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
      ffmpegAvailable: true,
    }
  }

  /**
   * Closes the hidden capture window. Safe to call during app shutdown.
   */
  dispose() {
    if (this.captureWindow && !this.captureWindow.isDestroyed()) {
      try { this.captureWindow.close() } catch { /* ignore */ }
    }
    this.captureWindow = null
  }
}

export const wgcRecorder = new WgcRecorder()
