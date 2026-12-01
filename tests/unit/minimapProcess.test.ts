import { afterEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blockProcesses, inputArgs, killAllProcesses, runProcess, runningProcesses, setProcessHooks } from '../../electron/main/minimap/ffmpegFrames'
import { PidTracker, isAlive, killTree, scrubPath, videoPathAllowed } from '../../electron/main/minimap/minimapProcess'

/** A stand-in for a stuck ffmpeg: a Node process that never ends and never writes. */
const HANG = ['-e', 'setInterval(() => {}, 1000)']
const waitGone = async (pid: number) => { for (let i = 0; i < 40 && isAlive(pid); i++) await new Promise((r) => setTimeout(r, 50)); return !isAlive(pid) }

afterEach(() => { blockProcesses(false); setProcessHooks({}); killAllProcesses() })

describe('minimap reader: process lifecycle (Cyber S1, 02/12)', () => {
  it('a process that writes nothing is killed by the stall timeout', async () => {
    const h = runProcess(process.execPath, HANG, { timeoutMs: 10_000, stallMs: 300 })
    const r = await h.done
    expect(r.killed).toBe('stall')
    expect(await waitGone(h.proc!.pid!)).toBe(true)
  })
  it('the overall timeout kills a process even when it keeps writing', async () => {
    const h = runProcess(process.execPath, ['-e', 'setInterval(() => process.stdout.write("x"), 50)'], { timeoutMs: 400, stallMs: 5_000 })
    expect((await h.done).killed).toBe('timeout')
    expect(await waitGone(h.proc!.pid!)).toBe(true)
  })
  it('stop() kills at once, killAllProcesses() kills every one running, the hooks see each PID come and go', async () => {
    const seen: string[] = []
    setProcessHooks({ onSpawn: (pid) => seen.push(`+${pid}`), onExit: (pid) => seen.push(`-${pid}`) })
    const a = runProcess(process.execPath, HANG, { timeoutMs: 10_000 })
    const b = runProcess(process.execPath, HANG, { timeoutMs: 10_000 })
    const c = runProcess(process.execPath, HANG, { timeoutMs: 10_000 })
    expect(runningProcesses()).toBe(3)
    a.stop()
    expect((await a.done).killed).toBe('stopped')
    expect(killAllProcesses()).toBe(2)
    await Promise.all([b.done, c.done])
    expect(runningProcesses()).toBe(0)
    for (const h of [a, b, c]) { expect(await waitGone(h.proc!.pid!)).toBe(true); expect(seen).toContain(`+${h.proc!.pid}`); expect(seen).toContain(`-${h.proc!.pid}`) }
  })
  it('after a stop no new process starts', async () => {
    blockProcesses(true)
    const h = runProcess(process.execPath, HANG, { timeoutMs: 10_000 })
    expect(h.proc).toBeNull()
    expect((await h.done).killed).toBe('stopped')
  })
  it('the main process kills a tracked PID itself (a worker ended without cleaning up)', async () => {
    const p = spawn(process.execPath, HANG, { stdio: 'ignore', windowsHide: true })
    const t = new PidTracker()
    t.note({ pid: p.pid, alive: true })
    t.note({ pid: 'x', alive: true }) // garbage is ignored
    expect(t.pids.size).toBe(1)
    expect(t.killAll()).toBe(1)
    expect(await waitGone(p.pid!)).toBe(true)
    expect(t.pids.size).toBe(0)
    killTree(-1) // never throws
  })
})

describe('minimap reader: inputs (Cyber F1, F2, I1, 02/12)', () => {
  it('ffmpeg only reads a local file, in the format its extension says', () => {
    expect(inputArgs('D:\\rec\\lol_1.mp4')).toEqual(['-protocol_whitelist', 'file', '-f', 'mp4', '-i', 'file:D:\\rec\\lol_1.mp4'])
    expect(inputArgs('D:\\rec\\lol_1.webm')).toContain('webm')
    expect(inputArgs('C:\\icons\\Jax.png')).toContain('png_pipe')
  })
  it('a video is read only inside a recordings folder: links resolved, no network path', () => {
    const root = mkdtempSync(join(tmpdir(), 'nm-rec-'))
    const outside = mkdtempSync(join(tmpdir(), 'nm-out-'))
    try {
      const inside = join(root, 'lol_a.mp4'); writeFileSync(inside, 'x')
      const away = join(outside, 'lol_b.mp4'); writeFileSync(away, 'x')
      expect(videoPathAllowed(inside, [root])).toEqual({ ok: true, reason: null })
      expect(videoPathAllowed(away, [root]).reason).toBe('outside the recordings folder')
      expect(videoPathAllowed(join(root, '..', 'x.mp4'), [root]).ok).toBe(false)
      // A junction inside the folder that leads outside of it (no admin right needed on Windows).
      mkdirSync(join(root, 'sub'))
      symlinkSync(outside, join(root, 'sub', 'link'), 'junction')
      expect(videoPathAllowed(join(root, 'sub', 'link', 'lol_b.mp4'), [root]).reason).toBe('outside the recordings folder')
      expect(videoPathAllowed('\\\\server\\share\\lol.mp4', [root]).reason).toBe('network path')
      expect(videoPathAllowed('lol.mp4', [root]).ok).toBe(false)
      expect(videoPathAllowed(inside, [null, undefined, root]).ok).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true })
    }
  })
  it('the failure detail kept locally names the file, not the folder', () => {
    expect(scrubPath('Error opening D:\\Users\\me\\rec\\lol_1.mp4: bad', 'D:\\Users\\me\\rec\\lol_1.mp4')).toBe('Error opening lol_1.mp4: bad')
  })
})
