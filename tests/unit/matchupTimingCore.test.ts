import { describe, expect, it } from 'vitest'
import { normalizeTiming, type MatchupTiming } from '../../src/lib/matchupBoardCore'
import { levelAt, levelTime, readMatchupReviewTimeline, timingWindows, windowAt, windowReached } from '../../src/lib/matchupTimingCore'

const T = (o: Partial<MatchupTiming>): MatchupTiming => ({ at: '', kind: 'level', who: 'me', note: '', level: null, itemId: null, endLevel: null, ...o })
// Level 2 at 1:30, 3 at 2:40, 4 at 3:50, 5 at 5:00, 6 at 6:20.
const me = { levelUps: [90, 160, 230, 300, 380], items: [{ itemId: 3078, sec: 610 }, { itemId: 3078, sec: 900 }] }
const them = { levelUps: [100, 170, 250, 320, 400, 520], items: [{ itemId: 6631, sec: 700 }] }
const END = 1500

describe('levelTime / levelAt', () => {
  it('level 1 is the start, the others the level-ups in order', () => {
    expect(levelTime(me.levelUps, 1)).toBe(0)
    expect(levelTime(me.levelUps, 2)).toBe(90)
    expect(levelTime([300, 90, 160], 3)).toBe(160)
    expect(levelTime(me.levelUps, 6)).toBe(380)
  })
  it('a level never reached or out of range is null', () => {
    expect(levelTime(me.levelUps, 7)).toBeNull()
    expect(levelTime(me.levelUps, 0)).toBeNull()
    expect(levelTime(me.levelUps, 19)).toBeNull()
  })
  it('reads the level at a second', () => {
    expect(levelAt(me.levelUps, 0)).toBe(1)
    expect(levelAt(me.levelUps, 160)).toBe(3)
    expect(levelAt(me.levelUps, 1000)).toBe(6)
  })
})

describe('timingWindows', () => {
  it('without an end: from the level to the next level', () => {
    expect(timingWindows([T({ level: 4, at: 'lvl 4' })], { me, them }, END)).toEqual([
      { index: 0, who: 'me', kind: 'level', level: 4, itemId: null, label: 'lvl 4', startSec: 230, endSec: 300 },
    ])
  })
  it('with an end level: from the start to that level', () => {
    const [w] = timingWindows([T({ level: 3, endLevel: 6 })], { me, them }, END)
    expect([w.startSec, w.endSec]).toEqual([160, 380])
  })
  it("the opponent's timing reads the opponent's levels", () => {
    const [w] = timingWindows([T({ level: 6, who: 'them' })], { me, them }, END)
    expect([w.startSec, w.endSec, w.who]).toEqual([400, 520, 'them'])
  })
  it('« both » reads my levels', () => {
    expect(timingWindows([T({ level: 2, who: 'both' })], { me, them }, END)[0].startSec).toBe(90)
  })
  it('an end never reached closes at the game end; a level never reached gives nothing', () => {
    expect(timingWindows([T({ level: 6 })], { me, them }, END)[0].endSec).toBe(END)
    expect(timingWindows([T({ level: 3, endLevel: 9 })], { me, them }, END)[0].endSec).toBe(END)
    expect(timingWindows([T({ level: 9 })], { me, them }, END)).toEqual([])
  })
  it('an item: from its first purchase to the next level, or to the end level', () => {
    // Bought at 610 s while level 6 (7 never reached): open to the end.
    expect(timingWindows([T({ kind: 'item', itemId: 3078, at: 'Trinity' })], { me, them }, END)[0]).toMatchObject({ startSec: 610, endSec: END, level: 6, itemId: 3078 })
    const [w] = timingWindows([T({ kind: 'item', itemId: 6631, who: 'them' })], { me, them }, END)
    expect([w.startSec, w.endSec, w.level]).toEqual([700, END, 7])
    const [x] = timingWindows([T({ kind: 'item', itemId: 6631, who: 'them', endLevel: 5 })], { me, them: { ...them, items: [{ itemId: 6631, sec: 200 }] } }, END)
    expect([x.startSec, x.endSec]).toEqual([200, 320])
  })
  it('an item never bought, free-text timings and a missing opponent give nothing', () => {
    expect(timingWindows([T({ kind: 'item', itemId: 1055 }), T({ kind: 'other', at: 'Drake' }), T({ level: 3, who: 'them' })], { me, them: null }, END)).toEqual([])
  })
  it('sorts by start and keeps each timing index', () => {
    const ws = timingWindows([T({ level: 6 }), T({ level: 2 })], { me, them }, END)
    expect(ws.map((w) => w.index)).toEqual([1, 0])
  })
})

describe('windowReached / windowAt', () => {
  const ws = timingWindows([T({ level: 4 }), T({ level: 6, who: 'them' })], { me, them }, END)
  it('prompts when playback passes a start', () => {
    expect(windowReached(229, 230.5, ws, new Set())?.level).toBe(4)
    expect(windowReached(399.5, 400.2, ws, new Set())?.who).toBe('them')
  })
  it('never after an answer, a seek or a jump back', () => {
    expect(windowReached(229, 231, ws, new Set([0]))).toBeNull()
    expect(windowReached(100, 235, ws, new Set())).toBeNull()
    expect(windowReached(240, 229, ws, new Set())).toBeNull()
  })
  it('finds the window under the playhead', () => {
    expect(windowAt(250, ws)?.level).toBe(4)
    expect(windowAt(330, ws)).toBeNull()
  })
})

describe('normalizeTiming', () => {
  it('reads the level of older cards from their label', () => {
    expect(normalizeTiming({ at: 'lvl 3', kind: 'level' }).level).toBe(3)
    expect(normalizeTiming({ at: '6', kind: 'level' }).level).toBe(6)
    expect(normalizeTiming({ at: 'Niveau 11', kind: 'level' }).level).toBe(11)
    expect(normalizeTiming({ at: 'après Sheen', kind: 'level' }).level).toBeNull()
  })
  it('drops an end that is not after the start, and ids of the wrong kind', () => {
    expect(normalizeTiming({ kind: 'level', level: 6, endLevel: 4 }).endLevel).toBeNull()
    expect(normalizeTiming({ kind: 'level', level: 6, endLevel: 9 }).endLevel).toBe(9)
    expect(normalizeTiming({ kind: 'level', level: 6, itemId: 3078 }).itemId).toBeNull()
    expect(normalizeTiming({ kind: 'item', itemId: 3078, level: 6 })).toMatchObject({ itemId: 3078, level: null })
    expect(normalizeTiming({ kind: 'other', at: 'Drake', endLevel: 8 }).endLevel).toBeNull()
  })
})

describe('readMatchupReviewTimeline', () => {
  const match = { info: { gameDuration: 1500, participants: [
    { puuid: 'mine', participantId: 2, teamId: 100, championName: 'Jax', teamPosition: 'TOP' },
    { puuid: 'x', participantId: 7, teamId: 200, championName: 'Darius', teamPosition: 'TOP' },
    { puuid: 'y', participantId: 8, teamId: 200, championName: 'Lux', teamPosition: 'MIDDLE' },
  ] } }
  const timeline = { info: { frames: [
    { events: [{ type: 'LEVEL_UP', participantId: 2, timestamp: 90_000 }, { type: 'LEVEL_UP', participantId: 7, timestamp: 100_000 }, { type: 'LEVEL_UP', participantId: 8, timestamp: 95_000 }] },
    { events: [{ type: 'ITEM_PURCHASED', participantId: 2, itemId: 3078, timestamp: 610_000 }, { type: 'LEVEL_UP', participantId: 2, timestamp: 160_000 }] },
  ] } }
  it('finds me, my lane opponent and both progressions', () => {
    const r = readMatchupReviewTimeline(match, timeline, ['mine'])
    expect(r).toMatchObject({ champion: 'Jax', lane: 'top', opponent: 'Darius', gameEndSec: 1500 })
    expect(r?.me).toEqual({ levelUps: [90, 160], items: [{ itemId: 3078, sec: 610 }] })
    expect(r?.them?.levelUps).toEqual([100])
  })
  it('null when the player is not in the match', () => {
    expect(readMatchupReviewTimeline(match, timeline, ['other'])).toBeNull()
    expect(readMatchupReviewTimeline(null, null, ['mine'])).toBeNull()
  })
})
