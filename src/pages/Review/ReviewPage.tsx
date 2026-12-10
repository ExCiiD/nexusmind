import { levelOfGame } from '@/lib/reviewLevelView'
import { championDisplayName } from '@/lib/championDisplay'
import { ChampName } from '@/components/ChampName'
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useSessionStore } from '@/store/useSessionStore'
import { useUserStore } from '@/store/useUserStore'
import { TimelineNotesGuide, type TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import { DynamicKPIForm } from '@/components/ReviewForm/DynamicKPIForm'
import { ReviewInsightPanel } from '@/components/Coaching/ReviewInsightPanel'
import { AssistantCard } from '@/components/Assistant/AssistantCard'
import { criterionText } from '@/components/Assistant/ExperimentPanel'
import type { CoachObjectiveCheck } from '@/components/Assistant/types'
import { MatchHistoryPicker } from '@/components/Session/MatchHistoryPicker'
import { AccountBadge } from '@/components/ui/AccountBadge'
import { useLocalizedFundamental, useLocalizedFundamentalList } from '@/lib/constants/useFundamentals'
import { findFundamentalLabel } from '@/lib/fundamentals'
import { getKPIsForObjective } from '@/lib/constants/fundamentals'
import type { ReviewBiasSignal } from '@/lib/ipc'
import { useTranslation } from 'react-i18next'
import {
  Loader2,
  Check,
  X,
  Play,
  Square,
  Swords,
  Clock,
  Target as TargetIcon,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react'
import { ExternalReviewWizard } from './ExternalReviewWizard'
import { ExternalReviewsList } from './ExternalReviewsList'
import { ShareButton } from '@/components/Share/ShareButton'
import { metaOfMatchData } from '@/lib/sharedReviewsCore'
import { CoachNotesCard } from '@/components/Share/coachNotes'
import { useToast } from '@/hooks/useToast'
import { formatGameTime, formatKDA, formatCSPerMin, cn } from '@/lib/utils'
import { GameRecordingPanel } from '@/components/Recording/GameRecordingPanel'
import { CoachFeedbackPanel } from '@/components/Coaching/CoachFeedbackPanel'
import { ObjectiveAutoCheck } from '@/components/MicroReview/ObjectiveAutoCheck'
import { Skeleton } from '@/components/ui/data-state'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { invalidateCached } from '@/lib/queryCache'
import { gameContextKey } from '@/lib/pageQueries'
import { CustomObjectiveResults } from '@/components/Session/CustomObjectiveResults'
import { DetectedMistakesButton } from '@/components/Review/DetectedMistakesDialog'
import { RequestReviewButton } from '@/components/Review/RequestReviewButton'
import { RoflImportCard } from '@/components/Review/RoflImportCard'
import { allObjectivesAnswered, parseObjectives, parseResults, type CustomObjectiveResult } from '@/lib/customObjectives'
import { ReviewSidePanel } from '@/components/Review/ReviewSidePanel'
import { useReviewPlayerStore } from '@/store/useReviewPlayerStore'
import { NotepadCard } from '@/components/Review/NotepadCard'
import { setUnsavedEdit } from '@/lib/unsavedEdits'
import { useUrlParam } from '@/hooks/useUrlParam'
import { tabArrows } from '@/components/Recording/RecordSidePanel'

/** Layout audit 02/12 (docs/audits/LAYOUT_ESPACE_02-12.md, 43-revue-*.png): the review in 3 tabs. « Vidéo » first and
 *  opened by default when the game has a recording (01/12, user: the replay is reached without scrolling). */
// 05/12 (user): no « Moments » tab any more: the moments to qualify are in the right panel, beside the video.
type ReviewTab = 'video' | 'scores'
const REVIEW_TABS: readonly ReviewTab[] = ['video', 'scores']

/** `embedded`: shown inside the Revue hub (ReviewHub), whose tab bar already offers the external reviews. */
export function ReviewPage({ embedded = false }: { embedded?: boolean } = {}) {
  const qualifyLeft = useReviewPlayerStore((s) => s.momentsLeft) ?? 0
  const { t } = useTranslation()
  const [showExternalWizard, setShowExternalWizard] = useState(false)
  const [activeTab, setActiveTab] = useState<'review' | 'external'>('review')
  const activeSession = useSessionStore((s) => s.activeSession)
  const refreshSession = useSessionStore((s) => s.refreshSession)
  const loadActiveSession = useSessionStore((s) => s.loadActiveSession)
  const user = useUserStore((s) => s.user)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const requestedGameId = searchParams.get('gameId')
  const { toast } = useToast()
  const allFundamentals = useLocalizedFundamentalList()

  // When a gameId is provided but there's no active session, load the game's session from DB
  // Perf gain 3: a game's context comes back at once when the page is opened again (refreshed in the background).
  // The form below is seeded on the game's id only, so a refresh never wipes what is being typed.
  const contextKey = requestedGameId ? gameContextKey(requestedGameId) : null
  const contextQuery = useCachedQuery<{ game: any; session: any } | null>(contextKey, () => window.api.getGameContext(requestedGameId!))
  const historicContext = requestedGameId ? (contextQuery.data ?? null) : null
  const loadingHistoric = contextQuery.loading

  useEffect(() => {
    if (requestedGameId) refreshSession()
  }, [requestedGameId, refreshSession])

  const isGameInActiveSession = useMemo(() => {
    if (!activeSession || !requestedGameId) return false
    return activeSession.games?.some((g: any) => g.id === requestedGameId) ?? false
  }, [activeSession, requestedGameId])

  const session = useMemo(() => {
    if (!requestedGameId) return activeSession ?? null
    if (isGameInActiveSession) return activeSession
    return historicContext?.session ?? activeSession ?? null
  }, [requestedGameId, activeSession, isGameInActiveSession, historicContext])

  const objectiveFundamental = useLocalizedFundamental(session?.objectiveId ?? '')

  const objectiveIds: string[] = useMemo(() => {
    if (!session) return []
    try { return JSON.parse(session.objectiveIds) } catch { return [session.objectiveId] }
  }, [session])

  const selectedKpiIds: string[] = useMemo(() => {
    if (!session) return []
    try {
      const ids = JSON.parse(session.selectedKpiIds ?? '[]')
      return Array.isArray(ids) ? ids : []
    } catch { return [] }
  }, [session])

  const objectiveLabelsStr = objectiveIds
    .map((id) => findFundamentalLabel(id, allFundamentals))
    .join(', ')
  const activeSubObjective = session?.subObjective

  const [timelineNotes, setTimelineNotes] = useState<TimelineNote[]>([])
  // 10/12 « Envoyer au coach »: the game's recording on YouTube (when uploaded) and its start offset.
  const [gameVideo, setGameVideo] = useState<{ youtubeUrl: string | null; offsetSec: number | null }>({ youtubeUrl: null, offsetSec: null })
  const [kpiScores, setKpiScores] = useState<Record<string, number>>({})
  const [kpiNotes, setKpiNotes] = useState<Record<string, string>>({})
  const [freeText, setFreeText] = useState('')
  const [objectiveRespected, setObjectiveRespected] = useState<boolean | null>(null)
  // 20/11: one result per written objective of the session.
  const [customResults, setCustomResults] = useState<CustomObjectiveResult[]>([])
  // R2: the running experiment already knows whether this game met its criterion.
  const [autoCheck, setAutoCheck] = useState<CoachObjectiveCheck | null>(null)
  // Micro-review answers change the automatic objective verification.
  const [verifyKey, setVerifyKey] = useState(0)
  const [autoVerified, setAutoVerified] = useState<boolean | null>(null)
  const onAutoVerdict = useCallback((passed: boolean) => {
    setAutoVerified(passed)
    setObjectiveRespected((cur) => (cur === null ? passed : cur))
  }, [])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  // The game the post-game assistant talks about (latestGame moves on after save).
  const [savedGameId, setSavedGameId] = useState<string | null>(null)
  const [biasSignals, setBiasSignals] = useState<ReviewBiasSignal[]>([])
  const [draftAutoSaved, setDraftAutoSaved] = useState(false)
  // The notepad's « Enregistré · il y a 3 s » (spec § 19 point 5).
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null)
  const warnedBiasKeysRef = useRef<Set<string>>(new Set())
  const [offRoleDismissed, setOffRoleDismissed] = useState(false)
  const [removingGame, setRemovingGame] = useState(false)

  const latestGame = useMemo(() => {
    if (requestedGameId) {
      if (historicContext?.game && requestedGameId === historicContext.game.id) {
        return historicContext.game
      }
      const fromSession = session?.games?.find((g: any) => g.id === requestedGameId)
      if (fromSession) return fromSession
      return null
    }
    if (!session) return null
    return (
      session.games?.find((g: any) => levelOfGame(g) === 'none' && g.reviewStatus !== 'to_be_reviewed') ??
      session.games?.find((g: any) => levelOfGame(g) === 'none' && g.reviewStatus === 'to_be_reviewed') ??
      null
    )
  }, [session, historicContext, requestedGameId])

  const latestGameId: string | undefined = latestGame?.id
  useEffect(() => {
    setGameVideo({ youtubeUrl: null, offsetSec: null })
    if (!latestGameId || !window.api.getRecording) return
    let alive = true
    window.api.getRecording(latestGameId)
      .then((rec) => { if (alive && rec) setGameVideo({ youtubeUrl: rec.youtubeUrl ?? null, offsetSec: rec.startOffsetSec ?? null }) })
      .catch(() => {})
    return () => { alive = false }
  }, [latestGameId])

  // Draft persistence — must come after latestGame
  const draftKey = latestGame ? `review-draft-${latestGame.id}` : null

  const saveDraft = useCallback(() => {
    if (!draftKey || saved) return
    sessionStorage.setItem(draftKey, JSON.stringify({ timelineNotes, kpiScores, kpiNotes, freeText, objectiveRespected, customResults }))
  }, [draftKey, timelineNotes, kpiScores, kpiNotes, freeText, objectiveRespected, customResults, saved])

  const clearDraft = useCallback(() => {
    if (draftKey) sessionStorage.removeItem(draftKey)
  }, [draftKey])

  const hasDraft = draftAutoSaved

  const isDirty = useMemo(() => {
    return timelineNotes.length > 0 || Object.keys(kpiScores).length > 0 || freeText.trim().length > 0 || objectiveRespected !== null || customResults.length > 0
  }, [timelineNotes, kpiScores, freeText, objectiveRespected, customResults])

  useEffect(() => {
    loadActiveSession()
  }, [loadActiveSession])

  useEffect(() => {
    if (!latestGame?.id || objectiveIds.length === 0) {
      setBiasSignals([])
      return
    }

    window.api
      .analyzeReviewBias(latestGame.id, objectiveIds)
      .then(setBiasSignals)
      .catch(() => setBiasSignals([]))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestGame?.id, activeSession?.id, objectiveIds.join(',')])

  useEffect(() => {
    warnedBiasKeysRef.current = new Set()
  }, [latestGame?.id])

  useEffect(() => {
    const review = latestGame?.review
    const key = latestGame ? `review-draft-${latestGame.id}` : null

    setSaved(false)
    setDraftAutoSaved(false)
    setBiasSignals([])

    if (review) {
      try {
        const parsedTimelineNotes = JSON.parse(review.timelineNotes ?? '[]')
        setTimelineNotes(Array.isArray(parsedTimelineNotes) ? parsedTimelineNotes : [])
      } catch {
        setTimelineNotes([])
      }
      try {
        const parsedKpiScores = JSON.parse(review.kpiScores ?? '{}')
        setKpiScores(parsedKpiScores && typeof parsedKpiScores === 'object' ? parsedKpiScores : {})
      } catch {
        setKpiScores({})
      }
      try {
        const parsedKpiNotes = JSON.parse(review.kpiNotes ?? '{}')
        setKpiNotes(parsedKpiNotes && typeof parsedKpiNotes === 'object' ? parsedKpiNotes : {})
      } catch {
        setKpiNotes({})
      }
      setFreeText(review.freeText ?? '')
      setObjectiveRespected(review.objectiveRespected ?? null)
      setCustomResults(parseResults(review.customObjectiveResults, parseObjectives((session as { customObjectives?: unknown } | null)?.customObjectives)))
      return
    }

    // No saved review — try to restore draft from sessionStorage
    if (key) {
      const raw = sessionStorage.getItem(key)
      if (raw) {
        try {
          const draft = JSON.parse(raw)
          setTimelineNotes(Array.isArray(draft.timelineNotes) ? draft.timelineNotes : [])
          setKpiScores(draft.kpiScores && typeof draft.kpiScores === 'object' ? draft.kpiScores : {})
          setKpiNotes(draft.kpiNotes && typeof draft.kpiNotes === 'object' ? draft.kpiNotes : {})
          setFreeText(draft.freeText ?? '')
          setObjectiveRespected(draft.objectiveRespected ?? null)
          setCustomResults(Array.isArray(draft.customResults) ? draft.customResults : [])
          return
        } catch { /* ignore bad draft */ }
      }
    }

    setTimelineNotes([])
    setKpiScores({})
    setKpiNotes({})
    setFreeText('')
    setObjectiveRespected(null)
    setCustomResults([])

    // R1: nothing saved and no draft — offer timestamped notes built from
    // this game's own events + severity-3 mistakes. Never overwrites
    // anything the player already typed (guarded by the game id below).
    const gameId = latestGame?.id
    if (gameId && window.api.getPrefilledNotes) {
      let cancelled = false
      window.api.getPrefilledNotes(gameId)
        .then((notes) => {
          if (cancelled || notes.length === 0) return
          setTimelineNotes((cur) => (cur.length === 0 ? notes : cur))
        })
        .catch(() => {})
      return () => { cancelled = true }
    }
  // Keyed on the ids on purpose: a refreshed session hands over new game
  // objects, and re-running this would wipe what the player is typing.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSession?.id, latestGame?.id])

  // Pre-fill "objective respected" from the experiment (never over a saved review or a draft).
  useEffect(() => {
    setAutoCheck(null)
    const gameId = latestGame?.id
    if (!gameId || latestGame?.review || !window.api.coachObjectiveCheck) return
    let alive = true
    window.api.coachObjectiveCheck(gameId)
      .then((c) => {
        if (!alive || !c) return
        setAutoCheck(c)
        setObjectiveRespected((cur) => (cur === null ? c.passed : cur))
      })
      .catch(() => {})
    return () => { alive = false }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestGame?.id])

  // Auto-save draft on every change (debounced)
  useEffect(() => {
    if (!draftKey || saved) return
    const timer = setTimeout(() => {
      saveDraft()
      setDraftAutoSaved(true)
      setDraftSavedAt(Date.now())
    }, 500)
    return () => clearTimeout(timer)
  }, [draftKey, saveDraft, saved])

  // Warn on window close when dirty
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && !saved) e.preventDefault()
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isDirty, saved])

  // 02/12/2026: an unsaved review keeps a silent update from restarting the app (src/lib/unsavedEdits.ts).
  useEffect(() => {
    setUnsavedEdit('review', isDirty && !saved)
    return () => setUnsavedEdit('review', false)
  }, [isDirty, saved])

  // 20/11: a session may have written objectives, alone or with fundamentals.
  const writtenObjectives = useMemo(() => parseObjectives((session as { customObjectives?: unknown } | null)?.customObjectives), [session])
  const hasFundamentals = objectiveIds.filter(Boolean).length > 0
  const objectiveLabel = [hasFundamentals ? (objectiveLabelsStr || objectiveFundamental?.label || activeSession?.objectiveId || '') : '', ...writtenObjectives.map((o) => o.text)].filter(Boolean).join(', ')
  // 21/11: « Je fais mes reviews moi-même »: no micro-review box, the recording first.
  const selfReview = !!user?.selfReview
  const panelOpen = useReviewPlayerStore((s) => s.panelOpen)
  const panelSide = useReviewPlayerStore((s) => s.panelSide)
  const [tabParam, setTab] = useUrlParam<ReviewTab | ''>('part', '', ['', ...REVIEW_TABS])
  const tab: ReviewTab = tabParam || 'video'

  const biasWarningsByObjective = useMemo(() => {
    const warnings: Record<string, string[]> = {}

    for (const signal of biasSignals) {
      const kpis = getKPIsForObjective(
        signal.objectiveId,
        activeSubObjective ?? undefined,
      )
      const objectiveScores = kpis
        .map((kpi) => kpiScores[kpi.id])
        .filter((score): score is number => typeof score === 'number' && score > 0)

      if (objectiveScores.length !== kpis.length || objectiveScores.length === 0) continue
      const avgScore = objectiveScores.reduce((sum, score) => sum + score, 0) / objectiveScores.length
      const minScore = Math.min(...objectiveScores)

      if (avgScore < 7 || minScore < 7) continue

      const message = getBiasMessage(t, signal)
      warnings[signal.objectiveId] = [...(warnings[signal.objectiveId] ?? []), message]
    }

    return warnings
  }, [activeSubObjective, biasSignals, kpiScores, t])

  useEffect(() => {
    const entries = Object.entries(biasWarningsByObjective)
    if (entries.length === 0) return

    const freshWarnings = entries.flatMap(([objectiveId, messages]) =>
      messages
        .map((message) => ({ objectiveId, message, key: `${objectiveId}:${message}` }))
        .filter((item) => !warnedBiasKeysRef.current.has(item.key)),
    )

    if (freshWarnings.length === 0) return

    for (const warning of freshWarnings) {
      warnedBiasKeysRef.current.add(warning.key)
    }

    toast({
      title: t('review.bias.toastTitle'),
      description: freshWarnings[0].message,
      variant: 'destructive',
    })
  }, [biasWarningsByObjective, t, toast])

  // Loading historic context
  if (loadingHistoric) {
    return (
      <div role="status" aria-label={t('common.loading')} className="space-y-4 py-2">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-[320px] w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  // No session at all and no historic context being loaded
  if (!session) {
    return (
      <>
        {/* Tab bar */}
        <div className={cn('flex items-center gap-1 border-b border-hextech-border-dim mb-6', embedded && 'hidden')}>
          <button
            onClick={() => setActiveTab('review')}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'review'
                ? 'border-hextech-gold text-hextech-gold-bright'
                : 'border-transparent text-hextech-text-dim hover:text-hextech-text',
            )}
          >
            {t('reviewHub.tabs.review')}
          </button>
          <button
            onClick={() => setActiveTab('external')}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'external'
                ? 'border-hextech-gold text-hextech-gold-bright'
                : 'border-transparent text-hextech-text-dim hover:text-hextech-text',
            )}
          >
            {t('reviewHub.tabs.external')}
          </button>
        </div>

        {activeTab === 'review' ? (
          <div className="flex flex-col items-center justify-center py-12 gap-4">
            <Swords className="h-12 w-12 text-hextech-text-dim" />
            <h2 className="text-xl font-display font-bold text-hextech-text-bright">{t('review.noSession.title')}</h2>
            <p className="text-sm text-hextech-text">{t('review.noSession.desc')}</p>
            <div className="flex gap-3">
              <Button onClick={() => navigate('/session')}>
                <TargetIcon className="h-4 w-4 mr-2" /> {t('review.noSession.button')}
              </Button>
              <Button variant="outline" onClick={() => setShowExternalWizard(true)}>
                <ExternalLink className="h-4 w-4 mr-2" /> {t('review.externalReviewButton')}
              </Button>
            </div>
          </div>
        ) : (
          <ExternalReviewsList
            onCreateNew={() => setShowExternalWizard(true)}
          />
        )}

        <ExternalReviewWizard
          open={showExternalWizard}
          onClose={() => setShowExternalWizard(false)}
        />
      </>
    )
  }

  if (saved) {
    return (
      <div className="space-y-4 animate-fade-in">
        <div>
          <h1 className="font-display text-2xl font-bold text-hextech-gold-bright">{t('review.savedTitle')}</h1>
        </div>

        <ReviewInsightPanel
          objectiveRespected={objectiveRespected}
          kpiScores={kpiScores}
          timelineNotes={timelineNotes}
          freeText={freeText}
          objectiveLabel={objectiveLabelsStr}
          selectedKpiIds={selectedKpiIds}
        />

        <AssistantCard moment="post_game" gameId={savedGameId} />

        <div className="flex gap-3">
          <Button onClick={() => { setSaved(false); setTimelineNotes([]); setKpiScores({}); setFreeText(''); setObjectiveRespected(null); setCustomResults([]) }}>
            <Play className="h-4 w-4 mr-2" />
            {t('review.playAnother')}
          </Button>
          <Button variant="outline" onClick={() => navigate('/session')}>
            <Square className="h-4 w-4 mr-2" />
            {t('review.endSession')}
          </Button>
        </div>
      </div>
    )
  }

  if (!latestGame) {
    return (
      <>
      <div className="space-y-4 animate-fade-in">
        <div>
          <h1 className="font-display text-2xl font-bold text-hextech-gold-bright">{t('nav.review')}</h1>
          <p className="text-sm text-hextech-text mt-1">{t('review.waiting.title')}</p>
        </div>

        <div className={cn('flex items-center gap-1 border-b border-hextech-border-dim mb-2', embedded && 'hidden')}>
          <button
            onClick={() => setActiveTab('review')}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'review'
                ? 'border-hextech-gold text-hextech-gold-bright'
                : 'border-transparent text-hextech-text-dim hover:text-hextech-text',
            )}
          >
            {t('reviewHub.tabs.review')}
          </button>
          <button
            onClick={() => setActiveTab('external')}
            className={cn(
              'px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px',
              activeTab === 'external'
                ? 'border-hextech-gold text-hextech-gold-bright'
                : 'border-transparent text-hextech-text-dim hover:text-hextech-text',
            )}
          >
            {t('reviewHub.tabs.external')}
          </button>
        </div>

        {activeTab === 'review' ? (
          <>
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-10 gap-4">
                <div className="h-16 w-16 rounded-full bg-hextech-elevated flex items-center justify-center animate-pulse">
                  <Swords className="h-8 w-8 text-hextech-gold" />
                </div>
                <p className="text-hextech-text text-center max-w-md">
                  {t('review.waiting.desc')}
                  <br />
                  <span className="text-hextech-text-dim text-xs">
                    {t('review.sessionObjective')} {objectiveLabel}
                  </span>
                </p>
                <div className="text-sm text-hextech-text">
                  {t('review.gamePlayed', { count: session?.games?.length ?? 0 })} |{' '}
                  {t('review.gameReviewed', { count: session?.games?.filter((g: any) => g.review).length ?? 0 })}
                </div>
              </CardContent>
            </Card>

            <div className="rounded-xl border border-hextech-border-dim bg-hextech-elevated/30 p-4 space-y-3">
              <p className="text-sm text-hextech-text-dim text-center">{t('review.waiting.orImport')}</p>
              <MatchHistoryPicker onImported={() => refreshSession()} />
            </div>

            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setShowExternalWizard(true)}>
                <ExternalLink className="h-4 w-4 mr-2" /> {t('review.externalReviewButton')}
              </Button>
            </div>
          </>
        ) : (
          <ExternalReviewsList onCreateNew={() => setShowExternalWizard(true)} />
        )}
      </div>
      <ExternalReviewWizard open={showExternalWizard} onClose={() => setShowExternalWizard(false)} />
      </>
    )
  }

  const handleSave = async () => {
    if (hasFundamentals && objectiveRespected === null) {
      toast({ title: t('review.toast.validationError'), variant: 'destructive' })
      return
    }
    if (!allObjectivesAnswered(writtenObjectives, customResults)) {
      toast({ title: t('session.customObjectives.missing'), variant: 'destructive' })
      return
    }

    const isEditingExistingReview = !!latestGame?.review
    setSaving(true)
    try {
      await window.api.saveReview({
        gameId: latestGame.id,
        timelineNotes,
        // No fundamental (20/11): no KPI score and no « objective respected ».
        kpiScores: hasFundamentals ? kpiScores : {},
        kpiNotes: hasFundamentals && Object.keys(kpiNotes).length > 0 ? kpiNotes : undefined,
        freeText: freeText || undefined,
        objectiveRespected: hasFundamentals ? objectiveRespected : null,
        customObjectiveResults: writtenObjectives.length ? customResults.filter((r) => writtenObjectives.some((o) => o.id === r.objectiveId)) : undefined,
      })

      setSavedGameId(latestGame.id)
      setSaved(true)
      clearDraft()
      // The review changes the game's status everywhere (History, Stats, this context).
      invalidateCached('games:')
      // +50 XP is written by the main process: the sidebar level reads the user store, reloaded here (20/11/2026:
      // the level stayed at 1 / 0 XP until a restart).
      void useUserStore.getState().refreshUser()
      // Refresh active session if it exists; otherwise reload the historic context
      if (activeSession) {
        await refreshSession()
      } else if (requestedGameId) {
        await contextQuery.reload().catch(() => null)
      }

      toast({
        title: t('review.toast.successTitle'),
        description: isEditingExistingReview ? undefined : t('review.toast.successXp'),
        variant: 'gold',
      })
    } catch (err: any) {
      toast({ title: t('review.toast.errorTitle'), description: err.message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const handleReviewLater = async () => {
    if (!latestGame?.id || latestGame.review || latestGame.reviewStatus === 'to_be_reviewed') return

    setSaving(true)
    try {
      await window.api.setGameReviewStatus(latestGame.id, 'to_be_reviewed')
      invalidateCached('games:')
      await refreshSession()
      toast({ title: t('review.toast.reviewLaterTitle'), variant: 'gold' })
      navigate('/session')
    } catch (err: any) {
      toast({ title: t('review.toast.errorTitle'), description: err.message, variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  /** Remove the current off-role game from the session and return to the session page. */
  const handleRemoveOffRoleGame = async () => {
    if (!latestGame?.id) return
    setRemovingGame(true)
    try {
      await window.api.deleteGame(latestGame.id)
      invalidateCached('games:')
      await refreshSession()
      toast({ title: t('review.gameRemoved'), variant: 'gold' })
      navigate('/session')
    } catch (err: any) {
      toast({ title: t('review.gameRemoveFailed'), description: err.message, variant: 'destructive' })
    } finally {
      setRemovingGame(false)
    }
  }

  /** Whether to show the off-role banner: active session, known main role, role mismatch, not dismissed. */
  const showOffRoleBanner =
    !offRoleDismissed &&
    activeSession !== null &&
    !historicContext &&
    !!user?.mainRole &&
    !!latestGame?.role &&
    latestGame.role !== user.mainRole

  const partial = !!(latestGame as { partialReplay?: boolean }).partialReplay
  const context = [
    latestGame.opponentChampion ? `vs ${championDisplayName(latestGame.opponentChampion)}` : null,
    latestGame.role || null,
    formatKDA(latestGame.kills, latestGame.deaths, latestGame.assists),
    `${latestGame.cs} CS (${formatCSPerMin(latestGame.cs, latestGame.duration)}/min)`,
    `${t('review.stats.vision').toLowerCase()} ${latestGame.visionScore}`,
    formatGameTime(latestGame.duration),
  ].filter(Boolean).join(' · ')

  return (
    // Audit v2 (07/12): the review fits the window (h-full column): the header and the tab bar stay put, the panel
    // below fills the rest and scrolls inside (≥ xl the player column and the right panel each scroll on their own).
    <div className="flex h-full min-h-0 w-full flex-col gap-3 animate-fade-in">
      <header className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="font-condensed text-[26px] font-extrabold leading-none tracking-[0.02em] text-ink-hi">{t('review.title')}</h1>
        {latestGame.champion && <span className="shrink-0 text-[13px] text-ink"><ChampName id={latestGame.champion} size={24} /></span>}
        {/* Audit v2: the info line has a row of its own and wraps: duration and objective are never cut. */}
        <p className="order-last min-w-0 basis-full text-[13px] leading-5 text-ink-low" aria-label={t('review.stats.kda')}>
          <span className={cn('font-semibold', latestGame.win ? 'text-win' : 'text-fatale')}>{latestGame.win ? t('review.victory') : t('review.defeat')}</span>
          {' · '}{context}{' · '}{t('review.objective')} <span className="text-ink">{objectiveLabel}</span>
        </p>
        {latestGame.accountName && <AccountBadge name={latestGame.accountName} profileIconId={latestGame.accountProfileIconId} />}
        <div className="ml-auto flex items-center gap-2">
          {/* Hidden for « Je tague mes erreurs moi-même » (spec § 19 point 1). */}
          {!user?.selfTagMistakes && <DetectedMistakesButton gameId={latestGame.id} />}
          {/* 05/12: ask the coach to review this game (a task for them). */}
          <RequestReviewButton gameId={latestGame.id} />
          <ShareButton
            data={{
              title: latestGame.champion
                ? `${championDisplayName(latestGame.champion)}${latestGame.opponentChampion ? ` vs ${championDisplayName(latestGame.opponentChampion)}` : ''}`
                : t('review.title'),
              gameEndAt: latestGame.gameEndAt,
              win: latestGame.win,
              champion: latestGame.champion,
              opponentChampion: latestGame.opponentChampion ?? undefined,
              kills: latestGame.kills,
              deaths: latestGame.deaths,
              assists: latestGame.assists,
              cs: latestGame.cs,
              visionScore: latestGame.visionScore,
              duration: latestGame.duration,
              objectiveIds,
              selectedKpiIds,
              kpiScores,
              timelineNotes,
              freeText,
              aiSummary: latestGame.review?.aiSummary ?? undefined,
            }}
            // 10/12: « Envoyer au coach »: the recording stays here, its YouTube link stands in for it.
            coach={{
              source: 'game',
              localRef: latestGame.id,
              title: latestGame.champion
                ? `${championDisplayName(latestGame.champion)}${latestGame.opponentChampion ? ` vs ${championDisplayName(latestGame.opponentChampion)}` : ''}`
                : t('review.title'),
              youtubeUrl: gameVideo.youtubeUrl,
              gameOffsetSec: gameVideo.offsetSec,
              notes: timelineNotes,
              analysis: freeText,
              matchId: typeof latestGame.matchId === 'string' && /^[A-Z0-9]{2,6}_[0-9]{4,20}$/.test(latestGame.matchId) ? latestGame.matchId : null,
              meta: metaOfMatchData(latestGame),
            }}
          />
        </div>
      </header>

      {/* Off-role banner — shown when game role doesn't match main role in a live session */}
      {/* 30/11/2026: Riot never returned this game: import it from its .rofl replay. */}
      <RoflImportCard game={latestGame} onImported={() => { refreshSession(); void contextQuery.reload().catch(() => null) }} />
      {showOffRoleBanner && (
        <div className="flex items-start gap-3 rounded-lg border border-grave/40 bg-grave/10 px-4 py-3">
          <ShieldAlert className="h-5 w-5 text-grave shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-ink-hi">
              {t('review.offRole.title', { role: latestGame.role })}
            </p>
            <p className="text-xs text-ink-low mt-0.5">
              {t('review.offRole.desc', { mainRole: user?.mainRole })}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => setOffRoleDismissed(true)}
              className="rounded border border-grave/50 px-3 py-1 text-xs text-ink-hi hover:bg-grave/10 transition-colors"
            >
              {t('review.offRole.keep')}
            </button>
            <button
              onClick={handleRemoveOffRoleGame}
              disabled={removingGame}
              className="rounded border border-[#E24C3A]/50 bg-[#E24C3A]/10 px-3 py-1 text-xs text-[#E24C3A] hover:bg-[#E24C3A]/20 transition-colors disabled:opacity-50"
            >
              {removingGame ? <Loader2 className="h-3 w-3 animate-spin" /> : t('review.offRole.remove')}
            </button>
          </div>
        </div>
      )}

      <div role="tablist" aria-label={t('review.tabs.label')} className="flex h-9 shrink-0 items-end gap-1 border-b border-rule">
        {REVIEW_TABS.map((x) => (
          <button key={x} id={`review-tab-${x}`} type="button" role="tab" aria-selected={tab === x} aria-controls={`review-panel-${x}`} tabIndex={tab === x ? 0 : -1}
            onClick={() => setTab(x)} onKeyDown={tabArrows(REVIEW_TABS, tab, setTab, 'review-tab-')}
            className={cn('-mb-px h-9 border-b-2 px-3 text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              tab === x ? 'border-[var(--series-gold)] font-semibold text-ink-hi' : 'border-transparent text-ink hover:text-ink-hi')}>
            {t(`review.tabs.${x}`)}
          </button>
        ))}
      </div>


      {tab === 'video' && (
      <div id="review-panel-video" role="tabpanel" aria-labelledby="review-tab-video" className="relative min-h-0 flex-1 overflow-y-auto xl:overflow-hidden">
      {/* Recording panel — passes notes for video markers + receives new video-timestamped notes */}
      {/* The single player + its right panel « Micro-review · Notes marquées » (DECISIONS 21/11, spec § 19 point 3). */}
      {/* Audit v2 (07/12): side by side from xl (1280) only: under it the player is too narrow for its control bar, so
          the panel goes under the player and the tab scrolls. Side by side, both columns are as tall as the area. */}
      <div className={cn('grid items-start gap-4 xl:h-full xl:items-stretch', panelOpen && (panelSide === 'left' ? 'xl:grid-cols-[clamp(360px,36%,820px)_minmax(0,1fr)]' : 'xl:grid-cols-[minmax(0,1fr)_clamp(360px,36%,820px)]'))}
        data-testid="review-player-row" data-panel-side={panelSide}>
      {panelOpen && panelSide === 'left' && <ReviewSidePanel fill gameId={latestGame.id} selfReview={selfReview} noMoments={partial} onAnswered={() => setVerifyKey((k) => k + 1)} />}
      <div className={cn('min-w-0 xl:h-full xl:min-h-0 xl:overflow-y-auto', panelOpen && panelSide === 'left' && 'order-first xl:order-none')}>
      <GameRecordingPanel
        shared
        fullscreenAside={<ReviewSidePanel fill gameId={latestGame.id} selfReview={selfReview} noMoments={partial} onAnswered={() => setVerifyKey((k) => k + 1)} />}
        gameId={latestGame.id}
        hasReview={!!latestGame.review}
        onReviewDeleted={refreshSession}
        timelineNotes={timelineNotes}
        gameMeta={{
          gameEndAt: latestGame.gameEndAt,
          gameDurationSec: latestGame.duration,
        }}
        onAddNote={(note) => setTimelineNotes((prev) => [...prev, note])}
        onEditNote={(index, newText) =>
          setTimelineNotes((prev) => prev.map((n, i) => (i === index ? { ...n, note: newText } : n)))
        }
        onDeleteNote={(index) =>
          setTimelineNotes((prev) => prev.filter((_, i) => i !== index))
        }
      />
      </div>
      {panelOpen && panelSide === 'right' && <ReviewSidePanel fill gameId={latestGame.id} selfReview={selfReview} noMoments={partial} onAnswered={() => setVerifyKey((k) => k + 1)} />}
      </div>
      </div>
      )}

      {tab === 'scores' && (
      <div id="review-panel-scores" role="tabpanel" aria-labelledby="review-tab-scores" className="relative min-h-0 flex-1 space-y-3 overflow-y-auto">

      {/* Coach feedback on this review (hidden when not in a group / no comments) */}
      {latestGame.review?.id && <CoachFeedbackPanel reviewId={latestGame.review.id} gameId={latestGame.id} />}
      {/* 10/12: the coach's notes on this game once sent to them (they arrive on their own). */}
      <CoachNotesCard source="game" localRef={latestGame.id} className="shrink-0" />

      {Object.keys(biasWarningsByObjective).length > 0 && (
        <Card className="border-orange-500/40 bg-gradient-to-b from-orange-500/5 to-orange-500/5">
          <CardContent className="flex items-start gap-3 p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-300" />
            <div className="space-y-1">
              <div className="text-sm font-medium text-orange-200">{t('review.bias.bannerTitle')}</div>
              <div className="text-xs text-orange-100/90">{t('review.bias.bannerDesc')}</div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className={cn('grid items-start gap-3', hasFundamentals && 'lg:grid-cols-12')}>
      {/* 21/11: no timeline notes here any more (notes are taken with the recorder's « Prise de note »). */}
      {hasFundamentals && <div className="min-w-0 rounded-lg border border-rule bg-surface/60 px-3.5 py-3 lg:col-span-6"><DynamicKPIForm
        objectiveIds={objectiveIds}
        subObjectiveId={activeSubObjective ?? undefined}
        scores={kpiScores}
        onChange={(kpiId, score) => setKpiScores((prev) => ({ ...prev, [kpiId]: score }))}
        kpiNotes={kpiNotes}
        onNoteChange={(kpiId, note) => setKpiNotes((prev) => ({ ...prev, [kpiId]: note }))}
        biasWarningsByObjective={biasWarningsByObjective}
        selectedKpiIds={selectedKpiIds.length > 0 ? selectedKpiIds : undefined}
      /></div>}
      <div className="min-w-0 space-y-3 lg:col-span-6">

      {/* 21/11: the free notepad, where the player writes everything; the timeline-notes guide, collapsed. */}
      <NotepadCard value={freeText} onChange={setFreeText} savedAt={draftSavedAt}
        guide={<TimelineNotesGuide objectiveLabel={session?.objectiveId ?? ''} />} />

      <CustomObjectiveResults objectives={writtenObjectives} value={customResults} onChange={setCustomResults} />

      {hasFundamentals && <Card className="border-hextech-gold/30">
        <CardContent className="p-4">
          <div className="text-sm font-medium text-hextech-gold-bright mb-3">
            {t('review.objectiveQuestion')}
          </div>
          <div className="flex gap-3">
            <Button variant={objectiveRespected === true ? 'default' : 'outline'} onClick={() => setObjectiveRespected(true)} className="flex-1">
              <Check className="h-4 w-4 mr-2" /> {t('review.yes')}
            </Button>
            <Button variant={objectiveRespected === false ? 'destructive' : 'outline'} onClick={() => setObjectiveRespected(false)} className="flex-1">
              <X className="h-4 w-4 mr-2" /> {t('review.no')}
            </Button>
          </div>
          <ObjectiveAutoCheck gameId={latestGame.id} refreshKey={verifyKey} onVerdict={onAutoVerdict} />
          {autoVerified != null && objectiveRespected === autoVerified && !autoCheck && (
            <p className="mt-2 text-[11px] text-hextech-text-dim">{t('objectiveCheck.prefilled')}</p>
          )}
          {autoCheck && objectiveRespected === autoCheck.passed && (
            <p className="mt-2 text-[11px] text-hextech-text-dim" data-testid="review-auto-objective">
              {t('coach.review.prefilled', {
                criterion: criterionText(t, autoCheck.criterion, autoCheck.problemId),
                result: t(autoCheck.passed ? 'coach.review.passed' : 'coach.review.failed'),
              })}
            </p>
          )}
        </CardContent>
      </Card>}

      {hasDraft && !saved && (
        <p className="text-[10px] text-hextech-text-dim text-right -mb-2">
          {t('review.draftSaved')}
        </p>
      )}

      {qualifyLeft > 0 && <p className="text-right text-sm text-ink-low">{t('review.qualify.remaining', { count: qualifyLeft })}</p>}
      {/* The review's actions close the right column (the two columns stay within 15 % of each other, 02/12). */}
      <div className="grid gap-3 sm:grid-cols-2">
        {!latestGame.review && latestGame.reviewStatus !== 'to_be_reviewed' && (
          <Button variant="outline" onClick={handleReviewLater} disabled={saving} size="lg">
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Clock className="h-4 w-4 mr-2" />}
            {t('review.reviewLater')}
          </Button>
        )}
        <Button onClick={handleSave} disabled={saving} className={latestGame.review || latestGame.reviewStatus === 'to_be_reviewed' ? 'w-full sm:col-span-2' : ''} size="lg">
          {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
          {t('review.saveButton')}
        </Button>
      </div>
      </div>
      </div>

      </div>
      )}
    </div>
  )
}

function getBiasMessage(t: (key: string, options?: Record<string, unknown>) => string, signal: ReviewBiasSignal) {
  switch (signal.ruleId) {
    case 'early_jungle_gank_deaths':
      return t('review.bias.rules.earlyJungleGankDeaths', { count: signal.evidence.count })
    case 'low_vision_activity':
      return t('review.bias.rules.lowVisionActivity', {
        wards: signal.evidence.wardsPlaced,
        control: signal.evidence.controlWards,
      })
    case 'low_cs_per_min':
      return t('review.bias.rules.lowCsPerMin', {
        actual: signal.evidence.actual,
        expected: signal.evidence.expected,
      })
    case 'losing_laning_state':
      return t('review.bias.rules.losingLaningState', {
        goldDiff: signal.evidence.goldDiff15,
        csDiff: signal.evidence.csDiff15,
      })
    case 'low_vision_control':
      return t('review.bias.rules.lowVisionControl', {
        vsPerMin: signal.evidence.visionScorePerMin,
        wardsDestroyed: signal.evidence.wardsDestroyed,
      })
    case 'low_support_vision':
      return t('review.bias.rules.lowSupportVision', {
        vsPerMin: signal.evidence.visionScorePerMin,
        control: signal.evidence.controlWards,
      })
    case 'low_skillshot_dodging':
      return t('review.bias.rules.lowSkillshotDodging', {
        deaths: signal.evidence.deaths,
        dodged: signal.evidence.skillshotsDodged,
      })
    case 'high_deaths_low_value':
      return t('review.bias.rules.highDeathsLowValue', {
        deaths: signal.evidence.deaths,
        soloKills: signal.evidence.soloKills,
      })
    case 'low_roam_presence':
      return t('review.bias.rules.lowRoamPresence', {
        kp: signal.evidence.killParticipation,
      })
    case 'low_jungle_influence':
      return t('review.bias.rules.lowJungleInfluence', {
        kp: signal.evidence.killParticipation,
        epic: signal.evidence.objectiveDamageParticipation,
      })
    case 'low_objective_impact':
      return t('review.bias.rules.lowObjectiveImpact', {
        objectives: signal.evidence.objectiveDamage,
        buildings: signal.evidence.buildingDamage,
      })
    case 'low_structure_pressure':
      return t('review.bias.rules.lowStructurePressure', {
        buildings: signal.evidence.buildingDamage,
      })
    case 'low_carry_output':
      return t('review.bias.rules.lowCarryOutput', {
        dmg: signal.evidence.teamDamagePercent,
        deaths: signal.evidence.deaths,
      })
    case 'low_teamfight_presence':
      return t('review.bias.rules.lowTeamfightPresence', {
        kp: signal.evidence.killParticipation,
      })
    case 'low_tempo_efficiency':
      return t('review.bias.rules.lowTempoEfficiency', {
        cs: signal.evidence.actualCsPerMin,
        objective: signal.evidence.objectiveDamage,
        building: signal.evidence.buildingDamage,
      })
    case 'high_danger_zone_time':
      return t('review.bias.rules.highDangerZoneTime', {
        pct: signal.evidence.dangerPct,
        deaths: signal.evidence.totalEarlyDeaths,
      })
    case 'deaths_in_danger_zone':
      return t('review.bias.rules.deathsInDangerZone', {
        danger: signal.evidence.deathsInDanger,
        total: signal.evidence.deathsTotal,
      })
    case 'high_danger_zone_trading':
      return t('review.bias.rules.highDangerZoneTrading', {
        pct: signal.evidence.dangerDmgPct,
        deaths: signal.evidence.deathsInDanger,
      })
    case 'jungle_danger_quadrant_deaths':
      return t('review.bias.rules.jungleDangerQuadrantDeaths', {
        deaths: signal.evidence.deathsInDanger,
      })
    default:
      return t('review.bias.generic')
  }
}
