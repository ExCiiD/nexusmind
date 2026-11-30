/**
 * 30/11/2026 (Electron smoke test): without an Ascend session (signed out, local mode, cloud not configured) six cloud
 * reads the renderer makes at start-up threw, and Electron printed "Error occurred in handler …" with a stack each time.
 * The renderer already treated them as "nothing to show". For background reads, "not signed in" is now an empty
 * result, not an error; any other failure still throws. Pure apart from the error shapes it recognises.
 */

/** The errors that only mean "no Ascend session / no cloud on this build". */
export function isSignedOutError(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null | undefined
  if (!e) return false
  if (e.code === 'LOGIN_REQUIRED' || e.code === 'NOT_CONFIGURED') return true
  return e.message === 'LOGIN_REQUIRED' || e.message === 'CLOUD_NOT_CONFIGURED'
}

/** `fn`, answering `fallback` instead of throwing when the failure is only "signed out". */
export function quietWhenSignedOut<A extends unknown[], R>(fn: (...args: A) => R | Promise<R>, fallback: R | (() => R)) {
  return async (...args: A): Promise<R> => {
    try {
      return await fn(...args)
    } catch (err) {
      if (isSignedOutError(err)) return typeof fallback === 'function' ? (fallback as () => R)() : fallback
      throw err
    }
  }
}

/** Same Riot ID (case and spaces ignored, as Riot does). */
export function sameRiotId(a: { gameName: string; tagLine: string }, b: { gameName?: string | null; tagLine?: string | null }): boolean {
  const n = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()
  return n(a.gameName) === n(b.gameName) && n(a.tagLine) === n(b.tagLine)
}
