import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { FOUNTAIN, dist } from '../../src/lib/microReview/geometry'
import { POSITION_SPEC, buildAnchors, estimateFromAnchors, lens, precisionOf, type Anchor } from '../../src/lib/microReview/positionTrack'

const frameAnchor = (ts: number, x: number, y: number): Anchor => ({ ts, pos: { x, y }, r: 0, kind: 'frame' })

describe('positionTrack: anchors and confidence radius (02/12)', () => {
  it('between two snapshots: the straight walk, a radius that grows away from them and is zero on them', () => {
    const list = [frameAnchor(60_000, 1000, 1000), frameAnchor(120_000, 4000, 1000)]
    const at = (ms: number) => estimateFromAnchors(list, ms, 0, Infinity)!
    expect(at(60_000)).toMatchObject({ pos: { x: 1000, y: 1000 }, radius: 0 })
    expect(at(90_000).pos.x).toBeCloseTo(2500)
    expect(at(65_000).radius).toBeLessThan(at(75_000).radius)
    expect(at(75_000).radius).toBeLessThan(at(90_000).radius)
    // The confidence radius is a share of the worst case (the farthest point of the two discs' overlap).
    expect(at(90_000).radius).toBe(Math.round(at(90_000).bound * POSITION_SPEC.confidence))
  })
  it('an event anchor between the snapshots tightens the estimate; an imprecise one far away does not win', () => {
    const snaps = [frameAnchor(60_000, 1000, 1000), frameAnchor(120_000, 9000, 1000)]
    const kill: Anchor = { ts: 92_000, pos: { x: 6000, y: 2000 }, r: POSITION_SPEC.anchorRadius.special, kind: 'special' }
    const without = estimateFromAnchors(snaps, 90_000, 0, Infinity)!
    const withKill = estimateFromAnchors([snaps[0], kill, snaps[1]], 90_000, 0, Infinity)!
    expect(withKill.radius).toBeLessThan(without.radius)
    expect(dist(withKill.pos, kill.pos)).toBeLessThan(dist(without.pos, kill.pos))
    expect(withKill.gapSec).toBe(2)
    // An assist 40 s away is a worse disc than the snapshot 30 s away: the snapshot is used.
    const assist: Anchor = { ts: 50_000, pos: { x: 7000, y: 7000 }, r: POSITION_SPEC.anchorRadius.assist, kind: 'assist' }
    expect(estimateFromAnchors([assist, ...snaps], 90_000, 0, Infinity)!.pos).toEqual(without.pos)
  })
  it('a purchase far from the last known place is a recall: the radius covers both the field and the fountain', () => {
    const shop: Anchor = { ts: 100_000, pos: FOUNTAIN[100], r: POSITION_SPEC.anchorRadius.shop, kind: 'shop' }
    const list = [frameAnchor(60_000, 10_000, 4000), shop, frameAnchor(120_000, 2000, 2000)]
    const before = estimateFromAnchors(list, 80_000, 0, Infinity)!
    expect(before.kind).toBe('jump')
    expect(before.pos).toEqual({ x: 10_000, y: 4000 }) // still out there, most likely channelling
    expect(before.bound).toBeGreaterThanOrEqual(dist({ x: 10_000, y: 4000 }, FOUNTAIN[100]))
    expect(precisionOf(before.radius)).toBe('uncertain')
    const landed = estimateFromAnchors(list, 99_000, 0, Infinity)!
    expect(landed.pos).toEqual(FOUNTAIN[100]) // a second before buying: home
  })
  it('no disc crosses a death: before it the walk ends at the body, after it the life starts at the fountain', () => {
    const list = [frameAnchor(60_000, 5000, 5000), { ts: 80_000, pos: { x: 6000, y: 6000 }, r: 300, kind: 'death' } as Anchor, { ts: 100_000, pos: FOUNTAIN[100], r: 600, kind: 'respawn' } as Anchor, frameAnchor(120_000, 3000, 3000)]
    const after = estimateFromAnchors(list, 105_000, 100_000, Infinity)!
    expect(dist(after.pos, FOUNTAIN[100])).toBeLessThan(dist(after.pos, { x: 6000, y: 6000 }))
    const beforeDeath = estimateFromAnchors(list, 79_000, 0, 80_000)!
    expect(dist(beforeDeath.pos, { x: 6000, y: 6000 })).toBeLessThan(500)
  })
  it('the overlap of two discs: inside both, a jump when they do not meet', () => {
    const L = lens({ x: 0, y: 0 }, 1000, { x: 1500, y: 0 }, 1000)
    expect(L.jump).toBe(false)
    expect(L.centre.x).toBeCloseTo(750)
    expect(L.radius).toBeLessThan(1000)
    expect(lens({ x: 0, y: 0 }, 500, { x: 3000, y: 0 }, 500)).toMatchObject({ jump: true, radius: 2000 })
  })
  it('precision levels: spot ≤ 1 470, zone ≤ 3 700, uncertain beyond', () => {
    expect(precisionOf(1470)).toBe('spot')
    expect(precisionOf(1471)).toBe('zone')
    expect(precisionOf(3700)).toBe('zone')
    expect(precisionOf(3701)).toBe('uncertain')
  })
  it('a real game: every snapshot is an anchor of radius 0, the dead are not anchored on their snapshots, purchases sit at the fountain', () => {
    const tr = buildLedgerTrack((fixture as any).match, (fixture as any).timeline)!
    const anchors = buildAnchors(tr.frames, tr.clock.ts, tr.events, tr.lives, tr.teamOf)
    const all = [...anchors.values()].flat()
    expect(all.some((a) => a.kind === 'shop')).toBe(true)
    expect(all.some((a) => a.kind === 'killer')).toBe(true)
    for (const [id, list] of anchors) for (const a of list) if (a.kind === 'frame') expect(tr.deadAt(id, a.ts)).toBe(false)
    // The ledger exposes the estimate; on a snapshot of a living champion it is the snapshot itself.
    const p = tr.parts[0].participantId
    const i = [...Array(tr.frames.length).keys()].find((k) => k > 2 && !tr.deadAt(p, tr.clock.ts(k)))!
    expect(tr.posInfoAt(p, tr.clock.ts(i))).toMatchObject({ pos: tr.pframe(i, p).position, radius: 0 })
  })
})
