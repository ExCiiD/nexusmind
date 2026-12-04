/**
 * Lot 25 « Planning, types et rôles du staff » (DECISIONS 04/12): the client side of
 * supabase/migrations/20261204150000_planning_staff_roles.sql — the rights mirrored in permissions.ts, the 1:1 and
 * the requests in calendarCore.ts (with the fallbacks before the migration), the Coaching page's writers, the owner's
 * RPCs, the clock format, and the migration file's own checks.
 */
import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  canEditCalendar, canManageFollowup, canManageRoster, canManageSession, canManageTasks, canManageTrials, coachLevelOf,
  isAssistantCoach, isFullStaff, isHeadCoach,
} from '../../src/lib/permissions'
import { canWriteTryouts } from '../../src/lib/tryoutsView'
import {
  cancelEventRequest, createEvent, createEventRequest, declineEventRequest, listEventRequests, listEvents, scheduleEventRequest, updateEvent,
} from '../../src/lib/calendarCore'
import { getAccess } from '../../src/lib/teamFollowupCore'
import { setMemberCoachLevel, setReferentManager } from '../../src/lib/collabCore'
import {
  clockOptions, formatAxisHour, formatClock, normalizeClockFormat, readClockFormatLocal, resolveClockFormat, writeClockFormatLocal,
} from '../../src/lib/clockFormatPref'

/** A query builder stub: every filter returns itself; awaiting it (or maybeSingle / single) gives `result`. */
function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'gte', 'lt', 'lte', 'order', 'in']) c[m] = vi.fn().mockReturnValue(c)
  c.maybeSingle = vi.fn().mockResolvedValue(result)
  c.single = vi.fn().mockResolvedValue(result)
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}
const missing = (column: string) => ({ data: null, error: { code: '42703', message: `column calendar_events.${column} does not exist` } })

describe('rights (permissions.ts = the SQL helpers)', () => {
  it('a coach without a level is a head coach; a non-coach has none', () => {
    expect(coachLevelOf('coach')).toBe('head')
    expect(coachLevelOf('player', ['coach'], 'assistant')).toBe('assistant')
    expect(coachLevelOf('manager', [], 'assistant')).toBeNull()
    expect(isHeadCoach('coach', [], null)).toBe(true)
    expect(isAssistantCoach('coach', [], 'assistant')).toBe(true)
  })

  it('the assistant coach asks for events, manages trials and tasks, not the roster nor the Management writes', () => {
    expect(canEditCalendar('coach', false, [], 'assistant')).toBe(false)
    expect(canEditCalendar('coach', false, [], 'head')).toBe(true)
    expect(canEditCalendar('coach', true, [], 'assistant')).toBe(true) // the captain keeps it
    expect(canManageSession('coach', false, [], 'assistant')).toBe(false)
    expect(canManageRoster('coach', [], 'assistant')).toBe(false)
    expect(canManageTrials('coach', [], 'assistant')).toBe(true)
    expect(canWriteTryouts('coach', [], 'assistant')).toBe(true)
    expect(canManageTasks('coach')).toBe(true)
    expect(isFullStaff('coach', [], 'assistant')).toBe(false)
    expect(isFullStaff('coach', [], 'head')).toBe(true)
    // An assistant coach who is also a manager keeps the manager's rights.
    expect(canEditCalendar('manager', false, ['coach'], 'assistant')).toBe(true)
  })

  it('the managers get Tasks (P5); the analyst keeps them; a player has none', () => {
    expect(canManageTasks('manager')).toBe(true)
    expect(canManageTasks('player', ['manager'])).toBe(true)
    expect(canManageTasks('analyst')).toBe(true)
    expect(canManageTasks('player')).toBe(false)
  })

  it('the Coaching page: owner, head coach, referent manager — not another manager nor the assistant (P2)', () => {
    expect(canManageFollowup('owner')).toBe(true)
    expect(canManageFollowup('coach', [], null)).toBe(true)
    expect(canManageFollowup('coach', [], 'assistant')).toBe(false)
    expect(canManageFollowup('manager', [], null, true)).toBe(true)
    expect(canManageFollowup('manager', [], null, false)).toBe(false)
    // The referent pointer of a member who is no longer a manager grants nothing.
    expect(canManageFollowup('analyst', [], null, true)).toBe(false)
  })
})

describe('calendarCore: the 1:1', () => {
  const row = { id: 'e1', group_id: 'g', kind: 'one_on_one', title: 'Point', starts_at: 'a', ends_at: 'b', notes: null, linked_scrim_id: null, attendee_scope: 'custom', created_by: 'u', created_at: 't', updated_at: 't' }
  const empty = () => chain({ data: [], error: null })

  it('reads one_on_one_kind once the migration is in (an older 1:1 reads as coaching)', async () => {
    const events = chain({ data: [{ ...row, one_on_one_kind: 'interview' }, { ...row, id: 'e2', one_on_one_kind: null }, { ...row, id: 'e3', kind: 'scrim', one_on_one_kind: null }], error: null })
    const sb = { from: vi.fn((t: string) => (t === 'calendar_events' ? events : empty())) } as never
    const out = await listEvents(sb, 'g', 'a', 'b')
    expect(out.map((e) => e.oneOnOneKind)).toEqual(['interview', 'coaching', null])
    expect((events.select as ReturnType<typeof vi.fn>).mock.calls[0][0]).toContain('one_on_one_kind')
  })

  it('reads the events again without it before the migration (42703)', async () => {
    let calls = 0
    const events = chain(null)
    events.then = (resolve: (v: unknown) => void) => resolve(calls++ === 0 ? missing('one_on_one_kind') : { data: [row], error: null })
    const sb = { from: vi.fn((t: string) => (t === 'calendar_events' ? events : empty())) } as never
    const out = await listEvents(sb, 'g', 'a', 'b')
    expect(out).toHaveLength(1)
    expect(out[0]).not.toHaveProperty('oneOnOneKind')
    expect((events.select as ReturnType<typeof vi.fn>).mock.calls[1][0]).not.toContain('one_on_one_kind')
  })

  it('sends the kind of a 1:1 only, and creates it again without it on a database before the migration', async () => {
    const rows: unknown[] = []
    const insert = vi.fn((r: unknown) => {
      rows.push(r)
      const res = rows.length === 1 ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'one_on_one_kind' column" } } : { data: { id: 'e9' }, error: null }
      return { select: () => ({ single: () => Promise.resolve(res) }) }
    })
    const attendees = vi.fn().mockResolvedValue({ error: null })
    const sb = { from: vi.fn((t: string) => (t === 'calendar_events' ? { insert } : { insert: attendees })) } as never
    const id = await createEvent(sb, 'g', { kind: 'one_on_one', oneOnOneKind: 'interview', title: 'Entretien', startsAt: 'a', endsAt: 'b', attendeeScope: 'custom', attendeeUserIds: ['m', 'p'] })
    expect(id).toBe('e9')
    expect(rows[0]).toMatchObject({ kind: 'one_on_one', one_on_one_kind: 'interview' })
    expect(rows[1]).not.toHaveProperty('one_on_one_kind')
    const scrimRows: unknown[] = []
    const sb2 = { from: vi.fn(() => ({ insert: (r: unknown) => { scrimRows.push(r); return { select: () => ({ single: () => Promise.resolve({ data: { id: 's' }, error: null }) }) } } })) } as never
    await createEvent(sb2, 'g', { kind: 'scrim', oneOnOneKind: 'interview', title: 'Scrim', startsAt: 'a', endsAt: 'b' })
    expect(scrimRows[0]).not.toHaveProperty('one_on_one_kind')
  })

  it('an event becoming a 1:1 gets its participants before its kind; another event the other way round', async () => {
    const order: string[] = []
    const sb = {
      from: vi.fn((t: string) => ({
        update: (r: { kind: string }) => ({ eq: () => { order.push(`row:${r.kind}`); return Promise.resolve({ error: null }) } }),
        delete: () => ({ eq: () => { order.push('clear'); return Promise.resolve({ error: null }) } }),
        insert: () => { order.push(`attendees:${t}`); return Promise.resolve({ error: null }) },
      })),
    } as never
    await updateEvent(sb, 'e', { kind: 'one_on_one', title: 'x', startsAt: 'a', endsAt: 'b', attendeeScope: 'custom', attendeeUserIds: ['c', 'p'] })
    expect(order).toEqual(['clear', 'attendees:calendar_event_attendees', 'row:one_on_one'])
    order.length = 0
    await updateEvent(sb, 'e', { kind: 'meeting', title: 'x', startsAt: 'a', endsAt: 'b', attendeeScope: 'whole_team', attendeeUserIds: ['a', 'b', 'c'] })
    expect(order).toEqual(['row:meeting', 'clear', 'attendees:calendar_event_attendees'])
  })

  it('a third participant refused by the server reads ONE_ON_ONE_MAX_2', async () => {
    const sb = {
      from: vi.fn(() => ({
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
        delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
        insert: () => Promise.resolve({ error: { code: '23514', message: 'ONE_ON_ONE_MAX_2' } }),
      })),
    } as never
    await expect(updateEvent(sb, 'e', { kind: 'one_on_one', title: 'x', startsAt: 'a', endsAt: 'b', attendeeUserIds: ['a', 'b', 'c'] })).rejects.toThrow('ONE_ON_ONE_MAX_2')
  })
})

describe('calendarCore: the requests', () => {
  it('a request sends its type, people and notes when set, and again without them before the migration', async () => {
    const rows: Record<string, unknown>[] = []
    const insert = vi.fn((r: Record<string, unknown>) => {
      rows.push(r)
      const res = rows.length === 1 ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'kind' column" } } : { data: { id: 'r1' }, error: null }
      return { select: () => ({ single: () => Promise.resolve(res) }) }
    })
    const sb = { from: vi.fn(() => ({ insert })) } as never
    const id = await createEventRequest(sb, 'g', { eventName: 'Coaching', peopleConcerned: [], kind: 'one_on_one', oneOnOneKind: 'coaching', attendeeUserIds: ['coach'], notes: '  mid-game  ' })
    expect(id).toBe('r1')
    expect(rows[0]).toMatchObject({ kind: 'one_on_one', one_on_one_kind: 'coaching', attendee_user_ids: ['coach'], notes: 'mid-game' })
    expect(Object.keys(rows[1]).sort()).toEqual(['event_name', 'group_id', 'people_concerned', 'preferred_end', 'preferred_start'])
  })

  it('an older request (no Lot 25 field) is sent as before', async () => {
    const rows: Record<string, unknown>[] = []
    const sb = { from: vi.fn(() => ({ insert: (r: Record<string, unknown>) => { rows.push(r); return { select: () => ({ single: () => Promise.resolve({ data: { id: 'r' }, error: null }) }) } } })) } as never
    await createEventRequest(sb, 'g', { eventName: 'Scrim', peopleConcerned: ['Kael'] })
    expect(rows).toHaveLength(1)
    expect(rows[0]).not.toHaveProperty('kind')
  })

  it('lists the requests with their Lot 25 fields', async () => {
    const r = {
      id: 'r', group_id: 'g', requested_by: 'p', event_name: 'Entretien', people_concerned: [], preferred_start: 'a', preferred_end: 'b', status: 'cancelled', created_at: 't',
      kind: 'one_on_one', one_on_one_kind: 'interview', attendee_user_ids: ['m'], notes: null, event_id: null, handled_by: 'p', handled_at: 'h', decline_reason: null,
    }
    const sb = { from: vi.fn(() => chain({ data: [r], error: null })) } as never
    const [out] = await listEventRequests(sb, 'g')
    expect(out).toMatchObject({ status: 'cancelled', kind: 'one_on_one', oneOnOneKind: 'interview', attendeeUserIds: ['m'], handledBy: 'p', eventId: null })
  })

  it('places, refuses and withdraws through the RPCs, with their error codes', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ data: 'e1', error: null })
      .mockResolvedValueOnce({ data: null, error: { code: '55000', message: 'ALREADY_HANDLED' } })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: 'P0002', message: 'NOT_FOUND' } })
    const sb = { rpc } as never
    const event = { kind: 'one_on_one' as const, title: 'Coaching', startsAt: 'a', endsAt: 'b', attendeeUserIds: ['c', 'p'] }
    expect(await scheduleEventRequest(sb, 'r', event)).toBe('e1')
    expect(rpc.mock.calls[0]).toEqual(['schedule_event_request', {
      p_request: 'r',
      p_event: { kind: 'one_on_one', one_on_one_kind: 'coaching', title: 'Coaching', starts_at: 'a', ends_at: 'b', notes: null, attendee_scope: 'custom', attendee_user_ids: ['c', 'p'] },
    }])
    await expect(scheduleEventRequest(sb, 'r', event)).rejects.toThrow('ALREADY_HANDLED')
    await declineEventRequest(sb, 'r', '   ')
    expect(rpc.mock.calls[2]).toEqual(['decline_event_request', { p_request: 'r', p_reason: null }])
    await expect(cancelEventRequest(sb, 'r')).rejects.toThrow('NOT_FOUND')
  })
})

describe('the Coaching page writers (teamFollowupCore.getAccess)', () => {
  const sbOf = (member: unknown, group: unknown = null, memberError: unknown = null) => ({
    from: vi.fn((t: string) => (t === 'groups' ? chain({ data: group, error: null }) : chain({ data: member, error: memberError }))),
  }) as never

  it('head coach and referent manager write; the assistant coach and another manager read', async () => {
    expect(await getAccess(sbOf({ role: 'coach', staff_roles: [], coach_level: 'head' }), 'g', 'u')).toEqual({ canEdit: true, canView: true })
    expect(await getAccess(sbOf({ role: 'coach', staff_roles: [], coach_level: 'assistant' }), 'g', 'u')).toEqual({ canEdit: false, canView: true })
    expect(await getAccess(sbOf({ role: 'manager', staff_roles: [], coach_level: null }, { referent_manager: 'u' }), 'g', 'u')).toEqual({ canEdit: true, canView: true })
    expect(await getAccess(sbOf({ role: 'manager', staff_roles: [], coach_level: null }, { referent_manager: 'someone' }), 'g', 'u')).toEqual({ canEdit: false, canView: true })
  })
})

describe("the owner's RPCs (collabCore)", () => {
  it('sets a coach level and the referent, with their error codes', async () => {
    const rpc = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'NOT_A_COACH' } })
      .mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'NOT_A_MANAGER' } })
    const sb = { rpc } as never
    await setMemberCoachLevel(sb, 'g', 'u', 'assistant')
    expect(rpc.mock.calls[0]).toEqual(['set_member_coach_level', { p_group: 'g', p_user: 'u', p_level: 'assistant' }])
    await expect(setMemberCoachLevel(sb, 'g', 'u', 'head')).rejects.toThrow('NOT_A_COACH')
    await setReferentManager(sb, 'g', null)
    expect(rpc.mock.calls[2]).toEqual(['set_referent_manager', { p_group: 'g', p_user: null }])
    await expect(setReferentManager(sb, 'g', 'u')).rejects.toThrow('NOT_A_MANAGER')
  })
})

describe('clock format (Lot 25)', () => {
  it("'auto' follows the language; a choice wins; anything else is 'auto'", () => {
    expect(resolveClockFormat('auto', 'fr')).toBe('24h')
    expect(resolveClockFormat('auto', 'en-US')).toBe('12h')
    expect(resolveClockFormat('12h', 'fr')).toBe('12h')
    expect(normalizeClockFormat('"24h"')).toBe('24h')
    expect(normalizeClockFormat('nope')).toBe('auto')
    expect(clockOptions('24h', 'en')).toMatchObject({ hourCycle: 'h23' })
  })

  it('formats a time and an axis hour', () => {
    const at = new Date(2026, 11, 4, 21, 30)
    expect(formatClock(at, '24h', 'fr')).toBe('21:30')
    expect(formatClock(at, '12h', 'en')).toMatch(/^9:30\s?PM$/)
    expect(formatAxisHour(21, '24h', 'fr')).toBe('21h')
    expect(formatAxisHour(0, '12h', 'fr')).toBe('12 AM')
    expect(formatAxisHour(13, 'auto', 'en')).toBe('1 PM')
  })

  it('the web keeps it in localStorage, and survives a storage that throws', () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
    writeClockFormatLocal('12h', storage)
    expect(readClockFormatLocal(storage)).toBe('12h')
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readClockFormatLocal(broken)).toBe('auto')
    expect(() => writeClockFormatLocal('24h', broken)).not.toThrow()
  })
})

describe('the migration file (20261204150000_planning_staff_roles)', () => {
  const root = join(__dirname, '..', '..')
  const sql = readFileSync(join(root, 'supabase/migrations/20261204150000_planning_staff_roles.sql'), 'utf8')
  const rollback = readFileSync(join(root, 'supabase/rollback/20261204150000_rollback.sql'), 'utf8')
  const fnsCreated = [...sql.matchAll(/create or replace function ((?:public|private)\.\w+)\(([^)]*)\)/g)].map((m) => m[1])

  it('every security definer function pins its search_path', () => {
    for (const m of sql.matchAll(/create or replace function [\s\S]*?\$\$;/g)) {
      if (/security definer/.test(m[0])) expect(m[0]).toMatch(/set search_path = ''/)
    }
  })

  it('no public RPC is left executable by anon; the new ones are granted to authenticated', () => {
    for (const f of ['set_member_coach_level', 'set_referent_manager', 'schedule_event_request', 'decline_event_request', 'cancel_event_request']) {
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon;`))
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to authenticated;`))
    }
  })

  it('keeps the assistant coach out of the Management RPCs, and the lineup out of his guests', () => {
    const body = (name: string) => sql.slice(sql.indexOf(`function public.${name}(`), sql.indexOf('$$;', sql.indexOf(`function public.${name}(`)))
    for (const f of ['create_group_invite', 'set_weekly_load_threshold', 'link_roster_member', 'update_match_detail']) {
      expect(body(f)).toContain('private.is_full_staff(')
      expect(body(f)).not.toContain('private.is_group_staff(')
    }
    for (const f of ['add_group_guest', 'update_group_guest', 'remove_group_guest']) expect(body(f)).toContain('private.can_manage_trials(')
    expect(body('add_group_guest')).toMatch(/p_lineup is not null and not private\.can_manage_roster/)
    expect(body('update_group_guest')).toMatch(/p_patch \? 'lineup'[\s\S]*not private\.can_manage_roster/)
    // Cyber L1: a starter's or sub's guest stays the roster's, edited or removed.
    expect(body('update_group_guest')).toMatch(/v_row\.lineup is not null or/)
    expect(body('remove_group_guest')).toMatch(/v_lineup is not null and not private\.can_manage_roster/)
  })

  it('Cyber L2: a client writes a request\'s status only, and a handled status never changes', () => {
    expect(sql).toContain('revoke update on public.calendar_event_requests from anon, authenticated;')
    expect(sql).toContain('grant update (status) on public.calendar_event_requests to authenticated;')
    expect(sql).toMatch(/old\.status <> 'pending' and new\.status is distinct from old\.status[\s\S]*ALREADY_HANDLED/)
    expect(rollback).toContain('drop trigger if exists calendar_event_requests_status_guard')
    expect(rollback.indexOf('drop trigger if exists calendar_event_requests_status_guard')).toBeLessThan(rollback.indexOf("set status = 'declined' where status = 'cancelled'"))
  })

  it('the rollback drops what the migration adds and restores what it replaces', () => {
    const added = ['private.coach_level_of', 'private.is_head_coach', 'private.is_assistant_coach', 'private.is_referent_manager', 'private.is_full_staff',
      'private.can_manage_trials', 'private.can_manage_tasks', 'private.all_group_members', 'private.check_one_on_one_size', 'private.one_on_one_size_trigger',
      'private.calendar_events_one_on_one_kind', 'private.group_members_coach_level', 'private.group_members_forget_referent',
      'public.set_member_coach_level', 'public.set_referent_manager', 'public.schedule_event_request', 'public.decline_event_request', 'public.cancel_event_request']
    for (const f of added) {
      expect(fnsCreated).toContain(f)
      expect(rollback).toContain(`drop function if exists ${f}(`)
    }
    for (const f of ['private.can_edit_calendar', 'private.can_manage_session', 'private.can_manage_roster', 'private.can_manage_followup',
      'public.notify_calendar_event_request', 'public.create_group_invite', 'public.add_group_guest', 'public.update_match_detail']) {
      expect(rollback).toContain(`create or replace function ${f}(`)
    }
    for (const c of ['coach_level', 'referent_manager', 'one_on_one_kind', 'attendee_user_ids', 'decline_reason']) expect(rollback).toContain(c)
    expect(rollback.trim().endsWith('commit;')).toBe(true)
  })
})
