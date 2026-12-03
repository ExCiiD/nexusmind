/**
 * Team session sheets, 03/12 (docs/moteur/RAPPORT_03-12_fiches_session.md): prio by the median line, enemy camps and
 * plates after a won fight, deaths that follow a teamfight, « Revoir » ids. Real cases: the anonymised soloQ game of the
 * objective rules tests, and the user's custom game EUW1_8062746185 (01/12) for the teamfight of 23:36-23:41.
 */
import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { OUTER_TURRETS } from '../../src/lib/microReview/geometry'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { objectiveRules } from '../../src/lib/microReview/objectiveRules'
import { ruleCountsOf } from '../../src/lib/objectiveRuleFigures'
import {
  JUNGLE_CS_PER_CAMP, deathReads, enemyJungleCsIn, inFight, lineHold, medianLineDepth,
} from '../../src/lib/microReview/sessionSheetRules'
import type { PositionEstimate } from '../../src/lib/microReview/positionTrack'
import { extractTeamTimeline, extractPlateEvents } from '../../src/lib/teamTimelineCore'
import { buildConversion, buildDeathBreakdown } from '../../src/lib/teamCollectiveStatsCore'
import { deathReadOf, isIsolated, type TimelineKillEvent, type TimelinePlayers } from '../../src/lib/playerSessionStatsCore'

const match = (fixture as any).match
const timeline = (fixture as any).timeline

describe('median line of a lane (user rule, 03/12)', () => {
  it('is the bisector of the two outer turrets: negative at ours, positive at theirs, 0 halfway', () => {
    for (const lane of ['TOP', 'MID', 'BOT'] as const) {
      const own = OUTER_TURRETS[100][lane], foe = OUTER_TURRETS[200][lane]
      expect(medianLineDepth(own, lane, 100)).toBeLessThan(-1800)
      expect(medianLineDepth(foe, lane, 100)).toBeGreaterThan(1800)
      expect(Math.abs(medianLineDepth({ x: (own.x + foe.x) / 2, y: (own.y + foe.y) / 2 }, lane, 100))).toBeLessThan(1)
      // Seen from red, the same point is on the other side.
      expect(medianLineDepth(foe, lane, 200)).toBeLessThan(-1800)
    }
  })

  it('a laner holds the prio after 7 s in a row beyond it; the level says how sure', () => {
    const beyond = { x: 3800, y: 13700 } // blue top laner near the red top turret
    const est = (radius: number, from: number, to: number) => (_id: number, ms: number): PositionEstimate =>
      ms >= from && ms <= to ? { pos: beyond, radius, bound: radius, kind: 'between', gapSec: 0 } : { pos: OUTER_TURRETS[100].TOP, radius: 0, bound: 0, kind: 'anchored', gapSec: 0 }
    expect(lineHold(est(0, 10_000, 18_000), [1], 'TOP', 100, 0, 60_000)).toMatchObject({ level: 3, holder: 1, holdSec: 9 })
    expect(lineHold(est(0, 10_000, 15_000), [1], 'TOP', 100, 0, 60_000).level).toBe(0) // 6 s only
    expect(lineHold(est(2500, 10_000, 30_000), [1], 'TOP', 100, 0, 60_000).level).toBe(2) // estimated beyond, disc across the line
    expect(lineHold(est(5000, 10_000, 30_000), [1], 'TOP', 100, 0, 60_000).level).toBe(1) // radius beyond a zone
  })
})

describe('prio in the minute before each objective, real game (EUW1_8052918848, anonymised)', () => {
  const blue = objectiveRules(match, timeline, 100)!

  it('every objective is read on the window [ref − 60 s, ref], before and after 20:00', () => {
    for (const o of blue.objectives) {
      expect(o.window).not.toBeNull()
      expect(o.window![1]).toBe(o.refSec)
      expect(o.window![1] - o.window![0]).toBeLessThanOrEqual(60)
    }
    expect(blue.objectives.some((o) => o.refSec > 1200 && o.window)).toBe(true)
  })

  it('a prio held names its laner and a stretch of 7 s or more; none is « unknown » on a Riot timeline', () => {
    const reads = blue.objectives.flatMap((o) => [o.sideLane, o.mid])
    for (const r of reads.filter((x) => x.state === 'ours' || x.state === 'theirs')) {
      expect(r.signal).toBe('L7')
      expect(r.holdSec).toBeGreaterThanOrEqual(7)
      expect(r.holder).toBeGreaterThan(0)
    }
    expect(reads.filter((r) => r.state === 'ours' || r.state === 'theirs').length).toBeGreaterThan(0)
    expect(reads.some((r) => r.state === 'unknown')).toBe(false)
  })
})

// EUW1_8062746185 (custom game of 01/12, read by the League client), our team = 1-5. At 23:36-23:37 Milio (5), Taliyah (3)
// and Aphelios (4) fall together, Pantheon (2) at 23:40, then Gwen (1) at 23:41, who had walked in from the bot lane.
const FIGHT: TimelineKillEvent[] = [
  { t: 1416826, killer: 9, victim: 5, assists: [7, 10], x: 4582, y: 7581 },
  { t: 1417059, killer: 9, victim: 3, assists: [7, 10], x: 4566, y: 7569 },
  { t: 1417226, killer: 9, victim: 4, assists: [7, 10], x: 4631, y: 7601 },
  { t: 1420409, killer: 9, victim: 2, assists: [7, 10], x: 4573, y: 7128 },
  { t: 1421884, killer: 9, victim: 1, assists: [7, 10], x: 4741, y: 6940 },
]
function customGameSummary(): TimelinePlayers {
  // The real snapshots at 23:00 and 24:00 (the 24:00 one shows where each fell).
  const at23: Record<number, [number, number]> = { 1: [4616, 1026], 2: [1345, 830], 3: [2923, 3292], 4: [4487, 1293], 5: [2910, 3969] }
  const at24: Record<number, [number, number]> = { 1: [4741, 6940], 2: [4573, 7128], 3: [4566, 7569], 4: [4631, 7601], 5: [4582, 7581] }
  const len = 25
  const players = [1, 2, 3, 4, 5].map((pid) => ({
    pid, teamId: 100 as const, xp: Array(len).fill(0), gold: Array(len).fill(0),
    x: Array.from({ length: len }, (_, m) => (m === 24 ? at24[pid][0] : at23[pid][0])), y: Array.from({ length: len }, (_, m) => (m === 24 ? at24[pid][1] : at23[pid][1])),
  }))
  return { v: 2, players, kills: FIGHT, objectives: [], wards: [], sources: { wards: false, plates: false } }
}

describe('isolated deaths: never the tail of a teamfight (user report 03/12)', () => {
  const tp = customGameSummary()
  const gwen = FIGHT[4]

  it('the rule before 03/12 called Gwen isolated: her four allies had just died', () => {
    expect(isIsolated(tp, [1, 2, 3, 4, 5], 1, gwen.t, gwen.x!, gwen.y!)).toBe(true)
  })

  it('now every death of that fight reads « fight », none isolated', () => {
    expect(inFight(tp.kills, 1, [1, 2, 3, 4, 5], gwen.t, { x: gwen.x!, y: gwen.y! })).toBe(true)
    for (const k of FIGHT) expect(deathReadOf(tp, [1, 2, 3, 4, 5], k)).toEqual({ reason: 'fight', isolated: false })
    const d = buildDeathBreakdown(tp, [1, 2, 3, 4, 5], undefined, 4, { gameId: 'row-1', matchId: 'EUW1_8062746185' })
    expect(d.mid).toMatchObject({ isolated: 0, grouped: 5, fight: 5 }) // 23:36-23:41: the 14:00-25:00 phase
  })

  it('each death carries what « Revoir » needs: the game row, the match id and the exact time in ms', () => {
    const d = buildDeathBreakdown(tp, [1, 2, 3, 4, 5], undefined, 4, { gameId: 'row-1', matchId: 'EUW1_8062746185' })
    expect(d.events!.at(-1)).toMatchObject({ gameIndex: 4, gameId: 'row-1', matchId: 'EUW1_8062746185', tMs: 1421884, tSec: 1422, pid: 1, reason: 'fight', zone: 'grouped' })
  })

  it('a stored reading wins over the fallback', () => {
    const stored = { ...tp, deathReads: [{ t: 1421884, pid: 1, read: 'uncertain' as const, nearest: 4000 }] }
    expect(deathReadOf(stored, [1, 2, 3, 4, 5], gwen)).toEqual({ reason: 'uncertain', isolated: null })
  })
})

describe('death reads on a real game (anchored positions)', () => {
  const tr = buildLedgerTrack(match, timeline)!
  const reads = [...deathReads(tr, 100), ...deathReads(tr, 200)]

  it('reads every death of both teams with one of the four reasons', () => {
    expect(reads.length).toBe(tr.kills.length)
    for (const r of reads) expect(['alone', 'fight', 'ally-near', 'uncertain']).toContain(r.read)
  })

  it('« alone » only with no ally within 3 000 on the best estimate, and never inside a fight', () => {
    for (const r of reads.filter((x) => x.read === 'alone')) {
      expect(r.nearest == null || r.nearest > 3000).toBe(true)
      const k = tr.kills.find((x: any) => x.timestamp === r.t && x.victimId === r.pid)!
      const allies = tr.parts.filter((p: any) => p.teamId === tr.teamOf(r.pid)).map((p: any) => p.participantId)
      const kills = tr.kills.map((x: any) => ({ t: x.timestamp, killer: x.killerId, victim: x.victimId, assists: x.assistingParticipantIds ?? [], x: x.position?.x ?? null, y: x.position?.y ?? null }))
      expect(inFight(kills, r.pid, allies, r.t, k.position)).toBe(false)
    }
  })
})

describe('« Conversion fight »: objectives, plates and enemy camps after a won fight', () => {
  const base = (over: Partial<TimelinePlayers>): TimelinePlayers => ({
    v: 2, kills: [{ t: 600_000, killer: 1, victim: 6, assists: [], x: 7000, y: 7000 }, { t: 603_000, killer: 2, victim: 7, assists: [], x: 7000, y: 7000 }],
    players: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((pid) => ({ pid, teamId: (pid <= 5 ? 100 : 200) as 100 | 200, xp: [], gold: [] })),
    objectives: [], ...over,
  })

  it('counts plates and enemy camps in the 90 s after the last kill; either converts the fight', () => {
    const ejcs = Array(15).fill(0)
    ejcs[11] = 8 // our jungler: 8 enemy jungle CS between 10:00 and 11:00 (two camps), window 10:03-11:33 covers 57/60 of it
    const tp = base({
      players: base({}).players.map((p) => (p.teamId === 100 ? { ...p, ejcs: p.pid === 2 ? ejcs : Array(15).fill(0) } : p)),
      plates: [{ t: 640_000, teamId: 100, killer: 1, lane: 'TOP' }, { t: 650_000, teamId: 200, killer: 6, lane: 'BOT' }, { t: 800_000, teamId: 100, killer: 1, lane: 'TOP' }],
      sources: { wards: true, plates: true },
    })
    const c = buildConversion(tp, 100)
    expect(c.items[0]).toMatchObject({ objective: null, objectives: [], platesTaken: 1, enemyCampsTaken: 2, converted: true })
    expect(c).toMatchObject({ fightsWon: 1, converted: 1, byObjective: 0, platesTaken: 1, enemyCampsTaken: 2 })
  })

  it('a custom game read by the client: plates unknown (null), never 0; older summaries: camps unknown', () => {
    const c = buildConversion(base({ sources: { wards: false, plates: false }, objectives: [{ t: 640_000, kind: 'tower', teamId: 100, killer: 1, assists: [] }] }), 100)
    expect(c.items[0]).toMatchObject({ objective: 'tower', objectives: ['tower'], platesTaken: null, enemyCampsTaken: null, converted: true })
    expect(c).toMatchObject({ platesTaken: null, enemyCampsTaken: null, byObjective: 1 })
  })

  it('spreads a minute of enemy jungle CS over the window it overlaps', () => {
    const s = [0, 0, 12, 0]
    expect(enemyJungleCsIn(s, 60_000, 120_000)).toBe(12)
    expect(enemyJungleCsIn(s, 90_000, 150_000)).toBe(6)
    expect(JUNGLE_CS_PER_CAMP).toBe(4)
  })

  it('extracts plates with the team that took them', () => {
    const frames = [{ events: [{ type: 'TURRET_PLATE_DESTROYED', timestamp: 300_100, teamId: 200, killerId: 1, laneType: 'MID_LANE' }, { type: 'TURRET_PLATE_DESTROYED', timestamp: 310_000, teamId: 100, killerId: 0, laneType: 'BOT_LANE' }] }]
    expect(extractPlateEvents(frames, (pid) => (pid <= 5 ? 100 : 200))).toEqual([{ t: 300_100, teamId: 100, killer: 1, lane: 'MID' }, { t: 310_000, teamId: 200, killer: 0, lane: 'BOT' }])
  })
})

describe('summary extraction (desktop, then stored: the web reads the same)', () => {
  it('a Riot timeline: wards and plates logged, death reads and enemy jungle CS stored for our side', () => {
    // The anonymised fixture keeps no ward event: one is put back (a Riot timeline always has some).
    const withWard = { ...timeline, info: { ...timeline.info, frames: timeline.info.frames.map((fr: any, i: number) => (i === 3 ? { ...fr, events: [...fr.events, { type: 'WARD_PLACED', timestamp: 181_000, creatorId: 5, wardType: 'YELLOW_TRINKET' }] } : fr)) } }
    const sum = extractTeamTimeline(match, withWard, { gameId: 'g', matchId: 'EUW1_8052918848', source: 'flex', ourTeamId: 100, opponentName: null })!
    const tp = sum.players!
    expect(tp.sources).toEqual({ wards: true, plates: true })
    expect(tp.deathReads!.length).toBe(tp.kills.filter((k) => k.victim <= 5).length)
    expect(tp.players.filter((p) => p.teamId === 100).every((p) => Array.isArray(p.ejcs) && p.ejcs.length === p.gold.length)).toBe(true)
    expect(tp.players.filter((p) => p.teamId === 200).every((p) => p.ejcs === undefined)).toBe(true)
  })

  it('a custom game read by the client (no ward, no plate event): sources say so, no ward figures', () => {
    const noWards = { ...timeline, metadata: { ...(timeline.metadata ?? {}), dataVersion: 'lcu' }, info: { ...timeline.info, frames: timeline.info.frames.map((f: any) => ({ ...f, events: f.events.filter((e: any) => !/^WARD_|TURRET_PLATE/.test(e.type)) })) } }
    const sum = extractTeamTimeline({ ...match, metadata: { ...(match.metadata ?? {}), dataVersion: 'lcu' } }, noWards, { gameId: 'g', matchId: 'm', source: 'scrim', ourTeamId: 100, opponentName: null })!
    expect(sum.players!.sources).toEqual({ wards: false, plates: false })
    expect(sum.players!.wardFigures).toEqual({})
    expect(sum.players!.wards).toEqual([])
  })
})

describe('numbers around an objective and whether the prio was needed (03/12, user rules)', () => {
  const blue = objectiveRules(match, timeline, 100)!
  it('every objective carries its context: in-range counts within 5 a side, a reason that matches the verdict', () => {
    for (const o of blue.objectives) {
      const c = o.context!
      expect(c.numbers.ours + c.numbers.theirs + c.numbers.uncertain).toBeLessThanOrEqual(10)
      expect(c.numbers.ours).toBeLessThanOrEqual(5)
      if (c.prioNeeded === 'no') expect(c.reason).toBe('enemy-jungler-away')
      if (c.prioNeeded === 'not-necessarily') expect(c.missing.length).toBeGreaterThan(0)
      if (c.reason === 'enemy-backed') expect(c.prioNeeded).toBe('yes')
    }
  })
  it('a jungler without prio is not at fault when the context did not ask for it', () => {
    const t = ruleCountsOf(blue, null, 'team')!
    const j = t.prio.jungle
    expect(j.sidePrio + j.midPrioOnly + j.noPrio + j.noPrioExcused).toBe(j.engaged)
    const excused = blue.objectives.filter((o) => o.window && o.refSec <= 1200 && o.engaged && o.sideLane.state !== 'ours' && o.mid.state !== 'ours' && o.context!.prioNeeded !== 'yes').length
    expect(j.noPrioExcused).toBe(excused)
  })
})
