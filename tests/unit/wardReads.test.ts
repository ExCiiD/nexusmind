import { describe, expect, it } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { halfOf, wardFigures, wardReads } from '../../src/lib/microReview/wardReads'
import { WARD_SPOTS } from '../../src/lib/microReview/wardSpots'
import { BARON_PIT, DRAGON_PIT, dist } from '../../src/lib/microReview/geometry'
import type { ObjectiveRulesBlock } from '../../src/lib/microReview/objectiveRules'
import { gameSamples, ReferenceBuilder } from '../../src/lib/rankReferenceBuild'
import { objectiveRules } from '../../src/lib/microReview/objectiveRules'
import { ruleCountsOf, sumRuleCounts } from '../../src/lib/objectiveRuleFigures'

/** 10 players, 16 minutes; positions per player and minute; team 100 leads by `lead` gold per player from minute 5. */
type P = { x: number; y: number }
function synth(pos: Record<number, P | ((m: number) => P)>, events: any[], lead = 0) {
  const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
  const participants = Array.from({ length: 10 }, (_, i) => ({ participantId: i + 1, teamId: i < 5 ? 100 : 200, teamPosition: roles[i % 5] }))
  const frame = (m: number) => ({
    timestamp: m * 60000,
    participantFrames: Object.fromEntries(participants.map((p) => [String(p.participantId), {
      participantId: p.participantId, position: (() => { const v = pos[p.participantId]; return typeof v === 'function' ? v(m) : v ?? (p.teamId === 100 ? { x: 3000, y: 3000 } : { x: 12000, y: 12000 }) })(),
      totalGold: 500 + m * 400 + (p.teamId === 100 && m >= 5 ? lead : 0), xp: m * 400, level: 1 + m, minionsKilled: m * 8, jungleMinionsKilled: 0,
    }])),
    events: events.filter((e) => Math.floor(e.timestamp / 60000) === m),
  })
  return { match: { info: { gameVersion: '16.22.1', gameDuration: 960, queueId: 420, participants } }, timeline: { info: { frames: Array.from({ length: 17 }, (_, m) => frame(m)) } } }
}
const ward = (t: number, creatorId: number, wardType = 'SIGHT_WARD') => ({ type: 'WARD_PLACED', timestamp: t, creatorId, wardType })
const rules = (objectives: any[]) => ({ 100: { objectives } as unknown as ObjectiveRulesBlock, 200: { objectives: objectives.map((o) => ({ ...o, ours: !o.ours })) } as unknown as ObjectiveRulesBlock })

describe('ward spots of the user map (02/12)', () => {
  it('the pits fall inside their own cluster; every spot is on the half of its objective', () => {
    const near = (p: { x: number; y: number }, o: string) => Math.min(...WARD_SPOTS.filter((s) => s.objective === o && s.kind === 'pit').map((s) => dist(s.at, p)))
    expect(near(BARON_PIT, 'baron')).toBeLessThan(400)
    expect(near(DRAGON_PIT, 'dragon')).toBeLessThan(1200)
    for (const s of WARD_SPOTS) expect(halfOf(s.at)).toBe(s.objective === 'baron' ? 'top' : 'bot')
    expect(WARD_SPOTS).toHaveLength(28)
  })
})

describe('ward reads (02/12)', () => {
  it('map halves split on the mid diagonal: Baron side top, Dragon side bot', () => {
    expect(halfOf({ x: 5007, y: 10471 })).toBe('top')
    expect(halfOf({ x: 9866, y: 4414 })).toBe('bot')
  })
  it('a ward near the Dragon pit placed in the minute before the Dragon is a setup ward; the place is estimated from the placer', () => {
    const g = synth({ 5: { x: 9300, y: 4900 } }, [ward(540_000, 5, 'CONTROL_WARD')])
    const tr = buildLedgerTrack(g.match, g.timeline)!
    const r = wardReads(g.match, g.timeline, { track: tr, rules: rules([{ kind: 'dragon', atSec: 580, ours: true, blocked: null }]) })!
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ pid: 5, team: 100, zone: 'dragon', setupFor: { kind: 'dragon', atSec: 580, ours: true }, precise: true, bad: null })
    const f = wardFigures(r, { team: 100 })
    expect(f).toMatchObject({ wards: 1, setup: 1, setupObjectives: { n: 1, taken: 1 }, byZone: { dragon: 1, baron: 0, other: 0 } })
  })
  it('deep wards: in the enemy jungle offensive, in its own defensive; the river follows who is ahead in gold', () => {
    // Blue jungler (2) deep in the red jungle (top-right side of the red half), red jungler (7) in its own jungle.
    const g = synth({ 2: { x: 10500, y: 7500 }, 7: { x: 11000, y: 7000 }, 4: { x: 7400, y: 7600 } }, [ward(420_000, 2), ward(420_000, 7), ward(420_000, 4)], 400)
    const r = wardReads(g.match, g.timeline, { rules: rules([]) })!
    const by = (pid: number) => r.find((x) => x.pid === pid)!
    expect(by(2)).toMatchObject({ territory: 'enemy', deep: 'offensive', stance: 'offensive' })
    expect(by(7)).toMatchObject({ territory: 'own', deep: 'defensive', stance: 'defensive' })
    // 2 000 g ahead as a team: a river ward is offensive (gold first)
    expect(by(4).goldGap).toBe(2000)
  })
  it('a ward on the other half of the play that follows is bad, unless the placer stays on that half', () => {
    const away = synth({ 1: { x: 3000, y: 11000 } }, [ward(530_000, 1)])
    const r1 = wardReads(away.match, away.timeline, { rules: rules([{ kind: 'dragon', atSec: 570, ours: false, blocked: null }]) })!
    expect(r1[0].bad).toBeNull() // the placer stays top while the Dragon (bot) is played: the ward covers them, not bad
    // The placer wards top at 8:02, then goes to the Dragon (bot) played at 9:00: the ward is on the wrong half (8:02 is
    // 2 s from a snapshot: the place is precise; at 8:10 it would already be « uncertain » and nothing would be claimed).
    const moved = synth({ 1: (m: number) => (m <= 8 ? { x: 3000, y: 11000 } : { x: 9800, y: 4500 }) }, [ward(482_000, 1)])
    const r2 = wardReads(moved.match, moved.timeline, { rules: rules([{ kind: 'dragon', atSec: 540, ours: false, blocked: null }]) })!
    expect(r2[0].bad).toEqual({ play: 'objective', atSec: 540 })
    expect(wardFigures(r2, { pid: 1 })).toMatchObject({ bad: 1, badExamples: [{ tSec: 482, play: 'objective', playAtSec: 540 }] })
  })
  it('a real game reads without failing; the figures add up', () => {
    const match = (fixture as any).match, timeline = (fixture as any).timeline
    const r = wardReads(match, timeline)!
    const f = wardFigures(r, { team: 100 })
    expect(f.byZone.dragon + f.byZone.baron + f.byZone.other).toBe(f.wards)
    expect(f.stance.offensive + f.stance.defensive + f.stance.neutral).toBe(f.wards)
  })
})

describe('session sheet: crossmap context and duo (02/12)', () => {
  const match = (fixture as any).match, timeline = (fixture as any).timeline
  const blue = objectiveRules(match, timeline, 100) as ObjectiveRulesBlock
  it('justified by reason, examples with a timer, duo only for a bot-lane player', () => {
    const team = ruleCountsOf(blue, null, 'team', 'g1')!
    const c = team.crossmap
    const justified = c.before14.justified + c.after14.justified
    expect(Object.values(c.justifiedBy!).reduce((s, n) => s + n, 0)).toBe(justified)
    for (const e of c.examples!) expect(e).toMatchObject({ gameId: 'g1' })
    expect(c.examples!.filter((e) => e.verdict === 'traded').length).toBeLessThanOrEqual(2)
    expect(team.duoApplies).toBe(true)
    const pidOf = (role: string) => blue.roles.find((r) => r.role === role)!.pid
    expect(ruleCountsOf(blue, pidOf('TOP'))!.duoApplies).toBe(false)
    expect(ruleCountsOf(blue, pidOf('UTILITY'))!.duoApplies).toBe(true)
    expect(sumRuleCounts([ruleCountsOf(blue, pidOf('TOP')), ruleCountsOf(blue, pidOf('BOTTOM'))])!.duoApplies).toBe(true)
  })
})

describe('local rank reference: per-game samples (02/12)', () => {
  it('a game becomes rows once, the builder adds them back the same as from the game', () => {
    const match = { ...(fixture as any).match, info: { ...(fixture as any).match.info, queueId: 420, gameDuration: 1800, gameCreation: Date.UTC(2026, 5, 1) } }
    const s = gameSamples(match, (fixture as any).timeline, 2026)!
    expect(s.rows.length).toBe(10)
    const a = new ReferenceBuilder(); a.addGame(match, (fixture as any).timeline, 2026)
    const b = new ReferenceBuilder(); b.addSamples(JSON.parse(JSON.stringify(s)))
    expect(b.build('local', 2026, 'x').roles).toEqual(a.build('local', 2026, 'x').roles)
    expect(gameSamples({ info: { ...match.info, queueId: 440 } }, null, 2026)).toBeNull()
  })
})
