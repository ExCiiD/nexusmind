import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { createFrameRelay, type RelayFrame } from '../../src/lib/frameRelayCore'

/**
 * 29/11/2026, user's rule: « mets juste en écran noir quand j'alt tab mais n'arrête pas le record ». The capture goes
 * through a relay: window frames when there are, black frames when there are none, the recording never stops.
 * (End-to-end check in Electron 45 with the real wgc-capture.ts + preload: minimise 3.8 s black, window recreated
 * 4.2 s black then attached again, 23.0 s file for 23.0 s, recorder stopped only when asked.)
 */
type F = RelayFrame & { kind: 'window' | 'black'; ts?: number; closed?: boolean }

function setup(fps = 30, stallMs = 500) {
  let t = 0
  const written: F[] = []
  const events: string[] = []
  const relay = createFrameRelay<F>({
    now: () => t,
    write: (f) => written.push(f),
    restamp: (src, ts) => ({ ...src, ts }),
    black: (w, h, ts) => ({ kind: 'black', displayWidth: w, displayHeight: h, ts }),
    close: (f) => { f.closed = true },
    onBlackStart: () => events.push('black-start'),
    onBlackEnd: (ms) => events.push(`black-end ${ms}`),
  }, { fps, stallMs, width: 1920, height: 1080 })
  const frame = (w = 1920, h = 1080): F => ({ kind: 'window', displayWidth: w, displayHeight: h })
  /** Runs `ms` of time: a window frame every `windowEveryMs` (none when null), the relay ticking at fps. */
  const run = (ms: number, windowEveryMs: number | null) => {
    const end = t + ms
    let nextFrame = windowEveryMs === null ? Infinity : t
    let nextTick = t
    while (t < end) {
      if (nextFrame <= nextTick) { t = nextFrame; relay.onFrame(frame()); nextFrame += windowEveryMs! }
      else { t = nextTick; relay.tick(); nextTick += 1000 / fps }
    }
    t = end
  }
  return { relay, written, events, run, frame, at: () => t }
}

describe('black-frame relay (frameRelayCore)', () => {
  it('forwards the game frames paced at the recording fps, stamped with the clock', () => {
    const r = setup()
    r.run(1000, 1000 / 144) // a 144 fps game
    const win = r.written.filter((f) => f.kind === 'window')
    expect(win.length).toBeGreaterThanOrEqual(29)
    expect(win.length).toBeLessThanOrEqual(31)
    expect(r.written.every((f) => f.kind === 'window')).toBe(true)
    const ts = win.map((f) => f.ts!)
    expect(ts).toEqual([...ts].sort((a, b) => a - b))
  })

  it('alt-tab (no window frame): black frames at the fps, then the game again, without a stop', () => {
    const r = setup()
    r.run(2000, 1000 / 60)
    const before = r.written.length
    r.run(4000, null) // alt-tab 4 s
    const gap = r.written.slice(before)
    const blacks = gap.filter((f) => f.kind === 'black')
    // 4 s minus the 0.5 s tolerance, at 30 fps.
    expect(blacks.length).toBeGreaterThanOrEqual(100)
    expect(blacks.length).toBeLessThanOrEqual(106)
    expect(blacks[0].displayWidth).toBe(1920)
    r.run(1000, 1000 / 60)
    expect(r.written.at(-1)!.kind).toBe('window')
    expect(r.events[0]).toBe('black-start')
    expect(r.events[1]).toMatch(/^black-end \d+/)
  })

  it('a short hitch (< 0.5 s without frame) never shows black', () => {
    const r = setup()
    r.run(1000, 1000 / 60)
    r.run(400, null)
    r.run(1000, 1000 / 60)
    expect(r.written.some((f) => f.kind === 'black')).toBe(false)
  })

  it('the frame rate in the file never goes over the recording fps, black or not', () => {
    const r = setup(30)
    r.run(3000, 1000 / 240)
    r.run(3000, null)
    r.run(3000, 1000 / 240)
    const ts = r.written.map((f) => f.ts!)
    const minGapMs = Math.min(...ts.slice(1).map((x, i) => (x - ts[i]) / 1000))
    expect(minGapMs).toBeGreaterThanOrEqual(1000 / 30 - 2)
    // ~9 s at 30 fps, minus the 0.5 s before black.
    expect(r.written.length).toBeGreaterThanOrEqual(250)
    expect(r.written.length).toBeLessThanOrEqual(271)
  })

  it('black frames take the last window size, and every window frame is closed', () => {
    const r = setup()
    const f = r.frame(1280, 720)
    r.relay.onFrame(f)
    expect(f.closed).toBe(true)
    r.run(1500, null)
    expect(r.written.filter((x) => x.kind === 'black').every((x) => x.displayWidth === 1280 && x.displayHeight === 720)).toBe(true)
  })
})

describe('capture renderer contract (src/wgc-capture.ts)', () => {
  const src = readFileSync(join(__dirname, '../../src/wgc-capture.ts'), 'utf8')
  it('records the relay track, not the window capture, when Chromium has the insertable streams', () => {
    expect(src).toMatch(/relay = startRelay\(payload, videoTrack, width, height\)/)
    expect(src).toMatch(/const combined = new MediaStream\(\[recordedVideo\]\)/)
  })
  it('a lost window never stops the recorder while the relay runs; it is attached again', () => {
    expect(src).toMatch(/if \(!relay\) \{\s*videoTrack\?\.addEventListener\('ended'/)
    expect(src).toMatch(/window\.wgcAPI\.pickSource\(\)/)
  })
  it('the main process only hands back the game window, never the whole screen', () => {
    const rec = readFileSync(join(__dirname, '../../electron/main/wgcRecorder.ts'), 'utf8')
    expect(rec).toMatch(/return chosen\?\.kind === 'window' \? chosen\.source\.id : null/)
  })
})
