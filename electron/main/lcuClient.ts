/**
 * Read-only access to the League client's local API (LCU), 01/12/2026 (lcuCore.ts has the why and the format).
 * GET only (no other method exists in this module), to 127.0.0.1 only, with the port and password of the client's own
 * lockfile (read each time: they change at every client start). Nothing is written to the client or the game.
 * The client's certificate is self-signed for localhost: the connection is local-only, never a remote host.
 */
import https from 'node:https'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leagueDirsFromInstalls } from './gameLogCore'
import { parseLockfile, type Lockfile } from './lcuCore'

const INSTALLS_FILE = 'C:/ProgramData/Riot Games/RiotClientInstalls.json'
const DEFAULT_DIRS = ['C:/Riot Games/League of Legends']
const MAX_BODY = 8 * 1024 * 1024
const TIMEOUT_MS = 5_000

/** The running client's lockfile, or null (client closed / not installed where expected). */
export function readLockfile(): Lockfile | null {
  let dirs: string[] = []
  try { if (existsSync(INSTALLS_FILE)) dirs = leagueDirsFromInstalls(JSON.parse(readFileSync(INSTALLS_FILE, 'utf-8'))) } catch { /* defaults */ }
  for (const dir of [...dirs, ...DEFAULT_DIRS]) {
    const f = join(dir, 'lockfile')
    try {
      if (!existsSync(f) || lstatSync(f).size > 512) continue
      const lock = parseLockfile(readFileSync(f, 'utf8'))
      if (lock) return lock
    } catch { /* next */ }
  }
  return null
}

/** Paths this module may read (a whitelist: nothing else of the client is ever asked). */
const ALLOWED = [/^\/lol-match-history\/v1\/games\/\d{5,15}$/, /^\/lol-match-history\/v1\/game-timelines\/\d{5,15}$/, /^\/lol-match-history\/v1\/products\/lol\/current-summoner\/matches\?begIndex=0&endIndex=\d{1,2}$/,
  // 02/12/2026 (automatic updates): the client's phase (a single string: Lobby, ChampSelect, InProgress…), so the app
  // never restarts to update while a game is about to start.
  /^\/lol-gameflow\/v1\/gameflow-phase$/]

/** GET a whitelisted path; null on 404, client closed, timeout or anything unexpected. Never throws. */
export function lcuGet(path: string, lock: Lockfile | null = readLockfile()): Promise<any | null> {
  if (!lock || !ALLOWED.some((re) => re.test(path))) return Promise.resolve(null)
  return new Promise((resolve) => {
    const req = https.request({
      host: '127.0.0.1', port: lock.port, path, method: 'GET',
      headers: { Authorization: 'Basic ' + Buffer.from(`riot:${lock.password}`).toString('base64'), Accept: 'application/json' },
      rejectUnauthorized: false, timeout: TIMEOUT_MS,
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); resolve(null); return }
      let size = 0
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => {
        size += c.length
        if (size > MAX_BODY) { req.destroy(); resolve(null); return }
        chunks.push(c)
      })
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { resolve(null) } })
    })
    req.on('error', () => resolve(null))
    req.on('timeout', () => { req.destroy(); resolve(null) })
    req.end()
  })
}

export const lcuGame = (gameId: number | string) => lcuGet(`/lol-match-history/v1/games/${gameId}`)
export const lcuTimeline = (gameId: number | string) => lcuGet(`/lol-match-history/v1/game-timelines/${gameId}`)
/** The client's gameflow phase ("None", "Lobby", "ChampSelect", "InProgress"…), or null when it does not answer. */
export const lcuGameflowPhase = async (): Promise<string | null> => {
  const phase = await lcuGet('/lol-gameflow/v1/gameflow-phase')
  return typeof phase === 'string' && /^[A-Za-z]{1,32}$/.test(phase) ? phase : null
}
export const lcuRecentGames = (count = 20) => lcuGet(`/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=${Math.min(Math.max(1, count), 50)}`)
