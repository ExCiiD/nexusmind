import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { appEmbedUrl } from '@/lib/youtubeEmbed'
import { Youtube, Link2, Trash2, Loader2, ExternalLink, RefreshCw, Unlink, FileX2, ChevronDown, AlertTriangle, Film } from 'lucide-react'
import { clockOf, isTruncatedRecording } from '@/lib/recordingCoverage'
import { VideoReviewPlayer, type PlayerLoadState } from './VideoReviewPlayer'
import { cn } from '@/lib/utils'
import { RecordingMediaPanel } from './RecordingMediaPanel'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from 'react-i18next'
import type { TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import type { GameEvent, Mistake, MistakeTag } from '@/lib/ipc'
import { toNxmUrl } from '@/lib/mediaCore'
import { useReviewPlayerStore } from '@/store/useReviewPlayerStore'
import { useUserStore } from '@/store/useUserStore'
import { deriveOffsetSec } from '@/lib/eventSync'
import { useNavigate } from 'react-router-dom'
import { NOTE_BOOKMARK_COLOR } from '@/lib/playerLayers'
import { useReviewWatchTime } from '@/hooks/useReviewWatchTime'
import { useCancellableLoad } from '@/hooks/useCancellableLoad'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'
import { MatchupFillOffer, MatchupTimingPrompt, useMatchupReview } from '@/pages/Matchups/MatchupTimingPrompt'
import { formatClock } from '@/lib/youtubeEmbed'

// ── Types & helpers ───────────────────────────────────────────────────────────

interface Recording {
  id: string
  gameId: string
  filePath: string | null
  youtubeUrl: string | null
  source: string
  createdAt?: string
  startOffsetSec?: number | null
}

function extractYoutubeId(url: string): string | null {
  try {
    const u = new URL(url)
    if (u.hostname.includes('youtube.com')) return u.searchParams.get('v')
    if (u.hostname === 'youtu.be') return u.pathname.slice(1)
  } catch {}
  return null
}

// ── Component ─────────────────────────────────────────────────────────────────

interface GameRecordingPanelProps {
  gameId: string
  readonly?: boolean
  hasReview?: boolean
  onReviewDeleted?: () => void
  timelineNotes?: TimelineNote[]
  /** Game timing meta — required to align timeline event markers with video */
  gameMeta?: {
    gameEndAt: string | Date
    gameDurationSec: number
  }
  onAddNote?: (note: TimelineNote) => void
  onEditNote?: (index: number, newText: string) => void
  onDeleteNote?: (index: number) => void
  /**
   * The Review's single player (DECISIONS 21/11): open from the start, driven by the micro-review box through
   * useReviewPlayerStore (seek, the moment's window and markers), with the layer toggles.
   */
  shared?: boolean
  /** 05/12: the Review's right panel, shown inside the player in fullscreen. */
  fullscreenAside?: ReactNode
}

export function GameRecordingPanel({ gameId, readonly, hasReview, onReviewDeleted, timelineNotes = [], gameMeta, onAddNote, onEditNote, onDeleteNote, shared = false, fullscreenAside }: GameRecordingPanelProps) {
  const { toast } = useToast()
  const { t } = useTranslation()
  const [recording, setRecording] = useState<Recording | null>(null)
  const [loading, setLoading] = useState(true)
  const [scanning, setScanning] = useState(false)
  const [showYtInput, setShowYtInput] = useState(false)
  const [ytUrl, setYtUrl] = useState('')
  const [saving, setSaving] = useState(false)
  const [open, setOpen] = useState(shared)
  // The Review's « Vidéo » tab (layout audit 02/12): the file, its actions and the clips fold under one line, so the video
  // and its bar fit the screen; creating a clip opens it.
  const [filesOpen, setFilesOpen] = useState(!shared)
  const seek = useReviewPlayerStore((s) => (shared ? s.seek : null))
  // The micro-review moment, only while the right panel shows the micro-review (or the panel is closed).
  const clip = useReviewPlayerStore((s) => (shared && (s.activeTab !== 'notes' || !s.panelOpen) ? s.clip : null))
  const layers = useReviewPlayerStore((s) => s.layers)
  const setLayers = useReviewPlayerStore((s) => s.setLayers)
  // « Je tague mes erreurs moi-même »: no « Erreurs détectées » filter.
  const hideMistakes = !!useUserStore((s) => s.user?.selfTagMistakes)
  const rootRef = useRef<HTMLDivElement>(null)
  // « Review partielle » (29/11): the played time of the game's video on « Revoir », by batches (60 s = partial review).
  useReviewWatchTime(rootRef, gameId)
  // A seek from the micro-review box opens the player and brings it into view.
  useEffect(() => {
    if (!seek) return
    setOpen(true)
    rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [seek])
  const [fileNotFound, setFileNotFound] = useState(false)
  const [confirmDeleteVideo, setConfirmDeleteVideo] = useState(false)
  // True while ffmpeg/remux is finalizing the just-stopped recording. The
  // recording row may already exist in the DB but the file is not yet playable
  // (no moov atom, 0:00 duration). We block the player UI behind a clear
  // "Finalizing…" overlay until `recording:ready` arrives.
  const [processing, setProcessing] = useState(false)
  // In-game events (kills, dragons, towers…) for the player timeline markers.
  // Best-effort: empty array if timeline isn't available for this match.
  const [gameEvents, setGameEvents] = useState<GameEvent[]>([])

  // Mistake Library — same data plane as RecordPlayerPage, surfaced here so
  // the review player's sidebar exposes the "Mistakes" section/chip too.
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const [mistakeTags, setMistakeTags] = useState<MistakeTag[]>([])

  // Clip mode: run by the single player (DECISIONS 21/11 « Mode clip, nouvelle interface »); here, its triggers.
  const [clipSaveKey, setClipSaveKey] = useState(0)
  const [clipOpen, setClipOpen] = useState<{ nonce: number; gameWindow?: { startSec: number; endSec: number } | null } | null>(null)
  const [clipModeOn, setClipModeOn] = useState(false)
  const openClipMode = (gameWindow?: { startSec: number; endSec: number } | null) => setClipOpen((c) => ({ nonce: (c?.nonce ?? 0) + 1, gameWindow }))
  const timeRef = useRef({ sec: 0, durationSec: 0 })
  // 29/11/2026: the video's real length, to say so when it covers much less than the game (0:08 recordings).
  const [videoDurationSec, setVideoDurationSec] = useState(0)
  useEffect(() => { setVideoDurationSec(0) }, [recording?.filePath])
  const truncated = isTruncatedRecording(videoDurationSec, gameMeta?.gameDurationSec)
  const [seekVideo, setSeekVideo] = useState<{ ms: number; nonce: number } | null>(null)
  const navigate = useNavigate()
  const clipRequest = useReviewPlayerStore((s) => (shared ? s.clipRequest : null))

  const load = useCallback(async () => {
    setLoading(true)
    setFileNotFound(false)
    try {
      const r = await window.api.getRecording(gameId)
      setRecording(r)
    } finally {
      setLoading(false)
    }
  }, [gameId])

  useEffect(() => { load() }, [load])

  // The compact game-event list. The backend lazily fetches + caches the timeline blob if needed; we just consume
  // the result. 29/11/2026: the page opens right at game end, before the Riot data, so the list is asked again when
  // the game gets its match (game:updated) and when the post-game analysis has the timeline (game:analysis-ready).
  const [dataNonce, setDataNonce] = useState(0)
  useEffect(() => {
    let cancelled = false
    window.api.getGameEvents(gameId)
      .then((evts) => { if (!cancelled && (evts?.length || !dataNonce)) setGameEvents(evts ?? []) })
      .catch(() => { /* best-effort, timeline often unavailable */ })
    return () => { cancelled = true }
  }, [gameId, dataNonce])
  useEffect(() => {
    const bump = (info: { gameId: string }) => { if (info.gameId === gameId) setDataNonce((n) => n + 1) }
    const offUpdated = window.api.onGameUpdated(bump)
    const offReady = window.api.onGameAnalysisReady?.((info) => { if (info.stage === 'mistakes') { if (info.gameId === gameId) setMistakesArrived(true); bump(info) } })
    return () => { offUpdated(); offReady?.() }
  }, [gameId])
  // « Replay instantané » (29/11): within 6 min of the game's end, what has not arrived yet shows as « en cours… ».
  const [mistakesArrived, setMistakesArrived] = useState(false)
  const endedAt = gameMeta?.gameEndAt ? new Date(gameMeta.gameEndAt).getTime() : NaN
  const [nowMs, setNowMs] = useState(() => Date.now())
  const recent = Number.isFinite(endedAt) && nowMs - endedAt < 6 * 60_000
  useEffect(() => {
    if (!recent) return
    const timer = setTimeout(() => setNowMs(Date.now()), Math.max(1000, endedAt + 6 * 60_000 - Date.now()))
    return () => clearTimeout(timer)
  }, [recent, endedAt])

  // Mistake tags are a near-static catalog (seeded on app start) — load once.
  useEffect(() => {
    window.api.listMistakeTags().then(setMistakeTags).catch(() => setMistakeTags([]))
  }, [])

  // Review v2 (spec § 19, § 21): the recording's bookmarks are the « Notes marquées »; « Prise de note » adds one.
  const bookmarks = useReviewPlayerStore((s) => s.bookmarks)
  const setBookmarks = useReviewPlayerStore((s) => s.setBookmarks)
  const bookmarksNonce = useReviewPlayerStore((s) => s.bookmarksNonce)
  const togglePanel = useReviewPlayerStore((s) => s.togglePanel)
  const panelOpen = useReviewPlayerStore((s) => s.panelOpen)
  const panelSide = useReviewPlayerStore((s) => s.panelSide)
  const toggleSide = useReviewPlayerStore((s) => s.toggleSide)
  // The reopen tab: « Micro-review 2 / 3 » or « Notes marquées 4 », the tab the panel would show.
  const mrCount = useReviewPlayerStore((s) => s.microReviewCount)
  const activeTab = useReviewPlayerStore((s) => s.activeTab)
  const panelTabLabel = activeTab === 'notes' || !mrCount
    ? `${t('review.panel.notes')} ${bookmarks.length}`
    : `${t('review.panel.microReview')} ${mrCount.done} / ${mrCount.total}`
  const videoSeek = useReviewPlayerStore((s) => (shared ? s.videoSeek : null))
  useEffect(() => {
    if (!shared || !recording?.id) { if (shared) setBookmarks([]); return }
    let alive = true
    window.api.listBookmarks(recording.id).then((l) => { if (alive) setBookmarks(l) }).catch(() => { if (alive) setBookmarks([]) })
    return () => { alive = false }
  }, [shared, recording?.id, bookmarksNonce, setBookmarks])
  // A marked note clicked in the right panel: the player jumps there.
  useEffect(() => { if (videoSeek) setSeekVideo({ ms: videoSeek.ms, nonce: Date.now() }) }, [videoSeek])
  // Beta.20 « AUTO »: the detected mistakes, for the side panel.
  useEffect(() => {
    if (!shared) return
    useReviewPlayerStore.setState({
      detectedMistakes: mistakes.filter((m) => m.autoDetected).sort((a, b) => a.gameTimeSec - b.gameTimeSec)
        .map((m) => ({ id: m.id, gameTimeSec: m.gameTimeSec, videoTimeMs: m.videoTimeMs ?? null, label: m.tag?.label ?? '' })),
    })
    return () => useReviewPlayerStore.setState({ detectedMistakes: [] })
  }, [shared, mistakes])
  // Beta.20: no resume at an older position; the one-shot requests die with this player (or its game).
  useEffect(() => () => { if (shared) useReviewPlayerStore.getState().clearRequests() }, [shared, gameId])

  const reloadMistakes = useCallback(async () => {
    try {
      setMistakes(await window.api.listMistakesByGame(gameId))
    } catch {
      setMistakes([])
    }
  }, [gameId])

  useEffect(() => { reloadMistakes() }, [reloadMistakes, dataNonce])

  const handleAddMistake = useCallback(async (payload: {
    tagId: string
    gameTimeSec: number
    videoTimeMs?: number
    note?: string
    severity?: number
  }) => {
    try {
      await window.api.createMistake({
        gameId,
        tagId: payload.tagId,
        gameTimeSec: payload.gameTimeSec,
        videoTimeMs: payload.videoTimeMs,
        note: payload.note,
        severity: payload.severity,
        recordingId: recording?.id,
      })
      await reloadMistakes()
      toast({ title: t('mistakes.tagged', { defaultValue: 'Mistake tagged' }) })
    } catch (err) {
      toast({ title: t('mistakes.tagFailed', { defaultValue: 'Failed to tag mistake' }), description: (err as Error)?.message, variant: 'destructive' })
    }
  }, [gameId, recording?.id, reloadMistakes, toast, t])

  /** « Prise de note » (§ 21): a bookmark at that time (the text, then its tags), and each tag as my mistake there. */
  const takeNote = async (n: { videoTimeMs: number; text: string; tagSlugs: string[] }) => {
    if (!recording) return
    const labels = n.tagSlugs.map((slug) => mistakeTags.find((x) => x.slug === slug)?.label ?? slug)
    const label = [n.text, labels.join(', ')].filter(Boolean).join(' · ').slice(0, 200)
    try {
      await window.api.createBookmark({ recordingId: recording.id, videoTimeMs: n.videoTimeMs, label, color: NOTE_BOOKMARK_COLOR })
      const gameTimeSec = Math.max(0, Math.round(n.videoTimeMs / 1000 + offsetSec()))
      for (const slug of n.tagSlugs) {
        const tag = mistakeTags.find((x) => x.slug === slug)
        if (tag) await window.api.createMistake({ gameId, tagId: tag.id, gameTimeSec, videoTimeMs: n.videoTimeMs, recordingId: recording.id })
      }
      setBookmarks(await window.api.listBookmarks(recording.id))
      if (n.tagSlugs.length) await reloadMistakes()
      toast({ title: t('recording.note.saved'), variant: 'gold' })
    } catch {
      toast({ title: t('recording.note.failed'), variant: 'destructive' })
      throw new Error('NOTE_NOT_SAVED')
    }
  }

  const handleDeleteMistake = useCallback(async (id: string) => {
    try {
      await window.api.deleteMistake(id)
      await reloadMistakes()
    } catch (err) {
      toast({ title: t('mistakes.deleteFailed', { defaultValue: 'Failed to delete mistake' }), description: (err as Error)?.message, variant: 'destructive' })
    }
  }, [reloadMistakes, toast, t])

  useEffect(() => {
    const off = window.api.onRecordingLinked((data) => {
      if (data.gameId !== gameId) return
      setProcessing(false)
      load()
    })
    return off
  }, [gameId, load])

  // Subscribe to finalization lifecycle so the panel can show a
  // "Finalizing video…" overlay instead of a 0:00 broken player.
  useEffect(() => {
    // 29/11/2026: this panel mounts right at game end, after recording:processing was sent: ask whether it runs.
    let alive = true
    window.api.isRecordingFinalizing?.().then((on) => { if (alive && on) setProcessing(true) }).catch(() => {})
    const offProcessing = window.api.onRecordingProcessing((data) => {
      // Auto path doesn't always know the gameId yet, but if it does and
      // it's NOT ours, ignore. If gameId is undefined, assume it's for the
      // currently active game (i.e. us, since this panel only mounts for one).
      if (data.gameId && data.gameId !== gameId) return
      setProcessing(true)
    })
    let readyFallback: ReturnType<typeof setTimeout> | null = null
    const offReady = window.api.onRecordingReady((data) => {
      if (data.gameId && data.gameId !== gameId) return
      // The file is final; the game gets it a moment later (recording:linked, just above). Until then the overlay
      // stays, instead of the "link a file" options; after 5 s without a link the panel shows what it has.
      window.api.getRecording(gameId).then((r) => {
        if (!alive) return
        if (r?.filePath) { setRecording(r); setProcessing(false); return }
        if (readyFallback) clearTimeout(readyFallback)
        readyFallback = setTimeout(() => { if (alive) { setProcessing(false); load() } }, 5_000)
      }).catch(() => { if (alive) { setProcessing(false); load() } })
    })
    const offFailed = window.api.onRecordingFailed((data) => {
      setProcessing(false)
      toast({
        title: t('recording.finalizationFailed', { defaultValue: 'Recording finalization failed' }),
        description: data.reason,
        variant: 'destructive',
      })
    })
    return () => { alive = false; if (readyFallback) clearTimeout(readyFallback); offProcessing(); offReady(); offFailed() }
  }, [gameId, load, toast, t])

  // ── Handlers ─────────────────────────────────────────────────────────────

  // 10/12 « chargement infini »: cancellable, given up after a stall (useCancellableLoad).
  const scanLoad = useCancellableLoad({ stallMs: 180_000 })
  const handleScan = async () => {
    setScanning(true)
    try { if ((await scanLoad.run(() => window.api.scanRecordings())) !== undefined) await load() }
    catch (err) { console.warn('[GameRecordingPanel] scan failed', err) }
    finally { setScanning(false) }
  }

  const handleLinkFile = async () => {
    try {
      const r = await window.api.linkRecordingFile(gameId)
      if (!r) return

      if (r.error) {
        console.error('[GameRecordingPanel] Link failed:', r.message)
        toast({
          title: t('recording.panel.linkFailed'),
          description: r.message ?? t('recording.panel.unknownError'),
          variant: 'destructive',
        })
        return
      }

      setRecording(r)
      setOpen(true)
    } catch (err) {
      console.error('[GameRecordingPanel] linkRecordingFile error:', err)
      toast({
        title: t('recording.panel.linkFailed'),
        description: (err as Error)?.message ?? t('recording.panel.unknownError'),
        variant: 'destructive',
      })
    }
  }

  const handleSaveYoutube = async () => {
    if (!ytUrl.trim()) return
    setSaving(true)
    try {
      const r = await window.api.setYoutubeUrl(gameId, ytUrl.trim())
      setRecording(r)
      setShowYtInput(false)
      setYtUrl('')
      setOpen(true)
    } finally { setSaving(false) }
  }

  const handleDeleteVideo = async () => {
    await window.api.deleteRecording(gameId)
    setRecording(null)
    setOpen(false)
    setConfirmDeleteVideo(false)
    toast({ title: t('recording.videoDeleted') })
  }

  const handleDeleteReview = async () => {
    await window.api.deleteReview(gameId)
    toast({ title: t('review.deleted') })
    onReviewDeleted?.()
  }

  const handleUnlink = async () => {
    await window.api.unlinkRecording(gameId)
    setRecording(null)
    setOpen(false)
    toast({ title: t('recording.panel.unlinked'), description: t('recording.panel.unlinkedDesc') })
  }

  /** The recording's offset: video time = game time − offset (the micro-review moment as a clip). */
  const offsetSec = () => (recording?.createdAt && gameMeta ? deriveOffsetSec({
    gameEndAt: new Date(gameMeta.gameEndAt), gameDurationSec: gameMeta.gameDurationSec,
    recordingCreatedAt: new Date(recording.createdAt), videoDurationSec: timeRef.current.durationSec || gameMeta.gameDurationSec,
    startOffsetSec: recording.startOffsetSec,
  }) : 0)
  // The player's time as game time (gameT = videoT + offset), for « à l'heure du lecteur » in the micro-review box.
  useEffect(() => {
    if (!shared || !recording?.filePath || fileNotFound) { if (shared) useReviewPlayerStore.setState({ playerGameTime: null }); return }
    useReviewPlayerStore.setState({ playerGameTime: () => Math.max(0, Math.round(timeRef.current.sec + offsetSec())) })
    return () => useReviewPlayerStore.setState({ playerGameTime: null })
  }, [shared, recording?.filePath, fileNotFound]) // eslint-disable-line react-hooks/exhaustive-deps -- offsetSec reads the recording

  // « Clipper ce moment » (micro-review panel): the player's clip mode on the moment's window (game seconds).
  useEffect(() => {
    if (!clipRequest) return
    setOpen(true)
    openClipMode({ startSec: clipRequest.startSec, endSec: clipRequest.endSec })
    rootRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [clipRequest?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps -- once per request

  // ── Render ────────────────────────────────────────────────────────────────

  const youtubeId = recording?.youtubeUrl ? extractYoutubeId(recording.youtubeUrl) : null
  const loadState: PlayerLoadState | undefined = recent ? {
    events: gameEvents.length > 0 ? 'ready' : 'pending',
    eventsCount: gameEvents.length,
    mistakes: !hideMistakes && !mistakesArrived && !mistakes.some((m) => m.autoDetected) ? 'pending' : 'ready',
  } : undefined
  const momentCount = timelineNotes.filter((n) => n.videoTime !== undefined).length
  // Direction A (29/11): plain text actions on the panel's last line (Délier · Supprimer la vidéo · Supprimer la review).
  const quiet = 'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-ink hover:bg-raised hover:text-ink-hi'
  const danger = 'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-fatale hover:bg-raised'

  // « Fiches matchup » (DECISIONS 10/12, audit F-4): the card's strong-timing windows on the bar, the « en as-tu profité ? »
  // question when playback reaches one (the answer becomes a timeline note of the review), and the offer to fill an
  // empty sheet. Only in the Revue's own player (shared), not in read-only views.
  const matchupReview = useMatchupReview(shared && !readonly ? gameId : null)
  const [timingPause, setTimingPause] = useState(0)
  const feedMatchup = (videoSec: number) => {
    const off = offsetSec()
    if (matchupReview.feed(videoSec + (Number.isFinite(off) ? off : 0))) setTimingPause((n) => n + 1)
  }
  const answerTiming = (a: Parameters<typeof matchupReview.answer>[0]) => {
    const text = matchupReview.answer(a)
    if (!text || !onAddNote) return
    const sec = Math.round(timeRef.current.sec)
    onAddNote({ time: formatClock(sec + Math.round(offsetSec() || 0)), note: text, videoTime: sec })
  }

  if (loading) return null

  return (
    <div ref={rootRef} className={cn('overflow-hidden rounded-md border border-rule bg-surface', shared && 'flex min-h-full flex-col')} data-testid="game-recording-panel">
      {/* Collapsible header (direction A, 29/11): the title, then the source and the moments as plain text. */}
      {!shared && <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-raised/40"
      >
        <span className="text-[15px] font-semibold text-ink-hi">{t('recording.panel.title')}</span>
        {recording && <span className="text-[12px] capitalize text-ink-low">{recording.source}</span>}
        {momentCount > 0 && <span className="text-[12px] tabular-nums text-ink">{t('recordPlayer.panelRecording.moments', { count: momentCount })}</span>}
        <ChevronDown className={cn('ml-auto h-4 w-4 text-ink-low transition-transform', open && 'rotate-180')} aria-hidden />
      </button>}

      {(shared || open) && (
        <div className={cn(!shared && 'border-t border-rule', shared && 'flex flex-1 flex-col')}>
          {/* Finalization overlay — shown while ffmpeg/remux is still writing
              the file. Without this, the user lands on a 0:00 player and
              thinks the recording is broken. */}
          {processing && !recording?.filePath && (
            <div className="flex flex-col items-center gap-2 bg-ground p-8 text-center" role="status" data-testid="recording-finalizing">
              <Loader2 className="h-5 w-5 animate-spin text-ink-low" />
              <p className="text-[15px] font-semibold text-ink-hi">
                {t('recording.finalizing', { defaultValue: 'Finalizing video…' })}
              </p>
              <p className="max-w-md text-[13px] text-ink">
                {t('recording.finalizingDesc', {
                  defaultValue: 'The recording is being processed. This usually takes 10-60 seconds for a full game. The player will appear automatically when it\'s ready.',
                })}
              </p>
            </div>
          )}

          {/* Local file — VideoReviewPlayer + clips + share */}
          {recording?.filePath && (
            <div className="p-4 space-y-2">
              {truncated && !processing && (
                <div className="flex items-start gap-2 rounded-md border border-rule bg-ground px-3 py-2 text-[13px] text-ink-hi" role="status" data-testid="recording-truncated">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
                  <span>{t('recording.truncated', { video: clockOf(videoDurationSec), game: clockOf(gameMeta?.gameDurationSec ?? 0) })}</span>
                </div>
              )}
              {processing && (
                <div className="flex items-center gap-2 rounded-md border border-rule bg-ground px-3 py-2 text-[13px] text-ink-hi" role="status">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ink-low" />
                  <span>{t('recording.finalizing', { defaultValue: 'Finalizing video — playback may be limited until it\'s done.' })}</span>
                </div>
              )}
              <VideoReviewPlayer
                src={toNxmUrl(recording.filePath)}
                seekToGameTimeSec={seek?.gameSec ?? null}
                seekNonce={seek?.nonce}
                clip={clip}
                layers={shared ? (hideMistakes ? { ...layers, mistakes: false } : layers) : undefined}
                onLayersChange={shared ? setLayers : undefined}
                hideMistakes={hideMistakes}
                bookmarks={shared ? bookmarks : undefined}
                onTakeNote={shared && !readonly ? takeNote : undefined}
                onTogglePanel={shared ? togglePanel : undefined}
                panelOpen={panelOpen}
                panelSide={panelSide}
                onToggleSide={shared ? toggleSide : undefined}
                panelTabLabel={panelTabLabel}
                fullscreenAside={shared ? fullscreenAside : undefined}
                barExtra={shared ? (
                  <button type="button" onClick={() => navigate(`/lane-phase/${gameId}?rec=${recording.id}`)} data-testid="laning-phase-button"
                    title={t('record.player.lanePhaseHint')}
                    className="flex h-8 items-center whitespace-nowrap rounded-md border border-rule px-3 text-[13px] text-ink hover:border-rule-strong hover:text-ink-hi">
                    {t('recording.bar.laningPhase')}
                  </button>
                ) : undefined}
                onTimeChange={(sec, durationSec) => { timeRef.current = { sec, durationSec }; if (shared && !readonly) feedMatchup(sec) }}
                timingWindows={matchupReview.barWindows}
                pauseRequest={timingPause}
                videoOverlay={matchupReview.asking && matchupReview.ctx ? (
                  <MatchupTimingPrompt window={matchupReview.asking} champion={matchupReview.ctx.timeline.champion} opponent={matchupReview.ctx.timeline.opponent}
                    label={matchupReview.labelOf(matchupReview.asking)} opponentName={matchupReview.nameOf(matchupReview.ctx.timeline.opponent)} onAnswer={answerTiming} />
                ) : matchupReview.missing ? <MatchupFillOffer gameId={gameId} review={matchupReview} /> : undefined}
                onDurationKnown={setVideoDurationSec}
                loadState={loadState}
                seekVideo={seekVideo}
                clipRecordingId={shared && !readonly ? recording.id : undefined}
                inputRecordingId={recording.id}
                clipOpen={clipOpen}
                onClipModeChange={setClipModeOn}
                onClipSaved={() => setClipSaveKey((k) => k + 1)}
                notes={timelineNotes}
                onAddNote={onAddNote}
                onEditNote={onEditNote}
                onDeleteNote={onDeleteNote}
                onFileNotFound={() => setFileNotFound(true)}
                readonly={readonly}
                // Review « Vidéo » tab (02/12): the video and its bar fit 900 px of height under the page header and tabs.
                videoMaxHeight={shared ? 'max-h-[calc(100vh-36rem)] min-h-[300px]' : 'max-h-[62vh] min-h-[300px]'}
                gameEvents={gameEvents}
                gameMeta={gameMeta && recording.createdAt ? {
                  gameEndAt: gameMeta.gameEndAt,
                  gameDurationSec: gameMeta.gameDurationSec,
                  recordingCreatedAt: recording.createdAt,
                  startOffsetSec: recording.startOffsetSec,
                } : undefined}
                mistakes={mistakes}
                mistakeTags={mistakeTags}
                onAddMistake={handleAddMistake}
                onDeleteMistake={handleDeleteMistake}
              />

              {fileNotFound && !readonly ? (
                <div className="flex flex-wrap items-center gap-1 pt-1" data-testid="file-not-found-actions">
                  <button type="button" onClick={handleLinkFile} className={quiet}><Link2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.relink')}</button>
                  <button type="button" onClick={handleUnlink} className={quiet}><Unlink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.unlink')}</button>
                  <button type="button" onClick={handleDeleteVideo} className={danger}><Trash2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.removeEntry')}</button>
                </div>
              ) : !readonly && (
                <>
                  {shared && (
                    <button type="button" onClick={() => setFilesOpen((v) => !v)} aria-expanded={filesOpen || clipModeOn} data-testid="recording-files-toggle"
                      className="flex h-7 w-full items-center gap-2 px-0.5 text-left text-[12px] text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', (filesOpen || clipModeOn) && 'rotate-180')} aria-hidden />
                      <span>{t('recordPlayer.panelRecording.filesToggle')}</span>
                      <span className="capitalize">· {recording.source}</span>
                      {momentCount > 0 && <span className="tabular-nums">· {t('recordPlayer.panelRecording.moments', { count: momentCount })}</span>}
                    </button>
                  )}
                  {(filesOpen || clipModeOn) && <>
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <span className="max-w-[55%] truncate text-[12px] text-ink-low" title={recording.filePath}>{recording.filePath}</span>
                    <div className="flex shrink-0 items-center gap-1" data-testid="recording-actions">
                      <button type="button" onClick={handleUnlink} className={quiet} title={t('recording.unlinkButton')}><Unlink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.unlink')}</button>
                      {confirmDeleteVideo ? (
                        <>
                          <button type="button" onClick={handleDeleteVideo} className={cn(danger, 'font-semibold')}>{t('recording.confirmDeleteVideo')}</button>
                          <button type="button" onClick={() => setConfirmDeleteVideo(false)} className={quiet}>{t('common.cancel')}</button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setConfirmDeleteVideo(true)} className={danger} title={t('recording.deleteVideoButton')}><Trash2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteVideo')}</button>
                      )}
                      {hasReview && (
                        <button type="button" onClick={handleDeleteReview} className={danger} title={t('recording.deleteReviewButton')}><FileX2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteReview')}</button>
                      )}
                    </div>
                  </div>
                  <RecordingMediaPanel
                    recordingId={recording.id}
                    filePath={recording.filePath}
                    title={t('recording.panel.title')}
                    creatingClip={clipModeOn}
                    onNewClip={() => openClipMode()}
                    clipSaveKey={clipSaveKey}
                  />
                  </>}
                </>
              )}
            </div>
          )}

          {/* YouTube embed */}
          {youtubeId && (
            <div className="p-4 space-y-3">
              <div className="relative w-full" style={{ paddingTop: '56.25%' }}>
                <iframe
                  title={t('a11y.youtubePlayer')}
                  className="absolute inset-0 w-full h-full rounded-md"
                  src={appEmbedUrl(`https://www.youtube.com/embed/${youtubeId}`)}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
              {!readonly && (
                <div className="flex items-center justify-between">
                  <a href={recording!.youtubeUrl!} target="_blank" rel="noreferrer" className={quiet}>
                    <ExternalLink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.openYoutube')}
                  </a>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={handleUnlink} className={quiet} title={t('recording.unlinkButton')}><Unlink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.unlink')}</button>
                    <button type="button" onClick={handleDeleteVideo} className={danger} title={t('recording.deleteVideoButton')}><Trash2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteVideo')}</button>
                    {hasReview && (
                      <button type="button" onClick={handleDeleteReview} className={danger} title={t('recording.deleteReviewButton')}><FileX2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteReview')}</button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* YouTube URL only (no embed) */}
          {recording?.youtubeUrl && !youtubeId && (
            <div className="px-4 py-3 flex items-center justify-between">
              <a href={recording.youtubeUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-[13px] font-semibold text-brand hover:text-ink-hi">
                <ExternalLink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.openYoutubeLink')}
              </a>
              {!readonly && (
                <div className="flex items-center gap-1">
                  <button type="button" onClick={handleUnlink} className={quiet} title={t('recording.unlinkButton')}><Unlink className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.unlink')}</button>
                  <button type="button" onClick={handleDeleteVideo} className={danger} title={t('recording.deleteVideoButton')}><Trash2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteVideo')}</button>
                  {hasReview && (
                    <button type="button" onClick={handleDeleteReview} className={danger} title={t('recording.deleteReviewButton')}><FileX2 className="h-3.5 w-3.5" />{t('recordPlayer.panelRecording.deleteReview')}</button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* No recording yet — link options */}
          {/* Audit v2 (07/12): in the Revue, a game without a video shows its empty state as tall as the column beside
              the right panel (it was a short card above a 400-750 px hole). */}
          {!recording && !readonly && !processing && (
            <div className={cn('p-4 space-y-3', shared && 'flex flex-1 flex-col items-center justify-center text-center')}>
              {showYtInput ? (
                <div className="space-y-2">
                  <input
                    type="url"
                    value={ytUrl}
                    onChange={(e) => setYtUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    aria-label={t('recording.panel.youtubeUrl')}
                    className="w-full rounded-md border border-rule bg-raised px-3 py-2 text-sm text-ink placeholder:text-ink-low/50 focus:outline-none focus:border-brand"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={handleSaveYoutube} disabled={saving || !ytUrl.trim()} className="gap-1">
                      {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Youtube className="h-3 w-3" />}
                      {t('recording.panel.saveLink')}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => { setShowYtInput(false); setYtUrl('') }}>{t('common.cancel')}</Button>
                  </div>
                </div>
              ) : (
                <div data-testid="recording-link-options" className={cn(shared && 'flex flex-col items-center gap-2')}>
                  {shared && <Film className="h-8 w-8 text-ink-low" aria-hidden />}
                  <p className="text-[14px] font-semibold text-ink-hi">{t('record.player.noVideo')}</p>
                  <p className={cn('mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px]', shared && 'justify-center')}>
                    <button type="button" onClick={handleScan} disabled={scanning} className="flex items-center gap-1 text-brand hover:text-ink-hi disabled:opacity-60">
                      {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3 w-3" />}{t('recording.panel.scan')}
                    </button>
                    <CancelLoadButton compact busy={scanLoad.busy} onCancel={scanLoad.cancel} />
                    <span aria-hidden className="text-ink-low">·</span>
                    <button type="button" onClick={handleLinkFile} className="text-brand hover:text-ink-hi">{t('recording.panel.linkFile')}</button>
                    <span aria-hidden className="text-ink-low">·</span>
                    <button type="button" onClick={() => setShowYtInput(true)} className="text-brand hover:text-ink-hi">{t('recording.panel.addYoutube')}</button>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
