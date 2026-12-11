import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Hourglass, Pencil, Plus, Swords, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/data-state'
import { useToast } from '@/hooks/useToast'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useCollab } from '@/hooks/useCollab'
import { championDisplayName } from '@/lib/championDisplay'
import { fmtDate } from '@/lib/format'
import { opponentKeyOf } from '@/lib/analyst'
import type { Team } from '@/lib/ipc'
import {
  MAX_PLANS, MAX_THREATS, prepInputOf,
  type DraftPrep, type DraftPrepInput, type PrepEventOption, type PrepFreeList, type PrepScenario, type PrepSuggestion, type PrepSuggestionInput, type PrepSwitch,
} from '@/lib/draftPrep'
import {
  currentStep, newScenario, nextPlanId, pickTargetOf, planCondition, playStep, prepProblems, refSide, setFreeSlot, slotOfStep, slotsOf,
  stepOfSlot, stepsFor, suggestionSlot, usedChampions, withMode, withSide, withoutPlan,
} from '@/lib/draftPrepCore'
import { answersOf, synergiesOf, type DraftLibrary } from '@/lib/draftLibraryCore'
import { PoolSidebar } from '@/pages/Team/DraftTab'
import { ChampionGrid, ChampPortrait, GridControls, IconButton, SuggestionTag, TeamColumn, type RoleFilter, type SlotView } from './DraftPrepBoard'
import { useAnalystCanEdit } from './useAnalystAccess'
import { analystPanel } from './shared'

/**
 * Drafter lot 11 (SPEC_DRAFTER_11-12.md 6.8, mockups 13d, 13i, 13j): Draft Sim › Préparation, the meeting with an
 * opponent. Plans in tabs (Simulation: the 20 steps of the lot 1 sequence, « ✓ Valider » turn by turn; Draft libre: any
 * slot), « Mon côté », the opponent card with « Actif en salle », the row « Menaces de <adversaire> » with the answers and
 * synergies taken from the team library (lot 7, never written here), « Passer d'un plan à l'autre ».
 * The staff writes (Sauvegarder). A player proposes: a pick, a threat or a whole plan, shown greyed « Suggestion joueur »
 * until the staff keeps it (keep_prep_suggestion) or refuses it. Nothing here calls the draft server.
 * The screen fits its parent (`fill`) or the viewport (web), the grid scrolls inside.
 */

const NEW_ID = 'new'
type Loaded = { preps: DraftPrep[]; suggestions: PrepSuggestion[]; events: PrepEventOption[] }
type State = { kind: 'loading' } | { kind: 'error'; cause: string; missing: boolean } | ({ kind: 'ready' } & Loaded)

const errCode = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function DraftPrepSection({ groupId, team, actionsSlot, layout = 'fill', openPrepId = null }: {
  groupId: string
  /** « Ouvrir dans Préparation » (Journal): the preparation just created. */
  openPrepId?: string | null
  /** The group's roster, for « Pools de champions ». */
  team: Team | null
  /** Where « Pools de champions » and « Sauvegarder » go (the row of Draft Sim's sub-tabs). */
  actionsSlot: HTMLElement | null
  /** fill: the parent gives the height (app). viewport: the screen sizes itself to the window (web). */
  layout?: 'fill' | 'viewport'
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [, setParams] = useSearchParams()
  const canEdit = useAnalystCanEdit(groupId)
  const { groups, myUserId: myId } = useCollab()
  const group = groups.find((g) => g.id === groupId)
  const nameOf = useCallback((uid: string) => group?.members.find((m) => m.userId === uid)?.displayName ?? t('draftPrep.aPlayer'), [group, t])
  const { champions } = useAllChampions()

  const [state, setState] = useState<State>({ kind: 'loading' })
  const [library, setLibrary] = useState<DraftLibrary>({ threats: [], compositions: [] })
  const [prepId, setPrepId] = useState<string | null>(openPrepId)
  const [draft, setDraft] = useState<DraftPrepInput | null>(null)
  const [dirty, setDirty] = useState(false)
  const [planId, setPlanId] = useState<string | null>(null)
  /** A plan a player builds to propose it (never saved in draft_preps). */
  const [localPlan, setLocalPlan] = useState<PrepScenario | null>(null)
  /** The selected slot: simulation step or free slot. null in simulation = the current step. */
  const [slot, setSlot] = useState<{ list: PrepFreeList; index: number } | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<RoleFilter>('ALL')
  const [addingThreat, setAddingThreat] = useState(false)
  const [threatSel, setThreatSel] = useState<string | null>(null)
  const [answerSel, setAnswerSel] = useState<string | null>(null)
  const [poolsOpen, setPoolsOpen] = useState(false)
  const [linkOpen, setLinkOpen] = useState(false)
  const [planEdit, setPlanEdit] = useState(false)
  const [switchEdit, setSwitchEdit] = useState(false)
  const [confirm, setConfirm] = useState<null | { title: string; description?: string; label: string; run: () => void }>(null)
  const [busy, setBusy] = useState(false)

  const failed = useCallback((err: unknown) => {
    const code = errCode(err)
    const key = ['FORBIDDEN', 'LIMIT', 'CONFLICT', 'INVALID', 'NOT_AVAILABLE'].includes(code) ? code : 'generic'
    toast({ title: t('draftPrep.error.title'), description: t(`draftPrep.error.${key}`), variant: 'destructive' })
  }, [t, toast])

  const load = useCallback(async () => {
    try {
      const [preps, suggestions, events] = await Promise.all([
        window.api.draftPrepList(groupId), window.api.draftPrepSuggestions(groupId), window.api.draftPrepEvents(groupId).catch(() => [] as PrepEventOption[]),
      ])
      setState({ kind: 'ready', preps, suggestions, events })
    } catch (err) {
      const missing = errCode(err) === 'NOT_AVAILABLE'
      setState({ kind: 'error', missing, cause: t(missing ? 'draftPrep.error.NOT_AVAILABLE' : 'draftPrep.error.generic') })
    }
    // The library is lot 7's: an absent table only empties the answers.
    window.api.draftLibraryLoad?.(groupId).then(setLibrary, () => setLibrary({ threats: [], compositions: [] }))
  }, [groupId, t])
  useEffect(() => { void load() }, [load])
  useSharedDataRefresh(['team'], () => { if (!dirty) void load() }, { groupId })

  const preps = useMemo(() => (state.kind === 'ready' ? state.preps : []), [state])
  const suggestions = state.kind === 'ready' ? state.suggestions : []
  const events = state.kind === 'ready' ? state.events : []
  const saved = preps.find((p) => p.id === prepId) ?? null

  // The preparation shown: the most recently changed by default (spec 6.8), kept across reloads when not dirty.
  useEffect(() => {
    if (state.kind !== 'ready') return
    if (prepId === NEW_ID) return
    const p = preps.find((x) => x.id === prepId) ?? preps[0] ?? null
    if (!p) { setPrepId(null); setDraft(null); return }
    if (p.id !== prepId) setPrepId(p.id)
    if (!dirty) setDraft(prepInputOf(p))
  }, [state, preps, prepId, dirty])

  const scenarios = draft?.scenarios ?? []
  const prepSuggs = suggestions.filter((s) => s.prepId === prepId)
  const scenSuggs = prepSuggs.filter((s): s is Extract<PrepSuggestion, { kind: 'scenario' }> => s.kind === 'scenario')
  const suggestedPlan = scenSuggs.find((s) => `s:${s.id}` === planId) ?? null
  const plan: PrepScenario | null = localPlan && planId === `l:${localPlan.id}` ? localPlan
    : suggestedPlan ? suggestedPlan.payload.scenario
      : scenarios.find((s) => s.id === planId) ?? scenarios[0] ?? null
  useEffect(() => { if (plan && !planId) setPlanId(plan.id) }, [plan, planId])
  const planKind: 'saved' | 'local' | 'suggested' = localPlan && planId === `l:${localPlan.id}` ? 'local' : suggestedPlan ? 'suggested' : 'saved'
  const editable = planKind === 'local' || (canEdit && planKind === 'saved')

  const opponent = draft?.opponentName || t('draftPrep.opponentUnknown')
  const ourSide = plan ? refSide(plan.side) : 'blue'
  const step = plan?.mode === 'simulation' ? currentStep(plan) : 20
  const activeSlot = plan ? (slot ?? (plan.mode === 'simulation' && step < 20 ? slotOfStep(plan, step) : null)) : null
  const activeStep = plan && activeSlot && plan.mode === 'simulation' ? stepOfSlot(plan, activeSlot.list, activeSlot.index) : null

  const resetSelection = () => { setSlot(null); setHover(null); setAddingThreat(false) }
  const changeDraft = (fn: (d: DraftPrepInput) => DraftPrepInput) => { setDraft((d) => (d ? fn(d) : d)); setDirty(true) }
  const changePlan = (fn: (s: PrepScenario) => PrepScenario) => {
    if (!plan) return
    if (planKind === 'local') { setLocalPlan((p) => (p ? fn(p) : p)); return }
    if (!canEdit || planKind !== 'saved') return
    changeDraft((d) => ({ ...d, scenarios: d.scenarios.map((s) => (s.id === plan.id ? fn(s) : s)) }))
  }

  // ── Suggestions of this plan, by slot ──
  const pickSuggs = useMemo(() => {
    const m = new Map<string, Extract<PrepSuggestion, { kind: 'pick' }>>()
    if (!saved || planKind !== 'saved' || !plan) return m
    for (const s of prepSuggs) if (s.kind === 'pick') {
      const where = suggestionSlot(saved, s.payload)
      if (where && where.scenarioId === plan.id && !m.has(`${where.list}:${where.index}`)) m.set(`${where.list}:${where.index}`, s)
    }
    return m
  }, [prepSuggs, saved, plan, planKind])

  const keep = async (s: PrepSuggestion) => {
    if (dirty) { toast({ title: t('draftPrep.saveFirst') }); return }
    try { await window.api.draftPrepKeepSuggestion(s.id); if (s.kind === 'scenario') setPlanId(s.payload.scenario.id); await load() } catch (err) { failed(err) }
  }
  const drop = async (s: PrepSuggestion) => {
    try { await window.api.draftPrepDropSuggestion(s.id); if (planId === `s:${s.id}`) setPlanId(null); await load() } catch (err) { failed(err) }
  }
  const suggestionView = (s: PrepSuggestion) => ({
    label: s.createdBy === myId ? t('draftPrep.suggestion.mine') : t('draftPrep.suggestion.tag'),
    canAnswer: canEdit, canWithdraw: s.createdBy === myId,
    onKeep: () => { void keep(s) }, onRefuse: () => { void drop(s) },
  })
  const propose = async (input: PrepSuggestionInput) => {
    if (!saved) return
    try { await window.api.draftPrepSuggest(groupId, saved.id, input); toast({ title: t('draftPrep.suggestion.sent') }); await load() } catch (err) { failed(err) }
  }

  // ── Board ──
  const slots = plan ? slotsOf(plan) : null
  const used = useMemo(() => {
    const m = new Map<string, 'pick' | 'ban'>()
    if (!slots) return m
    for (const c of [...slots.our_picks, ...slots.their_picks]) if (c) m.set(c, 'pick')
    for (const c of [...slots.our_bans, ...slots.their_bans]) if (c) m.set(c, 'ban')
    return m
  }, [slots])

  const columnFor = (side: 'blue' | 'red') => {
    const team = side === ourSide ? 'our' : 'their'
    const view = (list: PrepFreeList): SlotView[] => (slots?.[list] ?? []).map((champion, index) => {
      const isActive = activeSlot?.list === list && activeSlot.index === index
      const sugg = pickSuggs.get(`${list}:${index}`)
      return {
        champion,
        hover: isActive && !champion ? hover : isActive && hover && hover !== champion ? hover : null,
        active: isActive && plan?.mode === 'simulation',
        selected: isActive && plan?.mode === 'free',
        lane: list === 'our_picks' && plan?.mode === 'free' ? plan.our_picks?.[index]?.lane ?? null : null,
        suggestion: sugg && !champion ? { ...suggestionView(sugg), champion: sugg.payload.champion } : null,
      }
    })
    return { bans: view(`${team}_bans` as PrepFreeList), picks: view(`${team}_picks` as PrepFreeList), team }
  }

  const selectSlot = (list: PrepFreeList, index: number) => { setSlot({ list, index }); setHover(null); setAddingThreat(false) }
  const clearSlot = (list: PrepFreeList, index: number) => {
    if (!plan) return
    if (plan.mode === 'simulation') { const st = stepOfSlot(plan, list, index); if (st !== null) changePlan((s) => playStep(s, st, null)) }
    else changePlan((s) => setFreeSlot(s, list, index, null))
  }

  const nextFreeSlot = (s: PrepScenario, list: PrepFreeList, from: number) => {
    const arr = slotsOf(s)[list]
    for (let i = from + 1; i < 5; i++) if (!arr[i]) return { list, index: i }
    return null
  }

  /** A champion clicked in the grid. */
  const onChampion = (key: string) => {
    if (addingThreat) { addThreat(key); return }
    if (!plan || !activeSlot) return
    if (!editable) { setHover(key); return } // a player chooses, then « Proposer »
    if (plan.mode === 'simulation') { setHover(key); return } // then « ✓ Valider »
    const next = setFreeSlot(plan, activeSlot.list, activeSlot.index, key)
    changePlan(() => next)
    setSlot(nextFreeSlot(next, activeSlot.list, activeSlot.index) ?? activeSlot)
  }

  const validate = () => {
    if (!plan || !activeSlot || !hover) return
    if (!editable) {
      const target = pickTargetOf(plan, activeSlot.list, activeSlot.index)
      if (target) void propose({ kind: 'pick', payload: { ...target, champion: hover } })
      setHover(null)
      return
    }
    if (activeStep === null) return
    changePlan((s) => playStep(s, activeStep, hover))
    setHover(null); setSlot(null)
  }

  // ── Threats ──
  const threats = useMemo(() => draft?.threats ?? [], [draft])
  const threatSuggs = prepSuggs.filter((s): s is Extract<PrepSuggestion, { kind: 'threat' }> => s.kind === 'threat')
  const addThreat = (key: string) => {
    setAddingThreat(false)
    if (threats.some((x) => x.champion === key)) return
    if (canEdit) {
      if (threats.length >= MAX_THREATS) { toast({ title: t('draftPrep.threats.full', { n: MAX_THREATS }) }); return }
      changeDraft((d) => ({ ...d, threats: [...d.threats, { champion: key, priority: 1 }] }))
    } else void propose({ kind: 'threat', payload: { champion: key, priority: 1 } })
    setThreatSel(key)
  }
  useEffect(() => { if (threatSel && !threats.some((x) => x.champion === threatSel)) setThreatSel(null) }, [threats, threatSel])
  const tall = useTallWindow()
  const shownThreat = threatSel ?? (tall ? threats.find((x) => answersOf(library, x.champion).length > 0)?.champion ?? null : null)
  const answers = shownThreat ? answersOf(library, shownThreat) : []
  const shownAnswer = answerSel && answers.some((a) => a.champion === answerSel) ? answerSel : answers.find((a) => used.get(a.champion) === 'pick')?.champion ?? null
  const synergies = shownThreat && shownAnswer ? synergiesOf(library, shownThreat, shownAnswer) : []

  // ── Plans ──
  const addPlan = () => {
    if (!draft) return
    const id = nextPlanId(scenarios)
    if (canEdit) {
      if (!id || scenarios.length >= MAX_PLANS) { toast({ title: t('draftPrep.plans.full', { n: MAX_PLANS }) }); return }
      const s = newScenario(id, t('draftPrep.plans.defaultName', { letter: id.length === 1 ? id : String(scenarios.length + 1) }), plan?.mode ?? 'simulation', plan?.side ?? 'blue')
      changeDraft((d) => ({ ...d, scenarios: [...d.scenarios, s] }))
      setPlanId(s.id); resetSelection()
    } else {
      const takenBySugg = new Set(scenSuggs.map((x) => x.payload.scenario.id))
      const free = [...'ABCDEFGH'].find((c) => !scenarios.some((s) => s.id === c) && !takenBySugg.has(c))
      if (!free) { toast({ title: t('draftPrep.plans.full', { n: MAX_PLANS }) }); return }
      const s = newScenario(free, t('draftPrep.plans.defaultName', { letter: free }), plan?.mode ?? 'simulation', plan?.side ?? 'blue')
      setLocalPlan(s); setPlanId(`l:${s.id}`); resetSelection()
    }
  }

  // ── Save ──
  const save = async () => {
    if (!draft || !canEdit) return
    const problems = prepProblems(draft)
    if (problems.length) { toast({ title: t('draftPrep.error.title'), description: t(`draftPrep.problem.${problems[0]}`), variant: 'destructive' }); return }
    setBusy(true)
    try {
      const out = prepId === NEW_ID || !saved
        ? await window.api.draftPrepCreate(groupId, draft)
        : await window.api.draftPrepUpdate(saved.id, draft, saved.updatedAt)
      setDirty(false); setPrepId(out.id); setDraft(prepInputOf(out))
      toast({ title: t('draftPrep.saved') })
      await load()
    } catch (err) {
      failed(err)
      if (errCode(err) === 'CONFLICT') { setDirty(false); await load() }
    } finally { setBusy(false) }
  }

  const newPrep = (input?: Partial<DraftPrepInput>) => {
    const s = newScenario('A', t('draftPrep.plans.defaultName', { letter: 'A' }), 'simulation', 'blue')
    setPrepId(NEW_ID)
    setDraft({ name: t('draftPrep.newName'), note: null, opponentKey: null, opponentName: null, eventId: null, active: true, threats: [], scenarios: [s], switch: null, ...input })
    setDirty(true); setPlanId('A'); setLocalPlan(null); resetSelection(); setLinkOpen(true)
  }
  const openPrep = (id: string) => {
    const go = () => { setDirty(false); setPrepId(id); setPlanId(null); setLocalPlan(null); resetSelection(); setThreatSel(null) }
    if (dirty) setConfirm({ title: t('draftPrep.discard.title'), description: t('draftPrep.discard.body'), label: t('draftPrep.discard.confirm'), run: go })
    else go()
  }
  const toggleActive = async (on: boolean) => {
    if (!canEdit || !draft) return
    if (!saved || prepId === NEW_ID) { changeDraft((d) => ({ ...d, active: on })); return }
    try { const p = await window.api.draftPrepSetActive(saved.id, on); setDraft((d) => (d ? { ...d, active: p.active } : d)); await load() } catch (err) { failed(err) }
  }

  const fillCls = layout === 'fill' ? 'min-h-0 flex-1' : 'h-[calc(100dvh-12rem)] min-h-[640px]'

  if (state.kind === 'loading') return <div className={cn('flex flex-col gap-3', fillCls)}><Skeleton className="h-14 w-full" /><Skeleton className="min-h-0 w-full flex-1" /></div>
  if (state.kind === 'error') {
    return state.missing
      ? <EmptyState icon={Hourglass} title={t('analyst.common.notDeployedTitle')} description={t('analyst.common.notDeployed')} />
      : <ErrorState title={t('draftPrep.error.title')} cause={state.cause} onRetry={() => { setState({ kind: 'loading' }); void load() }} />
  }

  const actions = (
    <div className="flex items-center gap-2">
      {canEdit && suggestions.length > 0 && (
        <span className="rounded-md border border-dashed border-hextech-text-dim px-2 py-1 text-xs text-hextech-text-bright" data-testid="prep-suggestion-count">
          {t('draftPrep.suggestion.count', { count: suggestions.length })}
        </span>
      )}
      <Button variant="outline" size="sm" onClick={() => setPoolsOpen((o) => !o)} aria-pressed={poolsOpen}>
        <span className="max-[1279px]:hidden">{t('draftPrep.pools')}</span><span className="hidden max-[1279px]:inline">{t('draftPrep.poolsShort')}</span>
      </Button>
      {canEdit && <Button size="sm" onClick={() => { void save() }} disabled={!dirty || busy}>{t('draftPrep.save')}</Button>}
      {!canEdit && localPlan && planKind === 'local' && saved && (
        <Button size="sm" onClick={() => { void propose({ kind: 'scenario', payload: { scenario: localPlan } }).then(() => { setLocalPlan(null); setPlanId(null) }) }}>{t('draftPrep.suggestion.proposePlan')}</Button>
      )}
    </div>
  )

  if (!draft) {
    return (
      <>
        {actionsSlot && createPortal(actions, actionsSlot)}
        <EmptyState icon={Swords} title={t('draftPrep.empty.title')} description={t(canEdit ? 'draftPrep.empty.staff' : 'draftPrep.empty.player')}
          action={canEdit ? { label: t('draftPrep.newPrep'), onClick: () => newPrep(), icon: Plus } : undefined} />
      </>
    )
  }

  const blue = columnFor('blue'), red = columnFor('red')
  const ourName = group?.name ?? t('draftPrep.us')
  const colProps = (side: 'blue' | 'red', c: ReturnType<typeof columnFor>) => ({
    side, title: t(`draftPrep.side.${side}`),
    subtitle: c.team === 'our' ? t('draftPrep.usNamed', { name: ourName }) : opponent,
    tag: initials(c.team === 'our' ? ourName : opponent),
    bans: c.bans, picks: c.picks, canClear: editable,
    onBan: (i: number) => selectSlot(`${c.team}_bans` as PrepFreeList, i),
    onPick: (i: number) => selectSlot(`${c.team}_picks` as PrepFreeList, i),
    onClearBan: (i: number) => clearSlot(`${c.team}_bans` as PrepFreeList, i),
    onClearPick: (i: number) => clearSlot(`${c.team}_picks` as PrepFreeList, i),
  })

  /** The opponent card with « Actif en salle »: in the toolbar, or from 1440 px in the row of the sub-tabs. */
  const linkCard = (cls: string) => (
    <div className={cn('flex min-w-0 items-center gap-3 rounded-md border border-hextech-gold/70 bg-hextech-gold/[.06] px-3 py-1.5', cls)} data-testid="prep-link-card">
      <button type="button" onClick={() => setLinkOpen(true)} className="flex min-w-0 items-center gap-2 text-left">
        <Swords aria-hidden className="h-4 w-4 shrink-0 text-hextech-gold" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-hextech-text-bright">{opponent}{preps.length > 1 ? ' ▾' : ''}</span>
          <span className="block truncate text-[11px] text-hextech-text">
            {event ? `${t(`draftPrep.eventKind.${event.kind}`, { defaultValue: event.kind })} · ${fmtDate(event.startsAt, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : t('draftPrep.noEvent')}
            {saved?.legacy ? ` · ${t('draftPrep.legacy')}` : ''}
          </span>
        </span>
      </button>
      <label className={cn('ml-auto flex shrink-0 items-center gap-1.5 text-xs font-semibold', draft.active ? 'text-emerald-400' : 'text-hextech-text-dim')}>
        <Switch checked={draft.active} disabled={!canEdit} onCheckedChange={(v) => { void toggleActive(v) }} aria-label={t('draftPrep.activeInRoom')} />
        {draft.active ? t('draftPrep.activeInRoom') : t('draftPrep.inactive')}
      </label>
    </div>
  )
  const sw = draft.switch
  const event = events.find((e) => e.id === draft.eventId) ?? null
  const stepInfo = plan?.mode === 'simulation' && activeStep !== null ? stepsFor(plan.side)[activeStep] : null
  const statusLine = plan && (
    <p className="flex min-w-0 items-center gap-3 truncate text-xs">
      {stepInfo
        ? <span className="shrink-0 font-semibold text-[#3FD8E8]">{t('draftPrep.stepOf', { n: stepInfo.step + 1 })}<span className="font-normal text-hextech-text-bright"> · {t(`draftPrep.turn.${stepInfo.kind}`, { side: t(`draftPrep.side.${stepInfo.side}`), n: stepInfo.index + 1 })}</span></span>
        : plan.mode === 'simulation' ? <span className="shrink-0 font-semibold text-emerald-400">{t('draftPrep.complete')}</span>
          : <span className="shrink-0 text-hextech-text-bright">{activeSlot ? t('draftPrep.freeSlot', { slot: t(`draftPrep.list.${activeSlot.list}`), n: activeSlot.index + 1 }) : t('draftPrep.freeHint')}</span>}
      <span className="truncate text-hextech-text-dim">
        {planKind === 'suggested' ? t('draftPrep.suggestion.planHint') : !editable ? t('draftPrep.suggestion.playerHint') : planHint(plan, sw, t)}
      </span>
    </p>
  )

  return (
    <div className={cn('relative flex flex-col gap-3', fillCls)} data-testid="draft-prep">
      {actionsSlot && createPortal(<div className="flex min-w-0 items-center gap-2">{linkCard('hidden h-9 py-0 min-[1440px]:flex')}{actions}</div>, actionsSlot)}

      {/* Plans, mode, side, link with the room */}
      <div className={cn(analystPanel, 'flex flex-wrap items-center gap-2 p-2')}>
        <div role="tablist" aria-label={t('draftPrep.plans.label')} className="flex min-w-0 flex-wrap items-center gap-1.5">
          {scenarios.map((s) => {
            const cond = planCondition(sw, s.id)
            const on = planKind === 'saved' && plan?.id === s.id
            return (
              <button key={s.id} type="button" role="tab" aria-selected={on} onClick={() => { setPlanId(s.id); resetSelection() }}
                className={cn('flex h-10 flex-col justify-center rounded-md border px-2.5 text-left xl:min-w-[88px] xl:px-3', on ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim bg-hextech-dark hover:border-hextech-text-dim')}>
                <span className="flex items-center gap-1 text-sm font-semibold text-hextech-text-bright">{s.name}
                  {on && canEdit && <span role="button" tabIndex={0} aria-label={t('draftPrep.plans.edit')} onClick={(e) => { e.stopPropagation(); setPlanEdit(true) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); setPlanEdit(true) } }} className="text-hextech-text-dim hover:text-hextech-gold"><Pencil className="h-3 w-3" /></span>}
                </span>
                {cond && <span className="text-[10px] leading-tight text-hextech-text max-[1279px]:hidden">{cond.kind === 'case' ? t('draftPrep.plans.ifPicked', { champion: cond.champions.map(championDisplayName).join(', ') }) : t('draftPrep.plans.otherwise')}</span>}
              </button>
            )
          })}
          {scenSuggs.map((s) => (
            <button key={s.id} type="button" role="tab" aria-selected={planId === `s:${s.id}`} onClick={() => { setPlanId(`s:${s.id}`); resetSelection() }}
              className={cn('flex h-10 flex-col justify-center rounded-md border border-dashed px-3 text-left opacity-80', planId === `s:${s.id}` ? 'border-hextech-gold' : 'border-hextech-text-dim')}>
              <span className="text-sm font-semibold text-hextech-text">{s.payload.scenario.name}</span>
              <span className="text-[10px] leading-tight text-hextech-text-dim">{t('draftPrep.suggestion.planBy', { name: nameOf(s.createdBy) })}</span>
            </button>
          ))}
          {localPlan && (
            <button type="button" role="tab" aria-selected={planKind === 'local'} onClick={() => { setPlanId(`l:${localPlan.id}`); resetSelection() }}
              className={cn('flex h-10 flex-col justify-center rounded-md border border-dashed px-3 text-left', planKind === 'local' ? 'border-hextech-gold' : 'border-hextech-text-dim')}>
              <span className="text-sm font-semibold text-hextech-text-bright">{localPlan.name}</span>
              <span className="text-[10px] leading-tight text-hextech-text-dim">{t('draftPrep.suggestion.draftPlan')}</span>
            </button>
          )}
          {(canEdit || (!localPlan && saved)) && <IconButton label={t(canEdit ? 'draftPrep.plans.add' : 'draftPrep.suggestion.newPlan')} onClick={addPlan} className="h-10 w-10"><Plus className="h-4 w-4" /></IconButton>}
        </div>

        {plan && (
          <div className="flex items-center gap-2">
            <Seg label={t('draftPrep.mode.label')} value={plan.mode} disabled={!editable} onChange={(m) => { changePlan((s) => withMode(s, m)); resetSelection() }}
              options={[{ id: 'simulation', label: <>▶ {t('draftPrep.mode.simulation')}</> }, { id: 'free', label: <>✎ {t('draftPrep.mode.free')}</> }]} activeCls="border-[#3FD8E8]/60 bg-[#3FD8E8]/10 text-[#3FD8E8]" />
            <span className="text-xs text-hextech-text max-[1279px]:hidden">{t('draftPrep.mySide')}</span>
            <Seg label={t('draftPrep.mySide')} value={ourSide} disabled={!editable} onChange={(v) => { changePlan((s) => withSide(s, v)); resetSelection() }}
              options={[{ id: 'blue', label: t('draftPrep.side.blueShort') }, { id: 'red', label: t('draftPrep.side.redShort') }]} activeCls="border-[#77B7FE]/60 bg-[#77B7FE]/15 text-[#77B7FE]" />
          </div>
        )}

        {linkCard('ml-auto max-[1279px]:ml-0 max-[1279px]:w-full min-[1440px]:hidden')}
      </div>

      {/* Passer d'un plan à l'autre (13i) */}
      {(sw || (canEdit && scenarios.length > 1)) && (
        <div className={cn(analystPanel, 'flex items-center gap-3 border-l-2 border-l-hextech-gold px-3 py-2')} data-testid="prep-switch">
          <span className="shrink-0 text-sm font-semibold text-hextech-text-bright">{t('draftPrep.switch.title')}</span>
          {sw ? (
            <>
              <span className="shrink-0 text-xs text-hextech-text max-[1279px]:hidden">{t('draftPrep.switch.at', { n: sw.at.index, opponent })}</span>
              <span className="flex min-w-0 items-center gap-1.5">
                {sw.cases.map((c) => (
                  <span key={c.champion} className="flex shrink-0 items-center gap-1.5 rounded-md border border-hextech-border-dim bg-hextech-dark px-1.5 py-1 text-xs">
                    <ChampPortrait championKey={c.champion} className="h-6 w-6" /><ArrowRight aria-hidden className="h-3 w-3 text-hextech-text-dim" />
                    <span className="font-semibold text-hextech-gold">{scenarios.find((s) => s.id === c.scenario_id)?.name ?? '?'}</span>
                  </span>
                ))}
                {sw.otherwise && (
                  <span className="flex shrink-0 items-center gap-1.5 rounded-md border border-hextech-border-dim bg-hextech-dark px-2 py-1 text-xs">
                    {t('draftPrep.switch.other')} <ArrowRight aria-hidden className="h-3 w-3 text-hextech-text-dim" />
                    <span className="font-semibold text-hextech-gold">{scenarios.find((s) => s.id === sw.otherwise)?.name ?? '?'}</span>
                  </span>
                )}
              </span>
            </>
          ) : <span className="text-xs text-hextech-text-dim">{t('draftPrep.switch.none')}</span>}
          <span className="ml-auto min-w-0 truncate pl-2 text-right text-xs text-hextech-text max-[1599px]:hidden">{t('draftPrep.switch.hint')}</span>
          {canEdit && <Button variant="outline" size="sm" className="ml-auto shrink-0 min-[1600px]:ml-0" onClick={() => setSwitchEdit(true)}>{t(sw ? 'draftPrep.switch.edit' : 'draftPrep.switch.add')}</Button>}
        </div>
      )}

      {/* Board */}
      <div className="grid min-h-0 flex-1 grid-cols-[clamp(190px,19vw,300px)_minmax(0,1fr)_clamp(190px,19vw,300px)] gap-3">
        <TeamColumn {...colProps('blue', blue)} />
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          <GridControls query={query} onQuery={setQuery} role={role} onRole={setRole}
            action={plan && (plan.mode === 'simulation' || !editable) && !addingThreat ? (
              <Button className="ml-auto h-9 shrink-0 gap-1.5 px-4" disabled={!hover || !activeSlot} onClick={validate} data-testid="prep-validate">
                <Check className="h-4 w-4" />{editable ? t('draftPrep.validate') : t('draftPrep.suggestion.propose')}
              </Button>
            ) : addingThreat ? <span className="ml-auto shrink-0 text-xs text-hextech-gold">{t('draftPrep.threats.pickOne')}</span> : null} />
          {statusLine}
          {planKind === 'suggested' && suggestedPlan && (
            <div className="flex items-center gap-2 rounded-md border border-dashed border-hextech-text-dim px-2 py-1 text-xs text-hextech-text">
              {t('draftPrep.suggestion.planBy', { name: nameOf(suggestedPlan.createdBy) })}
              <SuggestionTag {...suggestionView(suggestedPlan)} />
            </div>
          )}

          {/* Menaces de <adversaire> */}
          <div className="flex min-w-0 items-center gap-2 rounded-md border border-hextech-border-dim border-l-2 border-l-[#FE9790] bg-hextech-dark px-2.5 py-1.5" data-testid="prep-threats">
            <span className="shrink-0 text-sm font-semibold text-hextech-text-bright">{t('draftPrep.threats.title', { opponent })}</span>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
              {threats.map((th) => (
                <span key={th.champion} className="group relative shrink-0">
                  <button type="button" onClick={() => { setThreatSel(th.champion); setAnswerSel(null) }} title={championDisplayName(th.champion)} aria-pressed={shownThreat === th.champion}
                    className={cn('block rounded-md border-2 p-0.5', shownThreat === th.champion ? 'border-hextech-gold' : 'border-transparent hover:border-hextech-border-dim')}>
                    <ChampPortrait championKey={th.champion} className="h-9 w-9" />
                  </button>
                  {canEdit && <button type="button" aria-label={t('draftPrep.threats.remove', { champion: championDisplayName(th.champion) })} onClick={() => changeDraft((d) => ({ ...d, threats: d.threats.filter((x) => x.champion !== th.champion) }))}
                    className="absolute -right-1 -top-1 hidden rounded-full bg-hextech-black p-0.5 text-hextech-text hover:text-hextech-red group-hover:block group-focus-within:block"><X className="h-3 w-3" /></button>}
                </span>
              ))}
              {threatSuggs.map((s) => (
                <span key={s.id} className="flex shrink-0 items-center gap-1 rounded-md border border-dashed border-hextech-text-dim p-0.5" title={t('draftPrep.suggestion.tag')}>
                  <ChampPortrait championKey={s.payload.champion} className="h-8 w-8" dim />
                  {canEdit && <button type="button" aria-label={t('draftPrep.suggestion.keep')} onClick={() => { void keep(s) }} className="rounded-sm p-0.5 text-emerald-400 hover:bg-emerald-500/10"><Check className="h-3.5 w-3.5" /></button>}
                  {(canEdit || s.createdBy === myId) && <button type="button" aria-label={t(canEdit ? 'draftPrep.suggestion.refuse' : 'draftPrep.suggestion.withdraw')} onClick={() => { void drop(s) }} className="rounded-sm p-0.5 text-hextech-text hover:text-hextech-red"><X className="h-3.5 w-3.5" /></button>}
                </span>
              ))}
              {saved || canEdit ? (
                <IconButton label={t(canEdit ? 'draftPrep.threats.add' : 'draftPrep.suggestion.threat')} onClick={() => { setAddingThreat((a) => !a); setHover(null) }}
                  className={cn('h-9 w-9', addingThreat && 'border-hextech-gold text-hextech-gold')}><Plus className="h-4 w-4" /></IconButton>
              ) : null}
              {threats.length === 0 && threatSuggs.length === 0 && <span className="truncate text-xs text-hextech-text-dim">{t('draftPrep.threats.empty')}</span>}
            </div>
          </div>

          {/* Réponses et synergies, reprises de la bibliothèque (jamais écrites ici) */}
          {shownThreat && (
            <div className="grid min-w-0 grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2 max-[1279px]:grid-cols-1" data-testid="prep-answers">
              <div className="min-w-0 rounded-md border border-hextech-border-dim border-t-2 border-t-emerald-500/70 bg-hextech-dark px-2.5 py-1.5">
                <p className="mb-1 truncate text-[11px] font-bold uppercase tracking-wide text-hextech-text-bright">{t('draftPrep.answers.title', { champion: championDisplayName(shownThreat) })}</p>
                {answers.length ? (
                  <div className="flex min-w-0 gap-1.5 overflow-x-auto">
                    {answers.map((a) => (
                      <button key={a.champion} type="button" onClick={() => setAnswerSel(a.champion)} aria-pressed={shownAnswer === a.champion}
                        className={cn('flex shrink-0 items-center gap-1.5 rounded-md border px-1.5 py-1 text-left', shownAnswer === a.champion ? 'border-hextech-gold' : 'border-hextech-border-dim hover:border-hextech-text-dim')}>
                        <ChampPortrait championKey={a.champion} className="h-7 w-7" />
                        <span><span className="block text-xs font-semibold text-hextech-text-bright">{championDisplayName(a.champion)}</span>
                          <span className="block text-[10px] text-hextech-text-dim">{t(`draftPrep.answers.kind.${a.kind}`, { defaultValue: a.kind })}</span></span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-xs text-hextech-text-dim">{t('draftPrep.answers.none')}
                    <button type="button" className="text-hextech-gold underline-offset-2 hover:underline" onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); n.set('draftView', 'answers'); return n })}>{t('draftPrep.answers.open')}</button>
                  </p>
                )}
              </div>
              <div className="min-w-0 rounded-md border border-hextech-border-dim border-t-2 border-t-violet-400/70 bg-hextech-dark px-2.5 py-1.5 max-[1279px]:hidden">
                <p className="mb-1 truncate text-[11px] font-bold uppercase tracking-wide text-hextech-text-bright">{t('draftPrep.synergies.title')}</p>
                {synergies.length ? (
                  <div className="flex min-w-0 gap-1.5 overflow-x-auto">
                    {synergies.map((s) => <span key={s.champion} className="flex shrink-0 items-center gap-1.5 rounded-md border border-hextech-border-dim px-1.5 py-1 text-xs text-hextech-text-bright"><ChampPortrait championKey={s.champion} className="h-7 w-7" />{championDisplayName(s.champion)}</span>)}
                  </div>
                ) : <p className="text-xs text-hextech-text">{shownAnswer ? t('draftPrep.synergies.none') : answers.length ? t('draftPrep.synergies.after', { champion: championDisplayName(answers[0].champion) }) : t('draftPrep.synergies.empty')}</p>}
              </div>
            </div>
          )}

          <ChampionGrid champions={champions} query={query} role={role} used={used} selected={hover} onPick={onChampion} />
        </div>
        <TeamColumn {...colProps('red', red)} />
      </div>

      {poolsOpen && (
        <div className="absolute bottom-0 right-0 top-0 z-30 w-[min(380px,90%)] overflow-hidden rounded-lg border border-hextech-border-dim bg-hextech-black shadow-2xl" data-testid="prep-pools">
          <PoolSidebar onClose={() => setPoolsOpen(false)} poolTeam={team} poolView="mine" onSwitch={() => {}} hasOpponent={false} myTeamName={team?.name} usedChampions={usedChampions(plan)} />
        </div>
      )}

      <LinkDialog open={linkOpen} onOpenChange={setLinkOpen} canEdit={canEdit} preps={preps} currentId={prepId} draft={draft} events={events} dirty={dirty}
        onOpen={(id) => { setLinkOpen(false); openPrep(id) }}
        onNew={() => { setLinkOpen(false); newPrep() }}
        onChange={(patch) => changeDraft((d) => ({ ...d, ...patch }))}
        onDelete={saved ? () => setConfirm({ title: t('draftPrep.delete.title'), description: t('draftPrep.delete.body', { name: saved.name }), label: t('draftPrep.delete.confirm'), run: () => {
          window.api.draftPrepDelete(saved.id).then(() => { setLinkOpen(false); setDirty(false); setPrepId(null); return load() }, failed)
        } }) : undefined} />

      {plan && planKind === 'saved' && (
        <PlanDialog open={planEdit} onOpenChange={setPlanEdit} plan={plan} canDelete={scenarios.length > 1}
          onSave={(name, note) => { changePlan((s) => ({ ...s, name, note: note || null })); setPlanEdit(false) }}
          onDelete={() => { changeDraft((d) => withoutPlan(d, plan.id)); setPlanId(null); setPlanEdit(false) }} />
      )}
      <SwitchDialog open={switchEdit} onOpenChange={setSwitchEdit} value={sw} scenarios={scenarios} opponent={opponent}
        onSave={(v) => { changeDraft((d) => ({ ...d, switch: v })); setSwitchEdit(false) }} />
      <ConfirmDialog open={!!confirm} onOpenChange={(o) => { if (!o) setConfirm(null) }} title={confirm?.title ?? ''} description={confirm?.description}
        confirmLabel={confirm?.label} onConfirm={() => { confirm?.run(); setConfirm(null) }} />
    </div>
  )
}

/** « Ascend Esport » → AE, « Karmine Academy » → KA. */
const initials = (name: string): string => {
  const words = name.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w))
  const s = words.length > 1 ? words.slice(0, 2).map((w) => w.replace(/[^A-Za-z0-9]/g, '')[0] ?? '').join('') : (words[0] ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 2)
  return s.toUpperCase() || '?'
}

/** The answers open by themselves from 860 px of height (13d), below only when the threat is clicked. */
function useTallWindow(): boolean {
  const q = '(min-height: 860px)'
  const [tall, setTall] = useState(() => typeof window === 'undefined' || window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q); const on = () => setTall(m.matches)
    m.addEventListener('change', on); return () => m.removeEventListener('change', on)
  }, [])
  return tall
}

function planHint(plan: PrepScenario, sw: PrepSwitch | null, t: (k: string, o?: Record<string, unknown>) => string): string {
  const cond = planCondition(sw, plan.id)
  if (cond?.kind === 'case') return t('draftPrep.plans.followedWhen', { name: plan.name, champion: cond.champions.map(championDisplayName).join(', ') })
  if (cond?.kind === 'otherwise') return t('draftPrep.plans.followedOtherwise', { name: plan.name })
  return plan.note ?? ''
}

function Seg<T extends string>({ label, value, options, onChange, disabled, activeCls }: {
  label: string; value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; disabled?: boolean; activeCls: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-md border border-hextech-border-dim bg-hextech-dark p-0.5">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={disabled && value !== o.id} onClick={() => onChange(o.id)}
          className={cn('h-8 whitespace-nowrap rounded-[5px] border border-transparent px-2 text-sm font-semibold xl:px-3', value === o.id ? activeCls : 'text-hextech-text hover:text-hextech-text-bright', disabled && value !== o.id && 'opacity-50')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** The list of preparations and the link with the room (opponent, event, name). */
function LinkDialog({ open, onOpenChange, canEdit, preps, currentId, draft, events, onOpen, onNew, onChange, onDelete, dirty }: {
  open: boolean; onOpenChange: (o: boolean) => void; canEdit: boolean; preps: DraftPrep[]; currentId: string | null; draft: DraftPrepInput
  events: PrepEventOption[]; onOpen: (id: string) => void; onNew: () => void; onChange: (patch: Partial<DraftPrepInput>) => void; onDelete?: () => void; dirty: boolean
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{t('draftPrep.link.title')}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-hextech-text-dim">{t('draftPrep.link.list')}</p>
            <ul className="max-h-72 space-y-1 overflow-y-auto pr-1">
              {preps.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => onOpen(p.id)} className={cn('flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm', p.id === currentId ? 'border-hextech-gold' : 'border-hextech-border-dim hover:border-hextech-text-dim')}>
                    <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-hextech-text-bright">{p.name}</span>
                      <span className="block truncate text-[11px] text-hextech-text-dim">{p.opponentName ?? t('draftPrep.opponentUnknown')} · {fmtDate(p.updatedAt)}{p.legacy ? ` · ${t('draftPrep.legacy')}` : ''}</span></span>
                    <span className={cn('shrink-0 text-[11px] font-semibold', p.active ? 'text-emerald-400' : 'text-hextech-text-dim')}>{p.active ? t('draftPrep.activeShort') : t('draftPrep.inactive')}</span>
                  </button>
                </li>
              ))}
            </ul>
            {canEdit && <Button variant="outline" size="sm" className="gap-1.5" onClick={onNew}><Plus className="h-3.5 w-3.5" />{t('draftPrep.newPrep')}</Button>}
          </div>
          <div className="min-w-0 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-hextech-text-dim">{t('draftPrep.link.current')}{dirty ? ` · ${t('draftPrep.unsaved')}` : ''}</p>
            <label className="block space-y-1 text-xs text-hextech-text">{t('draftPrep.link.name')}
              <Input value={draft.name} maxLength={80} disabled={!canEdit} onChange={(e) => onChange({ name: e.target.value })} />
            </label>
            <label className="block space-y-1 text-xs text-hextech-text">{t('draftPrep.link.opponent')}
              <Input value={draft.opponentName ?? ''} maxLength={80} disabled={!canEdit} placeholder={t('draftPrep.link.opponentHint')}
                onChange={(e) => { const v = e.target.value; onChange({ opponentName: v || null, opponentKey: v.trim() ? opponentKeyOf(v).slice(0, 80) : null }) }} />
            </label>
            <label className="block space-y-1 text-xs text-hextech-text">{t('draftPrep.link.event')}
              <select value={draft.eventId ?? ''} disabled={!canEdit}
                onChange={(e) => {
                  const ev = events.find((x) => x.id === e.target.value) ?? null
                  onChange({ eventId: ev?.id ?? null, ...(ev?.opponentName && !draft.opponentName ? { opponentName: ev.opponentName, opponentKey: opponentKeyOf(ev.opponentName).slice(0, 80) } : {}) })
                }}
                className="h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-dark px-2 text-sm text-hextech-text-bright">
                <option value="">{t('draftPrep.noEvent')}</option>
                {events.map((ev) => <option key={ev.id} value={ev.id}>{fmtDate(ev.startsAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {ev.opponentName ?? ev.title}</option>)}
              </select>
            </label>
            <p className="text-[11px] leading-snug text-hextech-text-dim">{t('draftPrep.link.rule')}</p>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {canEdit && onDelete ? <Button variant="ghost" size="sm" className="gap-1.5 text-hextech-red" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />{t('draftPrep.delete.button')}</Button> : <span />}
          <Button size="sm" onClick={() => onOpenChange(false)}>{t('draftPrep.link.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PlanDialog({ open, onOpenChange, plan, canDelete, onSave, onDelete }: {
  open: boolean; onOpenChange: (o: boolean) => void; plan: PrepScenario; canDelete: boolean; onSave: (name: string, note: string) => void; onDelete: () => void
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(plan.name)
  const [note, setNote] = useState(plan.note ?? '')
  useEffect(() => { if (open) { setName(plan.name); setNote(plan.note ?? '') } }, [open, plan])
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{t('draftPrep.plans.edit')}</DialogTitle></DialogHeader>
        <label className="block space-y-1 text-xs text-hextech-text">{t('draftPrep.plans.name')}<Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block space-y-1 text-xs text-hextech-text">{t('draftPrep.plans.note')}<Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /></label>
        <DialogFooter className="gap-2 sm:justify-between">
          {canDelete ? <Button variant="ghost" size="sm" className="gap-1.5 text-hextech-red" onClick={onDelete}><Trash2 className="h-3.5 w-3.5" />{t('draftPrep.plans.delete')}</Button> : <span />}
          <Button size="sm" disabled={!name.trim()} onClick={() => onSave(name.trim(), note.trim())}>{t('draftPrep.link.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** « Passer d'un plan à l'autre »: their pick N, champion → plan, otherwise → plan. */
function SwitchDialog({ open, onOpenChange, value, scenarios, opponent, onSave }: {
  open: boolean; onOpenChange: (o: boolean) => void; value: PrepSwitch | null; scenarios: PrepScenario[]; opponent: string; onSave: (v: PrepSwitch | null) => void
}) {
  const { t } = useTranslation()
  const { champions } = useAllChampions()
  const [index, setIndex] = useState(2)
  const [cases, setCases] = useState<{ champion: string; scenario_id: string }[]>([])
  const [otherwise, setOtherwise] = useState<string>('')
  const [text, setText] = useState('')
  useEffect(() => {
    if (!open) return
    setIndex(value?.at.index ?? 2); setCases(value?.cases ?? []); setOtherwise(value?.otherwise ?? ''); setText('')
  }, [open, value])
  const keyOf = (s: string) => champions.find((c) => c.name.toLowerCase() === s.trim().toLowerCase() || c.key.toLowerCase() === s.trim().toLowerCase())?.key ?? null
  const add = () => {
    const key = keyOf(text)
    if (!key || cases.some((c) => c.champion === key) || cases.length >= 8 || !scenarios[0]) return
    setCases([...cases, { champion: key, scenario_id: scenarios[0].id }]); setText('')
  }
  const ok = cases.length > 0
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{t('draftPrep.switch.title')}</DialogTitle></DialogHeader>
        <label className="flex items-center gap-2 text-sm text-hextech-text">{t('draftPrep.switch.atLabel', { opponent })}
          <select value={index} onChange={(e) => setIndex(Number(e.target.value))} className="h-8 rounded-md border border-hextech-border-dim bg-hextech-dark px-2 text-sm text-hextech-text-bright">
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{t('draftPrep.switch.pickN', { n })}</option>)}
          </select>
        </label>
        <ul className="space-y-1.5">
          {cases.map((c, i) => (
            <li key={c.champion} className="flex items-center gap-2">
              <ChampPortrait championKey={c.champion} className="h-7 w-7" /><span className="w-28 truncate text-sm text-hextech-text-bright">{championDisplayName(c.champion)}</span>
              <ArrowRight aria-hidden className="h-3.5 w-3.5 text-hextech-text-dim" />
              <select value={c.scenario_id} onChange={(e) => setCases(cases.map((x, j) => (j === i ? { ...x, scenario_id: e.target.value } : x)))} className="h-8 flex-1 rounded-md border border-hextech-border-dim bg-hextech-dark px-2 text-sm text-hextech-text-bright">
                {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button type="button" aria-label={t('draftPrep.clearSlot')} onClick={() => setCases(cases.filter((_, j) => j !== i))} className="p-1 text-hextech-text-dim hover:text-hextech-red"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <Input list="prep-switch-champs" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} placeholder={t('draftPrep.switch.championHint')} />
          <datalist id="prep-switch-champs">{champions.map((c) => <option key={c.key} value={c.name} />)}</datalist>
          <Button variant="outline" size="sm" onClick={add} disabled={!keyOf(text)}>{t('draftPrep.switch.addCase')}</Button>
        </div>
        <label className="flex items-center gap-2 text-sm text-hextech-text">{t('draftPrep.switch.other')} <ArrowRight aria-hidden className="h-3.5 w-3.5" />
          <select value={otherwise} onChange={(e) => setOtherwise(e.target.value)} className="h-8 flex-1 rounded-md border border-hextech-border-dim bg-hextech-dark px-2 text-sm text-hextech-text-bright">
            <option value="">{t('draftPrep.switch.keep')}</option>
            {scenarios.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <p className="text-[11px] text-hextech-text-dim">{t('draftPrep.switch.hint')}</p>
        <DialogFooter className="gap-2 sm:justify-between">
          {value ? <Button variant="ghost" size="sm" className="text-hextech-red" onClick={() => onSave(null)}>{t('draftPrep.switch.remove')}</Button> : <span />}
          <Button size="sm" disabled={!ok} onClick={() => onSave({ at: { team: 'them', kind: 'pick', index }, cases, otherwise: otherwise || null })}>{t('draftPrep.link.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
