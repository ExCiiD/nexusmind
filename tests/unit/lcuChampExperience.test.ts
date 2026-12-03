import { describe, expect, it } from 'vitest'
import { fillChampExperience } from '../../electron/main/lcuCore'
import { buildPlayerRadar } from '../../src/lib/playerSessionStatsCore'

describe('custom games: total XP from the timeline (user report 02/12, XP/min read 0)', () => {
  it('copies the last frame XP into champExperience when the client stats lack it', () => {
    const match = { info: { participants: [{ participantId: 1 }, { participantId: 2, champExperience: 9000 }] } }
    const timeline = { info: { frames: [
      { participantFrames: { 1: { xp: 100 }, 2: { xp: 120 } } },
      { participantFrames: { 1: { xp: 12345 }, 2: { xp: 8000 } } },
    ] } }
    fillChampExperience(match, timeline)
    expect(match.info.participants[0]).toMatchObject({ champExperience: 12345 })
    expect(match.info.participants[1]).toMatchObject({ champExperience: 9000 })
  })

  it('leaves the match untouched without a timeline frame', () => {
    const match = { info: { participants: [{ participantId: 1 }] } }
    fillChampExperience(match, { info: { frames: [] } })
    expect(match.info.participants[0]).not.toHaveProperty('champExperience')
  })

  it('drops the XP@15 radar axis when both sides are unknown instead of showing 0 vs 0', () => {
    const line = (xp: number) => ({
      memberId: 'a', displayName: '', role: 'TOP', gamesPlayed: 1, wins: 1, winRate: 100,
      averages: { kda: 2, kills: 2, deaths: 1, assists: 0, cs: 200, csPerMin: 8, damage: 1, damagePerMin: 500, damageTaken: 1, ccTime: 0,
        visionScore: 20, wardsPlaced: 0, wardsKilled: 0, controlWards: 0, gold: 1, goldPerMin: 400, xpPerMin: xp, damagePerGold: 1 },
      shares: { damagePct: 0, goldPct: 0, visionPct: 0, damageTakenPct: 0, ccPct: 0, kpPct: 50 },
      byChampion: [],
    })
    // 03/12: the Empreinte's XP axis is XP@15 (the lane summary at 15:00).
    const at15 = (xp: number) => ({ at15: { cs: 100, gold: 5000, xp, level: 9 } })
    expect(buildPlayerRadar(line(0) as never, line(0) as never, 1800, { player: at15(0), opponent: at15(0) }).map((a) => a.key)).not.toContain('xp15')
    expect(buildPlayerRadar(line(500) as never, line(450) as never, 1800, { player: at15(7000), opponent: at15(6500) }).map((a) => a.key)).toContain('xp15')
  })
})
