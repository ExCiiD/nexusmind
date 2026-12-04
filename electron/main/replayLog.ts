/**
 * 03/12/2026 · `<userData>/logs/replay.log` (docs/prod/TEST_REPLAY_CLIENT_03-12.md): one timestamped line per step of
 * « Lancer le replay » and « Garder en vidéo » (client state, case a / b, checks, the LCU answer, the replay window,
 * the recording, its end, the video kept), so a test on a real client can be read afterwards. Only codes, game
 * times, durations, file base names and local ids: never a full path, a puuid or a token. Rotated at 1 MB. Never throws.
 */
import { app } from 'electron'
import { appendFile, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

let file: string | null = null

export function replayLog(message: string): void {
  try {
    if (!file) {
      const dir = join(app.getPath('userData'), 'logs')
      mkdirSync(dir, { recursive: true })
      file = join(dir, 'replay.log')
    }
    try { if (statSync(file).size > 1_000_000) renameSync(file, file + '.1') } catch { /* no file yet */ }
    appendFile(file, `${new Date().toISOString()} ${message.replace(/[\r\n]+/g, ' ').slice(0, 400)}\n`, () => { /* best effort */ })
  } catch { /* logging never breaks a replay */ }
}
