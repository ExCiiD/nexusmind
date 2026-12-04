import type { CoachLevel, GroupRole, StaffRole } from './collab'

/**
 * Permission predicates for the Planning rework + team sessions. Pure, no
 * I/O — mirrors the SQL helpers 1:1 (e_phase0_manager_role_captain, then
 * 20261118202150_captain_roles_presence), so client-side UI gating and
 * server-side RLS never drift:
 *
 *   - `private.is_group_staff`    (owner/coach/analyst)               → isLegacyStaff
 *   - `private.can_edit_calendar` (owner/coach/manager, or captain)   → canEditCalendar
 *   - `private.can_manage_session` (owner/coach/manager, or captain)  → canManageSession
 *
 * `is_group_staff`/`isLegacyStaff` keeps its existing meaning for everything
 * that predates the Planning rework (dev plans, VOD review, trials, staff
 * notes, sharing/invites) — analyst stays "staff" there. The calendar side
 * (Planning, availability, announcements, event requests) and team-session
 * management are "management": the manager's job, which the captain shares
 * since 18 November 2026.
 */

/**
 * #39: a member's effective roles, their main role plus the staff roles held on top of it
 * (member_staff_roles, `private.has_group_role`). Every predicate below takes `staffRoles` as an optional
 * last argument: without it, they answer as before.
 */
export function effectiveRoles(role: GroupRole, staffRoles: readonly StaffRole[] = []): GroupRole[] {
  return [role, ...staffRoles.filter((r) => r !== role)]
}

const holdsAny = (role: GroupRole, staffRoles: readonly StaffRole[], wanted: readonly GroupRole[]) =>
  effectiveRoles(role, staffRoles).some((r) => wanted.includes(r))

export function isLegacyStaff(role: GroupRole, staffRoles: readonly StaffRole[] = []): boolean {
  return holdsAny(role, staffRoles, ['owner', 'coach', 'analyst'])
}

/**
 * Lot 25 (20261204150000_planning_staff_roles, `private.coach_level_of`): the member's coach level, null when they are
 * not a coach. A coach without a level (an older app, a database before the migration) is a head coach.
 */
export function coachLevelOf(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): CoachLevel | null {
  return holdsAny(role, staffRoles, ['coach']) ? coachLevel ?? 'head' : null
}

export const isHeadCoach = (role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean =>
  coachLevelOf(role, staffRoles, coachLevel) === 'head'

export const isAssistantCoach = (role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean =>
  coachLevelOf(role, staffRoles, coachLevel) === 'assistant'

/**
 * Management: owner, head coach, manager — and the captain, whatever their role (`private.can_edit_calendar`). Lot 25:
 * not the assistant coach, who asks for an event instead.
 */
export function canEditCalendar(role: GroupRole, isCaptain = false, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return holdsAny(role, staffRoles, ['owner', 'manager']) || isHeadCoach(role, staffRoles, coachLevel) || isCaptain
}

export function canManageSession(role: GroupRole, isCaptain: boolean, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return canEditCalendar(role, isCaptain, staffRoles, coachLevel)
}

/** The roster's decisions — lineup, roster roles, guest merges (`private.can_manage_roster`): owner, head coach, manager. */
export function canManageRoster(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return holdsAny(role, staffRoles, ['owner', 'manager']) || isHeadCoach(role, staffRoles, coachLevel)
}

/** Lot 25 (`private.can_manage_trials`): trial files, evaluations and guests — the roster's managers and the assistant coach. */
export function canManageTrials(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return canManageRoster(role, staffRoles, coachLevel) || isAssistantCoach(role, staffRoles, coachLevel)
}

/**
 * Lot 25 (`private.can_manage_followup`): the Coaching page (team follow-up) — owner, head coach, and the group's referent
 * manager while they are a manager. `isReferent`: the member is Group.referentManager.
 */
export function canManageFollowup(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null, isReferent = false): boolean {
  return role === 'owner' || isHeadCoach(role, staffRoles, coachLevel) || (isReferent && holdsAny(role, staffRoles, ['manager']))
}

/**
 * Lot 26 (`private.can_manage_tournaments`): tournaments, their teams, matches, results and final place — owner, managers
 * (the referent included), head coach. Not the assistant coach nor the captain (P1).
 */
export function canManageTournaments(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return holdsAny(role, staffRoles, ['owner', 'manager']) || isHeadCoach(role, staffRoles, coachLevel)
}

/** Lot 25 (`private.can_manage_tasks`): Tasks — owner, coaches (assistant included), analyst, and the managers. */
export function canManageTasks(role: GroupRole, staffRoles: readonly StaffRole[] = []): boolean {
  return holdsAny(role, staffRoles, ['owner', 'coach', 'analyst', 'manager'])
}

/**
 * Lot 25 (`private.is_full_staff`): the staff of `isLegacyStaff` less the assistant coach — the Management writes behind it
 * (scrims, the published roster, invites, the weekly load threshold).
 */
export function isFullStaff(role: GroupRole, staffRoles: readonly StaffRole[] = [], coachLevel?: CoachLevel | null): boolean {
  return isLegacyStaff(role, staffRoles) && !isAssistantCoach(role, staffRoles, coachLevel)
}

/**
 * Shared wellbeing (`private.can_read_wellbeing`): a staff role AND a main role other than player, and not an
 * owner who also plays. A member who plays does not read teammates' wellbeing (user decision, 19/11/2026).
 */
export function canReadWellbeing(role: GroupRole, staffRoles: readonly StaffRole[] = [], alsoPlays = false): boolean {
  return role !== 'player' && !alsoPlays && isLegacyStaff(role, staffRoles)
}

/**
 * Whether a member plays in the group: the 'player' role, or an owner who also plays (`also_plays`). The team's
 * roster and "all players" are built from this, as the server's inactivity check is.
 */
export function playsInGroup(m: { role: GroupRole | string; alsoPlays?: boolean }): boolean {
  return m.role === 'player' || (m.role === 'owner' && m.alsoPlays === true)
}

/** #39: the staff roles the owner can add on top of a member's main role. */
export const ASSIGNABLE_STAFF_ROLES: StaffRole[] = ['coach', 'manager', 'analyst']

/** Only the owner changes roles (set_member_role), never their own. */
export function canChangeRoles(role: GroupRole): boolean {
  return role === 'owner'
}

/** Roles the owner can give from the group panel. */
export const ASSIGNABLE_ROLES: Array<Exclude<GroupRole, 'owner'>> = ['player', 'analyst', 'coach', 'manager']
