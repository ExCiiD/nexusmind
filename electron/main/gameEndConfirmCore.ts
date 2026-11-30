/**
 * 29/11/2026, hardening found while looking at the 0:08 videos: one failed poll of the Live Client API (port 2999) was
 * enough to declare the game over (stop the recording, open the review). A timeout or an error answer while the game
 * loads or stutters must not end it. (The 0:08 videos themselves came from the capture stopping on its own:
 * wgcRecorder.ts resumeCapture.)
 *
 * Pure, no IO. The end is confirmed before acting:
 *  - `refused`: nothing listens on the port, the game process is gone. One more refused probe 750 ms later confirms it
 *    (a real game end is ~1 s slower than before, never more).
 *  - `timeout` / `status` / `error`: the server is there but busy or not ready. The end needs these failures to last
 *    (`busyProbes` more probes, `busyGapMs` apart, ~8 s+); any successful probe means the game goes on.
 */
export type LiveClientFailure = 'refused' | 'timeout' | 'status' | 'error'
export type LiveClientProbe = { ok: true } | { ok: false; reason: LiveClientFailure }

export interface ConfirmOptions {
  refusedGapMs: number
  busyGapMs: number
  busyProbes: number
}
export const CONFIRM_DEFAULTS: ConfirmOptions = { refusedGapMs: 750, busyGapMs: 2_000, busyProbes: 4 }

export async function confirmGameEnded(
  first: LiveClientFailure,
  probe: () => Promise<LiveClientProbe>,
  wait: (ms: number) => Promise<void>,
  opts: ConfirmOptions = CONFIRM_DEFAULTS,
): Promise<boolean> {
  let refused = first === 'refused' ? 1 : 0
  let busy = first === 'refused' ? 0 : 1
  // Terminates: each probe raises `refused` or `busy`; `refused` only resets when `busy` rises.
  for (;;) {
    if (refused >= 2) return true
    if (busy > opts.busyProbes) return true
    await wait(refused > 0 ? opts.refusedGapMs : opts.busyGapMs)
    const r = await probe()
    if (r.ok) return false
    if (r.reason === 'refused') refused++
    else { refused = 0; busy++ }
  }
}

/** The failure kind of a Node request error (ECONNREFUSED = nothing listens on the port). */
export function failureOfError(err: { code?: string } | null | undefined): LiveClientFailure {
  return err?.code === 'ECONNREFUSED' ? 'refused' : 'error'
}
