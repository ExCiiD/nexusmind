/**
 * 10/12 « chargement infini »: the main-process side of « Annuler ». A long refresh registers itself under a key
 * (`collective:<teamId>`, `review:<groupId>`); `work:cancel` from the renderer aborts it, and so does a new run under
 * the same key (the user clicked « Actualiser » again). The loaders' dependencies are guarded (src/lib/cancellable.ts),
 * so an aborted run stops at its next read instead of downloading on in the background.
 */
import { z } from 'zod'
import { validatedHandle } from './ipc/validate'
import { CancelledError, raceCancellable } from '../../src/lib/cancellable'

const active = new Map<string, AbortController>()

export function beginWork(key: string): AbortSignal {
  active.get(key)?.abort()
  const c = new AbortController()
  active.set(key, c)
  return c.signal
}

export function endWork(key: string, signal: AbortSignal): void {
  if (active.get(key)?.signal === signal) active.delete(key)
}

export function cancelWork(key: string): boolean {
  const c = active.get(key)
  if (!c) return false
  c.abort()
  active.delete(key)
  return true
}

/** Runs `fn` registered under `key`; rejects with CancelledError as soon as it is cancelled. */
export async function runCancellable<T>(key: string, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = beginWork(key)
  try {
    return await raceCancellable(fn(signal), { signal }).promise
  } catch (err) {
    throw signal.aborted ? new CancelledError() : err
  } finally {
    endWork(key, signal)
  }
}

export function registerCancellableWorkHandlers(): void {
  validatedHandle('work:cancel', z.tuple([z.string().min(1).max(200)]), (_e, key: string) => ({ ok: true as const, found: cancelWork(key) }))
}
