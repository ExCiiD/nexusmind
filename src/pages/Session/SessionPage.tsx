import { useState, useEffect, useMemo } from 'react'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { severityLevelOf, SEVERITY } from '@/lib/severity'
import { ChampName } from '@/components/ChampName'
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useMinWidth } from '@/hooks/useMinWidth'
import { SoloPlayerSheet, soloGameRank } from '@/components/Session/SoloPlayerSheet'
import type { SessionPrefillState } from '@/components/MicroReview/usePrepareSession'
import { ChampionMatchup } from '@/components/ChampionMatchup'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useSessionStore } from '@/store/useSessionStore'
import { ObjectiveSuggestionPanel } from '@/components/Coaching/ObjectiveSuggestionPanel'
import { SessionInsightPanel } from '@/components/Coaching/SessionInsightPanel'
import { AssistantCard } from '@/components/Assistant/AssistantCard'
import type { Fundamental, FundamentalCategory, KPI } from '@/lib/constants/fundamentals'
import { FundamentalPickerDialog } from '@/components/Session/FundamentalPickerDialog'
import { useLocalizedFundamentalList, useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import {
  Target, Lock, Square, Loader2, X, ChevronRight, ChevronLeft,
  Swords, Eye, Clock, CheckCircle, FileSearch, Trash2, Filter, Zap, History, RotateCcw,
  Ban, Pencil, BookOpen, Sparkles, Share2,
} from 'lucide-react'
import { ShareSessionButton } from '@/components/Share/ShareSessionButton'
import { ShareSessionDialog } from '@/components/Share/ShareSessionDialog'
import type { ShareSessionData } from '@/hooks/useShareSession'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from 'react-i18next'
import { MatchHistoryPicker } from '@/components/Session/MatchHistoryPicker'
import { cn, formatKDA, formatGameTime } from '@/lib/utils'
import { outcomeCounts } from '@/lib/gameResult'
import { outcomeChip, outcomeOf, outcomeShort, outcomeTitle } from '@/lib/gameOutcomeView'
import { SESSION_TEMPLATES, type SessionTemplate } from '@/lib/constants/sessionTemplates'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import { invalidateCached } from '@/lib/queryCache'
import { levelOfGame } from '@/lib/reviewLevelView'
import { addObjective as addCustomObjective, newObjectiveId, canStartSession, cleanObjectives, coachObjectivesOf, completedAssignmentIds, objectiveFromAssignment, parseObjectives, type CustomObjective } from '@/lib/customObjectives'
import { CustomObjectivesEditor } from '@/components/Session/CustomObjectivesEditor'
import { CustomObjectivesList } from '@/components/Session/CustomObjectivesList'
import { nf } from '@/lib/format'

type CreationStep = 'objectives' | 'kpis'
type SessionType = 'live' | 'retroactive'

export function SessionPage() {
  const { t } = useTranslation()
  // 03/12 (the page never scrolls): the active session's blocks are tabs; under 1280 px the side column is one of them.
  const wideSession = useMinWidth(1280)
  const [sessionTab, setSessionTab] = useState<'games' | 'brief' | 'side'>('games')
  const FUNDAMENTALS = useLocalizedFundamentals()
  const activeSession = useSessionStore((s) => s.activeSession)
  const loadActiveSession = useSessionStore((s) => s.loadActiveSession)
  const createSession = useSessionStore((s) => s.createSession)
  const endSession = useSessionStore((s) => s.endSession)
  const cancelSession = useSessionStore((s) => s.cancelSession)
  const updateSessionStore = useSessionStore((s) => s.updateSession)
  const navigate = useNavigate()
  // § 24.2: the player sheet of the current solo session (?sheet=1, &game=N for one game).
  const [sheetParams, setSheetParams] = useSearchParams()
  // AscendCodex "Préparer ma prochaine session": objective + drill pre-filled.
  const prefill = (useLocation().state as SessionPrefillState | null)?.prefill ?? null
  const { toast } = useToast()

  const [step, setStep] = useState<CreationStep>('objectives')
  const [sessionType, setSessionType] = useState<SessionType>('live')
  const [retroactiveDate, setRetroactiveDate] = useState<string>('')
  const [selectedObjectives, setSelectedObjectives] = useState<string[]>(() => prefill?.objectiveIds.slice(0, 3) ?? [])
  const [selectedKpiIds, setSelectedKpiIds] = useState<string[]>([])
  const [customNote, setCustomNote] = useState(() => prefill?.customNote ?? '')
  // 20/11: objectives written by the player or assigned by a coach; a session can start with these alone.
  // A starter goal chosen on the first-run Dashboard arrives as a written objective.
  const starterObjective = (useLocation().state as { starterObjective?: string } | null)?.starterObjective
  const [customObjectives, setCustomObjectives] = useState<CustomObjective[]>(() => starterObjective ? [{ id: newObjectiveId(), text: starterObjective, source: 'player' }] : [])
  const [creating, setCreating] = useState(false)
  const [ending, setEnding] = useState(false)
  const [endDialogOpen, setEndDialogOpen] = useState(false)
  const [reachedAssignments, setReachedAssignments] = useState<Set<string>>(new Set())
  const [sessionAnalysis, setSessionAnalysis] = useState('')
  const [pendingShareData, setPendingShareData] = useState<ShareSessionData | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false)
  const [modifyDialogOpen, setModifyDialogOpen] = useState(false)
  const [modifyObjectives, setModifyObjectives] = useState<string[]>([])
  const [modifyNote, setModifyNote] = useState('')
  const [modifyKpiIds, setModifyKpiIds] = useState<string[]>([])
  const [savingModify, setSavingModify] = useState(false)
  const [assessmentScores, setAssessmentScores] = useState<Record<string, number>>({})
  const [queueFilter, setQueueFilter] = useState<'soloq' | 'flex' | 'both'>('both')
  const [updatingQueue, setUpdatingQueue] = useState(false)
  const [lastConfig, setLastConfig] = useState<{
    objectiveIds: string[]
    selectedKpiIds: string[]
    customNote: string
    date: string
    customObjectives?: CustomObjective[]
  } | null>(null)
  /**
   * Per-objective KPI memory: maps each objective ID to the KPI IDs that were
   * checked the last time that objective was part of a session.
   * Built from the full session history so it works even when an objective
   * wasn't in the most recent session.
   */
  const [kpiMemory, setKpiMemory] = useState<Record<string, string[]>>({})

  useEffect(() => {
    loadActiveSession()
    window.api.getLatestAssessment().then((assessment: any) => {
      if (assessment?.scores) {
        const map: Record<string, number> = {}
        for (const s of assessment.scores) {
          map[s.fundamentalId] = s.score
        }
        setAssessmentScores(map)
      }
    })
    window.api.getUser().then((u: any) => {
      if (u?.queueFilter) setQueueFilter(u.queueFilter as 'soloq' | 'flex' | 'both')
    })
    window.api.getLastSessionConfig().then((cfg) => setLastConfig(cfg)).catch(() => {})
    window.api.getKpiHistory().then((history) => {
      // Build memory map: for each objective, store the KPIs from its most recent session.
      // We iterate sessions newest-first, so the first entry wins per objective.
      const memory: Record<string, string[]> = {}
      for (const session of history) {
        for (const objId of session.objectiveIds) {
          if (memory[objId]) continue // already captured a more recent entry
          memory[objId] = session.selectedKpiIds
        }
      }
      setKpiMemory(memory)
    }).catch(() => {})
  }, [loadActiveSession])

  const allFundamentals = useLocalizedFundamentalList()

  // All KPIs for the selected objectives (used in step 2)
  const allKpisForObjectives = useMemo(() => {
    const result: Array<{ objectiveId: string; objectiveLabel: string; kpis: KPI[] }> = []
    for (const objId of selectedObjectives) {
      const f = allFundamentals.find((ff) => ff.id === objId)
      if (!f) continue
      result.push({ objectiveId: f.id, objectiveLabel: f.label, kpis: f.kpis })
    }
    return result
  }, [selectedObjectives, allFundamentals])

  const allKpiIdPool = useMemo(() => allKpisForObjectives.flatMap((o) => o.kpis.map((k) => k.id)), [allKpisForObjectives])

  const addObjective = (id: string) => {
    if (!id || selectedObjectives.includes(id) || selectedObjectives.length >= 3) return
    setSelectedObjectives((prev) => [...prev, id])
  }

  const removeObjective = (id: string) => {
    setSelectedObjectives((prev) => prev.filter((o) => o !== id))
  }

  const selectedLabels = selectedObjectives.map(
    (id) => allFundamentals.find((f) => f.id === id)?.label ?? id,
  )
  const writtenObjectives = cleanObjectives(customObjectives)
  const canStart = canStartSession(selectedObjectives, customObjectives)

  /** A coach's assigned objective: its note becomes a written objective, its fundamentals are added too. */
  const useAssignment = (objectiveIds: string[], note: string | null, assignmentId: string) => {
    const label = (id: string) => allFundamentals.find((f) => f.id === id)?.label ?? id
    const o = objectiveFromAssignment({ id: assignmentId, note, objectiveIds }, label)
    if (o) setCustomObjectives((prev) => addCustomObjective(prev, o))
    const valid = objectiveIds.filter((id) => allFundamentals.some((f) => f.id === id))
    if (valid.length) setSelectedObjectives((prev) => [...prev, ...valid.filter((id) => !prev.includes(id))].slice(0, 3))
  }

  /** Step 1 → step 2 (the KPIs of the fundamentals), or straight to the start when there is no fundamental. */
  const handleNext = () => {
    if (selectedObjectives.length === 0) void handleCreate()
    else handleGoToKpis()
  }

  const handleGoToKpis = () => {
    /**
     * Determine which KPIs to check when entering step 2:
     * 1. Already explicitly selected → keep (user already made a choice this round).
     * 2. Objective has prior history in kpiMemory → restore the last-used KPI selection.
     * 3. Objective has never been used before → check all (original default).
     * Removed objectives are excluded because we iterate over allKpiIdPool (current pool only).
     */
    const newSelection = allKpiIdPool.filter((kpiId) => {
      if (selectedKpiIds.includes(kpiId)) return true
      const parentObj = allKpisForObjectives.find((o) => o.kpis.some((k) => k.id === kpiId))
      if (!parentObj) return false
      const remembered = kpiMemory[parentObj.objectiveId]
      if (remembered) {
        return remembered.includes(kpiId)
      }
      return true // never used before: check all by default
    })
    setSelectedKpiIds(newSelection)
    setStep('kpis')
  }

  const toggleKpi = (kpiId: string) => {
    setSelectedKpiIds((prev) =>
      prev.includes(kpiId) ? prev.filter((id) => id !== kpiId) : [...prev, kpiId],
    )
  }

  /**
   * Pre-fill objectives, KPIs and comment from the last completed session,
   * then jump straight to the KPI review step so the user can modify before starting.
   */
  const handlePrefill = () => {
    if (!lastConfig) return
    const validObjectives = lastConfig.objectiveIds.filter((id) =>
      allFundamentals.some((f) => f.id === id),
    ).slice(0, 3)
    setSelectedObjectives(validObjectives)

    // Compute the KPI pool for those objectives and keep only IDs that still exist
    const kpiPool = allFundamentals
      .filter((f) => validObjectives.includes(f.id))
      .flatMap((f) => f.kpis.map((k) => k.id))
    const validKpis = lastConfig.selectedKpiIds.filter((id) => kpiPool.includes(id))
    setSelectedKpiIds(validKpis.length > 0 ? validKpis : kpiPool)

    setCustomNote(lastConfig.customNote)
    setCustomObjectives(lastConfig.customObjectives ?? [])
    if (validObjectives.length > 0) setStep('kpis')
  }

  const handleApplyTemplate = (tpl: SessionTemplate) => {
    const validObjectives = tpl.objectiveIds
      .filter((id) => allFundamentals.some((f) => f.id === id))
      .slice(0, 3)
    setSelectedObjectives(validObjectives)

    const kpiPool = allFundamentals
      .filter((f) => validObjectives.includes(f.id))
      .flatMap((f) => f.kpis.map((k) => k.id))
    const validKpis = tpl.selectedKpiIds.filter((id) => kpiPool.includes(id))
    setSelectedKpiIds(validKpis.length > 0 ? validKpis : kpiPool)

    setCustomNote(tpl.customNote)
    setStep('kpis')
  }

  const handleApplyTemplateToModify = (tpl: SessionTemplate) => {
    const validObjectives = tpl.objectiveIds
      .filter((id) => allFundamentals.some((f) => f.id === id))
      .slice(0, 3)
    setModifyObjectives(validObjectives)

    const kpiPool = allFundamentals
      .filter((f) => validObjectives.includes(f.id))
      .flatMap((f) => f.kpis.map((k) => k.id))
    const validKpis = tpl.selectedKpiIds.filter((id) => kpiPool.includes(id))
    setModifyKpiIds(validKpis.length > 0 ? validKpis : kpiPool)

    setModifyNote(tpl.customNote)
  }

  const handleCreate = async () => {
    if (!canStart) return
    setCreating(true)
    try {
      const isRetroactive = sessionType === 'retroactive'
      await createSession({
        objectiveId: selectedObjectives[0] ?? '',
        objectiveIds: selectedObjectives,
        selectedKpiIds: selectedObjectives.length ? selectedKpiIds : [],
        customObjectives: writtenObjectives,
        customNote: customNote || undefined,
        isRetroactive,
        date: isRetroactive && retroactiveDate ? retroactiveDate : undefined,
      })
      toast({
        title: t('session.toast.startedTitle'),
        description: t('session.toast.startedDesc', { label: [...selectedLabels, ...writtenObjectives.map((o) => o.text)].join(', ') }),
        variant: 'gold',
      })
    } catch (err: any) {
      toast({ title: t('session.toast.startError'), description: err.message, variant: 'destructive' })
    } finally {
      setCreating(false)
    }
  }

  const handleEnd = () => {
    setSessionAnalysis('')
    setReachedAssignments(new Set())
    setEndDialogOpen(true)
  }
  // 20/11: the coach objectives the player ticks « Objectif atteint » at the end (unticked by default, never automatic).
  const endCoachObjectives = activeSession ? coachObjectivesOf(parseObjectives((activeSession as { customObjectives?: unknown }).customObjectives)) : []
  const endOpts = () => ({ completedAssignmentIds: completedAssignmentIds(endCoachObjectives, reachedAssignments) })

  const doEndSession = async (conclusion?: string) => {
    setEnding(true)
    setEndDialogOpen(false)
    try {
      await endSession(conclusion || undefined, endOpts())
      toast({ title: t('session.toast.endedTitle'), description: t('session.toast.endedDesc'), variant: 'success' })
      navigate('/analytics')
    } catch (err: any) {
      toast({ title: t('session.toast.endError'), description: err.message, variant: 'destructive' })
    } finally {
      setEnding(false)
    }
  }

  const doEndAndShare = async (conclusion?: string) => {
    if (!activeSession) return
    setEnding(true)
    setEndDialogOpen(false)
    try {
      await endSession(conclusion || undefined, endOpts())
      // Build share data snapshot before navigating away
      // 11/12: customs without a Riot result and remakes are neither (gameResult.ts).
      const { wins, losses } = outcomeCounts(activeSession.games)
      let objectiveIds: string[] = []
      try { objectiveIds = JSON.parse(activeSession.objectiveIds) } catch { objectiveIds = [activeSession.objectiveId] }
      let selectedKpiIds: string[] = []
      try { selectedKpiIds = JSON.parse(activeSession.selectedKpiIds) } catch { /* ignore */ }
      const gamesWithStats = activeSession.games.filter((g) => g.kills !== undefined)
      const avgKDA = gamesWithStats.length > 0
        ? gamesWithStats.reduce((s, g) => s + (g.deaths > 0 ? (g.kills + g.assists) / g.deaths : g.kills + g.assists), 0) / gamesWithStats.length
        : undefined
      const avgCSPerMin = gamesWithStats.length > 0
        ? gamesWithStats.reduce((s, g) => s + (g.duration > 0 ? g.cs / (g.duration / 60) : 0), 0) / gamesWithStats.length
        : undefined
      setPendingShareData({
        objectiveId: activeSession.objectiveId,
        objectiveIds,
        selectedKpiIds,
        subObjective: activeSession.subObjective,
        customNote: activeSession.customNote,
        date: activeSession.date,
        wins,
        losses,
        gamesPlayed: activeSession.games.length,
        avgKDA,
        avgCSPerMin,
        aiSummary: activeSession.aiSummary,
        sessionConclusion: conclusion || activeSession.sessionConclusion,
        games: activeSession.games.map((g) => ({
          champion: g.champion,
          opponentChampion: g.opponentChampion,
          win: g.win,
          matchId: g.matchId,
          kills: g.kills,
          deaths: g.deaths,
          assists: g.assists,
          cs: g.cs,
          visionScore: g.visionScore,
          duration: g.duration,
          gameEndAt: g.gameEndAt,
          review: g.review
            ? { kpiScores: g.review.kpiScores, freeText: g.review.freeText, aiSummary: g.review.aiSummary, timelineNotes: g.review.timelineNotes }
            : null,
        })),
      })
    } catch (err: any) {
      toast({ title: t('session.toast.endError'), description: err.message, variant: 'destructive' })
    } finally {
      setEnding(false)
    }
  }

  const handleQueueFilterChange = async (value: 'soloq' | 'flex' | 'both') => {
    setQueueFilter(value)
    setUpdatingQueue(true)
    try {
      await window.api.updateUser({ queueFilter: value })
    } catch {
      // non-critical
    } finally {
      setUpdatingQueue(false)
    }
  }

  const handleCancelSession = async () => {
    setCancelling(true)
    setCancelDialogOpen(false)
    try {
      await cancelSession()
      toast({ title: t('session.toast.cancelledTitle', { defaultValue: 'Session cancelled' }), description: t('session.toast.cancelledDesc', { defaultValue: 'Session and all linked games have been removed.' }), variant: 'success' })
    } catch (err: any) {
      toast({ title: t('session.toast.cancelError', { defaultValue: 'Error' }), description: err.message, variant: 'destructive' })
    } finally {
      setCancelling(false)
    }
  }

  const openModifyDialog = () => {
    if (!activeSession) return
    let objIds: string[] = []
    try { objIds = JSON.parse(activeSession.objectiveIds) } catch { objIds = [activeSession.objectiveId] }
    let kpiIds: string[] = []
    try { kpiIds = JSON.parse(activeSession.selectedKpiIds ?? '[]') } catch { /* ignore */ }
    setModifyObjectives(objIds)
    setModifyKpiIds(kpiIds)
    setModifyNote(activeSession.customNote ?? '')
    setModifyDialogOpen(true)
  }

  // The auto-session bubble sends here with ?modify=1: open the editing of the active session once, then forget the param.
  useEffect(() => {
    if (sheetParams.get('modify') !== '1' || !activeSession) return
    openModifyDialog()
    setSheetParams((p) => { const n = new URLSearchParams(p); n.delete('modify'); return n }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheetParams, activeSession?.id])

  const modifyAddObjective = (id: string) => {
    if (!id || modifyObjectives.includes(id) || modifyObjectives.length >= 3) return
    setModifyObjectives((prev) => [...prev, id])
  }

  const modifyRemoveObjective = (id: string) => {
    setModifyObjectives((prev) => prev.filter((o) => o !== id))
    setModifyKpiIds((prev) => {
      const kpisOfRemoved = allFundamentals.find((f) => f.id === id)?.kpis.map((k) => k.id) ?? []
      return prev.filter((k) => !kpisOfRemoved.includes(k))
    })
  }

  const modifyToggleKpi = (kpiId: string) => {
    setModifyKpiIds((prev) =>
      prev.includes(kpiId) ? prev.filter((id) => id !== kpiId) : [...prev, kpiId],
    )
  }

  const modifyKpisForObjectives = useMemo(() => {
    const result: Array<{ objectiveId: string; objectiveLabel: string; kpis: KPI[] }> = []
    for (const objId of modifyObjectives) {
      const f = allFundamentals.find((ff) => ff.id === objId)
      if (!f) continue
      result.push({ objectiveId: f.id, objectiveLabel: f.label, kpis: f.kpis })
    }
    return result
  }, [modifyObjectives, allFundamentals])

  const handleSaveModify = async () => {
    if (modifyObjectives.length === 0) return
    setSavingModify(true)
    try {
      await updateSessionStore({
        objectiveIds: modifyObjectives,
        selectedKpiIds: modifyKpiIds,
        customNote: modifyNote,
      })
      setModifyDialogOpen(false)
      toast({ title: t('session.toast.modifiedTitle', { defaultValue: 'Session updated' }), variant: 'gold' })
    } catch (err: any) {
      toast({ title: t('session.toast.modifyError', { defaultValue: 'Error' }), description: err.message, variant: 'destructive' })
    } finally {
      setSavingModify(false)
    }
  }

  if (activeSession) {
    const objIds: string[] = (() => {
      try { return JSON.parse(activeSession.objectiveIds) } catch { return [activeSession.objectiveId] }
    })().filter(Boolean)
    const objLabels = objIds.map((id) => allFundamentals.find((f) => f.id === id)?.label ?? id)
    // 20/11: the written objectives (a session may have no fundamental).
    const activeObjectives = parseObjectives((activeSession as { customObjectives?: unknown }).customObjectives)

    if (sheetParams.get('sheet') === '1') return <SoloPlayerSheet games={activeSession.games} sessionId={activeSession.id} onBack={() => navigate('/session')} />

    // Under 1280 px: three tabs (games, the assistant's brief, the side column laid out on two columns over the whole
    // width). From 1280 px (audit v2, 07/12: the left column was empty, the rail was cut): no tabs, the games then the
    // brief in the left column, the rail compacted (paired buttons, end/cancel on one row) so it fits at 900 px high.
    const sessionTabs: Array<{ id: 'games' | 'brief' | 'side'; label: string }> = [
      { id: 'games', label: t('session.gamesList.title') },
      { id: 'brief', label: t('assistant.title.session') },
      { id: 'side', label: t('session.betweenGames.title') },
    ]
    const shownTab = sessionTab
    // The KPI lines show only where the rail has room for them (1080 px high), so the rail is not half empty there.
    const insight = activeSession.games.length > 0 && (
      <SessionInsightPanel
        games={activeSession.games}
        objectiveIds={activeSession.objectiveIds}
        kpiIds={(() => { try { return JSON.parse(activeSession.selectedKpiIds) as string[] } catch { return [] } })()}
        kpiClassName={wideSession ? 'hidden [@media(min-height:1000px)]:block' : 'hidden'}
      />
    )
    const actionBlocks = (
      <>
        {/* Every action full width, same height (audit v2: uneven button widths). */}
        <div className="flex flex-col items-stretch gap-2 [&>*]:w-full">
          <Button onClick={() => navigate('/review')}>{t('session.reviewLatest')}</Button>
          <div className="grid grid-cols-2 gap-2 [&>*]:w-full">
            <Button variant="outline" disabled={activeSession.games.length === 0} title={activeSession.games.length === 0 ? t('playerSheet.noGamesTip') : undefined}
              onClick={() => navigate('/session?sheet=1')}>
              {t('playerSheet.myStats')}
            </Button>
            <Button variant="outline" onClick={openModifyDialog}>{t('session.modifySession', { defaultValue: 'Modify' })}</Button>
          </div>
          {activeSession.games.length > 0 && (() => {
            const { wins, losses } = outcomeCounts(activeSession.games)
            let objectiveIds: string[] = []
            try { objectiveIds = JSON.parse(activeSession.objectiveIds) } catch { objectiveIds = [activeSession.objectiveId] }
            let selectedKpiIds: string[] = []
            try { selectedKpiIds = JSON.parse(activeSession.selectedKpiIds) } catch { /* ignore */ }
            return (
              <ShareSessionButton
                className="h-10 [&>button:first-child]:flex-1 [&>button:first-child]:justify-center [&>button]:text-sm"
                data={{
                  objectiveId: activeSession.objectiveId,
                  objectiveIds,
                  selectedKpiIds,
                  subObjective: activeSession.subObjective,
                  customNote: activeSession.customNote,
                  date: activeSession.date,
                  wins,
                  losses,
                  gamesPlayed: activeSession.games.length,
                  aiSummary: activeSession.aiSummary,
                  sessionConclusion: activeSession.sessionConclusion,
                  games: activeSession.games.map((g) => ({
                    champion: g.champion,
                    opponentChampion: g.opponentChampion,
                    win: g.win,
                    matchId: g.matchId,
                    kills: g.kills,
                    deaths: g.deaths,
                    assists: g.assists,
                    cs: g.cs,
                    visionScore: g.visionScore,
                    duration: g.duration,
                    gameEndAt: g.gameEndAt,
                    review: g.review
                      ? { kpiScores: g.review.kpiScores, freeText: g.review.freeText, aiSummary: g.review.aiSummary, timelineNotes: g.review.timelineNotes }
                      : null,
                  })),
                }}
              />
            )
          })()}

          <div className="[&>div>button]:w-full"><MatchHistoryPicker onImported={loadActiveSession} /></div>
        </div>
        <div className="mt-auto space-y-2 border-t border-rule pt-3">
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" onClick={handleEnd} disabled={ending} className="h-auto min-h-9 w-full whitespace-normal px-2 py-1.5 leading-tight">
              {ending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('session.endSession')}
            </Button>
            <Button variant="destructive" onClick={() => setCancelDialogOpen(true)} disabled={cancelling} className="h-auto min-h-9 w-full whitespace-normal px-2 py-1.5 leading-tight">
              {cancelling && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{t('session.cancelSession', { defaultValue: 'Cancel Session' })}
            </Button>
          </div>
          <p className="text-center text-xs text-ink-low">{t('session.endNote')}</p>
        </div>
      </>
    )

    return (
      <div className="flex h-full min-h-0 flex-col animate-fade-in">
        {/* Layout audit 02/12: the header on one line (title, status), the objective and the counter on one row, 12 px
            between blocks. 03/12: the page never scrolls — games, the assistant's brief (and under 1280 px the side
            column) are tabs whose panel scrolls inside. */}
        <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="t-page">{t('session.activeTitle')}</h1>
          <p className="flex items-center gap-2 text-sm text-ink">
            <span aria-hidden className="h-2 w-2 rounded-full bg-win" />
            {t('session.statusLine')}
            {activeSession.autoStarted && <span className="text-ink-low" data-testid="auto-session-badge">· {t('session.autoBadge')}</span>}
          </p>
        </div>
        <div className="mt-3 grid min-h-0 flex-1 gap-x-8 gap-y-3 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-h-0 min-w-0 flex-col gap-3">

            <section aria-label={t('session.objectiveLabel')} className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div className="min-w-0">
              <p className="t-meta">{t('session.objectiveLabel')}</p>
              {objLabels.length > 0 && <p className="t-section mt-0.5" style={{ fontSize: 24, lineHeight: '30px' }}>{objLabels.join(' · ')}</p>}
              <div className="mt-1"><CustomObjectivesList objectives={activeObjectives} /></div>
              {activeSession.customNote && <p className="mt-1 text-sm italic text-ink">"{activeSession.customNote}"</p>}
              </div>
              <div className="flex shrink-0 items-baseline gap-3">
                <span className="t-score tabular-nums">{activeSession.games.length}</span>
                <span className="text-sm text-ink">
                  {t('session.gamesPlayedCount', { count: activeSession.games.length })}
                  <span className="block text-ink-low">{t('session.reviewsDone', { count: activeSession.games.filter((g) => levelOfGame(g) !== 'none').length, total: activeSession.games.length })}</span>
                </span>
              </div>
            </section>

            {wideSession ? (
              <>
                {/* The games first (their own scroll past ~half the column), then the brief fills the rest. */}
                <div className="relative max-h-[50%] shrink-0 overflow-y-auto">
                  <ActiveSessionGameList games={activeSession.games} onRefresh={loadActiveSession} />
                  <p className="pt-3 text-sm text-ink-low">{t('session.nextGameWaiting', { n: activeSession.games.length + 1 })}</p>
                </div>
                <div className="relative min-h-0 flex-1 overflow-y-auto">
                  <AssistantCard moment="session" refreshKey={activeSession.games.length} />
                </div>
              </>
            ) : (<>
            <div role="tablist" aria-label={t('session.tabs.label')} className="flex shrink-0 gap-1 border-b border-rule">
              {sessionTabs.map((x) => (
                <button key={x.id} type="button" role="tab" id={`session-tab-${x.id}`} aria-selected={shownTab === x.id} aria-controls="session-tabpanel" onClick={() => setSessionTab(x.id)}
                  className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                    shownTab === x.id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                  {x.label}
                </button>
              ))}
            </div>
            {/* relative: absolute descendants (sr-only labels) stay inside this scroll, not the page's. */}
            <div id="session-tabpanel" role="tabpanel" aria-labelledby={`session-tab-${shownTab}`} className="relative min-h-0 flex-1 overflow-y-auto">
              {shownTab === 'games' && (
                <>
                  <ActiveSessionGameList games={activeSession.games} onRefresh={loadActiveSession} />
                  <p className="pt-3 text-sm text-ink-low">{t('session.nextGameWaiting', { n: activeSession.games.length + 1 })}</p>
                </>
              )}
              {shownTab === 'brief' && <AssistantCard moment="session" refreshKey={activeSession.games.length} />}
              {shownTab === 'side' && (
                <div className="grid grid-cols-2 items-start gap-6 pt-3">
                  <div className="min-w-0 space-y-4"><BetweenGames games={activeSession.games} />{insight}</div>
                  <div className="min-w-0 space-y-4">{actionBlocks}</div>
                </div>
              )}
            </div>
            </>)}
          </div>

          {wideSession && (
            <aside className="relative flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto border-l border-rule pl-6" aria-label={t('session.betweenGames.title')}>
              <BetweenGames games={activeSession.games} />
              {insight}
              {actionBlocks}
            </aside>
          )}
        </div>

        {/* End session analysis dialog */}
        {endDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-2xl mx-4 rounded-xl border border-hextech-border bg-hextech-dark shadow-2xl space-y-4 p-6">
              <div>
                <h2 className="font-display text-lg font-bold text-hextech-gold-bright">{t('session.endDialog.title')}</h2>
                <p className="text-xs text-hextech-text-dim mt-1">{t('session.endDialog.subtitle')}</p>
              </div>
              <Textarea
                placeholder={t('session.endDialog.placeholder')}
                value={sessionAnalysis}
                onChange={(e) => setSessionAnalysis(e.target.value)}
                className="min-h-[140px] resize-none bg-hextech-elevated border-hextech-border text-hextech-text placeholder:text-hextech-text-dim"
              />
              {/* 20/11: each coach objective used, « Objectif atteint » unticked by default; only the ticked ones are sent. */}
              {endCoachObjectives.length > 0 && (
                <div className="space-y-1.5" data-testid="end-coach-objectives">
                  <p className="text-xs font-semibold text-hextech-text-bright">{t('session.endDialog.coachObjectives')}</p>
                  {endCoachObjectives.map((o) => (
                    <label key={o.id} className="flex cursor-pointer items-start gap-2 text-sm text-hextech-text">
                      <input type="checkbox" className="mt-1 accent-[var(--hextech-gold)]" checked={reachedAssignments.has(o.assignmentId)}
                        onChange={(e) => setReachedAssignments((prev) => {
                          const next = new Set(prev)
                          if (e.target.checked) next.add(o.assignmentId); else next.delete(o.assignmentId)
                          return next
                        })} />
                      <span className="min-w-0 flex-1 break-words">
                        {o.text}
                        <span className="block text-[11px] text-hextech-text-dim">{t('session.endDialog.reached')}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {/* Wraps instead of overflowing the dialog (the French labels are long). */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" onClick={() => setEndDialogOpen(false)} disabled={ending}>
                  {t('session.endDialog.cancel')}
                </Button>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={() => doEndSession()} disabled={ending}>
                    {t('session.endDialog.skip')}
                  </Button>
                  <Button variant="outline" onClick={() => doEndAndShare(sessionAnalysis || undefined)} disabled={ending}>
                    {ending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Share2 className="h-4 w-4 mr-2" />}
                    {t('session.endDialog.confirmAndShare')}
                  </Button>
                  <Button onClick={() => doEndSession(sessionAnalysis || undefined)} disabled={ending}>
                    {ending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Square className="h-4 w-4 mr-2" />}
                    {t('session.endDialog.confirm')}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Cancel session confirmation dialog */}
        {cancelDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-md mx-4 rounded-xl border border-[#E24C3A]/40 bg-hextech-dark shadow-2xl space-y-4 p-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[#E24C3A]">
                  {t('session.cancelDialog.title', { defaultValue: 'Cancel Session?' })}
                </h2>
                <p className="text-sm text-hextech-text mt-2">
                  {t('session.cancelDialog.description', {
                    defaultValue: 'This will permanently delete this session and all linked games and reviews. This action cannot be undone.',
                  })}
                </p>
                {activeSession.games.length > 0 && (
                  <p className="text-sm text-[#E24C3A] mt-2 font-medium">
                    {t('session.cancelDialog.gamesWarning', {
                      count: activeSession.games.length,
                      defaultValue: `${activeSession.games.length} game(s) will be deleted.`,
                    })}
                  </p>
                )}
              </div>
              <div className="flex gap-3 justify-end">
                <Button variant="outline" onClick={() => setCancelDialogOpen(false)}>
                  {t('session.cancelDialog.back', { defaultValue: 'Go Back' })}
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleCancelSession}
                  disabled={cancelling}
                >
                  {cancelling ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Ban className="h-4 w-4 mr-2" />}
                  {t('session.cancelDialog.confirm', { defaultValue: 'Cancel Session' })}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Modify session dialog */}
        {modifyDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
            <div className="w-full max-w-xl mx-4 rounded-xl border border-hextech-border bg-hextech-dark shadow-2xl space-y-4 p-6 max-h-[80vh] overflow-y-auto">
              <div>
                <h2 className="font-display text-lg font-bold text-hextech-gold-bright">
                  {t('session.modifyDialog.title', { defaultValue: 'Modify Session' })}
                </h2>
                <p className="text-xs text-hextech-text-dim mt-1">
                  {t('session.modifyDialog.subtitle', { defaultValue: 'Change objectives, KPIs, or your session note.' })}
                </p>
              </div>

              {/* Apply template */}
              <ModifyTemplateDropdown
                onApply={handleApplyTemplateToModify}
              />

              {/* Objectives */}
              <div className="space-y-2">
                <Label className="text-hextech-text-bright text-sm">
                  {t('session.modifyDialog.objectives', { defaultValue: 'Objectives' })}
                  <span className="text-hextech-text-dim ml-1">({modifyObjectives.length}/3)</span>
                </Label>
                <div className="flex flex-wrap gap-2">
                  {modifyObjectives.map((id) => {
                    const label = allFundamentals.find((f) => f.id === id)?.label ?? id
                    return (
                      <Badge key={id} variant="gold" className="text-sm px-3 py-1 gap-1.5">
                        {label}
                        <button
                          onClick={() => modifyRemoveObjective(id)}
                          className="hover:text-[#E24C3A] transition-colors"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    )
                  })}
                </div>
                <FundamentalPickerDialog
                  FUNDAMENTALS={FUNDAMENTALS}
                  allFundamentals={allFundamentals}
                  selectedObjectives={modifyObjectives}
                  assessmentScores={assessmentScores}
                  onSelect={modifyAddObjective}
                  disabled={modifyObjectives.length >= 3}
                />
              </div>

              {/* KPIs */}
              {modifyKpisForObjectives.length > 0 && (
                <div className="space-y-3">
                  <Label className="text-hextech-text-bright text-sm">
                    {t('session.modifyDialog.kpis', { defaultValue: 'KPIs' })}
                  </Label>
                  {modifyKpisForObjectives.map((group) => (
                    <div key={group.objectiveId} className="space-y-1.5">
                      <p className="text-xs font-semibold text-hextech-gold">{group.objectiveLabel}</p>
                      <div className="flex flex-wrap gap-2">
                        {group.kpis.map((kpi) => {
                          const isChecked = modifyKpiIds.includes(kpi.id)
                          return (
                            <button
                              key={kpi.id}
                              onClick={() => modifyToggleKpi(kpi.id)}
                              className={cn(
                                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                                isChecked
                                  ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold-bright'
                                  : 'border-hextech-border-dim text-hextech-text-dim hover:border-hextech-border',
                              )}
                            >
                              {kpi.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Note */}
              <div className="space-y-2">
                <Label className="text-hextech-text-bright text-sm">
                  {t('session.modifyDialog.note', { defaultValue: 'Note / Comment' })}
                </Label>
                <Textarea
                  placeholder={t('session.modifyDialog.notePlaceholder', { defaultValue: 'What do you want to focus on?' })}
                  value={modifyNote}
                  onChange={(e) => setModifyNote(e.target.value)}
                  className="min-h-[80px] resize-none bg-hextech-elevated border-hextech-border text-hextech-text placeholder:text-hextech-text-dim"
                />
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <Button variant="outline" onClick={() => setModifyDialogOpen(false)}>
                  {t('session.modifyDialog.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button onClick={handleSaveModify} disabled={savingModify || modifyObjectives.length === 0}>
                  {savingModify ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Pencil className="h-4 w-4 mr-2" />}
                  {t('session.modifyDialog.save', { defaultValue: 'Save Changes' })}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4 animate-fade-in">
      <div>
        <h1 className="font-display text-2xl font-bold text-hextech-gold-bright">{t('session.newSession')}</h1>
        <p className="text-sm text-hextech-text mt-1">{t('session.chooseDesc')}</p>
      </div>

      {/* Queue Filter */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 p-4">
          <div className="flex items-center gap-2 text-sm text-hextech-text-bright">
            <Filter className="h-4 w-4 text-hextech-gold" />
            <span className="font-medium">{t('session.queueFilter.title')}</span>
          </div>
          <div className="flex gap-2">
            {(['soloq', 'flex', 'both'] as const).map((val) => (
              <button
                key={val}
                onClick={() => handleQueueFilterChange(val)}
                disabled={updatingQueue}
                className={cn(
                  'rounded-md border px-3 py-1 text-xs font-medium transition-colors',
                  queueFilter === val
                    ? 'border-hextech-gold bg-hextech-gold/10 text-hextech-gold-bright'
                    : 'border-hextech-border-dim text-hextech-text-dim hover:border-hextech-border hover:text-hextech-text',
                )}
              >
                {t(`session.queueFilter.${val}`)}
              </button>
            ))}
          </div>
          <p className="text-xs text-hextech-text-dim">{t('session.queueFilter.desc')}</p>
        </CardContent>
      </Card>

      {/* "Same as last session" prefill banner */}
      {lastConfig && (
        <Card className="border-hextech-gold/30 bg-gradient-to-b from-hextech-gold/5 to-hextech-gold/5">
          <CardContent className="flex items-center justify-between gap-4 p-4">
            <div className="flex items-start gap-3 min-w-0">
              <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-hextech-gold" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-hextech-gold-bright">
                  Reprendre la dernière session
                </p>
                <p className="truncate text-xs text-hextech-text-dim mt-0.5">
                  {lastConfig.objectiveIds
                    .map((id) => allFundamentals.find((f) => f.id === id)?.label ?? id)
                    .join(' · ')}
                  {lastConfig.customNote ? ` — ${lastConfig.customNote}` : ''}
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={handlePrefill} className="shrink-0 border-hextech-gold/40 text-hextech-gold hover:bg-hextech-gold/10">
              Utiliser
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Objectives assigned by a coach (W3) — one click pre-fills the session */}
      {step === 'objectives' && (
        <AssignedObjectivesCard
          onUse={useAssignment}
        />
      )}

      {/* Templates */}
      {step === 'objectives' && (
        <TemplatePickerSection
          allFundamentals={allFundamentals}
          onApply={handleApplyTemplate}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          {step === 'objectives' ? (
            <ObjectiveStep
              FUNDAMENTALS={FUNDAMENTALS}
              allFundamentals={allFundamentals}
              selectedObjectives={selectedObjectives}
              assessmentScores={assessmentScores}
              addObjective={addObjective}
              removeObjective={removeObjective}
              onNext={handleNext}
              customObjectives={customObjectives}
              setCustomObjectives={setCustomObjectives}
              canStart={canStart}
              creating={creating}
              sessionType={sessionType}
              setSessionType={setSessionType}
              retroactiveDate={retroactiveDate}
              setRetroactiveDate={setRetroactiveDate}
            />
          ) : (
            <KpiSelectionStep
              allKpisForObjectives={allKpisForObjectives}
              selectedKpiIds={selectedKpiIds}
              customNote={customNote}
              setCustomNote={setCustomNote}
              toggleKpi={toggleKpi}
              setSelectedKpiIds={setSelectedKpiIds}
              onBack={() => setStep('objectives')}
              onCreate={handleCreate}
              creating={creating}
              sessionType={sessionType}
            />
          )}
        </div>

        <div className="space-y-4">
          <AssistantCard moment="session" />
          <ObjectiveSuggestionPanel assessmentScores={assessmentScores} onAccept={step === 'objectives' ? addObjective : undefined} />
        </div>
      </div>

      {/* Post-end share dialog */}
      {pendingShareData && (
        <ShareSessionDialog
          data={pendingShareData}
          open={true}
          onClose={() => { setPendingShareData(null); navigate('/analytics') }}
        />
      )}
    </div>
  )
}

// ─── Step 1: Objective Selection ─────────────────────────────────────────────

function ObjectiveStep({
  FUNDAMENTALS,
  allFundamentals,
  selectedObjectives,
  assessmentScores,
  addObjective,
  removeObjective,
  onNext,
  customObjectives,
  setCustomObjectives,
  canStart,
  creating,
  sessionType,
  setSessionType,
  retroactiveDate,
  setRetroactiveDate,
}: {
  FUNDAMENTALS: FundamentalCategory[]
  allFundamentals: Fundamental[]
  selectedObjectives: string[]
  assessmentScores: Record<string, number>
  addObjective: (id: string) => void
  removeObjective: (id: string) => void
  onNext: () => void
  customObjectives: CustomObjective[]
  setCustomObjectives: (next: CustomObjective[]) => void
  canStart: boolean
  creating: boolean
  sessionType: SessionType
  setSessionType: (t: SessionType) => void
  retroactiveDate: string
  setRetroactiveDate: (d: string) => void
}) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="h-5 w-5" />
          {t('session.chooseTitle')}
        </CardTitle>
        <CardDescription>{t('session.chooseFull')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Session type selector */}
        <div className="space-y-2">
          <Label>{t('session.sessionType.title')}</Label>
          <div className="grid grid-cols-2 gap-3">
            {(['live', 'retroactive'] as SessionType[]).map((type) => (
              <button
                key={type}
                onClick={() => setSessionType(type)}
                className={cn(
                  'flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-all',
                  sessionType === type
                    ? 'border-hextech-gold bg-hextech-gold/10'
                    : 'border-hextech-border-dim hover:border-hextech-border',
                )}
              >
                <div className="flex items-center gap-2">
                  {type === 'live'
                    ? <Zap className="h-4 w-4 text-hextech-gold" />
                    : <History className="h-4 w-4 text-hextech-teal" />
                  }
                  <span className={cn(
                    'text-sm font-semibold',
                    sessionType === type ? 'text-hextech-gold-bright' : 'text-hextech-text',
                  )}>
                    {t(`session.sessionType.${type}`)}
                  </span>
                </div>
                <p className="text-[11px] text-hextech-text-dim leading-tight">
                  {t(`session.sessionType.${type}Desc`)}
                </p>
              </button>
            ))}
          </div>

          {sessionType === 'retroactive' && (
            <div className="space-y-1.5 pt-1">
              <Label className="text-xs">{t('session.sessionType.dateLabel')}</Label>
              <input
                type="date"
                value={retroactiveDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setRetroactiveDate(e.target.value)}
                className="w-full rounded-md border border-hextech-border-dim bg-hextech-elevated px-3 py-2 text-sm text-hextech-text focus:outline-none focus:border-hextech-gold"
              />
            </div>
          )}
        </div>
        {selectedObjectives.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {selectedObjectives.map((id) => {
              const f = allFundamentals.find((ff) => ff.id === id)
              return (
                <Badge key={id} variant="gold" className="flex items-center gap-1 pr-1 text-sm">
                  {f?.label ?? id}
                  <button
                    onClick={() => removeObjective(id)}
                    className="ml-1 rounded-full hover:bg-hextech-gold/20 p-0.5 transition-colors"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )
            })}
            <span className="text-xs text-hextech-text-dim self-center">
              {selectedObjectives.length}/3
            </span>
          </div>
        )}

        <FundamentalPickerDialog
          FUNDAMENTALS={FUNDAMENTALS}
          allFundamentals={allFundamentals}
          selectedObjectives={selectedObjectives}
          assessmentScores={assessmentScores}
          onSelect={addObjective}
          disabled={selectedObjectives.length >= 3}
        />

        {selectedObjectives.length > 0 && (
          <div className="space-y-2">
            {selectedObjectives.map((id) => {
              const f = allFundamentals.find((ff) => ff.id === id)
              if (!f) return null
              return (
                <div key={id} className="rounded-md bg-hextech-elevated p-3 text-sm text-hextech-text">
                  <span className="font-medium text-hextech-gold text-xs">{f.label}</span>
                  <p className="mt-0.5">{f.description}</p>
                </div>
              )
            })}
          </div>
        )}

        <CustomObjectivesEditor value={customObjectives} onChange={setCustomObjectives} />

        {/* ≥ 1 fundamental (→ its KPIs) or ≥ 1 written objective (→ the session starts). */}
        <Button
          onClick={onNext}
          disabled={!canStart || creating}
          className="w-full"
        >
          {selectedObjectives.length > 0 ? t('session.kpiSelection.title') : t('session.customObjectives.start')}
          <ChevronRight className="h-4 w-4 ml-2" />
        </Button>
      </CardContent>
    </Card>
  )
}

// ─── Step 2: KPI Selection ────────────────────────────────────────────────────

function KpiSelectionStep({
  allKpisForObjectives,
  selectedKpiIds,
  customNote,
  setCustomNote,
  toggleKpi,
  setSelectedKpiIds,
  onBack,
  onCreate,
  creating,
  sessionType,
}: {
  allKpisForObjectives: Array<{ objectiveId: string; objectiveLabel: string; kpis: KPI[] }>
  selectedKpiIds: string[]
  customNote: string
  setCustomNote: (v: string) => void
  toggleKpi: (id: string) => void
  setSelectedKpiIds: (ids: string[]) => void
  onBack: () => void
  onCreate: () => void
  creating: boolean
  sessionType: SessionType
}) {
  const { t } = useTranslation()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="h-5 w-5" />
          {t('session.kpiSelection.title')}
        </CardTitle>
        <CardDescription>{t('session.kpiSelection.desc')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {allKpisForObjectives.map(({ objectiveId, objectiveLabel, kpis }) => {
          const allSelected = kpis.every((k) => selectedKpiIds.includes(k.id))

          return (
            <div key={objectiveId} className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-hextech-gold uppercase tracking-wide">
                  {objectiveLabel}
                </span>
                <button
                  onClick={() => {
                    if (allSelected) {
                      setSelectedKpiIds(selectedKpiIds.filter((id) => !kpis.map((k) => k.id).includes(id)))
                    } else {
                      const newIds = new Set([...selectedKpiIds, ...kpis.map((k) => k.id)])
                      setSelectedKpiIds([...newIds])
                    }
                  }}
                  className="text-xs text-hextech-text-dim hover:text-hextech-text transition-colors"
                >
                  {allSelected ? t('session.kpiSelection.deselectAll') : t('session.kpiSelection.selectAll')}
                </button>
              </div>

              <div className="space-y-1">
                {kpis.map((kpi) => {
                  const isSelected = selectedKpiIds.includes(kpi.id)
                  return (
                    <button
                      key={kpi.id}
                      onClick={() => toggleKpi(kpi.id)}
                      className={cn(
                        'w-full text-left rounded-md border px-3 py-2 text-sm transition-all',
                        isSelected
                          ? 'border-hextech-gold/50 bg-hextech-gold/10 text-hextech-text-bright'
                          : 'border-hextech-border-dim text-hextech-text-dim hover:border-hextech-border hover:text-hextech-text',
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <div className={cn(
                          'h-4 w-4 rounded border flex items-center justify-center shrink-0',
                          isSelected ? 'bg-hextech-gold border-hextech-gold' : 'border-hextech-border',
                        )}>
                          {isSelected && <span className="text-black text-[10px] font-bold">✓</span>}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-xs">{kpi.label}</span>
                            {kpi.priority && (
                              <span className="text-[9px] font-semibold uppercase tracking-wide text-hextech-gold border border-hextech-gold/40 rounded px-1 py-0 leading-4">
                                priorité
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-hextech-text-dim leading-tight mt-0.5">{kpi.description}</div>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}

        <div className="text-xs text-hextech-text-dim pt-1">
          {t('session.kpiSelection.selected', { count: selectedKpiIds.length })}
        </div>

        <div className="space-y-2">
          <Label>{t('session.note')}</Label>
          <Textarea
            placeholder={t('session.notePlaceholder')}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            maxLength={500}
          />
        </div>

        <div className="flex gap-3">
          <Button variant="outline" onClick={onBack} className="gap-2">
            <ChevronLeft className="h-4 w-4" />
            {t('session.fundamental')}
          </Button>
          <Button
            onClick={onCreate}
            disabled={selectedKpiIds.length === 0 || creating}
            className="flex-1"
          >
            {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Lock className="h-4 w-4 mr-2" />}
            {sessionType === 'retroactive' ? t('session.startRetroButton') : t('session.startButton')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Template Picker (Creation Flow) ──────────────────────────────────────────

function TemplatePickerSection({
  allFundamentals,
  onApply,
}: {
  allFundamentals: Fundamental[]
  onApply: (tpl: SessionTemplate) => void
}) {
  const { t, i18n } = useTranslation()
  const isFr = i18n.language.startsWith('fr')
  const [expanded, setExpanded] = useState(false)

  const visible = expanded ? SESSION_TEMPLATES : SESSION_TEMPLATES.slice(0, 4)

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <BookOpen className="h-4 w-4 text-hextech-gold" />
          {t('session.templates.title', { defaultValue: 'Session Templates' })}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('session.templates.desc', { defaultValue: 'Start with a pre-built coaching template — objectives, KPIs and focus note are pre-filled.' })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {visible.map((tpl) => {
            const objectiveLabels = tpl.objectiveIds
              .map((id) => allFundamentals.find((f) => f.id === id)?.label ?? id)
              .slice(0, 3)
            return (
              <button
                key={tpl.id}
                onClick={() => onApply(tpl)}
                className="flex flex-col items-start gap-1.5 rounded-lg border border-hextech-border-dim p-3 text-left transition-all hover:border-hextech-gold/50 hover:bg-hextech-gold/5 group"
              >
                <div className="flex items-center gap-2 w-full">
                  <Sparkles className="h-3.5 w-3.5 text-hextech-gold shrink-0" />
                  <span className="text-sm font-semibold text-hextech-text-bright truncate">
                    {isFr ? tpl.nameFr : tpl.name}
                  </span>
                </div>
                <p className="text-[11px] text-hextech-text-dim leading-tight line-clamp-2">
                  {isFr ? tpl.descriptionFr : tpl.description}
                </p>
                <div className="flex flex-wrap gap-1 mt-0.5">
                  {objectiveLabels.map((label) => (
                    <span
                      key={label}
                      className="rounded-full border border-hextech-gold/30 bg-hextech-gold/5 px-2 py-0 text-[10px] text-hextech-gold"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </button>
            )
          })}
        </div>

        {SESSION_TEMPLATES.length > 4 && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="text-xs text-hextech-text-dim hover:text-hextech-gold transition-colors flex items-center gap-1 mx-auto"
          >
            {expanded
              ? t('session.templates.showLess', { defaultValue: 'Show less' })
              : t('session.templates.showAll', { count: SESSION_TEMPLATES.length, defaultValue: `Show all ${SESSION_TEMPLATES.length} templates` })}
            <ChevronRight className={cn('h-3 w-3 transition-transform', expanded && 'rotate-90')} />
          </button>
        )}
      </CardContent>
    </Card>
  )
}

// ─── Template Dropdown (Modify Dialog) ────────────────────────────────────────

function ModifyTemplateDropdown({
  onApply,
}: {
  onApply: (tpl: SessionTemplate) => void
}) {
  const { i18n } = useTranslation()
  const isFr = i18n.language.startsWith('fr')
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 text-xs text-hextech-text-dim hover:text-hextech-gold transition-colors"
      >
        <BookOpen className="h-3.5 w-3.5" />
        {isFr ? 'Appliquer un template' : 'Apply a template'}
        <ChevronRight className={cn('h-3 w-3 transition-transform', open && 'rotate-90')} />
      </button>

      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto rounded-lg border border-hextech-border-dim p-2 bg-hextech-elevated/50">
          {SESSION_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => {
                onApply(tpl)
                setOpen(false)
              }}
              className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-hextech-gold/10 group"
            >
              <Sparkles className="h-3 w-3 text-hextech-gold shrink-0" />
              <span className="text-hextech-text-bright group-hover:text-hextech-gold-bright truncate">
                {isFr ? tpl.nameFr : tpl.name}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Active Session Game List ─────────────────────────────────────────────────

function ActiveSessionGameList({
  games,
  onRefresh,
}: {
  games: any[]
  onRefresh: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [statusUpdatingId, setStatusUpdatingId] = useState<string | null>(null)

  if (games.length === 0) return null

  const handleDelete = async (gameId: string) => {
    setDeletingId(gameId)
    try {
      await window.api.deleteGame(gameId)
      invalidateCached('games:') // the game lists (History, Stats, Dashboard) refetch
      onRefresh()
      setConfirmId(null)
    } catch (err: any) {
      toast({ title: t('history.deleteGame'), description: err.message, variant: 'destructive' })
    } finally {
      setDeletingId(null)
    }
  }

  const handleReviewLater = async (gameId: string) => {
    setStatusUpdatingId(gameId)
    try {
      await window.api.setGameReviewStatus(gameId, 'to_be_reviewed')
      onRefresh()
      toast({ title: t('review.toast.reviewLaterTitle'), variant: 'gold' })
    } catch (err: any) {
      toast({ title: t('review.toast.errorTitle'), description: err.message, variant: 'destructive' })
    } finally {
      setStatusUpdatingId(null)
    }
  }

  return (
    <section aria-label={t('session.gamesList.title')}>
      <h2 className="t-section mb-2">{t('session.gamesList.title')}</h2>
      <div>
        {games.map((game, idx) => {
          const csPerMin = game.duration > 0 ? nf((game.cs / (game.duration / 60)), 1) : '0'

          return (
            <div
              key={game.id}
              className="border-t border-rule py-2.5"
            >
              <div className="flex items-center gap-3">
                <span className="text-xs text-hextech-text-dim w-5 shrink-0">#{games.length - idx}</span>

                {(() => { const o = outcomeOf(game); return <span className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border font-mono text-xs font-bold', outcomeChip(o))} title={outcomeTitle(t, o)}>{o === 'win' ? t('history.win') : o === 'loss' ? t('history.loss') : outcomeShort(t, o)}</span> })()}

                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <ChampionMatchup
                    playerChampion={game.champion}
                    opponentChampion={game.opponentChampion}
                    size="sm"
                  />
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-medium text-sm text-hextech-text-bright truncate"><ChampName id={game.champion} /></span>
                      <span className="text-xs text-hextech-text-dim shrink-0">{game.role}</span>
                    </div>
                    {game.opponentChampion && (
                      <span className="text-[10px] text-hextech-text-dim truncate">vs <ChampName id={game.opponentChampion} /></span>
                    )}
                  </div>
                </div>

                {/* Audit v2: fixed-width, tabular columns so the figures line up row to row. */}
                <div className="flex items-center gap-2 text-xs tabular-nums text-hextech-text shrink-0 xl:gap-3">
                  <span className="flex w-[4.5rem] items-center gap-1">
                    <Swords className="h-3 w-3 shrink-0" />
                    {formatKDA(game.kills, game.deaths, game.assists)}
                  </span>
                  <span className="w-[6.25rem] whitespace-nowrap">{game.cs} CS ({csPerMin}/m)</span>
                  <span className="flex w-9 items-center gap-1">
                    <Eye className="h-3 w-3 shrink-0" />
                    {game.visionScore}
                  </span>
                  <span className="flex w-12 items-center gap-1">
                    <Clock className="h-3 w-3 shrink-0" />
                    {formatGameTime(game.duration)}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {levelOfGame(game) === 'complete' ? (
                    <button
                      onClick={() => navigate(`/review?gameId=${game.id}`)}
                      className="flex w-[7rem] items-center justify-center gap-1 rounded-full border border-hextech-green/50 bg-hextech-green/5 px-2 py-0.5 text-[10px] text-hextech-green hover:bg-hextech-green/15 transition-colors"
                    >
                      <CheckCircle className="h-3 w-3" />
                      {t('history.gamesTab.reviewed')}
                    </button>
                  ) : levelOfGame(game) === 'partial' ? (
                    <button
                    onClick={() => navigate(`/review?gameId=${game.id}`)}
                    className="flex w-[7rem] items-center justify-center gap-1 rounded-full border border-hextech-gold/50 bg-hextech-gold/5 px-2 py-0.5 text-[10px] text-hextech-gold hover:bg-hextech-gold/15 transition-colors cursor-pointer"
                    title={t('history.gamesTab.partialReviewHint')}
                  >
                    <CheckCircle className="h-3 w-3" />
                    {t('history.gamesTab.partialReview')}
                  </button>
                  ) : game.reviewStatus === 'to_be_reviewed' ? (
                    <button
                      onClick={() => navigate(`/review?gameId=${game.id}`)}
                      className="flex w-[7rem] items-center justify-center gap-1 rounded-full border border-hextech-cyan/50 bg-hextech-cyan/5 px-2 py-0.5 text-[10px] text-hextech-cyan hover:bg-hextech-cyan/15 transition-colors"
                    >
                      <Clock className="h-3 w-3" />
                      {t('history.gamesTab.toBeReviewed')}
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={() => navigate(`/review?gameId=${game.id}`)}
                        className="flex w-[7rem] items-center justify-center gap-1 rounded-full border border-hextech-gold/40 bg-hextech-gold/5 px-2 py-0.5 text-[10px] text-hextech-gold hover:bg-hextech-gold/15 transition-colors"
                      >
                        <FileSearch className="h-3 w-3" />
                        {t('history.gamesTab.unreviewed')}
                      </button>
                      <button
                        onClick={() => handleReviewLater(game.id)}
                        disabled={statusUpdatingId === game.id}
                        className="flex items-center gap-1 rounded-full border border-hextech-cyan/40 bg-hextech-cyan/5 px-2 py-0.5 text-[10px] text-hextech-cyan hover:bg-hextech-cyan/15 transition-colors disabled:opacity-60"
                      >
                        {statusUpdatingId === game.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Clock className="h-3 w-3" />}
                        {t('review.reviewLater')}
                      </button>
                    </>
                  )}

                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={() => navigate(`/session?sheet=1&game=${soloGameRank(games, game.id)}`)}
                  >
                    {t('playerSheet.gameSheet')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs gap-1 text-hextech-text-dim hover:text-hextech-gold"
                    onClick={() => navigate(`/stats/${game.matchId}`)}
                  >
                    Stats
                  </Button>

                  {confirmId === game.id ? (
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="destructive"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => handleDelete(game.id)}
                        disabled={deletingId === game.id}
                      >
                        {deletingId === game.id ? <Loader2 className="h-3 w-3 animate-spin" /> : t('session.gamesList.deleteConfirm')}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => setConfirmId(null)}
                      >
                        {t('session.gamesList.deleteCancel')}
                      </Button>
                    </div>
                  ) : (
                    <button
                      className="text-hextech-text-dim hover:text-[#E24C3A] transition-colors"
                      title={t('session.gamesList.delete')}
                      onClick={() => setConfirmId(game.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

/**
 * « Entre deux parties » (refonte v2): the one clip worth watching before the next game, taken from the latest game's
 * worst mistake. Nothing during the loading screen (DECISIONS 29/11): this is only a line on the page.
 */
function BetweenGames({ games }: { games: Array<{ id: string }> }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const last = games[0]
  const { data: worst } = useCachedQuery<{ t: number; level: ReturnType<typeof severityLevelOf>; label: string } | null>(
    last ? `games:between:${last.id}` : null,
    async () => {
      const list = await window.api.listMistakesByGame(last.id)
      const m = list.slice().sort((a, b) => b.severity - a.severity || a.gameTimeSec - b.gameTimeSec)[0]
      return m ? { t: m.gameTimeSec, level: severityLevelOf(m.severity), label: m.tag.label } : null
    },
  )
  const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`
  return (
    <section>
      <h2 className="t-panel">{t('session.betweenGames.title')}</h2>
      {worst ? (
        <>
          <p className="mt-1 text-sm text-ink">{t('session.betweenGames.review', { glyph: SEVERITY[worst.level].glyph, label: worst.label })}</p>
          <Button variant="outline" className="mt-3 w-full" onClick={() => navigate(`/review?gameId=${last.id}`)}>{t('session.betweenGames.clip', { time: clock(worst.t) })}</Button>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-low">{last ? t('session.betweenGames.none') : t('session.betweenGames.noGame')}</p>
      )}
    </section>
  )
}
