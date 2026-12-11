// Drafter lot 3: the room's WebSocket client (reconnection, hello, versions) and the pure helpers of the page.
import { describe, expect, it } from 'vitest'
import { DraftClient, retryDelay, wsUrl } from '../../web/src/draft/client'
import type { ConnStatus, Snapshot } from '../../web/src/draft/client'
import {
  canUndo, clockText, lastActionStep, penaltyTargetGame, prefillLanes, recapByLane, recapGames, remainingMs, slotsOf, swapLanes,
} from '../../web/src/draft/derive'
import { draftShortLinkResponse, draftShortLinkTarget } from '../../cloudflare/shared/draftShortLink'
import { createState } from '../../cloudflare/draft-room/src/machine'
import { snapshotFor } from '../../cloudflare/draft-room/src/snapshot'
import type { SeriesOptions } from '../../cloudflare/draft-room/src/protocol'

class FakeSocket {
  static all: FakeSocket[] = []
  readyState = 0
  sent: string[] = []
  onopen: ((e: unknown) => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: ((e: { code: number }) => void) | null = null
  onerror: ((e: unknown) => void) | null = null
  constructor(public url: string) { FakeSocket.all.push(this) }
  send(d: string) { this.sent.push(d) }
  close(code = 1000) { this.readyState = 3; this.onclose?.({ code }) }
  open() { this.readyState = 1; this.onopen?.({}) }
  push(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }) }
}

const champions = Array.from({ length: 160 }, (_, i) => `Champ${String(i).padStart(3, '0')}`)
const options: SeriesOptions = { format: 'bo3', fearless: 'complet', timerSec: 30, penaltiesProposed: true, sideAGame1: 'blue', teamAName: 'A', teamBName: 'B', holderUid: 'h', champions, ddragonVersion: '16.1.1' }
const snapOf = (mutate?: (s: ReturnType<typeof createState>) => void, role: { kind: 'A'; uid: string } | { kind: 'captainB' } | { kind: 'spectator' } = { kind: 'A', uid: 'h' }): Snapshot => {
  const s = createState('id12345678', options, { adverse: 'a', spectator: 's' }, 1000)
  mutate?.(s)
  return snapshotFor(s, role, 2000)
}

function harness(cred: { token?: string; getJwt?: () => Promise<string | null> }) {
  FakeSocket.all = []
  const timers: { fn: () => void; ms: number }[] = []
  const log = { states: [] as Snapshot[], locked: [] as unknown[], errors: [] as string[], status: [] as ConnStatus[] }
  const c = new DraftClient({
    baseUrl: 'http://127.0.0.1:8787/', seriesId: 'id12345678', cred,
    createSocket: (u) => new FakeSocket(u),
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length - 1 },
    clearTimer: () => {},
    random: () => 0,
    handlers: { onState: (s) => log.states.push(s), onLocked: (e) => log.locked.push(e), onError: (c2) => log.errors.push(c2), onStatus: (s) => log.status.push(s) },
  })
  return { c, timers, log }
}
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('draft client', () => {
  it('builds the ws address from an http base', () => {
    expect(wsUrl('https://draft.asc3nd.app/', 'abc')).toBe('wss://draft.asc3nd.app/v1/series/abc/ws')
    expect(wsUrl('http://127.0.0.1:8787', 'abc')).toBe('ws://127.0.0.1:8787/v1/series/abc/ws')
  })

  it('backs off from 0.5 s to 10 s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map((n) => retryDelay(n, 0))).toEqual([500, 1000, 2000, 4000, 8000, 10000, 10000])
    expect(retryDelay(0, 1)).toBe(650)
  })

  it('sends the link token in the first message and nothing before it', async () => {
    const { c } = harness({ token: 'tok' })
    c.start()
    await tick()
    const ws = FakeSocket.all[0]
    expect(ws.url).toBe('ws://127.0.0.1:8787/v1/series/id12345678/ws')
    expect(ws.sent).toEqual([])
    ws.open()
    expect(JSON.parse(ws.sent[0])).toEqual({ type: 'hello', token: 'tok', lastVersion: 0 })
  })

  it('uses a fresh JWT at every connection and refuses to connect without one', async () => {
    let n = 0
    const { c, log, timers } = harness({ getJwt: async () => `jwt${++n}` })
    c.start()
    await tick()
    FakeSocket.all[0].open()
    expect(JSON.parse(FakeSocket.all[0].sent[0]).jwt).toBe('jwt1')
    FakeSocket.all[0].push(snapOf())
    FakeSocket.all[0].close(1006)
    timers[0].fn()
    await tick()
    FakeSocket.all[1].open()
    const hello = JSON.parse(FakeSocket.all[1].sent[0])
    expect(hello.jwt).toBe('jwt2')
    expect(hello.lastVersion).toBe(1)
    expect(log.status).toContain('reconnecting')

    const h2 = harness({ getJwt: async () => null })
    h2.c.start()
    await tick()
    expect(h2.log.status).toEqual(['forbidden'])
    expect(FakeSocket.all.length).toBe(0)
  })

  it('reconnects after an abnormal close but never after a refusal or an erase', async () => {
    const { c, log, timers } = harness({ token: 't' })
    c.start()
    await tick()
    FakeSocket.all[0].open()
    FakeSocket.all[0].push(snapOf())
    expect(log.status.at(-1)).toBe('open')
    FakeSocket.all[0].close(1006)
    expect(log.status.at(-1)).toBe('reconnecting')
    expect(timers).toHaveLength(1)
    expect(timers[0].ms).toBe(500)
    timers[0].fn()
    await tick()
    FakeSocket.all[1].open()
    FakeSocket.all[1].close(1008)
    expect(log.status.at(-1)).toBe('forbidden')
    expect(timers).toHaveLength(1)

    const e = harness({ token: 't' })
    e.c.start()
    await tick()
    FakeSocket.all[0].open()
    FakeSocket.all[0].close(1001)
    expect(e.log.status.at(-1)).toBe('gone')
  })

  it('hands out states, locked events and errors, and sends only while open', async () => {
    const { c, log } = harness({ token: 't' })
    expect(c.send({ type: 'lock' })).toBe(false)
    c.start()
    await tick()
    const ws = FakeSocket.all[0]
    ws.open()
    expect(c.send({ type: 'lock' })).toBe(true)
    ws.push(snapOf())
    ws.push({ type: 'locked', game: 1, step: 4 })
    ws.push({ type: 'error', code: 'not_your_turn' })
    ws.push('garbage')
    expect(log.states).toHaveLength(1)
    expect(log.locked).toEqual([{ game: 1, step: 4 }])
    expect(log.errors).toEqual(['not_your_turn'])
  })
})

describe('draft room helpers', () => {
  it('formats the clock and uses the server clock offset', () => {
    expect(clockText(null)).toBe('--:--')
    expect(clockText(24_001)).toBe('00:25')
    expect(clockText(0)).toBe('00:00')
    const s = snapOf((st) => { st.deadline = 50_000 })
    expect(remainingMs(s, 10_000, 5_000)).toBe(35_000)
    expect(remainingMs(s, 60_000, 0)).toBe(0)
    const p = snapOf((st) => { st.paused = true; st.pausedRemaining = 12_000 })
    expect(remainingMs(p, 1, 0)).toBe(12_000)
  })

  it('lays the 20 slots out per team and side', () => {
    const s = snapOf()
    const a = slotsOf(s, 'A')
    expect(a.bans).toHaveLength(5)
    expect(a.picks).toHaveLength(5)
    expect(a.picks.map((p) => p.step)).toEqual([6, 9, 10, 17, 18]) // blue picks 1, 4, 5, 8, 9
    const b = slotsOf(s, 'B')
    expect(b.bans.map((x) => x.step)).toEqual([1, 3, 5, 12, 14])
  })

  it('knows who can undo: the owner of the last validated action only', () => {
    const base = (st: ReturnType<typeof createState>) => {
      st.phase = 'draft'
      st.step = 2
      st.games[0].actions[0] = { kind: 'lock', champion: champions[0] }
      st.games[0].actions[1] = { kind: 'lock', champion: champions[1] }
    }
    expect(lastActionStep(snapOf(base).games[0])).toBe(1)
    // step 1 is red's, red is team B
    expect(canUndo(snapOf(base, { kind: 'captainB' }))).toBe(true)
    expect(canUndo(snapOf(base))).toBe(false)
    expect(canUndo(snapOf(base, { kind: 'spectator' }))).toBe(false)
    const used = (st: ReturnType<typeof createState>) => { base(st); st.games[0].undos.B = 3 }
    expect(canUndo(snapOf(used, { kind: 'captainB' }))).toBe(false)
  })

  it('prefills the lanes by likely role and swaps two lanes', () => {
    const roles: Record<string, string[]> = { a: ['TOP'], b: ['TOP', 'JUNGLE'], c: ['MID'], d: ['ADC'], e: ['SUPPORT'] }
    expect(prefillLanes(['a', 'b', 'c', 'd', 'e'], (c) => roles[c] ?? [])).toEqual(['a', 'b', 'c', 'd', 'e'])
    // b takes TOP before a (pick order breaks the tie), a has no free likely lane left and fills the gap
    expect(prefillLanes(['e', 'd', 'c', 'b', 'a'], (c) => roles[c] ?? [])).toEqual(['b', 'a', 'c', 'd', 'e'])
    // champions with no known role fill the gaps in pick order
    expect(prefillLanes(['x', 'y', 'z', 'c', 'd'], (c) => roles[c] ?? [])).toEqual(['x', 'y', 'c', 'd', 'z'])
    expect(swapLanes(['a', 'b', 'c', 'd', 'e'], 0, 3)).toEqual(['d', 'b', 'c', 'a', 'e'])
    expect(swapLanes(['a', 'b'], 0, 0)).toEqual(['a', 'b'])
    expect(swapLanes(['a', 'b'], 0, 9)).toEqual(['a', 'b'])
  })

  it('lists the previous games for the recap, none without fearless, grouped from 3 games', () => {
    const played = (st: ReturnType<typeof createState>) => {
      for (const g of st.games) g.actions.forEach((_, i) => { g.actions[i] = { kind: 'lock', champion: champions[i] } })
    }
    const two = snapOf((st) => {
      played(st)
      st.games.push({ ...JSON.parse(JSON.stringify(st.games[0])), n: 2 })
      st.games.push({ ...JSON.parse(JSON.stringify(st.games[0])), n: 3 })
      st.game = 3
    })
    const r = recapGames(two)
    expect(r.map((g) => g.n)).toEqual([1, 2])
    expect(r[0].A).toHaveLength(5)
    expect(r[0].B).toHaveLength(5)
    const lanes = recapByLane(two, () => [])
    expect(lanes.map((l) => l.lane)).toEqual(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'])
    expect(lanes.every((l) => l.entries.length === 4)).toBe(true) // 2 games x 2 teams
    const none = snapOf((st) => { st.options = { ...st.options, fearless: 'aucun' }; st.games.push({ ...JSON.parse(JSON.stringify(st.games[0])), n: 2 }); st.game = 2 })
    expect(recapGames(none)).toEqual([])
  })

  it('reads the target game of a penalty', () => {
    expect(penaltyTargetGame('-1 ban in G3')).toBe(3)
    expect(penaltyTargetGame('noted, last game')).toBeNull()
  })
})

describe('short link asc3nd.app/d/<series>', () => {
  it('redirects a series id to the room and nothing else', () => {
    expect(draftShortLinkTarget('/d/7VnknpPm1tYQ5Rgi')).toBe('https://app.asc3nd.app/draft/7VnknpPm1tYQ5Rgi')
    expect(draftShortLinkTarget('/d/7VnknpPm1tYQ5Rgi/')).toBe('https://app.asc3nd.app/draft/7VnknpPm1tYQ5Rgi')
    for (const p of ['/d/', '/d/short', '/d/a/b', '/draft/7VnknpPm1tYQ5Rgi', '/d/<script>alert(1)', '/d/' + 'x'.repeat(33), '/x/7VnknpPm1tYQ5Rgi']) expect(draftShortLinkTarget(p)).toBeNull()
  })

  it('answers a 302 that is not cached, not indexed and sends no referrer (the fragment is kept by the browser)', () => {
    const r = draftShortLinkResponse('https://app.asc3nd.app/draft/abcdefgh')
    expect(r.status).toBe(302)
    expect(r.headers.get('location')).toBe('https://app.asc3nd.app/draft/abcdefgh')
    expect(r.headers.get('cache-control')).toBe('no-store')
    expect(r.headers.get('referrer-policy')).toBe('no-referrer')
    expect(r.headers.get('x-robots-tag')).toBe('noindex')
  })
})
