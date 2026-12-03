import { describe, it, expect, vi } from 'vitest'
import {
  addKpi, addResource, agendaItemsPayload, agendaStateOf, createPoint, getAccess, getAgenda, getAttendance, getOverview, getWeeks,
  getAgendaOpenRates, listSessions, listVodMoments, markAgendaOpened, markResourceSeen, normalizeResourceUrl, resourceKindOf, saveAgenda, setCoachWeek, setMyWeek, staleDaysOf, updatePoint, weekStartOf,
} from '../../src/lib/teamFollowupCore'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-03T12:00:00Z')

/** A query builder stub: every filter returns itself, awaiting it (or maybeSingle / single) gives `result`. */
function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'limit', 'in', 'gte', 'lte', 'neq', 'not', 'overlaps']) c[m] = vi.fn().mockReturnValue(c)
  c.maybeSingle = vi.fn().mockResolvedValue(result)
  c.single = vi.fn().mockResolvedValue(result)
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}
const ok = (data: unknown) => chain({ data, error: null })
const sbOf = (tables: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({ from: vi.fn((t: string) => tables[t] ?? ok([])), ...extra }) as never

describe('pure helpers', () => {
  it('staleDaysOf: 14 days or more without news, unless reached', () => {
    expect(staleDaysOf(new Date(NOW - 13 * DAY).toISOString(), 'in_progress', NOW)).toBeNull()
    expect(staleDaysOf(new Date(NOW - 14 * DAY).toISOString(), 'in_progress', NOW)).toBe(14)
    expect(staleDaysOf(new Date(NOW - 20 * DAY).toISOString(), 'todo', NOW)).toBe(20)
    expect(staleDaysOf(new Date(NOW - 40 * DAY).toISOString(), 'reached', NOW)).toBeNull()
    expect(staleDaysOf(new Date(NOW - 40 * DAY).toISOString(), 'dropped', NOW)).toBeNull()
    expect(staleDaysOf(null, 'todo', NOW)).toBeNull()
    expect(staleDaysOf('not a date', 'todo', NOW)).toBeNull()
  })

  it('normalizeResourceUrl: http(s) only, no credentials, no spaces, 2048 max', () => {
    expect(normalizeResourceUrl('  https://www.youtube.com/watch?v=abc ')).toBe('https://www.youtube.com/watch?v=abc')
    expect(normalizeResourceUrl('http://example.com/guide')).toBe('http://example.com/guide')
    for (const bad of ['javascript:alert(1)', 'ftp://x.com', 'https://user:pw@x.com', 'https://x.com/a b', 'data:text/html,hi', '', 'x.com',
      `https://x.com/${'a'.repeat(2048)}`]) {
      expect(() => normalizeResourceUrl(bad), bad).toThrow('INVALID')
    }
  })

  it('resourceKindOf spots YouTube hosts', () => {
    expect(resourceKindOf('https://youtu.be/abc')).toBe('youtube')
    expect(resourceKindOf('https://m.youtube.com/watch?v=1')).toBe('youtube')
    expect(resourceKindOf('https://youtube.com.evil.io/x')).toBe('link')
    expect(resourceKindOf('https://mobalytics.gg')).toBe('link')
  })

  it('weekStartOf gives the local Monday', () => {
    expect(weekStartOf(new Date(2026, 11, 3))).toBe('2026-11-30') // Thursday
    expect(weekStartOf(new Date(2026, 10, 30))).toBe('2026-11-30') // Monday itself
    expect(weekStartOf(new Date(2026, 11, 6, 23, 30))).toBe('2026-11-30') // Sunday night
  })

  it('agendaStateOf: empty, draft, ready', () => {
    expect(agendaStateOf(null)).toBe('empty')
    expect(agendaStateOf({ items: [], visibleToPlayers: true })).toBe('empty')
    expect(agendaStateOf({ items: [{} as never], visibleToPlayers: false })).toBe('draft')
    expect(agendaStateOf({ items: [{} as never], visibleToPlayers: true })).toBe('ready')
  })

  it('agendaItemsPayload keeps the order and only the reference each kind needs', () => {
    const P = '11111111-1111-4111-8111-111111111111'
    expect(agendaItemsPayload([
      { kind: 'text', label: ' Draft ', durationMin: 10 },
      { kind: 'point', pointId: P },
      { kind: 'vod', vodSessionId: P, vodAtSec: 754, label: 'Baron call' },
    ])).toEqual([
      { kind: 'text', label: 'Draft', duration_min: 10, point_id: null, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null },
      { kind: 'point', label: null, duration_min: null, point_id: P, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null },
      { kind: 'vod', label: 'Baron call', duration_min: null, point_id: null, resource_id: null, note_id: null, vod_session_id: P, vod_at_sec: 754 },
    ].map((x) => ({ ...x, watch_before: false })))
    expect(agendaItemsPayload([{ kind: 'resource', resourceId: P, watchBefore: true }])[0]).toMatchObject({ resource_id: P, watch_before: true })
    expect(() => agendaItemsPayload([{ kind: 'text', label: '   ' }])).toThrow('INVALID')
    expect(() => agendaItemsPayload([{ kind: 'text', label: 'x', durationMin: 0 }])).toThrow('INVALID')
    expect(() => agendaItemsPayload([{ kind: 'vod', vodSessionId: P, vodAtSec: -1 }])).toThrow('INVALID')
    expect(() => agendaItemsPayload(Array(41).fill({ kind: 'text', label: 'x' }))).toThrow('INVALID')
  })
})

describe('getAccess', () => {
  it('coach and owner edit; manager and analyst only read; a player does neither', async () => {
    const as = (row: unknown) => sbOf({ group_members: ok(row) })
    expect(await getAccess(as({ role: 'coach', staff_roles: [] }), 'g', 'u')).toEqual({ canEdit: true, canView: true })
    expect(await getAccess(as({ role: 'owner', staff_roles: [] }), 'g', 'u')).toEqual({ canEdit: true, canView: true })
    expect(await getAccess(as({ role: 'manager', staff_roles: [] }), 'g', 'u')).toEqual({ canEdit: false, canView: true })
    expect(await getAccess(as({ role: 'player', staff_roles: ['analyst'] }), 'g', 'u')).toEqual({ canEdit: false, canView: true })
    expect(await getAccess(as({ role: 'player', staff_roles: ['coach'] }), 'g', 'u')).toEqual({ canEdit: true, canView: true })
    expect(await getAccess(as({ role: 'player', staff_roles: [] }), 'g', 'u')).toEqual({ canEdit: false, canView: false })
    expect(await getAccess(as(null), 'g', 'u')).toEqual({ canEdit: false, canView: false })
  })
})

describe('getOverview', () => {
  const point = (id: string, status: string) => ({ id, group_id: 'g', title: id, status, due_on: null, kpi_key: 'visionScore', created_by: 'c', created_at: 't', updated_at: 't' })

  it('staff: « sans nouvelle » from the news rows; note authors named; resource kinds', async () => {
    const sb = sbOf({
      team_followup_points: ok([point('p1', 'in_progress'), point('p2', 'todo'), point('p3', 'reached')]),
      team_followup_point_news: ok([
        { point_id: 'p1', last_news_at: new Date(NOW - 16 * DAY).toISOString(), last_news_kind: 'note' },
        { point_id: 'p2', last_news_at: new Date(NOW - 2 * DAY).toISOString(), last_news_kind: 'created' },
        { point_id: 'p3', last_news_at: new Date(NOW - 60 * DAY).toISOString(), last_news_kind: 'status' },
      ]),
      team_followup_notes: ok([{ id: 'n1', group_id: 'g', point_id: 'p1', body: 'b', staff_only: true, created_by: 'c', created_at: 't', updated_at: 't' }]),
      team_followup_kpis: ok([{ id: 'k1', group_id: 'g', kpi_key: 'visionScore', source: 'collective', target: '1.50', pinned_on: '2026-11-10', created_by: 'c', created_at: 't', updated_at: 't' }]),
      team_followup_resources: ok([{ id: 'r1', group_id: 'g', url: 'https://www.youtube.com/watch?v=x', title: 'Vid', duration_min: 18, note_id: 'n1', point_id: null, created_by: 'c', created_at: 't' }]),
      group_members: ok([{ user_id: 'c', display_name: 'Coach Rook' }]),
    })
    const o = await getOverview(sb, 'g', NOW)
    expect(o.points.map((p) => [p.id, p.staleDays, p.lastNewsKind])).toEqual([['p1', 16, 'note'], ['p2', null, 'created'], ['p3', null, 'status']])
    expect(o.notes[0]).toMatchObject({ staffOnly: true, createdByName: 'Coach Rook', pointId: 'p1' })
    expect(o.kpis[0]).toMatchObject({ target: 1.5, pinnedOn: '2026-11-10', source: 'collective' })
    expect(o.resources[0]).toMatchObject({ kind: 'youtube', host: 'youtube.com', durationMin: 18, noteId: 'n1' })
  })

  it('player: no news rows (RLS), so no « sans nouvelle » and no last news', async () => {
    const sb = sbOf({ team_followup_points: ok([point('p1', 'in_progress')]), team_followup_point_news: ok([]) })
    const o = await getOverview(sb, 'g', NOW)
    expect(o.points[0]).toMatchObject({ staleDays: null, lastNewsAt: null, lastNewsKind: null, status: 'in_progress' })
  })

  it('maps a permission error to FORBIDDEN', async () => {
    const sb = sbOf({ team_followup_points: chain({ data: null, error: { message: 'permission denied for table', code: '42501' } }) })
    await expect(getOverview(sb, 'g')).rejects.toThrow('FORBIDDEN')
  })
})

describe('getWeeks', () => {
  const now = new Date(2026, 11, 3)
  const rows = [
    { week_start: '2026-11-30', user_id: 'me', rating: 4, word: 'focus', updated_at: 't' },
    { week_start: '2026-11-30', user_id: 'p2', rating: 3, word: null, updated_at: 't' },
    { week_start: '2026-11-30', user_id: 'p3', rating: 2, word: 'tilt', updated_at: 't' },
    { week_start: '2026-11-23', user_id: 'p2', rating: 5, word: 'top', updated_at: 't' },
  ]

  it('staff (an analyst too): the anonymous aggregate of the RPC, the coach entry, newest week first', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [
      { r_week_start: '2026-11-30', r_responses: 3, r_average: '3.0', r_words: ['focus', 'tilt'], r_players: 5 },
      { r_week_start: '2026-11-23', r_responses: 1, r_average: '5.0', r_words: ['top'], r_players: 5 },
    ], error: null })
    const sb = sbOf({
      group_members: ok({ role: 'player', staff_roles: ['analyst'] }),
      team_followup_weekly_coach: ok([{ week_start: '2026-11-30', rating: null, word: null, skipped: true, updated_at: 't' }]),
      team_followup_weekly_player: ok([]),
    }, { rpc })
    const weeks = await getWeeks(sb, 'g', 'me', 3, now)
    expect(rpc).toHaveBeenCalledWith('team_followup_weekly_summary', { p_group: 'g', p_from: '2026-11-16' })
    expect(weeks.map((w) => w.weekStart)).toEqual(['2026-11-30', '2026-11-23', '2026-11-16'])
    expect(weeks[0].players).toEqual({ responses: 3, players: 5, average: 3, words: ['focus', 'tilt'] })
    expect(weeks[0].coach).toMatchObject({ skipped: true, rating: null })
    expect(weeks[1].players).toEqual({ responses: 1, players: 5, average: 5, words: ['top'] })
    expect(weeks[2]).toMatchObject({ players: { responses: 0, players: 5, average: null, words: [] }, coach: null, mine: null })
  })

  it('player: only their own answer, never a summary nor the coach entry', async () => {
    const rpc = vi.fn()
    const coach = ok([{ week_start: '2026-11-30', rating: 4, word: 'x', skipped: false, updated_at: 't' }])
    const sb = sbOf({
      group_members: ok({ role: 'player', staff_roles: [] }),
      team_followup_weekly_coach: coach,
      team_followup_weekly_player: ok(rows.filter((r) => r.user_id === 'me')),
    }, { rpc })
    const [w] = await getWeeks(sb, 'g', 'me', 1, now)
    expect(rpc).not.toHaveBeenCalled()
    expect(coach.select).not.toHaveBeenCalled()
    expect(w).toEqual({ weekStart: '2026-11-30', coach: null, players: null, mine: { rating: 4, word: 'focus', updatedAt: 't' } })
  })
})

describe('writes', () => {
  it('createPoint trims, defaults to todo and checks before the round trip', async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'p1' }, error: null }) }) }))
    const sb = sbOf({ team_followup_points: { insert } })
    expect(await createPoint(sb, 'g', { title: '  Vision mid  ', dueOn: '2026-12-15', kpiKey: 'visionScore' })).toBe('p1')
    expect(insert).toHaveBeenCalledWith({ group_id: 'g', title: 'Vision mid', status: 'todo', due_on: '2026-12-15', kpi_key: 'visionScore' })
    await expect(createPoint(sb, 'g', { title: '' })).rejects.toThrow('INVALID')
    await expect(createPoint(sb, 'g', { title: 'x', dueOn: '15/12/2026' })).rejects.toThrow('INVALID')
    await expect(createPoint(sb, 'g', { title: 'x', kpiKey: 'bad key' })).rejects.toThrow('INVALID')
    await expect(createPoint(sb, 'g', { title: 'x', status: 'done' as never })).rejects.toThrow('INVALID')
    expect(insert).toHaveBeenCalledTimes(1)
  })

  it('maps the cap and the checks of the database', async () => {
    const failing = (error: unknown) => sbOf({ team_followup_points: { insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error }) }) }) } })
    await expect(createPoint(failing({ message: 'LIMIT_REACHED', code: 'P0001' }), 'g', { title: 'x' })).rejects.toThrow('LIMIT_REACHED')
    await expect(createPoint(failing({ message: 'new row violates check constraint', code: '23514' }), 'g', { title: 'x' })).rejects.toThrow('INVALID')
    await expect(createPoint(failing({ message: 'new row violates row-level security policy', code: '42501' }), 'g', { title: 'x' })).rejects.toThrow('FORBIDDEN')
  })

  it('updatePoint sends only the given fields, and nothing for an empty patch', async () => {
    const eq = vi.fn().mockResolvedValue({ error: null })
    const update = vi.fn(() => ({ eq }))
    const sb = sbOf({ team_followup_points: { update } })
    await updatePoint(sb, 'p1', { status: 'reached', dueOn: null })
    expect(update).toHaveBeenCalledWith({ status: 'reached', due_on: null })
    await updatePoint(sb, 'p1', {})
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('addKpi defaults « point posé » to today; addResource refuses a non-http link', async () => {
    const insert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'x' }, error: null }) }) }))
    const sb = sbOf({ team_followup_kpis: { insert }, team_followup_resources: { insert } })
    await addKpi(sb, 'g', { kpiKey: 'csPerMin', source: 'sheet', target: 8 }, '2026-12-03')
    expect(insert).toHaveBeenLastCalledWith({ group_id: 'g', kpi_key: 'csPerMin', source: 'sheet', target: 8, pinned_on: '2026-12-03' })
    await expect(addKpi(sb, 'g', { kpiKey: 'x', source: 'other' as never })).rejects.toThrow('INVALID')
    await expect(addResource(sb, 'g', { url: 'javascript:alert(1)', title: 'x' })).rejects.toThrow('INVALID')
    await addResource(sb, 'g', { url: 'https://youtu.be/a', title: 'Wave', pointId: 'p1' })
    expect(insert).toHaveBeenLastCalledWith({ group_id: 'g', url: 'https://youtu.be/a', title: 'Wave', duration_min: null, note_id: null, point_id: 'p1' })
    await expect(addResource(sb, 'g', { url: 'https://youtu.be/a', title: 'Wave', durationMin: 0 })).rejects.toThrow('INVALID')
  })

  it('weekly entries: Monday only, rating 1-5, skipped clears the rating', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const sb = sbOf({ team_followup_weekly_coach: { upsert }, team_followup_weekly_player: { upsert } })
    await setCoachWeek(sb, 'g', '2026-11-30', { skipped: true })
    expect(upsert).toHaveBeenLastCalledWith({ group_id: 'g', week_start: '2026-11-30', rating: null, word: null, skipped: true }, { onConflict: 'group_id,week_start' })
    await setMyWeek(sb, 'g', 'me', '2026-11-30', { rating: 4, word: ' ok ' })
    expect(upsert).toHaveBeenLastCalledWith({ group_id: 'g', week_start: '2026-11-30', user_id: 'me', rating: 4, word: 'ok' }, { onConflict: 'group_id,week_start,user_id' })
    await expect(setMyWeek(sb, 'g', 'me', '2026-12-01', { rating: 4 })).rejects.toThrow('INVALID') // a Tuesday
    await expect(setMyWeek(sb, 'g', 'me', '2026-11-30', { rating: 6 })).rejects.toThrow('INVALID')
    await expect(setCoachWeek(sb, 'g', '2026-11-30', { rating: 3, word: 'x'.repeat(41) })).rejects.toThrow('INVALID')
  })
})

describe('resource views', () => {
  it('marks my own view by upsert, and takes it back by delete', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const del = chain({ error: null })
    const sb = sbOf({ team_followup_resource_views: { upsert, delete: () => del } })
    await markResourceSeen(sb, 'r1', 'me', true)
    expect(upsert).toHaveBeenCalledWith({ resource_id: 'r1', user_id: 'me' }, { onConflict: 'resource_id,user_id' })
    await markResourceSeen(sb, 'r1', 'me', false)
    expect(del.eq).toHaveBeenCalledWith('user_id', 'me')
  })
})

describe('Planning sessions, Assiduité, VOD moments', () => {
  it('listSessions: team kinds only, with the agenda state', async () => {
    const events = ok([
      { id: 'e1', title: 'Scrim', kind: 'scrim', starts_at: '2026-12-03T19:00:00Z', ends_at: '2026-12-03T22:00:00Z' },
      { id: 'e2', title: 'Review', kind: 'team_review', starts_at: '2026-12-04T19:00:00Z', ends_at: '2026-12-04T20:00:00Z' },
    ])
    const sb = sbOf({
      calendar_events: events,
      team_followup_agendas: ok([{ id: 'a1', group_id: 'g', event_id: 'e1', visible_to_players: true, created_by: 'c', updated_at: 't' }]),
      team_followup_agenda_items: ok([{ id: 'i1', agenda_id: 'a1', position: 0, kind: 'text', label: 'x', duration_min: 5, point_id: null, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null, watch_before: false }]),
    })
    const s = await listSessions(sb, 'g', NOW)
    expect(events.in).toHaveBeenCalledWith('kind', ['scrim', 'flex', 'tournament', 'meeting', 'team_review', 'warmup_draft'])
    expect(s.map((x) => [x.eventId, x.agendaState, x.visibleToPlayers])).toEqual([['e1', 'ready', true], ['e2', 'empty', false]])
  })

  it('getAttendance: agenda opened, resources seen, sheets of the week, presence on the last sessions', async () => {
    const sessions = (rows: unknown[]) => ok(rows)
    let teamSessionsCall = 0
    const weekSessions = sessions([{ id: 's1', status: 'ended', event_starts_at: 't' }, { id: 's2', status: 'ended', event_starts_at: 't' }])
    const heldSessions = sessions([{ id: 's1' }, { id: 's2' }, { id: 's0' }])
    const sb = {
      from: vi.fn((t: string) => {
        if (t === 'team_sessions') return teamSessionsCall++ === 0 ? weekSessions : heldSessions
        return ({
          group_members: ok([{ user_id: 'u1', display_name: 'Kael' }, { user_id: 'u2', display_name: 'Nyra' }]),
          team_followup_agendas: ok({ id: 'a1', visible_to_players: true }),
          team_followup_agenda_reads: ok([{ user_id: 'u1' }]),
          team_followup_agenda_items: ok([{ resource_id: 'r1' }]),
          team_followup_resource_views: ok([{ resource_id: 'r1', user_id: 'u1' }]),
          team_session_feedback: ok([{ session_id: 's1', user_id: 'u1' }, { session_id: 's2', user_id: 'u1' }, { session_id: 's1', user_id: 'u2' }]),
          team_session_attendance: ok([
            { session_id: 's1', user_id: 'u1', present: true }, { session_id: 's2', user_id: 'u1', present: true },
            { session_id: 's0', user_id: 'u1', present: true }, { session_id: 's1', user_id: 'u2', present: false },
          ]),
        } as Record<string, unknown>)[t]
      }),
    } as never
    const rows = await getAttendance(sb, 'g', 'e1', NOW)
    expect(rows).toEqual([
      { userId: 'u1', name: 'Kael', agendaOpened: true, watchBefore: { seen: 1, total: 1 }, sheets: { done: 2, total: 2 }, presence: { done: 3, total: 3 } },
      { userId: 'u2', name: 'Nyra', agendaOpened: false, watchBefore: { seen: 0, total: 1 }, sheets: { done: 1, total: 2 }, presence: { done: 0, total: 3 } },
    ])
  })

  it('getAttendance: no visible agenda gives agendaOpened null and nothing to see', async () => {
    const sb = sbOf({ group_members: ok([{ user_id: 'u1', display_name: null }]), team_followup_agendas: ok(null), team_sessions: ok([]) })
    expect(await getAttendance(sb, 'g', 'e1', NOW)).toEqual([
      { userId: 'u1', name: null, agendaOpened: null, watchBefore: { seen: 0, total: 0 }, sheets: { done: 0, total: 0 }, presence: { done: 0, total: 0 } },
    ])
  })

  it('getAgendaOpenRates: opened before the start / (visible agendas x players), per local week, oldest first', async () => {
    const now = new Date(2026, 11, 3, 12).getTime() // Thursday 3/12, week of 30/11
    const thisWeek = new Date(2026, 11, 1, 20).toISOString() // Tue 1/12 20:00
    const lastWeek = new Date(2026, 10, 25, 20).toISOString() // Wed 25/11
    const sb = sbOf({
      calendar_events: ok([{ id: 'e1', starts_at: thisWeek }, { id: 'e2', starts_at: lastWeek }, { id: 'e3', starts_at: lastWeek }]),
      group_members: ok([{ user_id: 'u1' }, { user_id: 'u2' }]),
      team_followup_agendas: ok([
        { id: 'a1', group_id: 'g', event_id: 'e1', visible_to_players: true, created_by: 'c', updated_at: 't' },
        { id: 'a2', group_id: 'g', event_id: 'e2', visible_to_players: true, created_by: 'c', updated_at: 't' },
        { id: 'a3', group_id: 'g', event_id: 'e3', visible_to_players: false, created_by: 'c', updated_at: 't' },
      ]),
      team_followup_agenda_items: ok([]),
      team_followup_agenda_reads: ok([
        { agenda_id: 'a1', user_id: 'u1', first_opened_at: new Date(2026, 11, 1, 10).toISOString(), last_opened_at: 't' },
        { agenda_id: 'a1', user_id: 'u2', first_opened_at: new Date(2026, 11, 1, 21).toISOString(), last_opened_at: 't' }, // after the start
        { agenda_id: 'a2', user_id: 'u1', first_opened_at: new Date(2026, 10, 24).toISOString(), last_opened_at: 't' },
        { agenda_id: 'a2', user_id: 'u2', first_opened_at: new Date(2026, 10, 24).toISOString(), last_opened_at: 't' },
        { agenda_id: 'a2', user_id: 'coach', first_opened_at: new Date(2026, 10, 24).toISOString(), last_opened_at: 't' }, // not a player
      ]),
    })
    expect(await getAgendaOpenRates(sb, 'g', 6, now)).toEqual([null, null, null, null, 1, 0.5])
    expect(await getAgendaOpenRates(sbOf({ calendar_events: ok([]), group_members: ok([{ user_id: 'u1' }]) }), 'g', 3, now)).toEqual([null, null, null])
  })

  it('listVodMoments: recent comments with a moment, named after their VOD', async () => {
    const sb = sbOf({
      vod_review_sessions: ok([{ id: 'v1', title: 'Scrim 30/11 G1' }]),
      vod_review_comments: ok([{ id: 'c1', session_id: 'v1', video_time_sec: 1445, body: 'teamfight au drake', created_at: 't' }]),
    })
    expect(await listVodMoments(sb, 'g')).toEqual([{ commentId: 'c1', vodSessionId: 'v1', sessionTitle: 'Scrim 30/11 G1', atSec: 1445, body: 'teamfight au drake', createdAt: 't' }])
    expect(await listVodMoments(sbOf({ vod_review_sessions: ok([]) }), 'g')).toEqual([])
  })
})

describe('agendas', () => {
  it('saveAgenda goes through the RPC with the snake_case lines', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'a1', error: null })
    const sb = sbOf({}, { rpc })
    expect(await saveAgenda(sb, 'e1', { visibleToPlayers: true, items: [{ kind: 'text', label: 'Intro', durationMin: 5 }] })).toBe('a1')
    expect(rpc).toHaveBeenCalledWith('save_team_followup_agenda', {
      p_event: 'e1', p_visible: true,
      p_items: [{ kind: 'text', label: 'Intro', duration_min: 5, point_id: null, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null, watch_before: false }],
    })
  })

  it('getAgenda hydrates the lines, their total duration and who opened it', async () => {
    const sb = sbOf({
      team_followup_agendas: ok({ id: 'a1', group_id: 'g', event_id: 'e1', visible_to_players: true, created_by: 'c', updated_at: 't' }),
      team_followup_agenda_items: ok([
        { id: 'i1', agenda_id: 'a1', position: 0, kind: 'text', label: 'Intro', duration_min: 5, point_id: null, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null, watch_before: false },
        { id: 'i2', agenda_id: 'a1', position: 1, kind: 'point', label: null, duration_min: 20, point_id: 'p1', resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null, watch_before: false },
      ]),
      team_followup_agenda_reads: ok([{ agenda_id: 'a1', user_id: 'p2', first_opened_at: 'f', last_opened_at: 'l' }]),
    })
    const a = await getAgenda(sb, 'e1')
    expect(a).toMatchObject({ id: 'a1', eventId: 'e1', totalMinutes: 25, opens: [{ userId: 'p2', firstOpenedAt: 'f', lastOpenedAt: 'l' }] })
    expect(a?.items.map((i) => i.kind)).toEqual(['text', 'point'])
    expect(await getAgenda(sbOf({ team_followup_agendas: ok(null) }), 'e1')).toBeNull()
  })

  it('markAgendaOpened upserts my own read only', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    await markAgendaOpened(sbOf({ team_followup_agenda_reads: { upsert } }), 'a1', 'me')
    expect(upsert).toHaveBeenCalledWith({ agenda_id: 'a1', user_id: 'me' }, { onConflict: 'agenda_id,user_id' })
  })
})
