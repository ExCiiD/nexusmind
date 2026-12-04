import { describe, expect, it } from 'vitest'
import type { Group, GroupMember } from '../../src/lib/collab'
import type { AvailabilityRule, CalendarEvent } from '../../src/lib/calendar'
import {
  amAssistantCoach, canEditPlanning, canManageFollowupV2, canManageRosterV2, canManageTrials, checkRequest, gridKindLabel,
  pendingRequests, preselectedFor, requestBlocks, staffTagOf, tagChoicesOf, type EventRequestV2,
} from '../../src/lib/planningStaffView'

const member = (userId: string, role: GroupMember['role'], extra: Partial<GroupMember> = {}): GroupMember =>
  ({ userId, role, isCaptain: false, displayName: userId, riotId: `${userId}#EUW`, joinedAt: '2026-11-01T00:00:00Z', ...extra }) as GroupMember

const MEMBERS = [
  member('mira', 'manager'),
  member('kael', 'coach', { coachLevel: 'head' }),
  member('joss', 'coach', { coachLevel: 'assistant' }),
  member('old', 'coach'), // no level: a head coach (Back: nobody loses a right)
  member('tara', 'analyst'),
  member('rook', 'player'),
  member('cap', 'player', { isCaptain: true }),
]
const groupAs = (me: string, extra: Partial<Group> = {}): Group => {
  const m = MEMBERS.find((x) => x.userId === me)!
  return { id: 'g', name: 'SLAY', kind: 'team', myRole: m.role, myStaffRoles: [], myCoachLevel: m.coachLevel ?? null, referentManager: 'mira', members: MEMBERS, ...extra } as unknown as Group
}

describe('Lot 25 · staff tags and rights', () => {
  it('tags a member once: referent first, then the coach level (no level is head)', () => {
    const g = groupAs('mira')
    expect(staffTagOf(g, MEMBERS[0])).toBe('referent')
    expect(staffTagOf(g, MEMBERS[1])).toBe('head')
    expect(staffTagOf(g, MEMBERS[2])).toBe('assistant')
    expect(staffTagOf(g, MEMBERS[3])).toBe('head')
    expect(staffTagOf(g, MEMBERS[5])).toBeNull()
    expect(staffTagOf({ referentManager: 'rook' }, MEMBERS[5])).toBeNull() // a referent must still be a manager
    expect(tagChoicesOf(MEMBERS[0])).toEqual(['referent'])
    expect(tagChoicesOf(MEMBERS[1])).toEqual(['head', 'assistant'])
    expect(tagChoicesOf(MEMBERS[5])).toEqual([])
  })

  it('gives the Planning to owner, manager, head coach and captain — the assistant coach requests', () => {
    expect(canEditPlanning(groupAs('mira'), 'mira')).toBe(true)
    expect(canEditPlanning(groupAs('kael'), 'kael')).toBe(true)
    expect(canEditPlanning(groupAs('old'), 'old')).toBe(true)
    expect(canEditPlanning(groupAs('cap'), 'cap')).toBe(true)
    expect(canEditPlanning(groupAs('joss'), 'joss')).toBe(false)
    expect(canEditPlanning(groupAs('tara'), 'tara')).toBe(false)
    expect(canEditPlanning(groupAs('rook'), 'rook')).toBe(false)
  })

  it('splits the roster, the trials and the follow-up as the report says', () => {
    expect(canManageRosterV2(groupAs('joss'), 'joss')).toBe(false)
    expect(canManageTrials(groupAs('joss'), 'joss')).toBe(true)
    expect(amAssistantCoach(groupAs('joss'), 'joss')).toBe(true)
    expect(amAssistantCoach(groupAs('kael'), 'kael')).toBe(false)
    expect(canManageFollowupV2(groupAs('mira'), 'mira')).toBe(true) // the referent manager
    expect(canManageFollowupV2(groupAs('mira', { referentManager: null }), 'mira')).toBe(false)
    expect(canManageFollowupV2(groupAs('kael'), 'kael')).toBe(true)
    expect(canManageFollowupV2(groupAs('joss'), 'joss')).toBe(false)
  })

  it('preselects the head coach for a coaching (me first) and the referent for an interview', () => {
    expect(preselectedFor('coaching', groupAs('mira'), 'mira')).toBe('kael')
    expect(preselectedFor('coaching', groupAs('old'), 'old')).toBe('old')
    expect(preselectedFor('interview', groupAs('kael'), 'kael')).toBe('mira')
    expect(preselectedFor('interview', groupAs('kael', { referentManager: null }), 'kael')).toBeNull()
  })
})

describe('Lot 25 · grid labels', () => {
  const t = (k: string, o?: Record<string, unknown>) => (({
    'planning.tag.scrim': 'Scrim', 'planning.tagShort.scrim': 'Scrim',
    'planning.tag.one_on_one': 'Coaching 1:1', 'planning.tagShort.one_on_one': '1:1',
    'planning.tag.interview': 'Entretien 1:1', 'planning.tagShort.interview': 'Entretien',
  } as Record<string, string>)[k] ?? String(o?.defaultValue ?? k))
  it('names a scrim with its format and the two 1:1 apart', () => {
    expect(gridKindLabel({ kind: 'scrim', match: { boFormat: 'bo3' } as CalendarEvent['match'] }, t)).toEqual({ full: 'Scrim · BO3', short: 'Scrim' })
    expect(gridKindLabel({ kind: 'one_on_one', oneOnOneKind: 'interview' }, t)).toEqual({ full: 'Entretien 1:1', short: 'Entretien' })
    expect(gridKindLabel({ kind: 'one_on_one' }, t)).toEqual({ full: 'Coaching 1:1', short: '1:1' })
  })
})

describe('Lot 25 · event requests', () => {
  const req = (id: string, from: string, to: string, extra: Partial<EventRequestV2> = {}): EventRequestV2 => ({
    id, groupId: 'g', requestedBy: 'rook', eventName: 'Coaching 1:1', peopleConcerned: [], preferredStart: from, preferredEnd: to,
    status: 'pending', createdAt: '2026-12-01T10:00:00Z', kind: 'one_on_one', attendeeUserIds: ['rook', 'kael'], ...extra,
  }) as EventRequestV2
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).toISOString()
  const ev = (kind: CalendarEvent['kind'], title: string, from: string, to: string) =>
    ({ id: title, groupId: 'g', kind, title, startsAt: from, endsAt: to, notes: null, linkedScrimId: null, attendeeScope: 'whole_team', attendeeUserIds: [], createdBy: null, createdAt: '', updatedAt: '' }) as CalendarEvent
  const rule = (userId: string, weekday: number, startTime: string, endTime: string): AvailabilityRule => ({ id: `${userId}${weekday}`, groupId: 'g', userId, weekday, startTime, endTime })
  const name = (id: string) => id.charAt(0).toUpperCase() + id.slice(1)

  it('keeps the pending ones, the oldest first, and draws those with a slot', () => {
    const list = [
      req('b', at(2, 17), at(2, 18), { createdAt: '2026-12-02T10:00:00Z' }),
      req('a', at(3, 17), at(3, 18)),
      req('c', at(4, 17), at(4, 18), { status: 'accepted' }),
      req('d', '', '', { preferredStart: null, preferredEnd: null, createdAt: '2026-12-03T10:00:00Z' }),
    ]
    expect(pendingRequests(list).map((r) => r.id)).toEqual(['a', 'b', 'd'])
    expect(requestBlocks(list, name, 'à confirmer').map((b) => [b.id, b.who])).toEqual([['b', 'Rook · à confirmer'], ['a', 'Rook · à confirmer']])
  })

  it('checks a request: overlap, rest day, busy person, or no conflict', () => {
    const wed = at(2, 17), wedEnd = at(2, 18) // Wednesday 2 December
    const rules = [rule('kael', 3, '16:00', '20:00')]
    expect(checkRequest(req('x', wed, wedEnd), [], rules, [], [], name)).toEqual({ kind: 'ok', free: ['Kael'] })
    expect(checkRequest(req('x', wed, wedEnd), [ev('soloq_block', 'Créneau SoloQ', at(2, 16), at(2, 17, 30))], rules, [], [], name)).toEqual({ kind: 'overlap', title: 'Créneau SoloQ' })
    expect(checkRequest(req('x', wed, wedEnd), [ev('rest', 'Repos', at(2, 0), at(3, 0))], rules, [], ['kael'], name)).toEqual({ kind: 'rest', free: 1, total: 1 })
    expect(checkRequest(req('x', at(2, 21), at(2, 22)), [], rules, [], [], name)).toEqual({ kind: 'busy', who: ['Kael'] })
    expect(checkRequest(req('x', '', '', { preferredStart: null }), [], rules, [], [], name)).toEqual({ kind: 'noSlot' })
  })
})
