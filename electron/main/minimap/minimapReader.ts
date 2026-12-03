/**
 * The minimap reader's scheduler (02/12, DECISIONS « Oui, lance-la »; RAPPORT_02-12_precision_positions.md § 8).
 *
 * - After a game: a recording linked to a game whose timeline is cached is read in the background, one at a time, in a
 *   worker thread (minimapWorker.ts), ffmpeg below normal priority. Never during a game: a read stops the moment a game
 *   starts (`isInGame`) and is taken up again later from the start.
 * - Only recordings made since the reader first ran are read by itself; older ones wait for the user's backfill
 *   (`minimapBackfill`).
 * - The video is only ever an input of ffmpeg. What is kept: positions per second (minimapStore.ts), or why the read
 *   failed (then the engine keeps the timeline estimate). A failure is not retried for the same reader version.
 * - Cyber review 02/12 (docs/audits/CYBER_MINIMAP_02-12.md): the main process tracks every ffmpeg PID and kills them
 *   itself on a stop, a game start, a 30-minute limit and at quit (S1); only videos inside a recordings folder are read,
 *   links resolved, no network share (F1).
 */
import { Worker } from 'node:worker_threads'
import { app } from 'electron'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { getPrisma } from '../database'
import { getFfmpegBinaryPath } from '../recorder'
import { readMatch, readTimeline } from '../matchStore'
import { MINIMAP_SPEC } from './minimapCore'
import { championIconPath } from './minimapIcons'
import { ensureMinimapTables, loadRegistry, metaGet, metaSet, saveTrack, trackRows } from './minimapStore'
import type { MinimapReadResult } from './minimapRead'
import { PidTracker, scrubPath, videoPathAllowed } from './minimapProcess'

export interface MinimapReaderStatus {
  /** Games read, failed (with the reasons), waiting; and the one being read. */
  read: number
  failed: number
  failures: Record<string, number>
  pending: number
  /** Recordings older than the reader, readable through the backfill. */
  backfillable: number
  backfillRequested: boolean
  running: string | null
}

const FIRST_DELAY_MS = 90_000
const TICK_MS = 5 * 60_000
let deps: { isInGame: () => boolean } | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let running: { matchId: string; worker: Worker; stopped: string | null } | null = null
let stopping = false

interface Candidate { matchId: string; filePath: string; createdAt: Date }

/** Recordings with a video on disk, a game and a cached timeline, not read yet by this reader version. */
async function candidates(): Promise<{ auto: Candidate[]; older: Candidate[] }> {
  await ensureMinimapTables()
  const prisma = getPrisma()
  const done = new Set((await trackRows()).filter((r) => r.v === MINIMAP_SPEC.version).map((r) => r.matchId))
  const recs = await prisma.recording.findMany({
    where: { filePath: { not: null }, videoDeletedAt: null, gameId: { not: null } },
    select: { filePath: true, createdAt: true, game: { select: { matchId: true } } },
    orderBy: { createdAt: 'desc' },
  })
  const withTimeline = new Set((await prisma.matchCache.findMany({
    where: { matchId: { in: recs.map((r) => r.game?.matchId ?? '').filter(Boolean) }, timelineJson: { not: null } }, select: { matchId: true },
  })).map((r) => r.matchId))
  const list: Candidate[] = recs
    .filter((r) => r.game?.matchId && r.filePath && !done.has(r.game.matchId) && withTimeline.has(r.game.matchId))
    .map((r) => ({ matchId: r.game!.matchId, filePath: r.filePath!, createdAt: r.createdAt }))
  let since = await metaGet('since')
  if (!since) { since = new Date().toISOString(); await metaSet('since', since) }
  const backfill = (await metaGet('backfill')) === '1'
  const cut = Date.parse(since)
  return {
    auto: list.filter((c) => backfill || c.createdAt.getTime() >= cut),
    older: list.filter((c) => c.createdAt.getTime() < cut),
  }
}

/** Video second at which the game clock reads 0:00, first guess: the file's start (the recorder's UTC stamp in its name, else its creation time) against the game start. */
function offsetGuess(filePath: string, match: any): number {
  const stamp = filePath.match(/lol_(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/)
  let fileStart = stamp ? Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}Z`) : NaN
  if (!Number.isFinite(fileStart)) { try { fileStart = statSync(filePath).birthtimeMs } catch { /* none */ } }
  const start = Number(match?.info?.gameStartTimestamp)
  const guess = Number.isFinite(fileStart) && Number.isFinite(start) ? (start - fileStart) / 1000 : 60
  // A guess outside the plausible range (clock changes, edited files) falls back to a typical loading time.
  return guess > -120 && guess < 600 ? guess : 60
}

/** Global limit of one read (Cyber S1): past it the read is stopped and the worker ended. */
const READ_TIMEOUT_MS = 30 * 60_000
/** PIDs of the ffmpeg processes the worker runs (Cyber S1): the main process kills them itself when needed. */
const pids = new PidTracker()

/** The recordings folders a video may be read from (Cyber F1): the user's configured one, and the default one. */
async function recordingRoots(): Promise<string[]> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { recordingPath: true } }).catch(() => null)
  return [user?.recordingPath?.trim() || null, join(app.getPath('userData'), 'recordings')].filter((x): x is string => !!x)
}

/**
 * Stops the read in progress at once: the worker is told to kill its ffmpeg, the main process kills every tracked one
 * itself (tree), and the worker is ended. Synchronous up to the kills (safe in `before-quit`).
 */
function stopRead(why: string): void {
  const r = running
  if (!r) return
  r.stopped = why
  try { r.worker.postMessage({ kind: 'stop' }) } catch { /* the worker is gone */ }
  const n = pids.killAll()
  console.log(`[minimap] read of ${r.matchId} stopped (${why}), ${n} ffmpeg killed`)
  setTimeout(() => { void r.worker.terminate(); pids.killAll() }, 1_000).unref?.()
}

async function readOne(c: Candidate): Promise<void> {
  const ffmpeg = getFfmpegBinaryPath()
  if (!ffmpeg || !existsSync(c.filePath)) { await saveTrack(c.matchId, null, 'no-video', !ffmpeg ? 'ffmpeg missing' : 'video missing'); return }
  const allowed = videoPathAllowed(c.filePath, await recordingRoots())
  if (!allowed.ok) { await saveTrack(c.matchId, null, 'no-video', `refused: ${allowed.reason}`); return }
  const prisma = getPrisma()
  const match = await readMatch(prisma, c.matchId)
  const timeline = await readTimeline(prisma, c.matchId)
  if (!match || !timeline) return
  const icons: Record<string, string> = {}
  for (const p of match.info?.participants ?? []) { const f = await championIconPath(p.championName); if (f) icons[p.championName] = f }
  if (deps?.isInGame() || stopping) return
  const worker = new Worker(join(__dirname, 'minimapWorker.js'))
  const run: NonNullable<typeof running> = { matchId: c.matchId, worker, stopped: null }
  running = run
  const limit = setTimeout(() => stopRead('timeout'), READ_TIMEOUT_MS)
  const res = await new Promise<{ ok: boolean; res?: MinimapReadResult; error?: string }>((resolve) => {
    worker.on('message', (m: any) => {
      if (m?.kind === 'pid') pids.note(m)
      else if (m?.kind === 'done') resolve(m)
    })
    worker.once('error', (e) => resolve({ ok: false, error: e.message }))
    worker.once('exit', (code) => resolve({ ok: false, error: `worker exit ${code}` }))
    worker.postMessage({ kind: 'read', input: { ffmpeg, file: c.filePath, matchId: c.matchId, match, timeline, offsetGuessSec: offsetGuess(c.filePath, match), hwaccel: true, lowPriority: true, icons } })
  })
  clearTimeout(limit)
  running = null
  void worker.terminate()
  pids.killAll() // nothing should be left; if anything is, it goes now
  // Over the global limit: recorded as a failure, so a video that hangs ffmpeg is not tried again and again.
  if (run.stopped === 'timeout') { await saveTrack(c.matchId, null, 'ffmpeg-error', 'read over 30 min, stopped'); return }
  if (!res.ok || !res.res) { console.warn('[minimap] read failed:', c.matchId, res.error); return } // retried later
  const r = res.res
  // Stopped (a game started, the limit, the app quitting): nothing is kept; read again later, from the start.
  if (r.failure === 'stopped' || run.stopped) return
  const detail = scrubPath(r.track ? r.detail : `${r.failure}: ${r.detail}`, c.filePath)
  await saveTrack(c.matchId, r.track, r.track ? 'ok' : (r.failure ?? 'no-match'), detail)
  console.log(`[minimap] ${c.matchId}: ${r.track ? 'read' : 'failed'} (${detail}) in ${r.stats.seconds}s`)
  // 03/12: the team sessions' summaries of this game are read again with the minimap (the derived figures only).
  if (r.track) void import('../cloud/analyst').then((m) => m.refreshTeamSummariesForMatch(c.matchId)).catch(() => undefined)
}

async function tick(): Promise<void> {
  timer = null
  if (stopping) return
  let next = TICK_MS
  try {
    if (!running && !deps?.isInGame()) {
      const { auto } = await candidates()
      if (auto.length) { await readOne(auto[0]); next = 5_000 }
    }
  } catch (err) {
    console.warn('[minimap] tick failed:', (err as Error)?.message ?? err)
  }
  if (!stopping) timer = setTimeout(() => void tick(), next)
}

/** Starts the reader (once, at start-up): loads the stored readings into the engine, then reads in the background. */
export function startMinimapReader(d: { isInGame: () => boolean }): void {
  if (deps) return
  deps = d
  void loadRegistry().catch((err) => console.warn('[minimap] registry:', (err as Error)?.message ?? err))
  timer = setTimeout(() => void tick(), FIRST_DELAY_MS)
  // Safety net behind `minimapGameStarted` (called by the game detector): every 2 s.
  setInterval(() => { if (running && d.isInGame()) stopRead('game running') }, 2_000).unref?.()
}

/** A game just started (the game detector's onGameStart): the read in progress stops now, its ffmpeg killed. */
export function minimapGameStarted(): void {
  stopRead('game started')
}

/** At quit (`before-quit` and `window-all-closed`): stops the schedule and kills the read in progress, synchronously. */
export function stopMinimapReader(): void {
  stopping = true
  if (timer) { clearTimeout(timer); timer = null }
  stopRead('app quitting')
  pids.killAll()
}

/** The user's backfill: every recorded game with a timeline is read, oldest included, in the background. */
export async function minimapBackfill(): Promise<MinimapReaderStatus> {
  await metaSet('backfill', '1')
  if (!running && !timer) timer = setTimeout(() => void tick(), 1_000)
  else if (timer && !running) { clearTimeout(timer); timer = setTimeout(() => void tick(), 1_000) }
  return minimapStatus()
}

export async function minimapStatus(): Promise<MinimapReaderStatus> {
  const rows = (await trackRows()).filter((r) => r.v === MINIMAP_SPEC.version)
  const failures: Record<string, number> = {}
  for (const r of rows) if (r.status !== 'ok') failures[r.status] = (failures[r.status] ?? 0) + 1
  const { auto, older } = await candidates()
  const backfillRequested = (await metaGet('backfill')) === '1'
  return {
    read: rows.filter((r) => r.status === 'ok').length, failed: rows.filter((r) => r.status !== 'ok').length, failures,
    pending: auto.length, backfillable: backfillRequested ? 0 : older.length, backfillRequested, running: running?.matchId ?? null,
  }
}
