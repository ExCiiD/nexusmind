/**
 * Process and path guards of the minimap reader (Cyber review 02/12, docs/audits/CYBER_MINIMAP_02-12.md). No Electron
 * import: testable on its own.
 *  - S1: the main process keeps the PID of every ffmpeg the worker starts and kills the tree itself (`taskkill /T /F` on
 *    Windows), so neither a stuck worker, `worker.terminate()` nor the app quitting can leave one behind.
 *  - F1: a video is read only when its real path (links resolved) lies inside a recordings folder, and never over a
 *    network share (UNC) unless that folder is itself on the share.
 */
import { spawnSync } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { relative, isAbsolute, resolve } from 'node:path'

/** Kills a process and its children, synchronously (it is gone or being killed when this returns). */
export function killTree(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 0) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, timeout: 3000, stdio: 'ignore' })
  }
  try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
}

/** Whether a process is still running. */
export function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException)?.code === 'EPERM' }
}

/** The PIDs of the reader's ffmpeg processes, as the worker reports them. */
export class PidTracker {
  readonly pids = new Set<number>()
  note(msg: { pid?: unknown; alive?: unknown }): void {
    const pid = Number(msg.pid)
    if (!Number.isInteger(pid) || pid <= 0) return
    if (msg.alive) this.pids.add(pid)
    else this.pids.delete(pid)
  }
  /** Kills every tracked process (tree); returns how many were tracked. */
  killAll(kill: (pid: number) => void = killTree): number {
    const n = this.pids.size
    for (const pid of this.pids) kill(pid)
    this.pids.clear()
    return n
  }
}

const isUnc = (p: string) => /^(\\\\|\/\/)/.test(p)
const real = (p: string): string | null => { try { return realpathSync.native(p) } catch { return null } }

/**
 * Whether a recording may be read: its real path (symbolic links and junctions resolved) inside one of the recordings
 * folders (real paths too). A network path is refused unless the folder it lies in is itself a network path.
 */
export function videoPathAllowed(file: string, roots: Array<string | null | undefined>): { ok: boolean; reason: string | null } {
  if (!file || !isAbsolute(file)) return { ok: false, reason: 'not an absolute path' }
  const dirs = roots.filter((r): r is string => !!r && isAbsolute(r))
  if (isUnc(file) && !dirs.some(isUnc)) return { ok: false, reason: 'network path' }
  const f = real(file)
  if (!f) return { ok: false, reason: 'missing' }
  if (isUnc(f) && !dirs.some(isUnc)) return { ok: false, reason: 'network path' }
  for (const d of dirs) {
    const rd = real(d) ?? resolve(d)
    const norm = (p: string) => (process.platform === 'win32' ? p.toLowerCase() : p)
    const rel = relative(norm(rd), norm(f))
    if (rel && !rel.startsWith('..') && !isAbsolute(rel)) return { ok: true, reason: null }
  }
  return { ok: false, reason: 'outside the recordings folder' }
}

/** An error text with the video's path replaced by its file name (the detail kept locally never names the folder). */
export function scrubPath(text: string, file: string): string {
  const name = file.split(/[\\/]/).pop() ?? ''
  return text.split(file).join(name).split(file.replace(/\\/g, '/')).join(name)
}
