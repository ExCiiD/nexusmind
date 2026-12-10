/**
 * 02/12 (user): « Bilan des sessions » is now the centre of the « Sessions d'équipe » page (TeamSessionsPage): its filters
 * are the page's, the sessions list is the page's right column. /sessions-review redirects there (SessionsReviewPage).
 *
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
import { isCancelled, raceCancellable } from '@/lib/cancellable'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation } from 'react-router-dom'
import { individualHref } from './sessionLinks'
import { Loader2 } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/ui/data-state'
import { GuestTag, useGuestMarks } from '@/components/team/GuestMark'
import { PlayerStatusBadge, useRosterEntries } from '@/components/team/PlayerStatusBadge'
import { statusOfStatsRow } from '@/lib/laneSlotsCore'
import type { RosterEntry } from '@/lib/trials'
import { CollectiveStatsBlock } from '@/components/TeamSession/CollectiveStats'
import { CrossmapDetail } from '@/components/TeamSession/PlayerRulesCard'
import { GameLabelProvider, type GameLabels } from '@/components/TeamSession/gameLabel'
import { IsolationBlock, RadarBlock, VsOpponentBlock, VsTeamBlock, type IndivCtx } from '@/components/TeamSession/PlayerIndivBlocks'
import { PlayerRulesCard } from '@/components/TeamSession/PlayerRulesCard'
import { EventsBlock, ExtrasBlock, HighlightsBlock, LaneDiffBlock, ObjectivesBlock } from '@/components/TeamSession/PlayerTimelineBlocks'
import type { PlayerStatsSheet } from '@/lib/playerStatsSheetCore'
import type { Coverage, ReviewPeriod, ReviewPlayer, ReviewSource, SessionsReview, SessionsReviewOptions } from '@/lib/sessionsReviewCore'
import { numberReview, perGameOf, reviewCollective, reviewCrossmapExamples, reviewIndiv, reviewPlayers } from '@/lib/sessionsReviewView'
import { mmss } from '@/lib/playerSheetView'
import { sortByRole } from '@/lib/roleOrder'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

export const MIN_GAMES = [1, 2, 3, 5, 10] as const
export type ReviewTab = 'team' | 'player'

type ReviewApi = {
  computeSessionsReview?: (groupId: string, o: { source: ReviewSource; period: ReviewPeriod; refresh?: boolean }) => Promise<SessionsReview>
  onSessionsReviewProgress?: (cb: (p: { groupId: string; done: number; total: number }) => void) => () => void
  teamObjectivesGameTimeline?: (gameId: string) => Promise<unknown>
  cancelWork?: (key: string) => Promise<unknown>
}
const api = () => window.api as unknown as ReviewApi

/** 10/12: the review is given up after this long without an answer or a progress report (database reads only). */
export const REVIEW_STALL_MS = 60_000

/** The review of the group for the filters; the figures shown stay until the new result (contract § 1). */
export function useSessionsReview(
  groupId: string | null, source: ReviewSource, period: ReviewPeriod,
  /** v2 Stats collectives (10/12): the page's shared filters (sessionsReviewCore.SessionsReviewOptions), keyed by review player id. */
  filters?: Pick<SessionsReviewOptions, 'unplanned' | 'minTogether' | 'roles' | 'excluded'>,
) {
  const filtersJson = JSON.stringify(filters ?? {})
  const [data, setData] = useState<SessionsReview | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error' | 'unavailable'>('idle')
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const seq = useRef(0)
  // 10/12 « chargement infini »: the running load's abort and stall clock (src/lib/cancellable.ts).
  const running = useRef<{ controller: AbortController; alive: () => void } | null>(null)
  const hasData = useRef(false)
  const load = useCallback(async (refresh = false) => {
    const call = api().computeSessionsReview
    if (!groupId) return
    if (typeof call !== 'function') { setStatus('unavailable'); return }
    const mine = ++seq.current
    running.current?.controller.abort()
    const controller = new AbortController()
    setStatus('loading')
    setProgress(null)
    try {
      const race = raceCancellable(call(groupId, { source, period, refresh, ...(JSON.parse(filtersJson) as NonNullable<typeof filters>) }), { signal: controller.signal, stallMs: REVIEW_STALL_MS })
      running.current = { controller, alive: race.alive }
      const r = await race.promise
      if (mine !== seq.current) return
      setData(r && Array.isArray(r.sessions) ? r : null)
      hasData.current = !!r
      setStatus('ready')
    } catch (err) {
      if (mine !== seq.current) return
      if (!isCancelled(err)) void api().cancelWork?.(`review:${groupId}`)?.catch?.(() => {})
      // Cancelled: back to what was shown; given up (stalled) or failed: the error state, never a spinner.
      setStatus(isCancelled(err) && hasData.current ? 'ready' : 'error')
    } finally {
      if (running.current?.controller === controller) running.current = null
      if (mine === seq.current) setProgress(null)
    }
  }, [groupId, source, period, filtersJson])
  /** « Annuler »: stops waiting now and stops the work in the main process. */
  const cancel = useCallback(() => {
    if (!running.current) return
    running.current.controller.abort()
    if (groupId) void api().cancelWork?.(`review:${groupId}`)?.catch?.(() => {})
  }, [groupId])
  useEffect(() => { void load() }, [load])
  useEffect(() => () => { running.current?.controller.abort() }, [])
  useEffect(() => {
    if (!groupId || typeof api().onSessionsReviewProgress !== 'function') return undefined
    return api().onSessionsReviewProgress!((p) => { if (p.groupId === groupId) { running.current?.alive(); setProgress({ done: p.done, total: p.total }) } })
  }, [groupId])
  return { data, status, progress, reload: load, cancel }
}

/** The element takes what is left of its scrolling page, so the page itself does not scroll (no lower than `min`). */
export function useFillHeight(deps: unknown[], min = 320) {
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

/** The old address: the « Sessions d'équipe » page, its filters carried over (source → type, split → season); the
 *  player tab goes to Stats collectives › Fiche joueur (03/12). */
export function SessionsReviewPage() {
  const { search } = useLocation()
  const p = new URLSearchParams(search)
  const n = new URLSearchParams()
  const source = p.get('source'); if (source && source !== 'all') n.set('type', source)
  const period = p.get('period'); n.set('period', period === 'split' ? 'season' : period === '30d' ? '30d' : 'all')
  if (n.get('period') === '30d') n.delete('period')
  const player = p.get('player')
  if (p.get('tab') === 'player') return <Navigate to={individualHref(player)} replace />
  return <Navigate to={`/team-sessions?${n.toString()}`} replace />
}

/**
 * The centre of « Sessions d'équipe » (02/12): the tabs Collectif / Individuel over the sessions of the filters, scrolling
 * inside (the page does not scroll). `review` comes from useSessionsReview in the page (its counts and its refresh are
 * the page's too).
 */
export function ReviewCentre({ groupId, review, tab, playerId, min, onTab, onPlayer, empty, single }: {
  groupId: string
  review: ReturnType<typeof useSessionsReview>
  tab: ReviewTab
  playerId: string | null
  min: number
  onTab: (t: ReviewTab) => void
  onPlayer: (id: string) => void
  /** What to show instead of the tabs (meetings: no game figures). */
  empty?: ReactNode
  /** Lot 20: « Sessions d'équipe › Fiche individuelle » shows the Individuel view alone, without these tabs. */
  single?: boolean
}) {
  const { t } = useTranslation()
  const { data, status, progress, reload } = review
  const marks = useGuestMarks(groupId)
  const rosterEntries = useRosterEntries(groupId)
  const [extracting, setExtracting] = useState(false)

  const nb = useMemo(() => (data ? numberReview(data) : null), [data])
  const labels = useMemo<GameLabels>(() => ({ of: (n) => nb?.label(n) ?? `G${n}`, ofId: (id) => nb?.labelOfId(id) ?? null }), [nb])
  const collective = useMemo(() => (data && nb ? reviewCollective(data, nb) : null), [data, nb])
  const players = useMemo(() => (data ? reviewPlayers(data.players, min) : []), [data, min])
  const player = players.find((p) => p.memberId === playerId) ?? players[0] ?? null
  // The page gives the centre its height (one measure for the centre and the list); the panel scrolls inside.
  const scrollRef = useRef<HTMLDivElement>(null)
  // A tab opens at its top (the panel keeps one scroll position otherwise).
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0 }, [tab, playerId])

  /** Extracts the timelines the sheets lack (one at a time), then reads again. */
  const extract = async (gameIds: string[]) => {
    setExtracting(true)
    try { for (const id of gameIds) await api().teamObjectivesGameTimeline?.(id).catch(() => null) } finally { setExtracting(false) }
    await reload(true)
  }
  const cov = (c: Coverage | null | undefined) => (c && c.games > 0 ? `${t('sessionsReview.sessionsN', { count: c.sessions })} · ${t('sessionsReview.gamesN', { count: c.games })}` : t('sessionsReview.overNone'))

  let body: ReactNode
  if (empty) body = empty
  else if (status === 'unavailable') body = <EmptyState title={t('sessionsReview.unavailableTitle')} description={t('sessionsReview.unavailable')} />
  else if (status === 'error' && !data) body = <ErrorState title={t('sessionsReview.errorTitle')} cause={t('sessionsReview.errorCause')} onRetry={() => { void reload() }} />
  else if (!data) body = <p role="status" className="flex items-center gap-2 text-sm text-ink"><Loader2 className="h-4 w-4 animate-spin text-brand" />{progress ? t('sessionsReview.progressLong', { done: progress.done, total: progress.total }) : t('sessionsReview.loading')}</p>
  else if (data.sessions.length === 0) body = <EmptyState title={t('sessionsReview.emptyTitle')} description={t('sessionsReview.empty')} />
  else body = tab === 'team'
    ? <TeamTab review={data} collective={collective} cov={cov} onExtract={(ids) => { void extract(ids) }} extracting={extracting} />
    : <PlayerTab players={players} player={player} nb={nb!} markOf={marks.markOf} roster={rosterEntries} onPick={onPlayer} cov={cov} min={min} />

  return (
    <GameLabelProvider labels={labels}>
      <div className="flex min-h-0 min-w-0 flex-col gap-3 lg:h-full" data-sessions-review>
        {!empty && !single && (
          <div role="tablist" aria-label={t('sessionsReview.title')} className="flex h-9 shrink-0 items-end gap-1 border-b border-rule">
            {(['team', 'player'] as const).map((k) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => onTab(k)}
                className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', tab === k ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                {t(`sessionsReview.tabs.${k}`)}
              </button>
            ))}
          </div>
        )}
        <div ref={scrollRef} className="relative min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto pr-1" data-review-main>{body}</div>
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
  if (!team || !collective) return <EmptyState art="empty-team" title={t('sessionsReview.noTeamTitle')} description={t('sessionsReview.noTeam')} />
  const n = team.n
  const sec = (k: keyof typeof n, label: string) => ({ label, text: cov(n[k]), empty: n[k].games === 0 })
  const rules = team.figures.rules
  const examples = reviewCrossmapExamples(review)
  const wardsRows = sortByRole(review.players.filter((p) => p.total.wards && p.n.wards.games > 0), { isGuest: (p) => p.guestId != null })
  const roleOf = (id: string) => review.players.find((p) => p.memberId === id)?.role
  return (
    <>
      <CoverageStrip items={[
        sec('objectives', t('teamCollective.sec.objectives')), sec('goldLead', t('teamCollective.sec.gold')), sec('conversion', t('teamCollective.sec.conversion')),
        sec('setup', t('teamCollective.sec.setup')), sec('deaths', t('teamCollective.sec.deaths')), sec('kp', t('teamCollective.sec.kp')), sec('rules', t('prioRules.title')),
      ]} />
      <CollectiveStatsBlock state={{ status: 'ready', data: collective }} gameIndex={null} roleOf={roleOf} onRetry={() => undefined} onExtract={onExtract} extracting={extracting} />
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

function PlayerTab({ players, player, nb, markOf, roster, onPick, cov, min }: {
  players: ReviewPlayer[]
  player: ReviewPlayer | null
  nb: ReturnType<typeof numberReview>
  markOf: ReturnType<typeof useGuestMarks>['markOf']
  /** The group roster: titulaire / sub / essai of each player (docs/contracts/player-status.md). */
  roster: RosterEntry[]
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
              {(() => {
                // Titulaire / sub / essai in its colour; a guest who is not on trial keeps the guest tag.
                const status = statusOfStatsRow({ memberId: p.memberId, displayName: p.displayName, guestId: p.guestId }, roster, mark?.kind === 'trial')
                return status ? <PlayerStatusBadge status={status} /> : (mark || p.guestId) ? <GuestTag kind={mark?.kind ?? 'guest'} /> : null
              })()}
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
