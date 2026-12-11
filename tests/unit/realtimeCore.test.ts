import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { channelGroup, createRealtimeHub, joinsUnknownGroup, planChannels, publishedTables, REALTIME_TABLES, toRealtimeEvent, FALLBACK_POLL_MS, RETRY_DELAYS_MS, POLL_MIN_INTERVAL_MS, STABLE_RESET_MS, type RealtimeEvent, type RealtimeTimers } from '../../src/lib/realtimeCore'

const UID = '00000000-0000-0000-0000-000000000001'
const G1 = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'

/** A fake supabase-js client: records channels and lets the test drive their status and changes. */
function fakeClient() {
  const channels: Array<{ name: string; ons: Array<{ filter: any; cb: (p: any) => void }>; system: Array<(p: any) => void>; status?: (s: string) => void; removed: boolean }> = []
  const client = {
    channel(name: string) {
      const ch = { name, ons: [] as any[], system: [] as Array<(p: any) => void>, status: undefined as any, removed: false }
      channels.push(ch)
      const api = {
        on(t: string, filter: any, cb: (p: any) => void) { if (t === 'system') ch.system.push(cb); else ch.ons.push({ filter, cb }); return api },
        subscribe(cb?: (s: string) => void) { ch.status = cb; return api },
      }
      ;(api as any).__ch = ch
      return api
    },
    removeChannel(api: any) { api.__ch.removed = true },
  }
  const live = () => channels.filter((c) => !c.removed)
  const byName = (n: string) => live().filter((c) => c.name === n).at(-1)!
  /** What the server does when the bindings are accepted: SUBSCRIBED, then a postgres_changes system ok. */
  const confirm = (n: string) => { const c = byName(n); c.status!('SUBSCRIBED'); for (const cb of c.system) cb({ extension: 'postgres_changes', status: 'ok', message: 'Subscribed to PostgreSQL' }) }
  /** The publication is empty: SUBSCRIBED, then a system error, never CHANNEL_ERROR. */
  const refuse = (n: string) => { const c = byName(n); c.status!('SUBSCRIBED'); for (const cb of c.system) cb({ extension: 'postgres_changes', status: 'error', message: 'Unable to subscribe to changes with given parameters.' }) }
  return { client, channels, live, byName, confirm, refuse }
}

/** Manual timers. */
function fakeTimers() {
  let t = 0
  const jobs: Array<{ at: number; fn: () => void; every?: number; id: number }> = []
  let seq = 0
  const timers: RealtimeTimers = {
    now: () => t,
    setTimeout: (fn, ms) => { const id = ++seq; jobs.push({ at: t + ms, fn, id }); return id },
    clearTimeout: (h) => { const i = jobs.findIndex((j) => j.id === h); if (i >= 0) jobs.splice(i, 1) },
    setInterval: (fn, ms) => { const id = ++seq; jobs.push({ at: t + ms, fn, every: ms, id }); return id },
    clearInterval: (h) => { const i = jobs.findIndex((j) => j.id === h); if (i >= 0) jobs.splice(i, 1) },
  }
  const advance = (ms: number) => {
    const end = t + ms
    for (;;) {
      jobs.sort((a, b) => a.at - b.at)
      const next = jobs[0]
      if (!next || next.at > end) break
      t = next.at
      if (next.every) next.at += next.every
      else jobs.shift()
      next.fn()
    }
    t = end
  }
  return { timers, advance, pending: () => jobs.length }
}

/** The existing tests: channels open at once, no jitter (retryDelay(n, 0.5) = RETRY_DELAYS_MS[n]). */
const SYNC = { joinSpacingMs: 0, random: () => 0.5 }

/** Confirms every channel of the user and these groups (core, shared and draftlib sets). */
const confirmAll = (f: ReturnType<typeof fakeClient>, groups: string[]) => {
  for (const n of [`user:${UID}`, `user-shared:${UID}`, ...groups.flatMap((g) => [`group:${g}`, `group-shared:${g}`, `group-draftlib:${g}`])]) f.confirm(n)
}

describe('realtime channels plan', () => {
  it('one channel for the user, one per group, filtered (core set), and the same pair for the shared set', () => {
    const plan = planChannels(UID, [G2, G1, G1])
    expect(plan.map((p) => p.name)).toEqual([
      `user:${UID}`, `group:${G1}`, `group:${G2}`,
      `user-shared:${UID}`, `group-shared:${G1}`, `group-shared:${G2}`,
      `group-draftlib:${G1}`, `group-draftlib:${G2}`,
    ])
    expect(plan[0].tables).toEqual([
      { table: 'notifications', topic: 'notifications', filter: `user_id=eq.${UID}` },
      { table: 'calendar_event_responses', topic: 'calendar' },
      { table: 'team_session_reviews', topic: 'team_session_reviews' },
    ])
    expect(plan[1].tables.map((t) => [t.table, t.filter])).toEqual([
      ['team_sessions', `group_id=eq.${G1}`], ['calendar_events', `group_id=eq.${G1}`],
    ])
  })

  it('never puts an unsafe id in a filter', () => {
    expect(planChannels('x,or(1=1)', [])).toEqual([])
    expect(planChannels(UID, ['g1),or(true']).map((p) => p.name)).toEqual([`user:${UID}`, `user-shared:${UID}`])
  })

  it('shared set (29/11): every group table is filtered on its group, nothing unfiltered there', () => {
    const plan = planChannels(UID, [G1])
    const group = plan.find((p) => p.name === `group-shared:${G1}`)!
    expect(group.tables.every((t) => t.filter === `group_id=eq.${G1}`)).toBe(true)
    expect(group.tables.map((t) => t.table)).toEqual(expect.arrayContaining(['team_rosters', 'team_scouting', 'scrims', 'tasks', 'staff_notes']))
    // The user channel: the tables RLS alone scopes (the Lobby's groups row, session content, VOD…).
    const user = plan.find((p) => p.name === `user-shared:${UID}`)!
    expect(user.tables.find((t) => t.table === 'groups')).toEqual({ table: 'groups', topic: 'members' })
    expect(user.tables.filter((t) => !t.filter).map((t) => t.table)).toEqual(expect.arrayContaining(['groups', 'team_session_games', 'team_session_attendance', 'vod_review_comments', 'calendar_event_attendees']))
    // Core channels unchanged: an app before the shared migration keeps them.
    expect(plan.find((p) => p.name === `group:${G1}`)!.tables.map((t) => t.table)).toEqual(['team_sessions', 'calendar_events'])
  })

  it('channel count: 2 + 3 per group (lot 7: draftlib), the same bindings count whatever the group', () => {
    expect(planChannels(UID, [])).toHaveLength(2)
    expect(planChannels(UID, [G1, G2])).toHaveLength(8)
    expect(planChannels(UID, [G1]).find((p) => p.name === `group-draftlib:${G1}`)!.tables).toEqual([
      { table: 'draft_answers', topic: 'team', filter: `group_id=eq.${G1}` }, { table: 'draft_compositions', topic: 'team', filter: `group_id=eq.${G1}` },
    ])
    const bindings = (gids: string[]) => planChannels(UID, gids).reduce((n, p) => n + p.tables.length * 2, 0)
    expect(bindings([G1, G2]) - bindings([G1])).toBe(bindings([G1]) - bindings([]))
  })

  it('left out on purpose: sync_records, team_pool_entries, wellbeing_checkins, group_members (Cyber M1)', () => {
    for (const t of ['sync_records', 'team_pool_entries', 'wellbeing_checkins', 'group_members']) expect(publishedTables()).not.toContain(t)
    expect(REALTIME_TABLES.some((t) => t.table === 'group_members')).toBe(false)
  })

  it('Cyber M1: the migration takes SELECT from anon on the seven user-keyed tables, the rollback gives six back', () => {
    const read = (file: string) => readFileSync(join(__dirname, '../../supabase', file), 'utf-8')
    const tablesIn = (sql: string, from: string, to: string) => {
      const start = sql.indexOf(from)
      return [...sql.slice(start, sql.indexOf(to, start)).matchAll(/public.([a-z_]+)/g)].map((m) => m[1]).sort()
    }
    const keyed = ['calendar_event_attendees', 'calendar_event_responses', 'group_members', 'scrim_availability', 'team_session_attendance', 'team_session_feedback', 'team_session_player_objectives']
    expect(tablesIn(read('migrations/20261129120000_realtime_shared_team_data.sql'), 'revoke select on', 'from anon')).toEqual(keyed)
    expect(tablesIn(read('rollback/20261129120000_rollback.sql'), 'grant select on', 'to anon')).toEqual(keyed.filter((t) => t !== 'team_session_player_objectives'))
  })

  it('the migrations publish exactly the tables the hub subscribes to, per set', () => {
    const tablesOf = (file: string) => {
      const sql = readFileSync(join(__dirname, '../../supabase', file), 'utf-8')
      const start = sql.indexOf('foreach')
      const list = sql.slice(start, sql.indexOf(' loop', start))
      return [...new Set([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]))].sort()
    }
    // 11/12: `announcements` left the publication with its table (migration 20261211160000_drop_announcements.sql).
    expect(tablesOf('migrations/20261120130207_realtime_publication.sql').filter((t) => t !== 'announcements')).toEqual(publishedTables('core'))
    expect(tablesOf('migrations/20261129120000_realtime_shared_team_data.sql')).toEqual(publishedTables('shared'))
    expect(tablesOf('rollback/20261129120000_rollback.sql')).toEqual(publishedTables('shared'))
    expect(tablesOf('migrations/20261216000000_draft_answers.sql')).toEqual(publishedTables('draftlib'))
    expect(tablesOf('rollback/20261216000000_rollback.sql')).toEqual(publishedTables('draftlib'))
  })

  it('every table has a scope that can be filtered or is RLS-only, and a group table names its column', () => {
    for (const t of REALTIME_TABLES) {
      if (t.scope !== 'rls') expect(t.column, t.table).toMatch(/^[a-z_]+$/)
    }
  })

  it('a channel names its group; a group-table event carries the channel group (a groups row: its id)', () => {
    expect(channelGroup(`group:${G1}`)).toBe(G1)
    expect(channelGroup(`group-shared:${G1}`)).toBe(G1)
    expect(channelGroup(`user-shared:${UID}`)).toBeNull()
    expect(toRealtimeEvent('groups', 'members', { eventType: 'UPDATE', new: { id: G1, name: 'x' } }, G1)).toMatchObject({ groupId: G1, topic: 'members' })
    // On the user channel (no channel group): a groups row names its group by its id.
    expect(toRealtimeEvent('groups', 'members', { eventType: 'UPDATE', new: { id: G2, members_changed_at: 'now' } })).toMatchObject({ groupId: G2, id: G2 })
    expect(toRealtimeEvent('team_session_games', 'team_sessions', { eventType: 'INSERT', new: { id: 'g', session_id: 's' } })).toMatchObject({ groupId: null, id: 'g' })
  })

  it('a group I was just added to (its groups row, stamped by the trigger) asks for my groups again', () => {
    const known = new Set([G1])
    expect(joinsUnknownGroup({ topic: 'members', table: 'groups', groupId: G2 }, known)).toBe(true)
    expect(joinsUnknownGroup({ topic: 'members', table: 'groups', groupId: G1 }, known)).toBe(false)
    expect(joinsUnknownGroup({ topic: 'members', table: 'groups', groupId: null }, known)).toBe(false)
    expect(joinsUnknownGroup({ topic: 'team', table: 'team_rosters', groupId: G2 }, known)).toBe(false)
  })

  it('maps a change to a light event', () => {
    expect(toRealtimeEvent('team_sessions', 'team_sessions', { eventType: 'UPDATE', new: { id: 's1', group_id: G1, title: 'secret text' } }))
      .toEqual({ topic: 'team_sessions', table: 'team_sessions', event: 'UPDATE', groupId: G1, id: 's1' })
    expect(toRealtimeEvent('calendar_event_responses', 'calendar', { eventType: 'INSERT', new: { event_id: 'e1', user_id: UID } }))
      .toMatchObject({ id: 'e1', groupId: null, event: 'INSERT' })
  })
})

describe('realtime hub', () => {
  it('subscribes INSERT and UPDATE only (DELETE events bypass RLS) and forwards changes', () => {
    const f = fakeClient()
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [G1])
    const user = f.byName(`user:${UID}`)
    expect(new Set(user.ons.map((o) => o.filter.event))).toEqual(new Set(['INSERT', 'UPDATE']))
    user.ons.find((o) => o.filter.table === 'notifications')!.cb({ eventType: 'INSERT', new: { id: 'n1', user_id: UID } })
    expect(events).toEqual([{ topic: 'notifications', table: 'notifications', event: 'INSERT', groupId: null, id: 'n1' }])
  })

  it('is live once every channel is subscribed', () => {
    const f = fakeClient()
    const statuses: string[] = []
    const hub = createRealtimeHub(f.client, { onEvent: () => {}, onStatus: (s) => statuses.push(s), timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [G1])
    expect(hub.status()).toBe('connecting')
    f.byName(`user:${UID}`).status!('SUBSCRIBED')
    expect(hub.status()).toBe('connecting') // joined, not confirmed yet
    for (const cb of f.byName(`user:${UID}`).system) cb({ extension: 'postgres_changes', status: 'ok' })
    expect(hub.isLive()).toBe(false)
    f.confirm(`group:${G1}`)
    expect(hub.isLive()).toBe(false) // the shared set is not confirmed yet
    f.confirm(`user-shared:${UID}`)
    f.confirm(`group-shared:${G1}`)
    expect(hub.isLive()).toBe(false) // the draftlib set (lot 7) is not confirmed yet
    f.confirm(`group-draftlib:${G1}`)
    expect(hub.isLive()).toBe(true)
    expect(statuses).toEqual(['connecting', 'live'])
  })

  it('a channel down: slow fallback poll, growing retries, then a catch-up when back', () => {
    const f = fakeClient()
    const t = fakeTimers()
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), timers: t.timers, ...SYNC })
    hub.start(UID, [G1])
    confirmAll(f, [G1])

    f.byName(`group:${G1}`).status!('CHANNEL_ERROR')
    expect(hub.status()).toBe('fallback')
    t.advance(RETRY_DELAYS_MS[0])
    expect(f.channels.filter((c) => c.name === `group:${G1}`)).toHaveLength(2) // re-opened
    f.byName(`group:${G1}`).status!('TIMED_OUT')
    t.advance(RETRY_DELAYS_MS[1] - 1)
    expect(f.channels.filter((c) => c.name === `group:${G1}`)).toHaveLength(2) // waits longer the second time
    t.advance(1)
    expect(f.channels.filter((c) => c.name === `group:${G1}`)).toHaveLength(3)

    t.advance(FALLBACK_POLL_MS)
    const polls = events.filter((e) => e.event === 'POLL')
    expect(polls.map((e) => e.topic).sort()).toEqual(['calendar', 'team_sessions'])
    expect(polls.every((e) => e.groupId === G1)).toBe(true)

    events.length = 0
    f.confirm(`group:${G1}`)
    expect(hub.isLive()).toBe(true)
    // The fallback poll just ran: the catch-up waits for the end of its minute (incident 30/11), none is lost.
    expect(events.filter((e) => e.event === 'POLL')).toHaveLength(0)
    t.advance(POLL_MIN_INTERVAL_MS)
    expect(events.filter((e) => e.event === 'POLL')).toHaveLength(2) // catch-up of the outage
    events.length = 0
    t.advance(FALLBACK_POLL_MS * 3)
    expect(events).toHaveLength(0) // no more polling once live
  })

  it('empty publication (before the migration, after its rollback): never live, slow polling and retries', () => {
    const f = fakeClient()
    const t = fakeTimers()
    const events: RealtimeEvent[] = []
    const statuses: string[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), onStatus: (s) => statuses.push(s), timers: t.timers, ...SYNC })
    hub.start(UID, [G1])
    f.refuse(`user:${UID}`)
    f.confirm(`group:${G1}`)
    f.confirm(`user-shared:${UID}`)
    f.confirm(`group-shared:${G1}`)
    f.confirm(`group-draftlib:${G1}`)
    expect(hub.isLive()).toBe(false)
    expect(hub.status()).toBe('fallback')
    expect(statuses).not.toContain('live')
    t.advance(RETRY_DELAYS_MS[0])
    expect(f.channels.filter((c) => c.name === `user:${UID}`)).toHaveLength(2) // tried again
    f.refuse(`user:${UID}`)
    t.advance(RETRY_DELAYS_MS[1])
    expect(f.channels.filter((c) => c.name === `user:${UID}`)).toHaveLength(3) // with a growing delay
    t.advance(FALLBACK_POLL_MS)
    expect(events.some((e) => e.event === 'POLL' && e.topic === 'notifications')).toBe(true)
    // The migration applied: the next try is accepted, the hub becomes live.
    f.refuse(`user:${UID}`)
    t.advance(RETRY_DELAYS_MS[2])
    f.confirm(`user:${UID}`)
    expect(hub.isLive()).toBe(true)
  })

  it('shared tables not published yet (app before 20261129120000): only the shared channels fall back, core events still arrive', () => {
    const f = fakeClient()
    const t = fakeTimers()
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), timers: t.timers, ...SYNC })
    hub.start(UID, [G1])
    f.confirm(`user:${UID}`)
    f.confirm(`group:${G1}`)
    f.refuse(`user-shared:${UID}`)
    f.refuse(`group-shared:${G1}`)
    expect(hub.status()).toBe('fallback') // the screens keep their normal polling for everything
    f.byName(`group:${G1}`).ons.find((o) => o.filter.table === 'team_sessions')!.cb({ eventType: 'UPDATE', new: { id: 's1', group_id: G1 } })
    expect(events.at(-1)).toMatchObject({ topic: 'team_sessions', groupId: G1 })
    t.advance(FALLBACK_POLL_MS)
    const polled = new Set(events.filter((e) => e.event === 'POLL').map((e) => e.topic))
    expect(polled).toEqual(new Set(['members', 'team', 'calendar', 'team_sessions', 'coaching']))
  })

  it('a change on a shared group channel carries that group', () => {
    const f = fakeClient()
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [G1])
    f.byName(`group-shared:${G1}`).ons.find((o) => o.filter.table === 'scrims')!.cb({ eventType: 'INSERT', new: { id: 's1', group_id: 'spoofed' } })
    expect(events).toEqual([{ topic: 'calendar', table: 'scrims', event: 'INSERT', groupId: G1, id: 's1' }])
  })

  it('Cyber M1: a join or leave reaches the Lobby as the groups row the trigger stamps, on the user channel', () => {
    const f = fakeClient()
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(f.client, { onEvent: (e) => events.push(e), timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [G1])
    // Nobody subscribes to group_members any more, on any channel.
    expect(f.channels.flatMap((c) => c.ons).some((o) => o.filter.table === 'group_members')).toBe(false)
    const groups = f.byName(`user-shared:${UID}`).ons.find((o) => o.filter.table === 'groups')!
    expect(groups.filter.filter).toBeUndefined()
    expect(groups.filter.event).not.toBe('DELETE')
    groups.cb({ eventType: 'UPDATE', new: { id: G1, members_changed_at: '2026-11-29T10:00:00Z' } })
    groups.cb({ eventType: 'UPDATE', new: { id: G2, members_changed_at: '2026-11-29T10:00:00Z' } }) // a group I just joined
    expect(events).toEqual([
      { topic: 'members', table: 'groups', event: 'UPDATE', groupId: G1, id: G1 },
      { topic: 'members', table: 'groups', event: 'UPDATE', groupId: G2, id: G2 },
    ])
    expect(joinsUnknownGroup(events[1], new Set([G1]))).toBe(true)
  })

  it('joined but never confirmed: stays connecting, so the screens keep their normal polling', () => {
    const f = fakeClient()
    const hub = createRealtimeHub(f.client, { onEvent: () => {}, timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [])
    f.byName(`user:${UID}`).status!('SUBSCRIBED')
    expect(hub.status()).toBe('connecting')
  })

  it('a replaced channel closing late does not trigger a new retry', () => {
    const f = fakeClient()
    const t = fakeTimers()
    const hub = createRealtimeHub(f.client, { onEvent: () => {}, timers: t.timers, ...SYNC })
    hub.start(UID, [])
    const first = f.byName(`user:${UID}`)
    f.confirm(`user-shared:${UID}`)
    first.status!('CHANNEL_ERROR')
    t.advance(RETRY_DELAYS_MS[0])
    f.confirm(`user:${UID}`)
    first.status!('CLOSED') // removeChannel of the old one answers after the new one is up
    expect(hub.isLive()).toBe(true)
    t.advance(STABLE_RESET_MS) // only the stability timers of the confirmed channels were left
    expect(t.pending()).toBe(0)
  })

  it('joining and leaving groups opens and closes their channels only', () => {
    const f = fakeClient()
    const hub = createRealtimeHub(f.client, { onEvent: () => {}, timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [G1])
    hub.setGroups([G1, G2])
    expect(hub.channels().sort()).toEqual([`group:${G1}`, `group:${G2}`, `user:${UID}`, `group-shared:${G1}`, `group-shared:${G2}`, `user-shared:${UID}`, `group-draftlib:${G1}`, `group-draftlib:${G2}`].sort())
    expect(f.channels).toHaveLength(8)
    hub.setGroups([G2])
    expect(f.channels.find((c) => c.name === `group:${G1}`)!.removed).toBe(true)
    expect(hub.channels()).not.toContain(`group:${G1}`)
  })

  it('stop and a new user close everything, timers included', () => {
    const f = fakeClient()
    const t = fakeTimers()
    const hub = createRealtimeHub(f.client, { onEvent: () => {}, timers: t.timers, ...SYNC })
    hub.start(UID, [G1])
    f.byName(`group:${G1}`).status!('CHANNEL_ERROR')
    hub.start('00000000-0000-0000-0000-000000000009', [])
    expect(f.live().map((c) => c.name)).toEqual(['user:00000000-0000-0000-0000-000000000009', 'user-shared:00000000-0000-0000-0000-000000000009'])
    hub.stop()
    expect(f.live()).toHaveLength(0)
    expect(t.pending()).toBe(0)
    expect(hub.status()).toBe('stopped')
  })

  it('a listener that throws does not break the hub', () => {
    const f = fakeClient()
    const hub = createRealtimeHub(f.client, { onEvent: () => { throw new Error('boom') }, timers: fakeTimers().timers, ...SYNC })
    hub.start(UID, [])
    expect(() => f.byName(`user:${UID}`).ons[0].cb({ eventType: 'INSERT', new: { id: 'n' } })).not.toThrow()
  })
})

void vi
