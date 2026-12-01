/**
 * « Bilan des sessions » (decision 02/12, the user: « une moyenne de TOUTES les fiches de sessions d'équipe, que ce
 * soit les stats collectives ou individuelles »). Desktop and web. Two tabs over the group's team sessions:
 * - Collectif: the team session sheet (CollectiveStatsBlock, same sections and lists) summed over every session,
 *   plus the crossmap's reasons and examples and the wards per player;
 * - Individuel: one player (members, then guests and trials), the player sheet's blocks over every session.
 * Filters: source, period (all time by default), min games. The sessions counted are listed beside, each opening its own
 * sheet; lists name games « S3·G2 » (session 3 of that list, its game 2). Every figure says what it is computed on
 * (« N sessions · N parties »), a missing figure reads « — ». Data: computeSessionsReview (docs/contracts/bilan-sessions.md),
 * reshaped by src/lib/sessionsReviewView.ts.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight, Loader2, RefreshCw } from 'lucide-react'
import { NoGroupNotice, TeamSectionHeader, useTeamSection } from '@/components/team/TeamSection'
import { Segmented } from '@/components/analyst/shared'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState } from '@/components/ui/data-state'
import { GuestTag, useGuestMarks } from '@/components/team/GuestMark'
import { CollectiveStatsBlock } from '@/components/TeamSession/CollectiveStats'
import { CrossmapDetail } from '@/components/TeamSession/PlayerRulesCard'
import { GameLabelProvider, type GameLabels } from '@/components/TeamSession/gameLabel'
import { IsolationBlock, RadarBlock, VsOpponentBlock, VsTeamBlock, type IndivCtx } from '@/components/TeamSession/PlayerIndivBlocks'
import { PlayerRulesCard } from '@/components/TeamSession/PlayerRulesCard'
import { EventsBlock, ExtrasBlock, HighlightsBlock, LaneDiffBlock, ObjectivesBlock } from '@/components/TeamSession/PlayerTimelineBlocks'
import type { PlayerStatsSheet } from '@/lib/playerStatsSheetCore'
import type { Coverage, ReviewPeriod, ReviewPlayer, ReviewSource, SessionsReview } from '@/lib/sessionsReviewCore'
import { numberReview, perGameOf, reviewCollective, reviewCrossmapExamples, reviewIndiv, reviewPlayers, sessionsNewestFirst } from '@/lib/sessionsReviewView'
import { mmss } from '@/lib/playerSheetView'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

const SOURCES: ReviewSource[] = ['all', 'scrim', 'tournament', 'flex']
const PERIODS: ReviewPeriod[] = ['all', '30d', 'split']
const MIN_GAMES = [1, 2, 3, 5, 10] as const
type Tab = 'team' | 'player'

type ReviewApi = {
  computeSessionsReview?: (groupId: string, o: { source: ReviewSource; period: ReviewPeriod; refresh?: boolean }) => Promise<SessionsReview>
  onSessionsReviewProgress?: (cb: (p: { groupId: string; done: number; total: number }) => void) => () => void
  teamObjectivesGameTimeline?: (gameId: string) => Promise<unknown>
}
const api = () => window.api as unknown as ReviewApi

/** The filters and the tab, kept in the URL (`?tab=player&player=…&source=scrim&period=30d&min=3`). */
function useReviewParams() {
  const [params, setParams] = useSearchParams()
  const pick = <T extends string>(k: string, list: readonly T[], d: T): T => { const v = params.get(k) as T | null; return v && list.includes(v) ? v : d }
  const minRaw = Number(params.get('min'))
  const state = {
    tab: pick<Tab>('tab', ['team', 'player'], 'team'),
    source: pick('source', SOURCES, 'all'),
    period: pick('period', PERIODS, 'all'),
    min: (MIN_GAMES as readonly number[]).includes(minRaw) ? minRaw : 1,
    player: params.get('player'),
  }
  const set = useCallback((patch: Partial<Record<'tab' | 'source' | 'period' | 'min' | 'player', string | number | null>>) => {
    setParams((p) => {
      const n = new URLSearchParams(p)
      for (const [k, v] of Object.entries(patch)) {
        const dflt = { tab: 'team', source: 'all', period: 'all', min: '1' }[k]
        if (v == null || String(v) === dflt) n.delete(k)
        else n.set(k, String(v))
      }
      return n
    }, { replace: true })
  }, [setParams])
  return [state, set] as const
}

/** The review of the group for the filters; the figures shown stay until the new result (contract § 1). */
function useSessionsReview(groupId: string | null, source: ReviewSource, period: ReviewPeriod) {
  const [data, setData] = useState<SessionsReview | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'unavailable'>('idle')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const seq = useRef(0)
  const load = useCallback(async (refresh = false) => {
    const call = api().computeSessionsReview
    if (!groupId) return
    if (typeof call !== 'function') { setStatus('unavailable'); return }
    const mine = ++seq.current
    setStatus('loading')
    setProgress(null)
    try {
      const r = await call(groupId, { source, period, refresh })
      if (mine !== seq.current) return
      setData(r && Array.isArray(r.sessions) ? r : null)
      setStatus('ready')
    } catch {
      if (mine === seq.current) setStatus('error')
    }
  }, [groupId, source, period])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (!groupId || typeof api().onSessionsReviewProgress !== 'function') return undefined
    return api().onSessionsReviewProgress!((p) => { if (p.groupId === groupId) setProgress({ done: p.done, total: p.total }) })
  }, [groupId])
  return { data, status, progress, reload: load }
}

/** The element takes what is left of its scrolling page, so the page itself does not scroll (no lower than `min`). */
function useFillHeight(deps: unknown[], min = 320) {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    const fit = () => {
      // On a phone or a tablet the page flows: one long column scrolls better than nested panels.
      if (window.innerWidth < 1024) { setHeight(null); return }
      const sc = scroller ?? document.documentElement
      const origin = sc.getBoundingClientRect().top - sc.scrollTop
      const r = el.getBoundingClientRect()
      const after = sc.scrollHeight - (r.bottom - origin)
      setHeight(Math.max(min, Math.floor(sc.clientHeight - (r.top - origin) - after)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    if (scroller) ro.observe(scroller)
    window.addEventListener('resize', fit)
    return () => { ro.disconnect(); window.removeEventListener('resize', fit) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-measured when the content above changes
  }, deps)
  return { ref, style: height ? { height } : undefined }
}

export function SessionsReviewPage() {
  const { t, i18n } = useTranslation()
  const section = useTeamSection()
  const { available, loading, group } = section
  const groupId = group?.id ?? null
  const [f, setF] = useReviewParams()
  const { data, status, progress, reload } = useSessionsReview(groupId, f.source, f.period)
  const marks = useGuestMarks(groupId)
  const [extracting, setExtracting] = useState(false)

  const nb = useMemo(() => (data ? numberReview(data) : null), [data])
  const labels = useMemo<GameLabels>(() => ({ of: (n) => nb?.label(n) ?? `G${n}`, ofId: (id) => nb?.labelOfId(id) ?? null }), [nb])
  const collective = useMemo(() => (data && nb ? reviewCollective(data, nb) : null), [data, nb])
  const players = useMemo(() => (data ? reviewPlayers(data.players, f.min) : []), [data, f.min])
  const player = players.find((p) => p.memberId === f.player) ?? players[0] ?? null
  const sessions = useMemo(() => (data && nb ? sessionsNewestFirst(data, nb) : []), [data, nb])
  const fill = useFillHeight([data, f.tab, status === 'loading'])
  const counted = data?.team?.n.counted ?? null
  // A tab opens at its top (the panel keeps one scroll position otherwise).
  useEffect(() => { if (fill.ref.current) fill.ref.current.scrollTop = 0 }, [f.tab, f.player, fill.ref])

  /** Extracts the timelines the sheets lack (one at a time), then reads again. */
  const extract = async (gameIds: string[]) => {
    setExtracting(true)
    try { for (const id of gameIds) await api().teamObjectivesGameTimeline?.(id).catch(() => null) } finally { setExtracting(false) }
    await reload(true)
  }

  const cov = (c: Coverage | null | undefined) => (c && c.games > 0 ? `${t('sessionsReview.sessionsN', { count: c.sessions })} · ${t('sessionsReview.gamesN', { count: c.games })}` : t('sessionsReview.overNone'))
  const dateOf = (ms: number | null) => (ms == null ? '—' : new Date(ms).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }))

  const filters = (
    <div className="flex flex-wrap items-center gap-2" data-review-filters>
      <Segmented label={t('sessionsReview.source')} value={f.source} onChange={(v) => setF({ source: v })} options={SOURCES.map((id) => ({ id, label: t(`sessionsReview.sources.${id}`) }))} />
      <Segmented label={t('sessionsReview.period')} value={f.period} onChange={(v) => setF({ period: v })} options={PERIODS.map((id) => ({ id, label: t(`sessionsReview.periods.${id}`) }))} />
      <label className="flex items-center gap-1.5 rounded-md border border-rule-strong px-2 py-1 text-xs text-ink">
        {t('sessionsReview.minGames')}
        <select value={f.min} onChange={(e) => setF({ min: Number(e.target.value) })} className="bg-transparent text-xs text-ink-hi">
          {MIN_GAMES.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <span className="ml-auto flex items-center gap-3">
        {counted && <span className="text-xs text-ink-low" data-review-coverage>{t('sessionsReview.counted', { what: cov(counted) })}</span>}
        <Button size="sm" variant="outline" onClick={() => { void reload(true) }} disabled={status === 'loading'}>
          {status === 'loading' ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
          {status === 'loading' && progress ? t('sessionsReview.progress', { done: progress.done, total: progress.total }) : t('sessionsReview.refresh')}
        </Button>
      </span>
    </div>
  )

  const tabs = (
    <div role="tablist" aria-label={t('sessionsReview.title')} className="flex items-center gap-1 border-b border-rule">
      {(['team', 'player'] as const).map((k) => (
        <button key={k} type="button" role="tab" aria-selected={f.tab === k} onClick={() => setF({ tab: k })}
          className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', f.tab === k ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
          {t(`sessionsReview.tabs.${k}`)}
        </button>
      ))}
    </div>
  )

  let body: ReactNode
  if (status === 'unavailable') body = <EmptyState title={t('sessionsReview.unavailableTitle')} description={t('sessionsReview.unavailable')} />
  else if (status === 'error' && !data) body = <ErrorState title={t('sessionsReview.errorTitle')} cause={t('sessionsReview.errorCause')} onRetry={() => { void reload() }} />
  else if (!data) body = <p role="status" className="flex items-center gap-2 text-sm text-ink"><Loader2 className="h-4 w-4 animate-spin text-brand" />{progress ? t('sessionsReview.progressLong', { done: progress.done, total: progress.total }) : t('sessionsReview.loading')}</p>
  else if (data.sessions.length === 0) body = <EmptyState title={t('sessionsReview.emptyTitle')} description={t('sessionsReview.empty')} />
  else {
    body = (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div ref={fill.ref} style={fill.style} className="relative min-w-0 space-y-3 overflow-y-auto pr-1 lg:min-h-0" data-review-main>
          {f.tab === 'team'
            ? <TeamTab review={data} collective={collective} cov={cov} onExtract={(ids) => { void extract(ids) }} extracting={extracting} />
            : <PlayerTab players={players} player={player} nb={nb!} markOf={marks.markOf} onPick={(id) => setF({ player: id })} cov={cov} min={f.min} />}
        </div>
        <aside style={fill.style} className="flex min-h-0 flex-col rounded-lg border border-rule bg-surface" aria-label={t('sessionsReview.sessionsTitle')} data-review-sessions>
          <p className="border-b border-rule px-3 py-2 text-xs font-semibold text-ink-hi">{t('sessionsReview.sessionsTitle')} <span className="font-normal text-ink-low">· {sessions.length}</span></p>
          <ul className="min-h-0 flex-1 divide-y divide-rule overflow-y-auto">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link to={`/team-sessions/${encodeURIComponent(s.id)}`} className="group flex items-start gap-2 px-3 py-2 hover:bg-ink/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link">
                  <span className="w-7 shrink-0 pt-0.5 font-mono text-[11px] text-brand">S{s.no}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-ink-hi">{s.title || t(`sessionsReview.kind.${s.eventKind ?? 'other'}`, { defaultValue: t('sessionsReview.untitled') })}</span>
                    <span className="block text-[11px] text-ink-low">{dateOf(s.startsAt)} · {s.sources.map((x) => t(`sessionsReview.sources.${x}`)).join(', ')}</span>
                    <span className="mt-1 flex flex-wrap gap-1">
                      {s.results.map((g) => (
                        <span key={g.gameId} title={`G${g.gameIndex} · ${mmss(g.durationSec)}${g.remake ? ` · ${t('sessionsReview.remake')}` : ''}`}
                          className={cn('rounded px-1 font-mono text-[10px] font-semibold', g.remake ? 'bg-ink/10 text-ink-low' : g.win ? 'bg-win/15 text-win' : 'bg-grave/15 text-grave')}>
                          G{g.gameIndex} {g.remake ? '—' : t(g.win ? 'sessionsReview.winShort' : 'sessionsReview.lossShort')}
                        </span>
                      ))}
                    </span>
                  </span>
                  <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-low group-hover:text-ink-hi" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    )
  }

  return (
    <GameLabelProvider labels={labels}>
      <div className="w-full space-y-3 py-4" data-sessions-review>
        <TeamSectionHeader title={t('sessionsReview.title')} subtitle={t('sessionsReview.subtitle')} section={section} />
        {loading ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : !available || !group ? <NoGroupNotice /> : (
          <>
            {filters}
            {tabs}
            {body}
          </>
        )}
      </div>
    </GameLabelProvider>
  )
}

// ── Collectif ───────────────────────────────────────────────────────────────────────────────────────────────────

/** « Objectifs : 12 sessions · 30 parties » for each section of the sheet. */
function CoverageStrip({ items }: { items: Array<{ label: string; text: string; empty: boolean }> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-low" data-coverage-strip>
      {items.map((x) => <li key={x.label}><span className="text-ink">{x.label}</span> : <span className={x.empty ? 'text-ink-low' : 'tabular-nums text-ink-hi'}>{x.text}</span></li>)}
    </ul>
  )
}

function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2 rounded-lg border border-rule bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-hi">{title}</h2>
        {right && <span className="text-[11px] text-ink-low">{right}</span>}
      </div>
      {children}
    </section>
  )
}

function TeamTab({ review, collective, cov, onExtract, extracting }: {
  review: SessionsReview
  collective: ReturnType<typeof reviewCollective>
  cov: (c: Coverage | null | undefined) => string
  onExtract: (ids: string[]) => void
  extracting: boolean
}) {
  const { t } = useTranslation()
  const team = review.team
  if (!team || !collective) return <EmptyState title={t('sessionsReview.noTeamTitle')} description={t('sessionsReview.noTeam')} />
  const n = team.n
  const sec = (k: keyof typeof n, label: string) => ({ label, text: cov(n[k]), empty: n[k].games === 0 })
  const rules = team.figures.rules
  const examples = reviewCrossmapExamples(review)
  const wardsRows = review.players.filter((p) => p.total.wards && p.n.wards.games > 0)
  return (
    <>
      <CoverageStrip items={[
        sec('objectives', t('teamCollective.sec.objectives')), sec('goldLead', t('teamCollective.sec.gold')), sec('conversion', t('teamCollective.sec.conversion')),
        sec('setup', t('teamCollective.sec.setup')), sec('deaths', t('teamCollective.sec.deaths')), sec('kp', t('teamCollective.sec.kp')), sec('rules', t('prioRules.title')),
      ]} />
      <CollectiveStatsBlock state={{ status: 'ready', data: collective }} gameIndex={null} onRetry={() => undefined} onExtract={onExtract} extracting={extracting} />
      {rules && (rules.crossmap || examples.length > 0) && (
        <Panel title={t('sessionsReview.crossmapTitle')} right={cov(n.rules)}>
          <CrossmapDetail cross={{ ...rules.crossmap, examples }} />
          <p className="text-[11px] text-ink-low">{t('sessionsReview.crossmapLimit')}</p>
        </Panel>
      )}
      <Panel title={t('sessionsReview.wardsTitle')} right={t('sessionsReview.wardsNote')}>
        {wardsRows.length === 0 ? <p className="text-xs text-ink-low">—</p> : <WardsTable rows={wardsRows} cov={cov} />}
      </Panel>
    </>
  )
}

/** Wards per player and per game (the team sheet has none outside setup, contract § 5). */
function WardsTable({ rows, cov }: { rows: ReviewPlayer[]; cov: (c: Coverage) => string }) {
  const { t } = useTranslation()
  const one = (v: number | null) => (v == null ? '—' : nf(v, 1))
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-rule text-[10px] uppercase tracking-wider text-ink-low">
            <th className="py-1 text-left font-medium">{t('sessionsReview.wards.player')}</th>
            {(['perGame', 'spot', 'offensive', 'defensive', 'deep', 'setup', 'bad'] as const).map((k) => <th key={k} className="px-1.5 py-1 text-right font-medium">{t(`sessionsReview.wards.${k}`)}</th>)}
            <th className="py-1 pl-2 text-right font-medium">{t('sessionsReview.wards.over')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const w = p.total.wards!
            const c = p.n.wards
            const pg = (v: number) => one(perGameOf(v, c))
            return (
              <tr key={p.memberId} className="border-b border-rule/60 last:border-b-0">
                <td className="py-1 font-semibold text-ink-hi">{p.displayName}</td>
                <td className="px-1.5 py-1 text-right tabular-nums text-ink-hi">{pg(w.wards)}</td>
                <td className="px-1.5 py-1 text-right tabular-nums">{w.wards ? `${Math.round((w.byPrecision.spot / w.wards) * 100)} %` : '—'}</td>
                <td className="px-1.5 py-1 text-right tabular-nums">{pg(w.stance.offensive)}</td>
                <td className="px-1.5 py-1 text-right tabular-nums">{pg(w.stance.defensive)}</td>
                <td className="px-1.5 py-1 text-right tabular-nums">{pg(w.deep.offensive + w.deep.defensive)}</td>
                <td className="px-1.5 py-1 text-right tabular-nums">{pg(w.setup)}</td>
                <td className={cn('px-1.5 py-1 text-right tabular-nums', w.bad > 0 && 'text-grave')}>{pg(w.bad)}</td>
                <td className="py-1 pl-2 text-right text-[11px] text-ink-low">{cov(c)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Individuel ──────────────────────────────────────────────────────────────────────────────────────────────────

function PlayerTab({ players, player, nb, markOf, onPick, cov, min }: {
  players: ReviewPlayer[]
  player: ReviewPlayer | null
  nb: ReturnType<typeof numberReview>
  markOf: ReturnType<typeof useGuestMarks>['markOf']
  onPick: (id: string) => void
  cov: (c: Coverage | null | undefined) => string
  min: number
}) {
  const { t } = useTranslation()
  const indiv = useMemo(() => (player ? reviewIndiv(player, nb) : null), [player, nb])
  if (!player || !indiv) return <EmptyState title={t('sessionsReview.noPlayerTitle')} description={t('sessionsReview.noPlayer', { count: min })} />
  const ctx: IndivCtx = { sheet: { source: 'team', gameIndex: null } as unknown as PlayerStatsSheet, role: player.role, indiv, state: 'ready' }
  const a = player.total.base.averages
  const s = player.total.base.shares
  const n = player.n
  const tiles: Array<[string, string]> = [
    [t('playerSheet.kda'), nf(a.kda, 2)], [t('playerSheet.csMin'), nf(a.csPerMin, 1)], [t('playerSheet.goldMin'), nf(Math.round(a.goldPerMin))],
    [t('playerSheet.dmgMin'), nf(Math.round(a.damagePerMin))], [t('playerSheet.vision'), nf(a.visionScore, 1)], [t('playerSheet.dmgShare'), `${Math.round(s.damagePct)} %`], [t('playerSheet.kp'), `${Math.round(s.kpPct)} %`],
  ]
  const w = player.total.wards
  return (
    <>
      <div role="radiogroup" aria-label={t('sessionsReview.pickPlayer')} className="flex flex-wrap gap-1.5" data-review-players>
        {players.map((p) => {
          const mark = markOf(p.guestId)
          const on = p.memberId === player.memberId
          return (
            <button key={p.memberId} type="button" role="radio" aria-checked={on} onClick={() => onPick(p.memberId)}
              className={cn('flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on ? 'border-brand bg-brand/10 text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')}>
              <span className="font-semibold">{p.displayName}</span>
              <span className="text-[10px] text-ink-low">{t(`team.pool.board.role.${(p.role || '').toUpperCase()}`, { defaultValue: p.role })} · {p.n.counted.games}</span>
              {(mark || p.guestId) && <GuestTag kind={mark?.kind ?? 'guest'} />}
            </button>
          )
        })}
      </div>
      <CoverageStrip items={([['counted', t('sessionsReview.p.counted')], ['timeline', t('sessionsReview.p.timeline')], ['vsOpponent', t('sessionsReview.p.vsOpponent')], ['lane', t('sessionsReview.p.lane')], ['objectives', t('sessionsReview.p.objectives')], ['rules', t('sessionsReview.p.rules')], ['wards', t('sessionsReview.p.wards')]] as const)
        .map(([k, label]) => ({ label, text: cov(n[k]), empty: n[k].games === 0 }))} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7" aria-label={t('sessionsReview.perGame')}>
        {tiles.map(([label, value]) => (
          <div key={label} className="rounded-md border border-rule bg-surface px-3 py-2">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-low">{label}</p>
            <p className="font-display text-xl font-bold tabular-nums text-ink-hi">{n.counted.games > 0 ? value : '—'}</p>
            <p className="text-[10px] text-ink-low">{t('sessionsReview.perGameOver', { count: n.counted.games })}</p>
          </div>
        ))}
      </div>
      <HighlightsBlock {...ctx} />
      <div className="gap-3 xl:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid">
        <RadarBlock {...ctx} />
        <LaneDiffBlock {...ctx} />
        <VsOpponentBlock {...ctx} />
        <ObjectivesBlock {...ctx} />
        <PlayerRulesCard {...ctx} />
        <IsolationBlock {...ctx} />
        <EventsBlock {...ctx} />
        <ExtrasBlock {...ctx} />
        <VsTeamBlock {...ctx} />
        <Panel title={t('sessionsReview.wardsTitle')} right={cov(n.wards)}>
          {!w || n.wards.games === 0 ? <p className="text-xs text-ink-low">—</p> : (
            <>
              <WardsTable rows={[player]} cov={cov} />
              {player.events.badWards.length > 0 && (
                <ul className="divide-y divide-rule/60" aria-label={t('sessionsReview.badWards')}>
                  {player.events.badWards.map((b, i) => (
                    <li key={i} className="flex items-center gap-2 py-1 text-xs text-ink">
                      <span className="font-mono text-[11px] text-brand">{nb.label(nb.num(b.sessionId, b.gameIndex))}</span>
                      <span className="font-mono tabular-nums text-ink-hi">{mmss(b.tSec)}</span>
                      {t(`sessionsReview.badPlay.${b.play}`, { at: mmss(b.playAtSec) })}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Panel>
      </div>
    </>
  )
}
