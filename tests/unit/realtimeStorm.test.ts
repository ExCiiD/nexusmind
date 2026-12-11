/**
 * Incident of 30/11/2026 (docs/audits/INCIDENT_2026-11-30_SUPABASE.md): two desktop apps rejoined their Realtime
 * channels every few seconds, the Micro database froze. These tests replay that storm against the hub and check
 * that joins and catch-up reloads stay bounded, plus the kill switch.
 */
import { describe, it, expect } from 'vitest'
import {
  createRealtimeHub, readRealtimeSwitch, retryDelay, JOIN_SPACING_MS, MAX_RETRY_MS, POLL_MIN_INTERVAL_MS, RETRY_DELAYS_MS,
  STABLE_RESET_MS, type FlagsClientLike, type RealtimeEvent, type RealtimeTimers,
} from '../../src/lib/realtimeCore'

const UID = '00000000-0000-0000-0000-000000000001'
const G1 = '10000000-0000-0000-0000-000000000001'
const G2 = '10000000-0000-0000-0000-000000000002'
const CHANNELS = 8 // user + user-shared + 2 × (group + group-shared + group-draftlib, lot 7)

function clock() {
  let t = 0
  let seq = 0
  const jobs: Array<{ at: number; fn: () => void; every?: number; id: number }> = []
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
  return { timers, advance, now: () => t }
}

type Behaviour = (name: string) => { confirmAfter?: number; dropAfter?: number; refuseWith?: string }

/** A fake Realtime server driven by the same clock: each join gets the behaviour's answer. */
function server(c: ReturnType<typeof clock>, behaviour: Behaviour) {
  const joins: Array<{ name: string; at: number }> = []
  const removedAt = new Map<object, number>()
  const client = {
    channel(name: string) {
      const system: Array<(p: { extension?: string; status?: string; message?: string }) => void> = []
      const api = {
        on(type: string, _f: unknown, cb: (p: never) => void) { if (type === 'system') system.push(cb as never); return api },
        subscribe(cb?: (s: string, err?: unknown) => void) {
          joins.push({ name, at: c.now() })
          const b = behaviour(name)
          if (b.refuseWith) {
            c.timers.setTimeout(() => { if (!removedAt.has(api)) cb?.('CHANNEL_ERROR', new Error(b.refuseWith)) }, 50)
            return api
          }
          c.timers.setTimeout(() => {
            if (removedAt.has(api)) return
            cb?.('SUBSCRIBED')
            for (const s of system) s({ extension: 'postgres_changes', status: 'ok' })
          }, b.confirmAfter ?? 100)
          if (b.dropAfter !== undefined) c.timers.setTimeout(() => { if (!removedAt.has(api)) cb?.('CHANNEL_ERROR') }, b.dropAfter)
          return api
        },
      }
      return api
    },
    removeChannel(api: object) { removedAt.set(api, c.now()) },
  }
  return { client, joins, removedAt }
}

const maxJoinsPerSecond = (joins: Array<{ at: number }>) => {
  const perSecond = new Map<number, number>()
  for (const j of joins) perSecond.set(Math.floor(j.at / 1000), (perSecond.get(Math.floor(j.at / 1000)) ?? 0) + 1)
  return Math.max(0, ...perSecond.values())
}

describe('Realtime storm (incident 30/11)', () => {
  it('channels that join then drop every 2 s: joins and reloads stay bounded over 10 minutes', () => {
    const c = clock()
    const s = server(c, () => ({ confirmAfter: 100, dropAfter: 2_000 }))
    const events: RealtimeEvent[] = []
    const hub = createRealtimeHub(s.client, { onEvent: (e) => events.push(e), timers: c.timers, random: () => 0.5 })
    hub.start(UID, [G1, G2])
    c.advance(10 * 60_000)

    // Before the fix: a retry ~1 s after each drop, ~3 s per cycle, about 200 joins per channel in 10 minutes.
    // Now: 5, 10, 20, 40 s, then 60 s each time (the channel never stays up 2 min): at most ~13 joins per channel.
    expect(s.joins.length).toBeLessThanOrEqual(CHANNELS * 14)
    for (const name of new Set(s.joins.map((j) => j.name))) {
      const at = s.joins.filter((j) => j.name === name).map((j) => j.at)
      const gaps = at.slice(1).map((x, i) => x - at[i])
      // The wait never shrinks back while the channel keeps failing, and settles on the longest step.
      expect(gaps.slice(4).every((g) => g >= MAX_RETRY_MS)).toBe(true)
    }
    expect(maxJoinsPerSecond(s.joins)).toBeLessThanOrEqual(Math.ceil(1000 / JOIN_SPACING_MS))

    // Catch-up reloads: at most one per topic and group per minute, so ≤ 11 each in 10 minutes.
    const polls = new Map<string, number>()
    for (const e of events.filter((x) => x.event === 'POLL')) polls.set(`${e.topic}|${e.groupId}`, (polls.get(`${e.topic}|${e.groupId}`) ?? 0) + 1)
    for (const n of polls.values()) expect(n).toBeLessThanOrEqual(10 * 60_000 / POLL_MIN_INTERVAL_MS + 1)
    hub.stop()
  })

  it('two apps hit by the same cut do not retry in step (jitter)', () => {
    const c = clock()
    const s = server(c, () => ({ confirmAfter: 100, dropAfter: 1_000 }))
    const a = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers, random: () => 0.1, joinSpacingMs: 0 })
    const b = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers, random: () => 0.9, joinSpacingMs: 0 })
    a.start(UID, [])
    b.start(`${UID.slice(0, -1)}2`, [])
    c.advance(60_000)
    const times = (prefix: string) => s.joins.filter((j) => j.name === prefix).map((j) => j.at)
    const appA = times(`user:${UID}`)
    const appB = times(`user:${UID.slice(0, -1)}2`)
    expect(appA[0]).toBe(appB[0]) // the same cut
    expect(appA[1]).not.toBe(appB[1]) // but not the same retry
    expect(Math.abs(appA[1] - appB[1])).toBeGreaterThanOrEqual(2_000)
  })

  it('"Too many joins on this socket": the next join waits the longest delay', () => {
    const c = clock()
    let refuse = true
    const s = server(c, () => (refuse ? { refuseWith: 'Too many joins on this socket' } : {}))
    const hub = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers, random: () => 0.5, joinSpacingMs: 0 })
    hub.start(UID, [])
    c.advance(1_000)
    const first = s.joins.length
    c.advance(MAX_RETRY_MS - 1_000)
    expect(s.joins.length).toBe(first) // not before 60 s, whatever the attempt number
    refuse = false
    c.advance(1_000)
    expect(s.joins.length).toBe(first + 2)
    c.advance(1_000)
    expect(hub.isLive()).toBe(true)
  })

  it('one rejoin path: a failed channel is removed at once, so supabase-js cannot rejoin it as well', () => {
    const c = clock()
    const s = server(c, () => ({ confirmAfter: 100, dropAfter: 1_000 }))
    const hub = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers, random: () => 0.5, joinSpacingMs: 0 })
    hub.start(UID, [])
    c.advance(1_000)
    expect(s.removedAt.size).toBe(2) // both channels dropped at 1 s, removed in the same instant
    expect([...s.removedAt.values()].every((t) => t === 1_000)).toBe(true)
    expect(s.joins).toHaveLength(2) // and not re-joined before the hub's own delay
  })

  it('the delay starts again from 5 s only after 2 minutes live', () => {
    const c = clock()
    let drop: number | undefined = 30_000
    const s = server(c, () => ({ confirmAfter: 100, dropAfter: drop }))
    const hub = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers, random: () => 0.5, joinSpacingMs: 0 })
    hub.start(UID, [])
    const userJoins = () => s.joins.filter((j) => j.name === `user:${UID}`).map((j) => j.at)
    c.advance(30_000 + RETRY_DELAYS_MS[0] + 30_000 + RETRY_DELAYS_MS[1] + 1)
    // Up 30 s each time: not stable, the second wait is the second step.
    const at = userJoins()
    expect(at[2] - at[1]).toBe(30_000 + RETRY_DELAYS_MS[1])
    drop = STABLE_RESET_MS + 10_000
    c.advance(5 * 60_000)
    const later = userJoins()
    const last = later.length - 1
    expect(later[last] - later[last - 1]).toBe(STABLE_RESET_MS + 10_000 + RETRY_DELAYS_MS[0]) // stable, back to 5 s
  })

  it('channels open one at a time, spaced', () => {
    const c = clock()
    const s = server(c, () => ({}))
    const hub = createRealtimeHub(s.client, { onEvent: () => {}, timers: c.timers })
    hub.start(UID, [G1, G2])
    expect(s.joins).toHaveLength(1)
    c.advance(JOIN_SPACING_MS * (CHANNELS - 1))
    expect(s.joins).toHaveLength(CHANNELS)
    const at = s.joins.map((j) => j.at)
    expect(at.slice(1).every((x, i) => x - at[i] >= JOIN_SPACING_MS)).toBe(true)
  })

  it('retry delays: 5 s to 60 s with ±30 % jitter, the longest on a rate limit', () => {
    expect(retryDelay(0, 0.5)).toBe(5_000)
    expect(retryDelay(0, 0)).toBe(3_500)
    expect(retryDelay(0, 0.9999)).toBe(6_500)
    expect(retryDelay(99, 0.5)).toBe(60_000)
    expect(retryDelay(0, 0.5, true)).toBe(60_000)
  })
})

describe('Realtime kill switch (incident 30/11)', () => {
  it('off: every channel closes, status stopped, no join for as long as it stays off; on: they open again', () => {
    const c = clock()
    const s = server(c, () => ({}))
    const statuses: string[] = []
    const hub = createRealtimeHub(s.client, { onEvent: () => {}, onStatus: (x) => statuses.push(x), timers: c.timers, joinSpacingMs: 0 })
    hub.start(UID, [G1])
    c.advance(1_000)
    expect(hub.isLive()).toBe(true)
    hub.setEnabled(false)
    expect(hub.status()).toBe('stopped')
    expect(s.removedAt.size).toBe(5) // user, user-shared, group, group-shared, group-draftlib
    const joins = s.joins.length
    hub.setGroups([G1, G2])
    c.advance(30 * 60_000)
    expect(s.joins.length).toBe(joins)
    hub.setEnabled(true)
    c.advance(1_000)
    expect(s.joins.length).toBe(joins + CHANNELS)
    expect(hub.isLive()).toBe(true)
    expect(statuses).toEqual(['connecting', 'live', 'stopped', 'connecting', 'live'])
  })

  const flags = (result: { data: { enabled: boolean } | null; error: unknown } | 'throw'): FlagsClientLike => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { if (result === 'throw') throw new Error('network'); return result } }) }) }),
  })
  it('reads the switch: false, true, no row = on, an error or a throw = unknown (keep the current state)', async () => {
    expect(await readRealtimeSwitch(flags({ data: { enabled: false }, error: null }))).toBe(false)
    expect(await readRealtimeSwitch(flags({ data: { enabled: true }, error: null }))).toBe(true)
    expect(await readRealtimeSwitch(flags({ data: null, error: null }))).toBe(true)
    expect(await readRealtimeSwitch(flags({ data: null, error: { message: 'relation does not exist' } }))).toBeNull()
    expect(await readRealtimeSwitch(flags('throw'))).toBeNull()
  })
})
