import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { baronPowerPlay, earlyFigures, figureValues, laneDiffs, recallsOf, timelineFigures, visionBeforeObjectives } from '../../src/lib/microReview/timelineFigures'
import { buildEngineFigures, mainRole, type FigureGame } from '../../src/lib/engineFiguresCore'
import { currentReference } from '../../src/lib/rankReference'
import type { ObjectiveRulesBlock } from '../../src/lib/microReview/objectiveRules'

/** Ten players, 16 minutes. Player 3 (mid) leads its opponent (8) by `lead` gold from minute 1. */
function synth(opts: { lead?: number; events?: any[]; gold?: (id: number, m: number) => { total: number; current: number } } = {}) {
  const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
  const participants = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5] }))
  const frame = (m: number) => ({
    timestamp: m * 60000,
    participantFrames: Object.fromEntries(participants.map((p) => {
      const g = opts.gold?.(p.participantId, m) ?? { total: 500 + m * 400 + (p.participantId === 3 && m > 0 ? opts.lead ?? 0 : 0), current: 300 }
      return [String(p.participantId), {
        participantId: p.participantId, position: p.teamId === 100 ? { x: 3000, y: 3000 } : { x: 12000, y: 12000 },
        totalGold: g.total, currentGold: g.current, xp: m * 400 + (p.participantId === 3 ? 100 : 0), level: 1 + m, minionsKilled: m * 8 + (p.participantId === 3 ? 5 : 0), jungleMinionsKilled: 0,
      }]
    })),
    events: (opts.events ?? []).filter((e) => Math.floor(e.timestamp / 60000) === m),
  })
  return { match: { info: { gameVersion: '16.22.1', gameDuration: 960, queueId: 420, participants } }, timeline: { info: { frames: Array.from({ length: 17 }, (_, m) => frame(m)) } } }
}

describe('lane phase @10 / @15', () => {
  it('gaps with the direct opponent at 10:00 and 15:00', () => {
    const g = synth({ lead: 600 })
    expect(laneDiffs(g.match, g.timeline, 3)).toEqual([
      { minute: 10, gold: 600, xp: 100, cs: 5, level: 0 },
      { minute: 15, gold: 600, xp: 100, cs: 5, level: 0 },
    ])
    expect(laneDiffs(g.match, g.timeline, 8)[0].gold).toBe(-600)
  })
  it('no minute the game did not reach, no opponent, no gap', () => {
    const g = synth()
    expect(laneDiffs({ info: { ...g.match.info, gameDuration: 700 } }, g.timeline, 3).map((l) => l.minute)).toEqual([10])
    const solo = { info: { ...g.match.info, participants: g.match.info.participants.map((p) => (p.participantId === 8 ? { ...p, teamPosition: '' } : p)) } }
    expect(laneDiffs(solo, g.timeline, 3)).toEqual([])
  })
})

describe('recalls', () => {
  it('a shop trip is a recall with the gold it spent; the starting items and a death back are not', () => {
    // Minute 4 → 5: 1 300 in hand, + 400 earned, 200 left → 1 500 spent.
    const gold = (id: number, m: number) => ({ total: 500 + m * 400, current: id === 3 && m === 4 ? 1300 : id === 3 && m === 5 ? 200 : 300 })
    const events = [
      { type: 'ITEM_PURCHASED', timestamp: 10_000, participantId: 3, itemId: 1056 },
      { type: 'ITEM_PURCHASED', timestamp: 250_000, participantId: 3, itemId: 3802 },
      { type: 'ITEM_PURCHASED', timestamp: 255_000, participantId: 3, itemId: 1052 },
      { type: 'CHAMPION_KILL', timestamp: 500_000, victimId: 3, killerId: 8, bounty: 300, assistingParticipantIds: [], position: { x: 7000, y: 7000 } },
      { type: 'ITEM_PURCHASED', timestamp: 520_000, participantId: 3, itemId: 1052 },
    ]
    const g = synth({ gold, events })
    const tr = buildLedgerTrack(g.match, g.timeline)!
    expect(recallsOf(tr, 3)).toEqual([{ tSec: 250, spent: 1500 }])
    const f = timelineFigures(g.match, g.timeline, 3, { track: tr, rules: null })!
    expect(f.recalls).toMatchObject({ first: { tSec: 250, spent: 1500 }, early: 1, medianSpent: 1500, small: 0 })
  })
})

describe('vision before objectives', () => {
  it('wards placed + cleared in the 90 s before, the player and the team against the enemy; grubs and garbage out', () => {
    const events = [
      { type: 'WARD_PLACED', timestamp: 520_000, creatorId: 3, wardType: 'CONTROL_WARD' },
      { type: 'WARD_PLACED', timestamp: 530_000, creatorId: 5, wardType: 'SIGHT_WARD' },
      { type: 'WARD_KILL', timestamp: 540_000, killerId: 3, wardType: 'YELLOW_TRINKET' },
      { type: 'WARD_PLACED', timestamp: 545_000, creatorId: 9, wardType: 'YELLOW_TRINKET' },
      { type: 'WARD_PLACED', timestamp: 400_000, creatorId: 3, wardType: 'SIGHT_WARD' }, // too early
      { type: 'WARD_PLACED', timestamp: 541_000, creatorId: 0, wardType: 'UNDEFINED' },
    ]
    const g = synth({ events })
    const tr = buildLedgerTrack(g.match, g.timeline)!
    const rules = { objectives: [
      { kind: 'dragon', atSec: 600, ours: true, blocked: null },
      { kind: 'grubs', atSec: 600, ours: true, blocked: null },
      { kind: 'herald', atSec: 600, ours: false, blocked: 'garbage' },
    ] } as unknown as ObjectiveRulesBlock
    expect(visionBeforeObjectives(tr, 3, rules)).toEqual([{ kind: 'dragon', atSec: 600, ours: true, player: 2, team: 3, enemy: 1, controlTeam: 1, controlEnemy: 0 }])
    const f = timelineFigures(g.match, g.timeline, 3, { track: tr, rules })!
    expect(f.vision).toMatchObject({ teamAhead: 1, teamBehind: 0, playerPerObjective: 2 })
    expect(figureValues(f)).toMatchObject({ visionObjWards: 2, visionObjLead: 100, goldDiff10: 0 })
  })
})

describe('aggregate for the Stats screen', () => {
  const g = synth({ lead: 600 })
  const f = timelineFigures(g.match, g.timeline, 3, { rules: null })!
  const games: FigureGame[] = [0, 1, 2].map((i) => ({ matchId: `m${i}`, playedAt: i, win: i > 0, role: 'MIDDLE', queueId: 420, figures: f }))
  it('means per metric with the reference median and score of the role', () => {
    const ref = currentReference(new Date(Date.UTC(2026, 10, 30)))
    const out = buildEngineFigures(games, ref, { withoutTimeline: 2 })
    expect(out).toMatchObject({ games: 3, withoutTimeline: 2, role: 'MIDDLE', referenceLabelKey: 'refonte.reference.lobbies' })
    const gold10 = out.metrics.find((m) => m.metric === 'goldDiff10')!
    expect(gold10).toMatchObject({ value: 600, n: 3 })
    expect(gold10.referenceMedian).toBe(0)
    expect(gold10.score).toBeGreaterThan(70)
    expect(out.metrics.find((m) => m.metric === 'firstRecallSec')!.score).toBeNull() // neutral: the median only
  })
  it('no reference: values only; main role = the most played', () => {
    const out = buildEngineFigures(games, null)
    expect(out.metrics.every((m) => m.score == null && m.referenceMedian == null)).toBe(true)
    expect(mainRole([{ ...games[0], role: 'TOP' }, games[1], games[2]])).toBe('MIDDLE')
  })
})

describe('the shipped reference carries the new metrics', () => {
  it('lane @10, recalls and vision before objectives for every role', () => {
    const t = currentReference(new Date(Date.UTC(2026, 10, 30)))!
    for (const r of ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const) {
      for (const k of ['goldDiff10', 'firstRecallSpent', 'recallSpent', 'visionObjWards', 'visionObjLead'] as const) expect(t.roles[r]![k]!.n).toBeGreaterThan(400)
    }
  })
})

describe('a real game (anonymised)', () => {
  it('every player reads without failing', () => {
    const match = (fixture as any).match, timeline = (fixture as any).timeline
    for (let pid = 1; pid <= 10; pid++) {
      const f = timelineFigures(match, timeline, pid)!
      expect(f.lane.length).toBeGreaterThan(0)
      expect(f.vision.objectives.length).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('Antigravity cross-check figures (30/11)', () => {
  const kill = (t: number, victimId: number, killerId: number, assists: number[] = []) => ({ type: 'CHAMPION_KILL', timestamp: t, victimId, killerId, bounty: 300, assistingParticipantIds: assists, position: { x: 7000, y: 7000 } })
  it('level-6 spike: killed within 25 s of the level 6 of the opponent while still level 4-5; the first clear window of the enemy jungler', () => {
    const events = [
      { type: 'LEVEL_UP', timestamp: 320_000, participantId: 8, level: 6 },
      { type: 'LEVEL_UP', timestamp: 380_000, participantId: 3, level: 6 },
      kill(335_000, 3, 8),
      kill(180_000, 1, 6, [7]), // top killed by the enemy top with the enemy jungler (7) at 3:00
      kill(400_000, 3, 8), // after the player's own level 6: not a spike death
    ]
    const g = synth({ events })
    const tr = buildLedgerTrack(g.match, g.timeline)!
    expect(earlyFigures(g.match, tr, 3)).toMatchObject({ level6SpikeDeaths: 1, firstClearGankDeaths: 0, jungleCsAt3: null })
    expect(earlyFigures(g.match, tr, 1)).toMatchObject({ level6SpikeDeaths: 0, firstClearGankDeaths: 1 })
    expect(earlyFigures(g.match, tr, 2).jungleCsAt3).toBe(0)
  })
  it('Baron power play: the team gold gap gained in the 3 minutes after our Baron', () => {
    const gold = (id: number, m: number) => ({ total: 500 + m * 400 + (id <= 5 && m >= 13 ? 600 : 0), current: 300 })
    const g = synth({ gold, events: [{ type: 'ELITE_MONSTER_KILL', timestamp: 610_000, killerId: 2, killerTeamId: 100, monsterType: 'BARON_NASHOR' }] })
    const tr = buildLedgerTrack(g.match, g.timeline)!
    expect(baronPowerPlay(tr, 100)).toEqual([{ tSec: 610, gold: 3000 }])
    expect(baronPowerPlay(tr, 200)).toEqual([])
  })
  it('Riot challenges are read as they are; missing ones stay null', () => {
    const g = synth()
    const match = { info: { ...g.match.info, participants: g.match.info.participants.map((p) => (p.participantId === 3 ? { ...p, challenges: { soloKills: 2, laneMinionsFirst10Minutes: 71, bogus: 'x' } } : p)) } }
    const f = timelineFigures(match, g.timeline, 3, { rules: null })!
    expect(f.challenges).toEqual({ soloKills: 2, laneMinionsFirst10Minutes: 71 })
    expect(figureValues(f)).toMatchObject({ soloKills: 2, laneMinionsFirst10Minutes: 71, scuttleCrabKills: null, baronPowerPlay: null, level6SpikeDeaths: 0 })
  })
  it('the shipped reference: rare counts as a mean only, challenges from every game', () => {
    const t = currentReference(new Date(Date.UTC(2026, 10, 30)))!
    expect(t.roles.MIDDLE!.level6SpikeDeaths!.q).toBeUndefined()
    expect(t.roles.JUNGLE!.scuttleCrabKills!.n).toBeGreaterThan(3000)
    expect(t.roles.JUNGLE!.jungleCsAt3!.n).toBeGreaterThan(400)
  })
})
