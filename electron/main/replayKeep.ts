/**
 * 03/12/2026 · « Garder en vidéo avant la mise à jour » (DECISIONS 03/12; pure rules in replayKeepCore.ts). The
 * replays of the patch that ends are played in the League client (« Lancer le replay », piste 3: same checks, same
 * single LCU POST, no other) and recorded with the existing recorder, one at a time:
 *   1. only when the client is idle (no game, no queue, no champion select: gameflow phase None or Lobby);
 *   2. the replay launched (replayWatch.launchReplay), the game detector told it is not a game (replayPlayback.ts);
 *   3. the recorder started once the replay window answers, game sound only (never the microphone: the room is not
 *      the game), at the speed the client plays it (×1: the client offers no other speed without changing its files);
 *   4. stopped at the end of the game (its length, read in the .rofl) or when the window closes; a queue or a game
 *      started meanwhile stops it and the replay waits for later;
 *   5. the video kept as a Recording (source « replay »), tied to the player's own game when there is one, and to the
 *      replay (ReplayVideo: match or outside series).
 * Nothing touches Vanguard, the game's files or settings. The queue survives a restart (the replay that was playing
 * starts again). The replay window is NOT closed by Ascend: the next replay waits until the player closes it (à vérifier
 * sur un vrai client: whether the client closes it by itself at the end).
 */
import { app, BrowserWindow, shell } from 'electron'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { getPrisma } from './database'
import { defaultReplayDir, readRoflFile } from './roflImport'
import { matchIdFromRoflName } from './roflCore'
import { participantsFromRofl } from './customGameImportCore'
import { launchReplay, type StoredGame } from './replayWatch'
import { lcuGameflowPhase, lcuReplayConfiguration } from './lcuClient'
import { liveClientGet } from './gameDetector'
import { getActiveRecorder } from './recorderBackend'
import { probeReadable, waitUntilReadable, type RecordingSettings } from './recorder'
import { replayLog } from './replayLog'
import { clearReplayPlaybackOnPhase, errorCode, setReplayPlayback } from './replayPlayback'
import {
  START_TIMEOUT_MS, cancelKeep, enqueueKeep, failKeep, finishKeep, keepPatchStatus, keepTick, nextKeep, parseKeepQueue, requeueKeep, retryKeep, startKeep, trashableOf,
  type KeepCandidate, type KeepItem, type KeepPatchStatus,
} from './replayKeepCore'

/** The Replays folder is listed up to this many files (newest first). */
const MAX_FOLDER_FILES = 300

export interface ReplayKeepView extends KeepPatchStatus {
  queue: Array<KeepItem & { candidate: KeepCandidate | null }>
  /** What the running replay is doing now. */
  phase: 'idle' | 'waiting-client' | 'launching' | 'recording' | 'saving' | 'waiting-close'
  /** The replay being recorded: when its recording started, and where the replay is (game time). */
  running: KeepRunning | null
  /** « Pause »: the queue waits where it is (the replay that was playing starts again from its start on « Reprendre »). */
  paused: boolean
  /** « Mettre en pause si je lance une partie »: always on (a queue, a champion select or a game stops the recording). */
  pausesForGames: true
  /** The .rofl of the Replays folder already kept as a video: they may go to the Recycle Bin (replayKeepTrash). */
  trashable: KeepCandidate[]
}

export interface KeepRunning { key: string; startedAt: number; gameTimeSec: number | null; durationSec: number }

// ── Candidates ─────────────────────────────────────────────────────────────────────────────────────────────────

interface FolderReplay { candidate: KeepCandidate; stored: StoredGame; source: string | null }

/** The replays of the client's Replays folder (own games, team imports): header and end-of-game data, bounded reads. */
function folderReplays(): FolderReplay[] {
  const dir = defaultReplayDir()
  if (!dir) return []
  let names: string[] = []
  try { names = readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.rofl')) } catch { return [] }
  const files = names.map((n) => {
    const path = join(dir, n)
    try { const st = lstatSync(path); return st.isFile() ? { n, path, at: st.mtimeMs } : null } catch { return null }
  }).filter((x): x is { n: string; path: string; at: number } => !!x).sort((a, b) => b.at - a.at).slice(0, MAX_FOLDER_FILES)
  const out: FolderReplay[] = []
  for (const f of files) {
    const matchId = matchIdFromRoflName(f.n)
    if (!matchId) continue
    try {
      const parsed = readRoflFile(f.path)
      const durationSec = Math.round(parsed.meta.gameLengthMs / 1000)
      out.push({
        candidate: { key: `match:${matchId}`, source: 'replays', matchId, externalGameId: null, fileName: f.n, gameVersion: parsed.header.gameVersion, durationSec, recorded: false },
        // The replay checks itself against its own scoreboard (case (a) of the launch: the file is already in place).
        stored: { sourceFile: f.n, durationSec, participantsJson: JSON.stringify(participantsFromRofl(parsed.meta)) },
        source: null,
      })
    } catch { /* not a readable replay: left out */ }
  }
  return out
}

interface ExternalReplay { candidate: KeepCandidate; gameId: string }

async function externalReplays(): Promise<ExternalReplay[]> {
  const rows = await getPrisma().externalGame.findMany({ select: { id: true, matchId: true, gameVersion: true, gameLengthMs: true, filePath: true } }).catch(() => [])
  return rows.map((r) => ({
    gameId: r.id,
    candidate: {
      key: `ext:${r.id}`, source: 'external' as const, matchId: r.matchId, externalGameId: r.id, fileName: basename(r.filePath),
      gameVersion: r.gameVersion, durationSec: Math.round(r.gameLengthMs / 1000), recorded: false,
    },
  }))
}

/** A video exists: kept from its replay, or the player's own game recorded live. */
async function markRecorded(candidates: KeepCandidate[]): Promise<KeepCandidate[]> {
  const prisma = getPrisma()
  const kept = new Set((await prisma.replayVideo.findMany({ select: { key: true } }).catch(() => [])).map((r) => r.key))
  const matchIds = [...new Set(candidates.map((c) => c.matchId).filter((m): m is string => !!m))]
  const live = matchIds.length
    ? new Set((await prisma.game.findMany({ where: { matchId: { in: matchIds }, recording: { filePath: { not: null } } }, select: { matchId: true } }).catch(() => [])).map((g) => g.matchId))
    : new Set<string>()
  return candidates.map((c) => ({ ...c, recorded: kept.has(c.key) || (!!c.matchId && c.source === 'replays' && live.has(c.matchId)) }))
}

async function allCandidates(): Promise<{ list: KeepCandidate[]; folder: Map<string, FolderReplay>; external: Map<string, ExternalReplay> }> {
  const folder = folderReplays()
  const external = await externalReplays()
  const list = await markRecorded([...folder.map((f) => f.candidate), ...external.map((e) => e.candidate)])
  return { list, folder: new Map(folder.map((f) => [f.candidate.key, f])), external: new Map(external.map((e) => [e.candidate.key, e])) }
}

// ── The queue (stored) ─────────────────────────────────────────────────────────────────────────────────────────

let queue: KeepItem[] = []
let loaded = false
let phase: ReplayKeepView['phase'] = 'idle'
let running = false
let cancelRequested = false
let paused = false
let pauseRequested = false
let runningInfo: KeepRunning | null = null
/** The player asked the run to stop: « Annuler » or « Pause ». */
const stopWanted = () => cancelRequested || pauseRequested
const queueFile = () => join(app.getPath('userData'), 'replay-keep-queue.json')

function load(): void {
  if (loaded) return
  loaded = true
  try {
    if (!existsSync(queueFile())) return
    const raw = JSON.parse(readFileSync(queueFile(), 'utf8'))
    queue = parseKeepQueue(Array.isArray(raw) ? raw : raw?.queue)
    paused = !Array.isArray(raw) && raw?.paused === true
  } catch { queue = [] }
}
function save(): void {
  try {
    const tmp = queueFile() + '.tmp'
    writeFileSync(tmp, JSON.stringify({ queue, paused }))
    renameSync(tmp, queueFile())
  } catch (err) { console.warn('[replay-keep] queue not saved:', errorCode(err)) }
}

/** What the screen shows: the patch status, the queue with its replays, and what the running one is doing. */
export async function replayKeepStatus(): Promise<ReplayKeepView> {
  load()
  const [{ list }, conf] = await Promise.all([allCandidates(), lcuReplayConfiguration().catch(() => null)])
  const byKey = new Map(list.map((c) => [c.key, c]))
  return {
    ...keepPatchStatus(list, conf?.gameVersion ?? null, !!conf?.patching),
    queue: queue.map((q) => ({ ...q, candidate: byKey.get(q.key) ?? null })),
    phase, running: runningInfo, paused, pausesForGames: true, trashable: trashableOf(list),
  }
}

function changed(): void {
  void replayKeepStatus().then((view) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('replay-keep:changed', view)
  }).catch(() => {})
}

/** « Relire et enregistrer » these replays (keys from replayKeepStatus). */
export async function enqueueReplayKeep(keys: string[]): Promise<{ queued: number }> {
  load()
  // Cyber R2: only the replays this PC lists (its Replays folder, its outside series), 200 at most.
  const known = new Set((await allCandidates()).list.map((c) => c.key))
  const asked = [...new Set(keys)].filter((k) => known.has(k)).slice(0, KEEP_ENQUEUE_MAX)
  const before = queue.filter((q) => q.state === 'pending').length
  queue = enqueueKeep(queue, asked, Date.now())
  replayLog(`keep: ${asked.length} replay(s) asked${asked.length < keys.length ? ` (${keys.length - asked.length} unknown or over ${KEEP_ENQUEUE_MAX}, left out)` : ''}, ${queue.filter((q) => q.state === 'pending').length} waiting`)
  save()
  changed()
  void pump()
  return { queued: queue.filter((q) => q.state === 'pending').length - before }
}

/** Cyber R2: the most replays one call may add. */
export const KEEP_ENQUEUE_MAX = 200

/** « Annuler »: the waiting replays leave the run; the one recording stops now and its partial video is deleted. */
export function cancelReplayKeep(): void {
  load()
  cancelRequested = running
  queue = cancelKeep(queue)
  replayLog(`keep: canceled${running ? ' (the replay being recorded stops)' : ''}`)
  save()
  changed()
}

/**
 * « Pause » / « Reprendre »: paused, the queue stays where it is; the replay being recorded stops now (its partial video
 * deleted) and plays again from its start on « Reprendre ».
 */
export function setReplayKeepPaused(on: boolean): void {
  load()
  paused = on
  pauseRequested = on && running
  replayLog(`keep: ${on ? 'paused' : 'resumed'}`)
  save()
  changed()
  if (!on) void pump()
}

/**
 * The .rofl of a patch already kept as a video go to the Recycle Bin (never deleted for good): only files of the
 * client's Replays folder (an outside series' file is the user's own, never touched), a plain file inside that folder,
 * and only when the kept video file is still on the disk.
 */
export async function trashKeptReplays(patch: string): Promise<{ trashed: number; skipped: number }> {
  const dirRaw = defaultReplayDir()
  if (!dirRaw) return { trashed: 0, skipped: 0 }
  let dir: string
  try { dir = realpathSync.native(dirRaw) } catch { return { trashed: 0, skipped: 0 } }
  const { list } = await allCandidates()
  const prisma = getPrisma()
  let trashed = 0
  let skipped = 0
  for (const c of trashableOf(list, patch)) {
    const path = join(dir, c.fileName)
    try {
      const st = lstatSync(path)
      if (!st.isFile() || st.isSymbolicLink() || realpathSync.native(dirname(realpathSync.native(path))).toLowerCase() !== dir.toLowerCase()) { skipped++; continue }
      // The video must really be there: kept from the replay, or the game's own recording.
      const kept = await prisma.replayVideo.findUnique({ where: { key: c.key } }).catch(() => null)
      const rec = kept
        ? await prisma.recording.findUnique({ where: { id: kept.recordingId }, select: { filePath: true } }).catch(() => null)
        : c.matchId ? (await prisma.game.findUnique({ where: { matchId: c.matchId }, select: { recording: { select: { filePath: true } } } }).catch(() => null))?.recording ?? null : null
      if (!rec?.filePath || !existsSync(rec.filePath)) { skipped++; continue }
      await shell.trashItem(path)
      trashed++
    } catch { skipped++ }
  }
  replayLog(`keep: patch ${patch}: ${trashed} replay(s) moved to the Recycle Bin, ${skipped} left`)
  changed()
  return { trashed, skipped }
}

export function retryReplayKeep(key: string): void {
  load()
  queue = retryKeep(queue, key, Date.now())
  save()
  changed()
  void pump()
}

// ── The runner ─────────────────────────────────────────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let timer: NodeJS.Timeout | null = null

/** The phases during which a replay must not start, or stops: a game, a queue, a champion select. */
const BUSY_PHASES = new Set(['Matchmaking', 'ReadyCheck', 'ChampSelect', 'GameStart', 'InProgress', 'Reconnect', 'PreEndOfGame'])

async function gameTimeNow(): Promise<number | null> {
  const r = await liveClientGet<{ gameTime?: number }>('/liveclientdata/gamestats')
  return r.ok ? Number(r.data?.gameTime ?? 0) : null
}

async function recordingSettings(): Promise<RecordingSettings> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true } })
  return {
    recordingPath: user?.recordingPath, recordQuality: user?.recordQuality, recordFps: user?.recordFps, recordEncoder: user?.recordEncoder,
    audioDesktopEnabled: user?.recordAudioDesktop ?? true, audioDesktopDevice: user?.recordAudioDesktopDevice ?? null,
    // Never the microphone: a replay's sound is the game's.
    audioMicEnabled: false, audioMicDevice: null,
  }
}

/** Plays and records the due replays, one at a time. Never throws. */
async function pump(): Promise<void> {
  if (running) return
  running = true
  try {
    for (;;) {
      load()
      if (paused) break
      const item = nextKeep(queue, Date.now())
      if (!item) break
      replayLog(`keep ${item.key}: start (attempt ${item.attempts + 1})`)
      const code = await runOne(item)
      replayLog(`keep ${item.key}: ${code}`)
      if (code === 'ok') queue = finishKeep(queue, item.key)
      else if (code === 'canceled') { /* already canceled by cancelReplayKeep */ }
      else if (code === 'paused') queue = requeueKeep(queue, item.key)
      else queue = failKeep(queue, item.key, code, Date.now())
      save()
      changed()
    }
  } catch (err) {
    console.warn('[replay-keep] run failed:', errorCode(err))
  } finally {
    running = false
    cancelRequested = false
    pauseRequested = false
    runningInfo = null
    phase = 'idle'
    changed()
    schedule()
  }
}

/** The next try of a waiting replay (a client busy, closed…). */
function schedule(): void {
  if (timer) { clearTimeout(timer); timer = null }
  const next = queue.filter((q) => q.state === 'pending' && q.nextAt).map((q) => q.nextAt as number)
  if (next.length === 0 || paused) return
  timer = setTimeout(() => { void pump() }, Math.max(1000, Math.min(...next) - Date.now()))
}

async function runOne(item: KeepItem): Promise<string> {
  const { folder, external } = await allCandidates()
  const f = folder.get(item.key)
  const e = external.get(item.key)
  const candidate = f?.candidate ?? e?.candidate
  if (!candidate) return 'bad-file'

  phase = 'waiting-client'
  changed()
  const gf = await lcuGameflowPhase().catch(() => null)
  replayLog(`keep ${item.key}: client phase ${gf ?? 'closed'}`)
  if (gf === null) return 'client-closed'
  if (BUSY_PHASES.has(gf)) return 'in-game'

  phase = 'launching'
  queue = startKeep(queue, item.key)
  save()
  changed()
  let stored: StoredGame | null = f?.stored ?? null
  let source: string | null = null
  if (e) {
    // An outside replay: its original file when it is still the same, through the outside series' own launch rules.
    const g = await getPrisma().externalGame.findUnique({ where: { id: e.gameId } })
    if (!g?.matchId) return 'no-file-name'
    const parsed = (() => { try { return readRoflFile(g.filePath) } catch { return null } })()
    if (!parsed) return 'bad-file'
    stored = { sourceFile: `${g.matchId.replace('_', '-')}.rofl`, durationSec: Math.round(g.gameLengthMs / 1000), participantsJson: JSON.stringify(participantsFromRofl(parsed.meta)) }
    source = parsed.size === g.fileSize ? g.filePath : null
  }
  const launched = await launchReplay(stored, null, source)
  if (launched !== 'ok') return launched

  // The replay window answers once the client has loaded it.
  const t0 = Date.now()
  let startGameTime: number | null = null
  while (Date.now() - t0 < START_TIMEOUT_MS) {
    if (stopWanted()) return pauseRequested ? 'paused' : 'canceled'
    startGameTime = await gameTimeNow()
    if (startGameTime !== null) break
    await sleep(2000)
  }
  if (startGameTime === null) {
    // Cyber R1: no replay window, so no mark (it would hide the next real game).
    setReplayPlayback(false)
    replayLog(`keep ${item.key}: the replay window never answered (${START_TIMEOUT_MS / 1000} s)`)
    return 'no-start'
  }
  replayLog(`keep ${item.key}: replay window answers after ${Math.round((Date.now() - t0) / 1000)} s (game time ${Math.round(startGameTime)} s, game length ${candidate.durationSec} s)`)

  const recorder = getActiveRecorder()
  const path = await recorder.startRecording(await recordingSettings()).catch(() => null)
  if (!path) { replayLog(`keep ${item.key}: the recorder did not start`); return 'recorder' }
  replayLog(`keep ${item.key}: recording ${basename(path)}`)
  phase = 'recording'
  const recStart = Date.now()
  runningInfo = { key: item.key, startedAt: recStart, gameTimeSec: startGameTime, durationSec: candidate.durationSec }
  changed()
  let stop: ReturnType<typeof keepTick> = 'continue'
  let lastPhaseCheck = 0
  for (;;) {
    await sleep(2000)
    const gt = await gameTimeNow()
    stop = keepTick(gt, candidate.durationSec, recStart, Date.now(), stopWanted())
    if (runningInfo) {
      runningInfo = { ...runningInfo, gameTimeSec: gt }
      progress(runningInfo)
    }
    if (stop === 'continue' && Date.now() - lastPhaseCheck > 10_000) {
      lastPhaseCheck = Date.now()
      // A queue or a game started meanwhile: stop, and play this replay again later.
      const now = (await lcuGameflowPhase().catch(() => null)) ?? ''
      if (BUSY_PHASES.has(now)) { stop = 'stop-canceled'; replayLog(`keep ${item.key}: client phase ${now} during the recording, stopped (played again later)`) }
      // Cyber R1: a real game's phase clears the mark now (the detector must see that game).
      if (clearReplayPlaybackOnPhase(now)) replayLog(`keep ${item.key}: real game phase ${now}, replay mark cleared`)
    }
    if (stop !== 'continue') break
  }

  phase = 'saving'
  changed()
  replayLog(`keep ${item.key}: stop (${stop}) after ${Math.round((Date.now() - recStart) / 1000)} s`)
  const stopPath = recorder.stopRecording()
  await recorder.waitForDone(90_000).catch(() => {})
  const finalPath = recorder.getPendingRecording() ?? stopPath ?? path
  recorder.clearPendingRecording()
  const discard = () => { try { if (finalPath && existsSync(finalPath)) unlinkSync(finalPath) } catch { /* left in the folder */ } }

  runningInfo = null
  if (stop === 'stop-canceled' || stop === 'stop-timeout' || (stop === 'stop-closed' && candidate.durationSec - (await probeDuration(finalPath)) > 30)) {
    discard()
    if (stop === 'stop-canceled') return pauseRequested ? 'paused' : cancelRequested ? 'canceled' : 'in-game'
    return stop === 'stop-timeout' ? 'timeout' : 'closed-early'
  }
  const dur = await probeDuration(finalPath)
  if (!finalPath || dur <= 0 || finalPath.toLowerCase().endsWith('.webm')) { discard(); return 'empty-video' }
  replayLog(`keep ${item.key}: video ${basename(finalPath)} ${Math.round(dur)} s`)
  await persist(candidate, finalPath, dur, startGameTime)

  // The client keeps the window at the end screen: the next replay waits until it is closed.
  phase = 'waiting-close'
  changed()
  replayLog(`keep ${item.key}: waiting for the replay window to close`)
  const closeStart = Date.now()
  while ((await gameTimeNow()) !== null && Date.now() - closeStart < 6 * 60 * 60 * 1000) {
    if (stopWanted()) break
    await sleep(3000)
  }
  return 'ok'
}

/** Where the replay being recorded is, pushed every 2 s (the screen's progress bar). */
function progress(r: KeepRunning): void {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('replay-keep:progress', r)
}

async function probeDuration(path: string | null): Promise<number> {
  if (!path || !existsSync(path)) return 0
  const p = await probeReadable(path).catch(() => ({ ok: false, durationSec: 0 }))
  if (p.ok) return p.durationSec ?? 0
  return waitUntilReadable(path, { timeoutMs: 60_000, intervalMs: 2_000 }).catch(() => 0)
}

/** The video, kept: a Recording (source « replay »), tied to the player's own game when it has none yet, and the replay's link. */
async function persist(c: KeepCandidate, filePath: string, durationSec: number, startGameTime: number): Promise<void> {
  const prisma = getPrisma()
  const own = c.matchId ? await prisma.game.findUnique({ where: { matchId: c.matchId }, select: { id: true, recording: { select: { id: true } } } }).catch(() => null) : null
  const rec = await prisma.recording.create({
    data: {
      filePath, source: 'replay', duration: Math.round(durationSec),
      // eventSync: video time = game time - offset (the recording started at this game time).
      startOffsetSec: Math.max(0, startGameTime),
      ...(own && !own.recording ? { gameId: own.id } : {}),
    },
  })
  await prisma.replayVideo.upsert({
    where: { key: c.key },
    create: { key: c.key, matchId: c.matchId, externalGameId: c.externalGameId, recordingId: rec.id, gameVersion: c.gameVersion, durationSec: c.durationSec },
    update: { recordingId: rec.id, gameVersion: c.gameVersion, durationSec: c.durationSec },
  })
  console.log(`[replay-keep] ${c.key} kept → recording ${rec.id}${own && !own.recording ? ' (tied to the game)' : ''}`)
  replayLog(`keep ${c.key}: kept as recording ${rec.id}${own && !own.recording ? ', tied to the game' : ''}${c.externalGameId ? ', tied to the outside series' : ''}`)
}

/** At start-up: a queue left with waiting replays goes on (a replay that was playing starts again). */
export function resumeReplayKeep(): void {
  load()
  if (!paused && queue.some((q) => q.state === 'pending')) { schedule(); void pump() }
}
