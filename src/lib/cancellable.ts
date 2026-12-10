/**
 * 10/12 « chargement infini » (DECISIONS 10/12): a refresh (Stats collectives, Bilan des sessions…) waited for its IPC
 * answer with no end and « Annuler » only set a flag, so a stuck call left the spinner turning until the app was quit.
 * Every such wait now goes through `raceCancellable`: it ends on the answer, on the user's cancel (AbortSignal), or
 * when the work has given no sign of life for `stallMs` (each progress report restarts that clock).
 * Shared by the renderer (stores, hooks) and the main process (electron/main/cancellableWork.ts).
 */

export class CancelledError extends Error {
  constructor() { super('CANCELLED'); this.name = 'CancelledError' }
}

export class StallTimeoutError extends Error {
  constructor(public readonly stallMs: number) { super('TIMEOUT'); this.name = 'StallTimeoutError' }
}

export const isCancelled = (err: unknown): boolean => err instanceof CancelledError || (err instanceof Error && err.message === 'CANCELLED')
export const isStallTimeout = (err: unknown): boolean => err instanceof StallTimeoutError || (err instanceof Error && /\bTIMEOUT\b/.test(err.message))

export interface RaceOptions {
  signal?: AbortSignal
  /** No answer and no progress for this long → StallTimeoutError. Absent = no timeout. */
  stallMs?: number
}

export interface RaceHandle<T> {
  promise: Promise<T>
  /** Call on every progress report: restarts the stall clock. */
  alive: () => void
}

/** Races `work` against the signal and a stall timeout. The work itself is left to end on its own (its answer is dropped). */
export function raceCancellable<T>(work: Promise<T>, opts: RaceOptions = {}): RaceHandle<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  let alive = () => { /* set below */ }
  const promise = new Promise<T>((resolve, reject) => {
    let settled = false
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      opts.signal?.removeEventListener('abort', onAbort)
      fn()
    }
    const onAbort = () => finish(() => reject(new CancelledError()))
    if (opts.signal?.aborted) { onAbort(); return }
    opts.signal?.addEventListener('abort', onAbort, { once: true })
    const arm = () => {
      if (settled || !opts.stallMs) return
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => finish(() => reject(new StallTimeoutError(opts.stallMs!))), opts.stallMs)
    }
    alive = arm
    arm()
    work.then((v) => finish(() => resolve(v)), (e) => finish(() => reject(e)))
  })
  return { promise, alive: () => alive() }
}

/** The same race for a function value: when `fn` returns a promise it is raced against the signal, else passed as is. */
export function guardWithSignal<F extends (...args: never[]) => unknown>(fn: F, signal: AbortSignal): F {
  return ((...args: Parameters<F>) => {
    if (signal.aborted) throw new CancelledError()
    const r = fn(...args)
    return r instanceof Promise ? raceCancellable(r, { signal }).promise : r
  }) as F
}

/** Every function of `deps` checks the signal before running and stops waiting once it fires (main-process loaders). */
export function guardDeps<T extends object>(deps: T, signal: AbortSignal): T {
  const out = { ...deps } as Record<string, unknown>
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === 'function') out[k] = guardWithSignal(v as (...args: never[]) => unknown, signal)
  }
  return out as T
}
