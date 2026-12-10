import { useState, useEffect, useCallback, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/useToast'
import { ExternalReviewHeader } from './ExternalReviewHeader'
import { VideoReviewPlayer } from '@/components/Recording/VideoReviewPlayer'
import { TimelineNoteInput, type TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import { DynamicKPIForm } from '@/components/ReviewForm/DynamicKPIForm'
import { RecordingMediaPanel } from '@/components/Recording/RecordingMediaPanel'
import { Loader2, Check, Link2, Trash2, Square, Save } from 'lucide-react'
import { ShareButton } from '@/components/Share/ShareButton'
import { formatMs, parseMmSs, toNxmUrl } from '@/lib/mediaCore'
import { parseYouTubeUrl } from '@/lib/youtubeEmbed'
import { cn } from '@/lib/utils'
import { YouTubeReviewPanel } from './YouTubeReviewPanel'
import { metaOfMatchData } from '@/lib/sharedReviewsCore'
import { CoachNotesCard, useMyCoachNotes } from '@/components/Share/coachNotes'

// ── Helpers ───────────────────────────────────────────────────────────────────

// ── External review data shape ────────────────────────────────────────────────

interface ExternalReview {
  id: string
  title: string
  filePath: string | null
  youtubeUrl?: string | null
  objectiveId: string | null
  objectiveIds: string
  selectedKpiIds: string
  kpiScores: string
  timelineNotes: string
  freeText: string | null
  playerName: string | null
  matchData: string | null
  createdAt: string
  updatedAt: string
}

// ── Page component ────────────────────────────────────────────────────────────

export function ExternalReviewPage() {
  const { t } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { toast } = useToast()

  // Review data
  const [review, setReview] = useState<ExternalReview | null>(null)
  const [loading, setLoading] = useState(true)
  const [timelineNotes, setTimelineNotes] = useState<TimelineNote[]>([])
  const [freeText, setFreeText] = useState('')
  const [kpiScores, setKpiScores] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [linkingFile, setLinkingFile] = useState(false)

  // Clip creation
  const [creatingClip, setCreatingClip] = useState(false)
  const [clipRange, setClipRange] = useState({ startMs: 0, endMs: 30_000 })
  const [clipTitle, setClipTitle] = useState('')
  const [startInput, setStartInput] = useState('0:00')
  const [endInput, setEndInput] = useState('0:30')
  const [savingClip, setSavingClip] = useState(false)
  /** Increments after each save to tell the media panel to reload clips */
  const [clipSaveKey, setClipSaveKey] = useState(0)

  // Recording lookup (needed for clip:create which requires a recordingId)
  const [matchingRecordingId, setMatchingRecordingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!id) return
    try {
      const r = await window.api.getExternalReview(id)
      setReview(r)
      if (r) {
        try { setTimelineNotes(JSON.parse(r.timelineNotes ?? '[]')) } catch { setTimelineNotes([]) }
        setFreeText(r.freeText ?? '')
        try { setKpiScores(JSON.parse(r.kpiScores ?? '{}')) } catch { setKpiScores({}) }
      }
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { load() }, [load])

  // Find the Recording row that owns this file so clip:create has a recordingId
  useEffect(() => {
    if (!review?.filePath) return
    window.api.listGamesWithRecordings()
      .then((all: any[]) => {
        const match = all.find((r: any) => r.filePath === review.filePath)
        setMatchingRecordingId(match?.recordingId ?? null)
      })
      .catch(() => {})
  }, [review?.filePath])

  const matchData: any = useMemo(() => {
    if (!review?.matchData) return null
    try { return JSON.parse(review.matchData) } catch { return null }
  }, [review])

  const objectiveIds: string[] = useMemo(() => {
    if (!review) return []
    try { return JSON.parse(review.objectiveIds ?? '[]') } catch { return review.objectiveId ? [review.objectiveId] : [] }
  }, [review])

  const selectedKpiIds: string[] = useMemo(() => {
    if (!review) return []
    try { return JSON.parse(review.selectedKpiIds ?? '[]') } catch { return [] }
  }, [review])

  // 07/12: a review of a YouTube video plays it here (a linked local file still wins: it has clips and markers).
  const youtube = useMemo(() => parseYouTubeUrl(review?.youtubeUrl), [review?.youtubeUrl])
  // 10/12: once sent to the coach, their notes show here and arrive on their own (Realtime).
  const { notes: coachNotes } = useMyCoachNotes('external', review?.id)

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handleSave = async () => {
    if (!id) return
    setSaving(true)
    try {
      await window.api.saveExternalReview(id, {
        timelineNotes: JSON.stringify(timelineNotes),
        freeText: freeText || undefined,
        kpiScores: JSON.stringify(kpiScores),
      })
      setSaved(true)
      toast({ title: t('externalReview.page.saved'), variant: 'gold' })
    } catch (err: any) {
      toast({ title: t('externalReview.page.saveFailed'), description: err.message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleLinkFile = async () => {
    if (!id) return
    setLinkingFile(true)
    try {
      const path = await window.api.pickExternalReviewFile()
      if (!path) return
      await window.api.saveExternalReview(id, { filePath: path })
      await load()
    } finally {
      setLinkingFile(false)
    }
  }

  const handleUnlinkFile = async () => {
    if (!id) return
    await window.api.saveExternalReview(id, { filePath: '' })
    await load()
  }

  const handleDelete = async () => {
    if (!id) return
    await window.api.deleteExternalReview(id)
    navigate('/review?tab=external')
  }

  // Clip editing
  const handleClipRangeChange = useCallback((range: { startMs: number; endMs: number }) => {
    setClipRange(range)
    setStartInput(formatMs(range.startMs))
    setEndInput(formatMs(range.endMs))
  }, [])

  const applyStart = () => {
    const ms = parseMmSs(startInput)
    if (ms !== null) handleClipRangeChange({ startMs: Math.min(ms, clipRange.endMs - 500), endMs: clipRange.endMs })
  }

  const applyEnd = () => {
    const ms = parseMmSs(endInput)
    if (ms !== null) handleClipRangeChange({ startMs: clipRange.startMs, endMs: Math.max(ms, clipRange.startMs + 500) })
  }

  const openClipEditor = () => {
    setClipRange({ startMs: 0, endMs: 30_000 })
    setStartInput('0:00'); setEndInput('0:30'); setClipTitle('')
    setCreatingClip(true)
  }

  const handleSaveClip = async () => {
    if (!matchingRecordingId) return
    setSavingClip(true)
    try {
      await window.api.createClip({
        recordingId: matchingRecordingId,
        startMs: clipRange.startMs,
        endMs: clipRange.endMs,
        title: clipTitle || undefined,
      })
      setCreatingClip(false)
      setClipSaveKey((k) => k + 1)
    } catch (err) {
      console.error('[ExternalReviewPage] Clip save failed:', err)
    } finally {
      setSavingClip(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
      </div>
    )
  }

  if (!review) return null

  const shareButton = (
        <ShareButton
          className="shrink-0 mt-1"
          data={{
            title: review.title,
            win: matchData?.win,
            champion: matchData?.champion,
            opponentChampion: matchData?.opponentChampion ?? undefined,
            kills: matchData?.kills,
            deaths: matchData?.deaths,
            assists: matchData?.assists,
            cs: matchData?.cs,
            visionScore: matchData?.visionScore,
            duration: matchData?.duration,
            gameEndAt: matchData?.gameEndAt,
            playerName: review.playerName ?? undefined,
            objectiveIds,
            selectedKpiIds,
            kpiScores,
            timelineNotes,
            freeText,
          }}
          // 10/12: « Envoyer au coach » (the coach sees it in Coaching › Review VOD, with the YouTube player).
          coach={{
            source: 'external',
            localRef: review.id,
            title: review.title,
            youtubeUrl: review.youtubeUrl ?? null,
            notes: timelineNotes,
            analysis: freeText,
            matchId: typeof matchData?.matchId === 'string' ? matchData.matchId : null,
            meta: metaOfMatchData(matchData),
          }}
        />
  )
  const kpiForm = objectiveIds.length > 0 && selectedKpiIds.length > 0 && (
    <DynamicKPIForm
      objectiveIds={objectiveIds}
      scores={kpiScores}
      onChange={(kpiId, score) => setKpiScores((prev) => ({ ...prev, [kpiId]: score }))}
      selectedKpiIds={selectedKpiIds}
    />
  )
  const saveButton = (full: boolean) => (
    <Button onClick={handleSave} disabled={saving} size={full ? 'lg' : 'sm'} className={full ? 'w-full' : 'mt-1 shrink-0 gap-1.5'}>
      {saving ? <Loader2 className={cn('h-4 w-4 animate-spin', full && 'mr-2')} aria-hidden /> : <Check className={cn('h-4 w-4', full && 'mr-2')} aria-hidden />}
      {saved ? t('externalReview.page.savedButton') : t('externalReview.page.save')}
    </Button>
  )

  // 07/12 (audit v2: the YouTube review scrolled 112 to 429 px): a review of a YouTube video fits the page — header with
  // Share and Save, then the player and its note box, the notes and the analysis (KPI, summary) as tabs beside it.
  if (youtube && !review.filePath) {
    return (
      <div className="flex flex-col gap-3 animate-fade-in lg:h-full lg:min-h-[560px]">
        <div className="flex shrink-0 items-start justify-between gap-3">
          <div className="min-w-0 flex-1"><ExternalReviewHeader review={review} onDelete={handleDelete} /></div>
          {shareButton}
          {saveButton(false)}
        </div>
        <YouTubeReviewPanel
          className="min-h-0 flex-1"
          video={youtube}
          notes={timelineNotes}
          onChange={setTimelineNotes}
          coachNotes={coachNotes}
          analysis={(
            // The summary fills the panel (room to write); the KPI scores, when the review has some, sit above it.
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
              {kpiForm}
              <p className="text-xs text-ink-low">{t('externalReview.page.thoughtsDesc')}</p>
              <Textarea
                placeholder={t('externalReview.page.thoughtsPlaceholder')}
                aria-label={t('externalReview.page.thoughts')}
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                className="min-h-[120px] flex-1 resize-none"
              />
            </div>
          )}
          localOnly={(
            // What needs the local file, said once instead of broken buttons.
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-dashed border-rule px-3 py-1.5">
              <p className="min-w-0 flex-1 text-xs text-ink-low">{t('externalReview.youtube.localOnly')}</p>
              <Button variant="outline" size="sm" onClick={handleLinkFile} disabled={linkingFile} className="h-8 gap-1.5">
                {linkingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
                {t('externalReview.page.linkFile')}
              </Button>
            </div>
          )}
        />
      </div>
    )
  }

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <ExternalReviewHeader review={review} onDelete={handleDelete} />
        </div>
        {shareButton}
      </div>

      {/* Video + clip controls */}
      {review.filePath ? (
        <div className="space-y-2">
          <VideoReviewPlayer
            src={toNxmUrl(review.filePath)}
            notes={timelineNotes}
            onAddNote={(note) => setTimelineNotes((prev) => [...prev, note])}
            onEditNote={(index, newText) =>
              setTimelineNotes((prev) => prev.map((n, i) => (i === index ? { ...n, note: newText } : n)))
            }
            onDeleteNote={(index) =>
              setTimelineNotes((prev) => prev.filter((_, i) => i !== index))
            }
            clipping={creatingClip}
            clipRange={creatingClip ? clipRange : undefined}
            onClipRangeChange={creatingClip ? handleClipRangeChange : undefined}
            videoMaxHeight="max-h-[62vh] min-h-[300px]"
          />

          {/* Inline clip controls bar */}
          {creatingClip && (
            <div className="flex items-center gap-2 rounded-lg bg-ground border border-brand/30 px-3 py-1.5">
              <div className="flex items-center gap-1 rounded bg-raised border border-rule px-1.5 py-1">
                <span className="text-[9px] text-ink-low/60" aria-hidden>{t('recording.panel.clipIn')}</span>
                <input
                  type="text"
                  aria-label={t('recording.panel.clipStart')}
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  onBlur={applyStart}
                  onKeyDown={(e) => e.key === 'Enter' && applyStart()}
                  className="w-11 bg-transparent text-[11px] tabular-nums text-ink text-center focus:outline-none"
                />
              </div>
              <span className="text-[10px] tabular-nums text-ink-low/50">
                {formatMs(Math.max(0, clipRange.endMs - clipRange.startMs))}
              </span>
              <div className="flex items-center gap-1 rounded bg-raised border border-rule px-1.5 py-1">
                <span className="text-[9px] text-ink-low/60" aria-hidden>{t('recording.panel.clipOut')}</span>
                <input
                  type="text"
                  aria-label={t('recording.panel.clipEnd')}
                  value={endInput}
                  onChange={(e) => setEndInput(e.target.value)}
                  onBlur={applyEnd}
                  onKeyDown={(e) => e.key === 'Enter' && applyEnd()}
                  className="w-11 bg-transparent text-[11px] tabular-nums text-ink text-center focus:outline-none"
                />
              </div>
              <input
                type="text"
                placeholder={t('recording.panel.clipTitle')}
                aria-label={t('recording.panel.clipTitle')}
                value={clipTitle}
                onChange={(e) => setClipTitle(e.target.value)}
                className="flex-1 min-w-0 rounded bg-raised border border-rule px-2 py-1 text-[11px] text-ink placeholder:text-ink-low/40 focus:outline-none"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  disabled={savingClip || !matchingRecordingId}
                  onClick={handleSaveClip}
                  className="h-6 px-2.5 text-[11px] gap-1 bg-brand text-surface hover:bg-brand/90"
                >
                  {savingClip ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Save className="h-3 w-3" aria-hidden />}
                  {t('externalReview.page.saveClip')}
                </Button>
                <button
                  type="button"
                  onClick={() => setCreatingClip(false)}
                  aria-label={t('externalReview.page.cancelClip')}
                  className="h-6 px-2 rounded text-[11px] text-ink-low hover:text-ink border border-transparent hover:border-rule transition-colors"
                >
                  <Square className="h-3 w-3" aria-hidden />
                </button>
              </div>
            </div>
          )}

          {/* File path + unlink */}
          <div className="flex items-center justify-between px-1">
            <span className="text-xs text-ink-low truncate max-w-[70%]">{review.filePath}</span>
            <Button variant="ghost" size="sm" onClick={handleUnlinkFile} className="text-ink-low hover:text-fatale shrink-0" aria-label={t('externalReview.page.unlinkFile')}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" onClick={handleLinkFile} disabled={linkingFile} className="gap-2">
          {linkingFile ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Link2 className="h-3.5 w-3.5" aria-hidden />}
          {t('externalReview.page.linkFile')}
        </Button>
      )}

      {/* Clips & Share panel — only when a video file is present */}
      {review.filePath && (
        <RecordingMediaPanel
          recordingId={matchingRecordingId}
          filePath={review.filePath}
          title={review.title}
          creatingClip={creatingClip}
          onNewClip={openClipEditor}
          clipSaveKey={clipSaveKey}
        />
      )}

      {/* 10/12: the coach's notes once the review was sent to them. */}
      <CoachNotesCard source="external" localRef={review.id} />

      {/* Timeline notes */}
      <TimelineNoteInput
        notes={timelineNotes}
        onChange={setTimelineNotes}
        objectiveLabel={objectiveIds[0] ?? ''}
      />

      {/* KPI form — only when objectives are set */}
      {kpiForm}

      {/* Free text */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('externalReview.page.thoughts')}</CardTitle>
          <CardDescription>{t('externalReview.page.thoughtsDesc')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Textarea
            placeholder={t('externalReview.page.thoughtsPlaceholder')}
            aria-label={t('externalReview.page.thoughts')}
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            rows={4}
          />
        </CardContent>
      </Card>

      {/* Save */}
      {saveButton(true)}
    </div>
  )
}
