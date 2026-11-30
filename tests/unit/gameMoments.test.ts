import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { computeTiers, fatalThreshold } from '../../src/lib/microReview/mistakeTiers'
import { MOMENTS_SPEC, gameMoments, goldAt, goldCurveOf, missedOpportunities, type MomentMistake } from '../../src/lib/microReview/gameMoments'

/** Ten players, 13 minutes; team 100 leads by `lead` gold per player from minute 5. Kills given as [sec, victim, killer, bounty]. */
function synth(kills: Array<[number, number, number, number]>, lead = 0) {
  const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
  const participants = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5] }))
  const frame = (m: number) => ({
    timestamp: m * 60000,
    participantFrames: Object.fromEntries(participants.map((p) => [String(p.participantId), {
      participantId: p.participantId, position: p.teamId === 100 ? { x: 3000, y: 3000 } : { x: 12000, y: 12000 },
      totalGold: 500 + m * 350 + (p.teamId === 100 && m >= 5 ? lead : 0), xp: 200 + m * 300, level: 1 + m, minionsKilled: m * 8, jungleMinionsKilled: 0,
    }])),
    events: kills.filter(([s]) => Math.floor(s / 60) === m).map(([s, victimId, killerId, bounty]) => ({
      type: 'CHAMPION_KILL', timestamp: s * 1000, killerId, victimId, bounty, shutdownBounty: 0, assistingParticipantIds: [], position: { x: 7000, y: 7000 },
    })),
  })
  return { match: { info: { gameVersion: '16.22.1', gameDuration: 790, participants } }, timeline: { info: { frames: Array.from({ length: 13 }, (_, m) => frame(m)) } } }
}

describe('gold-lead curve (report § 3)', () => {
  it('one point per minute plus the end of the game, gold only, us minus them', () => {
    const g = synth([], 200)
    const curve = goldCurveOf(buildLedgerTrack(g.match, g.timeline)!, 100, 790)
    expect(curve).toHaveLength(14)
    expect(curve[4]).toEqual({ tSec: 240, gap: 0 })
    expect(curve[5]).toEqual({ tSec: 300, gap: 1000 })
    expect(curve[13]).toEqual({ tSec: 790, gap: 1000 })
    expect(goldCurveOf(buildLedgerTrack(g.match, g.timeline)!, 200)[5].gap).toBe(-1000)
  })
  it('the height of a moment is read linearly between two frames', () => {
    const curve = [{ tSec: 0, gap: 0 }, { tSec: 60, gap: 600 }]
    expect(goldAt(curve, 30)).toBe(300)
    expect(goldAt(curve, 90)).toBe(600)
    expect(goldAt([], 10)).toBeNull()
  })
})

describe('good moments « ! » (decision 3: killer of a fight netting ≥ F(t))', () => {
  it('a won fight the player killed in is a good moment, with its gold; one he only watched is not', () => {
    // 6:00, the mid (3) kills two enemies who carry 450 g bounties: net ≥ F(6:00) ≈ 727.
    const g = synth([[360, 8, 3, 450], [365, 9, 3, 450]])
    const b = gameMoments(g.match, g.timeline, 3, [])!
    const good = b.moments.filter((m) => m.kind === 'good')
    expect(good).toHaveLength(1)
    expect(good[0]).toMatchObject({ tSec: 360, tagSlug: 'fight-won', severity: null, fight: { kills: 2, teamKills: 2, teamDeaths: 0 } })
    expect(good[0].gold).toBeGreaterThanOrEqual(fatalThreshold(360))
    expect(b.goldWon).toBe(good[0].gold)
    expect(gameMoments(g.match, g.timeline, 1, [])!.moments.filter((m) => m.kind === 'good')).toHaveLength(0)
  })
  it('a small fight is not one', () => {
    const g = synth([[360, 8, 3, 300]])
    expect(gameMoments(g.match, g.timeline, 3, [])!.moments.filter((m) => m.kind === 'good')).toHaveLength(0)
  })
})

describe('the moments of a game (report § 2)', () => {
  it('mistakes carry their severity and minus their gold; the banner keeps the 3 strongest; the clip second follows the recording', () => {
    const g = synth([[200, 3, 8, 300], [360, 8, 3, 450], [365, 9, 3, 450], [600, 3, 8, 1000]])
    const mk = [{ key: 'a', tagSlug: 'bad-trade', tSec: 200, autoDetected: true }, { key: 'b', tagSlug: 'caught-out', tSec: 600, autoDetected: true }]
    const tiers = computeTiers(g.match, g.timeline, 3, mk)!
    const mistakes: MomentMistake[] = mk.map((m) => ({ ...m, tier: tiers.get(m.key)! }))
    const b = gameMoments(g.match, g.timeline, 3, mistakes, { recording: { id: 'rec1', startOffsetSec: 20 } })!
    expect(b.moments.map((m) => m.kind)).toEqual(['mistake', 'good', 'mistake'])
    const fatal = b.moments.find((m) => m.key === 'b')!
    expect(fatal).toMatchObject({ severity: 'fatale', gold: -tiers.get('b')!.gold!, recordingId: 'rec1', clipSec: 600 - 20 - MOMENTS_SPEC.clipLeadSec })
    expect(b.top).toHaveLength(3)
    expect(b.goldLost).toBe(tiers.get('a')!.gold! + tiers.get('b')!.gold!)
    // An implausible offset: no clip, no recording.
    const off = gameMoments(g.match, g.timeline, 3, mistakes, { recording: { id: 'rec1', startOffsetSec: 5000 } })!
    expect(off.moments.every((m) => m.recordingId === null && m.clipSec === null)).toBe(true)
  })
  it('an unknown severity is listed with 0 g; a manual undated mistake is not a moment; an unreadable game is null', () => {
    const g = synth([])
    const b = gameMoments(g.match, g.timeline, 3, [
      { key: 'u', tagSlug: 'bad-trade', tSec: 300, autoDetected: true, tier: null },
      { key: 'm', tagSlug: 'bad-trade', tSec: 0, autoDetected: false, tier: null },
    ])!
    expect(b.moments).toEqual([expect.objectContaining({ key: 'u', severity: null, gold: -0 })])
    expect(gameMoments({ info: { participants: [] } }, { info: { frames: [] } }, 3, [])).toBeNull()
  })
})

describe('a real game (anonymised)', () => {
  const match = (fixture as any).match, timeline = (fixture as any).timeline
  it('every player: sorted moments, ≤ 3 in the banner, missed opportunities only on objectives', () => {
    const tr = buildLedgerTrack(match, timeline)!
    for (let pid = 1; pid <= 10; pid++) {
      const b = gameMoments(match, timeline, pid, [], { track: tr })!
      expect(b.top.length).toBeLessThanOrEqual(3)
      expect(b.moments.map((m) => m.tSec)).toEqual([...b.moments.map((m) => m.tSec)].sort((x, y) => x - y))
      for (const m of b.moments.filter((x) => x.kind === 'missed')) {
        expect(['objective-free', 'objective-no-trade']).toContain(m.tagSlug)
        expect(m.gold).toBe(0)
      }
      expect(b.goldCurve.length).toBeGreaterThanOrEqual(timeline.info.frames.length)
    }
    expect(missedOpportunities(tr, 1, null)).toEqual([])
  })
})
