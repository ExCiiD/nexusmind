import { describe, expect, it } from 'vitest'
import { resolveHello } from '../../cloudflare/draft-room/src/connect'
import { GRACE_MS, TAKEOVER_AFTER_MS, authorizeToken, burnedFor, cur, oldBansFor, reduce, turnTeam } from '../../cloudflare/draft-room/src/machine'
import { SEQUENCE } from '../../cloudflare/draft-room/src/sequence'
import { sha256Hex } from '../../cloudflare/draft-room/src/util'
import { CHAMPS, T0, auth, capB, draftTo, fresh, fullDraft, holder, member, nextAction, ok, rand0, readyUp, send, spec } from '../../cloudflare/draft-room/test/kit'

describe('draft room · 1. sequence and turns', () => {
  it('has the 20 steps in the exact order', () => {
    const label = SEQUENCE.map((s) => `${s.side === 'blue' ? 'B' : 'R'} ${s.type}${s.index + 1}`)
    expect(label).toEqual([
      'B ban1', 'R ban1', 'B ban2', 'R ban2', 'B ban3', 'R ban3',
      'B pick1', 'R pick1', 'R pick2', 'B pick2', 'B pick3', 'R pick3',
      'R ban4', 'B ban4', 'R ban5', 'B ban5',
      'R pick4', 'B pick4', 'B pick5', 'R pick5',
    ])
  })

  it('refuses an action out of turn, from a spectator, or from a non-holder member of A', () => {
    const s = readyUp(fresh()) // A is blue: blue ban1 is A's turn
    expect(turnTeam(s)).toBe('A')
    expect(send(s, capB, { type: 'hover', champion: CHAMPS[0] }).error).toBe('not_your_turn')
    expect(send(s, spec, { type: 'hover', champion: CHAMPS[0] }).error).toBe('forbidden')
    expect(send(s, member, { type: 'hover', champion: CHAMPS[0] }).error).toBe('forbidden')
    expect(send(s, member, { type: 'lock' }).error).toBe('forbidden')
    expect(send(s, holder, { type: 'lock' }).error).toBe('no_hover')
    const h = ok(s, holder, { type: 'hover', champion: CHAMPS[0] })
    expect(h.hover.A).toBe(CHAMPS[0])
    expect(turnTeam(ok(h, holder, { type: 'lock' }))).toBe('B')
  })

  it('walks all 20 steps and opens the grace window', () => {
    const s = draftTo(readyUp(fresh()))
    expect(s.phase).toBe('grace')
    expect(s.deadline).toBe(T0 + GRACE_MS)
    expect(cur(s).actions.every((a) => a && a.champion)).toBe(true)
  })
})

describe('draft room · 2. unavailable champions', () => {
  it('refuses unknown, taken and banned champions', () => {
    let s = readyUp(fresh())
    expect(send(s, holder, { type: 'hover', champion: 'NotInList' }).error).toBe('champion_unavailable')
    s = nextAction(s, CHAMPS[0]) // A bans C0
    expect(send(s, capB, { type: 'hover', champion: CHAMPS[0] }).error).toBe('champion_unavailable')
    s = nextAction(s, CHAMPS[1])
    s = draftTo(s, 6, 2)
    s = nextAction(s, CHAMPS[50]) // blue pick1 = A
    expect(send(s, capB, { type: 'hover', champion: CHAMPS[50] }).error).toBe('champion_unavailable')
  })

  it('full fearless on a Bo5: picks of G1-G4 are forbidden to both teams in G5', () => {
    let s = fresh({ format: 'bo5' })
    let from = 0
    for (let g = 1; g <= 4; g++) {
      s = fullDraft(s, from)
      from += 20
      const winner = g % 2 ? 'A' : 'B'
      s = reduce(s, { type: 'gameEnded', matchId: `M${g}`, winner }, T0 + 200_000, rand0).state
      expect(s.game).toBe(g + 1)
      s = ok(s, winner === 'A' ? capB : holder, { type: 'chooseSide', side: 'blue' })
    }
    expect(s.game).toBe(5)
    const burnedA = burnedFor(s, 'A')
    const burnedB = burnedFor(s, 'B')
    expect(burnedA.size).toBe(40) // 4 games x 10 picks
    expect([...burnedA.keys()].sort()).toEqual([...burnedB.keys()].sort())
    s = readyUp(s)
    const picked = [...burnedA.keys()][0]
    expect(send(s, holder, { type: 'hover', champion: picked }).error).toBe('champion_unavailable')
  })

  it('soft fearless forbids a champion only to the team that played it; old bans stay allowed', () => {
    let s = fullDraft(fresh({ fearless: 'souple' }))
    const g1 = cur(s)
    const by = (type: 'pick' | 'ban', side: 'blue' | 'red') => g1.actions.filter((a, i) => a?.champion && SEQUENCE[i].type === type && SEQUENCE[i].side === side).map((a) => a!.champion!)
    const picksA = by('pick', 'blue')
    const picksB = by('pick', 'red')
    const bansA = by('ban', 'blue')
    s = reduce(s, { type: 'gameEnded', matchId: 'M1', winner: 'B' }, T0 + 200_000, rand0).state
    s = ok(s, holder, { type: 'chooseSide', side: 'red' })
    expect(burnedFor(s, 'A').has(picksA[0])).toBe(true)
    expect(burnedFor(s, 'A').has(picksB[0])).toBe(false)
    expect(burnedFor(s, 'B').has(picksB[0])).toBe(true)
    expect(burnedFor(s, 'B').has(picksA[0])).toBe(false)
    expect(burnedFor(s, 'A').has(bansA[0])).toBe(false)
    expect(oldBansFor(s, 'A')).toEqual(bansA)
    s = readyUp(s)
    // A is red now: B (blue) plays first and may use what A played
    s = nextAction(s, picksA[0])
    expect(turnTeam(s)).toBe('A')
    expect(send(s, holder, { type: 'hover', champion: picksA[1] }).error).toBe('champion_unavailable')
    expect(send(s, holder, { type: 'hover', champion: bansA[1] }).error).toBeUndefined()
  })
})

describe('draft room · 3. timer expiry', () => {
  it('locks a hover; otherwise an empty ban or a seeded random pick', () => {
    let s = readyUp(fresh())
    s = ok(s, holder, { type: 'hover', champion: CHAMPS[3] })
    let r = reduce(s, { type: 'alarm' }, s.deadline!, rand0)
    expect(cur(r.state).actions[0]).toEqual({ kind: 'auto', champion: CHAMPS[3] })
    expect(r.state.history.at(-1)?.kind).toBe('auto')
    r = reduce(r.state, { type: 'alarm' }, r.state.deadline!, rand0)
    expect(cur(r.state).actions[1]).toEqual({ kind: 'auto', champion: null })
    expect(reduce(r.state, { type: 'alarm' }, r.state.deadline! - 1, rand0).state.step).toBe(2)
    const p = draftTo(readyUp(fresh()), 6)
    expect(p.step).toBe(6)
    const free = CHAMPS.filter((c) => !cur(p).actions.some((a) => a?.champion === c))
    const last = reduce(p, { type: 'alarm' }, p.deadline!, (n) => n - 1)
    expect(cur(last.state).actions[6]).toEqual({ kind: 'auto', champion: free[free.length - 1] })
    expect(cur(reduce(p, { type: 'alarm' }, p.deadline!, () => 2).state).actions[6]?.champion).toBe(free[2])
  })

  it('has no timer at all when timerSec is null', () => {
    const s = readyUp(fresh({ timerSec: null }))
    expect(s.deadline).toBeNull()
    expect(reduce(s, { type: 'alarm' }, T0 + 10 ** 9, rand0).state.step).toBe(0)
  })

  it('pause freezes the deadline and gives the remaining time back on resume', () => {
    let s = readyUp(fresh())
    s = ok(s, holder, { type: 'pause' }, T0 + 12_000)
    expect(s.deadline).toBeNull()
    expect(s.pausedRemaining).toBe(18_000)
    expect(send(s, holder, { type: 'hover', champion: CHAMPS[0] }, T0 + 13_000).error).toBe('paused')
    expect(send(s, capB, { type: 'pause' }).error).toBe('forbidden')
    s = ok(s, holder, { type: 'resume' }, T0 + 50_000)
    expect(s.deadline).toBe(T0 + 68_000)
  })
})

describe('draft room · 4. undo', () => {
  it('cancels only the last action, only by its team, with a full timer after', () => {
    let s = readyUp(fresh())
    s = nextAction(s, CHAMPS[0], T0) // A ban1
    s = nextAction(s, CHAMPS[1], T0 + 5_000) // B ban1
    expect(send(s, holder, { type: 'undo' }, T0 + 6_000).error).toBe('forbidden') // the last action is B's
    expect(send(s, spec, { type: 'undo' }).error).toBe('forbidden')
    const u = send(s, capB, { type: 'undo' }, T0 + 6_000)
    expect(u.error).toBeUndefined()
    expect(u.state.step).toBe(1)
    expect(cur(u.state).actions[1]).toBeNull()
    expect(u.state.deadline).toBe(T0 + 6_000 + 30_000)
    expect(u.state.hover).toEqual({ A: null, B: null })
    expect(u.state.history.at(-1)).toMatchObject({ kind: 'undo', team: 'B', champion: CHAMPS[1] })
    expect(send(u.state, capB, { type: 'hover', champion: CHAMPS[1] }).error).toBeUndefined()
  })

  it('also cancels an automatic action', () => {
    let s = readyUp(fresh())
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state // empty auto ban by A
    const u = send(s, holder, { type: 'undo' })
    expect(u.error).toBeUndefined()
    expect(u.state.step).toBe(0)
  })

  it('allows 3 per team and game, then refuses', () => {
    let s = readyUp(fresh())
    for (let i = 0; i < 3; i++) {
      s = nextAction(s, CHAMPS[i])
      s = ok(s, holder, { type: 'undo' })
    }
    s = nextAction(s, CHAMPS[9])
    expect(send(s, holder, { type: 'undo' }).error).toBe('undo_limit')
  })

  it('is possible during the grace window and refused once the lanes phase begins', () => {
    const s = draftTo(readyUp(fresh()))
    expect(s.phase).toBe('grace')
    const u = send(s, capB, { type: 'undo' }, s.deadline! - 1000) // the 20th action is red's = B's
    expect(u.error).toBeUndefined()
    expect(u.state.phase).toBe('draft')
    expect(u.state.step).toBe(19)
    const l = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    expect(l.phase).toBe('lanes')
    expect(send(l, capB, { type: 'undo' }).error).toBe('bad_phase')
  })
})

describe('draft room · 5. penalties', () => {
  const withPenalties = (accept: { A: boolean; B: boolean }) => readyUp(fresh({ penaltiesProposed: true }), T0, accept)

  it('is inactive when only one camp accepts', () => {
    const s = withPenalties({ A: true, B: false })
    expect(s.penaltiesActive).toBe(false)
    let t = nextAction(s, CHAMPS[0])
    t = ok(t, holder, { type: 'undo' })
    expect(t.pendingPenalties).toEqual([])
    expect(readyUp(fresh({ penaltiesProposed: false }), T0, { A: true, B: true }).penaltiesActive).toBe(false)
  })

  it('proposes to the other camp only; punishing removes the last ban next game, whichever side', () => {
    let s = withPenalties({ A: true, B: true })
    expect(s.penaltiesActive).toBe(true)
    s = nextAction(s, CHAMPS[0])
    const r = send(s, holder, { type: 'undo' })
    expect(r.effects).toContainEqual({ kind: 'penaltyProposal', to: 'B', factId: 'f1' })
    s = r.state
    expect(s.pendingPenalties).toHaveLength(1)
    expect(send(s, holder, { type: 'penaltyAnswer', faitId: 'f1', punir: true }).error).toBe('forbidden') // only B decides
    expect(send(s, capB, { type: 'penaltyAnswer', faitId: 'nope', punir: true }).error).toBe('unknown_fact')
    s = ok(s, capB, { type: 'penaltyAnswer', faitId: 'f1', punir: true })
    expect(s.pendingPenalties).toEqual([])
    expect(s.debt.A).toBe(1)
    s = draftTo(s, 20, 10)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    s = ok(s, capB, { type: 'lanesDone' })
    s = reduce(s, { type: 'gameEnded', matchId: 'M1', winner: 'A' }, T0 + 200_000, rand0).state
    s = ok(s, capB, { type: 'chooseSide', side: 'blue' }) // B lost and takes blue: A is red
    expect(cur(s).sideA).toBe('red')
    expect(cur(s).penaltySkips).toEqual({ A: [4], B: [] })
    s = readyUp(s)
    s = draftTo(s, 14, 60)
    // step 14 is red ban5 = A's (A is red): skipped by the server and marked; B's blue ban5 follows
    expect(cur(s).actions[14]).toEqual({ kind: 'penalty', champion: null })
    expect(s.step).toBe(15)
    expect(turnTeam(s)).toBe('B')
  })

  it('stacks, expires unanswered facts as "Laisser", and is only noted after the last game', () => {
    let s = withPenalties({ A: true, B: true })
    for (let i = 0; i < 2; i++) {
      s = nextAction(s, CHAMPS[i])
      s = ok(s, holder, { type: 'undo' })
      s = ok(s, capB, { type: 'penaltyAnswer', faitId: `f${i + 1}`, punir: true })
    }
    expect(s.debt.A).toBe(2)
    s = nextAction(s, CHAMPS[0])
    s = ok(s, holder, { type: 'undo' })
    expect(s.pendingPenalties).toHaveLength(1)
    s = draftTo(s, 20, 20)
    s = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    s = ok(s, holder, { type: 'lanesDone' })
    s = ok(s, capB, { type: 'lanesDone' })
    expect(s.phase).toBe('playing')
    expect(s.pendingPenalties).toEqual([])
    expect(s.debt.A).toBe(2)
    // the last game of a Bo1: only written in the history
    let t = readyUp(fresh({ penaltiesProposed: true, format: 'bo1' }), T0, { A: true, B: true })
    t = nextAction(t, CHAMPS[0])
    t = ok(t, holder, { type: 'undo' })
    t = ok(t, capB, { type: 'penaltyAnswer', faitId: 'f1', punir: true })
    expect(t.debt.A).toBe(0)
    expect(t.history.at(-1)).toMatchObject({ kind: 'penalty', team: 'A' })
  })
})

describe('draft room · 6. lanes', () => {
  const toLanes = () => reduce(draftTo(readyUp(fresh())), { type: 'alarm' }, T0 + GRACE_MS, rand0).state

  it('starts prefilled and visible; a valid permutation is accepted', () => {
    let s = toLanes()
    expect(s.phase).toBe('lanes')
    expect(s.deadline).toBe(T0 + GRACE_MS + 30_000)
    const pre = cur(s).lanes.A!
    expect(pre).toHaveLength(5)
    const swapped = [pre[1], pre[0], pre[2], pre[3], pre[4]]
    s = ok(s, holder, { type: 'lanes', ordre: swapped })
    expect(cur(s).lanes.A).toEqual(swapped)
  })

  it('refuses an invalid permutation', () => {
    const s = toLanes()
    const pre = cur(s).lanes.A!
    expect(send(s, holder, { type: 'lanes', ordre: [pre[0], pre[0], pre[2], pre[3], pre[4]] }).error).toBe('bad_lanes')
    expect(send(s, holder, { type: 'lanes', ordre: [pre[0], pre[1], pre[2], pre[3], CHAMPS[100]] }).error).toBe('bad_lanes')
    expect(send(s, holder, { type: 'lanes', ordre: [...cur(s).lanes.B!] }).error).toBe('bad_lanes') // the other camp's champions
  })

  it('keeps the current placement at the deadline and ends when both validate', () => {
    let s = toLanes()
    const pre = cur(s).lanes.A!
    const placed = [pre[4], pre[3], pre[2], pre[1], pre[0]]
    s = ok(s, holder, { type: 'lanes', ordre: placed })
    const end = reduce(s, { type: 'alarm' }, s.deadline!, rand0).state
    expect(end.phase).toBe('playing')
    expect(cur(end).lanes.A).toEqual(placed)
    expect(ok(ok(s, holder, { type: 'lanesDone' }), capB, { type: 'lanesDone' }).phase).toBe('playing')
  })

  it('has no time limit in a series without timer', () => {
    const s0 = draftTo(readyUp(fresh({ timerSec: null })))
    const s = reduce(s0, { type: 'alarm' }, s0.deadline!, rand0).state
    expect(s.phase).toBe('lanes')
    expect(s.deadline).toBeNull()
  })
})

describe('draft room · 7. side choice', () => {
  const afterG1 = (winner: 'A' | 'B' | null) => {
    const s = fullDraft(fresh())
    return reduce(s, winner ? { type: 'gameEnded', matchId: 'M1', winner } : { type: 'gameEnded', matchId: 'M1' }, T0 + 200_000, rand0).state
  }

  it('lets only the loser choose, without delay, and starts nothing before', () => {
    let s = afterG1('A') // B lost
    expect(s.phase).toBe('side')
    expect(send(s, holder, { type: 'chooseSide', side: 'red' }).error).toBe('not_loser')
    expect(send(s, spec, { type: 'chooseSide', side: 'red' }).error).toBe('forbidden')
    expect(send(s, capB, { type: 'ready' }).error).toBe('bad_phase')
    expect(s.deadline).toBeNull()
    expect(reduce(s, { type: 'alarm' }, T0 + 10 ** 10, rand0).state.phase).toBe('side') // no time limit
    s = ok(s, capB, { type: 'chooseSide', side: 'red' })
    expect(cur(s).sideA).toBe('blue')
    expect(s.phase).toBe('ready')
  })

  it('asks who won when the result is unknown: one camp answers, the other confirms', () => {
    let s = afterG1(null)
    expect(s.needWinner).toBe(true)
    expect(send(s, holder, { type: 'chooseSide', side: 'red' }).error).toBe('bad_phase')
    s = ok(s, holder, { type: 'declareWinner', winner: 'A' })
    expect(send(s, holder, { type: 'confirmWinner' }).error).toBe('forbidden') // the other camp must confirm
    s = ok(s, capB, { type: 'confirmWinner' })
    expect(s.needWinner).toBe(false)
    expect(s.games[0].winner).toBe('A')
    expect(send(s, holder, { type: 'chooseSide', side: 'red' }).error).toBe('not_loser')
    s = ok(s, capB, { type: 'chooseSide', side: 'blue' })
    expect(cur(s).sideA).toBe('red')
  })
})

describe('draft room · 8. transfer', () => {
  const members = ['holder1', 'member1', 'member2']

  it('refuses a target that is not a connected confirmed member', () => {
    const s = readyUp(fresh())
    expect(send(s, holder, { type: 'transferRequest', uid: 'captainUid' }, T0, { members }).error).toBe('transfer_refused')
    expect(send(s, holder, { type: 'transferRequest', uid: 'holder1' }, T0, { members }).error).toBe('transfer_refused')
    expect(send(s, member, { type: 'transferRequest', uid: 'member2' }, T0, { members }).error).toBe('forbidden')
    expect(send(s, capB, { type: 'transferRequest', uid: 'member1' }, T0, { members }).error).toBe('forbidden')
  })

  it('refuses a target the Authorizer does not confirm (test Authorizer), at hello and at acceptance', async () => {
    const s = fresh()
    expect(await resolveHello({ jwt: 'test:outsider' }, s, auth, T0)).toMatchObject({ ok: false })
    expect(await resolveHello({ jwt: 'test:expired1' }, s, auth, T0)).toMatchObject({ ok: false })
    expect(await resolveHello({ jwt: 'test:member1' }, s, auth, T0)).toEqual({ ok: true, actor: { kind: 'A', uid: 'member1' } })
    const t = ok(s, holder, { type: 'transferRequest', uid: 'member1' }, T0, { members })
    expect(send(t, member, { type: 'transferAnswer', accepter: true }, T0 + 1000, { reverified: false }).error).toBe('transfer_not_verified')
    expect(send(t, { kind: 'A', uid: 'member2' }, { type: 'transferAnswer', accepter: true }, T0, { reverified: true }).error).toBe('forbidden')
  })

  it('moves the right to act: the old holder can no longer act, the timer and hover are kept', () => {
    let s = readyUp(fresh())
    s = ok(s, holder, { type: 'hover', champion: CHAMPS[5] })
    s = ok(s, holder, { type: 'transferRequest', uid: 'member1' }, T0 + 1000, { members })
    expect(s.transfer).toMatchObject({ to: 'member1', expiresAt: T0 + 61_000 })
    const deadline = s.deadline
    const r = send(s, member, { type: 'transferAnswer', accepter: true }, T0 + 2000, { reverified: true })
    expect(r.effects).toContainEqual({ kind: 'writeHolder', uid: 'member1' })
    s = r.state
    expect(s.holderUid).toBe('member1')
    expect(s.hover.A).toBe(CHAMPS[5])
    expect(s.deadline).toBe(deadline)
    expect(send(s, holder, { type: 'lock' }, T0 + 3000).error).toBe('forbidden')
    expect(send(s, holder, { type: 'pause' }, T0 + 3000).error).toBe('forbidden')
    expect(send(s, member, { type: 'lock' }, T0 + 3000).error).toBeUndefined()
  })

  it('expires after 60 s and can be refused', () => {
    let s = ok(readyUp(fresh()), holder, { type: 'transferRequest', uid: 'member1' }, T0, { members })
    expect(send(s, member, { type: 'transferAnswer', accepter: true }, T0 + 61_000, { reverified: true }).error).toBe('transfer_refused')
    expect(reduce(s, { type: 'alarm' }, T0 + 61_000, rand0).state.transfer).toBeNull()
    s = ok(s, member, { type: 'transferAnswer', accepter: false }, T0 + 5000)
    expect(s.transfer).toBeNull()
  })

  it('"Prendre la main" only after 2 minutes of holder disconnection, and re-verified', () => {
    let s = readyUp(fresh())
    expect(send(s, member, { type: 'takeOver', jwt: 'a.b.c' }, T0, { reverified: true }).error).toBe('takeover_too_early')
    s = reduce(s, { type: 'presence', holderConnected: false }, T0 + 1000, rand0).state
    expect(send(s, member, { type: 'takeOver', jwt: 'a.b.c' }, T0 + 1000 + TAKEOVER_AFTER_MS - 1, { reverified: true }).error).toBe('takeover_too_early')
    expect(send(s, member, { type: 'takeOver', jwt: 'a.b.c' }, T0 + 1000 + TAKEOVER_AFTER_MS, { reverified: false }).error).toBe('transfer_not_verified')
    expect(send(s, capB, { type: 'takeOver', jwt: 'a.b.c' }, T0 + 1000 + TAKEOVER_AFTER_MS, { reverified: true }).error).toBe('forbidden')
    const r = send(s, member, { type: 'takeOver', jwt: 'a.b.c' }, T0 + 1000 + TAKEOVER_AFTER_MS, { reverified: true })
    expect(r.state.holderUid).toBe('member1')
    expect(r.state.history.at(-1)?.kind).toBe('takeOver')
    expect(reduce(s, { type: 'presence', holderConnected: true }, T0 + 5000, rand0).state.holderOfflineSince).toBeNull()
  })
})

describe('draft room · 10. links', () => {
  it('accepts a live token, refuses a revoked one and an expired one', async () => {
    const hashB = await sha256Hex('tokB')
    const hashS = await sha256Hex('tokS')
    const s = { ...fresh(), links: { adverse: { hash: hashB, revoked: false }, spectator: { hash: hashS, revoked: false } } }
    expect(authorizeToken(s, hashB, T0)).toBe('captainB')
    expect(authorizeToken(s, hashS, T0)).toBe('spectator')
    expect(authorizeToken(s, await sha256Hex('other'), T0)).toBeNull()
    const newHash = await sha256Hex('tokB2')
    const r = send(s, holder, { type: 'revokeLink', link: 'adverse' }, T0 + 10, { newLinkHash: newHash })
    expect(r.effects).toContainEqual({ kind: 'closeLinks', link: 'adverse' })
    expect(authorizeToken(r.state, hashB, T0 + 20)).toBeNull()
    expect(authorizeToken(r.state, newHash, T0 + 20)).toBe('captainB')
    expect(authorizeToken(r.state, hashS, T0 + 20)).toBe('spectator')
    expect(send(s, capB, { type: 'revokeLink', link: 'adverse' }, T0, { newLinkHash: newHash }).error).toBe('forbidden')
    expect(authorizeToken(s, hashB, T0 + 24 * 3600_000 - 1)).toBe('captainB')
    expect(authorizeToken(s, hashB, T0 + 24 * 3600_000)).toBeNull()
    const closed = reduce(s, { type: 'alarm' }, T0 + 24 * 3600_000, rand0)
    expect(closed.effects).toContainEqual({ kind: 'closeLinks', link: 'all' })
    expect(authorizeToken(closed.state, hashB, T0 + 24 * 3600_000 + 1)).toBeNull()
  })

  it('the expiry follows the last game, and erasure is scheduled 7 days after the end', () => {
    const played = fullDraft(fresh({ format: 'bo1' }), 0, T0)
    const end = T0 + 3600_000
    const r = reduce(played, { type: 'gameEnded', matchId: 'M1', winner: 'A' }, end, rand0)
    const s = r.state
    expect(s.phase).toBe('review')
    expect(s.tokensExpireAt).toBe(end + 24 * 3600_000)
    expect(s.eraseAt).toBe(end + 7 * 24 * 3600_000)
    expect(r.effects).toContainEqual({ kind: 'alarm', at: end + 24 * 3600_000 })
    expect(r.effects).toContainEqual({ kind: 'seriesEnded' })
    expect(reduce(s, { type: 'alarm' }, s.eraseAt - 1, rand0).effects).not.toContainEqual({ kind: 'erase' })
    expect(reduce(s, { type: 'alarm' }, s.eraseAt, rand0).effects).toContainEqual({ kind: 'erase' })
    expect(send(s, holder, { type: 'hover', champion: CHAMPS[0] }, end).error).toBe('series_ended')
  })
})
