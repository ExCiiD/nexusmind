import { useEffect, useState, useCallback, useRef, type ReactNode } from 'react'
import { RequestReviewButton } from '@/components/Review/RequestReviewButton'
import { RecordSessionChips } from './RecordSessionChips'
import { championDisplayName } from '@/lib/championDisplay'
import { ChampName } from '@/components/ChampName'
import { useTranslation } from 'react-i18next'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useBackNav } from '@/hooks/useBackNav'
import { VideoReviewPlayer, type PlayerLoadState } from '@/components/Recording/VideoReviewPlayer'
import { formatGameTime, cn } from '@/lib/utils'
import { outcomeLong, outcomeOf, outcomeTitle } from '@/lib/gameOutcomeView'
import type { TFunction } from 'i18next'

/** 11/12: « Victoire », « Défaite », or « Remake » / « Résultat inconnu » for a game without a result (gameResult.ts). */
function resultWord(t: TFunction, r: { matchId?: string; gameDuration: number; win: boolean }): string {
  const o = outcomeOf({ matchId: r.matchId, duration: r.gameDuration, win: r.win })
  return o === 'win' ? t('record.victory') : o === 'loss' ? t('record.defeat') : outcomeLong(t, o)
}
import { Loader2, ExternalLink, Check, Copy, Play, RefreshCw, ChevronLeft, MoreHorizontal, Scissors, Share2, FolderInput, Trash2, X } from 'lucide-react'
import type { Mistake, MistakeTag, Bookmark } from '@/lib/ipc'
import { DATA_COLOR } from '@/components/Recording/annotation'
import type { SideExtraTab } from '@/components/Recording/RecordSidePanel'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useUserStore } from '@/store/useUserStore'
import { ClipSharePanel } from '@/components/Share/ClipSharePanel'
import i18n from '@/i18n/config'
import { useToast } from '@/hooks/useToast'
import { formatFileSize, formatMs, toNxmUrl } from '@/lib/mediaCore'
import { useYoutubeUploadAvailable } from '@/hooks/useYoutubeUploadAvailable'
import { useReviewWatchTime } from '@/hooks/useReviewWatchTime'
import { useReviewPlayerStore } from '@/store/useReviewPlayerStore'
import { deriveOffsetSec } from '@/lib/eventSync'
import { NOTE_BOOKMARK_COLOR } from '@/lib/playerLayers'
import { useCancellableLoad } from '@/hooks/useCancellableLoad'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'
import { MatchupFillOffer, MatchupTimingPrompt, useMatchupReview } from '@/pages/Matchups/MatchupTimingPrompt'
import { TimingStrip } from '@/pages/Matchups/TimingStrip'
import { useYouTubePlayer } from '@/hooks/useYouTubePlayer'
import { youTubeEmbedSrc } from '@/lib/youtubeEmbed'

type YoutubeUploadState = 'idle' | 'uploading' | 'done' | 'error'

interface RecordingDetail {
  id: string
  gameId: string | null
  filePath: string | null
  youtubeUrl: string | null
  source: string
  thumbnailPath: string | null
  duration: number | null
  createdAt: string
  champion: string
  opponentChampion: string | null
  win: boolean
  /** 11/12: `live_…` = a custom Riot never returned (no result, gameResult.ts). */
  matchId?: string
  kills: number
  deaths: number
  assists: number
  gameDuration: number
  gameEndAt: string
  queueType: string
  hasReview: boolean
  reviewId: string | null
  isOrphaned?: boolean
}

interface ClipEntry {
  id: string
  recordingId: string
  filePath: string
  thumbnailPath: string | null
  title: string | null
  startMs: number
  endMs: number
  createdAt: string
  fileSize: number
}

function sourceLabel(s: string) {
  return ({ capture: 'Ascend', outplayed: 'Outplayed', insightcapture: 'InsightCapture', obs: 'OBS', youtube: 'YouTube', external: i18n.t('record.source.external') } as Record<string, string>)[s] ?? i18n.t('record.filters.manual')
}

function queueLabel(q: string) {
  return ({ soloq: 'Ranked solo', flex: 'Ranked flex', aram: 'ARAM', arena: 'Arena', custom: i18n.t('record.mode.custom'), normal: i18n.t('record.mode.normal') } as Record<string, string>)[q] ?? null
}

/** « Replay instantané » (29/11): how long after the game end the player still waits for Riot data and mistakes. */
const PENDING_WINDOW_MS = 6 * 60_000

function extractYtId(url: string) {
  return url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([^&?/\s]+)/)?.[1] ?? null
}

// ── Main page ─────────────────────────────────────────────────────────────────

export function RecordPlayerPage() {
  const { t } = useTranslation()
  const { recordingId } = useParams<{ recordingId: string }>()
  const navigate = useNavigate()
  // Back = the page we came from (Mistake Lab, session stats, objective list…); the Record hub when opened directly.
  const [goBack, cameFromApp] = useBackNav('/record')
  // ?clipId=<id> — when present we play the clip's standalone file
  // instead of the parent recording. Lets clip cards (Record Hub + the
  // bottom clip strip on this page) deep-link straight into the clip.
  const [searchParams, setSearchParams] = useSearchParams()
  const activeClipId = searchParams.get('clipId')
  // ?at=<gameTimeSec> — deep-link target (e.g. from the Lane Phase chart).
  // Forwarded to the player which maps it to video time and seeks + plays.
  const seekAtParam = searchParams.get('at')
  const seekToGameTimeSec = seekAtParam != null && Number.isFinite(Number(seekAtParam))
    ? Number(seekAtParam)
    : null

  const [recording, setRecording] = useState<RecordingDetail | null>(null)
  const [clips, setClips] = useState<ClipEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // « Fichier vidéo introuvable » (audit v2 07/12): the player says so and offers to relink or remove; no new clip.
  const [fileMissing, setFileMissing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [relinking, setRelinking] = useState(false)
  useEffect(() => { setFileMissing(false) }, [activeClipId, recordingId])
  // Game timeline events (kills, dragons, towers…) for the player markers.
  // Skipped when playing a clip — events reference the full game's time
  // so they'd be misaligned against a trimmed clip file.
  const [gameEvents, setGameEvents] = useState<any[]>([])
  const [recordingStartOffsetSec, setRecordingStartOffsetSec] = useState<number | null>(null)
  // Diagnostic state for the events badge / refresh button. `null` while
  // we haven't tried yet, then populated on every fetch.
  const [eventsDiag, setEventsDiag] = useState<{
    reason: string
    message?: string
    frameCount?: number
    playerResolvedVia?: string
  } | null>(null)
  const [refreshingEvents, setRefreshingEvents] = useState(false)

  // ── Mistake Library state ─────────────────────────────────────────────
  // Tags are loaded once per page (they rarely change). Mistakes are
  // scoped to the recording's game and re-fetched when the user adds /
  // deletes / runs auto-detect.
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const [mistakeTags, setMistakeTags] = useState<MistakeTag[]>([])
  const [autoDetecting, setAutoDetecting] = useState(false)

  // Bookmarks — recording-scoped (works on orphans too)
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([])

  // Clip mode: run by the single player (DECISIONS 21/11 « Mode clip, nouvelle interface »); here, its triggers.
  const [clipOpen, setClipOpen] = useState<{ nonce: number } | null>(null)
  const [creatingClip, setCreatingClip] = useState(false)
  const openClipEditor = () => setClipOpen((c) => ({ nonce: (c?.nonce ?? 0) + 1 }))

  // External review creation
  const [creatingReview, setCreatingReview] = useState(false)
  const { toast } = useToast()

  const handleOpenReview = useCallback(async () => {
    if (!recording) return
    setCreatingReview(true)
    try {
      const title = recording.isOrphaned
        ? recording.champion
        : `${championDisplayName(recording.champion)} — ${resultWord(t, recording)}`
      const ext = await window.api.createExternalReview({
        title,
        filePath: recording.filePath ?? undefined,
      })
      if (ext?.id) navigate(`/external-review/${ext.id}`)
    } catch (err) {
      console.error('[RecordPlayerPage] Failed to create external review:', err)
    } finally {
      setCreatingReview(false)
    }
  }, [recording, navigate, t])

  // YouTube
  const [ytState, setYtState] = useState<YoutubeUploadState>('idle')
  const [ytProgress, setYtProgress] = useState(0)
  const [ytUrl, setYtUrl] = useState<string | null>(null)
  const [ytError, setYtError] = useState<string | null>(null)
  const [ytConnected, setYtConnected] = useState(false)

  const youtubeUpload = useYoutubeUploadAvailable()
  useEffect(() => {
    if (!youtubeUpload) { setYtConnected(false); return }
    window.api.youtubeGetStatus().then((s: any) => setYtConnected(s.connected)).catch(() => {})
  }, [youtubeUpload])

  useEffect(() => {
    const unsub = window.api.onYoutubeUploadProgress?.((d: { percent: number }) => setYtProgress(d.percent))
    return () => unsub?.()
  }, [])

  const loadData = useCallback(async () => {
    if (!recordingId) return
    setLoading(true)
    try {
      const all = await window.api.listGamesWithRecordings()
      const rec = (all as any[]).find((r: any) => r.recordingId === recordingId)
      if (!rec) { setError(t('record.player.notFound')); return }
      setRecording({
        id: rec.recordingId, gameId: rec.gameId ?? null, filePath: rec.filePath,
        youtubeUrl: rec.youtubeUrl, source: rec.source, thumbnailPath: rec.thumbnailPath,
        duration: rec.duration, createdAt: rec.gameEndAt, champion: rec.champion,
        opponentChampion: rec.opponentChampion, win: rec.win, matchId: rec.matchId, kills: rec.kills,
        deaths: rec.deaths, assists: rec.assists, gameDuration: rec.duration,
        gameEndAt: rec.gameEndAt, queueType: rec.queueType,
        hasReview: rec.hasReview, reviewId: rec.reviewId, isOrphaned: rec.isOrphaned,
      })
      setClips(await window.api.listClips(recordingId) ?? [])
    } catch (err) {
      console.error('[RecordPlayerPage] Load failed:', err)
      setError(t('record.player.loadFailed'))
    } finally { setLoading(false) }
  }, [recordingId, t])

  useEffect(() => { loadData() }, [loadData])

  // Load mistake tags once per session — built-ins are seeded on app
  // start, so this is essentially a static catalog.
  useEffect(() => {
    window.api.listMistakeTags()
      .then(setMistakeTags)
      .catch(() => setMistakeTags([]))
  }, [])

  // Re-load mistakes whenever the recording's game changes (e.g. after
  // a successful "Try to link" recovery).
  const reloadMistakes = useCallback(async () => {
    if (!recording?.gameId) { setMistakes([]); return }
    try {
      const list = await window.api.listMistakesByGame(recording.gameId)
      setMistakes(list)
    } catch {
      setMistakes([])
    }
  }, [recording?.gameId])

  // Bumped by game:updated / game:analysis-ready (replay instantané, below): events and mistakes are asked again.
  const [dataNonce, setDataNonce] = useState(0)
  useEffect(() => { reloadMistakes() }, [reloadMistakes, dataNonce])

  const handleAddMistake = useCallback(async (payload: {
    tagId: string
    gameTimeSec: number
    videoTimeMs?: number
    note?: string
    severity?: number
  }) => {
    if (!recording?.gameId) return
    try {
      await window.api.createMistake({
        gameId: recording.gameId,
        tagId: payload.tagId,
        gameTimeSec: payload.gameTimeSec,
        videoTimeMs: payload.videoTimeMs,
        note: payload.note,
        severity: payload.severity,
        recordingId: recording.id,
      })
      await reloadMistakes()
      toast({ title: t('record.toast.mistakeTagged'), description: t('record.toast.savedAtGameTime', { time: `${Math.floor(payload.gameTimeSec / 60)}:${String(payload.gameTimeSec % 60).padStart(2, '0')}` }) })
    } catch (err) {
      toast({ title: t('record.toast.mistakeFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    }
  }, [recording, reloadMistakes, toast, t])

  const handleDeleteMistake = useCallback(async (id: string) => {
    try {
      await window.api.deleteMistake(id)
      await reloadMistakes()
    } catch (err) {
      toast({ title: t('record.toast.mistakeDeleteFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    }
  }, [reloadMistakes, toast, t])

  // ── Bookmarks ─────────────────────────────────────────────────────────
  // Recording-scoped, so they work even on orphan recordings (no Riot
  // game data needed). Reload after any add/delete so the timeline and
  // side list stay in sync.
  const reloadBookmarks = useCallback(async () => {
    if (!recordingId) { setBookmarks([]); return }
    try {
      const list = await window.api.listBookmarks(recordingId)
      setBookmarks(list)
    } catch {
      setBookmarks([])
    }
  }, [recordingId])

  useEffect(() => { reloadBookmarks() }, [reloadBookmarks])

  const handleAddBookmark = useCallback(async (payload: { videoTimeMs: number; label?: string; color?: string }) => {
    if (!recordingId) return
    try {
      await window.api.createBookmark({ recordingId, ...payload })
      await reloadBookmarks()
      toast({ title: t('record.toast.bookmarkAdded'), description: t('record.toast.savedAt', { time: formatMs(payload.videoTimeMs) }) })
    } catch (err) {
      toast({ title: t('record.toast.bookmarkFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    }
  }, [recordingId, reloadBookmarks, toast, t])

  const handleDeleteBookmark = useCallback(async (id: string) => {
    try {
      await window.api.deleteBookmark(id)
      await reloadBookmarks()
    } catch (err) {
      toast({ title: t('record.toast.bookmarkDeleteFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    }
  }, [reloadBookmarks, toast, t])

  const handleAutoDetect = useCallback(async () => {
    if (!recording?.gameId) return
    setAutoDetecting(true)
    try {
      const res = await window.api.autoDetectMistakes(recording.gameId)
      await reloadMistakes()
      toast({
        title: t('record.toast.autoDetectDone'),
        description: t('record.toast.autoDetectSummary', { created: res.created, skipped: res.skipped }),
        variant: res.created > 0 ? undefined : 'destructive',
      })
    } catch (err) {
      toast({ title: t('record.toast.autoDetectFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    } finally {
      setAutoDetecting(false)
    }
  }, [recording, reloadMistakes, toast, t])

  // Fetch in-game events + the recording's precise startOffsetSec once we
  // know which game this recording is linked to. Both are best-effort — the
  // markers degrade gracefully when either piece is missing.
  useEffect(() => {
    let cancelled = false
    if (!recording?.gameId) {
      setGameEvents([]); setRecordingStartOffsetSec(null); setEventsDiag(null)
      return
    }
    // Use the diagnostic variant on initial load so we can surface
    // "timeline fetch failed" or "player not resolved" instead of silently
    // showing an empty timeline. `forceRefetch: false` keeps the cache.
    window.api.refreshGameEvents(recording.gameId, false)
      .then((res) => {
        if (cancelled) return
        setGameEvents(res.events ?? [])
        setEventsDiag(res.diag ?? null)
      })
      .catch(() => { /* no events available — quietly hide markers */ })
    window.api.getRecording(recording.gameId)
      .then((r) => { if (!cancelled) setRecordingStartOffsetSec(r?.startOffsetSec ?? null) })
      .catch(() => { /* leave null — eventSync falls back to duration-based estimate */ })
    return () => { cancelled = true }
  }, [recording?.gameId, dataNonce])

  // « Replay instantané » (Back, 29/11): the video plays first, the Riot data arrives after. The game gets its match
  // (game:updated), then the post-game analysis pushes its stages (game:analysis-ready: mistakes, then micro-review):
  // each one reloads the events and the mistakes. Within 6 min of the game's end, what has not arrived yet shows as
  // « en cours… »; after that, as it is.
  const [mistakesArrived, setMistakesArrived] = useState(false)
  useEffect(() => {
    const gameId = recording?.gameId
    if (!gameId) return
    const offUpdated = window.api.onGameUpdated((info) => { if (info.gameId === gameId) setDataNonce((n) => n + 1) })
    const offReady = window.api.onGameAnalysisReady?.((info) => {
      if (info.gameId !== gameId) return
      if (info.stage === 'mistakes') setMistakesArrived(true)
      setDataNonce((n) => n + 1)
    })
    return () => { offUpdated(); offReady?.() }
  }, [recording?.gameId])
  const endedAt = recording?.gameEndAt ? Date.parse(recording.gameEndAt) : NaN
  const [now, setNow] = useState(() => Date.now())
  const recent = Number.isFinite(endedAt) && now - endedAt < PENDING_WINDOW_MS
  // Re-render once the waiting window closes, so the « en cours… » placeholders go.
  useEffect(() => {
    if (!recent) return
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1000, endedAt + PENDING_WINDOW_MS - Date.now()))
    return () => clearTimeout(timer)
  }, [recent, endedAt])
  const selfTag = !!useUserStore((s) => s.user?.selfTagMistakes)
  const loadState: PlayerLoadState | undefined = !recording?.gameId || recording.isOrphaned ? undefined : {
    events: gameEvents.length > 0 ? 'ready' : eventsDiag === null || recent ? 'pending' : 'none',
    eventsCount: gameEvents.length,
    mistakes: recent && !selfTag && !mistakesArrived && !mistakes.some((m) => m.autoDetected) ? 'pending' : 'ready',
  }

  // The recording may still be finalizing (remux) when the page opens: the banner stays until recording:ready.
  const [finalizing, setFinalizing] = useState(false)
  useEffect(() => {
    let alive = true
    window.api.isRecordingFinalizing?.().then((on) => { if (alive && on) setFinalizing(true) }).catch(() => {})
    const offProcessing = window.api.onRecordingProcessing((d) => { if (!d.gameId || d.gameId === recording?.gameId) setFinalizing(true) })
    const offReady = window.api.onRecordingReady((d) => {
      if (d.gameId && recording?.gameId && d.gameId !== recording.gameId) return
      setFinalizing(false)
      void loadData()
    })
    const offFailed = window.api.onRecordingFailed((d) => {
      setFinalizing(false)
      toast({ title: t('recording.finalizationFailed'), description: d.reason, variant: 'destructive' })
    })
    return () => { alive = false; offProcessing(); offReady(); offFailed() }
  }, [recording?.gameId]) // eslint-disable-line react-hooks/exhaustive-deps -- subscriptions for this game only

  // Manual "Refresh events" — drops the cache and refetches from Riot.
  // Useful when the first fetch failed (rate limit, transient network).
  // Also recomputes startOffsetSec on the backend, so we re-pull the
  // recording row to pick up the new offset (otherwise markers from a
  // bad-offset backfill would stay off-screen).
  const eventsLoad = useCancellableLoad()
  const eventsRun = eventsLoad.run
  const handleRefreshEvents = useCallback(async () => {
    if (!recording?.gameId) return
    setRefreshingEvents(true)
    try {
      // 10/12 « chargement infini »: cancellable, given up after a stall (useCancellableLoad).
      const res = await eventsRun(() => window.api.refreshGameEvents(recording.gameId!, true))
      if (res === undefined) return
      setGameEvents(res.events ?? [])
      setEventsDiag(res.diag ?? null)
      try {
        const r = await window.api.getRecording(recording.gameId)
        setRecordingStartOffsetSec(r?.startOffsetSec ?? null)
      } catch { /* leave previous value */ }
      if (res.events.length > 0) {
        toast({ title: t('record.toast.eventsRefreshed'), description: t('record.toast.eventsLoaded', { count: res.events.length }) })
      } else {
        const reasonHint =
          res.diag.reason === 'timeline-fetch-failed' ? t('record.events.timelineUnreachable')
          : res.diag.reason === 'player-not-resolved' ? t('record.events.playerNotFound', { champion: recording.champion })
          : res.diag.reason === 'no-match-id' ? t('record.events.noMatchId')
          : res.diag.reason === 'empty-timeline' ? t('record.events.emptyTimeline')
          : res.diag.message ?? t('record.events.none')
        toast({ title: t('record.toast.noEvents'), description: reasonHint, variant: 'destructive' })
      }
    } catch (err) {
      toast({ title: t('record.toast.refreshFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    } finally {
      setRefreshingEvents(false)
    }
  }, [recording, toast, t, eventsRun])

  const handleUnlink = useCallback(async () => {
    if (!recording?.gameId) return
    await window.api.unlinkRecording(recording.gameId)
    toast({ title: t('record.toast.unlinked'), description: t('record.toast.unlinkedDesc') })
    await loadData()
  }, [recording, loadData, toast, t])

  // Manual recovery for the orphan path: ask the backend to look up this
  // single recording in Riot match history. On success, reload so the
  // player picks up the new gameId / startOffset / markers.
  const [tryingLink, setTryingLink] = useState(false)
  const handleTryLink = useCallback(async () => {
    if (!recording?.id) return
    setTryingLink(true)
    try {
      const result = await window.api.backfillOrphanRecordings(recording.id)
      if (result.linked > 0) {
        toast({ title: t('record.toast.linked'), description: t('record.toast.linkedDesc') })
        await loadData()
      } else if (result.skipped > 0) {
        toast({
          title: t('record.toast.alreadyLinked'),
          description: t('record.toast.alreadyLinkedDesc'),
          variant: 'destructive',
        })
      } else {
        toast({
          title: t('record.toast.noMatch'),
          description: t('record.toast.noMatchDesc'),
          variant: 'destructive',
        })
      }
    } catch (err) {
      toast({ title: t('record.toast.linkFailed'), description: (err as Error)?.message ?? t('record.toast.unknownError'), variant: 'destructive' })
    } finally {
      setTryingLink(false)
    }
  }, [recording, loadData, toast, t])

  // One player in the whole app (DECISIONS 21/11): the Review's v2 player, its bar, filters, clip mode, note and mistake.
  const layers = useReviewPlayerStore((s) => s.layers)
  const setLayers = useReviewPlayerStore((s) => s.setLayers)
  const timeRef = useRef({ sec: 0, durationSec: 0 })
  const offsetSec = () => (recording?.createdAt && recording.gameEndAt && recording.gameDuration ? deriveOffsetSec({
    gameEndAt: new Date(recording.gameEndAt), gameDurationSec: recording.gameDuration, recordingCreatedAt: new Date(recording.createdAt),
    videoDurationSec: timeRef.current.durationSec || recording.gameDuration, startOffsetSec: recordingStartOffsetSec,
  }) : 0)
  // « Prise de note » (N): a marked note, its tags saved as mistakes when the recording has its game.
  const takeNote = async (n: { videoTimeMs: number; text: string; tagSlugs: string[] }) => {
    if (!recording) return
    const labels = n.tagSlugs.map((slug) => mistakeTags.find((x) => x.slug === slug)?.label ?? slug)
    const label = [n.text, labels.join(', ')].filter(Boolean).join(' · ').slice(0, 200)
    try {
      await window.api.createBookmark({ recordingId: recording.id, videoTimeMs: n.videoTimeMs, label, color: NOTE_BOOKMARK_COLOR })
      if (recording.gameId && !recording.isOrphaned) {
        const off = offsetSec()
        const gameTimeSec = Math.max(0, Math.round(n.videoTimeMs / 1000 + (Number.isFinite(off) ? off : 0)))
        for (const slug of n.tagSlugs) {
          const tag = mistakeTags.find((x) => x.slug === slug)
          if (tag) await window.api.createMistake({ gameId: recording.gameId, tagId: tag.id, gameTimeSec, videoTimeMs: n.videoTimeMs, recordingId: recording.id })
        }
        if (n.tagSlugs.length) await reloadMistakes()
      }
      await reloadBookmarks()
      toast({ title: t('recording.note.saved'), variant: 'gold' })
    } catch {
      toast({ title: t('recording.note.failed'), variant: 'destructive' })
      throw new Error('NOTE_NOT_SAVED')
    }
  }

  // Only the clips list reloads (29/11): a full reload showed the loading state, unmounting the player, its position
  // and the clip dialog (its « Partager » step closed at once).
  const reloadClips = useCallback(async () => {
    if (!recordingId) return
    try { setClips(await window.api.listClips(recordingId) ?? []) } catch { /* keep the list shown */ }
  }, [recordingId])

  const handleDeleteClip = async (id: string) => {
    await window.api.deleteClip(id)
    await reloadClips()
  }

  const handleYtUpload = async () => {
    if (!recording?.filePath) return
    setYtState('uploading'); setYtProgress(0); setYtError(null)
    try {
      const r = await window.api.youtubeUpload({
        filePath: recording.filePath,
        title: `${championDisplayName(recording.champion)} — ${resultWord(t, recording)} | Ascend`,
        description: t('record.youtube.description'), visibility: 'unlisted',
      })
      setYtUrl(r.url); setYtState('done')
      if (recording.gameId) await window.api.setYoutubeUrl(recording.gameId, r.url)
    } catch (err: any) { setYtError(err?.message ?? t('record.youtube.failed')); setYtState('error') }
  }

  // « Review partielle » (29/11): the played time of this game's recording, by batches (60 s = partial review).
  const rootRef = useRef<HTMLDivElement>(null)
  useReviewWatchTime(rootRef, recording?.gameId ?? null)

  // « Fiches matchup » (DECISIONS 10/12): the card's strong-timing windows on the timeline, and the question when playback
  // reaches one; the answer becomes a note of the review (a « Prise de note » bookmark at that moment).
  const matchupReview = useMatchupReview(recording && !recording.isOrphaned ? recording.gameId : null)
  const [timingPause, setTimingPause] = useState(0)
  const feedMatchup = (videoSec: number) => {
    const off = offsetSec()
    if (matchupReview.feed(videoSec + (Number.isFinite(off) ? off : 0))) setTimingPause((n) => n + 1)
  }
  // The YouTube version of the recording (no local file): the same windows on a strip under the video, the same question.
  // Its time comes from the embedded player (useYouTubePlayer); the YouTube upload is the recording, so the offset is the recording's.
  const yt = useYouTubePlayer()
  const ytOffset = () => { const off = offsetSec(); return Number.isFinite(off) ? off : 0 }
  useEffect(() => {
    if (!recording?.youtubeUrl || !yt.ready) return
    if (matchupReview.feed(yt.time + ytOffset())) yt.pause()
  }, [yt.time]) // eslint-disable-line react-hooks/exhaustive-deps -- once per second of the embedded player
  const answerTiming = (a: Parameters<typeof matchupReview.answer>[0]) => {
    const text = matchupReview.answer(a)
    const videoSec = yt.ready ? yt.now() : timeRef.current.sec
    if (text) void takeNote({ videoTimeMs: Math.round(videoSec * 1000), text, tagSlugs: [] }).catch(() => {})
  }

  if (loading) return (
    <div className="flex items-center gap-3 px-1 py-16 text-[15px] text-ink-hi" data-testid="record-player-loading">
      <Loader2 className="h-4 w-4 animate-spin text-ink-low" /><span>{t('record.player.loading')}</span>
    </div>
  )
  if (error || !recording) return (
    <div className="px-1 py-16" data-testid="record-player-not-found">
      <p className="text-[15px] font-semibold text-ink-hi">{error ?? t('record.player.notFound')}</p>
      <button type="button" onClick={goBack} className="mt-1 text-[13px] text-ink hover:text-ink-hi">
        {t(cameFromApp ? 'record.player.backPrev' : 'record.player.back')}
      </button>
    </div>
  )

  // Resolve the active clip (if any). When `?clipId=` is set we play the
  // clip's own file — each clip is a standalone mp4 produced by ffmpeg
  // during creation, so it's already trimmed to the requested range.
  const activeClip = activeClipId ? clips.find((c) => c.id === activeClipId) ?? null : null
  const videoSrc = activeClip?.filePath
    ? toNxmUrl(activeClip.filePath)
    : recording.filePath
      ? toNxmUrl(recording.filePath)
      : null

  const clearClipMode = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('clipId')
    setSearchParams(next, { replace: true })
  }
  const selectClip = (clipId: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('clipId', clipId)
    setSearchParams(next, { replace: true })
  }

  const linkedGameId = !recording.isOrphaned ? recording.gameId : null
  const relinkFile = async () => {
    if (!linkedGameId) return
    setRelinking(true)
    try {
      const r = await window.api.linkRecordingFile(linkedGameId)
      if (r?.error) throw new Error(r.message)
      if (!r) return
      setFileMissing(false)
      await loadData()
    } catch (err) {
      toast({ title: t('recording.panel.linkFailed'), description: (err as Error)?.message ?? t('recording.panel.unknownError'), variant: 'destructive' })
    } finally { setRelinking(false) }
  }
  const removeRecording = async () => {
    try {
      await window.api.deleteRecordingById(recording.id)
      navigate('/record')
    } catch (err) {
      toast({ title: t('record.toast.deleteFailed'), description: (err as Error)?.message ?? String(err), variant: 'destructive' })
    }
  }
  const canClip = !!videoSrc && !activeClip && !fileMissing
  const sideTabs: SideExtraTab[] = [
    {
      id: 'clips', title: t('recordPlayer.clips.tab'), count: clips.length,
      restContent: videoSrc && clips.length > 0
        ? <ul>{clips.map((clip) => <ClipRow key={clip.id} clip={clip} onDelete={() => handleDeleteClip(clip.id)} onPlay={() => selectClip(clip.id)} isActive={clip.id === activeClipId} />)}</ul>
        : undefined,
      label: <><Scissors className="h-3.5 w-3.5" aria-hidden />{!videoSrc && <span>{t('recordPlayer.clips.tab')}</span>}<span className="tabular-nums">{clips.length}</span></>,
      content: videoSrc
        ? <ClipsTab clips={clips} canClip={canClip} creatingClip={creatingClip} onNewClip={openClipEditor} onDeleteClip={handleDeleteClip} onPlayClip={selectClip} activeClipId={activeClipId} />
        : <YoutubeClipsTab linkedGameId={linkedGameId} onLinked={loadData} />,
    },
    {
      id: 'share', title: t('record.share.tab'),
      label: <><Share2 className="h-3.5 w-3.5" aria-hidden />{!videoSrc && <span>{t('record.share.tab')}</span>}</>,
      content: recording.filePath
        ? <ShareTab filePath={recording.filePath} champion={recording.champion} result={resultWord(t, recording)} isOrphaned={recording.isOrphaned}
            ytState={ytState} ytProgress={ytProgress} ytUrl={ytUrl} ytError={ytError} ytConnected={ytConnected} onYtUpload={handleYtUpload} />
        : recording.youtubeUrl ? <YoutubeShareTab url={recording.youtubeUrl} /> : null,
    },
  ]

  return (
    // Direction A « partie annotée » (DECISIONS 29/11, docs/design/refonte-ui/record-player-*.png).
    <div ref={rootRef} className="flex h-full min-h-0 flex-col gap-4 animate-fade-in" data-testid="record-player-page">
      <PageHeader
        recording={recording}
        backLabel={t(cameFromApp ? 'record.player.backPrev' : 'record.player.back')}
        onBack={goBack}
        onNavigate={(p) => navigate(p)}
        onReview={handleOpenReview}
        reviewLoading={creatingReview}
        onUnlink={handleUnlink}
        onTryLink={handleTryLink}
        tryingLink={tryingLink}
        eventsCount={gameEvents.length}
        eventsDiag={eventsDiag}
        onRefreshEvents={handleRefreshEvents}
        onCancelRefreshEvents={eventsLoad.cancel}
        refreshingEvents={refreshingEvents}
        onAutoDetectMistakes={handleAutoDetect}
        autoDetectingMistakes={autoDetecting}
        mistakeCount={mistakes.length}
        mistakesPending={loadState?.mistakes === 'pending'}
      />

      {finalizing && (
        <div className="flex items-start gap-3 rounded-md border border-rule bg-surface px-4 py-3" role="status" data-testid="record-player-finalizing">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-ink-low" />
          <div>
            <p className="text-[14px] font-semibold text-ink-hi">{t('record.player.finalizing')}</p>
            <p className="text-[13px] text-ink">{t('record.player.finalizingDesc')}</p>
          </div>
        </div>
      )}

      {/* A clip playing (record-player-3 « Clip en lecture »): its own trimmed file, a way back to the full game. */}
      {activeClip && (
        <div className="shrink-0" data-testid="clip-playing-banner">
          <div className="flex items-center gap-6 rounded-md border border-rule-strong px-4 py-2.5">
            <span className="text-[11px] text-ink-low">{t('recordPlayer.clipBanner.label')}</span>
            <span className="truncate text-[14px] font-semibold text-ink-hi">{activeClip.title || t('record.clips.clip')}</span>
            <span className="text-[13px] tabular-nums text-ink">{formatMs(activeClip.startMs)} – {formatMs(activeClip.endMs)}</span>
            <button type="button" onClick={clearClipMode} className="ml-auto text-[13px] font-semibold text-brand hover:text-ink-hi">
              {t('recordPlayer.clipBanner.full')}
            </button>
          </div>
          <p className="mt-1.5 text-[12px] text-ink-low">{t('recordPlayer.clipBanner.desc')}</p>
        </div>
      )}

      {/* Player — the video and its side panel, the bar below. When a clip plays, the clip editor is off (a clip of a
          clip would be confusing) and the trimmed file plays end to end, without events, mistakes or bookmarks. */}
      {videoSrc ? (
        <VideoReviewPlayer
          // Force the underlying <video> to remount when switching between
          // the recording and a clip — avoids stale buffer / seek state.
          key={activeClipId ?? 'full'}
          src={videoSrc}
          notes={[]}
          layers={layers}
          onLayersChange={setLayers}
          sidePanel
          loadState={activeClip ? undefined : loadState}
          clipRecordingId={activeClip ? undefined : recording.id}
          inputRecordingId={activeClip ? undefined : recording.id}
          clipOpen={clipOpen}
          onClipModeChange={setCreatingClip}
          onClipSaved={() => { void reloadClips() }}
          onTakeNote={activeClip ? undefined : takeNote}
          onTimeChange={(sec, durationSec) => { timeRef.current = { sec, durationSec }; if (!activeClip) feedMatchup(sec) }}
          timingWindows={activeClip ? undefined : matchupReview.barWindows}
          pauseRequest={timingPause}
          videoOverlay={!activeClip && matchupReview.asking && matchupReview.ctx ? (
            <MatchupTimingPrompt window={matchupReview.asking} champion={matchupReview.ctx.timeline.champion} opponent={matchupReview.ctx.timeline.opponent}
              label={matchupReview.labelOf(matchupReview.asking)} opponentName={matchupReview.nameOf(matchupReview.ctx.timeline.opponent)} onAnswer={answerTiming} />
          // User 10/12: the lane matchup has no card yet → « veux-tu la remplir maintenant ? » (the editor opens here).
          ) : !activeClip && linkedGameId && matchupReview.missing ? <MatchupFillOffer gameId={linkedGameId} review={matchupReview} /> : undefined}
          // 03/12 (no page scroll at 1024 / 1440 / 1920): room left for the header, the bar and the clips tab row; the clips
          // list and the share tab are side panel tabs since audit v2 (07/12). Clip mode no longer grows the bar (R-7).
          // Audit v2 (07/12): the video box takes the height left (the picture letterboxed inside), no band under the bar.
          videoMaxHeight={activeClip ? 'h-[calc(100vh-24.75rem)] max-[1199px]:h-[calc(100vh-30.5rem)] min-h-[200px]' : 'h-[calc(100vh-21.25rem)] max-[1199px]:h-[calc(100vh-27rem)] min-h-[200px]'}
          // Don't pass events when playing a clip — the gameTimeMs values
          // would be misaligned against the trimmed file.
          gameEvents={activeClip ? [] : gameEvents}
          gameMeta={!activeClip && recording.gameEndAt && recording.gameDuration && recording.createdAt ? {
            gameEndAt: recording.gameEndAt,
            gameDurationSec: recording.gameDuration,
            recordingCreatedAt: recording.createdAt,
            startOffsetSec: recordingStartOffsetSec,
          } : undefined}
          // Deep-link seek (Lane Phase chart → replay). Ignored in clip mode
          // since the trimmed file has a different time-base.
          seekToGameTimeSec={activeClip ? undefined : seekToGameTimeSec}
          mistakes={activeClip ? [] : mistakes}
          mistakeTags={mistakeTags}
          onAddMistake={activeClip ? undefined : handleAddMistake}
          onDeleteMistake={handleDeleteMistake}
          // Bookmarks are stored against the parent file's video time: none on a clip (same as mistakes).
          bookmarks={activeClip ? [] : bookmarks}
          onAddBookmark={activeClip ? undefined : handleAddBookmark}
          onDeleteBookmark={handleDeleteBookmark}
          sideExtraTabs={sideTabs}
          onFileNotFound={() => setFileMissing(true)}
          fileMissingActions={(
            <>
              {linkedGameId && (
                <button type="button" disabled={relinking} onClick={() => void relinkFile()} data-testid="file-missing-relink"
                  className="flex h-9 items-center gap-1.5 rounded-md bg-brand px-4 text-[13px] font-semibold text-ground hover:bg-ink-hi disabled:opacity-60">
                  {relinking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderInput className="h-3.5 w-3.5" />}{t('record.player.relinkFile')}
                </button>
              )}
              <button type="button" onClick={() => setConfirmRemove(true)} data-testid="file-missing-remove"
                className="flex h-9 items-center gap-1.5 rounded-md border border-rule-strong px-4 text-[13px] font-semibold text-ink-hi hover:border-brand">
                <Trash2 className="h-3.5 w-3.5" />{t('record.player.removeRecording')}
              </button>
            </>
          )}
        />
      ) : recording.youtubeUrl ? (
        // Audit v2 (07/12): the YouTube video and the same side panel as the file player (Clips · Partager), the row
        // filling the page; under 1200 px the panel goes under the video.
        // Follow-up 07/12: no tall panel holding two short blocks: the video takes the height, Clips and Partager sit side by
        // side under it in a band sized to its content.
        <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="record-player-youtube">
          <div className="relative min-h-[200px] w-full flex-1 overflow-hidden rounded-md bg-black">
            <iframe ref={yt.iframeRef} onLoad={yt.onLoad} title={t('a11y.youtubePlayer')} src={youTubeEmbedSrc(extractYtId(recording.youtubeUrl) ?? '', null, window.location.origin)} className="h-full w-full" allow="autoplay; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            {matchupReview.asking && matchupReview.ctx && (
              <div className="absolute left-3 top-3 z-20 max-w-[min(440px,calc(100%-24px))]">
                <MatchupTimingPrompt window={matchupReview.asking} champion={matchupReview.ctx.timeline.champion} opponent={matchupReview.ctx.timeline.opponent}
                  label={matchupReview.labelOf(matchupReview.asking)} opponentName={matchupReview.nameOf(matchupReview.ctx.timeline.opponent)} onAnswer={answerTiming} />
              </div>
            )}
            {!matchupReview.asking && linkedGameId && matchupReview.missing && (
              <div className="absolute left-3 top-3 z-20 max-w-[min(440px,calc(100%-24px))]"><MatchupFillOffer gameId={linkedGameId} review={matchupReview} /></div>
            )}
          </div>
          {matchupReview.ctx && (
            <TimingStrip windows={matchupReview.barWindows} gameSec={yt.time + ytOffset()} gameEndSec={matchupReview.ctx.timeline.gameEndSec} onSeek={(g) => yt.seekTo(Math.max(0, g - ytOffset()))} />
          )}
          <div className="grid shrink-0 grid-cols-2 divide-x divide-rule rounded-md border border-rule bg-surface" data-testid="record-player-youtube-band">
            <YoutubeClipsTab linkedGameId={linkedGameId} onLinked={loadData} />
            <YoutubeShareTab url={recording.youtubeUrl} />
          </div>
        </div>
      ) : (
        <NoVideo gameId={recording.isOrphaned ? null : recording.gameId} onLinked={loadData} />
      )}

      <ConfirmDialog open={confirmRemove} onOpenChange={setConfirmRemove}
        title={t('record.player.removeConfirmTitle')} description={t('record.player.removeConfirmDesc')}
        confirmLabel={t('record.player.removeRecording')} onConfirm={() => void removeRecording()} />
    </div>
  )
}

// ── Header ────────────────────────────────────────────────────────────────────

interface HeaderProps {
  recording: RecordingDetail
  backLabel: string
  onBack: () => void
  onNavigate: (p: string) => void
  onReview: () => void
  reviewLoading: boolean
  onUnlink: () => void
  onTryLink: () => void
  tryingLink: boolean
  eventsCount: number
  eventsDiag: { reason: string; message?: string; frameCount?: number; playerResolvedVia?: string } | null
  onRefreshEvents: () => void
  /** 10/12: stops a running events refresh. */
  onCancelRefreshEvents?: () => void
  refreshingEvents: boolean
  onAutoDetectMistakes: () => void
  autoDetectingMistakes: boolean
  mistakeCount: number
  mistakesPending: boolean
}

/** An outlined action of the header (record-player-1: 214 événements ↻ · Laning phase · Erreurs (7) · Délier). */
function HeaderBtn({ onClick, title, disabled, tone, testid, wide, children }: { onClick: () => void; title?: string; disabled?: boolean; tone?: string; testid?: string; wide?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={title} disabled={disabled} data-testid={testid}
      className={cn(wide ? 'hidden min-[1440px]:flex' : 'flex', 'h-9 items-center gap-1.5 whitespace-nowrap rounded-md border border-rule-strong px-4 text-[13px] font-semibold text-ink-hi transition-colors hover:border-brand disabled:cursor-wait disabled:opacity-60')}
      style={tone ? { color: tone, borderColor: `color-mix(in srgb, ${tone} 55%, transparent)` } : undefined}>
      {children}
    </button>
  )
}

/** The header's « ⋯ » menu under 1440 px (R-4): its items, Échap and a click outside close it. */
function MoreMenu({ items }: { items: Array<{ key: string; label: string; title?: string; onSelect: () => void; disabled?: boolean }> }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus() } }
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey, true)
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', onKey, true) }
  }, [open])
  return (
    <div ref={ref} className="relative min-[1440px]:hidden" data-testid="record-more">
      <button ref={btn} type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={t('recordPlayer.more')} title={t('recordPlayer.more')}
        className="flex h-9 w-9 items-center justify-center rounded-md border border-rule-strong text-ink-hi hover:border-brand">
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-40 mt-1 min-w-[200px] rounded-md border border-rule bg-raised py-1 shadow-[0_8px_24px_rgb(0_0_0/.45)]">
          {items.map((it) => (
            <button key={it.key} type="button" role="menuitem" title={it.title} disabled={it.disabled} data-testid={`record-more-${it.key}`}
              onClick={() => { setOpen(false); it.onSelect() }}
              className="block w-full px-4 py-2 text-left text-[13px] text-ink-hi hover:bg-surface disabled:opacity-50">
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function PageHeader({ recording, backLabel, onBack, onNavigate, onReview, reviewLoading, onUnlink, onTryLink, tryingLink, eventsCount, eventsDiag, onRefreshEvents, onCancelRefreshEvents, refreshingEvents, onAutoDetectMistakes, autoDetectingMistakes, mistakeCount, mistakesPending }: HeaderProps) {
  const { t, i18n: { language } } = useTranslation()
  const ended = new Date(recording.gameEndAt)
  const dateStr = `${ended.toLocaleDateString(language, { day: 'numeric', month: 'short' })}, ${ended.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })}`
  const queue = !recording.isOrphaned && recording.queueType && recording.queueType !== 'unknown' ? queueLabel(recording.queueType) : null
  const linked = !recording.isOrphaned && !!recording.gameId
  const facts = [
    linked ? `${recording.kills}/${recording.deaths}/${recording.assists}` : null,
    linked ? formatGameTime(recording.gameDuration) : null,
    dateStr,
    queue,
    t('recordPlayer.recordedBy', { source: sourceLabel(recording.source) }),
  ].filter(Boolean)

  return (
    <header className="shrink-0" data-testid="record-player-header">
      <button type="button" onClick={onBack} className="flex items-center gap-0.5 text-[13px] text-ink hover:text-ink-hi">
        <ChevronLeft className="h-3.5 w-3.5" />{backLabel}
      </button>
      <div className="mt-2 flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {/* 05/12 (user): the matchup with both champions' icons, then the sessions the game belongs to. */}
            <h1 className="flex items-center gap-2.5 font-display normal-case text-[26px] font-bold leading-[34px] text-ink-hi">
              <ChampName id={recording.champion} size={32} inline />
              {recording.opponentChampion && <><span className="text-[15px] font-normal text-ink-low">vs</span><ChampName id={recording.opponentChampion} size={32} inline /></>}
            </h1>
            <RecordSessionChips gameId={recording.gameId} />
          </div>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-4 text-[13px] text-ink">
            {linked
              ? (() => { const o = outcomeOf({ matchId: recording.matchId, duration: recording.gameDuration, win: recording.win }); return <span className={cn('font-semibold', o !== 'win' && o !== 'loss' && 'text-ink-low')} style={o === 'win' ? { color: DATA_COLOR.win } : o === 'loss' ? { color: DATA_COLOR.loss } : undefined} title={outcomeTitle(t, o)}>{o === 'win' ? t('record.victory') : o === 'loss' ? t('record.defeat') : outcomeLong(t, o)}</span> })()
              : <span className="text-ink-low">{t('recordPlayer.noOpponent')}</span>}
            <span className="tabular-nums">{facts.join(' · ')}</span>
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {/* 05/12: ask the coach to review this game (a task for them, RequestReviewButton). */}
          {recording.gameId && <RequestReviewButton gameId={recording.gameId} className="h-9" />}
          {/* An orphan recording: look the game up in Riot's match history. */}
          {recording.isOrphaned && (
            <HeaderBtn onClick={onTryLink} disabled={tryingLink} title={t('record.card.tryLinkHint')} tone="var(--accent)" testid="record-try-link">
              {tryingLink && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {tryingLink ? t('record.card.linking') : t('record.card.tryLink')}
            </HeaderBtn>
          )}

          {/* Events: the count and a refresh (frames in the tooltip); « Aucun marqueur · Actualiser » with the reason. */}
          {linked && eventsDiag && (eventsCount > 0 ? (
            <HeaderBtn wide onClick={onRefreshEvents} disabled={refreshingEvents} testid="record-events"
              title={eventsDiag.frameCount ? t('record.events.refreshHintFrames', { count: eventsCount, frames: eventsDiag.frameCount }) : t('record.events.refreshHint', { count: eventsCount })}>
              <span className="tabular-nums">{t('record.events.count', { count: eventsCount })}</span>
              <RefreshCw className={cn('h-3 w-3', refreshingEvents && 'animate-spin')} />
            </HeaderBtn>
          ) : (
            <HeaderBtn wide onClick={onRefreshEvents} disabled={refreshingEvents} title={eventsDiag.message ?? t('record.events.retryHint')} testid="record-events">
              {refreshingEvents ? t('record.events.refreshing') : t('record.events.noMarkers')}
            </HeaderBtn>
          ))}
          {linked && onCancelRefreshEvents && <CancelLoadButton compact busy={refreshingEvents} onCancel={onCancelRefreshEvents} />}

          {linked && (
            <>
              {/* Lane Phase Comparator: the cached Riot timeline per minute against the direct opponent. */}
              <HeaderBtn wide onClick={() => onNavigate(`/lane-phase/${recording.gameId}?rec=${recording.id}`)} title={t('record.player.lanePhaseHint')} testid="record-lane-phase">
                {t('record.player.lanePhase')}
              </HeaderBtn>
              {/* Mistake heuristics on the cached timeline. Idempotent (no duplicate within 3 s), so clicking again is safe. */}
              <HeaderBtn onClick={onAutoDetectMistakes} disabled={autoDetectingMistakes} title={t('record.player.autoDetectHint')} testid="record-auto-detect">
                {autoDetectingMistakes && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {mistakesPending && !autoDetectingMistakes ? `${t('record.player.mistakesLabel')}…` : t('record.player.mistakes', { count: mistakeCount })}
              </HeaderBtn>
              <HeaderBtn wide onClick={onUnlink} title={t('record.player.unlinkHint')} testid="record-unlink">{t('record.player.unlink')}</HeaderBtn>
              {/* Under 1440 px (review R-4): Événements, Laning phase and Délier go into « ⋯ », Erreurs and Review stay. */}
              <MoreMenu items={[
                ...(eventsDiag ? [{ key: 'events', label: eventsCount > 0 ? t('record.events.count', { count: eventsCount }) : t('record.events.noMarkers'), title: eventsDiag.message, onSelect: onRefreshEvents, disabled: refreshingEvents }] : []),
                { key: 'lane', label: t('record.player.lanePhase'), title: t('record.player.lanePhaseHint'), onSelect: () => onNavigate(`/lane-phase/${recording.gameId}?rec=${recording.id}`) },
                { key: 'unlink', label: t('record.player.unlink'), title: t('record.player.unlinkHint'), onSelect: onUnlink },
              ]} />
            </>
          )}

          {recording.youtubeUrl && (
            <HeaderBtn onClick={() => window.open(recording.youtubeUrl!, '_blank')} testid="record-youtube">
              <ExternalLink className="h-3.5 w-3.5" />YouTube
            </HeaderBtn>
          )}

          {/* ONE « Review » button (DECISIONS 21/11): the game's Review; a recording with no game opens the external review. */}
          {(recording.filePath || linked) && (
            <button type="button" disabled={reviewLoading} data-testid="record-review-button"
              onClick={linked ? () => onNavigate(`/review?gameId=${recording.gameId}`) : onReview}
              className="flex h-9 items-center gap-1.5 rounded-md bg-brand px-6 text-[13px] font-semibold text-ground hover:bg-ink-hi disabled:opacity-60">
              {reviewLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('record.player.review')}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

// ── No video file ─────────────────────────────────────────────────────────────

/** « Aucun fichier vidéo lié » (record-player-3): find the recording, link a local file or add a YouTube link. */
function NoVideo({ gameId, onLinked }: { gameId: string | null; onLinked: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [ytOpen, setYtOpen] = useState(false)
  const [yt, setYt] = useState('')
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    try { await fn(); onLinked() } catch (err) {
      toast({ title: t('recording.panel.linkFailed'), description: (err as Error)?.message ?? t('recording.panel.unknownError'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  return (
    <div className="flex aspect-video max-h-[calc(100vh-22rem)] flex-col items-center justify-center gap-2 rounded-md border border-rule bg-surface px-6 text-center" data-testid="record-player-no-video">
      <p className="text-[15px] font-semibold text-ink-hi">{t('record.player.noVideo')}</p>
      {gameId ? (
        ytOpen ? (
          <div className="mt-1 flex w-full max-w-md items-center gap-2">
            <input type="url" value={yt} onChange={(e) => setYt(e.target.value)} placeholder="https://youtube.com/watch?v=…" aria-label={t('recording.panel.youtubeUrl')} autoFocus
              className="h-8 min-w-0 flex-1 rounded-md border border-field bg-ground px-2.5 text-[13px] text-ink-hi placeholder:text-ink-low focus:border-brand focus:outline-none" />
            <button type="button" disabled={busy || !yt.trim()} onClick={() => void run(() => window.api.setYoutubeUrl(gameId, yt.trim()))}
              className="h-8 rounded-md bg-brand px-3 text-[13px] font-semibold text-ground disabled:opacity-40">{t('recording.panel.saveLink')}</button>
            <button type="button" onClick={() => setYtOpen(false)} className="h-8 px-2 text-[13px] text-ink">{t('common.cancel')}</button>
          </div>
        ) : (
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[13px]">
            <button type="button" disabled={busy} onClick={() => void run(() => window.api.scanRecordings())} className="text-brand hover:text-ink-hi">{t('recording.panel.scan')}</button>
            <span aria-hidden className="text-ink-low">·</span>
            <button type="button" disabled={busy} onClick={() => void run(async () => { const r = await window.api.linkRecordingFile(gameId); if (r?.error) throw new Error(r.message) })} className="text-brand hover:text-ink-hi">{t('recording.panel.linkFile')}</button>
            <span aria-hidden className="text-ink-low">·</span>
            <button type="button" onClick={() => setYtOpen(true)} className="text-brand hover:text-ink-hi">{t('recording.panel.addYoutube')}</button>
          </p>
        )
      ) : (
        <p className="text-[13px] text-ink">{t('recordPlayer.noVideoDesc')}</p>
      )}
    </div>
  )
}

// ── Side panel tabs: Clips · Partager (audit v2 07/12: in the side panel, never over the bar) ──────────────

function ClipsTab({ clips, canClip, creatingClip, onNewClip, onDeleteClip, onPlayClip, activeClipId }: {
  clips: ClipEntry[]; canClip: boolean; creatingClip: boolean; onNewClip: () => void
  onDeleteClip: (id: string) => void; onPlayClip: (id: string) => void; activeClipId: string | null
}) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col" data-testid="clips-tab">
      {canClip && (
        <button type="button" onClick={onNewClip} disabled={creatingClip} data-testid="new-clip"
          className="mx-3 mb-1.5 mt-1 flex h-8 items-center justify-center gap-1.5 rounded-md border border-rule-strong text-[13px] font-semibold text-brand hover:border-brand disabled:opacity-50">
          {creatingClip ? t('record.clips.clipping') : t('record.clips.new')}<kbd className="font-sans text-[11px] text-ink-low">C</kbd>
        </button>
      )}
      {clips.length === 0
        ? (
          <div className="px-4 py-3">
            <p className="text-[13px] font-semibold text-ink-hi">{t('record.clips.none')}</p>
            <p className="mt-1 text-[12px] leading-[18px] text-ink">{t('record.clips.emptyDesc')}</p>
          </div>
        )
        : <ul>{clips.map((clip) => <ClipRow key={clip.id} clip={clip} onDelete={() => onDeleteClip(clip.id)} onPlay={() => onPlayClip(clip.id)} isActive={clip.id === activeClipId} />)}</ul>}
    </div>
  )
}

/** A YouTube-only recording: no local file, so no clip; relink the file to cut some. */
function YoutubeClipsTab({ linkedGameId, onLinked }: { linkedGameId: string | null; onLinked: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <div className="px-4 py-3" data-testid="clips-tab">
      <p className="text-[13px] font-semibold text-ink-hi">{t('record.clips.none')}</p>
      <p className="mt-1 text-[12px] leading-[18px] text-ink">{t('record.clips.needsRecording')}</p>
      <p className="mt-2 text-[12px] leading-[18px] text-ink-low">{t('recordPlayer.youtubeOnly')}</p>
      {linkedGameId && (
        <button type="button" disabled={busy} data-testid="yt-link-file"
          onClick={async () => {
            setBusy(true)
            try { const r = await window.api.linkRecordingFile(linkedGameId); if (r?.error) throw new Error(r.message); onLinked() } catch (err) {
              toast({ title: t('recording.panel.linkFailed'), description: (err as Error)?.message ?? t('recording.panel.unknownError'), variant: 'destructive' })
            } finally { setBusy(false) }
          }}
          className="mt-3 flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] font-semibold text-ink-hi hover:border-brand disabled:opacity-60">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FolderInput className="h-3.5 w-3.5" />}{t('recording.panel.linkFile')}
        </button>
      )}
    </div>
  )
}

/** A YouTube-only recording's Partager: its link, to copy or open. */
function YoutubeShareTab({ url }: { url: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  return (
    <div className="px-4 py-3" data-testid="share-tab">
      <p className="text-[13px] font-semibold text-ink-hi">{t('record.share.youtubeLink')}</p>
      <p className="mt-1 truncate text-[12px] text-ink" title={url}>{url}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => { void navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
          className="flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-[13px] font-semibold text-ground hover:bg-ink-hi">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? t('share.copied') : t('record.youtube.copy')}
        </button>
        <button type="button" onClick={() => window.open(url, '_blank')}
          className="flex h-8 items-center gap-1.5 rounded-md border border-rule-strong px-3 text-[13px] font-semibold text-ink-hi hover:border-brand">
          <ExternalLink className="h-3.5 w-3.5" />{t('record.youtube.open')}
        </button>
      </div>
    </div>
  )
}

// ── Share tab ─────────────────────────────────────────────────────────────────

function ShareTab({ filePath, champion, result, isOrphaned, ytState, ytProgress, ytUrl, ytError, ytConnected, onYtUpload }: { filePath: string; champion: string; result: string; isOrphaned?: boolean; ytState: YoutubeUploadState; ytProgress: number; ytUrl: string | null; ytError: string | null; ytConnected: boolean; onYtUpload: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-5 px-4 py-3" data-testid="share-tab">
      {/* Discord — inline share panel */}
      <section>
        <p className="mb-2 text-[13px] font-semibold text-ink-hi">{t('record.share.discord')}</p>
        <ClipSharePanel filePath={filePath} fileSize={0} title={isOrphaned ? champion : `${champion} — ${result}`} />
      </section>

      {/* YouTube, unlisted: progress, then copy / open the link (record-player-3 « Onglet Partager »). */}
      {ytConnected && (
        <section data-testid="share-youtube">
          <p className="text-[13px] font-semibold text-ink-hi">{t('record.youtube.upload')}</p>
          {ytState === 'idle' && (
            <button type="button" onClick={onYtUpload} className="mt-2 h-8 rounded-md border border-rule-strong px-3 text-[13px] font-semibold text-ink-hi hover:border-brand">
              YouTube
            </button>
          )}
          {ytState === 'uploading' && (
            <div className="mt-2 flex items-center gap-3 text-[13px] text-ink">
              <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-rule"><div className="h-full bg-brand transition-[width] duration-300 ease-linear" style={{ width: `${ytProgress}%` }} /></div>
              <span className="tabular-nums text-ink-hi">{t('record.youtube.uploading', { pct: ytProgress })}</span>
            </div>
          )}
          {ytState === 'done' && ytUrl && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
              <span className="flex items-center gap-1" style={{ color: DATA_COLOR.win }}><Check className="h-3.5 w-3.5" />{t('record.youtube.uploaded')}</span>
              <button type="button" onClick={() => navigator.clipboard.writeText(ytUrl)} className="flex items-center gap-1 text-ink hover:text-ink-hi"><Copy className="h-3.5 w-3.5" />{t('record.youtube.copy')}</button>
              <a href={ytUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-ink hover:text-ink-hi"><ExternalLink className="h-3.5 w-3.5" />{t('record.youtube.open')}</a>
            </div>
          )}
          {ytState === 'error' && <p className="mt-2 text-[13px]" style={{ color: DATA_COLOR.loss }}>{ytError}</p>}
        </section>
      )}
    </div>
  )
}

// ── Clip row ──────────────────────────────────────────────────────────────────

function ClipRow({ clip, onDelete, onPlay, isActive }: {
  clip: ClipEntry
  onDelete: () => void
  onPlay: () => void
  isActive: boolean
}) {
  const { t } = useTranslation()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const title = clip.title ?? t('record.clips.clip')
  return (
    <li className={cn('group relative mx-1.5 flex items-start gap-2 rounded-md px-2.5 py-2 text-[13px] hover:bg-raised', isActive && 'bg-raised')} data-testid="clip-row">
      <button type="button" onClick={onPlay} title={t('record.clips.playHint')} aria-label={t('recordPlayer.clips.play', { title })}
        className="flex min-w-0 flex-1 items-start gap-2.5 text-left">
        <Play className={cn('mt-1 h-3 w-3 shrink-0 fill-current', isActive ? 'text-brand' : 'text-ink-hi')} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink-hi" title={title}>{title}</span>
          <span className="mt-0.5 block text-[11px] tabular-nums text-ink-low">
            {formatMs(clip.startMs)} → {formatMs(clip.endMs)} · {formatMs(clip.endMs - clip.startMs)}{clip.fileSize > 0 ? ` · ${formatFileSize(clip.fileSize)}` : ''}
          </span>
        </span>
      </button>
      {confirmDelete ? (
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-[12px]">
          <button type="button" onClick={onDelete} className="font-semibold" style={{ color: DATA_COLOR.loss }}>{t('recordPlayer.clips.confirmDelete')}</button>
          <button type="button" onClick={() => setConfirmDelete(false)} className="text-ink hover:text-ink-hi">{t('common.cancel')}</button>
        </span>
      ) : (
        <button type="button" onClick={() => setConfirmDelete(true)} aria-label={t('recordPlayer.clips.delete')} title={t('recordPlayer.clips.delete')}
          className="-mr-1 -mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-low opacity-0 transition-opacity hover:text-fatale focus:opacity-100 group-hover:opacity-100">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  )
}
