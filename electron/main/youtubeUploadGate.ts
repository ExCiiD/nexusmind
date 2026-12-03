/**
 * 03/12/2026 (Chief, a 13 s clip took over 3 minutes): a manual share goes before the automatic queue. While a manual
 * upload runs, an automatic one stops between two pieces of its file and goes on once the manual ones are over (the
 * resumable upload keeps its place: nothing is sent twice). Pure state, no I/O.
 */
export interface ManualFirstGate {
  /** Runs a manual upload; the automatic ones wait while it runs. */
  run<T>(fn: () => Promise<T>): Promise<T>
  /** Waits until no manual upload runs (or the signal aborts). Returns how long it waited, in ms. */
  idle(signal?: AbortSignal | null): Promise<number>
  /** How many manual uploads run now. */
  active(): number
}

export function createManualFirstGate(now: () => number = Date.now): ManualFirstGate {
  let running = 0
  let waiters: Array<() => void> = []
  const release = () => {
    const ws = waiters
    waiters = []
    for (const w of ws) w()
  }
  return {
    async run(fn) {
      running++
      try {
        return await fn()
      } finally {
        running--
        if (running === 0) release()
      }
    },
    async idle(signal) {
      const t0 = now()
      while (running > 0 && !signal?.aborted) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve)
          signal?.addEventListener('abort', () => resolve(), { once: true })
        })
      }
      return now() - t0
    },
    active: () => running,
  }
}

export const manualFirst = createManualFirstGate()
