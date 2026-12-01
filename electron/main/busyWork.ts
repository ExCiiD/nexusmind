/**
 * 02/12/2026 (automatic updates): what the app is doing right now that a restart would cut short. Every ffmpeg child
 * (recording, remux, encode, clip save, thumbnail, transcription, minimap read) and every long upload registers here;
 * the silent update waits until nothing is left (autoUpdatePolicy.ts).
 */
import type { ChildProcess } from 'child_process'

const active = new Map<number, string>()
let nextId = 1

/** Marks a piece of work as running; call the returned function when it ends (idempotent). */
export function beginBusy(label: string): () => void {
  const id = nextId++
  active.set(id, label)
  return () => { active.delete(id) }
}

/** The work ends with this child process (exit, close or spawn error). Returns the process unchanged. */
export function trackChild<T extends ChildProcess>(proc: T, label: string): T {
  if (typeof proc?.once !== 'function') return proc // a test double: nothing to wait for
  const end = beginBusy(label)
  proc.once('exit', end)
  proc.once('close', end)
  proc.once('error', end)
  return proc
}

/** Wraps a promise: busy until it settles. */
export function trackBusy<T>(label: string, work: Promise<T>): Promise<T> {
  const end = beginBusy(label)
  return work.finally(end)
}

/** The labels of the work still running (empty when idle). */
export function busyLabels(): string[] {
  return [...new Set(active.values())]
}
