/**
 * Lot 11 (DIRECTION « Lot 11 », maquette v2/36): the trial players' champion pool in Coaching › Champion Pool.
 * Pure: which candidate a role slot shows, the pool built from their SoloQ games and their games with the team
 * (tiered with the same rule as the roster, threatCore.tierPool), and the comparison with the role's starter.
 * The screen is src/pages/Team/TrialPoolSection.tsx.
 */
import type { ChampionPoolEntry } from './ipc'
import type { GuestGame, SoloqGameRow, TrialCandidate, TrialRole } from './trials'
import { tierPool, type Tier } from './threatCore'

const DAY_MS = 86_400_000
/** The pool reads this many days of SoloQ and of games with the team (« SoloQ 60 j + parties avec l'équipe »). */
export const TRIAL_POOL_DAYS = 60
/** The SoloQ API stops at this offset (docs/contracts/tryouts.md). */
export const SOLOQ_MAX_OFFSET = 1000

/** Candidates shown in the row: still on trial or invited (kept and rejected ones are decided). */
export const isActiveTrial = (c: Pick<TrialCandidate, 'status'>): boolean => c.status === 'trialing' || c.status === 'invited'

const timeOf = (d: string | null | undefined): number => {
  const t = d ? new Date(d).getTime() : NaN
  return Number.isFinite(t) ? t : 0
}
/** When the candidate's trial started: its period start, else when the file was created. */
export const trialSince = (c: Pick<TrialCandidate, 'periodStart' | 'createdAt'>): number => timeOf(c.periodStart) || timeOf(c.createdAt)

/** The active candidates of a role, in the picker's order: on trial first, then invited, the most recent first. */
export function trialsForRole(list: TrialCandidate[], role: TrialRole): TrialCandidate[] {
  const rank = (c: TrialCandidate) => (c.status === 'trialing' ? 0 : 1)
  return list
    .filter((c) => c.role === role && isActiveTrial(c))
    .sort((a, b) => rank(a) - rank(b) || trialSince(b) - trialSince(a) || a.displayName.localeCompare(b.displayName))
}

/** The candidate a role slot shows: the one picked before when still active, else the most recent on trial. */
export function pickTrial(candidates: TrialCandidate[], rememberedId: string | null | undefined): TrialCandidate | null {
  return candidates.find((c) => c.id === rememberedId) ?? candidates[0] ?? null
}

/** True while another SoloQ page may still hold games of the window (pages come most recent first). */
export function needsMoreSoloq(page: Pick<{ hasMore: boolean; nextOffset: number | null; games: SoloqGameRow[] }, 'hasMore' | 'nextOffset' | 'games'>, now = Date.now()): boolean {
  if (!page.hasMore || page.nextOffset == null || page.nextOffset > SOLOQ_MAX_OFFSET) return false
  const oldest = page.games.length ? Math.min(...page.games.map((g) => timeOf(g.playedAt))) : 0
  return oldest >= now - TRIAL_POOL_DAYS * DAY_MS
}

export interface TrialPool {
  /** Board entries in the trial's role, same shape as a roster pool (playRate = games, winRate in %). */
  entries: ChampionPoolEntry[]
  /** Games with the team per champion key (« équipe n » chip). */
  teamGamesByChampion: Record<string, number>
  soloqGames: number
  teamGames: number
  /** Team games by source: 440 flex, the rest (custom games) scrims. */
  teamSources: { flex: number; scrim: number }
}

interface Agg { games: number; wins: number; decided: number; k: number; d: number; a: number; withKda: number; team: number; first: number; last: number }

/**
 * The trial player's pool in their role over the last TRIAL_POOL_DAYS days: SoloQ games in that role (remakes
 * left out) plus every game with the team (a trial plays the role it is tested on), tiered with tierPool.
 */
export function buildTrialPool(input: {
  candidateId: string
  role: TrialRole
  soloq: SoloqGameRow[]
  team: GuestGame[]
  now?: number
  fetchedAt?: string | null
}): TrialPool {
  const now = input.now ?? Date.now()
  const from = now - TRIAL_POOL_DAYS * DAY_MS
  const agg = new Map<string, Agg>()
  const add = (champion: string, at: number, win: boolean | null, kda: [number, number, number] | null, team: boolean) => {
    const e = agg.get(champion) ?? { games: 0, wins: 0, decided: 0, k: 0, d: 0, a: 0, withKda: 0, team: 0, first: at, last: at }
    e.games++
    if (win != null) { e.decided++; if (win) e.wins++ }
    if (kda) { e.k += kda[0]; e.d += kda[1]; e.a += kda[2]; e.withKda++ }
    if (team) e.team++
    e.first = Math.min(e.first, at)
    e.last = Math.max(e.last, at)
    agg.set(champion, e)
  }
  let soloqGames = 0
  const seen = new Set<string>()
  for (const g of input.soloq) {
    const at = timeOf(g.playedAt)
    if (g.remake || g.role !== input.role || at < from || !g.champion || seen.has(g.matchId)) continue
    seen.add(g.matchId)
    soloqGames++
    add(g.champion, at, g.win, [g.kills, g.deaths, g.assists], false)
  }
  let teamGames = 0
  const teamSources = { flex: 0, scrim: 0 }
  for (const g of input.team) {
    const at = timeOf(g.playedAt)
    if (at < from || seen.has(g.matchId)) continue
    seen.add(g.matchId)
    teamGames++
    if (g.queueId === 440) teamSources.flex++
    else teamSources.scrim++
    if (!g.champion) continue
    const kda = g.kills != null && g.deaths != null && g.assists != null ? [g.kills, g.deaths, g.assists] as [number, number, number] : null
    add(g.champion, at, g.win ?? null, kda, true)
  }
  const list = [...agg.entries()]
  const winRate = (e: Agg) => (e.decided > 0 ? Math.round((e.wins / e.decided) * 100) : null)
  const tiers = tierPool(list.map(([championKey, e]) => ({
    championKey, role: input.role, games: e.games, winRate: winRate(e), masteryPoints: null,
    firstPlayedAt: e.first, lastPlayedAt: e.last,
  })), { now })
  const updatedAt = input.fetchedAt ?? new Date(now).toISOString()
  const entries: ChampionPoolEntry[] = list.map(([championKey, e], i) => ({
    id: `trial:${input.candidateId}:${championKey}`,
    memberId: input.candidateId,
    championKey,
    role: input.role,
    tier: tiers[i],
    autoTier: tiers[i],
    playRate: e.games,
    winRate: winRate(e),
    kda: e.withKda > 0 ? Math.round(((e.k + e.a) / Math.max(1, e.d)) * 100) / 100 : null,
    masteryPoints: null,
    firstPlayedAt: new Date(e.first).toISOString(),
    lastPlayedAt: new Date(e.last).toISOString(),
    updatedAt,
  }))
  return {
    entries,
    teamGamesByChampion: Object.fromEntries(list.filter(([, e]) => e.team > 0).map(([k, e]) => [k, e.team])),
    soloqGames,
    teamGames,
    teamSources,
  }
}

// ── Comparison with the starter ────────────────────────────────────────────────────────────────────────────────

/** Tiers compared: learning is a few games only, it says nothing about what the draft can pick. */
const COMPARED: readonly Tier[] = ['main', 'comfort', 'flex', 'new']
const compared = (e: ChampionPoolEntry) => (COMPARED as readonly string[]).includes(e.tier)

export type CompareKind = 'common' | 'brings' | 'starterOnly'

export interface CompareRow {
  championKey: string
  kind: CompareKind
  trial: ChampionPoolEntry | null
  starter: ChampionPoolEntry | null
}

export interface PoolComparison {
  common: string[]
  brings: string[]
  starterOnly: string[]
  /** One row per champion: in common, then what the trial brings, then what the starter plays alone; most played first. */
  rows: CompareRow[]
  /** For the draft sentence: the champions the team gains, i.e. what the trial brings at a winning record (> 50 %). */
  gains: string[]
}

const games = (e: ChampionPoolEntry | null) => Math.max(0, e?.playRate ?? 0)

/** The trial's pool against the starter's, both in the role (learning left out). */
export function comparePools(trial: ChampionPoolEntry[], starter: ChampionPoolEntry[], role: string): PoolComparison {
  const pick = (list: ChampionPoolEntry[]) => new Map(list.filter((e) => e.role === role && compared(e)).map((e) => [e.championKey, e]))
  const t = pick(trial)
  const s = pick(starter)
  const rows: CompareRow[] = []
  for (const [k, e] of t) rows.push({ championKey: k, kind: s.has(k) ? 'common' : 'brings', trial: e, starter: s.get(k) ?? null })
  for (const [k, e] of s) if (!t.has(k)) rows.push({ championKey: k, kind: 'starterOnly', trial: null, starter: e })
  const order: Record<CompareKind, number> = { common: 0, brings: 1, starterOnly: 2 }
  rows.sort((a, b) => order[a.kind] - order[b.kind] || (games(b.trial) + games(b.starter)) - (games(a.trial) + games(a.starter)) || a.championKey.localeCompare(b.championKey))
  const of = (kind: CompareKind) => rows.filter((r) => r.kind === kind).map((r) => r.championKey)
  return {
    common: of('common'),
    brings: of('brings'),
    starterOnly: of('starterOnly'),
    rows,
    gains: rows.filter((r) => r.kind === 'brings' && (r.trial?.winRate ?? 0) > 50).map((r) => r.championKey),
  }
}

/** "A, B et C" with the locale's list format. */
export function listNames(names: string[], locale: string): string {
  try {
    return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(names)
  } catch {
    return names.join(', ')
  }
}
