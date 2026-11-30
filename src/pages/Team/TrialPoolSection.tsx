/**
 * Lot 11 (DIRECTION « Lot 11 », maquette v2/36): the trial players in Coaching › Champion Pool.
 * A « Joueurs en essai » row of 5 role slots under the Roster row; a slot puts its trial player's pool in the usual
 * board (distribution, lanes, tiles, « équipe n » chip), read only since it is computed from their games. Several
 * candidates on a role: a picker, the choice remembered per role. The « Comparer avec le titulaire » switch (off by
 * default) adds what the draft keeps, gains and loses. Pure logic: src/lib/trialPoolCore.ts.
 *
 * Data, fetched in parallel and shown as it arrives: the trials list (same cache as the Essais page), each shown
 * candidate's SoloQ pages over the window (docs/contracts/tryouts.md, cached server side), their games with the team
 * (`candidate.games`), and the starter's pool of the role (the roster's local pool).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { ChevronDown, Check, Loader2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { useCachedResource } from '@/hooks/useCachedResource'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import { groupKey } from '@/lib/groupQueries'
import type { ChampionPoolEntry, TeamMember } from '@/lib/ipc'
import type { SharedRosterMember } from '@/lib/team'
import type { SoloqGameRow, TrialCandidate, TrialRole } from '@/lib/trials'
import { ROLES, type Role } from '@/lib/championRoles'
import { initialsOf } from '@/lib/playerCard'
import { groupByTier, summarizePool, tierCounts } from '@/lib/poolView'
import type { Tier } from '@/lib/threatCore'
import {
  TRIAL_POOL_DAYS,
  buildTrialPool,
  comparePools,
  listNames,
  needsMoreSoloq,
  pickTrial,
  trialSince,
  trialsForRole,
  type CompareKind,
  type TrialPool,
} from '@/lib/trialPoolCore'
import { wrText } from '@/lib/winrate'
import { cn } from '@/lib/utils'
import { GamesDistribution, LearningLane, TierLane, countsLabel } from './ChampionPoolBoard'

const OPEN_LANES: Tier[] = ['main', 'comfort', 'flex', 'new']
const TRIALS_PATH = '/management?tab=trials'

// ── Data ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface SoloqState { rows: SoloqGameRow[]; loading: boolean; noAccount: boolean; failed: boolean; fetchedAt: string | null }

const rememberKey = (groupId: string, role: Role) => `ascend:pool-trial:${groupId}:${role}`
function readRemembered(groupId: string): Partial<Record<Role, string>> {
  const out: Partial<Record<Role, string>> = {}
  try {
    for (const r of ROLES) { const v = localStorage.getItem(rememberKey(groupId, r)); if (v) out[r] = v }
  } catch { /* private window: no memory */ }
  return out
}

export interface TrialPools {
  /** False while the list loads, and for a viewer who may not read the trials (the row is hidden then). */
  available: boolean
  loading: boolean
  /** The active candidates of each role, picker order. */
  byRole: Record<Role, TrialCandidate[]>
  /** The candidate each slot shows. */
  shown: Record<Role, TrialCandidate | null>
  choose: (role: Role, candidateId: string) => void
  soloqOf: (candidateId: string) => SoloqState | undefined
  poolOf: (candidate: TrialCandidate) => TrialPool | null
  roster: SharedRosterMember[]
}

export function useTrialPools(groupId: string | null | undefined): TrialPools {
  // Same key and loader as the Essais page (TryoutsView): one cache, invalidated together.
  const q = useCachedResource<{ list: TrialCandidate[]; roster: SharedRosterMember[] }>(groupId ? groupKey(groupId, 'trials') : null, async () => {
    const [list, shared] = await Promise.all([window.api.trialsList(groupId!), window.api.teamGetShared(groupId!).catch(() => ({ roster: [] as SharedRosterMember[] }))])
    return { list, roster: shared.roster }
  })
  const list = useMemo(() => q.data?.list ?? [], [q.data])
  const [remembered, setRemembered] = useState<Partial<Record<Role, string>>>(() => (groupId ? readRemembered(groupId) : {}))
  useEffect(() => { setRemembered(groupId ? readRemembered(groupId) : {}) }, [groupId])

  const byRole = useMemo(() => Object.fromEntries(ROLES.map((r) => [r, trialsForRole(list, r as TrialRole)])) as Record<Role, TrialCandidate[]>, [list])
  const shown = useMemo(() => Object.fromEntries(ROLES.map((r) => [r, pickTrial(byRole[r], remembered[r])])) as Record<Role, TrialCandidate | null>, [byRole, remembered])

  const choose = useCallback((role: Role, candidateId: string) => {
    setRemembered((cur) => ({ ...cur, [role]: candidateId }))
    if (!groupId) return
    try { localStorage.setItem(rememberKey(groupId, role), candidateId) } catch { /* no memory */ }
  }, [groupId])

  // SoloQ pages, most recent first, until the window is covered: candidates in parallel, the pool redrawn per page.
  const [soloq, setSoloq] = useState<Record<string, SoloqState>>({})
  const started = useRef(new Set<string>())
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const ensure = useCallback(async (candidateId: string) => {
    if (started.current.has(candidateId) || !window.api.trialsSoloqGames) return
    started.current.add(candidateId)
    const patch = (p: Partial<SoloqState>) => {
      if (!alive.current) return
      setSoloq((cur) => ({ ...cur, [candidateId]: { ...(cur[candidateId] ?? { rows: [], loading: true, noAccount: false, failed: false, fetchedAt: null }), ...p } }))
    }
    patch({ loading: true })
    let offset: number | null = 0
    let rows: SoloqGameRow[] = []
    try {
      while (offset != null && alive.current) {
        const page = await window.api.trialsSoloqGames(candidateId, { offset })
        rows = [...rows, ...page.games]
        const more = needsMoreSoloq(page)
        patch({ rows, fetchedAt: page.fetchedAt, loading: more })
        offset = more ? page.nextOffset : null
      }
    } catch (err) {
      const noAccount = /NO_RIOT_ACCOUNT/.test((err as Error)?.message ?? '')
      // A failed page is not kept server side: let a later visit retry it.
      started.current.delete(candidateId)
      patch({ loading: false, noAccount, failed: !noAccount })
    }
  }, [])
  useEffect(() => {
    for (const r of ROLES) { const c = shown[r]; if (c) void ensure(c.id) }
  }, [shown, ensure])

  const pools = useMemo(() => {
    const out = new Map<string, TrialPool>()
    for (const c of list) {
      const s = soloq[c.id]
      if (!s && c.games.length === 0) continue
      out.set(c.id, buildTrialPool({ candidateId: c.id, role: c.role, soloq: s?.rows ?? [], team: c.games, fetchedAt: s?.fetchedAt }))
    }
    return out
  }, [list, soloq])

  return {
    available: !!q.data,
    loading: !q.data && !q.failed && !!groupId,
    byRole,
    shown,
    choose,
    soloqOf: (id) => soloq[id],
    poolOf: (c) => pools.get(c.id) ?? null,
    roster: q.data?.roster ?? [],
  }
}

/** The starter of a role in the published roster, matched to the local team member that holds their pool. */
export function starterFor(role: Role, roster: SharedRosterMember[], members: TeamMember[]): TeamMember | null {
  const norm = (s?: string | null) => (s ?? '').toLowerCase().trim()
  const inRole = members.filter((m) => (m.role || '').toUpperCase() === role)
  const starter = roster.find((r) => r.role === role && r.status === 'starter' && !r.scoutingId)
  if (starter) {
    const hit = inRole.find((m) => (starter.puuid && m.puuid === starter.puuid)
      || (starter.ign && norm(m.ign) === norm(starter.ign) && norm(m.tagLine) === norm(starter.tagLine))
      || norm(m.displayName) === norm(starter.displayName))
    if (hit) return hit
  }
  return inRole[0] ?? null
}

const riotIdOf = (c: TrialCandidate) => (c.guest ? `${c.guest.gameName}#${c.guest.tagLine}` : c.displayName)

// ── The row of slots ──────────────────────────────────────────────────────────────────────────────────────────

export function TrialSlotsRow({ pools, selectedRole, onSelect, starterNameOf }: {
  pools: TrialPools
  selectedRole: Role | null
  onSelect: (role: Role) => void
  starterNameOf: (role: Role) => string | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [pickerFor, setPickerFor] = useState<Role | null>(null)
  if (!pools.available) {
    return pools.loading
      ? <p className="flex items-center gap-2 text-xs text-hextech-text-dim"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t('team.pool.trials.loading')}</p>
      : null
  }
  return (
    <section aria-label={t('team.pool.trials.title')} className="space-y-2">
      <p className="text-xs text-hextech-text-dim">
        <span className="font-semibold text-hextech-text">{t('team.pool.trials.title')}</span>
        {' · '}{t('team.pool.trials.hint')}
      </p>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(172px,1fr))] gap-3">
        {ROLES.map((role) => {
          const c = pools.shown[role]
          const count = pools.byRole[role].length
          const roleLabel = t(`team.pool.board.role.${role}`)
          if (!c) {
            return (
              <div key={role} className="flex min-h-[112px] flex-col rounded-lg border border-dashed border-hextech-border-dim p-3">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-hextech-text-dim">{roleLabel}</span>
                <span className="mt-3 text-xs text-hextech-text-dim">{t('team.pool.trials.none')}</span>
                <button
                  type="button"
                  onClick={() => navigate(TRIALS_PATH)}
                  className="mt-auto w-fit pt-2 text-left text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                >
                  {t('team.pool.trials.add')} ›
                </button>
              </div>
            )
          }
          const on = selectedRole === role
          return (
            <div key={role} className="relative min-w-0">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(role)}
                className={cn(
                  'flex h-full min-h-[112px] w-full min-w-0 flex-col rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  on ? 'border-hextech-gold bg-hextech-elevated' : 'panel-surface border-hextech-border-dim hover:border-hextech-border',
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn('font-mono text-[10px] font-semibold uppercase tracking-widest', on ? 'text-hextech-gold' : 'text-hextech-text-dim')}>{roleLabel}</span>
                  {count > 1 && <span className="font-mono text-[10px] text-hextech-text">{t('team.pool.trials.many', { count })}</span>}
                </span>
                <span className="mt-2 flex min-w-0 items-center gap-2.5">
                  <Initials name={c.displayName} on={on} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-hextech-text-bright">{riotIdOf(c)}</span>
                    <span className="block truncate text-[11px] text-hextech-text-dim">{statusLine(c, t)}</span>
                  </span>
                </span>
                <span className="mt-2 block truncate pr-16 font-mono text-[10px] text-hextech-text">{slotCounts(c, pools, t)}</span>
              </button>
              {count > 1 && (
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={pickerFor === role}
                  onClick={() => setPickerFor((cur) => (cur === role ? null : role))}
                  className="absolute bottom-2.5 right-3 flex items-center gap-0.5 rounded text-[11px] font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                >
                  {t('team.pool.trials.change')}<ChevronDown className="h-3 w-3" />
                </button>
              )}
              {pickerFor === role && (
                <TrialPicker
                  role={role}
                  candidates={pools.byRole[role]}
                  currentId={c.id}
                  starterName={starterNameOf(role)}
                  onPick={(id) => { pools.choose(role, id); onSelect(role); setPickerFor(null) }}
                  onClose={() => setPickerFor(null)}
                />
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Initials({ name, on }: { name: string; on: boolean }) {
  return (
    <span aria-hidden className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hextech-elevated font-display text-sm text-hextech-text-bright ring-2', on ? 'ring-hextech-gold' : 'ring-hextech-border')}>
      {initialsOf(name)}
    </span>
  )
}

type T = ReturnType<typeof useTranslation>['t']

function statusLine(c: TrialCandidate, t: T): string {
  const n = c.games.length
  if (c.status === 'invited') return n > 0 ? t('team.pool.trials.invitedGames', { count: n }) : t('team.pool.trials.invitedNoGames')
  return t('team.pool.trials.trialingGames', { count: n })
}

function slotCounts(c: TrialCandidate, pools: TrialPools, t: T): string {
  const s = pools.soloqOf(c.id)
  const pool = pools.poolOf(c)
  const counts = pool && pool.entries.length ? countsLabel(tierCounts(pool.entries)) || t('team.pool.board.champions', { count: pool.entries.length }) : null
  if (!counts) {
    if (!s || s.loading) return t('team.pool.trials.poolLoading')
    if (s.noAccount) return t('team.pool.trials.noAccount')
    if (s.failed) return t('team.pool.trials.poolFailed')
    return t('team.pool.trials.poolEmpty')
  }
  return c.games.length === 0 ? t('team.pool.trials.soloqOnly', { counts }) : counts
}

function TrialPicker({ role, candidates, currentId, starterName, onPick, onClose }: {
  role: Role
  candidates: TrialCandidate[]
  currentId: string
  starterName: string | null
  onPick: (id: string) => void
  onClose: () => void
}) {
  const { t, i18n } = useTranslation()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  const date = (ms: number) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' }).format(ms)
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div className="absolute left-0 top-full z-40 mt-1.5 w-[300px] max-w-[calc(100vw-2rem)] rounded-lg border border-hextech-border bg-hextech-dark p-1.5 shadow-2xl">
        <p className="px-2 pb-1.5 pt-1 text-[11px] text-hextech-text-dim">{t('team.pool.trials.pickerTitle', { role: t(`team.pool.board.role.${role}`) })}</p>
        <ul role="listbox" aria-label={t('team.pool.trials.pickerTitle', { role: t(`team.pool.board.role.${role}`) })} className="space-y-0.5">
          {candidates.map((c) => {
            const on = c.id === currentId
            const since = date(trialSince(c))
            const games = c.games.length
            const meta = c.status === 'invited'
              ? games > 0 ? t('team.pool.trials.pickInvitedGames', { date: since, count: games }) : t('team.pool.trials.pickInvitedNoGames', { date: since })
              : t('team.pool.trials.pickTrialing', { date: since, count: games })
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => onPick(c.id)}
                  className={cn('flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left hover:bg-hextech-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', on && 'bg-hextech-elevated')}
                >
                  <Initials name={c.displayName} on={on} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-hextech-text-bright">{riotIdOf(c)}</span>
                    <span className="block text-[11px] leading-snug text-hextech-text-dim">{meta}</span>
                  </span>
                  {on && <Check className="h-4 w-4 shrink-0 text-hextech-gold" />}
                </button>
              </li>
            )
          })}
        </ul>
        {starterName && (
          <p className="mt-1 border-t border-hextech-border-dim px-2 pb-1 pt-2 text-[11px] text-hextech-text-dim">{t('team.pool.trials.pickerStarter', { name: starterName })}</p>
        )}
      </div>
    </>
  )
}

// ── The trial player's board ──────────────────────────────────────────────────────────────────────────────────

export function TrialPoolBoard({ candidate, pools, nameOf, starter, starterPool, compareOn, onCompare }: {
  candidate: TrialCandidate
  pools: TrialPools
  nameOf: (key: string) => string
  starter: TeamMember | null
  /** The starter's pool in the role, null while it loads. */
  starterPool: ChampionPoolEntry[] | null
  compareOn: boolean
  onCompare: (on: boolean) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const s = pools.soloqOf(candidate.id)
  const pool = pools.poolOf(candidate)
  const entries = useMemo(() => pool?.entries ?? [], [pool])
  const groups = useMemo(() => groupByTier(entries), [entries])
  const summary = useMemo(() => summarizePool(entries), [entries])
  const role = candidate.role as Role
  const roleLabel = t(`team.pool.board.role.${role}`)
  const teamGamesOf = (key: string) => pool?.teamGamesByChampion[key] ?? 0
  const noop = () => undefined
  const laneProps = {
    nameOf,
    latestPlay: summary.latestPlay,
    dragging: false,
    readOnly: true,
    teamGamesOf,
    onDropEntry: noop,
    onMove: noop,
    onRemove: noop,
    onDragStart: noop,
    onDragEnd: noop,
  }
  const sources = pool
    ? [pool.teamSources.flex > 0 && t('team.pool.trials.flex', { count: pool.teamSources.flex }), pool.teamSources.scrim > 0 && t('team.pool.trials.scrim', { count: pool.teamSources.scrim })].filter(Boolean).join(', ')
    : ''
  const loadingSoloq = !s || s.loading

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="truncate text-3xl leading-none text-hextech-text-bright">{riotIdOf(candidate)}</h2>
            <span className="rounded-full border border-hextech-border px-2.5 py-0.5 text-[11px] font-semibold text-hextech-text">
              {t(candidate.status === 'invited' ? 'team.pool.trials.chipInvited' : 'team.pool.trials.chipTrialing', { role: roleLabel })}
            </span>
          </div>
          <p className="mt-2 font-mono text-[11px] text-hextech-text-dim">
            {t('team.pool.trials.period', { days: TRIAL_POOL_DAYS, soloq: pool?.soloqGames ?? 0, team: pool?.teamGames ?? 0 })}
            {sources && ` (${sources})`}
            {' · '}{t('team.pool.trials.chipLegend')}
            {loadingSoloq && <> · <Loader2 className="inline h-3 w-3 animate-spin align-[-2px]" /> {t('team.pool.trials.soloqLoading')}</>}
            {s?.noAccount && ` · ${t('team.pool.trials.noAccountLong')}`}
            {s?.failed && ` · ${t('team.pool.trials.poolFailed')}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {starter && (
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-hextech-border px-3 py-1.5 text-xs text-hextech-text">
              <Switch checked={compareOn} onCheckedChange={onCompare} aria-label={t('team.pool.trials.compare', { name: starter.displayName })} />
              {t('team.pool.trials.compare', { name: starter.displayName })}
              <span className="text-[10px] text-hextech-text-dim">({t('team.pool.trials.starterOf', { role: roleLabel })})</span>
            </label>
          )}
          <button
            type="button"
            onClick={() => navigate(`${TRIALS_PATH}&candidate=${encodeURIComponent(candidate.id)}`)}
            className="text-xs font-semibold text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
          >
            {t('team.pool.trials.file')} ›
          </button>
        </div>
      </div>

      {compareOn && starter && (
        starterPool
          ? <CompareBlock trialName={candidate.displayName} starterName={starter.displayName} trial={entries} starter={starterPool} role={role} nameOf={nameOf} />
          : <Card className="flex items-center gap-2 p-4 text-sm text-hextech-text-dim"><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</Card>
      )}

      <GamesDistribution summary={summary} nameOf={nameOf} />

      {entries.length === 0 ? (
        <Card className="flex items-center justify-center gap-2 p-6 text-sm text-hextech-text-dim">
          {loadingSoloq ? <><Loader2 className="h-4 w-4 animate-spin" />{t('common.loading')}</> : s?.noAccount ? t('team.pool.trials.noAccountLong') : t('team.pool.trials.poolEmpty')}
        </Card>
      ) : (
        <>
          {OPEN_LANES.filter((tier) => groups[tier].length > 0).map((tier) => <TierLane key={tier} tier={tier} entries={groups[tier]} {...laneProps} />)}
          {groups.learning.length > 0 && <LearningLane entries={groups.learning} {...laneProps} />}
        </>
      )}
    </div>
  )
}

// ── Compare with the starter ──────────────────────────────────────────────────────────────────────────────────

function CompareBlock({ trialName, starterName, trial, starter, role, nameOf }: {
  trialName: string
  starterName: string
  trial: ChampionPoolEntry[]
  starter: ChampionPoolEntry[]
  role: Role
  nameOf: (key: string) => string
}) {
  const { t, i18n } = useTranslation()
  const cmp = useMemo(() => comparePools(trial, starter, role), [trial, starter, role])
  const names = (keys: string[]) => listNames(keys.map(nameOf), i18n.language)
  const parts = [
    cmp.common.length > 0 && t('team.pool.trials.draftKeeps', { list: names(cmp.common) }),
    cmp.gains.length > 0 && t('team.pool.trials.draftGains', { list: names(cmp.gains) }),
    cmp.starterOnly.length > 0 && t('team.pool.trials.draftLoses', { list: names(cmp.starterOnly) }),
  ].filter(Boolean) as string[]
  const tag: Record<CompareKind, string | null> = { common: null, brings: t('team.pool.trials.tagBrings'), starterOnly: t('team.pool.trials.tagStarterOnly', { name: starterName }) }
  return (
    <Card className="space-y-4 p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <CompareStat value={String(cmp.common.length)} label={t('team.pool.trials.common')} list={names(cmp.common)} />
        <CompareStat value={cmp.brings.length > 0 ? `+${cmp.brings.length}` : '0'} label={t('team.pool.trials.brings')} list={names(cmp.brings)} accent />
        <CompareStat value={String(cmp.starterOnly.length)} label={t('team.pool.trials.starterOnly', { name: starterName })} list={names(cmp.starterOnly)} />
      </div>
      {cmp.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead>
              <tr className="border-b border-hextech-border-dim text-[11px] text-hextech-text-dim">
                <th className="py-2 pr-3 font-normal">{t('team.pool.trials.colChampion')}</th>
                <th className="py-2 pr-3 font-normal">{t('team.pool.trials.colTrial', { name: trialName })}</th>
                <th className="py-2 pr-3 font-normal">{t('team.pool.trials.colStarter', { name: starterName })}</th>
                <th className="py-2 font-normal"><span className="sr-only">{t('team.pool.trials.colTag')}</span></th>
              </tr>
            </thead>
            <tbody>
              {cmp.rows.map((r) => (
                <tr key={r.championKey} className="border-b border-hextech-border-dim/60">
                  <td className="py-1.5 pr-3"><ChampionCell championKey={r.championKey} name={nameOf(r.championKey)} /></td>
                  <td className="py-1.5 pr-3"><PoolCell entry={r.trial} /></td>
                  <td className="py-1.5 pr-3"><PoolCell entry={r.starter} /></td>
                  <td className="py-1.5 text-right">
                    {tag[r.kind] && (
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px]', r.kind === 'brings' ? 'border-wr-high/60 text-wr-high' : 'border-hextech-border text-hextech-text-dim')}>{tag[r.kind]}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-hextech-text">
        {parts.length > 0 ? t('team.pool.trials.draft', { name: trialName, parts: parts.join(', ') }) : t('team.pool.trials.draftNone')}
      </p>
    </Card>
  )
}

function CompareStat({ value, label, list, accent }: { value: string; label: string; list: string; accent?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-lg border border-hextech-border-dim p-3">
      <span className={cn('font-display text-2xl leading-none', accent ? 'text-wr-high' : 'text-hextech-text-bright')}>{value}</span>
      <span className="min-w-0">
        <span className="block text-xs text-hextech-text-bright">{label}</span>
        <span className="block truncate text-[11px] text-hextech-text-dim" title={list}>{list || '—'}</span>
      </span>
    </div>
  )
}

function ChampionCell({ championKey, name }: { championKey: string; name: string }) {
  const icon = useChampionIconUrl(championKey)
  return (
    <span className="flex items-center gap-2">
      {icon ? <img src={icon} alt="" className="h-6 w-6 rounded" /> : <span className="h-6 w-6 rounded bg-hextech-elevated" />}
      <span className="font-semibold text-hextech-text-bright">{name}</span>
    </span>
  )
}

function PoolCell({ entry }: { entry: ChampionPoolEntry | null }) {
  const { t } = useTranslation()
  if (!entry) return <span className="text-hextech-text-dim">—</span>
  const games = entry.playRate ?? 0
  return (
    <span className="text-hextech-text">
      {t('team.pool.trials.cellGames', { count: games })}
      {entry.winRate != null && <> · <span className={wrText(entry.winRate, games)}>{entry.winRate} %</span></>}
    </span>
  )
}
