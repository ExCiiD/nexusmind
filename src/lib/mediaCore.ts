/**
 * Small pure helpers for recordings and clips, shared by the record, review
 * and micro-review screens (they each had their own copy).
 */

/** `nxm://` URL of a local video file (the main process serves it with Range support). */
export function toNxmUrl(filePath: string): string {
  const n = filePath.replace(/\\/g, '/')
  return n.startsWith('/') ? `nxm://${n}` : `nxm:///${n}`
}

/** Milliseconds as m:ss (seconds floored). An unknown length (NaN, Infinity: a raw webm) is "--:--", never "Infinity:NaN". */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return '--:--'
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  return `${m}:${(s % 60).toString().padStart(2, '0')}`
}

type MediaLike = Pick<HTMLMediaElement, 'duration' | 'currentTime' | 'addEventListener' | 'removeEventListener'>

/**
 * 30/11/2026: a MediaRecorder `.webm` that was never remuxed has no duration in its header: Chromium reports
 * `Infinity` until it has read the end of the file, so the player showed "Infinity:NaN" and every marker at 0:00.
 * The usual fix: seek far past the end, Chromium reads to the end and fires `durationchange` with the real length, then
 * go back where the player was. Resolves the duration (at once when already known), or null after `timeoutMs`.
 */
export function resolveUnknownDuration(v: MediaLike, timeoutMs = 15_000): Promise<number | null> {
  if (Number.isFinite(v.duration) && v.duration > 0) return Promise.resolve(v.duration)
  return new Promise((resolve) => {
    const back = Number.isFinite(v.currentTime) ? v.currentTime : 0
    let done = false
    const finish = (d: number | null) => {
      if (done) return
      done = true
      clearTimeout(timer)
      v.removeEventListener('durationchange', onChange)
      try { v.currentTime = back } catch { /* element gone */ }
      resolve(d)
    }
    const onChange = () => { if (Number.isFinite(v.duration) && v.duration > 0) finish(v.duration) }
    const timer = setTimeout(() => finish(null), timeoutMs)
    v.addEventListener('durationchange', onChange)
    try { v.currentTime = 1e101 } catch { finish(null) }
  })
}

/** File size in KB below 1 MB, else in MB with one decimal. */
export function formatFileSize(bytes: number): string {
  return bytes < 1_048_576 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`
}

/** "m:ss" or plain seconds ("12.5") to milliseconds; null when unreadable. */
export function parseMmSs(v: string): number | null {
  const p = v.split(':')
  if (p.length === 2) {
    const [m, s] = p.map(Number)
    if (!isNaN(m) && !isNaN(s)) return (m * 60 + s) * 1000
  }
  const sec = parseFloat(v)
  return isNaN(sec) ? null : Math.round(sec * 1000)
}
