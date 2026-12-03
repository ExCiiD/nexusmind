import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRefreshTrigger, REFRESH_DEBOUNCE_MS, type RealtimeTimers } from '../../src/lib/realtimeCore'
import { invalidateForRealtime } from '../../src/components/RealtimeCacheBridge'
import { clearQueryCache, getEntry, setCached } from '../../src/lib/queryCache'
import { groupKey, userKey } from '../../src/lib/groupQueries'
import { planGroupTeamSync } from '../../src/lib/groupTeamSyncCore'

// 29/11 ("le lobby d'équipe ne change pas alors que des modifications ont été faites par d'autres joueurs").

function fakeTimers() {
  let t = 0
  const jobs: Array<{ at: number; fn: () => void; id: number }> = []
  let seq = 0
  const timers: Pick<RealtimeTimers, 'setTimeout' | 'clearTimeout'> = {
    setTimeout: (fn, ms) => { const id = ++seq; jobs.push({ at: t + ms, fn, id }); return id },
    clearTimeout: (h) => { const i = jobs.findIndex((j) => j.id === h); if (i >= 0) jobs.splice(i, 1) },
  }
  const advance = (ms: number) => {
    const end = t + ms
    for (;;) {
      jobs.sort((a, b) => a.at - b.at)
      const next = jobs[0]
      if (!next || next.at > end) break
      t = next.at
      jobs.shift()
      next.fn()
    }
    t = end
  }
  return { timers, advance, now: () => t, pending: () => jobs.length }
}

describe('screen refresh trigger (useRealtimeRefresh)', () => {
  it('a burst of changes (a publish rewriting the roster) gives one reload, 1 s after the first', () => {
    const t = fakeTimers()
    const run = vi.fn()
    const trigger = createRefreshTrigger({ topics: ['team'], groupId: 'g1', run, timers: t.timers })
    for (let i = 0; i < 12; i++) trigger.onEvent({ topic: 'team', groupId: 'g1' })
    t.advance(REFRESH_DEBOUNCE_MS - 1)
    expect(run).not.toHaveBeenCalled()
    t.advance(1)
    expect(run).toHaveBeenCalledTimes(1)
    trigger.onEvent({ topic: 'team', groupId: 'g1' })
    t.advance(REFRESH_DEBOUNCE_MS)
    expect(run).toHaveBeenCalledTimes(2) // a later change: a new reload
  })

  it('only its topics, only its group; an event without a group (RLS-only table) counts', () => {
    const t = fakeTimers()
    const run = vi.fn()
    const trigger = createRefreshTrigger({ topics: ['team_sessions', 'team_session_reviews'], groupId: 'g1', run, timers: t.timers })
    trigger.onEvent({ topic: 'calendar', groupId: 'g1' })
    trigger.onEvent({ topic: 'team_sessions', groupId: 'g2' })
    t.advance(5_000)
    expect(run).not.toHaveBeenCalled()
    trigger.onEvent({ topic: 'team_sessions', groupId: null }) // team_session_games: no group column
    t.advance(REFRESH_DEBOUNCE_MS)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('disposed (screen left): the pending reload never runs', () => {
    const t = fakeTimers()
    const run = vi.fn()
    const trigger = createRefreshTrigger({ topics: ['coaching'], run, timers: t.timers })
    trigger.onEvent({ topic: 'coaching', groupId: 'g1' })
    trigger.dispose()
    t.advance(10_000)
    expect(run).not.toHaveBeenCalled()
    expect(t.pending()).toBe(0)
  })
})

describe('Realtime → page cache, shared team data', () => {
  const fresh = (key: string) => (getEntry(key)?.at ?? 0) > 0
  beforeEach(() => {
    clearQueryCache()
    setCached(userKey('me', 'member-looks'), [])
    setCached(groupKey('g1', 'tasks'), [])
    setCached('org:tasks:g1', [])
    setCached(groupKey('g1', 'trials'), [])
    setCached(groupKey('g2', 'tasks'), [])
    setCached(groupKey('g1', 'calendar:planning:2026-11-30'), [])
    setCached(groupKey('g1', 'roster-all'), [])
    setCached(groupKey('g2', 'calendar:planning:2026-11-30'), [])
  })

  it('a members change reloads the group list, the cards\' looks, and (03/12) that group\'s rosters and Planning starters', () => {
    expect(invalidateForRealtime({ topic: 'members', groupId: 'g1' }, ['g1', 'g2'], 'me')).toEqual({ reloadGroups: true })
    expect(fresh(userKey('me', 'member-looks'))).toBe(false)
    expect(fresh(groupKey('g1', 'tasks'))).toBe(true)
    // 03/12: roles changed in the Lobby: the Planning's starters and the rosters of THAT group refetch.
    expect(fresh(groupKey('g1', 'calendar:planning:2026-11-30'))).toBe(false)
    expect(fresh(groupKey('g1', 'roster-all'))).toBe(false)
    expect(fresh(groupKey('g2', 'calendar:planning:2026-11-30'))).toBe(true)
  })

  it('a coaching change of a group refreshes that group\'s tasks (both tabs) and trials only', () => {
    expect(invalidateForRealtime({ topic: 'coaching', groupId: 'g1' }, ['g1', 'g2'], 'me')).toEqual({ reloadGroups: false })
    expect(fresh(groupKey('g1', 'tasks'))).toBe(false)
    expect(fresh('org:tasks:g1')).toBe(false)
    expect(fresh(groupKey('g1', 'trials'))).toBe(false)
    expect(fresh(groupKey('g2', 'tasks'))).toBe(true)
    expect(fresh(userKey('me', 'member-looks'))).toBe(true)
  })

  it('a team change touches no cached key (the Lobby and the team tabs listen themselves)', () => {
    expect(invalidateForRealtime({ topic: 'team', groupId: 'g1' }, ['g1'], 'me')).toEqual({ reloadGroups: false })
    for (const k of [userKey('me', 'member-looks'), groupKey('g1', 'tasks'), groupKey('g1', 'trials')]) expect(fresh(k)).toBe(true)
  })
})

describe('Lobby: the lanes the staff published (planGroupTeamSync, adoptPublishedLanes)', () => {
  const player = (riotId: string, puuid?: string) => ({ role: 'player', riotId, displayName: null, ...(puuid ? { puuid } : {}) })
  const lanes: Record<string, string> = { 'a#euw': 'JUNGLE', 'b#euw': 'TOP' }

  it('a player already on the team takes the published lane (changed on another device)', () => {
    const plan = planGroupTeamSync(
      [player('A#EUW'), player('B#EUW')],
      [{ id: 'm1', ign: 'A', tagLine: 'EUW', role: 'TOP' }, { id: 'm2', ign: 'B', tagLine: 'EUW', role: 'JUNGLE' }],
      (k) => lanes[k], { adoptPublishedLanes: true },
    )
    expect(plan.update).toEqual([{ id: 'm1', role: 'JUNGLE' }, { id: 'm2', role: 'TOP' }])
    expect(plan.add).toEqual([])
    expect(plan.remove).toEqual([])
  })

  it('same lane, or a player the roster does not list: nothing to change', () => {
    const plan = planGroupTeamSync(
      [player('A#EUW'), player('C#EUW')],
      [{ id: 'm1', ign: 'A', tagLine: 'EUW', role: 'JUNGLE' }, { id: 'm3', ign: 'C', tagLine: 'EUW', role: 'MID' }],
      (k) => lanes[k], { adoptPublishedLanes: true },
    )
    expect(plan.update).toEqual([])
  })

  it('a new player takes a lane left free by the adopted lanes', () => {
    const plan = planGroupTeamSync(
      [player('A#EUW'), player('N#EUW')],
      [{ id: 'm1', ign: 'A', tagLine: 'EUW', role: 'TOP' }],
      (k) => lanes[k], { adoptPublishedLanes: true },
    )
    expect(plan.update).toEqual([{ id: 'm1', role: 'JUNGLE' }])
    expect(plan.add.map((a) => a.role)).toEqual(['TOP']) // TOP is free once A moved to JUNGLE
  })

  it('without the option, lanes stay as this device set them (previous behaviour)', () => {
    const plan = planGroupTeamSync([player('A#EUW')], [{ id: 'm1', ign: 'A', tagLine: 'EUW', role: 'TOP' }], (k) => lanes[k])
    expect(plan.update).toEqual([])
  })
})
