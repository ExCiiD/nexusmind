import { describe, expect, it } from 'vitest'
import {
  CHAT_CODE, ChatGate, FOCUS_LAG_MS, InputCaptureSession, InputTrackBuilder, RELEASE_FADE_MS, WHEEL_PULSE_MS,
  decodeInputTrack, eventIndexAfter, frameAt, inputTrackPathFor, type InputTrack,
} from '../../src/lib/inputTrackCore'

function build(events: Array<[number, string, boolean]>, end = 10_000): InputTrack {
  const b = new InputTrackBuilder()
  for (const [t, c, d] of [...events].sort((x, y) => x[0] - y[0])) b.push(t, c, d)
  const track = decodeInputTrack(JSON.parse(JSON.stringify(b.toFile(end))))
  if (!track) throw new Error('decode failed')
  return track
}

describe('event track: encoding', () => {
  it('stores delta times and code indexes, and decodes back to the same events', () => {
    const b = new InputTrackBuilder()
    b.push(100, 'KeyQ', true)
    b.push(180, 'KeyQ', false)
    b.push(200, 'MouseRight', true)
    b.push(260, 'MouseRight', false)
    const file = b.toFile(1000)
    expect(file.v).toBe(1)
    expect(file.codes).toEqual(['KeyQ', 'MouseRight'])
    expect(file.ev).toEqual([100, 1, 80, 0, 20, 3, 60, 2])
    expect(file.end).toBe(1000)
    const t = decodeInputTrack(JSON.stringify(file))!
    expect(Array.from(t.t)).toEqual([100, 180, 200, 260])
    expect(Array.from(t.down)).toEqual([1, 0, 1, 0])
  })

  it('drops OS auto-repeat and releases never seen down', () => {
    const b = new InputTrackBuilder()
    b.push(0, 'KeyW', false)
    b.push(10, 'KeyW', true)
    b.push(40, 'KeyW', true)
    b.push(70, 'KeyW', true)
    b.push(90, 'KeyW', false)
    expect(b.size).toBe(2)
  })

  it('never goes back in time and releases held keys at the end', () => {
    const b = new InputTrackBuilder()
    b.push(500, 'KeyE', true)
    b.push(300, 'KeyR', true)
    const file = b.toFile(900)
    const t = decodeInputTrack(file)!
    expect(Array.from(t.t)).toEqual([500, 500, 900, 900])
    expect(Array.from(t.down)).toEqual([1, 1, 0, 0])
  })

  it('keeps wheel notches as single events', () => {
    const b = new InputTrackBuilder()
    b.push(10, 'WheelUp', true)
    b.push(20, 'WheelUp', true)
    b.push(25, 'WheelUp', false)
    expect(b.size).toBe(2)
  })

  it('refuses malformed or hostile files', () => {
    expect(decodeInputTrack('not json')).toBeNull()
    expect(decodeInputTrack({ v: 2, codes: [], ev: [] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: ['KeyQ'], ev: [1] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: ['KeyQ'], ev: [1, 4] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: ['KeyQ'], ev: [-5, 1] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: ['<script>'], ev: [] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: ['KeyQ'], ev: [1.5, 1] })).toBeNull()
    expect(decodeInputTrack({ v: 1, codes: [], ev: [] })).not.toBeNull()
  })

  it('names the sidecar after the video', () => {
    expect(inputTrackPathFor('D:\\Vids\\game 12.mp4')).toBe('D:\\Vids\\game 12.inputs.json')
    expect(inputTrackPathFor('/a/b.c/game.webm')).toBe('/a/b.c/game.inputs.json')
  })
})

describe('event track: seek sync', () => {
  const track = build([
    [1000, 'KeyQ', true], [1200, 'KeyQ', false],
    [1100, 'MouseRight', true], [1150, 'MouseRight', false],
    [5000, 'WheelDown', true],
  ])

  it('finds the first event after a time', () => {
    expect(eventIndexAfter(track, 0)).toBe(0)
    expect(eventIndexAfter(track, 1000)).toBe(1)
    expect(eventIndexAfter(track, 99_999)).toBe(track.t.length)
  })

  it('lights held keys, fades released ones, then clears', () => {
    expect(frameAt(track, 999).held.size).toBe(0)
    expect([...frameAt(track, 1120).held].sort()).toEqual(['KeyQ', 'MouseRight'])
    const after = frameAt(track, 1200 + RELEASE_FADE_MS / 2)
    expect(after.held.has('KeyQ')).toBe(false)
    expect(after.fading.get('KeyQ')).toBeCloseTo(0.5, 2)
    expect(frameAt(track, 1200 + RELEASE_FADE_MS + 1).fading.has('KeyQ')).toBe(false)
  })

  it('pulses a wheel notch, then fades it', () => {
    expect(frameAt(track, 5000 + WHEEL_PULSE_MS / 2).held.has('WheelDown')).toBe(true)
    expect(frameAt(track, 5000 + WHEEL_PULSE_MS + 10).fading.has('WheelDown')).toBe(true)
    expect(frameAt(track, 5000 + WHEEL_PULSE_MS + RELEASE_FADE_MS + 10).fading.has('WheelDown')).toBe(false)
  })

  it('gives the same picture whatever the seek path (backward, forward, far jumps across keyframes)', () => {
    const events: Array<[number, string, boolean]> = []
    const keys = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyD', 'KeyF']
    for (let i = 0; i < 3000; i++) {
      const code = keys[i % keys.length]
      events.push([i * 37, code, true], [i * 37 + 15 + (i % 7) * 20, code, false])
    }
    events.sort((a, b) => a[0] - b[0])
    const big = build(events, 3000 * 37 + 500)
    // Reference: a naive replay from the start.
    const naive = (tMs: number) => {
      const held = new Set<string>()
      for (let k = 0; k < big.t.length && big.t[k] <= tMs; k++) {
        const c = big.codes[big.code[k]]
        if (big.down[k]) held.add(c); else held.delete(c)
      }
      return [...held].sort().join(',')
    }
    for (const tMs of [100_000, 5, 55_555, 37 * 512 + 3, 37 * 1024 - 1, 999, 110_000, 0, 74_321]) {
      expect([...frameAt(big, tMs).held].sort().join(','), `t=${tMs}`).toBe(naive(tMs))
    }
  })

  it('keeps a release fading right after a keyframe boundary', () => {
    const events: Array<[number, string, boolean]> = []
    for (let i = 0; i < 600; i++) events.push([i * 10, 'KeyS', i % 2 === 0])
    // 512th event (index 511) is the KeyS release at t=5110; a keyframe starts at index 512.
    const big = build(events, 7000)
    const f = frameAt(big, 5121)
    expect(f.held.has('KeyS')).toBe(true)
  })
})

describe('chat pause (privacy)', () => {
  it('opens on Enter, closes on Enter or Escape', () => {
    const g = new ChatGate()
    expect(g.onKey('KeyQ', true)).toBe('record')
    expect(g.onKey('Enter', true)).toBe('open')
    expect(g.onKey('Enter', false)).toBe('drop')
    expect(g.onKey('KeyH', true)).toBe('drop')
    expect(g.onPointer()).toBe('drop')
    expect(g.onKey('Enter', true)).toBe('close')
    expect(g.onKey('Enter', false)).toBe('drop')
    expect(g.onKey('NumpadEnter', true)).toBe('open')
    expect(g.onKey('Escape', true)).toBe('close')
    expect(g.onKey('KeyW', true)).toBe('record')
  })

  it('never records what is typed in the chat, marks the pause and releases held keys', () => {
    const s = new InputCaptureSession(1_000)
    s.setFocused(true, 1_000)
    s.key('KeyQ', true, 1_100)
    s.key('ShiftLeft', true, 1_150)
    s.key('Enter', true, 1_200) // Shift+Enter: all chat
    for (const c of ['KeyG', 'KeyG', 'Space', 'KeyW', 'KeyP']) { s.key(c, true, 1_300); s.key(c, false, 1_310) }
    s.pointer('MouseLeft', true, 1_320)
    s.key('ShiftLeft', false, 1_330)
    s.key('Enter', true, 1_400)
    s.key('Enter', false, 1_420)
    s.key('KeyE', true, 1_500)
    const file = s.finish(2_000)
    const t = decodeInputTrack(file)!
    const seen = Array.from(t.code).map((i) => t.codes[i])
    expect(seen).not.toContain('KeyG')
    expect(seen).not.toContain('KeyP')
    expect(seen).not.toContain('Space')
    expect(seen).not.toContain('Enter')
    expect(seen).not.toContain('MouseLeft')
    expect(file.codes).toContain(CHAT_CODE)
    // KeyQ and Shift were released when the chat opened (no stuck key during the pause).
    const during = frameAt(t, 1_350 - 1_000)
    expect(during.chat).toBe(true)
    expect(during.held.size).toBe(0)
    expect(frameAt(t, 1_450 - 1_000).chat).toBe(false)
    expect(frameAt(t, 1_600 - 1_000).held.has('KeyE')).toBe(true)
  })

  it('keeps nothing outside the game window or before the video starts', () => {
    const s = new InputCaptureSession(1_000)
    s.key('KeyQ', true, 1_100) // not focused yet
    s.setFocused(true, 1_200)
    s.key('KeyW', true, 900) // before the video
    s.key('KeyE', true, 1_300)
    s.setFocused(false, 2_000) // alt-tab: E released FOCUS_LAG_MS before the watcher noticed
    s.key('KeyR', true, 2_100) // typed in another window
    s.pointer('MouseLeft', true, 2_100)
    const t = decodeInputTrack(s.finish(3_000))!
    expect(t.codes).toEqual(['KeyE'])
    expect(Array.from(t.t)).toEqual([300, 1_000 - FOCUS_LAG_MS])
  })

  it('IN2: forgets what was pressed while the watcher had not yet seen the focus leave', () => {
    const s = new InputCaptureSession(0)
    s.setFocused(true, 0)
    s.key('KeyQ', true, 1_000); s.key('KeyQ', false, 1_050)
    // Alt-tab at ~1 800; the watcher reports it at 2 000: the keys of 1 700-2 000 may have gone elsewhere.
    s.key('KeyA', true, 1_700); s.key('KeyS', true, 1_800); s.key('KeyD', true, 1_900)
    s.setFocused(false, 2_000)
    const t = decodeInputTrack(s.finish(3_000))!
    expect(Array.from(t.code).map((i) => t.codes[i])).toEqual(['KeyQ', 'KeyQ'])
    expect(frameAt(t, 2_500).held.size).toBe(0)
  })

  it('IN3: a message typed while the chat gate missed it is dropped, run included', () => {
    const s = new InputCaptureSession(0)
    s.setFocused(true, 0)
    s.key('KeyQ', true, 100); s.key('KeyQ', false, 150)
    s.pointer('MouseRight', true, 200); s.pointer('MouseRight', false, 260)
    // "gg baron go" typed fast (chat opened with a click, so the gate stayed closed).
    let at = 1_000
    for (const c of ['KeyG', 'KeyG', 'Space', 'KeyB', 'KeyA', 'KeyR', 'KeyO', 'KeyN', 'Space', 'KeyG', 'KeyO']) {
      s.key(c, true, at); s.key(c, false, at + 40); at += 120
    }
    s.pointer('MouseRight', true, 3_000); s.pointer('MouseRight', false, 3_060)
    s.key('KeyB', true, 4_000); s.key('KeyB', false, 4_080) // a lone recall afterwards is kept
    const t = decodeInputTrack(s.finish(5_000))!
    const downs = Array.from(t.code).filter((_, k) => t.down[k]).map((i) => t.codes[i])
    expect(downs).toEqual(['KeyQ', 'MouseRight', 'MouseRight', 'KeyB'])
  })

  it('IN3: a fast spell combo is never taken for typing', () => {
    const s = new InputCaptureSession(0)
    s.setFocused(true, 0)
    let at = 100
    for (const c of ['KeyE', 'KeyQ', 'KeyW', 'KeyR', 'KeyD', 'KeyF', 'KeyQ', 'KeyW']) { s.key(c, true, at); s.key(c, false, at + 30); at += 80 }
    expect(s.builder.size).toBe(16)
  })

  it('IN3: only the overlay\'s keys (and modifiers) are kept when an allow-list is given', () => {
    const s = new InputCaptureSession(0, new Set(['KeyQ', 'KeyW']))
    s.setFocused(true, 0)
    s.key('KeyQ', true, 10); s.key('KeyP', true, 20); s.key('ShiftLeft', true, 30); s.key('KeyK', true, 40)
    const t = decodeInputTrack(s.finish(100))!
    expect(t.codes).toEqual(['KeyQ', 'ShiftLeft'])
  })

  it('a chat opened before an alt-tab stays paused when coming back', () => {
    const s = new InputCaptureSession(0)
    s.setFocused(true, 0)
    s.key('Enter', true, 10)
    s.setFocused(false, 20)
    s.setFocused(true, 30)
    s.key('KeyA', true, 40)
    const t = decodeInputTrack(s.finish(100))!
    expect(t.codes).not.toContain('KeyA')
  })
})
