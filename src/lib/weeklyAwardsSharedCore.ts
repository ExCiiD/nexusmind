/**
 * 04/12/2026 · The weekly awards shared by a group (DECISIONS 04/12, docs/notes/RAPPORT_CADRES_HEBDO_04-12.md): the
 * same MVP / Grinder / Addicted on every PC of the group. Pure part: the group's roster, the rows of
 * group_weekly_awards and group_rank_readings as the server gives them, and what the app sends. The IO is
 * electron/main/cloud/weeklyAwardsShared.ts, the computation electron/main/weeklyAwards.ts.
 *
 *  - Roster: the players of the group (members who play, and the team's guests) with a verified puuid, and how many
 *    players have none yet (`missing`). A week is stored only when `missing` is 0 (the server refuses it otherwise).
 *  - Results: one row per group, award and week, written once by the first PC that finalizes the week (24 h after it
 *    ends, so that every PC had time to send its rank readings), then read by all. A higher rule version replaces it.
 *  - Readings: the Solo/Duo rank readings every PC takes of the group's players, put together, so the Grinder is
 *    computed from all of them on every PC.
 */

import { AWARD_KINDS, type AwardKind, type AwardRaceEntry } from './weeklyAwardsCore'
import { playsInGroup } from './permissions'

/** The shared result of a week is written this long after the week ends (the local one keeps FINALIZE_GRACE_MS). */
export const SHARED_GRACE_MS = 24 * 3_600_000
/** Rank readings kept on the server (and sent at most this far back). */
export const READINGS_KEEP_MS = 42 * 24 * 3_600_000
/** Rows per call of submit_rank_readings (the server refuses more). */
export const READINGS_BATCH = 200
/** Ranking entries kept per award (the server refuses more). */
export const RACE_MAX = 20

const PUUID = /^[A-Za-z0-9_-]{20,100}$/
const WEEK_KEY = /^\d{4}-\d{2}-\d{2}$/
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

// ── Roster ─────────────────────────────────────────────────────────────────

export interface SharedRosterPlayer {
  puuid: string
  /** Riot platform when known (a guest's), else null: the local member's region is used. */
  platform: string | null
}

export interface SharedRoster {
  players: SharedRosterPlayer[]
  /** Players of the group without a verified puuid yet: while there is one, no week is stored. */
  missing: number
}

/** weekly_awards_roster's answer ({ players: [{ puuid, platform }], missing }); null when unreadable. */
export function parseSharedRoster(raw: unknown): SharedRoster | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (!Array.isArray(o.players)) return null
  const missing = num(o.missing)
  if (missing === null || missing < 0) return null
  const seen = new Set<string>()
  const players: SharedRosterPlayer[] = []
  for (const p of o.players) {
    const r = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    if (typeof r.puuid !== 'string' || !PUUID.test(r.puuid) || seen.has(r.puuid)) continue
    seen.add(r.puuid)
    players.push({ puuid: r.puuid, platform: typeof r.platform === 'string' && /^[A-Z0-9]{2,5}$/.test(r.platform) ? r.platform : null })
  }
  return { players, missing: Math.floor(missing) }
}

/**
 * The roster read without the server function (its migration not applied yet): the members who play
 * (permissions.playsInGroup, as the team sync) and the team's guests (listTeamGuests). Same rule: a player without a
 * verified puuid counts as missing.
 */
export function fallbackRoster(
  members: ReadonlyArray<{ role: string; also_plays?: boolean | null; puuid?: string | null; puuid_status?: string | null }>,
  guests: ReadonlyArray<{ puuid: string | null; puuidStatus?: string | null; platform?: string | null; mergedUserId?: string | null }>,
): SharedRoster {
  const players: SharedRosterPlayer[] = []
  const seen = new Set<string>()
  let missing = 0
  const add = (puuid: string | null | undefined, status: string | null | undefined, platform: string | null) => {
    if (!puuid || status !== 'verified' || !PUUID.test(puuid)) { missing++; return }
    if (seen.has(puuid)) return
    seen.add(puuid)
    players.push({ puuid, platform })
  }
  for (const g of guests) if (!g.mergedUserId) add(g.puuid, g.puuidStatus, g.platform ?? null)
  for (const m of members) if (playsInGroup({ role: m.role, alsoPlays: m.also_plays === true })) add(m.puuid, m.puuid_status, null)
  return { players, missing }
}

// ── Results ────────────────────────────────────────────────────────────────

export interface SharedRaceEntry {
  puuid: string
  value: number
  games: number
}

export interface SharedWeekRow {
  kind: AwardKind
  weekKey: string
  winnerPuuid: string | null
  value: number | null
  games: number | null
  race: SharedRaceEntry[]
  /** The roster the week was computed with. */
  roster: string[]
  ruleVersion: number
}

function raceOf(raw: unknown): SharedRaceEntry[] {
  if (!Array.isArray(raw)) return []
  const out: SharedRaceEntry[] = []
  for (const e of raw.slice(0, RACE_MAX)) {
    const r = (e && typeof e === 'object' ? e : {}) as Record<string, unknown>
    const value = num(r.value)
    const games = num(r.games)
    if (typeof r.puuid !== 'string' || !PUUID.test(r.puuid) || value === null || games === null) continue
    out.push({ puuid: r.puuid, value, games })
  }
  return out
}

/** Rows of group_weekly_awards (or submit_weekly_awards' answer), unreadable rows left out. */
export function parseSharedWeeks(raw: unknown): SharedWeekRow[] {
  if (!Array.isArray(raw)) return []
  const out: SharedWeekRow[] = []
  for (const row of raw) {
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>
    const weekKey = typeof r.week_key === 'string' ? r.week_key.slice(0, 10) : ''
    const ruleVersion = num(r.rule_version)
    if (!(AWARD_KINDS as readonly unknown[]).includes(r.kind) || !WEEK_KEY.test(weekKey) || ruleVersion === null) continue
    out.push({
      kind: r.kind as AwardKind,
      weekKey,
      winnerPuuid: typeof r.winner_puuid === 'string' && PUUID.test(r.winner_puuid) ? r.winner_puuid : null,
      value: num(r.value),
      games: num(r.games),
      race: raceOf(r.race),
      roster: Array.isArray(r.roster_puuids) ? r.roster_puuids.filter((p): p is string => typeof p === 'string' && PUUID.test(p)) : [],
      ruleVersion,
    })
  }
  return out
}

/**
 * The shared result of a week, when its three awards are there under a rule at least `ruleVersion` (an older rule's
 * result is computed again and replaces it); null otherwise.
 */
export function sharedWeekOf(rows: readonly SharedWeekRow[], weekKey: string, ruleVersion: number): Record<AwardKind, SharedWeekRow> | null {
  const out = {} as Record<AwardKind, SharedWeekRow>
  for (const kind of AWARD_KINDS) {
    const r = rows.find((x) => x.weekKey === weekKey && x.kind === kind && x.ruleVersion >= ruleVersion)
    if (!r) return null
    out[kind] = r
  }
  return out
}

/**
 * submit_weekly_awards' p_rows from a week's rankings (keyed by the computation's member ids): each award's winner
 * (the first entry, when it qualified: `winners`) and ranking, by puuid. Entries of a member without a puuid are left out.
 */
export function sharedPayload(
  races: Record<AwardKind, readonly AwardRaceEntry[]>,
  winners: Record<AwardKind, { memberId: string | null; value: number | null; games: number | null }>,
  puuidOf: (memberId: string) => string | null | undefined,
): Array<{ kind: AwardKind; winner_puuid: string | null; value: number | null; games: number | null; race: SharedRaceEntry[] }> {
  return AWARD_KINDS.map((kind) => {
    const w = winners[kind]
    const winner = w.memberId ? puuidOf(w.memberId) ?? null : null
    return {
      kind,
      winner_puuid: winner,
      value: winner ? w.value : null,
      games: winner ? w.games : null,
      race: races[kind].flatMap((e) => {
        const puuid = puuidOf(e.memberId)
        return puuid ? [{ puuid, value: e.value, games: e.games }] : []
      }).slice(0, RACE_MAX),
    }
  })
}

// ── Readings ───────────────────────────────────────────────────────────────

export interface SharedReading {
  puuid: string
  ladder: number
  wins: number
  losses: number
  takenAt: number
  seenAt: number
}

/** Rows of group_rank_readings, unreadable rows left out. */
export function parseSharedReadings(raw: unknown): SharedReading[] {
  if (!Array.isArray(raw)) return []
  const out: SharedReading[] = []
  for (const row of raw) {
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>
    const ladder = num(r.ladder)
    const wins = num(r.wins)
    const losses = num(r.losses)
    const takenAt = typeof r.taken_at === 'string' ? Date.parse(r.taken_at) : NaN
    const seenAt = typeof r.seen_at === 'string' ? Date.parse(r.seen_at) : NaN
    if (typeof r.puuid !== 'string' || !PUUID.test(r.puuid) || ladder === null || wins === null || losses === null) continue
    if (!Number.isFinite(takenAt) || !Number.isFinite(seenAt)) continue
    out.push({ puuid: r.puuid, ladder, wins, losses, takenAt, seenAt: Math.max(seenAt, takenAt) })
  }
  return out
}

/** submit_rank_readings' p_rows from local readings: the roster's players only, at most READINGS_BATCH per call. */
export function readingBatches(
  rows: ReadonlyArray<{ puuid: string; ladder: number; wins: number; losses: number; takenAt: Date; seenAt: Date }>,
  roster: ReadonlySet<string>,
): Array<Array<{ puuid: string; ladder: number; wins: number; losses: number; taken_at: string; seen_at: string }>> {
  const all = rows
    .filter((r) => roster.has(r.puuid))
    .map((r) => ({ puuid: r.puuid, ladder: r.ladder, wins: r.wins, losses: r.losses, taken_at: r.takenAt.toISOString(), seen_at: r.seenAt.toISOString() }))
  const out: typeof all[] = []
  for (let i = 0; i < all.length; i += READINGS_BATCH) out.push(all.slice(i, i + READINGS_BATCH))
  return out
}

// ── Server not ready ───────────────────────────────────────────────────────

/**
 * The shared tables arrive with a migration that may not be applied yet: a missing function (PGRST202, 42883) or
 * table (PGRST205, 42P01). The app then keeps its local computation.
 */
/** submit_weekly_awards refused the rule (« BAD_RULE », 22023): the server's maximum rule is below ours (counter-audit N1). */
export function isBadRule(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null
  return typeof e?.message === 'string' && /\bBAD_RULE\b/.test(e.message) && (e.code === undefined || e.code === '22023' || e.code === 'P0001')
}

export function isSharedUnavailable(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null
  const code = typeof e?.code === 'string' ? e.code : ''
  const msg = typeof e?.message === 'string' ? e.message : ''
  return ['PGRST202', 'PGRST205', '42883', '42P01'].includes(code) || /could not find the (function|table)|(function|relation) [^ ]+ does not exist/i.test(msg)
}

// ── Live race (06/12) ──────────────────────────────────────────────────────
// DECISIONS 06/12: the current week's ranking was computed on each PC (its own Riot reads, at its own time), so two
// Lobbys could show different frames. Every PC now publishes the race it computed to group_live_awards (one row per
// group and week, the latest computed_at wins) and every PC shows that row.

/** The live race of a week as the server holds it. */
export interface LiveRaceRow {
  weekKey: string
  race: Record<AwardKind, SharedRaceEntry[]>
  roster: string[]
  ruleVersion: number
  /** ms: when the PC that wrote it computed it. */
  computedAt: number
}

/** submit_live_awards' p_race from a race keyed by the computation's member ids (entries without a puuid left out). */
export function livePayload(
  race: Record<AwardKind, readonly AwardRaceEntry[]>,
  puuidOf: (memberId: string) => string | null | undefined,
): Record<AwardKind, SharedRaceEntry[]> {
  const out = {} as Record<AwardKind, SharedRaceEntry[]>
  for (const kind of AWARD_KINDS) {
    out[kind] = (race[kind] ?? []).flatMap((e) => {
      const puuid = puuidOf(e.memberId)
      return puuid ? [{ puuid, value: e.value, games: e.games }] : []
    }).slice(0, RACE_MAX)
  }
  return out
}

/** Rows of group_live_awards (or submit_live_awards' answer), unreadable rows left out. */
export function parseLiveRaces(raw: unknown): LiveRaceRow[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : []
  const out: LiveRaceRow[] = []
  for (const row of list) {
    const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>
    const weekKey = typeof r.week_key === 'string' ? r.week_key.slice(0, 10) : ''
    const ruleVersion = num(r.rule_version)
    const computedAt = typeof r.computed_at === 'string' ? Date.parse(r.computed_at) : NaN
    const race = (r.race && typeof r.race === 'object' && !Array.isArray(r.race) ? r.race : null) as Record<string, unknown> | null
    if (!WEEK_KEY.test(weekKey) || ruleVersion === null || !Number.isFinite(computedAt) || !race) continue
    out.push({
      weekKey,
      race: Object.fromEntries(AWARD_KINDS.map((k) => [k, raceOf(race[k])])) as Record<AwardKind, SharedRaceEntry[]>,
      roster: Array.isArray(r.roster_puuids) ? r.roster_puuids.filter((p): p is string => typeof p === 'string' && PUUID.test(p)) : [],
      ruleVersion,
      computedAt,
    })
  }
  return out
}

/**
 * The live race to show for a week: the group's row when it was computed under this app's rule (an older app's row is
 * not shown; a newer app's is, its race is only numbers), else null (this PC's own computation is shown).
 */
export function liveRaceOf(rows: readonly LiveRaceRow[], weekKey: string, ruleVersion: number): LiveRaceRow | null {
  return rows.find((r) => r.weekKey === weekKey && r.ruleVersion >= ruleVersion) ?? null
}
