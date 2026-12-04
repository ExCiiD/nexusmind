/**
 * Lot 25 « Planning, types et rôles du staff » (DECISIONS 04/12, docs/notes/RAPPORT_PLANNING_ROLES_STAFF_04-12.md):
 * what the screens read of the new staff tags and event types, on the contract of Back's report until its types land.
 * Every new field is read as optional, so the screens work before the migration (no tag, no request field).
 *  - Tags: a coach is a head coach unless tagged assistant (`coach_level`); one referent manager per group
 *    (`groups.referent_manager`), who must still be a manager.
 *  - Rights (§ 2): the Planning's editors are owner, manager, head coach and captain (not the assistant coach);
 *    trials are also the assistant's; the team follow-up (Coaching) is owner, head coach and referent manager.
 *  - Types (§ 4): « Entretien 1:1 » is a one_on_one with `oneOnOneKind: 'interview'`; 2 participants at most (P1).
 *  - Preselection (P9): coaching → the organiser if head coach, else the first head coach; interview → the referent.
 * Pure, tested (tests/unit/planningStaffView.test.ts).
 */
import type { CoachLevel, Group, GroupMember, StaffRole } from './collab'
import type { AvailabilityException, AvailabilityRule, CalendarEvent, CalendarEventRequest, OneOnOneKind } from './calendar'
import { ONE_ON_ONE_MAX_PARTICIPANTS } from './calendar'
import {
  canEditCalendar, canManageFollowup, canManageRoster, canManageTrials as canManageTrialsOf, effectiveRoles,
  isAssistantCoach as assistantOf, isHeadCoach as headOf,
} from './permissions'
import { availableCount, localDateKey } from './planningView'
import { collabErrorKey } from './collab'

export type { CoachLevel, OneOnOneKind }
export type StaffTag = 'referent' | 'head' | 'assistant'

/** Back's types carry the Lot 25 fields (coachLevel, referentManager), optional until the migration. */
export type StaffMember = GroupMember
export type StaffGroup = Group

const rolesOf = (m: Pick<GroupMember, 'role'> & { staffRoles?: readonly StaffRole[] }) => effectiveRoles(m.role, m.staffRoles ?? [])
export const isCoach = (m: Pick<GroupMember, 'role'> & { staffRoles?: readonly StaffRole[] }) => rolesOf(m).includes('coach')
export const isManager = (m: Pick<GroupMember, 'role'> & { staffRoles?: readonly StaffRole[] }) => rolesOf(m).includes('manager')

/** A coach without a level is a head coach (Back: every existing coach becomes head coach, nobody loses a right). */
export const isHeadCoach = (m: StaffMember) => headOf(m.role, m.staffRoles ?? [], m.coachLevel)
export const isAssistantCoach = (m: StaffMember) => assistantOf(m.role, m.staffRoles ?? [], m.coachLevel)
export const isReferentManager = (group: Pick<StaffGroup, 'referentManager'>, m: StaffMember) => group.referentManager === m.userId && isManager(m)

/** The tag shown for a member (one at a time: the referent first, then the coach's level). */
export function staffTagOf(group: Pick<StaffGroup, 'referentManager'>, m: StaffMember): StaffTag | null {
  if (isReferentManager(group, m)) return 'referent'
  if (isHeadCoach(m)) return 'head'
  if (isAssistantCoach(m)) return 'assistant'
  return null
}

/** The tags a member may get from the owner's menu: referent for a manager, head / assistant for a coach. */
export function tagChoicesOf(m: StaffMember): StaffTag[] {
  const out: StaffTag[] = []
  if (isManager(m)) out.push('referent')
  if (isCoach(m)) out.push('head', 'assistant')
  return out
}

interface Me { role: Group['myRole']; staffRoles: readonly StaffRole[]; isCaptain: boolean; coachLevel: CoachLevel | null }
const meOf = (group: StaffGroup, myUserId: string): Me => {
  const m = group.members.find((x) => x.userId === myUserId)
  return { role: group.myRole, staffRoles: group.myStaffRoles ?? [], isCaptain: m?.isCaptain ?? false, coachLevel: group.myCoachLevel ?? m?.coachLevel ?? null }
}

/** `can_edit_calendar` after Lot 25: owner, manager, head coach, captain. The assistant coach requests. */
export function canEditPlanning(group: StaffGroup, myUserId: string): boolean {
  const me = meOf(group, myUserId)
  return canEditCalendar(me.role, me.isCaptain, me.staffRoles, me.coachLevel)
}

/** `can_manage_roster`: lineup, roster roles, guest merge (owner, manager, head coach). */
export function canManageRosterV2(group: StaffGroup, myUserId: string): boolean {
  const me = meOf(group, myUserId)
  return canManageRoster(me.role, me.staffRoles, me.coachLevel)
}

/** `can_manage_trials`: candidates, evaluations, guests (the roster's managers, and the assistant coach, P4). */
export function canManageTrials(group: StaffGroup, myUserId: string): boolean {
  const me = meOf(group, myUserId)
  return canManageTrialsOf(me.role, me.staffRoles, me.coachLevel)
}

/** `can_manage_followup`: owner, head coach, referent manager. */
export function canManageFollowupV2(group: StaffGroup, myUserId: string): boolean {
  const me = meOf(group, myUserId)
  return canManageFollowup(me.role, me.staffRoles, me.coachLevel, group.referentManager === myUserId)
}

/** I am an assistant coach in this group (the Management buttons outside Tâches and Essais are hidden). */
export function amAssistantCoach(group: StaffGroup, myUserId: string): boolean {
  const me = meOf(group, myUserId)
  return assistantOf(me.role, me.staffRoles, me.coachLevel) && !effectiveRoles(me.role, me.staffRoles).some((r) => r === 'owner' || r === 'manager')
}

/** The person preselected in a 1:1 (P9): coaching → me if I am a head coach, else the first head coach; interview → the referent manager. */
export function preselectedFor(kind: OneOnOneKind, group: StaffGroup, myUserId: string): string | null {
  const members = group.members as StaffMember[]
  if (kind === 'interview') {
    const ref = members.find((m) => isReferentManager(group, m))
    return ref?.userId ?? null
  }
  const heads = members.filter(isHeadCoach)
  return heads.find((m) => m.userId === myUserId)?.userId ?? heads[0]?.userId ?? null
}

/** A 1:1 has 2 participants at most (P1); the organiser is not necessarily one of them. */
export const ONE_ON_ONE_MAX = ONE_ON_ONE_MAX_PARTICIPANTS

/** The type of an event as the screens name it: Entretien 1:1 is a one_on_one with the interview sub-type. */
export const oneOnOneKindOf = (e: Pick<CalendarEvent, 'kind' | 'oneOnOneKind'>): OneOnOneKind | null =>
  e.kind === 'one_on_one' ? (e.oneOnOneKind === 'interview' ? 'interview' : 'coaching') : null

/**
 * The grid's label of an event (Révision 1): the full one (« Scrim · BO3 », « Coaching 1:1 », « Entretien 1:1 ») and the
 * short one (« Scrim », « 1:1 », « Entretien ») used when the full one would not fit.
 */
export function gridKindLabel(e: Pick<CalendarEvent, 'kind' | 'match' | 'oneOnOneKind'>, t: (k: string, o?: Record<string, unknown>) => string): { full: string; short: string } {
  const sub = oneOnOneKindOf(e)
  if (sub) return { full: t(`planning.tag.${sub === 'interview' ? 'interview' : 'one_on_one'}`), short: t(`planning.tagShort.${sub === 'interview' ? 'interview' : 'one_on_one'}`) }
  const full = t(`planning.tag.${e.kind}`, { defaultValue: e.kind })
  const bo = e.kind === 'scrim' && e.match?.boFormat ? ` · ${e.match.boFormat.toUpperCase()}` : ''
  return { full: `${full}${bo}`, short: t(`planning.tagShort.${e.kind}`, { defaultValue: full }) }
}

// ── Event requests ─────────────────────────────────────────────────────────────────────────────────────────────

/** A request with Back's Lot 25 columns (optional until the migration). */
export type EventRequestV2 = CalendarEventRequest

/** What the grid draws of a request waiting for the staff. */
export interface PendingRequestBlock { id: string; startsAt: string; endsAt: string; title: string; who: string }

/** The pending requests with a slot, for the grid (the requester sees theirs; the staff sees them all). */
export function requestBlocks(requests: readonly EventRequestV2[], nameOf: (id: string) => string, pendingLabel: string): PendingRequestBlock[] {
  return requests.filter((r) => r.status === 'pending' && r.preferredStart && r.preferredEnd).map((r) => ({
    id: r.id, startsAt: r.preferredStart!, endsAt: r.preferredEnd!, title: r.eventName,
    who: r.requestedBy ? `${nameOf(r.requestedBy)} · ${pendingLabel}` : pendingLabel,
  }))
}

export type RequestCheck =
  | { kind: 'ok'; free: string[] }
  | { kind: 'overlap'; title: string }
  | { kind: 'rest'; free: number; total: number }
  | { kind: 'busy'; who: string[] }
  | { kind: 'noSlot' }

/**
 * The staff's check of a request (maquette 51-9): the slot overlaps an event (« chevauche le Créneau SoloQ »), falls on
 * a rest day (« jour de Repos »), a person concerned is not free, or nothing conflicts (« Kael dispo · aucun conflit »).
 */
export function checkRequest(
  r: EventRequestV2,
  events: readonly CalendarEvent[],
  rules: readonly AvailabilityRule[],
  exceptions: readonly AvailabilityException[],
  starterIds: readonly string[],
  nameOf: (id: string) => string,
): RequestCheck {
  if (!r.preferredStart || !r.preferredEnd) return { kind: 'noSlot' }
  const a = Date.parse(r.preferredStart), b = Date.parse(r.preferredEnd)
  const hit = events.find((e) => e.kind !== 'rest' && Date.parse(e.startsAt) < b && a < Date.parse(e.endsAt))
  if (hit) return { kind: 'overlap', title: hit.title }
  const rest = events.find((e) => e.kind === 'rest' && Date.parse(e.startsAt) < b && a < Date.parse(e.endsAt))
  const day = localDateKey(new Date(a))
  const startMin = new Date(a).getHours() * 60 + new Date(a).getMinutes()
  const endMin = Math.min(1440, startMin + Math.round((b - a) / 60000))
  if (rest) return { kind: 'rest', free: availableCount([...rules], [...exceptions], [...starterIds], day, startMin, endMin), total: starterIds.length }
  const people = (r.attendeeUserIds ?? []).filter((id) => id !== r.requestedBy)
  const busy = people.filter((id) => rules.some((x) => x.userId === id) && availableCount([...rules], [...exceptions], [id], day, startMin, endMin) === 0)
  if (busy.length) return { kind: 'busy', who: busy.map(nameOf) }
  return { kind: 'ok', free: people.map(nameOf) }
}

/** The i18n key of a Lot 25 error (ALREADY_HANDLED, ONE_ON_ONE_MAX_2, NOT_A_COACH, NOT_A_MANAGER), else the usual one. */
export function lot25ErrorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  for (const code of ['ALREADY_HANDLED', 'ONE_ON_ONE_MAX_2', 'NOT_A_COACH', 'NOT_A_MANAGER']) if (msg.includes(code)) return `planning.errors.${code}`
  return collabErrorKey(err)
}

/** The pending requests, the oldest first (maquette 51-9). */
export const pendingRequests = (requests: readonly EventRequestV2[]): EventRequestV2[] =>
  requests.filter((r) => r.status === 'pending').sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
