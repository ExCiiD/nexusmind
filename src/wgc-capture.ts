/**
 * Hidden-window capture renderer for Ascend recording.
 *
 * Pipeline (Phase 2 — video + audio via WGC/Chromium APIs):
 *  1. Receive `wgc:start` IPC from the main process with capture settings.
 *  2. Open a video MediaStream with `chromeMediaSource: 'desktop'` targeting
 *     the League of Legends window HWND. WGC is presentation-mode agnostic.
 *  3. Open a *desktop-loopback* audio MediaStream by doing a second
 *     `getUserMedia` with `chromeMediaSource: 'desktop'` on a screen source.
 *     Chromium requires a matching video track in that call, so we request a
 *     minimal 1-fps screen track and discard it immediately. Only the audio
 *     track is kept.
 *  4. Open a microphone MediaStream via plain `getUserMedia({ audio: true })`.
 *  5. Mix desktop loopback + mic through a WebAudio graph into a single
 *     MediaStreamDestination (MediaRecorder can only encode one audio track).
 *  6. Wrap the combined stream with a MediaRecorder (H.264+Opus WebM
 *     preferred) and emit chunks every second.
 *  7. Ship each chunk to the main process via `wgc:chunk`. Disk IO stays in
 *     main.
 *  8. On `wgc:stop`, flush final chunks, stop all tracks, close the audio
 *     context, and signal `wgc:stopped`.
 *
 * This renderer never touches the filesystem directly — disk IO lives in
 * main. It also never holds references to business data.
 */

import { createFrameRelay } from './lib/frameRelayCore'

type StartPayload = {
  recordFps: number
  targetHeight: number
  bitrateKbps: number
  sourceId: string
  mainWindowId: number
}

type WgcAPI = {
  listScreenSources: () => Promise<Array<{ id: string; name: string; display_id?: string }>>
  onStart: (cb: (payload: StartPayload) => void) => () => void
  onStop: (cb: () => void) => () => void
  sendStarted: (info: {
    mimeType: string
    width: number
    height: number
    audioTracks: number
    audioDesktop: boolean
    audioMic: boolean
  }) => void
  sendStopped: (reason?: string) => void
  sendError: (message: string) => void
  sendChunk: (chunk: ArrayBuffer, isLast: boolean) => void
  /** 29/11/2026: the game window to capture now (a new one after it was recreated), or null. */
  pickSource?: () => Promise<string | null>
  /** 29/11/2026: a line for <userData>/logs/recording.log. */
  sendLog?: (message: string) => void
}

declare global {
  interface Window {
    wgcAPI: WgcAPI
  }
}

const statusEl = document.getElementById('status') as HTMLDivElement

function setStatus(text: string) {
  if (statusEl) statusEl.textContent = text
  console.log('[wgc-capture]', text)
}

function pickMimeType(): string {
  const candidates = [
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=h264',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp8',
    'video/webm',
  ]
  for (const mt of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mt)) {
      return mt
    }
  }
  return 'video/webm'
}

// ─── Individual capture helpers ──────────────────────────────────────────────

async function openVideoStream(payload: StartPayload): Promise<MediaStream> {
  const constraints: MediaStreamConstraints = {
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: payload.sourceId,
        maxFrameRate: payload.recordFps,
        ...(payload.targetHeight > 0
          ? { maxHeight: payload.targetHeight, maxWidth: Math.round((payload.targetHeight * 16) / 9) }
          : {}),
      },
    } as unknown as MediaTrackConstraints,
  }
  return navigator.mediaDevices.getUserMedia(constraints)
}

/**
 * Opens a desktop-audio-only track. Chromium's `chromeMediaSource: 'desktop'`
 * audio only works when paired with a matching desktop video track, so we
 * grab a throw-away 1-fps screen video and stop it as soon as the audio
 * track is available.
 */
async function openDesktopAudioStream(): Promise<MediaStream | null> {
  let screenId: string | undefined
  try {
    const screens = await window.wgcAPI.listScreenSources()
    screenId = screens[0]?.id
  } catch (err) {
    console.warn('[wgc-capture] listScreenSources failed:', (err as Error).message)
    return null
  }
  if (!screenId) {
    console.warn('[wgc-capture] no screen source available for desktop audio loopback')
    return null
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: screenId,
        },
      } as unknown as MediaTrackConstraints,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: screenId,
          maxFrameRate: 1,
          maxWidth: 64,
          maxHeight: 64,
        },
      } as unknown as MediaTrackConstraints,
    })
    // Stop and remove the throw-away video track — only audio is needed.
    stream.getVideoTracks().forEach((t) => {
      t.stop()
      stream.removeTrack(t)
    })
    if (stream.getAudioTracks().length === 0) {
      console.warn('[wgc-capture] desktop audio stream has no audio tracks')
      return null
    }
    return stream
  } catch (err) {
    console.warn('[wgc-capture] desktop audio capture failed:', (err as Error).message)
    return null
  }
}

async function openMicStream(): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
  } catch (err) {
    console.warn('[wgc-capture] mic capture failed:', (err as Error).message)
    return null
  }
}

// ─── Audio mixing ────────────────────────────────────────────────────────────

type AudioMix = {
  track: MediaStreamTrack
  context: AudioContext
  sources: MediaStream[]
} | null

function mixAudioTracks(streams: MediaStream[]): AudioMix {
  const nonEmpty = streams.filter((s) => s.getAudioTracks().length > 0)
  if (nonEmpty.length === 0) return null

  const context = new AudioContext()
  const destination = context.createMediaStreamDestination()
  for (const stream of nonEmpty) {
    const audioOnly = new MediaStream(stream.getAudioTracks())
    context.createMediaStreamSource(audioOnly).connect(destination)
  }
  const track = destination.stream.getAudioTracks()[0]
  if (!track) {
    try { context.close() } catch { /* ignore */ }
    return null
  }
  return { track, context, sources: nonEmpty }
}

// ─── Lifecycle state ─────────────────────────────────────────────────────────

let videoStream: MediaStream | null = null
let desktopAudioStream: MediaStream | null = null
let micStream: MediaStream | null = null
let audioMix: AudioMix = null
let combinedStream: MediaStream | null = null
let recorder: MediaRecorder | null = null
/** The main process asked for the stop (wgc:stop): anything else is an interruption it resumes from. */
let stopRequested = false

// ─── Black-frame relay (29/11/2026) ──────────────────────────────────────────
// « mets juste en écran noir quand j'alt tab mais n'arrête pas le record »: MediaRecorder records a generated track fed
// by the window capture; when the window gives no frame (alt-tab, minimised, surface lost, window recreated) black
// frames fill in, and a new game window is attached when the old one is gone. See src/lib/frameRelayCore.ts.

/* Chromium's insertable streams (shipped in window context in Electron's Chromium; not in the TS DOM lib yet). */
declare const MediaStreamTrackProcessor: { new (init: { track: MediaStreamTrack }): { readable: ReadableStream<VideoFrame> } } | undefined
declare const MediaStreamTrackGenerator: { new (init: { kind: 'video' }): MediaStreamTrack & { writable: WritableStream<VideoFrame> } } | undefined

// No window frame for this long = not capturable (a game renders far faster; a hitch must not flash black).
const STALL_MS = 500
const REATTACH_EVERY_MS = 1_000

type Relay = {
  track: MediaStreamTrack
  attach: (sourceTrack: MediaStreamTrack) => void
  stop: () => void
}
let relay: Relay | null = null

function relaySupported(): boolean {
  return typeof MediaStreamTrackProcessor !== 'undefined' && typeof MediaStreamTrackGenerator !== 'undefined' && typeof VideoFrame !== 'undefined'
}

function startRelay(payload: StartPayload, firstTrack: MediaStreamTrack, width: number, height: number): Relay {
  const generator = new MediaStreamTrackGenerator!({ kind: 'video' })
  const writer = generator.writable.getWriter()
  // Writes in order; a frame that cannot be written is closed.
  let queue: Promise<void> = Promise.resolve()
  const write = (frame: VideoFrame) => {
    queue = queue.then(() => writer.write(frame)).catch(() => { try { frame.close() } catch { /* closed */ } })
  }
  let blackCanvas: OffscreenCanvas | null = null
  const core = createFrameRelay<VideoFrame>({
    now: () => performance.now(),
    write,
    restamp: (src, timestamp) => new VideoFrame(src, { timestamp }),
    black: (w, h, timestamp) => {
      if (!blackCanvas || blackCanvas.width !== w || blackCanvas.height !== h) {
        blackCanvas = new OffscreenCanvas(w, h)
        const ctx = blackCanvas.getContext('2d')
        if (ctx) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h) }
      }
      return new VideoFrame(blackCanvas, { timestamp })
    },
    close: (f) => { try { f.close() } catch { /* closed */ } },
    onBlackStart: () => window.wgcAPI.sendLog?.('window gives no frames (alt-tab, minimised or lost) — black frames'),
    onBlackEnd: (ms) => window.wgcAPI.sendLog?.(`window frames back after ${(ms / 1000).toFixed(1)} s of black`),
  }, { fps: payload.recordFps, stallMs: STALL_MS, width, height })

  let source: MediaStreamTrack | null = null
  let reader: ReadableStreamDefaultReader<VideoFrame> | null = null
  let stopped = false
  let reattaching = false

  const attach = (track: MediaStreamTrack) => {
    try { reader?.cancel().catch(() => {}) } catch { /* gone */ }
    try { if (source && source !== track) source.stop() } catch { /* gone */ }
    source = track
    track.addEventListener('ended', () => {
      if (source !== track) return
      source = null
      window.wgcAPI.sendLog?.('captured window gone — black frames until the game window is found again')
    })
    const r = new MediaStreamTrackProcessor!({ track }).readable.getReader()
    reader = r
    void (async () => {
      for (;;) {
        let res: ReadableStreamReadResult<VideoFrame>
        try { res = await r.read() } catch { break }
        if (res.done || stopped) { if (res.value) res.value.close(); break }
        core.onFrame(res.value)
      }
    })()
  }
  attach(firstTrack)

  const tick = setInterval(() => { if (!stopped) core.tick() }, 1000 / Math.max(1, payload.recordFps))
  // The window is gone: look for the game window again (it is recreated on some fullscreen switches).
  const reattach = setInterval(async () => {
    if (stopped || source || reattaching || !window.wgcAPI.pickSource) return
    reattaching = true
    try {
      const id = await window.wgcAPI.pickSource()
      if (id && !stopped && !source) {
        const stream = await openVideoStream({ ...payload, sourceId: id })
        const track = stream.getVideoTracks()[0]
        if (track && !stopped) {
          attach(track)
          window.wgcAPI.sendLog?.(`game window attached again (${id})`)
        } else stream.getTracks().forEach((t) => t.stop())
      }
    } catch (err) {
      window.wgcAPI.sendLog?.(`re-attach failed: ${(err as Error).message}`)
    } finally {
      reattaching = false
    }
  }, REATTACH_EVERY_MS)

  return {
    track: generator,
    attach,
    stop: () => {
      if (stopped) return
      stopped = true
      clearInterval(tick)
      clearInterval(reattach)
      try { reader?.cancel().catch(() => {}) } catch { /* gone */ }
      try { source?.stop() } catch { /* gone */ }
      const s = core.stats()
      window.wgcAPI.sendLog?.(`relay stopped: ${s.frames} window frames, ${s.blacks} black frames`)
      void queue.then(() => writer.close()).catch(() => {}).finally(() => { try { generator.stop() } catch { /* gone */ } })
    },
  }
}

function releaseAll() {
  try { recorder = null } catch { /* ignore */ }
  try { relay?.stop() } catch { /* ignore */ }
  relay = null
  try {
    if (audioMix) {
      audioMix.context.close().catch(() => { /* ignore */ })
      audioMix = null
    }
  } catch { /* ignore */ }
  for (const s of [videoStream, desktopAudioStream, micStream, combinedStream]) {
    if (!s) continue
    try { s.getTracks().forEach((t) => t.stop()) } catch { /* ignore */ }
  }
  videoStream = null
  desktopAudioStream = null
  micStream = null
  combinedStream = null
}

// ─── Main flow ───────────────────────────────────────────────────────────────

async function startCapture(payload: StartPayload) {
  try {
    setStatus(`Starting WGC capture — source=${payload.sourceId} fps=${payload.recordFps}`)

    videoStream = await openVideoStream(payload)
    const videoTrack = videoStream.getVideoTracks()[0]
    const settings = videoTrack?.getSettings() ?? {}
    const width = Number(settings.width ?? 0)
    const height = Number(settings.height ?? 0)
    setStatus(`Video track opened — ${width}x${height}`)

    // Audio is best-effort: if loopback or mic fails the capture still runs.
    ;[desktopAudioStream, micStream] = await Promise.all([
      openDesktopAudioStream(),
      openMicStream(),
    ])

    const audioInputs: MediaStream[] = []
    if (desktopAudioStream) audioInputs.push(desktopAudioStream)
    if (micStream) audioInputs.push(micStream)
    audioMix = mixAudioTracks(audioInputs)

    // 29/11/2026: the recorded video is the black-frame relay when Chromium has it (always in Electron 45), else the
    // window capture itself (then a lost window ends the capture and wgcRecorder.ts resumes in a new segment).
    let recordedVideo = videoTrack
    if (videoTrack && relaySupported()) {
      relay = startRelay(payload, videoTrack, width, height)
      recordedVideo = relay.track
      window.wgcAPI.sendLog?.('recording through the black-frame relay')
    } else {
      window.wgcAPI.sendLog?.('black-frame relay unavailable — direct capture')
    }
    const combined = new MediaStream([recordedVideo])
    if (audioMix) combined.addTrack(audioMix.track)
    combinedStream = combined

    const audioDescriptor = `desktop=${Boolean(desktopAudioStream)} mic=${Boolean(micStream)}`
    setStatus(`Combined stream ready — video=1 audio=${combined.getAudioTracks().length} (${audioDescriptor})`)

    const mimeType = pickMimeType()
    const mr = new MediaRecorder(combined, {
      mimeType,
      videoBitsPerSecond: payload.bitrateKbps * 1000,
      audioBitsPerSecond: 128_000,
    })
    recorder = mr

    // 29/11/2026: chunks are sent in order and the stop is reported only after the last one, so a recording resumed
    // in a new segment (wgcRecorder.ts) never gets the previous segment's tail at its head.
    let sending: Promise<void> = Promise.resolve()
    let stopReason = 'unexpected'
    stopRequested = false
    mr.addEventListener('dataavailable', (event) => {
      if (!event.data || event.data.size === 0) return
      const data = event.data
      sending = sending.then(async () => {
        try {
          const buf = await data.arrayBuffer()
          window.wgcAPI.sendChunk(buf, mr.state === 'inactive')
        } catch (err) {
          window.wgcAPI.sendError(`dataavailable read error: ${(err as Error).message}`)
        }
      })
    })

    mr.addEventListener('error', (event) => {
      const err = (event as unknown as { error?: Error }).error
      stopReason = `recorder-error: ${err?.message ?? 'unknown'}`
      window.wgcAPI.sendError(`MediaRecorder error: ${err?.message ?? 'unknown'}`)
    })

    // Direct capture only (no relay): the captured window went away, MediaRecorder would go on with a frozen picture.
    // Stop: the main process starts a new segment on the game window found again. With the relay, black frames fill in
    // and the relay attaches the new window itself: the recording goes on.
    if (!relay) {
      videoTrack?.addEventListener('ended', () => {
        stopReason = 'video-track-ended'
        if (mr.state !== 'inactive') mr.stop()
      })
    }

    mr.addEventListener('stop', () => {
      if (stopRequested) stopReason = 'requested'
      setStatus(`MediaRecorder stopped (${stopReason})`)
      // Not asked for: this capture's streams go now (a requested stop releases them in stopCapture).
      if (stopReason !== 'requested' && recorder === mr) releaseAll()
      void sending.then(() => window.wgcAPI.sendStopped(stopReason))
    })

    mr.start(1000)
    window.wgcAPI.sendStarted({
      mimeType,
      width,
      height,
      audioTracks: combined.getAudioTracks().length,
      audioDesktop: Boolean(desktopAudioStream),
      audioMic: Boolean(micStream),
    })
    setStatus(`Recording → mimeType=${mimeType} bitrate=${payload.bitrateKbps}kbps audio=${audioDescriptor}`)
  } catch (err) {
    const message = (err as Error).message
    setStatus(`startCapture failed: ${message}`)
    releaseAll()
    window.wgcAPI.sendError(`startCapture failed: ${message}`)
  }
}

function stopCapture() {
  stopRequested = true
  try {
    if (recorder && recorder.state !== 'inactive') {
      // Triggers a final `dataavailable` with any buffered bytes before `stop`.
      recorder.stop()
    }
  } catch (err) {
    window.wgcAPI.sendError(`stopCapture error: ${(err as Error).message}`)
  }
  releaseAll()
}

window.wgcAPI.onStart((payload) => {
  void startCapture(payload)
})
window.wgcAPI.onStop(() => {
  stopCapture()
})

setStatus('WGC capture renderer ready, waiting for start signal')
