/**
 * 10/12/2026 · Team .rofl replays (DECISIONS 10/12 « Replays .rofl d'équipe », report docs/prod/RAPPORT_ROFL_EQUIPE_10-12.md).
 * The rules are pure and tested in teamRoflCore.ts; this module does the I/O:
 *
 *  - sweep (after each game, and every 15 min): the app of a session's designated responsible looks at the recent games
 *    of its team sessions (planned or unplanned, customs included) that have no replay stored yet, asks its League
 *    client to download each one (POST /lol-replays/v1/rofls/{gameId}/download, within Riot's cap of 10 per hour),
 *    stores the file AS IT IS (Cyber RF2: never modified) in the private bucket team-rofls and writes its row (hash,
 *    size, version, patch). Only when the responsible turned the setting on (teamRoflAutoDownload, OFF by default,
 *    Cyber RF3).
 *  - purge: every replay of an older patch than the client's (or older than 30 days) is deleted, file then row, by an
 *    app allowed to (its uploader, a session manager).
 *  - launch: the coach's « Lancer le replay » on the session sheet. The file is downloaded, checked (size, SHA-256, header,
 *    version, same champions and length as the stored match), then handed to replayWatch.launchReplay, which copies it
 *    under the rebuilt name into the client's replay folder and opens it (LCU watch, or the game executable).
 * Only codes leave this module (no path, no puuid, no secret). Never throws to its callers.
 */
import { app, type BrowserWindow } from 'electron'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPrisma } from './database'
import { getSupabase, isCloudConfigured } from './cloud/supabase'
import { currentUserId } from './sync/syncService'
import { defaultReplayDir, readRoflFile } from './roflImport'
import { lcuDownloadReplay, lcuReplayConfiguration, lcuReplayMetadata, readLockfile } from './lcuClient'
import { launchReplay, type StoredGame } from './replayWatch'
import type { ReplayWatchCode } from './replayWatchCore'
import { participantsFromRofl, roflDurationSec } from './customGameImportCore'
import { parseRoflHeader, parseRoflMetadata, roflMetadataSpan, ROFL_HEAD_BYTES } from './roflCore'
import { replayLog } from './replayLog'
import { errorCode } from './replayPlayback'
import {
  availabilityOf, checkRoflForUpload, downloadBudget, downloadedFileProblem, gamesToDownload, patchOf, playStateOf, replayOfMatchId,
  roflMatchesMatchJson, sha256Hex, shouldPurge, storagePathOf, type CandidateGame, type DownloadAttempt, type RoflPlayState, type StoredRofl,
} from './teamRoflCore'

const BUCKET = 'team-rofls'
export const AUTO_DOWNLOAD_KEY = 'teamRoflAutoDownload'
const SWEEP_EVERY_MS = 15 * 60_000

// ── The setting (synced UserPreference, on by default) ───────────────────────────────────────────────────────────

async function activeUserId(): Promise<string | null> {
  const u = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true } }).catch(() => null)
  return u?.id ?? null
}

/** Cyber RF3: OFF until the responsible turns it on (it spends their Riot download quota and sends their files). */
export async function getAutoDownload(): Promise<boolean> {
  const userId = await activeUserId()
  if (!userId) return false
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: AUTO_DOWNLOAD_KEY } }, select: { value: true } }).catch(() => null)
  return row?.value === 'true'
}

export async function setAutoDownload(on: boolean): Promise<boolean> {
  const userId = await activeUserId()
  if (!userId) return on
  const value = on ? 'true' : 'false'
  await getPrisma().userPreference.upsert({
    where: { userId_key: { userId, key: AUTO_DOWNLOAD_KEY } },
    create: { userId, key: AUTO_DOWNLOAD_KEY, value },
    update: { value },
  })
  return on
}

// ── This PC's download history (Riot's cap counts per account; a small local file is enough) ─────────────────────

function stateFile(): string {
  const dir = join(app.getPath('userData'), 'team-rofls')
  mkdirSync(dir, { recursive: true })
  return join(dir, 'state.json')
}

function loadAttempts(): DownloadAttempt[] {
  try {
    const raw = JSON.parse(readFileSync(stateFile(), 'utf-8'))
    return Array.isArray(raw?.attempts)
      ? raw.attempts.filter((a: unknown): a is DownloadAttempt => !!a && typeof (a as DownloadAttempt).sessionGameId === 'string' && typeof (a as DownloadAttempt).at === 'number').slice(-200)
      : []
  } catch { return [] }
}

function saveAttempts(list: DownloadAttempt[]): void {
  try { writeFileSync(stateFile(), JSON.stringify({ attempts: list.slice(-200) })) } catch { /* best effort */ }
}

// ── Sweep: download and store ────────────────────────────────────────────────────────────────────────────────────

let sweeping: Promise<void> | null = null

/** One pass; concurrent calls share it. Never throws. */
export function sweepTeamRofls(): Promise<void> {
  if (sweeping) return sweeping
  sweeping = runSweep().catch((err) => replayLog(`team rofl sweep: failed (${errorCode(err)})`)).finally(() => { sweeping = null })
  return sweeping
}

async function runSweep(): Promise<void> {
  if (!isCloudConfigured() || !(await getAutoDownload())) return
  const uid = await currentUserId().catch(() => null)
  if (!uid || !readLockfile()) return
  const sb = getSupabase()
  const since = new Date(Date.now() - 3 * 24 * 3600_000).toISOString()
  // My sessions as responsible (the RLS limits the rows to my groups).
  const { data: sessions } = await sb.from('team_sessions').select('id, group_id').contains('responsible_user_ids', [uid]).gte('created_at', new Date(Date.now() - 30 * 24 * 3600_000).toISOString()).limit(50)
  if (!sessions?.length) return
  const groupOf = new Map((sessions as Array<{ id: string; group_id: string }>).map((s) => [s.id, s.group_id]))
  const { data: games } = await sb.from('team_session_games').select('id, session_id, match_id, created_at').in('session_id', [...groupOf.keys()]).gte('created_at', since).limit(100)
  if (!games?.length) return
  const ids = (games as Array<{ id: string }>).map((g) => g.id)
  const { data: rofls } = await sb.from('team_session_rofls').select('session_game_id').in('session_game_id', ids)
  const stored = new Set(((rofls ?? []) as Array<{ session_game_id: string }>).map((r) => r.session_game_id))
  const candidates: CandidateGame[] = (games as Array<{ id: string; session_id: string; match_id: string; created_at: string }>).map((g) => ({
    sessionGameId: g.id, sessionId: g.session_id, groupId: groupOf.get(g.session_id) ?? '', matchId: g.match_id, createdAt: g.created_at,
  })).filter((g) => g.groupId)
  const attempts = loadAttempts()
  const now = Date.now()
  const todo = gamesToDownload(candidates, stored, attempts, downloadBudget(attempts.map((a) => a.at), now), now)
  for (const g of todo) {
    attempts.push({ sessionGameId: g.sessionGameId, at: Date.now() })
    saveAttempts(attempts)
    const code = await downloadAndStore(g)
    replayLog(`team rofl ${g.matchId}: ${code}`)
  }
}

/** Waits for the client to have the file (it downloads in the background), 2 min at most. */
async function waitOnDisk(gameId: number): Promise<boolean> {
  for (let i = 0; i < 24; i++) {
    const state = availabilityOf(await lcuReplayMetadata(gameId))
    if (state === 'on-disk') return true
    if (state === 'gone') return false
    await new Promise((r) => setTimeout(r, 5_000))
  }
  return false
}

type StoreCode = 'stored' | 'gone' | 'not-on-disk' | 'refused' | 'bad-file' | 'upload-failed' | 'row-refused' | 'no-dir' | 'client-closed' | 'too-soon'

async function downloadAndStore(g: CandidateGame): Promise<StoreCode> {
  const target = replayOfMatchId(g.matchId)
  const dir = defaultReplayDir()
  if (!target) return 'bad-file'
  if (!dir) return 'no-dir'
  const file = join(dir, target.fileName)
  if (!existsSync(file)) {
    const state = availabilityOf(await lcuReplayMetadata(target.gameId))
    if (state === 'gone') return 'gone'
    if (state === 'downloadable') {
      const res = await lcuDownloadReplay(target.gameId)
      if (res === 'too-soon' || res === 'busy') return 'too-soon'
      if (res === 'client-closed') return 'client-closed'
      if (res !== 'ok') return 'refused'
    }
    if (!(await waitOnDisk(target.gameId)) || !existsSync(file)) return 'not-on-disk'
  }
  return storeFile(g, file)
}

async function storeFile(g: CandidateGame, file: string): Promise<StoreCode> {
  let bytes: Buffer
  let gameVersion: string
  try {
    // Re-read through the bounded reader first (plain file, .rofl, size), then the whole file, sent as it is.
    readRoflFile(file)
    bytes = readFileSync(file)
    gameVersion = checkRoflForUpload(bytes).gameVersion
  } catch (err) { replayLog(`team rofl ${g.matchId}: bad file (${errorCode(err)})`); return 'bad-file' }
  const patch = patchOf(gameVersion)
  if (!patch) return 'bad-file'
  const sb = getSupabase()
  const path = storagePathOf(g.groupId, g.sessionGameId)
  const row = {
    group_id: g.groupId, session_id: g.sessionId, session_game_id: g.sessionGameId, match_id: g.matchId,
    game_version: gameVersion, patch, size_bytes: bytes.length, sha256: sha256Hex(bytes),
  }
  // The row first: the bucket accepts only the path of a row the caller uploaded.
  const { error: rowErr } = await sb.from('team_session_rofls').insert(row)
  if (rowErr) return 'row-refused'
  const { error: upErr } = await sb.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/octet-stream', upsert: false })
  if (upErr) {
    await sb.from('team_session_rofls').delete().eq('session_game_id', g.sessionGameId)
    return 'upload-failed'
  }
  return 'stored'
}

// ── Purge at patch change ────────────────────────────────────────────────────────────────────────────────────────

/** Deletes the replays of my groups that no longer play (older patch than this client's) or are 30 days old. */
export async function purgeTeamRofls(): Promise<number> {
  if (!isCloudConfigured()) return 0
  try {
    const uid = await currentUserId().catch(() => null)
    if (!uid) return 0
    const conf = await lcuReplayConfiguration()
    const sb = getSupabase()
    const { data } = await sb.from('team_session_rofls').select('session_game_id, group_id, patch, created_at, uploaded_by').limit(500)
    let purged = 0
    for (const r of (data ?? []) as Array<{ session_game_id: string; group_id: string; patch: string; created_at: string; uploaded_by: string | null }>) {
      if (!shouldPurge({ patch: r.patch, createdAt: r.created_at }, conf?.gameVersion ?? null, Date.now())) continue
      // The file first (Storage API), then the row; both are refused by the server when this user may not.
      const { data: removed, error } = await sb.storage.from(BUCKET).remove([storagePathOf(r.group_id, r.session_game_id)])
      if (error || !removed?.length) continue
      await sb.from('team_session_rofls').delete().eq('session_game_id', r.session_game_id)
      purged++
    }
    if (purged) replayLog(`team rofl purge: ${purged} replay(s) of an older patch deleted`)
    return purged
  } catch (err) {
    replayLog(`team rofl purge: failed (${errorCode(err)})`)
    return 0
  }
}

// ── The sheet ────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SessionRoflView {
  sessionGameId: string
  patch: string
  sizeMb: number
  state: RoflPlayState
  createdAt: string
}

/** The replays of a session and whether this PC's client can play them. */
export async function sessionRofls(sessionId: string): Promise<{ rofls: SessionRoflView[]; clientPatch: string | null; autoDownload: boolean }> {
  const autoDownload = await getAutoDownload()
  if (!isCloudConfigured()) return { rofls: [], clientPatch: null, autoDownload }
  const [{ data }, conf] = await Promise.all([
    getSupabase().from('team_session_rofls').select('session_game_id, patch, size_bytes, created_at').eq('session_id', sessionId),
    lcuReplayConfiguration().catch(() => null),
  ])
  const clientVersion = conf?.gameVersion ?? null
  return {
    clientPatch: patchOf(clientVersion),
    autoDownload,
    rofls: ((data ?? []) as Array<{ session_game_id: string; patch: string; size_bytes: number; created_at: string }>).map((r) => ({
      sessionGameId: r.session_game_id, patch: r.patch, sizeMb: Math.round(r.size_bytes / 1e5) / 10,
      state: playStateOf(r.patch, clientVersion), createdAt: r.created_at,
    })),
  }
}

export type TeamRoflLaunchCode = ReplayWatchCode | 'no-replay' | 'download-failed' | 'hash' | 'size' | 'version'

/** « Lancer le replay » for one session game (see the header). */
export async function launchTeamRofl(sessionGameId: string, parent: BrowserWindow | null): Promise<TeamRoflLaunchCode> {
  if (!isCloudConfigured() || !/^[0-9a-f-]{36}$/i.test(sessionGameId)) return 'no-replay'
  const sb = getSupabase()
  const { data } = await sb.from('team_session_rofls')
    .select('session_game_id, group_id, match_id, patch, game_version, size_bytes, sha256, created_at, uploaded_by').eq('session_game_id', sessionGameId).maybeSingle()
  const r = data as null | { session_game_id: string; group_id: string; match_id: string; patch: string; game_version: string; size_bytes: number; sha256: string; created_at: string; uploaded_by: string | null }
  const target = replayOfMatchId(r?.match_id)
  if (!r || !target) return 'no-replay'
  const row: StoredRofl = { sessionGameId: r.session_game_id, matchId: r.match_id, patch: r.patch, gameVersion: r.game_version, sizeBytes: r.size_bytes, sha256: r.sha256, createdAt: r.created_at, uploadedBy: r.uploaded_by }

  const { data: blob, error } = await sb.storage.from(BUCKET).download(storagePathOf(r.group_id, r.session_game_id))
  if (error || !blob) { replayLog(`team rofl launch ${target.fileName}: download failed`); return 'download-failed' }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const problem = downloadedFileProblem(bytes, row)
  if (problem !== 'ok') { replayLog(`team rofl launch ${target.fileName}: ${problem}`); return problem === 'bad-file' ? 'bad-file' : problem }

  let meta
  try {
    const span = roflMetadataSpan(bytes.length, Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).readUInt32LE(bytes.length - 4))
    parseRoflHeader(bytes.subarray(0, ROFL_HEAD_BYTES))
    meta = parseRoflMetadata(Buffer.from(bytes.subarray(span.offset, span.offset + span.length)).toString('utf8'))
  } catch { return 'bad-file' }
  const { data: game } = await sb.from('team_session_games').select('match_json').eq('id', sessionGameId).maybeSingle()
  if (!roflMatchesMatchJson(meta, (game as { match_json?: unknown } | null)?.match_json ?? null)) { replayLog(`team rofl launch ${target.fileName}: mismatch`); return 'mismatch' }

  // A private copy (never in the replay folder directly): launchReplay checks it again, copies it under the rebuilt
  // name with COPYFILE_EXCL, checks the copy and opens it. The private copy is removed after.
  const dir = join(app.getPath('userData'), 'team-rofls')
  mkdirSync(dir, { recursive: true })
  const tmp = join(dir, target.fileName)
  try {
    writeFileSync(tmp, bytes)
    const stored: StoredGame = { sourceFile: target.fileName, durationSec: roflDurationSec(meta), participantsJson: JSON.stringify(participantsFromRofl(meta)) }
    return await launchReplay(stored, parent, tmp)
  } catch (err) {
    replayLog(`team rofl launch: failed (${errorCode(err)})`)
    return 'failed'
  } finally {
    try { unlinkSync(tmp) } catch { /* already gone */ }
  }
}

// ── Schedule ─────────────────────────────────────────────────────────────────────────────────────────────────────

let timer: NodeJS.Timeout | null = null

/** index.ts: the periodic sweep and purge (the first one 2 min after start). */
export function startTeamRoflScheduler(): void {
  if (timer) return
  const tick = () => { void sweepTeamRofls().then(() => purgeTeamRofls()) }
  setTimeout(tick, 2 * 60_000)
  timer = setInterval(tick, SWEEP_EVERY_MS)
}

/** After a team game: Riot's replay server needs a few minutes; one sweep 4 min later. */
export function sweepSoon(): void {
  setTimeout(() => { void sweepTeamRofls() }, 4 * 60_000)
}
