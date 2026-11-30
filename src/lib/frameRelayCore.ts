/**
 * 29/11/2026, user's rule for alt-tab: « mets juste en écran noir quand j'alt tab mais n'arrête pas le record ».
 *
 * The WGC capture renderer (src/wgc-capture.ts) no longer gives the window capture track to MediaRecorder directly. A
 * relay sits in between (MediaStreamTrackProcessor → this logic → MediaStreamTrackGenerator → MediaRecorder):
 *  - a frame of the game window is forwarded, paced at the recording fps, stamped with the wall clock;
 *  - when no frame came for `stallMs` (alt-tab or minimised game, lost surface, window gone and not found again yet),
 *    a black frame is written at each tick, at the same fps;
 *  - the capture of a new game window can be attached at any time (the window recreated): MediaRecorder never stops.
 * One continuous file whose length is the wall-clock time of the game: the markers stay aligned.
 *
 * Measured in Electron 45 (hidden capture window, real window capture): minimise 4 s → 3.7 s of black then the picture
 * back; window destroyed then recreated 4 s later → 4.4 s of black then the new window; 21.9 s of video for 22 s.
 *
 * Pure: the browser objects (VideoFrame, clock, writer) are injected.
 */
export interface RelayFrame { displayWidth: number; displayHeight: number }

export interface FrameRelayDeps<F extends RelayFrame> {
  /** ms, monotonic (performance.now). */
  now: () => number
  /** Hands a frame to the recorded track (takes ownership). */
  write: (frame: F) => void
  /** A copy of `src` stamped `timestampUs` (VideoFrame: no pixel copy). */
  restamp: (src: F, timestampUs: number) => F
  /** A black frame of that size. */
  black: (width: number, height: number, timestampUs: number) => F
  close: (frame: F) => void
  /** Black starts (the window stopped giving frames) / ends after `blackMs`. */
  onBlackStart?: () => void
  onBlackEnd?: (blackMs: number) => void
}

export interface FrameRelayOptions { fps: number; stallMs: number; width: number; height: number }

export function createFrameRelay<F extends RelayFrame>(deps: FrameRelayDeps<F>, opts: FrameRelayOptions) {
  const frameMs = 1000 / Math.max(1, opts.fps)
  // A frame may come a little early: within 2 ms of the period it counts.
  const due = (t: number) => t - lastWriteAt >= frameMs - 2
  let lastWriteAt = -Infinity
  let lastLiveAt = deps.now()
  let width = opts.width > 0 ? opts.width : 1920
  let height = opts.height > 0 ? opts.height : 1080
  let blackSince: number | null = null
  let frames = 0
  let blacks = 0
  const us = (t: number) => Math.round(t * 1000)

  return {
    /** A frame from the window capture. Always closed here. */
    onFrame(frame: F): void {
      const t = deps.now()
      lastLiveAt = t
      if (frame.displayWidth > 0 && frame.displayHeight > 0) { width = frame.displayWidth; height = frame.displayHeight }
      if (blackSince !== null) { deps.onBlackEnd?.(t - blackSince); blackSince = null }
      if (due(t)) {
        deps.write(deps.restamp(frame, us(t)))
        lastWriteAt = t
        frames++
      }
      deps.close(frame)
    },
    /** Called every frame period: writes a black frame while the window gives none. Returns true when it did. */
    tick(): boolean {
      const t = deps.now()
      if (t - lastLiveAt <= opts.stallMs || !due(t)) return false
      if (blackSince === null) { blackSince = t; deps.onBlackStart?.() }
      deps.write(deps.black(width, height, us(t)))
      lastWriteAt = t
      blacks++
      return true
    },
    stats: () => ({ frames, blacks, black: blackSince !== null, width, height }),
  }
}
