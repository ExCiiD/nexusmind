import { describe, expect, it } from 'vitest'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { WINCON_SPEC, fedScoreAt, leaderWeight, winconBlock, winconStints, winconsAt } from '../../src/lib/microReview/winCondition'
import { OBJECTIVE_RULES_SPEC, lateTopFlagged, objectiveRules } from '../../src/lib/microReview/objectiveRules'
import { computeTiers, TIER_VERSION } from '../../src/lib/microReview/mistakeTiers'
import { ruleCountsOf, sumRuleCounts } from '../../src/lib/objectiveRuleFigures'
import fixture from './fixtures/objective-rules-real-game.json'

// A 30-minute game. Ids 1-5 = team 100 (TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY), 6-10 = team 200.
type P = { x: number; y: number }
interface Opts {
  gold?: (id: number, m: number) => number
  damage?: (id: number, m: number) => number
  pos?: Record<number, P | ((m: number) => P)>
  champs?: Record<number, string>
  events?: Record<number, any[]>
  minutes?: number
}
const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
function game(o: Opts = {}) {
  const n = o.minutes ?? 31
  const participants = Array.from({ length: 10 }, (_, i) => ({
    participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5], championName: o.champs?.[i + 1] ?? 'Ahri',
  }))
  const home = (id: number): P => (id <= 5 ? { x: 6500, y: 6500 } : { x: 8500, y: 8500 })
  const at = (id: number, m: number): P => { const v = o.pos?.[id]; return typeof v === 'function' ? v(m) : v ?? home(id) }
  const frame = (m: number) => ({
    timestamp: m * 60000,
    participantFrames: Object.fromEntries(participants.map((p) => [String(p.participantId), {
      participantId: p.participantId, position: at(p.participantId, m), totalGold: 500 + m * 400 + (o.gold?.(p.participantId, m) ?? 0),
      xp: m * 500, level: Math.min(18, 1 + m), minionsKilled: m * 7, jungleMinionsKilled: 0,
      damageStats: { totalDamageDoneToChampions: (o.damage?.(p.participantId, m) ?? 1000) * Math.max(1, m) },
    }])),
    events: o.events?.[m] ?? [],
  })
  return { match: { info: { gameVersion: '16.22.1', participants } }, timeline: { info: { frames: Array.from({ length: n }, (_, m) => frame(m)) } } }
}
const track = (g: ReturnType<typeof game>) => buildLedgerTrack(g.match, g.timeline)!
const fedFrom = (id: number, from: number, until = 99, amount = 4000) => (pid: number, m: number) => (pid === id && m >= from && m < until ? amount : 0)
const kill = (t: number, victim: number, killer: number, pos: P, assists: number[] = []) => ({ type: 'CHAMPION_KILL', timestamp: t, victimId: victim, killerId: killer, assistingParticipantIds: assists, position: pos })

describe('who is a win condition (fed score, hysteresis)', () => {
  it('fed score: half over the direct opponent, half over the team average', () => {
    const tr = track(game({ gold: fedFrom(1, 10) }))
    const r = fedScoreAt(tr, 1, 15)!
    expect(r.goldGap).toBe(4000)
    expect(r.score).toBe(4000)
  })
  it('enters after 3 snapshots over 3 000, leaves after 3 under 1 500', () => {
    const tr = track(game({ gold: fedFrom(1, 10, 20) }))
    expect(winconStints(tr, 100)).toEqual([{ pid: 1, fromSec: 720, untilSec: 1320 }])
    expect(winconsAt(winconStints(tr, 100), 900)).toEqual([1])
    expect(winconsAt(winconStints(tr, 100), 600)).toEqual([])
  })
  it('a lead that flickers under the entry never makes a win condition', () => {
    const tr = track(game({ gold: (id, m) => (id === 1 && m >= 10 && m % 2 === 0 ? 4000 : 0) }))
    expect(winconStints(tr, 100)).toEqual([])
  })
  it('the entry threshold is read from the spec', () => {
    const tr = track(game({ gold: fedFrom(1, 10, 99, 2500) }))
    expect(winconStints(tr, 100)).toEqual([])
    expect(winconStints(tr, 100, { ...WINCON_SPEC, enter: 2000 })).toHaveLength(1)
  })
  it('more than three at once: none', () => {
    const tr = track(game({ gold: (id, m) => (id <= 4 && m >= 10 ? 4000 : 0) }))
    expect(winconStints(tr, 100)).toEqual([])
  })
  it('a support only with damage: a damage champion with 18 % of the team damage, or 25 % alone', () => {
    const plain = track(game({ gold: fedFrom(5, 10), champs: { 5: 'Janna' } }))
    expect(winconStints(plain, 100)).toEqual([])
    const zyra = track(game({ gold: fedFrom(5, 10), champs: { 5: 'Zyra' }, damage: (id) => (id === 5 ? 1500 : 1000) }))
    expect(winconStints(zyra, 100).map((s) => s.pid)).toEqual([5])
    const enchanter = track(game({ gold: fedFrom(5, 10), champs: { 5: 'Janna' }, damage: (id) => (id === 5 ? 2000 : 1000) }))
    expect(winconStints(enchanter, 100).map((s) => s.pid)).toEqual([5])
  })
})

describe('leader weight (W2)', () => {
  it('×2 with its reason while the player is a win condition, 1 otherwise', () => {
    const tr = track(game({ gold: (id, m) => ((id === 1 || id === 3) && m >= 10 ? 4000 : 0) }))
    const stints = winconStints(tr, 100)
    const w = leaderWeight(tr, stints, 1, 1000)
    expect(w.weight).toBe(2)
    expect(w.reason).toMatchObject({ kind: 'leader', since: 720, until: null, goldGap: 4000, coWinCons: [3] })
    expect(leaderWeight(tr, stints, 1, 600)).toEqual({ weight: 1, reason: null })
    expect(leaderWeight(tr, stints, 2, 1000)).toEqual({ weight: 1, reason: null })
  })
  it('tiers carry the weight on detected mistakes only, never on a trivial one', () => {
    // A real cost at 16:40 (a 900 g death): grave, so the weight applies; the other two are anodine or manual.
    const g = game({ gold: fedFrom(1, 10), events: { 16: [{ ...kill(1000000, 1, 6, { x: 6500, y: 6500 }), bounty: 900, shutdownBounty: 0 }] } })
    const res = computeTiers(g.match, g.timeline, 1, [
      { key: 'a', tagSlug: 'caught-out', tSec: 1000, autoDetected: true },
      { key: 'b', tagSlug: 'caught-out', tSec: 1010, autoDetected: false },
      { key: 'c', tagSlug: 'caught-out', tSec: 500, autoDetected: true },
    ])!
    expect(res.get('a')).toMatchObject({ weight: 2 })
    expect(res.get('a')!.weightReason?.kind).toBe('leader')
    expect(res.get('b')!.weight).toBeUndefined()
    expect(res.get('c')!.weight).toBeUndefined()
    expect(TIER_VERSION).toBe(4)
  })
})

describe('deaths and fights around the win conditions (from 14:00)', () => {
  const far = { x: 12000, y: 1500 }
  it('alone far from our win condition: tagged; near it: not', () => {
    const g = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: (m) => (m >= 16 ? far : { x: 6500, y: 6500 }) }, events: { 16: [kill(16 * 60000 + 2000, 3, 8, far)] } })
    const b = winconBlock(track(g), 100)
    expect(b.deaths).toEqual([{ pid: 3, tSec: 962, kind: 'far-alone', tag: 'died-far-from-wincon', severity: 2 }])
    const near = game({ gold: fedFrom(1, 10), pos: { 1: { x: 9000, y: 3000 }, 3: (m) => (m >= 16 ? far : { x: 6500, y: 6500 }) }, events: { 16: [kill(16 * 60000 + 2000, 3, 8, far)] } })
    expect(winconBlock(track(near), 100).deaths[0]).toMatchObject({ kind: 'near-alone', tag: null })
    // 02/12: mid-minute, the allies' positions are too loose to say whether one was near: nothing is claimed.
    expect(winconBlock(track(game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: (m) => (m >= 16 ? far : { x: 6500, y: 6500 }) }, events: { 16: [kill(16 * 60000 + 30000, 3, 8, far)] } })), 100).deaths)
      .toEqual([{ pid: 3, tSec: 990, kind: 'uncertain', tag: null, severity: 2 }])
  })
  it('a death with an ally close is not alone; a death right after the victim\'s own kill is a trade', () => {
    const withAlly = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: far, 4: { x: 12200, y: 1700 } }, events: { 16: [kill(962000, 3, 8, far)] } })
    expect(winconBlock(track(withAlly), 100).deaths[0]).toMatchObject({ kind: 'not-alone', tag: null })
    const trade = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: far }, events: { 16: [kill(980000, 9, 3, far), kill(990000, 3, 8, far)] } })
    expect(winconBlock(track(trade), 100).deaths).toEqual([])
  })
  it('before 14:00 nothing is read', () => {
    const g = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: far }, events: { 13: [kill(13 * 60000, 3, 8, far)] } })
    expect(winconBlock(track(g), 100).deaths).toEqual([])
  })
  it('alone, killed by the enemy win condition: tagged, heavier when a tower falls in the minute', () => {
    const tower = { type: 'BUILDING_KILL', buildingType: 'TOWER_BUILDING', timestamp: 1020000, teamId: 100, killerId: 6, position: { x: 10504, y: 1029 } }
    const g = game({ gold: fedFrom(6, 10), pos: { 2: far }, events: { 16: [kill(962000, 2, 6, far)], 17: [tower] } })
    const b = winconBlock(track(g), 100)
    expect(b.theirs.map((s) => s.pid)).toEqual([6])
    expect(b.deaths).toEqual([{ pid: 2, tSec: 962, kind: 'to-enemy-wincon-alone', tag: 'died-alone-to-enemy-wincon', severity: 3 }])
    expect(b.enemy).toMatchObject({ ourDeaths: 1, caused: [{ pid: 2, n: 1 }] })
  })
  it('a fight of our win condition: the ally who could join and did not is missing', () => {
    const spot = { x: 7000, y: 7000 }
    const g = game({ gold: fedFrom(1, 10), pos: { 1: spot, 2: spot, 3: { x: 9500, y: 4500 }, 4: { x: 400, y: 450 } }, events: { 18: [kill(1090000, 7, 1, spot, [2]), kill(1095000, 1, 8, spot)] } })
    const b = winconBlock(track(g), 100)
    expect(b.fights).toHaveLength(1)
    expect(b.fights[0]).toMatchObject({ winCons: [1], winconDied: true, lost: false })
    expect(b.fights[0].eligible).toContain(3)
    expect(b.fights[0].missing).toContain(3)
    expect(b.fights[0].eligible).not.toContain(4)
    expect(b.enemy.fights).toBe(0)
  })
  it('the enemy win condition: its fights, died early, our takedowns on it', () => {
    const spot = { x: 7000, y: 7000 }
    const g = game({ gold: fedFrom(6, 10), pos: { 6: spot, 1: spot }, events: { 18: [kill(1090000, 6, 1, spot, [2, 3])] } })
    const b = winconBlock(track(g), 100)
    expect(b.enemy).toMatchObject({ fights: 1, died: 1, diedEarly: 1 })
    expect(b.enemy.takedowns).toEqual([{ pid: 1, n: 1 }, { pid: 2, n: 1 }, { pid: 3, n: 1 }])
  })
})

describe('plugged into the objective rules (phase 3)', () => {
  it('the block carries the win conditions, and the figures count them', () => {
    const far = { x: 12000, y: 1500 }
    const g = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 }, 3: far }, events: { 16: [kill(962000, 3, 8, far)] } })
    const block = objectiveRules(g.match, g.timeline, 100)!
    expect(block.v).toBe(OBJECTIVE_RULES_SPEC.version)
    expect(block.wincon.ours.map((s) => s.pid)).toEqual([1])
    const mid = ruleCountsOf(block, 3)!
    expect(mid.wincon).toMatchObject({ games: 1, leaderGames: 0 })
    expect(mid.wincon.deaths['far-alone']).toBe(1)
    expect(mid.wincon.tagged['died-far-from-wincon']).toBe(1)
    expect(ruleCountsOf(block, 1)!.wincon.leaderGames).toBe(1)
    const team = ruleCountsOf(block, null)!
    expect(team.wincon.leaderGames).toBe(1)
    const legacy = { ...team } as any; delete legacy.wincon
    expect(sumRuleCounts([legacy, team])!.wincon.games).toBe(1)
  })
  it('phase 2 exemption: the top who is a win condition is never tagged « alone with no pressure »', () => {
    const baron = { type: 'ELITE_MONSTER_KILL', timestamp: 1440000, monsterType: 'BARON_NASHOR', killerId: 7, killerTeamId: 200, assistingParticipantIds: [], position: { x: 5007, y: 10471 } }
    const lone = { x: 7000, y: 7200 }
    const pit = { x: 5000, y: 10200 }
    const pos = { 1: lone, 2: pit, 3: pit, 4: pit, 5: pit, 6: pit, 7: pit, 8: pit, 9: pit, 10: pit }
    const fedTop = game({ gold: fedFrom(1, 10), pos, events: { 24: [baron] } })
    const top = objectiveRules(fedTop.match, fedTop.timeline, 100)!.objectives.find((o) => o.kind === 'baron')!.late!.top!
    expect(top).toMatchObject({ read: 'alone-mid', winCondition: true })
    expect(lateTopFlagged(top)).toBe(false)
    const plainTop = game({ pos, events: { 24: [baron] } })
    const t2 = objectiveRules(plainTop.match, plainTop.timeline, 100)!.objectives.find((o) => o.kind === 'baron')!.late!.top!
    expect(t2).toMatchObject({ read: 'alone-mid', winCondition: false })
    expect(lateTopFlagged(t2)).toBe(true)
  })
  it('from 14:00 the side to play is the side of our win condition', () => {
    const dragon = { type: 'ELITE_MONSTER_KILL', timestamp: 1080000, monsterType: 'DRAGON', monsterSubType: 'FIRE_DRAGON', killerId: 7, killerTeamId: 200, assistingParticipantIds: [], position: { x: 9866, y: 4414 } }
    const g = game({ gold: fedFrom(1, 10), pos: { 1: { x: 1500, y: 12000 } }, events: { 18: [dragon] } })
    const o = objectiveRules(g.match, g.timeline, 100)!.objectives.find((x) => x.kind === 'dragon')!
    expect(o.edge.winconSide).toBe('top')
    expect(o.edge.favoured).toBe('top')
  })
  it('a real game reads both teams as mirrors (same win conditions, swapped)', () => {
    const m = (fixture as any).match, t = (fixture as any).timeline
    const blue = objectiveRules(m, t, 100)!.wincon, red = objectiveRules(m, t, 200)!.wincon
    expect(blue.ours).toEqual(red.theirs)
    expect(blue.theirs).toEqual(red.ours)
    for (const s of blue.ours) expect(s.fromSec).toBeGreaterThanOrEqual(WINCON_SPEC.fromMin * 60)
  })
})
