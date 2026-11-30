/**
 * Lot 12 § 1 (DIRECTION « Lot 12 », maquette v2/37): the « Riot ID » field of a trial file created with a name only.
 * Pure: the field's state, whether it shows, and the guest an already-known Riot ID points to. The screen is
 * src/components/Trials/RiotIdField.tsx; the calls are the existing guestAdd / trialsUpdate / guestResolve.
 */
import type { GuestPlayer, GuestResolveStatus, TrialCandidate } from './trials'

export type RiotLinkState = 'empty' | 'checking' | 'verified' | 'notFound' | 'pending'

/** A link running in the background (it goes on when the file is closed). */
export interface RiotLinkFlight {
  running: boolean
  /** The last result of guestAdd / guestUpdate / guestResolve, null before it comes back. */
  resolve: GuestResolveStatus | null
  /** Games found with the team by the catch-up; null while it runs or when it did not run. */
  gamesFound: number | null
  catchingUp: boolean
  /** An i18n key (tryouts.errors.*) when the link itself failed. */
  error: string | null
}

const FOUND: ReadonlyArray<GuestResolveStatus> = ['verified', 'member_match', 'merged']

/** The field's state from the file's guest and the link in flight, if any. */
export function riotLinkState(guest: Pick<GuestPlayer, 'puuid' | 'puuidStatus'> | null, flight?: RiotLinkFlight | null): RiotLinkState {
  if (flight?.running) return 'checking'
  if (flight?.resolve) {
    if (FOUND.includes(flight.resolve)) return 'verified'
    if (flight.resolve === 'not_found' || flight.resolve === 'conflict') return 'notFound'
    return 'pending'
  }
  if (!guest) return 'empty'
  if (guest.puuidStatus === 'verified' || guest.puuid) return 'verified'
  if (guest.puuidStatus === 'not_found' || guest.puuidStatus === 'conflict') return 'notFound'
  return 'pending'
}

/**
 * Whether the file shows the field: a file without Riot identity, one whose account was not found (to fix the ID),
 * or one linked from this field (it stays, modifiable). A file created from a Riot ID keeps its usual header.
 */
export function showsRiotField(c: Pick<TrialCandidate, 'guestId' | 'userId' | 'guest'>, linkedHere: boolean): boolean {
  if (linkedHere) return true
  if (!c.guestId) return !c.userId
  return c.guest?.puuidStatus === 'not_found' || c.guest?.puuidStatus === 'conflict'
}

/** The guest of the group with this Riot ID (case-insensitive; on the platform when given), for a DUPLICATE add. */
export function findGuestByRiotId(guests: GuestPlayer[], gameName: string, tagLine: string, platform: string | null): GuestPlayer | null {
  const n = (s: string) => s.trim().toLowerCase()
  return guests.find((g) => !g.mergedUserId && n(g.gameName) === n(gameName) && n(g.tagLine) === n(tagLine) && (!platform || g.platform === platform)) ?? null
}
