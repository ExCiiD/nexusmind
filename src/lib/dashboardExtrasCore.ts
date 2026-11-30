/**
 * Dashboard of the v2 redesign (docs/contracts/refonte-v2-data.md): the players available for the next scrim
 * (« 4 joueurs sur 5 disponibles ») and the weekly review streak (« 3 semaines avec 3 reviews ou plus »). Pure, the
 * desktop and the web load the rows (Supabase calendar, availability, shared roster; local or synced reviews).
 */
import type { AvailabilityException, AvailabilityRule, CalendarEvent } from './calendar'
import { userWindows } from './planningView'
import { playsInGroup } from './permissions'

// ── Next scrim ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Calendar kinds that are a match against another team. */
export const SCRIM_KINDS: ReadonlySet<string> = new Set(['scrim', 'tournament'])

export type ScrimPlayerState =
  /** Said « présent » to the event, or free for the whole slot. */
  | 'available'
  /** Said they can't come, or marked the day off. */
  | 'unavailable'
  /** Free that day but not for the whole slot. */
  | 'partial'
  /** Nothing said for that day (« Il manque la dispo de … »). */
  | 'unknown'

export interface ScrimPlayer {
  userId: string
  displayName: string
  /** Roster role (top, jungle, mid, adc, support…), null when the group has no published roster. */
  role: string | null
  state: ScrimPlayerState
}

export interface NextScrimAvailability {
  event: { id: string; kind: string; title: string; startsAt: string; endsAt: string; opponentName: string | null; boFormat: string | null }
  available: number
  total: number
  /** The starters of the published roster, else every member who plays (same rule as the planning). */
  fromRoster: boolean
  players: ScrimPlayer[]
}

/** Local date ("YYYY-MM-DD") and minutes since midnight of an instant, in the time zone of `tzOffsetMin` (Date#getTimezoneOffset). */
function localParts(iso: string, tzOffsetMin: number): { date: string; minutes: number } {
  const d = new Date(new Date(iso).getTime() - tzOffsetMin * 60_000)
  return { date: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }
}

/**
 * The next scrim (or tournament game) that has not started, and who of the team can play it. An answer to the event
 * wins over the availability grid. `tzOffsetMin`: the viewer's offset, as the planning reads the grid in local time.
 * Null when no match is planned.
 */
export function nextScrimAvailability(input: {
  events: readonly CalendarEvent[]
  rules: readonly AvailabilityRule[]
  exceptions: readonly AvailabilityException[]
  roster: ReadonlyArray<{ userId: string | null; displayName: string; role: string; status: string; scoutingId?: string | null }>
  members: ReadonlyArray<{ userId: string; displayName: string | null; role: string; alsoPlays?: boolean }>
  now?: number
  tzOffsetMin?: number
}): NextScrimAvailability | null {
  const now = input.now ?? Date.now()
  const tz = input.tzOffsetMin ?? 0
  const event = [...input.events]
    .filter((e) => SCRIM_KINDS.has(e.kind) && new Date(e.startsAt).getTime() > now)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  if (!event) return null

  const own = input.roster.filter((r) => !r.scoutingId)
  const starters = own.filter((r) => r.status === 'starter' && r.userId)
  const fromRoster = starters.length > 0
  const people: Array<{ userId: string; displayName: string; role: string | null }> = fromRoster
    ? starters.map((r) => ({ userId: r.userId as string, displayName: r.displayName, role: r.role }))
    : input.members.filter(playsInGroup).map((m) => ({ userId: m.userId, displayName: m.displayName || '—', role: null }))

  const start = localParts(event.startsAt, tz)
  const end = localParts(event.endsAt, tz)
  // A slot that runs past midnight is checked up to midnight of its first day.
  const toMin = end.date === start.date ? Math.max(end.minutes, start.minutes + 1) : 24 * 60
  const players = people.map((p): ScrimPlayer => {
    const answer = event.responses?.find((r) => r.userId === p.userId)
    if (answer) return { ...p, state: answer.status === 'confirmed' ? 'available' : 'unavailable' }
    const ex = input.exceptions.find((e) => e.userId === p.userId && e.date === start.date)
    if (ex && !ex.available) return { ...p, state: 'unavailable' }
    const windows = userWindows([...input.rules], [...input.exceptions], p.userId, start.date)
    if (windows.length === 0) return { ...p, state: 'unknown' }
    return { ...p, state: windows.some((w) => w.start <= start.minutes && w.end >= toMin) ? 'available' : 'partial' }
  })
  return {
    event: {
      id: event.id, kind: event.kind, title: event.title, startsAt: event.startsAt, endsAt: event.endsAt,
      opponentName: event.match?.opponentName ?? null, boFormat: event.match?.boFormat ?? null,
    },
    available: players.filter((p) => p.state === 'available').length,
    total: players.length,
    fromRoster,
    players,
  }
}

// ── Weekly review streak ─────────────────────────────────────────────────────────────────────────────────────────

export const STREAK_MIN_REVIEWS = 3

export interface ReviewStreak {
  /** Weeks in a row with at least `minPerWeek` reviews, up to this week (this week counts once it reaches the bar). */
  weeks: number
  minPerWeek: number
  /** Reviews this week so far. */
  thisWeek: number
  /** Monday (YYYY-MM-DD, local) of the first week of the streak, null when 0. */
  since: string | null
}

/** Monday 00:00 local of the week of `t`, as a "YYYY-MM-DD" key. */
function weekKey(t: number, tzOffsetMin: number): string {
  const d = new Date(t - tzOffsetMin * 60_000)
  const day = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - day)
  return d.toISOString().slice(0, 10)
}

const previousWeek = (key: string) => {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 7)
  return d.toISOString().slice(0, 10)
}

/**
 * `reviewedAt`: one date per reviewed game (ISO or ms). Weeks start on Monday, in the viewer's time zone. The current
 * week does not break the streak while it is under the bar: the streak then counts from last week.
 */
export function weeklyReviewStreak(reviewedAt: ReadonlyArray<string | number | Date>, opts: { now?: number; tzOffsetMin?: number; minPerWeek?: number } = {}): ReviewStreak {
  const now = opts.now ?? Date.now()
  const tz = opts.tzOffsetMin ?? 0
  const min = opts.minPerWeek ?? STREAK_MIN_REVIEWS
  const perWeek = new Map<string, number>()
  for (const v of reviewedAt) {
    const t = new Date(v).getTime()
    if (!Number.isFinite(t) || t > now) continue
    const k = weekKey(t, tz)
    perWeek.set(k, (perWeek.get(k) ?? 0) + 1)
  }
  const current = weekKey(now, tz)
  const thisWeek = perWeek.get(current) ?? 0
  let key = thisWeek >= min ? current : previousWeek(current)
  let weeks = 0
  let since: string | null = null
  while ((perWeek.get(key) ?? 0) >= min) {
    weeks++
    since = key
    key = previousWeek(key)
  }
  return { weeks, minPerWeek: min, thisWeek, since }
}
