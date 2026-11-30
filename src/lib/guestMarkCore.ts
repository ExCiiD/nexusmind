/**
 * Lot 12 (DIRECTION « Lot 12 », maquette v2/37): the common mark of a player without an Ascend account, the same on
 * every screen. « Essai » for a guest with an active trial file (invited or trialing), « Invité » for a roster guest
 * without one. Pure; the tag itself is src/components/team/GuestMark.tsx. Keys: docs/contracts/tryouts-guests-everywhere.md § 8.
 */
import type { GuestPlayer, RosterEntry, TrialCandidate } from './trials'
import { guestIdOfKey } from './sessionRosterCore'
import { statsPlayerKeys } from './tryoutsLogic'

export type GuestMarkKind = 'trial' | 'guest'
export interface GuestMark { kind: GuestMarkKind; guestId: string; candidateId: string | null; name: string }

/**
 * One mark per guest of the group (merged ones left out: they are members now). `trials` is null when the viewer may
 * not read the tryouts (a player): every guest then reads « Invité ».
 */
export function buildGuestMarks(guests: GuestPlayer[], trials: TrialCandidate[] | null): Map<string, GuestMark> {
  const active = new Map<string, TrialCandidate>()
  for (const c of trials ?? []) {
    if (!c.guestId || (c.status !== 'invited' && c.status !== 'trialing')) continue
    const cur = active.get(c.guestId)
    if (!cur || c.updatedAt > cur.updatedAt) active.set(c.guestId, c)
  }
  const out = new Map<string, GuestMark>()
  for (const g of guests) {
    if (g.mergedUserId) continue
    const c = active.get(g.id)
    out.set(g.id, { kind: c ? 'trial' : 'guest', guestId: g.id, candidateId: c?.id ?? null, name: `${g.gameName}#${g.tagLine}` })
  }
  return out
}

/**
 * The guest a team stats row stands for: a `guest:<id>` row (web), or a local team member who is a roster guest
 * (desktop: the same stats key, puuid or Riot ID). Null for a member.
 */
export function guestIdOfStatsRow(
  memberId: string,
  members: ReadonlyArray<{ id: string; puuid?: string | null; ign?: string | null; tagLine?: string | null }>,
  roster: ReadonlyArray<Pick<RosterEntry, 'key' | 'kind' | 'guestId' | 'puuid' | 'riotId'>>,
): string | null {
  const direct = guestIdOfKey(memberId)
  if (direct) return direct
  const m = members.find((x) => x.id === memberId)
  if (!m) return null
  const keys = new Set(statsPlayerKeys(m))
  if (keys.size === 0) return null
  const hit = roster.find((r) => r.kind === 'guest' && r.guestId && ((r.key && keys.has(r.key)) || statsPlayerKeys(r).some((k) => keys.has(k))))
  return hit?.guestId ?? null
}

/** Members first, then the players without an account, each group in its own order (the table draws a rule between). */
export function membersThenGuests<T>(rows: T[], isGuest: (row: T) => boolean): T[] {
  return [...rows.filter((r) => !isGuest(r)), ...rows.filter(isGuest)]
}

// ── Planning (v2/37 § 2) ──────────────────────────────────────────────────────────────────────────────────────

export interface EventGuest { guestId: string; name: string; role: string | null; kind: GuestMarkKind }

const ROLE_ORDER = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
const roleRank = (r: string | null) => { const i = ROLE_ORDER.indexOf((r ?? '').toUpperCase()); return i < 0 ? ROLE_ORDER.length : i }

/**
 * The guests an event lists under « Essais et invités » (decision 2: guestIsEventPlayer, a lane or a lineup, or a trial
 * in progress), in lane order. The role is the trial's role for a trial, else the guest's lane.
 */
export function eventGuests(
  guests: ReadonlyArray<Pick<GuestPlayer, 'id' | 'gameName' | 'tagLine' | 'lane' | 'lineup' | 'mergedUserId'>>,
  trials: TrialCandidate[] | null,
  isEventPlayer: (g: Pick<GuestPlayer, 'id' | 'lineup' | 'lane' | 'mergedUserId'>, statusByGuest: ReadonlyMap<string, string> | null) => boolean,
): EventGuest[] {
  const status = trials ? new Map<string, string>() : null
  const trialRole = new Map<string, string>()
  for (const c of trials ?? []) {
    if (!c.guestId) continue
    const active = c.status === 'invited' || c.status === 'trialing'
    if (active || !status!.has(c.guestId)) status!.set(c.guestId, c.status)
    if (active) trialRole.set(c.guestId, c.role)
  }
  return guests
    .filter((g) => isEventPlayer(g, status))
    .map((g) => ({ guestId: g.id, name: `${g.gameName}#${g.tagLine}`, role: trialRole.get(g.id) ?? g.lane ?? null, kind: trialRole.has(g.id) ? 'trial' as const : 'guest' as const }))
    .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.name.localeCompare(b.name))
}

/** The guests « Tous les joueurs » / « Toute l'équipe » take by default (decision 2); the staff scope takes none. */
export const defaultEventGuestIds = (scope: string, guests: readonly EventGuest[]): string[] =>
  scope === 'all_players' || scope === 'whole_team' ? guests.map((g) => g.guestId) : []

/** An edited Scrim / Officiel: its saved guests go back into the empty slots of their role (our five). */
export function placeGuestsInSlots<S extends { role: string; userId: string | null; name: string | null; available: boolean | null; guestId?: string | null }>(
  slots: S[], guestIds: readonly string[], guests: readonly EventGuest[],
): S[] {
  const left = guestIds.map((id) => guests.find((g) => g.guestId === id)).filter((g): g is EventGuest => !!g)
  return slots.map((s) => {
    if (s.userId || s.guestId) return s
    const i = left.findIndex((g) => (g.role ?? '').toUpperCase() === s.role.toUpperCase())
    if (i < 0) return s
    const [g] = left.splice(i, 1)
    return { ...s, guestId: g.guestId, name: g.name, available: null }
  })
}
