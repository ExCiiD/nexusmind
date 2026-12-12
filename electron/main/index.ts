import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron'

// Test isolation: E2E runs point userData (recordings, thumbnails, keychain,
// logs) at a temp folder. All getPath('userData') calls are lazy, so setting
// it here — before app 'ready' — covers every module.
if (process.env.NEXUSMIND_USER_DATA) {
  app.setPath('userData', process.env.NEXUSMIND_USER_DATA)
}

// Suppress Chromium GPU shader disk-cache errors on Windows (access-denied / cache locked).
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache')

// Force Chromium screen/window/desktop capture to use Windows Graphics Capture (WGC)
// instead of the legacy DXGI Desktop Duplication API. DXGI is fragile to
// fullscreen-exclusive presentation mode changes in LoL and returns HRESULT
// 0x887A0026 (DXGI_ERROR_ACCESS_LOST) on every transition — each failed capture
// is a dropped frame in the MediaRecorder stream, producing the "every-other-frame"
// stutter seen in VODs. WGC survives those transitions gracefully (same API as
// Xbox Game Bar / OBS "Window Capture (WGC)"). Flags must be set before
// app.whenReady(); multiple --enable-features switches are merged by Chromium.
app.commandLine.appendSwitch(
  'enable-features',
  'AllowWgcScreenCapturer,AllowWgcWindowCapturer,AllowWgcDesktopCapturer'
)

import { join } from 'path'
import { createReadStream, statSync, readFileSync, existsSync } from 'fs'
import { setTranscriptionGameCheck } from './transcription'
import { resumeMinimizedAfterUpdate, setupAutoUpdater, traceStartup } from './autoUpdate'
import { initDatabase, getPrisma, compressOldBackups } from './database'
import { invalidateMatchIds, initMatchIdsPersistence } from './matchIdsCache'
import { GameDetector } from './gameDetector'
import { recordingManager, isFfmpegAvailable, generateThumbnailForRecording, mergeAudioIntoVideo, waitUntilReadable, probeReadable, type RecordingSettings } from './recorder'
import { wgcRecorder } from './wgcRecorder'
import { RECORDER_BACKEND, getActiveRecorder } from './recorderBackend'
import { resolveMicDeviceName } from './audio'
import { bringToFront, enterRecordingBackground, leaveRecordingBackground } from './windowFocus'
import { registerAuthHandlers } from './ipc/auth.ipc'
import { registerSessionHandlers, startAutoSession } from './ipc/session.ipc'
import { registerReviewHandlers } from './ipc/review.ipc'
import { registerAssessmentHandlers } from './ipc/assessment.ipc'
import { registerAnalyticsHandlers } from './ipc/analytics.ipc'
import { registerStatsHandlers, prefetchGameAnalysis, backfillLanePhaseReports } from './ipc/stats.ipc'
import { recoverStrandedGames } from './strandedGames'
import { backfillReviewProgress } from './reviewProgress'
import { repairLocalCustomPositions } from './customPositionsRepair'
import { registerReviewProgressHandlers } from './ipc/reviewProgress.ipc'
import { catchUpRecentGames } from './gameCatchUp'
import { registerRealtimeHandlers } from './cloud/realtime'
import { installPerfLog } from './perfLog'
import { getMicProcessing, registerPreferencesHandlers } from './ipc/preferences.ipc'
import { DEFAULT_MIC_PROCESSING } from '../../src/lib/micProcessingPref'
import { withRiotPriority } from './riotPriority'
import { registerAccountHandlers } from './ipc/account.ipc'
import { initAccountRegions, registerAccountRegionHandlers } from './accountRegions'
import { registerDevHandlers } from './ipc/dev.ipc'
import { registerRecordingHandlers, backfillOrphanRecordings } from './ipc/recording.ipc'
import { registerRoflHandlers } from './ipc/rofl.ipc'
import { registerExternalReviewHandlers } from './ipc/externalReview.ipc'
import { registerShareHandlers } from './ipc/share.ipc'
import { registerCoachingHandlers } from './ipc/coaching.ipc'
import { registerYoutubeHandlers } from './ipc/youtube.ipc'
import { registerYoutubeRelay } from './youtubeRelay'
import { queueAutoUpload, queueSessionPov, registerYoutubeAutoUpload } from './youtubeAutoUpload'
import { registerBackupHandlers } from './ipc/backup.ipc'
import { registerTeamHandlers, refreshAutoTiers } from './ipc/team.ipc'
import { registerWeeklyAwardsHandlers } from './ipc/weeklyAwards.ipc'
import { startWeeklyAwards } from './weeklyAwards'
import { startIdentityRefresh } from './cloud/collab'
import { attachWindow, claimSingleInstance, registerLaunchAtLoginHandlers, startedHidden } from './launchAtLogin'

// One Ascend at a time: a second launch shows the running one (launchAtLogin.ts).
const isPrimaryInstance = claimSingleInstance()
if (!isPrimaryInstance) {
  traceStartup(`another instance runs: this one quits (argv ${process.argv.slice(1).join(' ')})`)
  app.quit()
}
import { registerMistakeHandlers } from './ipc/mistakes.ipc'
import { recheckAutoDoveTowerOnce } from './mistakeAutoDetect'
import { registerMicroReviewHandlers, ensureGameAnalysis } from './ipc/microReview.ipc'
import { currentRecordingFinalize, trackRecordingFinalize } from './recordingFinalizeState'
import { setLiveTeamSessionsProvider, sessionsTakingCustoms } from './teamRoutingCore'
import { importCustomFromLcu, recoverCustomsFromLcu, type LcuImportResult } from './lcuImport'
import { getLiveSessionsCached } from './sync/syncService'
import { registerBookmarkHandlers } from './ipc/bookmarks.ipc'
import { registerDataHandlers } from './ipc/data.ipc'
import { registerCloudHandlers } from './ipc/cloud.ipc'
import { isCloudConfigured, getSupabase, retryPendingSecretDeletes } from './cloud/supabase'
import { listMyLiveSessions, reportSessionGame } from '../../src/lib/teamSessionsCore'
import { uploadTeamMatchJson } from './teamMatchUpload'
import { afterSessionGame, setTeamPromptSender } from './unplannedTeamSession'
import { startTeamRoflScheduler, sweepSoon as sweepTeamRoflsSoon } from './teamRofl'
import { registerTeamRoflHandlers } from './ipc/teamRofl.ipc'
import { reportableLiveSessions } from '../../src/lib/unplannedTeamSessionCore'
import { startSessionAutoClose } from './sessionAutoClose'
import { minimapGameStarted, startMinimapReader, stopMinimapReader } from './minimap/minimapReader'
import { startMatchCachePurge } from './matchCachePurge'
import { registerVideoRetentionHandlers, startVideoRetention, scheduleVideoPurgeSoon } from './videoRetention'
import { removeObsoleteFiles } from './storageCleanup'
import { registerSyncHandlers } from './ipc/sync.ipc'
import { registerAssistantHandlers } from './assistant/assistant.ipc'
import { startSyncService } from './sync/syncService'
import { registerCollabHandlers } from './ipc/collab.ipc'
import { registerTryoutsHandlers } from './ipc/tryouts.ipc'
import { registerStaffLinksHandlers } from './ipc/staffLinks.ipc'
import { registerTeamEvalHandlers } from './ipc/teamEval.ipc'
import { registerTeamFollowupHandlers } from './ipc/teamFollowup.ipc'
import { registerTournamentsHandlers } from './ipc/tournaments.ipc'
import { registerTournamentCardsHandlers } from './ipc/tournamentCards.ipc'
import { registerPlayerProfileHandlers } from './ipc/playerProfile.ipc'
import { installStaffXpHook, registerStaffXpHandlers, startStaffXpSync } from './staffXp'
import { registerBracketDeepLink } from './bracketDeepLink'
import { registerSessionPovsHandlers } from './ipc/sessionPovs.ipc'
import { registerTeamMistakeLabHandlers } from './ipc/teamMistakeLab.ipc'
import { registerReviewDismissalsHandlers } from './ipc/reviewDismissals.ipc'
import { startTeamLabSchedule } from './teamLabPublish'
import { registerExternalRoflHandlers } from './ipc/externalRofl.ipc'
import { registerReplayKeepHandlers } from './ipc/replayKeep.ipc'
import { resumeReplayKeep } from './replayKeep'
import { replayKeepOn, replayLaunchOn } from '../../src/lib/featureFlags'
import { replayLog } from './replayLog'
import { registerCollectiveStatsHandlers } from './ipc/collectiveStats.ipc'
import { registerAwardCardHandlers } from './ipc/awardCard.ipc'
import { shareExistingVods } from './gameVodShare'
import { registerTaskRequestHandlers } from './ipc/taskRequests.ipc'
import { registerRecordingContextHandlers } from './ipc/recordingContext.ipc'
import { registerRefonteDataHandlers } from './ipc/refonte.ipc'
import { registerTeamSessionHandlers } from './ipc/teamSession.ipc'
import { registerTeamSessionReviewHandlers } from './ipc/teamSessionReview.ipc'
import { registerTranscriptionHandlers } from './ipc/transcription.ipc'
import { registerFeedbackHandlers } from './ipc/feedback.ipc'
import { registerNotificationsHandlers } from './ipc/notifications.ipc'
import { registerTeamShareHandlers } from './ipc/teamShare.ipc'
import { registerLftHandlers } from './ipc/lft.ipc'
import { registerPersonalReviewHandlers } from './ipc/personalReview.ipc'
import { registerMatchupsHandlers } from './ipc/matchups.ipc'
import { registerDraftFileHandlers } from './ipc/draftFiles.ipc'
import { registerStatsExportHandlers } from './ipc/statsExport.ipc'
import { registerInputDisplayHandlers } from './ipc/inputDisplay.ipc'
import { discardInputTrack, saveInputTrack, startInputCapture, stopInputCapture } from './inputCapture'
import { startMatchupRunesWatcher } from './matchupRunes'
import { startMatchupLive } from './matchupLive'
import { registerAnalystHandlers } from './ipc/analyst.ipc'
import { registerDraftLibraryHandlers } from './ipc/draftLibrary.ipc'
import { registerDraftPrepHandlers } from './ipc/draftPrep.ipc'
import { seedBuiltInMistakeTags } from './seeds/mistakeTags'
import { isMediaPathAllowed } from './mediaAccess'

/** Resolves DB recording id for post-game navigation (path normalization + latest-capture fallback). */
async function resolveCaptureRecordingIdForGameEnd(
  matchData: { game?: { id: string } | null },
  pendingPath: string | null,
): Promise<string | undefined> {
  const prisma = getPrisma()
  if (matchData.game?.id) {
    const rec = await prisma.recording.findFirst({ where: { gameId: matchData.game.id } })
    return rec?.id ?? undefined
  }
  const norm = (p: string) => p.replace(/\\/g, '/').toLowerCase()
  if (pendingPath) {
    const exact = await prisma.recording.findFirst({ where: { filePath: pendingPath } })
    if (exact?.id) return exact.id
    const n = norm(pendingPath)
    const recent = await prisma.recording.findMany({
      where: { gameId: null },
      orderBy: { createdAt: 'desc' },
      take: 32,
    })
    const hit = recent.find((r) => r.filePath && norm(r.filePath) === n)
    if (hit?.id) return hit.id
  }
  const fallback = await prisma.recording.findFirst({
    where: { gameId: null, source: 'capture' },
    orderBy: { createdAt: 'desc' },
  })
  return fallback?.id ?? undefined
}

// Register before app is ready — allows the renderer to load local files via nxm:// URLs
// This bypasses the cross-origin restriction that blocks file:// in dev mode
protocol.registerSchemesAsPrivileged([{
  scheme: 'nxm',
  privileges: { secure: true, supportFetchAPI: true, stream: true },
}])

let mainWindow: BrowserWindow | null = null
let gameDetector: GameDetector | null = null

/**
 * Tracks the pending `setTimeout` that defers ffmpeg spawn after `onGameStart`.
 *
 * Why we defer: ddagrab (DXGI Desktop Duplication) is killed by
 * `DXGI_ERROR_ACCESS_LOST` whenever the game changes its swap-chain presentation
 * mode. On LoL, that transition happens around the loading-screen → in-game
 * switch (~15-25 s after our Live Client API first responds). Starting capture
 * before this transition is terminal: ddagrab stops producing frames but
 * ffmpeg keeps running because the audio dshow input keeps the process alive,
 * resulting in a VOD frozen on the last captured loading-screen frame for
 * the whole game duration.
 *
 * By waiting 30 s, we start ddagrab on an already-stable flip-model session
 * that no longer transitions. Trade-off: we lose the first 30 s of recording,
 * but this is purely loading + spawn + late buy phase (no gameplay worth
 * reviewing post-match).
 */
let deferredRecordingStart: ReturnType<typeof setTimeout> | null = null
const RECORDING_START_DELAY_MS = 30_000

// ── System audio capture (WASAPI loopback via native-audio-node — bypasses Chromium entirely) ──
let _sysAudioRecorder: InstanceType<typeof import('native-audio-node').SystemAudioRecorder> | null = null
let _sysAudioChunks: Buffer[] = []
interface SysAudioMeta { sampleRate: number; channelsPerFrame: number; encoding: string }
let _sysAudioMeta: SysAudioMeta | null = null

async function startSystemAudioCapture(): Promise<void> {
  if (_sysAudioRecorder) return
  try {
    const nativeAudio = await import('native-audio-node')
    const { SystemAudioRecorder, listAudioDevices } = nativeAudio
    _sysAudioChunks = []
    _sysAudioMeta = null

    // Forcing 44 100 Hz when the default output runs at 48 000 Hz triggers an
    //   internal WASAPI resample that produces audible crackling on system audio.
    //   Detect the native device rate and honour it.
    let nativeRate = 48000
    try {
      const devices = listAudioDevices()
      const defaultOut = devices.find((d) => d.isOutput && d.isDefault)
      if (defaultOut?.sampleRate && defaultOut.sampleRate > 0) nativeRate = defaultOut.sampleRate
    } catch { /* fallback to 48000 */ }

    _sysAudioRecorder = new SystemAudioRecorder({
      sampleRate: nativeRate,
      chunkDurationMs: 200,
      stereo: true,
      emitSilence: true,
    })

    _sysAudioRecorder.on('metadata', (meta) => {
      _sysAudioMeta = { sampleRate: meta.sampleRate, channelsPerFrame: meta.channelsPerFrame, encoding: meta.encoding }
      console.log(`[audio] System audio format: ${meta.encoding} ${meta.sampleRate}Hz ${meta.channelsPerFrame}ch`)
    })

    _sysAudioRecorder.on('data', (chunk) => {
      _sysAudioChunks.push(chunk.data)
    })

    _sysAudioRecorder.on('error', (err) => {
      console.error('[audio] System audio capture error:', err)
    })

    await _sysAudioRecorder.start()
    console.log('[audio] System audio capture started (WASAPI loopback)')
  } catch (err) {
    console.error('[audio] Failed to start system audio capture:', err)
    _sysAudioRecorder = null
  }
}

interface SystemAudioResult { buffer: Buffer; encoding: string; sampleRate: number; channels: number }

async function stopSystemAudioCapture(): Promise<SystemAudioResult | null> {
  if (!_sysAudioRecorder) return null
  try {
    await _sysAudioRecorder.stop()
  } catch { /* ignore stop errors */ }
  _sysAudioRecorder = null

  if (_sysAudioChunks.length === 0 || !_sysAudioMeta) {
    console.warn('[audio] System audio capture returned no data')
    return null
  }

  const buffer = Buffer.concat(_sysAudioChunks)
  const result: SystemAudioResult = {
    buffer,
    encoding: _sysAudioMeta.encoding,
    sampleRate: _sysAudioMeta.sampleRate,
    channels: _sysAudioMeta.channelsPerFrame,
  }
  _sysAudioChunks = []
  _sysAudioMeta = null
  return result
}

/** GameDetector's onGameEnriched fires once match-v5 enrichment of a
 *  locally-finished game completes. If the signed-in user currently has a
 *  live team session (Phase 3, Planning rework), report the matchId into it
 *  — deduped server-side by `team_session_games`'s unique(session_id,
 *  match_id), so every concerned teammate's own client reporting the same
 *  game independently never creates duplicates. Only the queue-type-level
 *  filter check is done here (scrim ↔ custom, flex/ranked5 ↔ flex) —
 *  distinguishing a 5-stack ranked game from a solo flex game needs
 *  roster-overlap against the full match participants, which Phase 4's
 *  per-game stats fetch already does and can re-validate against.
 */
/**
 * The finalisation of a recording stopped at game end (was the tail of onGameRawEnd): wait for the recorder (WGC remux
 * to mp4, ~3 s since 29/11/2026), merge the ddagrab audio, check the file reads, pre-persist the Recording row, then
 * `recording:ready`. Runs alongside the instant game end and the Riot lookup (recordingFinalizeState.ts).
 */
async function finalizeStoppedRecording(initialStopPath: string): Promise<void> {
  const activeRecorder = getActiveRecorder()
  // Video retention "after each game" check, once the file is finalised (the new video itself is protected).
  scheduleVideoPurgeSoon(3 * 60_000)

  // Tell the UI to display a "finalizing…" overlay immediately. Otherwise
  // the user reaches the review page with a 0:00 player and no clue why
  // it's not playable yet.
  mainWindow?.webContents.send('recording:processing', { source: 'auto' })

  // Bumped 30s → 90s. Remuxing a 35-min WGC capture on a modest PC can
  // exceed 30s; that's the dominant cause of "post-game video stays at
  // 0:00" — `waitForDone` returned early and the .webm path was persisted
  // before the remux finished.
  const [, sysAudio] = await Promise.all([
    activeRecorder.waitForDone(90_000),
    RECORDER_BACKEND === 'wgc' ? Promise.resolve(null) : stopSystemAudioCapture(),
  ])

  // The WGC backend remuxes `.webm` → `.mp4` during finalize, so the final
  // on-disk path is only known after `waitForDone`. Re-read it here.
  const finalPath = activeRecorder.getPendingRecording() ?? initialStopPath
  console.log(`[main] Recording finalized → ${finalPath}`)

  const fileSize = existsSync(finalPath)
    ? (() => { try { return statSync(finalPath).size } catch { return 0 } })()
    : 0

  if (fileSize === 0) {
    console.warn(`[main] Recording file empty or missing — skipping DB persist: ${finalPath}`)
    discardInputTrack()
    activeRecorder.clearPendingRecording()
    mainWindow?.webContents.send('recording:failed', { reason: 'empty_file', filePath: finalPath })
    return
  }

  if (sysAudio) {
    console.log(`[main] System audio received (${(sysAudio.buffer.length / 1024).toFixed(0)} KB, ${sysAudio.encoding}) — merging…`)
    try {
      await mergeAudioIntoVideo(finalPath, sysAudio.buffer, {
        encoding: sysAudio.encoding,
        sampleRate: sysAudio.sampleRate,
        channels: sysAudio.channels,
      })
    } catch (err) {
      console.error('[main] Audio merge failed:', err)
    }
  } else if (RECORDER_BACKEND === 'ddagrab') {
    console.log('[main] No system audio captured — video keeps mic-only audio')
  }

  // Readability gate — even after waitForDone + audio merge, ffmpeg may
  // still be writing the moov atom (especially with `+faststart` which
  // reorders metadata to the front of the file). We poll until the file
  // demuxes cleanly OR refuse to persist a broken `.webm` path.
  let probe = await probeReadable(finalPath)
  if (!probe.ok) {
    console.log(`[main] File not yet readable (${finalPath}) — waiting up to 60s for finalization…`)
    const dur = await waitUntilReadable(finalPath, { timeoutMs: 60_000, intervalMs: 2_000 })
    probe = { ok: dur > 0, durationSec: dur }
  }

  // Hard guard: never persist a `.webm` (raw MediaRecorder output has no
  // SeekHead/Cues, plays as 0:00 in the UI). If we're stuck with one
  // post-timeout, treat it as failed.
  if (finalPath.toLowerCase().endsWith('.webm')) {
    console.warn(`[main] Refusing to persist raw .webm — remux likely failed: ${finalPath}`)
    discardInputTrack()
    activeRecorder.clearPendingRecording()
    mainWindow?.webContents.send('recording:failed', { reason: 'remux_timeout', filePath: finalPath })
    return
  }

  if (!probe.ok) {
    console.warn(`[main] Recording never became readable — persisting anyway but UI will need a retry: ${finalPath}`)
  }
  // 10/12 « Affichage des inputs »: the keys / mouse track beside the final video (nothing when the capture was off).
  saveInputTrack(finalPath)

  // Compute startOffsetSec from file birthtime vs derived game start.
  // The game-start derivation lives in onGameEnd (we don't have matchData
  // here), so we store birthtime in ms; onGameEnd computes the offset.
  let recordingCreatedAtMs: number | null = null
  try {
    recordingCreatedAtMs = statSync(finalPath).birthtimeMs || statSync(finalPath).mtimeMs
  } catch { /* ignore */ }

  let createdRecordingId: string | null = null
  try {
    const prisma = getPrisma()
    const existing = await prisma.recording.findFirst({ where: { filePath: finalPath } })
    if (existing) {
      createdRecordingId = existing.id
    } else {
      const created = await prisma.recording.create({
        data: {
          filePath: finalPath,
          source: 'capture',
          ...(recordingCreatedAtMs ? { createdAt: new Date(recordingCreatedAtMs) } : {}),
        },
      })
      createdRecordingId = created.id
    }
  } catch (err) {
    console.error('[main] Failed to pre-persist recording:', err)
  }

  mainWindow?.webContents.send('recording:stopped', { filePath: finalPath })
  mainWindow?.webContents.send('recording:ready', {
    recordingId: createdRecordingId,
    filePath: finalPath,
    durationSec: probe.durationSec,
  })
}

/** Settings → Recording → "Ouvrir la review": Ascend comes to the front on the review page GameEndNav opens. */
async function bringReviewToFront(matchData: { game?: { id: string } | null; isSessionEligible?: boolean }): Promise<void> {
  if (!matchData.game?.id || matchData.isSessionEligible === false) return
  const popup = await getPrisma().user
    .findFirst({ where: { isActive: true }, select: { reviewPopup: true } })
    .then((u) => u?.reviewPopup ?? true)
    .catch(() => true)
  if (popup) bringToFront(mainWindow)
}

/** What follows a game's match-v5 enrichment, from the detector or from
 *  the stranded-game recovery: the renderer refreshes (authoritative
 *  win/loss instead of the provisional placeholder), the timeline and the
 *  automatic mistakes come in without waiting for the review, and a live
 *  team session gets the match. */
async function afterGameEnriched(info: { gameId: string; matchId: string; win: boolean; queueType: string }): Promise<void> {
  try {
    invalidateMatchIds()
    mainWindow?.webContents.send('game:updated', info)
    console.log(`[main] Enrich complete → game:updated emitted (gameId=${info.gameId}, win=${info.win}, queue=${info.queueType})`)
  } catch (err) {
    console.warn('[main] Failed to emit game:updated:', err)
  }
  // 29/11/2026: the review page is open before the data now; each stage tells it to reload what it shows.
  prefetchGameAnalysis(info.gameId, {
    afterMistakes: async () => {
      mainWindow?.webContents.send('game:analysis-ready', { gameId: info.gameId, stage: 'mistakes' })
      // The micro-review cards, computed from the timeline just cached, so the box fills without a Riot wait.
      const selfReview = await getPrisma().user.findFirst({ where: { isActive: true }, select: { selfReview: true } }).then((u) => !!u?.selfReview).catch(() => false)
      if (selfReview) return
      await ensureGameAnalysis(info.gameId, false).catch(() => null)
      mainWindow?.webContents.send('game:analysis-ready', { gameId: info.gameId, stage: 'micro-review' })
    },
  }).catch((err) => console.warn('[main] post-game analysis failed:', (err as Error)?.message))
  reportGameToLiveTeamSessions(info).catch((err) => console.warn('[main] reportGameToLiveTeamSessions failed:', (err as Error)?.message))
  // 10/12 sessions d'équipe non planifiées: a linked session sends its game; an automatic one may ask the question.
  void afterSessionGame(info.gameId, info.matchId)
  // 10/12 team .rofl replays: the session's responsible downloads the replay a few minutes later (teamRofl.ts).
  sweepTeamRoflsSoon()
}

/**
 * 01/12/2026: a custom game (Riot silent, the game log names the match) goes to the live team sessions that take
 * customs (scrim / all) right away; unique(session, match) dedupes the teammates' reports.
 */
async function reportCustomToLiveTeamSessions(matchId: string): Promise<void> {
  if (!isCloudConfigured()) return
  try {
    const sessions = sessionsTakingCustoms(await getLiveSessionsCached())
    if (sessions.length === 0) return
    const sb = getSupabase()
    for (const s of sessions) {
      await reportSessionGame(sb, s.id, matchId).catch((err) => console.warn('[main] reportSessionGame (custom) failed:', (err as Error)?.message))
    }
    console.log(`[main] custom game ${matchId} reported to ${sessions.length} live team session(s)`)
  } catch (err) {
    console.warn('[main] reportCustomToLiveTeamSessions failed:', (err as Error)?.message)
  }
}


/** The usual post-game work for a game read from the client: refresh, analysis (timeline cached), team copy. */
async function afterCustomImported(r: Extract<LcuImportResult, { ok: true }>): Promise<void> {
  await afterGameEnriched({ gameId: r.gameId, matchId: r.matchId, win: r.win, queueType: r.queueType })
  await uploadTeamMatchJson(r.matchId, r.match, r.selfTeamId)
}

/** ~30 s after a custom: the client files the game a moment after it ends, so a few tries. */
async function importCustomSoon(provisionalMatchId: string, riotMatchId: string): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((res) => setTimeout(res, 15_000))
    const game = await getPrisma().game.findFirst({ where: { matchId: { in: [provisionalMatchId, riotMatchId] } }, select: { id: true } })
    if (!game) return
    const r = await importCustomFromLcu(game.id, riotMatchId)
    if (r.ok) { await afterCustomImported(r); return }
    if (r.reason !== 'not-in-client') { console.log(`[lcu] ${riotMatchId}: ${r.reason}`); return }
  }
}

async function reportGameToLiveTeamSessions(info: { matchId: string; queueType: string }): Promise<void> {
  if (!isCloudConfigured()) return
  try {
    const sb = getSupabase()
    // 10/12: never an unplanned session (its own players' linked sessions feed it, unplannedTeamSession.ts).
    const liveSessions = reportableLiveSessions(await listMyLiveSessions(sb))
    for (const session of liveSessions) {
      const filter = session.queueFilter
      if (filter === 'scrim' && info.queueType !== 'custom') continue
      if ((filter === 'flex' || filter === 'ranked5') && info.queueType !== 'flex') continue
      await reportSessionGame(sb, session.id, info.matchId).catch((err) => {
        console.warn('[main] reportSessionGame failed:', (err as Error)?.message)
      })
    }
  } catch (err) {
    console.warn('[main] reportGameToLiveTeamSessions failed:', (err as Error)?.message)
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: '#0D0A06',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#0D0A06',
      symbolColor: '#B5A68C',
      height: 36,
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      // The preload only uses contextBridge + ipcRenderer, which are
      // available in sandboxed preloads; it must stay CommonJS and free of
      // other imports for this to keep working.
      sandbox: true,
      // Chromium throttles backgrounded renderer processes by default,
      // which freezes our long-running auto-fill / scout loops (they live
      // in the renderer and use awaited IPC calls — even though the IPC
      // handler runs in main, the .then() resumption is paced by the
      // renderer's event loop). Turning throttling off keeps a multi-
      // minute scout running at full speed while the user alt-tabs to do
      // something else.
      backgroundThrottling: false,
    },
  })

  // Belt-and-suspenders: also prevent the dev-tools "low power" mode
  // from kicking in when the user switches workspaces. Wrapped in a
  // try/catch because not all Electron versions support every WebContents
  // method and we'd rather lose this perk than crash startup.
  try { mainWindow.webContents.setBackgroundThrottling(false) } catch { /* older Electron */ }

  // Never let the renderer spawn child BrowserWindows (they would inherit
  // our preload and therefore the full window.api surface). `target=_blank`
  // links to http(s) open in the user's default browser instead.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch((err) => console.warn('[window] openExternal failed:', err))
    }
    return { action: 'deny' }
  })

  // Block top-level navigation away from the app bundle (e.g. a dropped
  // file or a plain <a href> without target). In dev the renderer is
  // served from ELECTRON_RENDERER_URL, so that origin stays allowed.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined
    if (url.startsWith('file://') || (devUrl && url.startsWith(devUrl))) return
    event.preventDefault()
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch((err) => console.warn('[window] openExternal failed:', err))
    }
  })

  mainWindow.on('ready-to-show', () => {
    // Started with Windows (or relaunched by a silent update from the tray): stays in the notification area until opened.
    const hidden = startedHidden()
    const minimized = !hidden && resumeMinimizedAfterUpdate()
    traceStartup(hidden ? 'window ready, stays hidden (tray)' : minimized ? 'window ready, minimised' : 'window ready, shown')
    if (minimized) mainWindow?.minimize()
    else if (!hidden) mainWindow?.show()
  })
  attachWindow(mainWindow, () => mainWindow)

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }

}

async function bootstrap() {
  if (!isPrimaryInstance) return
  traceStartup(`bootstrap (version ${app.getVersion()}, argv ${process.argv.slice(1).join(' ')})`)
  // AUDIT_PERF_2 gain 0: NEXUSMIND_PERF_LOG=1 times every IPC handler and network call (off: nothing patched).
  installPerfLog()
  // 10/12 (audit v2 « Error 153 »): the in-app YouTube player page, for the packaged file:// renderer (youtubeRelay.ts).
  registerYoutubeRelay()
  // Serve local video files via nxm:// with proper Range/206 support for seeking.
  // net.fetch('file://') does NOT honour Range headers, so we read the file ourselves.
  protocol.handle('nxm', async (request) => {
    const raw = request.url.replace('nxm://', '')
    const filePath = decodeURIComponent(raw.startsWith('/') ? raw : `/${raw}`)
      .replace(/\//g, '\\')
      .replace(/^\\/,  '')


    // Security: only serve media files — block directory traversal and arbitrary access
    const ALLOWED_EXTS = ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.jpg', '.jpeg', '.png', '.webp']
    const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase()
    if (!ALLOWED_EXTS.includes(ext)) {
      return new Response('Forbidden: not a media file', { status: 403 })
    }
    const normalized = filePath.replace(/\\/g, '/').toLowerCase()
    if (normalized.includes('..')) {
      return new Response('Forbidden: path traversal', { status: 403 })
    }
    if (!(await isMediaPathAllowed(filePath))) {
      console.warn('[nxm] blocked access outside recording folders:', filePath)
      return new Response('Forbidden: file is not a linked recording', { status: 403 })
    }

    // Serve images directly (no Range support needed)
    const IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp']
    if (IMAGE_EXTS.includes(ext)) {
      try {
        const data = readFileSync(filePath)
        const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
        return new Response(data, { status: 200, headers: { 'Content-Type': mime, 'Cache-Control': 'max-age=3600' } })
      } catch {
        return new Response('File not found', { status: 404 })
      }
    }

    let size: number
    try {
      size = statSync(filePath).size
    } catch {
      return new Response('File not found', { status: 404 })
    }

    const rangeHeader = request.headers.get('Range')
    if (rangeHeader) {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader)
      const start = match ? parseInt(match[1], 10) : 0
      const end = match && match[2] ? parseInt(match[2], 10) : size - 1
      const chunkSize = end - start + 1

      const stream = createReadStream(filePath, { start, end })
      const readable = new ReadableStream({
        start(controller) {
          stream.on('data', (chunk: Buffer | string) => controller.enqueue(typeof chunk === 'string' ? Buffer.from(chunk) : chunk))
          stream.on('end', () => controller.close())
          stream.on('error', (err) => controller.error(err))
        },
        cancel() { stream.destroy() },
      })

      return new Response(readable, {
        status: 206,
        headers: {
          'Content-Range': `bytes ${start}-${end}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(chunkSize),
          'Content-Type': 'video/mp4',
        },
      })
    }

    // No Range header — serve the full file
    const stream = createReadStream(filePath)
    const readable = new ReadableStream({
      start(controller) {
        stream.on('data', (chunk: Buffer | string) => controller.enqueue(typeof chunk === 'string' ? Buffer.from(chunk) : chunk))
        stream.on('end', () => controller.close())
        stream.on('error', (err) => controller.error(err))
      },
      cancel() { stream.destroy() },
    })

    return new Response(readable, {
      status: 200,
      headers: {
        'Accept-Ranges': 'bytes',
        'Content-Length': String(size),
        'Content-Type': 'video/mp4',
      },
    })
  })

  await initDatabase()
  traceStartup('database ready')
  // 29/11/2026 « Review partielle / complète »: the games already played get their review level from the existing
  // data (reviewProgress.ts). A few grouped counts; in the background, done before the first screen asks.
  backfillReviewProgress()
    .then((r) => { if (r.stamped || r.statusChanged) console.log(`[review-progress] ${r.stamped} stamped, ${r.statusChanged} out of pending`) })
    .catch((err) => console.warn('[review-progress] catch-up failed:', (err as Error)?.message))
  // 03/12/2026: the custom games stored before the position inference get their positions and role again, once per PC,
  // without network (customPositionsRepair.ts).
  void repairLocalCustomPositions().catch((err) => console.warn('[repair] custom positions failed:', (err as Error)?.message))
  // The last Riot match lists, so the first screens after a restart do not wait for Riot (matchIdsCache.ts).
  initMatchIdsPersistence(join(app.getPath('userData'), 'match-ids-cache.json'))

  // 06/12: staff XP — the listed channels pay XP after success (staffXp.ts); must wrap ipcMain.handle before any register.
  installStaffXpHook()
  registerStaffXpHandlers()
  registerAuthHandlers()
  registerSessionHandlers()
  registerReviewHandlers()
  registerReviewProgressHandlers()
  registerAssessmentHandlers()
  registerAnalyticsHandlers()
  registerStatsHandlers()
  registerAccountHandlers()
  registerAccountRegionHandlers()
  // The server of each account, from its puuid (transfers, accounts on several servers): in the background.
  initAccountRegions().catch((err) => console.warn('[regions] init failed:', (err as Error)?.message))
  registerRecordingHandlers()
  registerRoflHandlers()
  // 10/12 team .rofl replays: the sheet's replay strip and the coach's recorded review; periodic sweep and purge.
  registerTeamRoflHandlers()
  startTeamRoflScheduler()
  registerExternalReviewHandlers()
  registerShareHandlers()
  registerCoachingHandlers()
  registerYoutubeHandlers()
  registerYoutubeAutoUpload()
  registerBackupHandlers()
  registerTeamHandlers()
  registerCollectiveStatsHandlers()
  registerAwardCardHandlers()
  registerTaskRequestHandlers()
  registerRecordingContextHandlers()
  // 05/12: the games already on YouTube are shared with the staff once the app has settled (gameVodShare.ts).
  setTimeout(() => { void shareExistingVods() }, 3 * 60_000)
  registerWeeklyAwardsHandlers()
  registerLaunchAtLoginHandlers()
  registerMistakeHandlers()
  registerMicroReviewHandlers()
  registerBookmarkHandlers()
  registerDataHandlers()
  registerCloudHandlers()
  registerSyncHandlers()
  registerCollabHandlers()
  registerTryoutsHandlers()
  registerStaffLinksHandlers()
  registerTeamEvalHandlers()
  registerTeamFollowupHandlers()
  registerTournamentsHandlers()
  registerTournamentCardsHandlers()
  registerPlayerProfileHandlers()
  // 06/12: the browser extension's ascend://bracket-import links (shown on the confirmation screen, never written as is).
  registerBracketDeepLink(() => mainWindow)
  registerSessionPovsHandlers()
  registerTeamMistakeLabHandlers()
  registerReviewDismissalsHandlers()
  registerExternalRoflHandlers()
  // 03/12: « Garder en vidéo »: a queue left with waiting replays goes on (one at a time, only with an idle client).
  // Not shipped in beta.36 (src/lib/featureFlags.ts).
  if (replayLaunchOn() || replayKeepOn()) replayLog(`features: replay-launch ${replayLaunchOn() ? 'on' : 'off'}, replay-keep ${replayKeepOn() ? 'on' : 'off'}${process.env.ASCEND_FEATURES ? ' (ASCEND_FEATURES)' : ''}`)
  if (replayKeepOn()) {
    registerReplayKeepHandlers()
    setTimeout(() => resumeReplayKeep(), 60_000)
  }
  registerRefonteDataHandlers()
  registerTeamSessionHandlers()
  registerTeamSessionReviewHandlers()
  registerTranscriptionHandlers()
  registerAssistantHandlers()
  registerFeedbackHandlers()
  registerNotificationsHandlers()
  registerTeamShareHandlers()
  registerLftHandlers()
  registerPersonalReviewHandlers()
  registerMatchupsHandlers()
  registerDraftFileHandlers()
  registerStatsExportHandlers()
  registerInputDisplayHandlers()
  // « Fiches matchup »: the automatic rune import in champ select runs only when the player turned it on (off by default).
  void startMatchupRunesWatcher()
  // « Fiches matchup » on the second screen: asks once by default, polls nothing when the setting is off.
  void startMatchupLive(() => mainWindow)
  registerAnalystHandlers()
  registerDraftLibraryHandlers()
  registerDraftPrepHandlers()
  registerRealtimeHandlers()
  registerPreferencesHandlers()
  if (isCloudConfigured()) {
    // 21/11/2026 (user): the cloud backup is MANUAL only (Settings > Ascend account > "Back up now"). The sync below
    // (sync_records) stays automatic: it also feeds the web app, the staff dashboard and the shared team data.
    startSyncService()
  }
  // S3: closes a session with no game for 45 min, local-only, no cloud needed.
  startSessionAutoClose(() => gameDetector?.isInGame() ?? false)
  // 02/12: minimap of the recordings, read in the background after the games, never during one.
  startMinimapReader({ isInGame: () => gameDetector?.isInGame() ?? false })
  // 02/12/2026: a transcription never runs during a game (it waits for its end).
  setTranscriptionGameCheck(() => gameDetector?.isInGame() ?? false)
  // Decision M: old timelines of matches no game refers to (deferred, then daily). Health check 28/11: plus
  // compression of plain timelines and a VACUUM when worth it, never while a game is recorded.
  startMatchCachePurge(() => getActiveRecorder().getStatus().isRecording)
  // Health check 28/11: recordings retention (off until the player sets it), and userData files nothing reads.
  registerVideoRetentionHandlers()
  startVideoRetention()
  setTimeout(() => {
    const removed = removeObsoleteFiles()
    if (removed.length) console.log(`[storage] removed obsolete files: ${removed.join(', ')}`)
  }, 90_000)

  // Idempotent — adds new built-in tags on app updates without ever
  // overwriting user-edited ones. Fire-and-forget; if it fails we still
  // boot the UI (the user can manually add tags).
  seedBuiltInMistakeTags().then(() => recheckAutoDoveTowerOnce()).catch((err) => console.warn('[seed] mistake tags failed:', err))
  // Champion pools: entries tiered by the v1 rule move to v2 once, and
  // "new" picks older than two weeks turn into a regular tier. Hand-picked
  // tiers stay (src/lib/threatCore.ts, team.ipc.ts refreshAutoTiers).
  refreshAutoTiers().catch((err) => console.warn('[seed] pool tier refresh failed:', err))

  createWindow()
  registerDevHandlers(mainWindow!)
  setupAutoUpdater({ window: () => mainWindow, isInGame: () => gameDetector?.isInGame() ?? false })

  gameDetector = new GameDetector(
    // onGameEnd: called once the game is over, right after onGameRawEnd has
    // stopped the recording (its finalisation and the Riot API enrich run alongside).
    async (matchData) => {
      // 29/11/2026, "replay playable instantly": the review page opens now, while the recording is still being
      // finalised (onGameRawEnd no longer holds this call back); its player shows "Finalizing…" until the video is
      // linked below. The Riot lookup runs meanwhile (gameDetector.ts).
      if (matchData.game?.id) {
        invalidateMatchIds()
        mainWindow?.webContents.send('game:ended', matchData)
        void bringReviewToFront(matchData)
      }
      const finalizing = currentRecordingFinalize()
      if (finalizing) await finalizing

      const activeRecorder = getActiveRecorder()
      const pendingRecording = activeRecorder.getPendingRecording()

      const pendingFileValid = pendingRecording
        ? (() => { try { return existsSync(pendingRecording) && statSync(pendingRecording).size > 0 } catch { return false } })()
        : false

      if (matchData.game?.id) {
        if (!pendingRecording || !pendingFileValid) {
          if (pendingRecording && !pendingFileValid) {
            console.warn(`[main] Pending recording empty/missing — not linking: ${pendingRecording}`)
            activeRecorder.clearPendingRecording()
          }
        }
        if (pendingRecording && pendingFileValid) {
          try {
            const prisma = getPrisma()

            // Compute startOffsetSec at link time, from file birthtime vs
            // derived game start. Used by the player to align timeline event
            // markers (kills/dragons/etc) with the actual video playback.
            let startOffsetSec: number | null = null
            try {
              const birthMs = statSync(pendingRecording).birthtimeMs || statSync(pendingRecording).mtimeMs
              const gameEndAt = matchData.game.gameEndAt ? new Date(matchData.game.gameEndAt) : null
              const durationSec = typeof matchData.game.duration === 'number' ? matchData.game.duration : null
              if (gameEndAt && durationSec) {
                const gameStartMs = gameEndAt.getTime() - durationSec * 1000
                const candidate = (birthMs - gameStartMs) / 1000
                // Plausibility gate — see `eventSync.deriveOffsetSec` for
                // the rationale. Without this, the WGC backend's
                // `.webm → .mp4` remux at game end produces a `.mp4`
                // whose birthtime is the remux completion time, pushing
                // `candidate` to ≈ +gameDurationSec (typically +1800s).
                // We leave the field null in that case so the player
                // falls through to the `gameDur - videoDur` fallback,
                // which is always correct for end-of-game-stopped
                // recordings (the common case).
                if (Math.abs(candidate) <= 600) {
                  startOffsetSec = candidate
                } else {
                  console.warn(`[main] Implausible startOffsetSec=${candidate.toFixed(1)}s for ${pendingRecording} — likely WGC remux birthtime; leaving null so eventSync falls back to duration-based offset.`)
                }
              }
            } catch { /* best-effort, leave null */ }

            const existing = await prisma.recording.findFirst({
              where: { filePath: pendingRecording, gameId: null },
            })
            let rec
            if (existing) {
              rec = await prisma.recording.update({
                where: { id: existing.id },
                data: {
                  gameId: matchData.game.id,
                  source: 'capture',
                  ...(startOffsetSec !== null ? { startOffsetSec } : {}),
                },
              })
            } else {
              const byGame = await prisma.recording.findUnique({ where: { gameId: matchData.game.id } })
              rec = byGame
                ? await prisma.recording.update({
                    where: { id: byGame.id },
                    data: { filePath: pendingRecording, source: 'capture', ...(startOffsetSec !== null ? { startOffsetSec } : {}) },
                  })
                : await prisma.recording.create({
                    data: { gameId: matchData.game.id, filePath: pendingRecording, source: 'capture', ...(startOffsetSec !== null ? { startOffsetSec } : {}) },
                  })
            }
            activeRecorder.clearPendingRecording()
            mainWindow?.webContents.send('recording:linked', {
              gameId: matchData.game.id,
              filePath: pendingRecording,
            })
            console.log(`[main] Auto-linked recording to game ${matchData.game.id}`)
            // « Upload YouTube automatique » (21/11/2026): the finished game goes up if the player turned it on.
            void queueAutoUpload('recording', rec.id)
            // 03/12: the POV of a team session game, for the groups where the player publishes it.
            void queueSessionPov(rec.id)
            generateThumbnailForRecording(rec.id, pendingRecording).catch((err) =>
              console.warn('[main] Thumbnail generation failed:', err),
            )
          } catch (err) {
            console.error('[main] Failed to link recording:', err)
          }
        }
      } else {
        if (pendingRecording && pendingFileValid) {
          console.log('[main] No game ID yet — recording kept pending for background enrich to link')
        }
      }

      // No game row (ARAM without one, unknown mode…): game:ended goes now, with the recording found for it.
      if (!matchData.game?.id) {
        let captureRecordingId: string | undefined
        try {
          captureRecordingId = await resolveCaptureRecordingIdForGameEnd(matchData, pendingRecording)
        } catch {
          /* ignore */
        }
        invalidateMatchIds()
        mainWindow?.webContents.send('game:ended', {
          ...matchData,
          captureRecordingId,
          suggestExternalReview: Boolean(captureRecordingId),
        })
      }

      if (matchData.isSessionEligible === false) {
        console.log('[main] Non-eligible queue — session review prompts may be suppressed in UI')
      }
    },

    // onGameStart: fires when live client responds for the first time
    async () => {
      // 02/12 (Cyber S1): a minimap read in progress stops now, its ffmpeg killed, before anything else.
      minimapGameStarted()
      // 27/11/2026: a game starts with no active session -> one is started for it (no objective), whether the
      // recording is on or not. Back-to-back games find it active and share it.
      void startAutoSession().then((r) => { if (r?.created) mainWindow?.webContents.send('session:auto-started', { id: r.id }) })
      try {
        const prisma = getPrisma()
        const user = await prisma.user.findFirst({ where: { isActive: true } })
        console.log(`[main] Game detected — autoRecord: ${user?.autoRecord}, ffmpeg: ${isFfmpegAvailable()}`)
        if (!user?.autoRecord) return

        // Resolve the mic device name NOW (before the delay), while the user
        // preferences are still fresh. We capture the effective device name
        // into the closure so the delayed spawn uses the same value regardless
        // of any setting changes during the 30 s window.
        const micEnabled = user.recordAudioMic ?? true
        const micDeviceName = micEnabled
          ? await resolveMicDeviceName(user.recordAudioMicDevice ?? null)
          : null
        if (micEnabled && !micDeviceName) {
          console.warn('[main] Mic enabled but no input device resolved — auto-record will have no microphone track')
        }

        const inBackground = user.recordInBackground ?? true
        const snapshot = {
          recordingPath: user.recordingPath,
          recordQuality: user.recordQuality,
          recordFps: user.recordFps,
          recordEncoder: user.recordEncoder,
          audioDesktopEnabled: user.recordAudioDesktop,
          audioDesktopDevice: user.recordAudioDesktopDevice,
          audioMicEnabled: micEnabled,
          audioMicDevice: micDeviceName,
          micProcessing: await getMicProcessing().catch(() => DEFAULT_MIC_PROCESSING),
        }

        // Abort any previous pending timer (should not happen in practice since
        // onGameRawEnd clears it, but defensive).
        if (deferredRecordingStart) {
          clearTimeout(deferredRecordingStart)
          deferredRecordingStart = null
        }

        // WGC is stateless vs. the target's swap chain, so presentation-mode
        // transitions (loading screen → in-game FSE flip) don't break it. The
        // 30s deferral was purely an ddagrab-era workaround for ACCESS_LOST.
        // ddagrab path keeps the deferral.
        const startDelayMs = RECORDER_BACKEND === 'wgc' ? 0 : RECORDING_START_DELAY_MS
        const activeRecorder = getActiveRecorder()

        if (startDelayMs > 0) {
          console.log(`[main] Deferring recording spawn by ${startDelayMs}ms (backend=${RECORDER_BACKEND}) to let LoL settle into its final presentation mode`)
        } else {
          console.log(`[main] Starting recording immediately (backend=${RECORDER_BACKEND}) — WGC handles presentation transitions natively`)
        }
        deferredRecordingStart = setTimeout(async () => {
          deferredRecordingStart = null
          try {
            const path = await activeRecorder.startRecording(snapshot as RecordingSettings)
            if (path) {
              mainWindow?.webContents.send('recording:started')
              console.log('[main] Recording started →', path)
              // 10/12 « Affichage des inputs »: only when the player turned it on; the video's first frame is now.
              void startInputCapture(Date.now())
              // Settings → Recording → "arrière-plan": out of the game's way until onGameRawEnd.
              if (inBackground) enterRecordingBackground(mainWindow)
            } else {
              console.warn('[main] startRecording() returned null — recorder unavailable')
            }

            // WASAPI desktop-audio path is tied to the ddagrab pipeline. WGC
            // will fold audio into its own MediaStream in Phase 2.
            if (RECORDER_BACKEND === 'ddagrab' && snapshot.audioDesktopEnabled && path) {
              startSystemAudioCapture()
            }
          } catch (err) {
            console.error('[main] Recording spawn error:', err)
          }
        }, startDelayMs)
      } catch (err) {
        console.error('[main] onGameStart error:', err)
      }
    },

    // onGameRawEnd: fires immediately when live client stops (before Riot API match resolution)
    async () => {
      // The game is over: Ascend gets its normal pace back before the
      // finalize below, whatever happens to the recording.
      leaveRecordingBackground()

      // If the user quit the game (or it crashed) during the pre-spawn delay,
      // cancel the scheduled ffmpeg spawn — otherwise we'd start recording
      // after the game is already over.
      if (deferredRecordingStart) {
        clearTimeout(deferredRecordingStart)
        deferredRecordingStart = null
        console.log('[main] Game ended during pre-spawn delay — cancelled pending recording spawn')
        return
      }

      const activeRecorder = getActiveRecorder()
      // The input hook stops with the game, before anything else (never a key read after the recording).
      stopInputCapture()
      const initialStopPath = activeRecorder.stopRecording()
      if (!initialStopPath) { discardInputTrack(); return }

      console.log(`[main] Recording stop signal sent → ${initialStopPath}`)
      await trackRecordingFinalize(finalizeStoppedRecording(initialStopPath))
    },

    // onGameEnriched: background Match-V5 enrich finished — push a
    // refresh signal to the renderer so the session view / dashboard
    // pick up the authoritative win/loss instead of the placeholder
    // `win: false` set when the provisional row was created.
    afterGameEnriched,
    // Riot silent ~30 s after a game the game log identified: a custom, reported to the live team sessions now.
    ({ matchId, provisionalMatchId }) => {
      void reportCustomToLiveTeamSessions(matchId)
      // « Oui, lecture LCU »: the full game and its timeline from the client, read-only.
      void importCustomSoon(provisionalMatchId, matchId)
    },
  )

  // 01/12/2026: the session routing knows the live team sessions (signed out / no cloud: none).
  setLiveTeamSessionsProvider(() => (isCloudConfigured() ? getLiveSessionsCached() : Promise.resolve([])))
  setTeamPromptSender((ask) => { mainWindow?.webContents.send('team-prompt:ask', ask); bringToFront(mainWindow) })
  gameDetector.start()

  // Provisional games whose Riot lookup failed at game end (Riot slow,
  // network or session down): found again, merged with the imported copy,
  // then the same post-game work as above (strandedGames.ts).
  const recover = () => {
    recoverStrandedGames(afterGameEnriched)
      .then((r) => { if (r.recovered) console.log(`[stranded] ${r.recovered}/${r.stranded} recovered (${r.merged} merged)`) })
      .catch((err) => console.warn('[stranded] recovery failed:', (err as Error)?.message))
      // 01/12/2026: what Riot never returned (customs) from the League client's own history, read-only.
      .then(() => recoverCustomsFromLcu(afterCustomImported))
      .then((n) => { if (n) console.log(`[lcu] ${n} custom game(s) recovered from the client`) })
  }
  setTimeout(recover, 60_000)
  setInterval(recover, 20 * 60_000)

  // AUDIT_PERF_2 gain 9: older snapshots compressed and rotated (2 per kind), in the background, well after start.
  setTimeout(() => { compressOldBackups().then((r) => { if (r.compressed.length || r.removed.length) console.log(`[db] backups: ${r.compressed.length} compressed, ${r.removed.length} removed`) }).catch(() => {}) }, 3 * 60_000)

  // 20/11/2026, every game: the recent games missing locally (app closed, other server, transfer) are imported
  // once after the start, then the orphan recordings are linked to them (gameCatchUp.ts).
  setTimeout(() => {
    withRiotPriority('background', () => catchUpRecentGames(backfillOrphanRecordings))
      .then((r) => { if (r.imported) { invalidateMatchIds(); console.log(`[catch-up] ${r.imported} game(s) imported`) } })
      .catch((err) => console.warn('[catch-up] failed:', (err as Error)?.message))
      // Then the latest games with no lane phase report get one, so their page opens at once (stats.ipc.ts).
      .finally(() => {
        withRiotPriority('background', () => backfillLanePhaseReports())
          .then((n) => { if (n) console.log(`[lane-phase] backfilled ${n} report(s)`) })
          .catch((err) => console.warn('[lane-phase] backfill failed:', (err as Error)?.message))
      })
  }, 90_000)

  // Weekly MVP / Grinder awards of the roster cards: ranks and games of the
  // teams' members read in the background, two minutes after start then every
  // 4 hours (weeklyAwards.ts).
  startWeeklyAwards()
  // 06/12: staff XP read from the server (level, toasts), local XP published for the web (staffXp.ts).
  startStaffXpSync()
  // 05/12: the Team Mistake Lab sends this PC's team games (teamLabPublish.ts).
  startTeamLabSchedule()

  // #46: my current Riot ID and puuid on my groups' memberships, 30 s after
  // start, without waiting for a screen to list the groups (cloud/collab.ts).
  startIdentityRefresh()
}

app.whenReady().then(bootstrap).catch((err) => {
  // Without this, a startup failure (DB locked, backup impossible, failed
  // migration…) leaves a running process with no window and no message.
  console.error('[bootstrap] fatal:', err)
  dialog.showErrorBox(
    'Ascend could not start',
    `${(err as Error)?.message ?? String(err)}\n\nIf this happened during an update, a copy of your database taken before the update is in the "backups" folder next to it.`,
  )
  app.quit()
})

// A sign-out whose session file was locked: one more try before quitting
// (also retried at the next launch, see cloud/supabase.ts).
app.on('before-quit', () => {
  try { retryPendingSecretDeletes() } catch { /* retried at next launch */ }
  // 02/12 (Cyber S1): no ffmpeg of the minimap reader survives the app.
  try { stopMinimapReader() } catch { /* best effort */ }
  // 10/12: no input hook survives the app.
  try { stopInputCapture() } catch { /* best effort */ }
})

app.on('window-all-closed', () => {
  recordingManager.stopRecording()
  wgcRecorder.stopRecording()
  wgcRecorder.dispose()
  gameDetector?.stop()
  stopMinimapReader()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

ipcMain.handle('app:get-version', () => app.getVersion())

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow()
  }
})
