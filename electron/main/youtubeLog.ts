/**
 * 03/12/2026 · `<userData>/logs/youtube.log`: one timestamped line per step of a YouTube upload (the clip's cut, the
 * wait in the queue, the upload with its speed, YouTube's answer), so a slow upload can be explained afterwards. Only
 * ids, sizes, durations and codes: never a token, an upload address, a file path or a title. Rotated at 1 MB. Never
 * throws.
 */
import { app } from 'electron'
import { appendFile, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

let file: string | null = null

export function youtubeLog(message: string): void {
  try {
    if (!file) {
      const dir = join(app.getPath('userData'), 'logs')
      mkdirSync(dir, { recursive: true })
      file = join(dir, 'youtube.log')
    }
    try { if (statSync(file).size > 1_000_000) renameSync(file, file + '.1') } catch { /* no file yet */ }
    appendFile(file, `${new Date().toISOString()} ${message.replace(/[\r\n]+/g, ' ').slice(0, 400)}\n`, () => { /* best effort */ })
  } catch { /* logging never breaks an upload */ }
}

/** Megabytes, one decimal. */
export const mb = (bytes: number): string => (bytes / 1_048_576).toFixed(1)
/** Seconds, one decimal. */
export const secs = (ms: number): string => (ms / 1000).toFixed(1)
