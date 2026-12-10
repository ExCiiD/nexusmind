import { useCallback, useEffect, useRef, useState } from 'react'
import { isCancelled, raceCancellable } from '@/lib/cancellable'

/** 10/12 « chargement infini »: default give-up delay of a refresh with no answer and no progress. */
export const REFRESH_STALL_MS = 90_000

/**
 * One cancellable refresh for a component (DECISIONS 10/12): `run(work)` waits for `work` at most `stallMs` without
 * progress (`alive()` restarts the clock), `cancel()` stops waiting at once (and the main-process work when `workKey`
 * is given, electron/main/cancellableWork.ts). A new `run` cancels the previous one. Cancelled → resolves undefined;
 * timed out → throws StallTimeoutError (riotErrorText shows it). `busy` is never left true.
 */
export function useCancellableLoad(opts: { stallMs?: number; workKey?: string } = {}) {
  const [busy, setBusy] = useState(false)
  const current = useRef<{ controller: AbortController; alive: () => void } | null>(null)
  const optsRef = useRef(opts)
  optsRef.current = opts

  const stopMain = () => {
    const key = optsRef.current.workKey
    if (key) void window.api?.cancelWork?.(key)?.catch?.(() => {})
  }

  const run = useCallback(async <T,>(work: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> => {
    current.current?.controller.abort()
    const controller = new AbortController()
    const race = raceCancellable(work(controller.signal), { signal: controller.signal, stallMs: optsRef.current.stallMs ?? REFRESH_STALL_MS })
    current.current = { controller, alive: race.alive }
    setBusy(true)
    try {
      return await race.promise
    } catch (err) {
      if (isCancelled(err)) return undefined
      stopMain()
      throw err
    } finally {
      if (current.current?.controller === controller) {
        current.current = null
        setBusy(false)
      }
    }
  }, [])

  const cancel = useCallback(() => {
    if (!current.current) return
    current.current.controller.abort()
    stopMain()
  }, [])

  const alive = useCallback(() => { current.current?.alive() }, [])

  useEffect(() => () => { current.current?.controller.abort() }, [])

  return { run, cancel, alive, busy }
}
