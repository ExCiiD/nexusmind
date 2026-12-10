// 10/12 (user: « faire un tutoriel guidé sur l'app pour les premières utilisations »): the guided tour's steps.
// Each step opens its page and points at that page's sidebar entry, found by its stable `data-tour` attribute
// (Sidebar.tsx). The list depends on the user's role: a player and a staff member do not use the same pages.
import type { Group } from '@/lib/collab'
import { effectiveRoles } from '@/lib/permissions'

export type TourRole = 'player' | 'staff'

export interface TourStep {
  /** i18n key under `tour.steps.<role>.<id>` (title, body). */
  id: 'dashboard' | 'record' | 'review' | 'stats' | 'planning' | 'group' | 'settings' | 'help'
  /** The page shown behind the step. */
  route: string
  /** The `data-tour` value of the element the step points at. */
  target: string
}

/** Staff = a coach, manager or analyst role (main or extra) in at least one group. An owner who only plays is a player. */
export function tourRoleOf(groups: readonly Pick<Group, 'myRole' | 'myStaffRoles'>[]): TourRole {
  return groups.some((g) => effectiveRoles(g.myRole, g.myStaffRoles ?? []).some((r) => r === 'coach' || r === 'manager' || r === 'analyst'))
    ? 'staff'
    : 'player'
}

/** The tour for a role. Without a group, the team steps point at « Rejoins une équipe » and the Planning is left out
 *  (its sidebar entry does not exist then). */
export function tourSteps(role: TourRole, hasGroup: boolean): TourStep[] {
  const steps: TourStep[] = [
    { id: 'dashboard', route: '/', target: 'dashboard' },
    { id: 'record', route: '/record', target: 'record' },
    { id: 'review', route: '/review', target: 'review' },
    role === 'staff' && hasGroup
      ? { id: 'stats', route: '/team', target: 'team-stats' }
      : { id: 'stats', route: '/stats', target: 'stats' },
  ]
  if (hasGroup) steps.push({ id: 'planning', route: '/planning', target: 'planning' })
  steps.push(
    !hasGroup
      ? { id: 'group', route: '/team', target: 'join-team' }
      : role === 'staff'
        ? { id: 'group', route: '/management', target: 'management' }
        : { id: 'group', route: '/team-space', target: 'team-space' },
    { id: 'settings', route: '/settings', target: 'settings' },
    { id: 'help', route: '/help', target: 'help' },
  )
  return steps
}

/** The i18n key of a step's text: the « group » step has its own text without a group. */
export function stepTextKey(role: TourRole, step: TourStep, hasGroup: boolean): string {
  if (step.id === 'group' && !hasGroup) return 'tour.steps.noGroup'
  return `tour.steps.${role}.${step.id}`
}
