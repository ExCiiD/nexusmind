/**
 * Access to the League client's local API (LCU), 01/12/2026 (lcuCore.ts has the why and the format): to 127.0.0.1
 * only, with the port and password of the client's own lockfile (read each time: they change at every client start).
 * GET on a whitelist of paths. 03/12/2026 (piste 3 of docs/prod/RAPPORT_REPLAYS_COACH_03-12.md, Cyber RP1-RP6):
 * the ONLY write is one fixed POST, built here and never from a caller's path: watch one replay
 * (/lol-replays/v1/rofls/<gameId>/watch, fixed body). One POST at a time, 10 s apart; the password and the paths never
 * reach a log or the renderer. (Cyber also allowed POST /lol-replays/v1/rofls/scan, no body, right after a copy into
 * the replay folder, IF a test on a real client shows the watch needs it: not added until then.)
 * 10/12/2026 (« Fiches matchup », Cyber review pending): a second write family at the end of this file, also fixed and
 * built here — the player's own saved rune page into the client (GET pages / inventory / champ-select session, DELETE of
 * a page Ascend wrote itself, POST of the new page), on its own limiter.
 * The client's certificate is self-signed for localhost: the connection is local-only, never a remote host.
 */
import https from 'node:https'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leagueDirsFromInstalls } from './gameLogCore'
import { parseLockfile, type Lockfile } from './lcuCore'
import { importPlan, parseChampSelect, parseClientPages, parseCreatedPageId, parseOwnedPageCount, type ChampSelectState, type RunePageSlot } from './lcuRunesCore'

const INSTALLS_FILE = 'C:/ProgramData/Riot Games/RiotClientInstalls.json'
const DEFAULT_DIRS = ['C:/Riot Games/League of Legends']
const MAX_BODY = 8 * 1024 * 1024
const TIMEOUT_MS = 5_000

/** The running client's lockfile, or null (client closed / not installed where expected). */
export function readLockfile(): Lockfile | null {
  return runningClient()?.lock ?? null
}

/** The running client's install folder and lockfile (the folder holding a readable lockfile). */
function runningClient(): { dir: string; lock: Lockfile } | null {
  let dirs: string[] = []
  try { if (existsSync(INSTALLS_FILE)) dirs = leagueDirsFromInstalls(JSON.parse(readFileSync(INSTALLS_FILE, 'utf-8'))) } catch { /* defaults */ }
  for (const dir of [...dirs, ...DEFAULT_DIRS]) {
    const f = join(dir, 'lockfile')
    try {
      if (!existsSync(f) || lstatSync(f).size > 512) continue
      const lock = parseLockfile(readFileSync(f, 'utf8'))
      if (lock) return { dir, lock }
    } catch { /* next */ }
  }
  return null
}

/**
 * 05/12 (user: « ça demande d'ouvrir le client LoL pour lancer le replay alors que ReplayBook n'en a pas besoin »): the
 * game executable of an installed League, from Riot's install list, client open or not (« Game\\League of Legends.exe »).
 */
export function leagueGameExe(): string | null {
  let dirs: string[] = []
  try { if (existsSync(INSTALLS_FILE)) dirs = leagueDirsFromInstalls(JSON.parse(readFileSync(INSTALLS_FILE, 'utf-8'))) } catch { /* defaults */ }
  const running = runningClient()?.dir
  for (const dir of [...(running ? [running] : []), ...dirs, ...DEFAULT_DIRS]) {
    const exe = join(dir, 'Game', 'League of Legends.exe')
    try { if (lstatSync(exe).isFile()) return exe } catch { /* next */ }
  }
  return null
}

/** Paths this module may read (a whitelist: nothing else of the client is ever asked). */
const ALLOWED = [/^\/lol-match-history\/v1\/games\/\d{5,15}$/, /^\/lol-match-history\/v1\/game-timelines\/\d{5,15}$/, /^\/lol-match-history\/v1\/products\/lol\/current-summoner\/matches\?begIndex=0&endIndex=\d{1,2}$/,
  // 02/12/2026 (automatic updates): the client's phase (a single string: Lobby, ChampSelect, InProgress…), so the app
  // never restarts to update while a game is about to start.
  /^\/lol-gameflow\/v1\/gameflow-phase$/,
  // 03/12/2026 (launch a replay): the client's game version and whether it is patching, and one replay's state.
  /^\/lol-replays\/v1\/configuration$/, /^\/lol-replays\/v1\/metadata\/\d{5,15}$/,
  // 05/12/2026 (a replay of another server): the client's own platform (« EUW1 »), a single string.
  /^\/lol-platform-config\/v1\/namespaces\/LoginDataPacket\/platformId$/]

/** GET a whitelisted path; null on 404, client closed, timeout or anything unexpected. Never throws. */
export function lcuGet(path: string, lock: Lockfile | null = readLockfile()): Promise<any | null> {
  if (!lock || !ALLOWED.some((re) => re.test(path))) return Promise.resolve(null)
  return send(lock, 'GET', path, null).then((r) => (r && r.status === 200 ? r.json : null))
}

/** The one transport (GET and the two fixed POSTs): 127.0.0.1, the lockfile's password, bounded body, timeout. */
function send(lock: Lockfile, method: 'GET' | 'POST' | 'DELETE', path: string, body: string | null): Promise<{ status: number; json: any } | null> {
  return new Promise((resolve) => {
    const headers: Record<string, string> = { Authorization: 'Basic ' + Buffer.from(`riot:${lock.password}`).toString('base64'), Accept: 'application/json' }
    if (body !== null) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = String(Buffer.byteLength(body)) }
    const req = https.request({
      host: '127.0.0.1', port: lock.port, path, method, headers,
      rejectUnauthorized: false, timeout: TIMEOUT_MS,
    }, (res) => {
      const status = res.statusCode ?? 0
      if (status < 200 || status >= 300) { res.resume(); resolve({ status, json: null }); return }
      let size = 0
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => {
        size += c.length
        if (size > MAX_BODY) { req.destroy(); resolve(null); return }
        chunks.push(c)
      })
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        try { resolve({ status, json: text ? JSON.parse(text) : null }) } catch { resolve({ status, json: null }) }
      })
    })
    req.on('error', () => resolve(null))
    req.on('timeout', () => { req.destroy(); resolve(null) })
    req.end(body ?? undefined)
  })
}

/** 10 s between two POSTs, one at a time (Cyber RP4). */
export const LCU_POST_SPACING_MS = 10_000
let lastPostAt = 0
let posting = false

export type LcuPostResult = 'ok' | 'client-closed' | 'busy' | 'too-soon' | 'refused'

async function post(path: string, body: string | null, now: number): Promise<LcuPostResult> {
  if (posting) return 'busy'
  if (now - lastPostAt < LCU_POST_SPACING_MS) return 'too-soon'
  const lock = readLockfile()
  if (!lock) return 'client-closed'
  posting = true
  lastPostAt = now
  try {
    const r = await send(lock, 'POST', path, body)
    if (!r) return 'client-closed'
    return r.status >= 200 && r.status < 300 ? 'ok' : 'refused'
  } finally {
    posting = false
  }
}

/** The client plays this replay (a file <PLATFORM>-<gameId>.rofl of its replay folder). gameId: a safe integer, 5-15 digits. */
export function lcuWatchReplay(gameId: number, now: number = Date.now()): Promise<LcuPostResult> {
  if (!Number.isSafeInteger(gameId) || gameId < 10_000 || gameId > 999_999_999_999_999) return Promise.resolve('refused')
  return post(`/lol-replays/v1/rofls/${gameId}/watch`, JSON.stringify({ componentType: 'replay-button_match-history' }), now)
}

/**
 * 10/12/2026 (team .rofl replays, teamRofl.ts): the client downloads one replay from Riot into its replay folder, as
 * its « Download » button does. Same fixed-path rule and the same limiter as the watch (one POST at a time, 10 s apart);
 * Riot caps downloads at 10 per hour per account (patch 26.21), teamRoflCore.downloadBudget keeps under it.
 */
export function lcuDownloadReplay(gameId: number, now: number = Date.now()): Promise<LcuPostResult> {
  if (!Number.isSafeInteger(gameId) || gameId < 10_000 || gameId > 999_999_999_999_999) return Promise.resolve('refused')
  return post(`/lol-replays/v1/rofls/${gameId}/download`, JSON.stringify({ componentType: 'replay-button_match-history' }), now)
}

/** 10/12: one replay's state in the client (« download », « downloading », « watch », « incompatible »…), raw. */
export const lcuReplayMetadata = (gameId: number) =>
  Number.isSafeInteger(gameId) && gameId >= 10_000 ? lcuGet(`/lol-replays/v1/metadata/${gameId}`) : Promise.resolve(null)

/** Tests only. */
export function resetLcuPostStateForTests(): void { lastPostAt = 0; posting = false }

/** The client's game version (« 16.23.735.1234 ») and whether it is patching; null when the client does not answer. */
export async function lcuReplayConfiguration(): Promise<{ gameVersion: string | null; patching: boolean } | null> {
  const c = await lcuGet('/lol-replays/v1/configuration')
  if (!c || typeof c !== 'object') return null
  const v = typeof c.gameVersion === 'string' && /^\d{1,3}\.\d{1,3}(\.\d{1,6}){0,2}$/.test(c.gameVersion) ? c.gameVersion : null
  return { gameVersion: v, patching: c.isPatching === true }
}

/** 05/12: the client's platform (« EUW1 », « SG2 »…), null when it does not answer. */
export async function lcuPlatformId(): Promise<string | null> {
  const p = await lcuGet('/lol-platform-config/v1/namespaces/LoginDataPacket/platformId')
  return typeof p === 'string' && /^[A-Za-z0-9]{2,6}$/.test(p) ? p.toUpperCase() : null
}

export const lcuGame = (gameId: number | string) => lcuGet(`/lol-match-history/v1/games/${gameId}`)
export const lcuTimeline = (gameId: number | string) => lcuGet(`/lol-match-history/v1/game-timelines/${gameId}`)
/** The client's gameflow phase ("None", "Lobby", "ChampSelect", "InProgress"…), or null when it does not answer. */
export const lcuGameflowPhase = async (): Promise<string | null> => {
  const phase = await lcuGet('/lol-gameflow/v1/gameflow-phase')
  return typeof phase === 'string' && /^[A-Za-z]{1,32}$/.test(phase) ? phase : null
}
export const lcuRecentGames = (count = 20) => lcuGet(`/lol-match-history/v1/products/lol/current-summoner/matches?begIndex=0&endIndex=${Math.min(Math.max(1, count), 50)}`)

// ── 05/12/2026 · The player's own season peak (DECISIONS 05/12, LFT announcement) ──────────────────────────────────
// Two fixed GETs, outside the lcuGet whitelist so no caller can name a puuid: the logged-in summoner, then the
// ranked-stats of THAT puuid only. The client's raw puuid stays in this function: never returned, logged or stored
// (Cyber M1). The caller gets the Riot ID (to check it is the app's player) and the raw answer to parse.
const CURRENT_SUMMONER_PATH = '/lol-summoner/v1/current-summoner'
const LCU_PUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** The logged-in player's Riot ID and their ranked-stats answer; null when the client does not answer. */
export async function lcuMyRankedStats(lock: Lockfile | null = readLockfile()): Promise<{ gameName: string; tagLine: string; stats: unknown } | null> {
  if (!lock) return null
  const me = await send(lock, 'GET', CURRENT_SUMMONER_PATH, null)
  const s = me && me.status === 200 ? me.json : null
  if (!s || typeof s !== 'object') return null
  const puuid = typeof s.puuid === 'string' ? s.puuid.toLowerCase() : ''
  const gameName = typeof s.gameName === 'string' ? s.gameName.slice(0, 64) : ''
  const tagLine = typeof s.tagLine === 'string' ? s.tagLine.slice(0, 16) : ''
  if (!LCU_PUUID.test(puuid) || !gameName || !tagLine) return null
  const r = await send(lock, 'GET', `/lol-ranked/v1/ranked-stats/${puuid}`, null)
  return r && r.status === 200 && r.json ? { gameName, tagLine, stats: r.json } : null
}

// ── 10/12/2026 · « Fiches matchup »: the player's own rune page into the client (lcuRunesCore.ts has the why) ─────────
// Fixed paths only, built here: the champ-select session (read), the rune pages and the inventory (read), DELETE of one
// page Ascend wrote itself (the id it kept, runePageSlot.ts, checked by lcuRunesCore.importPlan) and POST of the new page (a body built
// from a validated page). Their own limiter: one import at a time, 3 s apart (the replay POSTs keep theirs).

export const LCU_RUNE_SPACING_MS = 3_000
let lastRuneAt = 0
let runeBusy = false

export type LcuRuneResult = 'ok' | 'client-closed' | 'busy' | 'too-soon' | 'no-slot' | 'refused'

/** The local player's champ select (champion, lock, lane, enemies shown); null outside a champ select or client closed. */
export async function lcuChampSelect(lock: Lockfile | null = readLockfile()): Promise<ChampSelectState | null> {
  if (!lock) return null
  const r = await send(lock, 'GET', '/lol-champ-select/v1/session', null)
  return r && r.status === 200 ? parseChampSelect(r.json) : null
}

/** Writes the page and makes it current. `body` comes from matchupBoardCore.lcuPageBody of a page checked by runePageProblem. */
export async function lcuImportRunePage(
  body: { name: string; primaryStyleId: number; subStyleId: number; selectedPerkIds: number[]; current: true },
  slot: RunePageSlot,
  now: number = Date.now(),
): Promise<LcuRuneResult> {
  if (runeBusy) return 'busy'
  if (now - lastRuneAt < LCU_RUNE_SPACING_MS) return 'too-soon'
  const ok = typeof body.name === 'string' && body.name.length <= 25 && Number.isSafeInteger(body.primaryStyleId) && Number.isSafeInteger(body.subStyleId)
    && Array.isArray(body.selectedPerkIds) && body.selectedPerkIds.length === 9 && body.selectedPerkIds.every((id) => Number.isSafeInteger(id) && id > 0 && id < 100_000)
  if (!ok) return 'refused'
  const lock = readLockfile()
  if (!lock) return 'client-closed'
  runeBusy = true
  lastRuneAt = now
  try {
    const [pagesR, invR] = await Promise.all([send(lock, 'GET', '/lol-perks/v1/pages', null), send(lock, 'GET', '/lol-perks/v1/inventory', null)])
    if (!pagesR || pagesR.status !== 200) return 'client-closed'
    const plan = importPlan(parseClientPages(pagesR.json), invR && invR.status === 200 ? parseOwnedPageCount(invR.json) : null, slot.get())
    if (plan === 'no-slot') return 'no-slot'
    if (plan.replaceId != null) {
      const del = await send(lock, 'DELETE', `/lol-perks/v1/pages/${Math.trunc(plan.replaceId)}`, null)
      if (!del || del.status < 200 || del.status >= 300) return 'refused'
      slot.set(null)
    }
    const post = await send(lock, 'POST', '/lol-perks/v1/pages', JSON.stringify({
      name: body.name, primaryStyleId: body.primaryStyleId, subStyleId: body.subStyleId, selectedPerkIds: body.selectedPerkIds.slice(0, 9), current: true,
    }))
    if (!post) return 'client-closed'
    if (post.status < 200 || post.status >= 300) return 'refused'
    // MB2: the next import replaces this page, and only this one.
    slot.set(parseCreatedPageId(post.json))
    return 'ok'
  } finally {
    runeBusy = false
  }
}

/** Tests only. */
export function resetLcuRuneStateForTests(): void { lastRuneAt = 0; runeBusy = false }
