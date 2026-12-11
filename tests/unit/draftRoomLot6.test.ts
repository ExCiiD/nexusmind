import { describe, expect, it } from 'vitest'
import { AUTO_RECORD_MS, RECORD_MAX_ATTEMPTS, RECORD_PENDING_MS, RECORD_RETRY_MS, cur, nextAlarmAt, reduce } from '../../cloudflare/draft-room/src/machine'
import type { SeriesState } from '../../cloudflare/draft-room/src/machine'
import { buildRecord, notesOf, patchOf } from '../../cloudflare/draft-room/src/record'
import { buildRecordRequest, recordSucceeded } from '../../cloudflare/draft-room/src/recordSync'
import { snapshotFor } from '../../cloudflare/draft-room/src/snapshot'
import { CHAMPS, T0, capB, draftTo, fresh, fullDraft, holder, member, ok, rand0, readyUp, send, spec } from '../../cloudflare/draft-room/test/kit'

/** A Bo1 played to the end: the room is in `review`. */
function bo1Review(): SeriesState {
  const s = fullDraft(fresh({ format: 'bo1' }))
  return reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 260_000, rand0).state
}

/** A Bo3 where team A wins G1 and G2: G1 with lanes validated by both, G2 with B's timer run out. */
function bo3Review(): SeriesState {
  let s = fullDraft(fresh({ format: 'bo3' }))
  s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'B' }, T0 + 200_000, rand0).state // B wins G1: A chooses the side
  s = ok(s, holder, { type: 'chooseSide', side: 'red' })
  s = readyUp(s)
  s = draftTo(s, 20, 20)
  s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state // grace -> lanes
  s = ok(s, holder, { type: 'lanesDone' })
  s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state // lanes timer ends, B never validated
  s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_2', winner: 'A' }, T0 + 200_000, rand0).state
  s = ok(s, capB, { type: 'chooseSide', side: 'blue' })
  s = readyUp(s)
  s = draftTo(s, 20, 40)
  s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
  s = ok(s, holder, { type: 'lanesDone' })
  s = ok(s, capB, { type: 'lanesDone' })
  return reduce(s, { type: 'gameEnded', matchId: 'EUW1_3', winner: 'A' }, T0 + 320_000, rand0).state
}

describe('draft room · lot 6 · the end of a series', () => {
  it('after the last game the room reviews the lanes, and files itself 24 h later', () => {
    const s = bo1Review()
    expect(s.phase).toBe('review')
    expect(s.record).toEqual({ status: 'none', by: null, since: null, attempts: 0, autoAt: T0 + 260_000 + AUTO_RECORD_MS })
    expect(nextAlarmAt(s)).toBeLessThanOrEqual(s.record.autoAt!)
  })

  it('a lanes timer that runs out keeps the placement and marks the camp that did not validate', () => {
    let s = readyUp(fresh({ format: 'bo1' }))
    s = draftTo(s, 20)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    const placed = cur(s).lanes.A!.slice()
    s = ok(s, holder, { type: 'lanesDone' })
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    expect(s.phase).toBe('playing')
    expect(cur(s).lanesUnvalidated).toEqual({ A: false, B: true })
    expect(cur(s).lanes.A).toEqual(placed)
    expect(cur(s).lanes.B).toHaveLength(5)
  })

  it('both camps validating leaves nothing unvalidated', () => {
    expect(cur(fullDraft(fresh())).lanesUnvalidated).toEqual({ A: false, B: false })
  })
})

describe('draft room · lot 6 · lanesFix (5.8)', () => {
  const reversed = (s: SeriesState, n: number, camp: 'A' | 'B') => s.games[n - 1].lanes[camp]!.slice().reverse()

  it('B corrects its own lanes, the holder both camps, nobody else', () => {
    const s = bo3Review()
    expect(s.phase).toBe('review')
    expect(send(s, capB, { type: 'lanesFix', game: 1, camp: 'B', ordre: reversed(s, 1, 'B') }).error).toBeUndefined()
    expect(send(s, capB, { type: 'lanesFix', game: 1, camp: 'A', ordre: reversed(s, 1, 'A') }).error).toBe('forbidden')
    expect(send(s, holder, { type: 'lanesFix', game: 1, camp: 'A', ordre: reversed(s, 1, 'A') }).error).toBeUndefined()
    expect(send(s, holder, { type: 'lanesFix', game: 1, camp: 'B', ordre: reversed(s, 1, 'B') }).error).toBeUndefined()
    expect(send(s, member, { type: 'lanesFix', game: 1, camp: 'A', ordre: reversed(s, 1, 'A') }).error).toBe('forbidden')
    expect(send(s, spec, { type: 'lanesFix', game: 1, camp: 'B', ordre: reversed(s, 1, 'B') }).error).toBe('forbidden')
  })

  it('a correction must be an exact permutation of the picks of that camp in that game', () => {
    const s = bo3Review()
    const ordre = reversed(s, 2, 'B')
    expect(send(s, holder, { type: 'lanesFix', game: 2, camp: 'B', ordre: [...ordre.slice(0, 4), CHAMPS[150]] }).error).toBe('bad_lanes')
    expect(send(s, holder, { type: 'lanesFix', game: 2, camp: 'B', ordre: [ordre[0], ordre[0], ...ordre.slice(2)] }).error).toBe('bad_lanes')
    expect(send(s, holder, { type: 'lanesFix', game: 2, camp: 'B', ordre: reversed(s, 2, 'A') }).error).toBe('bad_lanes') // the other camp's picks
    expect(send(s, holder, { type: 'lanesFix', game: 9, camp: 'B', ordre }).error).toBe('bad_phase')
    expect(send(s, holder, { type: 'lanesFix', game: 0, camp: 'B', ordre }).error).toBe('bad_phase')
  })

  it('the holder fixing B is noted « corrigé par A », a camp fixing itself clears the mark, and the lanes stop being unvalidated', () => {
    let s = bo3Review()
    expect(s.games[1].lanesUnvalidated.B).toBe(true)
    s = ok(s, holder, { type: 'lanesFix', game: 2, camp: 'B', ordre: reversed(s, 2, 'B') })
    expect(s.games[1].lanes.B).toEqual(reversed(bo3Review(), 2, 'B'))
    expect(s.games[1].fixedByA.B).toBe(true)
    expect(s.games[1].lanesUnvalidated.B).toBe(false)
    expect(notesOf(s.games[1])).toContain('lanes adverses corrigées par A')
    s = ok(s, capB, { type: 'lanesFix', game: 2, camp: 'B', ordre: reversed(s, 2, 'B') })
    expect(s.games[1].fixedByA.B).toBe(false)
    s = ok(s, holder, { type: 'lanesFix', game: 2, camp: 'A', ordre: reversed(s, 2, 'A') })
    expect(s.games[1].fixedByA.A).toBe(false) // A fixing its own is not « corrigé par A »
  })

  it('is refused outside the review', () => {
    const playing = fullDraft(fresh())
    expect(send(playing, holder, { type: 'lanesFix', game: 1, camp: 'A', ordre: playing.games[0].lanes.A! }).error).toBe('bad_phase')
  })
})

describe('draft room · lot 6 · recordSeries', () => {
  it('only the holder files, once: the effect starts a call and the machine freezes the lanes meanwhile', () => {
    const s = bo1Review()
    expect(send(s, member, { type: 'recordSeries' }).error).toBe('forbidden')
    expect(send(s, capB, { type: 'recordSeries' }).error).toBe('forbidden')
    expect(send(s, spec, { type: 'recordSeries' }).error).toBe('forbidden')
    const r = send(s, holder, { type: 'recordSeries' }, T0 + 70_000)
    expect(r.error).toBeUndefined()
    expect(r.effects).toContainEqual({ kind: 'record', by: 'holder' })
    expect(r.state.record).toMatchObject({ status: 'pending', by: 'holder', since: T0 + 70_000, autoAt: null })
    expect(r.state.phase).toBe('review')
    // a second request has no effect at all
    const again = send(r.state, holder, { type: 'recordSeries' }, T0 + 71_000)
    expect(again.error).toBeUndefined()
    expect(again.effects).toEqual([])
    expect(again.state).toBe(r.state)
    // and no correction slips in while the call is in flight
    expect(send(r.state, holder, { type: 'lanesFix', game: 1, camp: 'A', ordre: r.state.games[0].lanes.A!.slice().reverse() }).error).toBe('bad_phase')
  })

  it('a successful filing freezes the series: corrections are refused, a second filing has no effect', () => {
    let s = ok(bo1Review(), holder, { type: 'recordSeries' })
    s = reduce(s, { type: 'recorded', ok: true }, T0 + 80_000, rand0).state
    expect(s.phase).toBe('recorded')
    expect(s.record.status).toBe('done')
    expect(send(s, holder, { type: 'lanesFix', game: 1, camp: 'A', ordre: s.games[0].lanes.A! }).error).toBe('already_recorded')
    expect(send(s, capB, { type: 'lanesFix', game: 1, camp: 'B', ordre: s.games[0].lanes.B! }).error).toBe('already_recorded')
    const dup = send(s, holder, { type: 'recordSeries' })
    expect(dup.error).toBeUndefined()
    expect(dup.effects).toEqual([])
    expect(send(s, holder, { type: 'closeSeries' }).error).toBe('series_ended')
    expect(send(s, holder, { type: 'transferRequest', uid: 'member1' }, T0, { members: ['member1'] }).error).toBe('series_ended')
    expect(snapshotFor(s, { kind: 'A', uid: 'holder1' }, T0).allowed).toEqual([])
  })

  it('a failed filing goes back to the review, and the automatic one tries again', () => {
    let s = ok(bo1Review(), holder, { type: 'recordSeries' })
    s = reduce(s, { type: 'recorded', ok: false }, T0 + 80_000, rand0).state
    expect(s.phase).toBe('review')
    expect(s.record).toMatchObject({ status: 'none', attempts: 1, autoAt: T0 + 80_000 + RECORD_RETRY_MS })
    // the holder can file again by hand
    expect(send(s, holder, { type: 'recordSeries' }).effects).toContainEqual({ kind: 'record', by: 'holder' })
  })

  it('an answer that arrives out of turn does nothing', () => {
    const s = bo1Review()
    expect(reduce(s, { type: 'recorded', ok: true }, T0, rand0).state).toBe(s)
  })

  it('files itself 24 h after the last game, tries again after a failure, and gives up after 5', () => {
    const s0 = bo1Review()
    const at = s0.record.autoAt!
    expect(reduce(s0, { type: 'alarm' }, at - 1, rand0).effects.some((e) => e.kind === 'record')).toBe(false)
    let r = reduce(s0, { type: 'alarm' }, at, rand0)
    expect(r.effects).toContainEqual({ kind: 'record', by: 'auto' })
    expect(r.state.record.status).toBe('pending')
    expect(nextAlarmAt(r.state)).toBeLessThanOrEqual(at + RECORD_PENDING_MS)
    let s = r.state
    let now = at
    for (let i = 1; i < RECORD_MAX_ATTEMPTS; i++) {
      now += 5_000
      s = reduce(s, { type: 'recorded', ok: false }, now, rand0).state
      expect(s.record).toMatchObject({ status: 'none', attempts: i })
      expect(s.record.autoAt).toBe(now + RECORD_RETRY_MS)
      now += RECORD_RETRY_MS
      r = reduce(s, { type: 'alarm' }, now, rand0)
      expect(r.effects).toContainEqual({ kind: 'record', by: 'auto' })
      s = r.state
    }
    s = reduce(s, { type: 'recorded', ok: false }, now + 5_000, rand0).state
    expect(s.record).toMatchObject({ status: 'none', attempts: RECORD_MAX_ATTEMPTS, autoAt: null })
    expect(s.phase).toBe('review') // never filed: the room is erased at +7 days
    expect(reduce(s, { type: 'alarm' }, now + 10 * RECORD_RETRY_MS, rand0).effects.some((e) => e.kind === 'record')).toBe(false)
  })

  it('a call with no answer is given up after a minute and counted', () => {
    const s0 = reduce(bo1Review(), { type: 'alarm' }, bo1Review().record.autoAt!, rand0).state
    const t = s0.record.since! + RECORD_PENDING_MS
    const r = reduce(s0, { type: 'alarm' }, t, rand0)
    expect(r.state.record).toMatchObject({ status: 'none', attempts: 1, autoAt: t + RECORD_RETRY_MS })
    expect(reduce(s0, { type: 'alarm' }, t - 1, rand0).state.record.status).toBe('pending')
  })

  it('the review keeps the hand-over open: after 2 minutes away the holder can be replaced to file', () => {
    let s = reduce(bo1Review(), { type: 'presence', holderConnected: false }, T0 + 100_000, rand0).state
    expect(send(s, member, { type: 'takeOver', jwt: 'j' }, T0 + 100_000 + 119_000, { reverified: true }).error).toBe('takeover_too_early')
    s = ok(s, member, { type: 'takeOver', jwt: 'j' }, T0 + 100_000 + 121_000, { reverified: true })
    expect(s.holderUid).toBe('member1')
    expect(send(s, member, { type: 'recordSeries' }).effects).toContainEqual({ kind: 'record', by: 'holder' })
  })

  it('the other messages are refused in the review', () => {
    const s = bo1Review()
    for (const msg of [{ type: 'closeSeries' }, { type: 'nextGame' }, { type: 'pause' }, { type: 'ready' }, { type: 'revokeLink', link: 'adverse' }] as const) {
      expect(send(s, holder, msg).error, msg.type).toBe('series_ended')
    }
  })
})

describe('draft room · lot 6 · the result of a game that arrives late', () => {
  it('a game filed without its result waits for it, and the fetched match settles it without a click', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1' }, T0 + 200_000, rand0).state
    expect(s.phase).toBe('side')
    expect(s.needWinner).toBe(true)
    const r = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winnerSide: 'red' }, T0 + 230_000, rand0)
    expect(r.error).toBeUndefined()
    expect(r.state.games[0].winner).toBe('B') // A was blue
    expect(r.state.needWinner).toBe(false)
    // the loser (A) now chooses the side
    expect(ok(r.state, holder, { type: 'chooseSide', side: 'blue' }).phase).toBe('ready')
  })

  it('a late result for a game whose winner is known changes nothing', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    const r = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'B' }, T0 + 201_000, rand0)
    expect(r.state).toBe(s)
    expect(reduce(s, { type: 'gameEnded', matchId: 'EUW1_1' }, T0 + 201_000, rand0).state).toBe(s)
  })

  it('a late result that decides a Bo3 ends the series instead of waiting for a game 3 nobody needs', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    s = ok(s, capB, { type: 'chooseSide', side: 'red' })
    s = readyUp(s)
    s = draftTo(s, 20, 20)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    s = ok(s, capB, { type: 'lanesDone' })
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_2' }, T0 + 200_000, rand0).state // unknown: G3 is waiting
    expect(s.phase).toBe('side')
    expect(s.game).toBe(3)
    const r0 = reduce(s, { type: 'gameEnded', matchId: 'EUW1_2', winnerSide: s.games[1].sideA }, T0 + 205_000, rand0) // A won G2
    // L5-1: a result from the database that ends the series is only proposed
    expect(r0.state.phase).toBe('side')
    expect(r0.state.winnerProposal).toEqual({ game: 2, winner: 'A' })
    expect(send(r0.state, capB, { type: 'confirmWinner' }).error).toBe('bad_phase')
    expect(snapshotFor(r0.state, { kind: 'A', uid: 'holder1' }, T0).winnerProposal).toEqual({ winner: 'A' })
    const r = { state: ok(r0.state, holder, { type: 'confirmWinner' }) }
    expect(r.state.winnerProposal).toBeNull()
    expect(r.state.phase).toBe('review')
    expect(r.state.game).toBe(2)
    expect(r.state.games).toHaveLength(2)
    expect(r.state.record.autoAt).not.toBeNull()
  })

  it('so does the confirmation of the winner by the two camps', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    s = ok(s, capB, { type: 'chooseSide', side: 'red' })
    s = readyUp(s)
    s = draftTo(s, 20, 20)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    s = ok(s, capB, { type: 'lanesDone' })
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_2' }, T0 + 200_000, rand0).state
    s = ok(s, holder, { type: 'declareWinner', winner: 'A' })
    s = ok(s, capB, { type: 'confirmWinner' })
    expect(s.phase).toBe('review')
    expect(s.games).toHaveLength(2)
  })

  it('the last game of a series filed without a result takes it during the review, until the filing starts', () => {
    let s = fullDraft(fresh({ format: 'bo1' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1' }, T0 + 200_000, rand0).state
    expect(s.phase).toBe('review')
    expect(s.games[0].winner).toBeNull()
    const late = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winnerSide: 'blue' }, T0 + 209_000, rand0).state
    expect(late.games[0].winner).toBe('A')
    const pending = ok(late, holder, { type: 'recordSeries' })
    expect(reduce(pending, { type: 'gameEnded', matchId: 'EUW1_1', winnerSide: 'red' }, T0 + 209_000, rand0).state).toBe(pending)
  })
})

describe('draft room · lot 6 · what is filed', () => {
  it('builds the payload of the RPC: 20 steps in order, the final lanes, the events, the notes', () => {
    const s = bo3Review()
    const p = buildRecord(s)
    expect(p.seriesId).toBe('series12345')
    expect(p.games.map((g) => g.n)).toEqual([1, 2, 3])
    const g2 = p.games[1]
    expect(g2).toMatchObject({ n: 2, sideA: 'red', winner: 'A', matchId: 'EUW1_2', patch: '16.1' })
    expect(g2.actions.actions).toHaveLength(20)
    expect(g2.actions.actions.map((a) => a.step)).toEqual(Array.from({ length: 20 }, (_, i) => i))
    expect(g2.actions.actions.map((a) => a.kind).join()).toBe('ban,ban,ban,ban,ban,ban,pick,pick,pick,pick,pick,pick,ban,ban,ban,ban,pick,pick,pick,pick')
    // team A played red in G2: it owns the red steps
    expect(g2.actions.actions.every((a) => (a.side === 'red') === (a.team === 'us'))).toBe(true)
    // every pick carries the lane of its champion in the final placement
    for (const a of g2.actions.actions.filter((x) => x.kind === 'pick')) {
      const lanes = a.team === 'us' ? g2.lanes.A : g2.lanes.B
      expect(['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'][lanes.indexOf(a.champion!)]).toBe(a.lane)
    }
    expect(g2.actions.actions.filter((x) => x.kind === 'ban').every((a) => a.lane === undefined)).toBe(true)
    expect(g2.notes).toContain('lanes non validées (adverse)')
    expect(p.games[0].notes).toBeNull()
  })

  it('carries the corrected lanes, and the undo and penalty events', () => {
    let s = readyUp(fresh({ format: 'bo1', penaltiesProposed: true }), T0, { A: true, B: true })
    s = draftTo(s, 8)
    s = ok(s, capB, { type: 'undo' }) // step 7 (red's first pick) is B's
    s = draftTo(s, 20, 100)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    s = ok(s, capB, { type: 'lanesDone' })
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_9', winner: 'B' }, T0 + 200_000, rand0).state
    const fixed = s.games[0].lanes.B!.slice().reverse()
    s = ok(s, holder, { type: 'lanesFix', game: 1, camp: 'B', ordre: fixed })
    const g = buildRecord(s).games[0]
    expect(g.lanes.B).toEqual(fixed)
    expect(g.actions.events.some((e) => e.type === 'undo')).toBe(true)
    expect(g.actions.events.length).toBeLessThanOrEqual(30)
    expect(g.notes).toContain('annulations')
    expect(g.notes).toContain('corrigé')
  })

  it('files only the games that reached their lanes: a series closed during a draft leaves that game out', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    s = ok(s, capB, { type: 'chooseSide', side: 'red' })
    s = readyUp(s)
    s = draftTo(s, 5, 20)
    s = ok(s, holder, { type: 'closeSeries' })
    expect(s.phase).toBe('review')
    const p = buildRecord(s)
    expect(p.games.map((g) => g.n)).toEqual([1])
  })

  it('a game closed while being played is filed without a result, dated at the end of the series', () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = ok(s, holder, { type: 'closeSeries' }, T0 + 5000)
    const g = buildRecord(s).games[0]
    expect(g.winner).toBeNull()
    expect(g.matchId).toBeNull()
    expect(g.endedAt).toBe(new Date(T0 + 5000).toISOString())
  })

  it('reads the patch from the Data Dragon version', () => {
    expect(patchOf('16.24.1')).toBe('16.24')
    expect(patchOf('16.4')).toBe('16.4')
    expect(patchOf('nope')).toBeNull()
  })

  it('the snapshot tells each role what it may do in the review', () => {
    const s = bo1Review()
    const view = (a: Parameters<typeof snapshotFor>[1]) => snapshotFor(s, a, T0)
    expect(view({ kind: 'A', uid: 'holder1' }).allowed).toEqual(expect.arrayContaining(['lanesFix', 'recordSeries', 'transferRequest']))
    expect(view({ kind: 'captainB' }).allowed).toEqual(['lanesFix'])
    expect(view({ kind: 'spectator' }).allowed).toEqual([])
    expect(view({ kind: 'A', uid: 'member1' }).allowed).toEqual([])
    expect(view({ kind: 'A', uid: 'holder1' }).record).toEqual({ status: 'none', autoAt: s.record.autoAt })
    const pending = ok(s, holder, { type: 'recordSeries' })
    expect(snapshotFor(pending, { kind: 'A', uid: 'holder1' }, T0).allowed).not.toContain('lanesFix')
  })
})

describe('draft room · lot 6 · the call to the journal', () => {
  const payload = { seriesId: 'series12345', games: [] }
  it('calls the Edge Function with the dedicated secret and nothing else', () => {
    const r = buildRecordRequest({ SUPABASE_URL: 'https://x.supabase.co/', DRAFT_RECORD_SECRET: 's'.repeat(40) }, payload)
    expect(r.kind).toBe('call')
    if (r.kind !== 'call') return
    expect(r.url).toBe('https://x.supabase.co/functions/v1/draft-record')
    expect(r.init.method).toBe('POST')
    expect(r.init.headers).toEqual({ 'content-type': 'application/json', 'x-draft-record-secret': 's'.repeat(40) })
    expect(JSON.parse(r.init.body as string)).toEqual(payload)
  })
  it('local test mode skips it, a real mode without secret or address is a failure and never a silent success', () => {
    expect(buildRecordRequest({ AUTH_MODE: 'test' }, payload).kind).toBe('skip')
    expect(buildRecordRequest({ SUPABASE_URL: 'https://x.supabase.co' }, payload).kind).toBe('misconfigured')
    expect(buildRecordRequest({ DRAFT_RECORD_SECRET: 's'.repeat(40) }, payload).kind).toBe('misconfigured')
    expect(buildRecordRequest({ SUPABASE_URL: 'https://x.supabase.co', DRAFT_RECORD_SECRET: 'short' }, payload).kind).toBe('misconfigured')
  })
  it('a 409 (already filed) is a success, other statuses are not', () => {
    expect([200, 409].every(recordSucceeded)).toBe(true)
    expect([400, 401, 404, 422, 429, 500, 502].some(recordSucceeded)).toBe(false)
  })
})

describe('draft room · Cyber L5-1 and L5-2', () => {
  const afterG1 = () => {
    let s = fullDraft(fresh({ format: 'bo3' }))
    s = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    s = ok(s, capB, { type: 'chooseSide', side: 'red' })
    s = readyUp(s)
    s = draftTo(s, 20, 20)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    return ok(s, capB, { type: 'lanesDone' })
  }

  it('L5-2: a report less than 2 minutes after the lanes is ignored and not remembered', () => {
    const s = fullDraft(fresh({ format: 'bo3' }))
    const early = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 119_999, rand0)
    expect(early.state).toBe(s)
    expect(early.error).toBeUndefined()
    expect(early.state.seenMatchIds).toEqual([])
    const ok2 = reduce(s, { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 120_000, rand0)
    expect(ok2.state.games[0].winner).toBe('A')
  })

  it('L5-1: a result from the database that does not end the series is applied at once', () => {
    const s = reduce(fullDraft(fresh({ format: 'bo3' })), { type: 'gameEnded', matchId: 'EUW1_1', winner: 'B' }, T0 + 200_000, rand0).state
    expect(s.games[0].winner).toBe('B')
    expect(s.winnerProposal).toBeNull()
  })

  it('L5-1: one that would end a Bo3 is proposed to the holder of A, who confirms with one click', () => {
    const s0 = afterG1()
    const s = reduce(s0, { type: 'gameEnded', matchId: 'EUW1_2', winner: 'A' }, T0 + 400_000, rand0).state
    expect(s.phase).toBe('side') // not applied
    expect(s.needWinner).toBe(true)
    expect(s.winnerProposal).toEqual({ game: 2, winner: 'A' })
    expect(s.games[1].winner).toBeNull()
    expect(send(s, capB, { type: 'confirmWinner' }).error).toBe('bad_phase') // only the holder of A
    expect(send(s, member, { type: 'confirmWinner' }).error).toBe('forbidden')
    const done = ok(s, holder, { type: 'confirmWinner' })
    expect(done.phase).toBe('review')
    expect(done.games).toHaveLength(2)
    expect(done.games[1].winner).toBe('A')
    expect(done.winnerProposal).toBeNull()
  })

  it('L5-1: the camps can still settle it themselves, which drops the proposal', () => {
    const s = reduce(afterG1(), { type: 'gameEnded', matchId: 'EUW1_2', winner: 'A' }, T0 + 400_000, rand0).state
    let r = ok(s, capB, { type: 'declareWinner', winner: 'B' })
    r = ok(r, holder, { type: 'confirmWinner' }) // B claims, A confirms: the claim wins over the proposal
    expect(r.winnerProposal).toBeNull()
    expect(r.games[1].winner).toBe('B') // the claim of B, confirmed by A, not the proposal
  })

  it('L5-1: the last game of the series needs no confirmation (nothing is ended by it)', () => {
    const s = reduce(fullDraft(fresh({ format: 'bo1' })), { type: 'gameEnded', matchId: 'EUW1_1', winner: 'A' }, T0 + 200_000, rand0).state
    expect(s.phase).toBe('review')
    expect(s.winnerProposal).toBeNull()
  })
})
