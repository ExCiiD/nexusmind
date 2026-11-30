import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'events'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { concatListText } from '../../electron/main/remuxCore'

/**
 * 29/11/2026, 0:08 videos: the capture stopped on its own ~10 s into the game (no game end: the Recording and Game rows
 * were only created at the real end, 14:52:59) and the main process took that stop as the final one. Drives the real
 * WgcRecorder with Electron mocked: an unrequested stop starts a new segment, the end of the game joins them.
 */
const dir = mkdtempSync(join(tmpdir(), 'wgc-resume-'))
const h = vi.hoisted(() => ({
  handlers: new Map<string, (...a: any[]) => void>(),
  sent: [] as Array<{ channel: string; payload: any }>,
  windowName: 'League of Legends (TM) Client',
  spawned: [] as string[][],
}))

vi.mock('electron', () => ({
  app: { getPath: () => dir, isPackaged: true },
  screen: { getPrimaryDisplay: () => ({ id: 1 }) },
  desktopCapturer: {
    getSources: async ({ types }: { types: string[] }) => types[0] === 'window'
      ? [{ id: `window:${h.windowName.length}`, name: h.windowName }]
      : [{ id: 'screen:0', name: 'Screen 1', display_id: '1' }],
  },
  ipcMain: {
    on: (ch: string, fn: (...a: any[]) => void) => { h.handlers.set(ch, fn) },
    handle: (ch: string, fn: (...a: any[]) => void) => { h.handlers.set(ch, fn) },
  },
  BrowserWindow: class {
    webContents = { id: 7, send: (channel: string, payload: any) => h.sent.push({ channel, payload }) }
    isDestroyed() { return false }
    loadFile() { return Promise.resolve() }
    loadURL() { return Promise.resolve() }
    on() { /* closed */ }
    close() { /* noop */ }
  },
}))

vi.mock('child_process', () => ({
  spawn: (_bin: string, args: string[]) => {
    h.spawned.push(args)
    const proc = Object.assign(new EventEmitter(), { stderr: new EventEmitter() })
    // ffmpeg "writes" the mp4 then exits 0.
    setTimeout(() => {
      require('fs').writeFileSync(args[args.length - 1], 'mp4')
      proc.emit('exit', 0)
    }, 5)
    return proc
  },
}))

vi.mock('../../electron/main/recorder', () => ({
  ensureRecordingsDir: () => dir,
  getFfmpegBinaryPath: () => 'ffmpeg',
  getFileSize: (p: string) => { try { return statSync(p).size } catch { return 0 } },
  QUALITY_HEIGHT: { source: 0, '1080p': 1080 },
}))

const emit = (channel: string, ...args: any[]) => h.handlers.get(channel)!({}, ...args)
const starts = () => h.sent.filter((m) => m.channel === 'wgc:start')
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms))
/** The capture renderer: answers each wgc:start with wgc:started and a chunk. */
async function rendererStarts(n: number) {
  for (let i = 0; i < 200 && starts().length < n; i++) await tick(5)
  expect(starts().length).toBe(n)
  emit('wgc:started', { mimeType: 'video/webm;codecs=h264,opus', width: 1920, height: 1080, audioTracks: 1 })
  emit('wgc:chunk', new Uint8Array([1, 2, 3]).buffer, false)
}

afterAll(() => { try { rmSync(dir, { recursive: true, force: true }) } catch { /* windows lock */ } })

describe('WGC recording survives a capture interruption', () => {
  beforeEach(() => { h.sent.length = 0; h.spawned.length = 0; h.windowName = 'League of Legends (TM) Client' })

  it('resumes in a new segment and joins them at the end, gap kept', async () => {
    vi.resetModules()
    const { wgcRecorder } = await import('../../electron/main/wgcRecorder')
    const startP = wgcRecorder.startRecording({ recordQuality: '1080p', recordFps: 30 })
    await rendererStarts(1)
    const first = await startP
    expect(first).toMatch(/lol_.*\.webm$/)

    // ~10 s in: the encoder fails / the game window is recreated. Nobody asked for a stop.
    h.windowName = 'League of Legends (TM) Client' // found again (maybe a new HWND)
    emit('wgc:stopped', 'recorder-error: encoder failed')
    await rendererStarts(2)
    expect(starts()[1].payload.sourceId).toMatch(/^window:/)
    await tick(10)
    expect(wgcRecorder.getStatus().isRecording).toBe(true)

    // Real end of the game.
    const pending = wgcRecorder.stopRecording()
    expect(pending).toBe(first)
    expect(h.sent.some((m) => m.channel === 'wgc:stop')).toBe(true)
    emit('wgc:stopped', 'requested')
    await wgcRecorder.waitForDone(5_000)

    const args = h.spawned.at(-1)!
    expect(args).toEqual(expect.arrayContaining(['-f', 'concat', '-c:a', 'copy']))
    const mp4 = first!.replace(/\.webm$/, '.mp4')
    expect(args.at(-1)).toBe(mp4)
    expect(wgcRecorder.getPendingRecording()).toBe(mp4)
    // Segments and the list are cleaned up.
    expect(existsSync(first!)).toBe(false)
    expect(existsSync(first!.replace(/\.webm$/, '_part2.webm'))).toBe(false)
    // The recorder log tells the story.
    const log = readFileSync(join(dir, 'logs', 'recording.log'), 'utf8')
    expect(log).toMatch(/stopped on its own \(recorder-error: encoder failed\)/)
    expect(log).toMatch(/capture resumed \(try 1\)/)
    expect(log).toMatch(/2 segment\(s\)/)
  })

  it('a requested stop with a single segment is a plain remux', async () => {
    vi.resetModules()
    const { wgcRecorder } = await import('../../electron/main/wgcRecorder')
    const startP = wgcRecorder.startRecording({})
    await rendererStarts(1)
    await startP
    wgcRecorder.stopRecording()
    emit('wgc:stopped', 'requested')
    await wgcRecorder.waitForDone(5_000)
    expect(h.spawned.at(-1)).not.toContain('concat')
    expect(starts().length).toBe(1)
  })
})

describe('segment list (remuxCore.concatListText)', () => {
  it('each segment lasts until the next one started, the last one as recorded', () => {
    const text = concatListText([
      { path: 'D:\\rec\\lol_a.webm', startedAt: 1_000 },
      { path: "D:\\rec\\it's_part2.webm", startedAt: 13_500 },
      { path: 'D:\\rec\\lol_a_part3.webm', startedAt: 20_000 },
    ])
    expect(text).toBe([
      "file 'D:/rec/lol_a.webm'", 'duration 12.500',
      "file 'D:/rec/it'\\''s_part2.webm'", 'duration 6.500',
      "file 'D:/rec/lol_a_part3.webm'", '',
    ].join('\n'))
  })
})
