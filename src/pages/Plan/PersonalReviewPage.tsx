import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, Check, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ChoiceRail, GamePanel, PipScale, Stepper, ToggleChip } from '@/components/ui/game-controls'
import { DatePickerChip, isoDay } from '@/components/ui/date-picker'
import { useToast } from '@/hooks/useToast'
import { PersonalReviewHelp } from '@/components/PersonalReview/PersonalReviewHelp'
import { LpSummary } from '@/components/PersonalReview/LpSummary'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { FUNDAMENTALS } from '@/lib/constants/fundamentals'
import { FUNDAMENTALS_FR } from '@/lib/constants/fundamentals.fr'
import { cn } from '@/lib/utils'
import { fmtDate } from '@/lib/format'
import {
  assessTargets, autoSessionGoals, canFinish, emptyContent, familyIndex, prefillAssessment, isEngineMeasured, labelIndex, newReviewItemId, nuanceHints, planDeadline, planPhase,
  REVIEW_LIMITS, REVIEW_STEPS, retroLines, stepIssues, suggestFundamentals, toggleRetroLine, workPoints,
  type FactGroup, type FocusItem, type FocusJudge, type FundamentalSuggestion, type GameFact, type PersonalReviewContent,
  type PersonalReviewContext, type PersonalReviewRow, type PlanItem, type RetroSignal, type Retrospective, type ReviewStep,
} from '@/lib/personalReviewCore'
import { tagLabel } from '@/components/MicroReview/text'
import type { TFunction } from 'i18next'

const FAMILY_OF = familyIndex(FUNDAMENTALS)
const LABELS = labelIndex(FUNDAMENTALS_FR, FUNDAMENTALS)

function starter(): PersonalReviewContent {
  const c = emptyContent()
  c.groups = [{ id: newReviewItemId('g'), title: '', facts: [{ id: newReviewItemId('f'), text: '', fundamentalIds: [] }] }]
  return c
}

/**
 * What « Où en es-tu ? » adds when fewer than 3 fundamentals are linked: the ones the engine read in the facts (best
 * match first), then the weakest of the last assessment.
 */
function assessFill(groups: FactGroup[], previous: Record<string, number>): string[] {
  const read = groups.flatMap((g) => g.facts.filter((f) => f.text.trim()).flatMap((f) =>
    suggestFundamentals(f.text, { heading: g.title, familyOf: FAMILY_OF, labels: LABELS, assessment: previous })))
    .sort((a, b) => b.score - a.score).map((x) => x.fundamentalId)
  const weakest = Object.entries(previous).sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([id]) => id)
  return [...new Set([...read, ...weakest])]
}

const hasText = (c: PersonalReviewContent) =>
  !!(c.retrospective.wentWell || c.retrospective.costMe || c.retrospective.outsideControl) || c.groups.some((g) => g.title || g.facts.some((f) => f.text))

/**
 * « Faire mon propre bilan » (Mon plan, 10/12/2026): the player's own periodic review, in five steps (Rétrospection,
 * Faits de jeu, Points à travailler, Focus, Plan). The page fits the window at 1024 / 1440 / 1920: the step scrolls in its
 * panel, the step rail and Précédent / Suivant always stay on screen. A draft is saved at every step change.
 */
export function PersonalReviewPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { id: routeId } = useParams()
  const api = window.api
  const [content, setContent] = useState<PersonalReviewContent | null>(null)
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [status, setStatus] = useState<'draft' | 'done'>('draft')
  const [meta, setMeta] = useState<{ completedAt: string | null; createdAt: string | null; lpDelta: number | null; lpFrom: 'review' | 'season' | null }>({ completedAt: null, createdAt: null, lpDelta: null, lpFrom: null })
  const [ctx, setCtx] = useState<PersonalReviewContext | null>(null)
  const [previousReview, setPreviousReview] = useState<PersonalReviewRow | null>(null)
  const [step, setStep] = useState<ReviewStep>('retro')
  const [busy, setBusy] = useState(false)
  // What the stats suggest for each fundamental (coach:suggested-scores), to pre-fill « Où en es-tu ? ».
  const [suggested, setSuggested] = useState<Record<string, number>>({})
  useEffect(() => {
    let alive = true
    window.api.coachSuggestedScores?.().then((rows) => { if (alive) setSuggested(Object.fromEntries((rows ?? []).map((r) => [r.fundamentalId, r.score]))) }).catch(() => {})
    return () => { alive = false }
  }, [])
  const dirty = useRef(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const rows = (await api.personalReviewList?.().catch(() => [])) ?? []
      const row = routeId ? rows.find((r) => r.id === routeId) : rows.find((r) => r.status === 'draft')
      if (!alive) return
      // The last finished review before this one (by completion date), compared step by step in the side column.
      const before = rows.filter((r) => r.status === 'done' && r.id !== row?.id && r.completedAt && (!row?.completedAt || r.completedAt < row.completedAt))
      setPreviousReview(before.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))[0] ?? null)
      if (row) {
        setContent({ ...emptyContent(), ...row.content, groups: row.content.groups.length ? row.content.groups : starter().groups })
        setReviewId(row.id)
        setStatus(row.status)
        setMeta({ completedAt: row.completedAt, createdAt: row.createdAt, lpDelta: row.lpDelta, lpFrom: row.lpFrom })
      } else setContent(starter())
      const c = await api.personalReviewContext?.(row?.status === 'done' ? row.id : null).catch(() => null)
      if (alive) setCtx(c ?? null)
    })()
    return () => { alive = false }
  }, [api, routeId])

  const update = useCallback((fn: (c: PersonalReviewContent) => PersonalReviewContent) => {
    dirty.current = true
    setContent((c) => (c ? fn(c) : c))
  }, [])

  const save = useCallback(async (finish = false): Promise<boolean> => {
    if (!content || !api.personalReviewSave) return false
    if (!finish && !dirty.current) return true
    if (!finish && status === 'done' && !canFinish(content)) return true
    if (!finish && !reviewId && !hasText(content)) return true
    setBusy(true)
    try {
      const row = await api.personalReviewSave({ id: reviewId, content, finish })
      dirty.current = false
      setReviewId(row.id)
      setStatus(row.status)
      setMeta({ completedAt: row.completedAt, createdAt: row.createdAt, lpDelta: row.lpDelta, lpFrom: row.lpFrom })
      return true
    } catch {
      toast({ title: t('personalReview.saveError'), variant: 'destructive' })
      return false
    } finally {
      setBusy(false)
    }
  }, [api, content, reviewId, status, t, toast])

  const go = (next: ReviewStep) => {
    void save()
    // « Où en es-tu ? » opens pre-filled (stats, else the last assessment); the player confirms or changes each score.
    if (next === 'assess' && content) {
      const targets = assessTargets(content.groups, assessFill(content.groups, ctx?.assessment ?? {}), content.assessment)
      const filled = prefillAssessment(targets, content.assessment, suggested, ctx?.assessment ?? {})
      if (Object.keys(filled).some((k) => content.assessment[k] !== filled[k])) update((c) => ({ ...c, assessment: { ...filled } }))
    }
    setStep(next)
  }
  const finish = async () => {
    if (await save(true)) {
      toast({ title: t(status === 'done' ? 'personalReview.savedTitle' : 'personalReview.finishedTitle'), description: t('personalReview.finishedDesc') })
      navigate('/plan?tab=review')
    }
  }

  if (!content) return null
  const index = REVIEW_STEPS.indexOf(step)
  // « Où en es-tu ? »: a card still « À noter » (Ascend added it to reach 3) asks for its score first.
  const shown = step === 'assess' ? assessTargets(content.groups, assessFill(content.groups, ctx?.assessment ?? {}), content.assessment) : []
  const issues = shown.some((id) => typeof content.assessment[id] !== 'number') ? ['notAssessed'] : stepIssues(step, content)
  const done = canFinish(content)

  return (
    <div className="animate-fade-in flex h-full min-h-0 flex-col" data-testid="personal-review">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Button variant="ghost" size="icon" onClick={() => { void save(); navigate('/plan?tab=review') }} aria-label={t('personalReview.back')} title={t('personalReview.back')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="t-page">{t('personalReview.title')}</h1>
        <PersonalReviewHelp />
        <span className={cn('rounded border px-2 py-0.5 text-[11px] font-semibold', status === 'done' ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule text-ink-low')}>
          {status === 'done' && meta.completedAt ? t('personalReview.doneOn', { date: fmtDate(Date.parse(meta.completedAt)) }) : t('personalReview.draft')}
        </span>
        <p className="ml-auto hidden text-[13px] text-ink-low lg:block">{t('personalReview.autosave')}</p>
      </div>

      <ol className="mt-2 flex shrink-0 gap-1" aria-label={t('personalReview.stepsLabel')}>
        {REVIEW_STEPS.map((s, i) => {
          const ok = stepIssues(s, content).length === 0
          return (
            <li key={s} className={cn('min-w-0 flex-1', s === step && 'max-xl:flex-[4]')}>
              <button type="button" onClick={() => go(s)} aria-current={s === step ? 'step' : undefined} title={t(`personalReview.steps.${s}.title`)}
                className={cn('flex w-full items-center gap-2 border-b-2 px-2 py-2 text-left text-sm transition-colors',
                  s === step ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule text-ink-low hover:text-ink')}>
                <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[11px] font-bold tabular-nums',
                  ok ? 'border-brand bg-brand text-brand-on' : 'border-rule')} aria-hidden>
                  {ok ? <Check className="h-3 w-3" strokeWidth={3} /> : i + 1}
                </span>
                <span className={cn('min-w-0 truncate font-medium leading-tight', s !== step && 'max-xl:sr-only')}>{t(`personalReview.steps.${s}.title`)}</span>
              </button>
            </li>
          )
        })}
      </ol>

      <div className="mt-3 flex min-h-0 flex-1 gap-3">
      <div className="relative min-h-0 min-w-0 flex-1">
        <div className="absolute inset-0 flex flex-col overflow-y-auto overscroll-contain pr-1" data-testid={`personal-review-step-${step}`}>
          <p className="mb-3 max-w-3xl shrink-0 text-[13px] leading-snug text-ink-low">{t(`personalReview.steps.${step}.intro`)}</p>
          {step === 'retro' && <RetroStep value={content.retrospective} ctx={ctx} frozen={status === 'done' ? meta : null} previous={previousReview} onChange={(r) => update((c) => ({ ...c, retrospective: r }))} />}
          {step === 'facts' && <FactsStep groups={content.groups} ctx={ctx} frozen={status === 'done' ? meta : null} retro={content.retrospective} onChange={(groups) => update((c) => ({ ...c, groups }))} />}
          {step === 'points' && <PointsStep content={content} assessment={ctx?.assessment ?? {}} onChange={(groups) => update((c) => ({ ...c, groups }))} />}
          {step === 'assess' && <AssessStep content={content} fill={assessFill(content.groups, ctx?.assessment ?? {})} previous={ctx?.assessment ?? {}} suggested={suggested} onChange={(assessment) => update((c) => ({ ...c, assessment }))} />}
          {step === 'focus' && <FocusStep content={content} assessment={ctx?.assessment ?? {}} onChange={(focus) => update((c) => ({ ...c, focus }))} />}
          {step === 'plan' && <PlanStep content={content} onChange={(plan) => update((c) => ({ ...c, plan }))} />}
        </div>
      </div>
      <StepCompanion step={step} previous={previousReview} content={content} />
      </div>

      <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2 border-t border-rule pt-3">
        {issues.length > 0 && <p className="text-[13px] text-ink-low" role="status">{t(`personalReview.issues.${issues[0]}`)}</p>}
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={index === 0 || busy} onClick={() => go(REVIEW_STEPS[index - 1])}>{t('personalReview.prev')}</Button>
          {index < REVIEW_STEPS.length - 1
            ? <Button disabled={busy || (step === 'assess' && issues.length > 0)} onClick={() => go(REVIEW_STEPS[index + 1])}>{t('personalReview.next')}</Button>
            : <Button disabled={busy || !done} onClick={() => { void finish() }} title={done ? undefined : t('personalReview.finishBlocked')}>
              <Check className="mr-1.5 h-4 w-4" />{t(status === 'done' ? 'personalReview.save' : 'personalReview.finish')}
            </Button>}
        </div>
      </div>
    </div>
  )
}

// ───────────────────────────────────────────────────────── shared bits ──

function useFundamentalIndex() {
  const cats = useLocalizedFundamentals()
  return useMemo(() => {
    const byId = new Map<string, { label: string; family: string; kpis: Array<{ id: string; label: string; description: string }> }>()
    for (const c of cats) for (const f of c.fundamentals) {
      byId.set(f.id, { label: f.label, family: c.label, kpis: [...f.kpis, ...(f.subcategories ?? []).flatMap((s) => s.kpis)] })
    }
    return { cats, byId, label: (id: string) => byId.get(id)?.label ?? id, kpiLabel: (fid: string | null, kid: string) => {
      const k = fid ? byId.get(fid)?.kpis.find((x) => x.id === kid) : [...byId.values()].flatMap((x) => x.kpis).find((x) => x.id === kid)
      return k?.label ?? kid
    } }
  }, [cats])
}

const panel = 'panel-surface rounded-lg border border-rule p-4'

// ──────────────────────────────────────────────────────── 1. Rétrospection ──

function RetroStep({ value, ctx, frozen, previous, onChange }: {
  value: Retrospective
  ctx: PersonalReviewContext | null
  previous: PersonalReviewRow | null
  frozen: { lpDelta: number | null; lpFrom: 'review' | 'season' | null; completedAt: string | null } | null
  onChange: (r: Retrospective) => void
}) {
  const { t } = useTranslation()
  const hints = nuanceHints(value).filter((h) => h !== 'onlyOutside')
  const signals = ctx?.signals ?? []
  // DECISIONS 11/12: chips read from the games, a short field for the player's own words, no « ne dépendait pas de moi ».
  const field = (key: 'wentWell' | 'costMe') => {
    const mine = signals.filter((s) => s.side === key)
    const lines = retroLines(value[key])
    return (
      <section className="flex min-w-0 flex-col gap-2" aria-label={t(`personalReview.retro.${key}`)} data-testid={`retro-${key}`}>
        <div>
          <h2 className={cn('text-[13px] font-semibold', key === 'wentWell' ? 'text-win' : 'text-fatale')}>{t(`personalReview.retro.${key}`)}</h2>
          <p className="text-xs text-ink-low">{t(`personalReview.retro.${key}Hint`)}</p>
        </div>
        {mine.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 text-[11px] text-ink-low"><Sparkles className="h-3 w-3" aria-hidden />{t('personalReview.retro.suggested')}</span>
            {mine.map((s) => {
              const text = signalText(t, s)
              return (
                <ToggleChip key={`${s.key}-${s.tag?.slug ?? ''}`} pressed={lines.includes(text)} data-testid="retro-chip"
                  onPressedChange={() => onChange({ ...value, [key]: toggleRetroLine(value[key], text).slice(0, REVIEW_LIMITS.retroText) })}>
                  {text}
                </ToggleChip>
              )
            })}
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className="text-[11px] uppercase tracking-wide text-ink-low">{t('personalReview.retro.ownWords')}</span>
          <Textarea value={value[key]} maxLength={REVIEW_LIMITS.retroText} rows={2} className="min-h-0 resize-none [field-sizing:content] max-h-48"
            placeholder={t(`personalReview.retro.${key}Placeholder`)} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
        </label>
      </section>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <LpSummary ctx={ctx} frozen={frozen} className="shrink-0" row />
      <div className="grid gap-3 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className={cn(panel, 'flex flex-col gap-4')}>
          <div className="grid gap-4 lg:grid-cols-2">
            {field('wentWell')}
            {field('costMe')}
          </div>
          {signals.length === 0 && <p className="text-xs text-ink-low">{t('personalReview.retro.noSignals')}</p>}
          {hints.length > 0 && (
            <ul className="space-y-1" aria-live="polite">
              {hints.map((h) => <li key={h} className="text-[13px] text-ink">• {t(`personalReview.retro.hints.${h}`)}</li>)}
            </ul>
          )}
          {/* Under 1600 px (no side column): what the previous review answered, to compare (StepCompanion above). */}
          {previous && (['wentWell', 'costMe'] as const).some((k) => previous.content.retrospective[k].trim()) && (
            <div className="border-t border-rule pt-3 min-[1600px]:hidden" data-testid="retro-previous">
              <p className="mb-2 text-[11px] uppercase tracking-wide text-ink-low">{previous.completedAt ? t('personalReview.companion.previousTitle', { date: fmtDate(Date.parse(previous.completedAt)) }) : t('personalReview.companion.previousNone')}</p>
              <div className="grid gap-4 lg:grid-cols-2">
                {(['wentWell', 'costMe'] as const).map((k) => (
                  <ul key={k} className="space-y-1 text-[13px] text-ink">
                    {retroLines(previous.content.retrospective[k]).slice(0, 5).map((l, i) => <li key={i} className="flex gap-2"><span className={cn('font-bold', k === 'wentWell' ? 'text-win' : 'text-fatale')} aria-hidden>{k === 'wentWell' ? '+' : '−'}</span><span className="min-w-0">{l}</span></li>)}
                  </ul>
                ))}
              </div>
            </div>
          )}
        </div>
        <ReviewPreview ctx={ctx} frozen={frozen} retro={value} />
      </div>
    </div>
  )
}

/** The sentence of a Rétrospection chip, in the player's language (a mistake chip names its tag). */
function signalText(t: TFunction, s: RetroSignal): string {
  return t(`personalReview.retro.signal.${s.key}`, { ...s.params, tag: s.tag ? tagLabel(t, s.tag.slug, s.tag.label) : '' })
}

/**
 * Revue UX (DECISIONS 11/12, « aperçu en direct »): the review card as it will read in Mon plan › Mon bilan, filled while
 * the player ticks chips or types, on the Rétrospection and Faits de jeu steps.
 */
function ReviewPreview({ ctx, frozen, retro, groups }: {
  ctx: PersonalReviewContext | null
  frozen: { lpDelta: number | null } | null
  retro: Retrospective
  groups?: FactGroup[]
}) {
  const { t } = useTranslation()
  const delta = frozen?.lpDelta ?? ctx?.lp.delta ?? null
  const won = retroLines(retro.wentWell)
  const cost = retroLines(retro.costMe)
  const facts = (groups ?? []).filter((g) => g.facts.some((f) => f.text.trim()))
  const empty = won.length === 0 && cost.length === 0 && facts.length === 0
  const list = (title: string, lines: string[], tone: string, mark: string) => lines.length > 0 && (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wide text-ink-low">{title}</p>
      <ul className="space-y-1 text-[13px] text-ink">{lines.map((l, i) => <li key={i} className="flex gap-2"><span className={cn('font-bold', tone)} aria-hidden>{mark}</span><span className="min-w-0">{l}</span></li>)}</ul>
    </div>
  )
  return (
    <aside className="panel-surface self-start rounded-lg border border-[color-mix(in_oklab,var(--series-gold)_50%,var(--rule))] p-4" aria-label={t('personalReview.preview.title')} data-testid="review-preview">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--series-gold)]">{t('personalReview.preview.title')}</p>
      <p className={cn('mt-1 font-display text-3xl font-extrabold tabular-nums', (delta ?? 0) > 0 ? 'text-win' : (delta ?? 0) < 0 ? 'text-fatale' : 'text-ink-hi')}>
        {delta == null ? '—' : `${delta > 0 ? '+' : ''}${delta} LP`}
      </p>
      {ctx?.current && <p className="text-xs text-ink-low">{t(`team.lft.tiers.${ctx.current.tier}`)}{ctx.current.division ? ` ${ctx.current.division}` : ''} · {ctx.current.lp} LP</p>}
      <div className="mt-3 space-y-3">
        {empty && <p className="text-[13px] text-ink-low">{t('personalReview.preview.empty')}</p>}
        {list(t('personalReview.preview.wentWell'), won, 'text-win', '+')}
        {list(t('personalReview.preview.costMe'), cost, 'text-fatale', '−')}
        {facts.map((g) => list(g.title || t('personalReview.preview.facts'), g.facts.map((f) => f.text.trim()).filter(Boolean), 'text-ink-low', '–'))}
      </div>
      <p className="mt-3 border-t border-rule pt-2 text-[11px] text-ink-low">{t('personalReview.preview.hint')}</p>
    </aside>
  )
}

// ───────────────────────────────────────────────────────── 2. Faits de jeu ──

function FactsStep({ groups, onChange, ctx, frozen, retro }: {
  groups: FactGroup[]
  onChange: (g: FactGroup[]) => void
  ctx: PersonalReviewContext | null
  frozen: { lpDelta: number | null } | null
  retro: Retrospective
}) {
  const { t } = useTranslation()
  const setGroup = (id: string, fn: (g: FactGroup) => FactGroup) => onChange(groups.map((g) => (g.id === id ? fn(g) : g)))
  // DECISIONS 11/12 (« même principe pour Faits de jeu »): what the games show, one click puts it in the first free line.
  const written = new Set(groups.flatMap((g) => g.facts.map((f) => f.text.trim())))
  const spotted = (ctx?.signals ?? []).map((s) => signalText(t, s)).filter((text) => !written.has(text))
  const addSpotted = (text: string) => {
    const target = groups.find((g) => g.facts.some((f) => !f.text.trim())) ?? groups.find((g) => g.facts.length < REVIEW_LIMITS.factsPerGroup)
    if (!target) return
    const empty = target.facts.find((f) => !f.text.trim())
    setGroup(target.id, (x) => ({
      ...x,
      facts: empty ? x.facts.map((f) => (f.id === empty.id ? { ...f, text } : f)) : [...x.facts, { id: newReviewItemId('f'), text, fundamentalIds: [] }],
    }))
  }
  return (
    <div className="grid gap-3 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-3">
        {spotted.length > 0 && (
          <div className={cn(panel, 'flex flex-wrap items-center gap-1.5 py-3')} data-testid="facts-spotted">
            <span className="flex items-center gap-1 text-[11px] text-ink-low"><Sparkles className="h-3 w-3" aria-hidden />{t('personalReview.facts.suggested')}</span>
            {spotted.map((text) => <ToggleChip key={text} pressed={false} onPressedChange={() => addSpotted(text)}><Plus className="mr-1 h-3 w-3" aria-hidden />{text}</ToggleChip>)}
          </div>
        )}
        <FactGroups groups={groups} onChange={onChange} setGroup={setGroup} />
      </div>
      <ReviewPreview ctx={ctx} frozen={frozen} retro={retro} groups={groups} />
    </div>
  )
}

function FactGroups({ groups, onChange, setGroup }: { groups: FactGroup[]; onChange: (g: FactGroup[]) => void; setGroup: (id: string, fn: (g: FactGroup) => FactGroup) => void }) {
  const { t } = useTranslation()
  const addFact = (g: FactGroup, focusNext = true) => {
    if (g.facts.length >= REVIEW_LIMITS.factsPerGroup) return
    const fact: GameFact = { id: newReviewItemId('f'), text: '', fundamentalIds: [] }
    setGroup(g.id, (x) => ({ ...x, facts: [...x.facts, fact] }))
    if (focusNext) requestAnimationFrame(() => document.getElementById(`fact-${fact.id}`)?.focus())
  }
  return (
    <div className="grid content-start gap-3 [&>*]:min-w-0 2xl:grid-cols-2">
      {groups.map((g, gi) => (
        <section key={g.id} className={cn(panel, 'flex flex-col gap-2')} aria-label={g.title || t('personalReview.facts.groupN', { n: gi + 1 })}>
          <div className="flex items-center gap-2">
            <Input value={g.title} maxLength={REVIEW_LIMITS.groupTitle} className="font-semibold uppercase tracking-wide"
              placeholder={t(gi === 0 ? 'personalReview.facts.groupPlaceholder1' : 'personalReview.facts.groupPlaceholder2')}
              aria-label={t('personalReview.facts.groupTitle')} onChange={(e) => setGroup(g.id, (x) => ({ ...x, title: e.target.value }))} />
            <Button variant="ghost" size="icon" aria-label={t('personalReview.facts.removeGroup')} title={t('personalReview.facts.removeGroup')}
              onClick={() => onChange(groups.filter((x) => x.id !== g.id))} disabled={groups.length <= 1}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
          <ul className="space-y-1.5">
            {g.facts.map((f, fi) => (
              <li key={f.id} className="flex items-center gap-2">
                <span className="text-ink-low" aria-hidden>–</span>
                <Input id={`fact-${f.id}`} value={f.text} maxLength={REVIEW_LIMITS.factText}
                  placeholder={fi === 0 ? t(gi === 0 ? 'personalReview.facts.factPlaceholder1' : 'personalReview.facts.factPlaceholder2') : ''}
                  aria-label={t('personalReview.facts.factN', { n: fi + 1 })}
                  onChange={(e) => setGroup(g.id, (x) => ({ ...x, facts: x.facts.map((y) => (y.id === f.id ? { ...y, text: e.target.value } : y)) }))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addFact(g) } }} />
                <Button variant="ghost" size="icon" aria-label={t('personalReview.facts.removeFact')} title={t('personalReview.facts.removeFact')}
                  onClick={() => setGroup(g.id, (x) => ({ ...x, facts: x.facts.filter((y) => y.id !== f.id) }))} disabled={g.facts.length <= 1}>
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" className="self-start" onClick={() => addFact(g)} disabled={g.facts.length >= REVIEW_LIMITS.factsPerGroup}>
            <Plus className="mr-1 h-3.5 w-3.5" />{t('personalReview.facts.addFact')}
          </Button>
        </section>
      ))}
      {groups.length < REVIEW_LIMITS.groups && (
        <button type="button" onClick={() => onChange([...groups, { id: newReviewItemId('g'), title: '', facts: [{ id: newReviewItemId('f'), text: '', fundamentalIds: [] }] }])}
          className="flex min-h-24 items-center justify-center gap-2 rounded-lg border border-dashed border-rule text-sm text-ink-low hover:border-[var(--series-gold)] hover:text-ink-hi">
          <Plus className="h-4 w-4" />{t('personalReview.facts.addGroup')}
        </button>
      )}
    </div>
  )
}

// ──────────────────────────────────────────────────── 3. Points à travailler ──

function useSuggestions(assessment: Record<string, number>) {
  return useCallback((fact: GameFact, group: FactGroup): FundamentalSuggestion[] =>
    suggestFundamentals(fact.text, { heading: group.title, familyOf: FAMILY_OF, labels: LABELS, assessment }), [assessment])
}

function PointsStep({ content, assessment, onChange }: { content: PersonalReviewContent; assessment: Record<string, number>; onChange: (g: FactGroup[]) => void }) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const suggestionsOf = useSuggestions(assessment)
  const [picking, setPicking] = useState<string | null>(null)
  const toggle = (factId: string, fid: string) => onChange(content.groups.map((g) => ({
    ...g,
    facts: g.facts.map((f) => (f.id !== factId ? f : {
      ...f,
      fundamentalIds: f.fundamentalIds.includes(fid) ? f.fundamentalIds.filter((x) => x !== fid) : [...f.fundamentalIds, fid].slice(0, REVIEW_LIMITS.linksPerFact),
    })),
  })))
  const points = workPoints(content.groups, suggestionsOf)
  const facts = content.groups.flatMap((g) => g.facts.filter((f) => f.text.trim()).map((f) => ({ f, g })))
  return (
    <div className="grid gap-3 [&>*]:min-w-0 xl:grid-cols-[1fr_minmax(18rem,24rem)] min-[1600px]:flex-1">
      <div className="flex flex-col gap-3 min-[1600px]:[&>*:last-child]:flex-1">
        {facts.length === 0 && <p className={cn(panel, 'text-sm text-ink-low')}>{t('personalReview.points.noFacts')}</p>}
        {content.groups.filter((g) => g.facts.some((f) => f.text.trim())).map((g) => (
          <section key={g.id} className={cn(panel, 'space-y-3')}>
            {g.title && <h2 className="t-section uppercase">{g.title}</h2>}
            {g.facts.filter((f) => f.text.trim()).map((f) => {
              const sugg = suggestionsOf(f, g)
              const extra = f.fundamentalIds.filter((id) => !sugg.some((s) => s.fundamentalId === id))
              return (
                <div key={f.id} className="space-y-1.5 border-t border-rule pt-2 first:border-t-0 first:pt-0" data-testid="review-fact">
                  <p className="text-sm text-ink-hi">{f.text}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {sugg.length > 0 && <span className="flex items-center gap-1 text-[11px] text-ink-low"><Sparkles className="h-3 w-3" aria-hidden />{t('personalReview.points.suggested')}</span>}
                    {sugg.map((s) => (
                      <ToggleChip key={s.fundamentalId} pressed={f.fundamentalIds.includes(s.fundamentalId)} onPressedChange={() => toggle(f.id, s.fundamentalId)}
                        title={t('personalReview.points.because', { cues: s.cues.join(', ') })}>
                        {idx.label(s.fundamentalId)}
                        {typeof assessment[s.fundamentalId] === 'number' && <span className="ml-1 text-[11px] text-ink-low tabular-nums">{assessment[s.fundamentalId]}/10</span>}
                      </ToggleChip>
                    ))}
                    {extra.map((fid) => (
                      <ToggleChip key={fid} pressed onPressedChange={() => toggle(f.id, fid)}>{idx.label(fid)}</ToggleChip>
                    ))}
                    <Button variant="ghost" size="sm" aria-expanded={picking === f.id} onClick={() => setPicking(picking === f.id ? null : f.id)}>
                      <Plus className="mr-1 h-3.5 w-3.5" />{t('personalReview.points.other')}
                    </Button>
                  </div>
                  {sugg.length === 0 && <p className="text-xs text-ink-low">{t('personalReview.points.noSuggestion')}</p>}
                  {picking === f.id && <FundamentalPicker selected={f.fundamentalIds} onToggle={(fid) => toggle(f.id, fid)} onClose={() => setPicking(null)} />}
                </div>
              )
            })}
          </section>
        ))}
      </div>
      <GamePanel title={t('personalReview.points.summaryTitle')} className="self-start xl:sticky xl:top-0 min-[1600px]:static min-[1600px]:self-stretch">
        {points.length === 0
          ? <p className="text-sm text-ink-low">{t('personalReview.points.summaryEmpty')}</p>
          : (
            <ol className="space-y-2">
              {points.map((p) => (
                <li key={p.fundamentalId} className="text-sm">
                  <p className="flex items-baseline justify-between gap-2"><span className="font-semibold text-ink-hi">{idx.label(p.fundamentalId)}</span>
                    <span className="shrink-0 text-xs text-ink-low tabular-nums">{t('personalReview.points.facts', { count: p.factIds.length })}</span></p>
                  {p.kpiIds.length > 0 && <p className="text-xs text-ink-low">{p.kpiIds.slice(0, 3).map((k) => idx.kpiLabel(p.fundamentalId, k)).join(' · ')}</p>}
                </li>
              ))}
            </ol>
          )}
      </GamePanel>
    </div>
  )
}

/** Every fundamental of the personal assessment, by family, to link a fact the engine did not read. */
function FundamentalPicker({ selected, onToggle, onClose }: { selected: string[]; onToggle: (id: string) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const { cats } = useFundamentalIndex()
  return (
    <div className="rounded-md border border-rule bg-raised p-3" role="group" aria-label={t('personalReview.points.pickerLabel')}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-ink-hi">{t('personalReview.points.pickerLabel')}</p>
        <Button variant="ghost" size="sm" onClick={onClose}>{t('common.close')}</Button>
      </div>
      <div className="grid gap-2 lg:grid-cols-2">
        {cats.map((c) => (
          <div key={c.id}>
            <p className="mb-1 text-[11px] uppercase tracking-wide text-ink-low">{c.label}</p>
            <div className="flex flex-wrap gap-1">
              {c.fundamentals.map((f) => <ToggleChip key={f.id} pressed={selected.includes(f.id)} onPressedChange={() => onToggle(f.id)}>{f.label}</ToggleChip>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ───────────────────────────────────────────────────────── 4. Où en es-tu ? ──

function AssessStep({ content, fill, previous, suggested, onChange }: {
  content: PersonalReviewContent
  fill: string[]
  previous: Record<string, number>
  suggested: Record<string, number>
  onChange: (a: Record<string, number>) => void
}) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const targets = assessTargets(content.groups, fill, content.assessment)
  const factsOf = (fid: string) => content.groups.flatMap((g) => g.facts.filter((f) => f.text.trim() && f.fundamentalIds.includes(fid)))
  if (targets.length === 0) return <p className={cn(panel, 'text-sm text-ink-low')}>{t('personalReview.assess.noTargets')}</p>
  return (
    <div className="grid gap-3 [&>*]:min-w-0 lg:grid-cols-2 min-[1600px]:grid-cols-3 min-[1600px]:flex-1 min-[1600px]:auto-rows-fr" data-testid="review-assess">
      {targets.map((fid) => (
        <GamePanel key={fid} title={idx.label(fid)} data-testid="review-assess-card"
          aside={typeof content.assessment[fid] === 'number'
            ? <span className="text-[11px] text-ink-low">{idx.byId.get(fid)?.family}</span>
            : <span className="rounded border border-[var(--series-gold)] px-1.5 text-[11px] font-semibold text-ink-hi">{t('personalReview.assess.toScore')}</span>}>
          <PipScale label={t('personalReview.assess.score')} value={content.assessment[fid] ?? 0} min={1} max={10}
            lowLabel={t('personalReview.assess.low')} highLabel={t('personalReview.assess.high')}
            onChange={(v) => onChange({ ...content.assessment, [fid]: v })} />
          <p className="mt-2 text-xs text-ink-low tabular-nums">
            {[
              typeof previous[fid] === 'number' ? t('personalReview.assess.previous', { score: previous[fid] }) : t('personalReview.assess.neverScored'),
              typeof suggested[fid] === 'number' ? t('personalReview.assess.stats', { score: suggested[fid] }) : null,
            ].filter(Boolean).join(' · ')}
          </p>
          {/* Why this fundamental: the facts linked to it, or why Ascend added it (3 at least). */}
          <div className="mt-3 border-t border-rule pt-2">
            {factsOf(fid).length > 0
              ? (
                <>
                  <p className="mb-1 text-[11px] uppercase tracking-wide text-ink-low">{t('personalReview.assess.linkedFacts')}</p>
                  <ul className="space-y-0.5 text-[13px] text-ink">{factsOf(fid).slice(0, 4).map((f) => <li key={f.id} className="line-clamp-2">– {f.text}</li>)}</ul>
                </>
              )
              : <p className="text-[13px] text-ink-low">{t('personalReview.assess.added')}</p>}
          </div>
          {(idx.byId.get(fid)?.kpis.length ?? 0) > 0 && (
            <div className="mt-3 border-t border-rule pt-2">
              <p className="mb-1 text-[11px] uppercase tracking-wide text-ink-low">{t('personalReview.assess.thinkOf')}</p>
              <ul className="space-y-0.5 text-[13px] text-ink">
                {idx.byId.get(fid)!.kpis.slice(0, 6).map((k) => <li key={k.id} title={k.description}>· {k.label}</li>)}
              </ul>
            </div>
          )}
        </GamePanel>
      ))}
    </div>
  )
}

// ──────────────────────────────────────────────────────────────── 5. Focus ──

function FocusStep({ content, assessment, onChange }: { content: PersonalReviewContent; assessment: Record<string, number>; onChange: (f: FocusItem[]) => void }) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const suggestionsOf = useSuggestions(assessment)
  const points = workPoints(content.groups, suggestionsOf)
  const focus = content.focus
  const [freeText, setFreeText] = useState('')
  const [freeFundamental, setFreeFundamental] = useState<string>('none')
  const [freeJudge, setFreeJudge] = useState<'self' | 'coach'>('self')
  const toggleKpi = (fid: string, kid: string) => {
    const existing = focus.find((f) => f.fundamentalId === fid && f.kpiId === kid)
    if (existing) onChange(focus.filter((f) => f !== existing))
    else if (focus.length < REVIEW_LIMITS.focus) onChange([...focus, { id: newReviewItemId('k'), fundamentalId: fid, kpiId: kid, text: null, judge: isEngineMeasured(fid) ? 'ascend' : 'self' }])
  }
  const addFree = () => {
    const text = freeText.trim()
    if (!text || focus.length >= REVIEW_LIMITS.focus) return
    onChange([...focus, { id: newReviewItemId('k'), fundamentalId: freeFundamental === 'none' ? null : freeFundamental, kpiId: null, text, judge: freeJudge }])
    setFreeText('')
  }
  const judgeOptions = (fid: string | null, free: boolean) => [
    ...(!free && isEngineMeasured(fid) ? [{ id: 'ascend' as const, label: t('personalReview.focus.judge.ascend') }] : []),
    { id: 'self' as const, label: t('personalReview.focus.judge.self') },
    { id: 'coach' as const, label: t('personalReview.focus.judge.coach') },
  ]
  const fundamentals = [...new Set([...points.map((p) => p.fundamentalId), ...focus.map((f) => f.fundamentalId).filter((x): x is string => !!x)])]
  return (
    <div className="grid gap-3 [&>*]:min-w-0 xl:min-h-0 xl:flex-1 xl:grid-cols-2" data-testid="review-focus">
      <div className="flex flex-col gap-3 xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain xl:pr-1 min-[1600px]:[&>*:last-child]:flex-1">
        {fundamentals.length === 0 && <p className={cn(panel, 'text-sm text-ink-low')}>{t('personalReview.focus.noPoints')}</p>}
        {fundamentals.map((fid) => {
          const suggested = points.find((p) => p.fundamentalId === fid)?.kpiIds ?? []
          const kpis = idx.byId.get(fid)?.kpis ?? []
          const ordered = [...kpis].sort((a, b) => Number(suggested.includes(b.id)) - Number(suggested.includes(a.id)))
          return (
            <GamePanel key={fid} title={idx.label(fid)} aside={isEngineMeasured(fid) ? <span className="text-[11px] text-ink-low">{t('personalReview.focus.measured')}</span> : undefined}>
              <div className="flex flex-wrap gap-1.5 min-[1600px]:flex-col min-[1600px]:flex-nowrap min-[1600px]:gap-2">
                {ordered.map((k) => (
                  <div key={k.id} className="contents min-[1600px]:flex min-[1600px]:items-baseline min-[1600px]:gap-3">
                    <ToggleChip className="shrink-0" pressed={focus.some((f) => f.fundamentalId === fid && f.kpiId === k.id)} onPressedChange={() => toggleKpi(fid, k.id)} title={k.description}>
                      {suggested.includes(k.id) && <Sparkles className="mr-1 h-3 w-3 text-[var(--series-gold)]" aria-label={t('personalReview.points.suggested')} />}
                      {k.label}
                    </ToggleChip>
                    {k.description && <span className="hidden min-w-0 text-xs text-ink-low min-[1600px]:block">{k.description}</span>}
                  </div>
                ))}
              </div>
            </GamePanel>
          )
        })}
      </div>
      <div className="flex flex-col gap-3 max-xl:order-first xl:min-h-0 xl:overflow-y-auto xl:overscroll-contain xl:pr-1 min-[1600px]:[&>*:last-child]:flex-1">
      <GamePanel title={t('personalReview.focus.listTitle', { count: focus.length, max: REVIEW_LIMITS.focus })} className="shrink-0">
        {focus.length === 0
          ? <p className="text-sm text-ink-low">{t('personalReview.focus.listEmpty')}</p>
          : (
            <ul className="space-y-2.5" data-testid="review-focus-list">
              {focus.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center gap-2 border-t border-rule pt-2 first:border-t-0 first:pt-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink-hi">{f.kpiId ? idx.kpiLabel(f.fundamentalId, f.kpiId) : f.text}</p>
                    <p className="text-xs text-ink-low">{f.fundamentalId ? idx.label(f.fundamentalId) : t('personalReview.focus.noFundamental')}{!f.kpiId && ` · ${t('personalReview.focus.unmeasured')}`}</p>
                  </div>
                  <ChoiceRail size="sm" label={t('personalReview.focus.judgeLabel')} value={f.judge}
                    onChange={(j: FocusJudge) => onChange(focus.map((x) => (x.id === f.id ? { ...x, judge: j } : x)))} options={judgeOptions(f.fundamentalId, !f.kpiId)} />
                  <Button variant="ghost" size="icon" aria-label={t('personalReview.focus.remove')} title={t('personalReview.focus.remove')} onClick={() => onChange(focus.filter((x) => x.id !== f.id))}>
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
      </GamePanel>
        <GamePanel title={t('personalReview.focus.freeTitle')} className="shrink-0">
          <p className="mb-2 text-xs text-ink-low">{t('personalReview.focus.freeHint')}</p>
          <div className="space-y-2">
            <Input value={freeText} maxLength={REVIEW_LIMITS.focusText} placeholder={t('personalReview.focus.freePlaceholder')} aria-label={t('personalReview.focus.freeTitle')}
              onChange={(e) => setFreeText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addFree() } }} />
            {fundamentals.length > 0 && (
              // One fundamental or none, as chips that wrap (a rail of every linked fundamental overflowed at 1024 px).
              <div role="group" aria-label={t('personalReview.focus.freeFundamental')} className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-ink-low">{t('personalReview.focus.freeFundamental')}</span>
                {fundamentals.map((fid) => (
                  <ToggleChip key={fid} pressed={freeFundamental === fid} onPressedChange={(on) => setFreeFundamental(on ? fid : 'none')}>{idx.label(fid)}</ToggleChip>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <ChoiceRail size="sm" label={t('personalReview.focus.judgeLabel')} value={freeJudge} onChange={setFreeJudge} options={judgeOptions(null, true) as Array<{ id: 'self' | 'coach'; label: string }>} />
              <Button size="sm" className="ml-auto" disabled={!freeText.trim() || focus.length >= REVIEW_LIMITS.focus} onClick={addFree}><Plus className="mr-1 h-3.5 w-3.5" />{t('personalReview.focus.add')}</Button>
            </div>
          </div>
          {/* Examples of non-measurable KPIs: a click puts the text in the field (audit 10/12: the card was empty at 1920). */}
          <div className="mt-3 border-t border-rule pt-2">
            <p className="mb-1.5 text-[11px] uppercase tracking-wide text-ink-low">{t('personalReview.focus.examplesTitle')}</p>
            <ul className="flex flex-wrap gap-1.5 min-[1600px]:flex-col min-[1600px]:gap-1">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <li key={n}>
                  <button type="button" onClick={() => setFreeText(t(`personalReview.focus.example${n}`))}
                    className="rounded border border-rule px-2 py-1 text-left text-[13px] text-ink transition-colors hover:border-[var(--series-gold)] hover:text-ink-hi">
                    {t(`personalReview.focus.example${n}`)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </GamePanel>
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────── 6. Plan ──

function PlanStep({ content, onChange }: { content: PersonalReviewContent; onChange: (p: PlanItem[]) => void }) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const plan = content.plan
  const today = isoDay(new Date())
  const fundamentals = [...new Set(content.focus.map((f) => f.fundamentalId).filter((x): x is string => !!x))]
  const free = content.focus.filter((f) => !f.kpiId)
  const set = (id: string, patch: Partial<PlanItem>) => onChange(plan.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const toggle = (fid: string) => {
    const existing = plan.find((p) => p.fundamentalId === fid)
    if (existing) { onChange(plan.filter((p) => p !== existing)); return }
    if (plan.length >= REVIEW_LIMITS.plan) return
    const kpiIds = content.focus.filter((f) => f.fundamentalId === fid && f.kpiId).map((f) => f.kpiId!)
    const focusIds = free.filter((f) => f.fundamentalId === fid).map((f) => f.id)
    // The next item starts when the latest one ends (one thing at a time), the first one today.
    const last = [...plan].sort((a, b) => planDeadline(b.startOn, b.weeks).localeCompare(planDeadline(a.startOn, a.weeks)))[0]
    const start = last?.startOn ? nextDay(planDeadline(last.startOn, last.weeks)) : today
    onChange([...plan, { id: newReviewItemId('p'), fundamentalId: fid, kpiIds, focusIds, startOn: start, weeks: 2, note: '' }])
  }
  const ordered = [...plan].sort((a, b) => a.startOn.localeCompare(b.startOn))
  return (
    <div className="grid gap-3 [&>*]:min-w-0 xl:grid-cols-[minmax(0,1fr)_22rem] min-[1600px]:grid-cols-1">
    <div className="flex flex-col gap-3">
      <GamePanel title={t('personalReview.plan.pickTitle')} className="shrink-0">
        {fundamentals.length === 0
          ? <p className="text-sm text-ink-low">{t('personalReview.plan.noFocus')}</p>
          : <div className="flex flex-wrap gap-1.5">{fundamentals.map((fid) => <ToggleChip key={fid} pressed={plan.some((p) => p.fundamentalId === fid)} onPressedChange={() => toggle(fid)}>{idx.label(fid)}</ToggleChip>)}</div>}
        <p className="mt-3 text-xs text-ink-low">{t('personalReview.plan.pickHint')}</p>
      </GamePanel>
      <div className="flex flex-col gap-3">
        {ordered.length === 0 && <p className={cn(panel, 'text-sm text-ink-low')}>{t('personalReview.plan.empty')}</p>}
        {ordered.map((p, i) => {
          const kpis = content.focus.filter((f) => f.fundamentalId === p.fundamentalId && f.kpiId)
          // A free KPI shows under its own fundamental, or under every item when it has none.
          const mine = free.filter((f) => !f.fundamentalId || f.fundamentalId === p.fundamentalId)
          const deadline = planDeadline(p.startOn, p.weeks)
          return (
            <GamePanel key={p.id} className="flex flex-col" title={`${i + 1}. ${idx.label(p.fundamentalId)}`}
              aside={deadline ? <span className="text-xs text-ink-low tabular-nums">{t('personalReview.plan.deadline', { date: fmtDate(Date.parse(`${deadline}T12:00:00`)) })}</span> : undefined}>
              <div className="grid gap-3 lg:grid-cols-[1fr_auto]">
                <div className="flex flex-col gap-2">
                  <p className="text-xs font-semibold text-ink-hi">{t('personalReview.plan.kpis')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {kpis.length === 0 && mine.length === 0 && <span className="text-xs text-ink-low">{t('personalReview.plan.noKpi')}</span>}
                    {kpis.map((f) => (
                      <ToggleChip key={f.id} pressed={p.kpiIds.includes(f.kpiId!)}
                        onPressedChange={(on) => set(p.id, { kpiIds: on ? [...p.kpiIds, f.kpiId!] : p.kpiIds.filter((k) => k !== f.kpiId) })}>
                        {idx.kpiLabel(f.fundamentalId, f.kpiId!)}
                      </ToggleChip>
                    ))}
                    {mine.map((f) => (
                      <ToggleChip key={f.id} pressed={p.focusIds.includes(f.id)}
                        onPressedChange={(on) => set(p.id, { focusIds: on ? [...p.focusIds, f.id] : p.focusIds.filter((k) => k !== f.id) })}>
                        {f.text} <span className="ml-1 text-[11px] text-ink-low">({t(`personalReview.focus.judge.${f.judge}`)})</span>
                      </ToggleChip>
                    ))}
                  </div>
                  <Textarea value={p.note} maxLength={REVIEW_LIMITS.planNote} rows={1} className="min-h-0 resize-none [field-sizing:content] max-h-40" placeholder={t('personalReview.plan.notePlaceholder')} aria-label={t('personalReview.plan.note')}
                    onChange={(e) => set(p.id, { note: e.target.value })} />
                </div>
                <div className="flex flex-wrap items-end gap-3 lg:flex-col lg:items-start">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-ink-hi">{t('personalReview.plan.start')}</p>
                    <DatePickerChip value={p.startOn} onChange={(v) => set(p.id, { startOn: v })} label={t('personalReview.plan.pickDate')}
                      pressed={!!p.startOn} drop="down" align="end" minToday={false} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-ink-hi">{t('personalReview.plan.duration')}</p>
                    <Stepper label={t('personalReview.plan.duration')} value={p.weeks} min={1} max={REVIEW_LIMITS.maxWeeks} onChange={(v) => set(p.id, { weeks: v })} suffix={t('personalReview.plan.weeksSuffix')} />
                  </div>
                </div>
              </div>
            </GamePanel>
          )
        })}
      </div>
    </div>
    <PlanPreview content={content} className="self-start xl:sticky xl:top-0 min-[1600px]:hidden" />
    </div>
  )
}

/** What the automatic sessions will follow: the plan in order, with phases. */
function PlanPreview({ content, className }: { content: PersonalReviewContent; className?: string }) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const today = isoDay(new Date())
  const ordered = [...content.plan].sort((a, b) => a.startOn.localeCompare(b.startOn))
  const goals = autoSessionGoals(content, today)
  return (
    <GamePanel title={t('personalReview.plan.previewTitle')} className={className} data-testid="review-plan-preview">
      {ordered.length === 0
        ? <p className="text-sm text-ink-low">{t('personalReview.plan.previewEmpty')}</p>
        : (
          <ol className="space-y-2 text-sm">
            {ordered.map((p) => {
              const phase = p.startOn ? planPhase(p, today) : 'upcoming'
              return (
                <li key={p.id} className={cn('rounded-md border px-3 py-2', phase === 'current' ? 'border-brand' : 'border-rule')}>
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink-hi">{idx.label(p.fundamentalId)}</span>
                    <span className="shrink-0 text-xs text-ink-low">{t(`personalReview.card.phase.${phase}`)}</span>
                  </p>
                  {p.startOn && <p className="text-xs text-ink-low tabular-nums">{t('personalReview.card.window', { from: fmtDate(Date.parse(`${p.startOn}T12:00:00`)), to: fmtDate(Date.parse(`${planDeadline(p.startOn, p.weeks)}T12:00:00`)), count: p.weeks })}</p>}
                </li>
              )
            })}
          </ol>
        )}
      {goals && (
        <p className="mt-3 border-t border-rule pt-2 text-xs text-ink-low">
          {t('personalReview.card.sessionGoals', { list: [...goals.objectiveIds.map((id) => idx.label(id)), ...goals.customObjectives.map((o) => o.text)].join(', ') })}
        </p>
      )}
    </GamePanel>
  )
}

// ─────────────────────────────────────────────────── side column (≥ 1600 px) ──

/**
 * Beside the step from 1600 px: prompts for the step, then what the previous review answered at that step, to compare.
 * The last block reaches the bottom of the window (audit 10/12: no empty bottom on short steps).
 */
function StepCompanion({ step, previous, content }: { step: ReviewStep; previous: PersonalReviewRow | null; content: PersonalReviewContent }) {
  const { t } = useTranslation()
  const idx = useFundamentalIndex()
  const c = previous?.content
  const line = (key: string, label: string, text: string) => <li key={key} className="text-[13px]"><span className="font-semibold text-ink-hi">{label}</span>{text && <span className="text-ink"> · {text}</span>}</li>
  let answer: React.ReactNode[] = []
  if (c) {
    if (step === 'retro') answer = (['wentWell', 'costMe', 'outsideControl'] as const).filter((k) => c.retrospective[k].trim())
      .map((k) => <li key={k} className="text-[13px]"><p className="font-semibold text-ink-hi">{t(`personalReview.retro.${k}`)}</p><p className="whitespace-pre-line text-ink">{c.retrospective[k]}</p></li>)
    if (step === 'facts') answer = c.groups.filter((g) => g.facts.some((f) => f.text.trim())).map((g) => (
      <li key={g.id} className="text-[13px]">{g.title && <p className="font-semibold uppercase text-ink-hi">{g.title}</p>}
        <ul className="text-ink">{g.facts.filter((f) => f.text.trim()).map((f) => <li key={f.id}>– {f.text}</li>)}</ul></li>))
    if (step === 'points') {
      const ids = [...new Set(c.groups.flatMap((g) => g.facts.flatMap((f) => f.fundamentalIds)))]
      answer = ids.map((id) => line(id, idx.label(id), t('personalReview.points.facts', { count: c.groups.flatMap((g) => g.facts).filter((f) => f.fundamentalIds.includes(id)).length })))
    }
    if (step === 'assess') answer = Object.entries(c.assessment).map(([id, v]) => line(id, idx.label(id), `${v}/10`))
    if (step === 'focus') answer = c.focus.map((f) => line(f.id, f.kpiId ? idx.kpiLabel(f.fundamentalId, f.kpiId) : (f.text ?? ''), f.fundamentalId ? idx.label(f.fundamentalId) : ''))
    if (step === 'plan') answer = [...c.plan].sort((a, b) => a.startOn.localeCompare(b.startOn)).map((p) => line(p.id, idx.label(p.fundamentalId),
      p.startOn ? t('personalReview.card.window', { from: fmtDate(Date.parse(`${p.startOn}T12:00:00`)), to: fmtDate(Date.parse(`${planDeadline(p.startOn, p.weeks)}T12:00:00`)), count: p.weeks }) : ''))
  }
  return (
    <aside className="hidden w-[22rem] shrink-0 flex-col gap-3 overflow-y-auto overscroll-contain pr-1 min-[1600px]:flex [&>*:last-child]:flex-1"
      aria-label={t('personalReview.companion.label')} data-testid="review-companion">
      <GamePanel title={t('personalReview.companion.promptsTitle')} className="shrink-0">
        <ul className="space-y-2 text-[13px] text-ink">
          {[1, 2, 3].map((n) => <li key={n} className="flex gap-2"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--series-gold)]" aria-hidden />{t(`personalReview.steps.${step}.prompt${n}`)}</li>)}
        </ul>
      </GamePanel>
      {step === 'plan' && <PlanPreview content={content} className="shrink-0" />}
      <GamePanel title={previous?.completedAt ? t('personalReview.companion.previousTitle', { date: fmtDate(Date.parse(previous.completedAt)) }) : t('personalReview.companion.previousNone')}>
        {!c ? <p className="text-[13px] text-ink-low">{t('personalReview.companion.firstReview')}</p>
          : answer.length === 0 ? <p className="text-[13px] text-ink-low">{t('personalReview.companion.nothing')}</p>
            : <ul className="space-y-2" data-testid="review-companion-previous">{answer}</ul>}
      </GamePanel>
    </aside>
  )
}

function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + 1))
}
