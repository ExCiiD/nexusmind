/**
 * 29/11/2026, "replay playable instantly": the finalisation of the recording that just stopped (remux to mp4, then the
 * readability check) runs while the review page is already open. onGameEnd waits for it before linking the video to
 * the game, and the review player asks whether it is running (`recording:is-finalizing`) to show its existing
 * "Finalizing…" overlay instead of "no recording" when it mounts before the video is ready.
 */
let current: Promise<void> | null = null

/** Runs `work` as the current finalisation; cleared when it settles. */
export function trackRecordingFinalize(work: Promise<void>): Promise<void> {
  current = work
  const clear = () => { if (current === work) current = null }
  work.then(clear, clear)
  return work
}

/** The running finalisation, or null. Never rejects (a failure is reported by the finaliser itself). */
export function currentRecordingFinalize(): Promise<void> | null {
  return current ? current.catch(() => {}) : null
}

export function isRecordingFinalizing(): boolean {
  return current !== null
}
