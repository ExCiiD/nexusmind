import { describe, expect, it } from 'vitest'
import { buildTimelineState, teamCall, TIMELINE_STATE_SPEC } from '../../src/lib/microReview/timelineState'
import { frameClock } from '../../src/lib/microReview/winProbability'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'

const parts = [{ participantId: 1, teamId: 100 }, { participantId: 2, teamId: 200 }]
const frames = [0, 1, 2, 3].map((m) => ({
  timestamp: m * 60000,
  participantFrames: {
    1: { participantId: 1, level: m === 0 ? 1 : 2 + m, totalGold: 500 + m * 1000, xp: m * 600, position: { x: 1000, y: 1000 } },
    2: { participantId: 2, level: 1 + m, totalGold: 500 + m * 600, xp: m * 500, position: { x: 9000, y: 9000 } },
  },
}))
const events = [
  { type: 'LEVEL_UP', participantId: 1, level: 2, timestamp: 20_000 },
  { type: 'LEVEL_UP', participantId: 1, level: 3, timestamp: 50_000 },
  { type: 'LEVEL_UP', participantId: 1, level: 4, timestamp: 70_000 },
  { type: 'CHAMPION_KILL', killerId: 1, victimId: 2, bounty: 300, shutdownBounty: 0, timestamp: 90_000, position: { x: 5000, y: 5000 } },
]

describe('timelineState: level, gold and XP at the time, who is ahead (02/12)', () => {
  const st = buildTimelineState(frames, frameClock(frames), events, parts)
  it('the level comes from the LEVEL_UP events, not the snapshot before', () => {
    expect(st.levelAt(1, 55_000)).toBe(3) // the 0:00 snapshot says 1
    expect(st.levelAt(1, 75_000)).toBe(4)
    expect(st.levelAt(2, 90_000)).toBe(2) // no LEVEL_UP for 2: its snapshot
  })
  it('gold: the line between the snapshots, the kill bounty at its exact time', () => {
    // 1:00 → 2:00: +1 000, of which 300 from the kill at 1:30; the passive 700 spreads over the minute.
    expect(st.goldAt(1, 89_000)).toBeCloseTo(1500 + 700 * (29 / 60), 0)
    expect(st.goldAt(1, 90_000)).toBeCloseTo(1500 + 350 + 300, 0)
    expect(st.goldAt(1, 120_000)).toBe(2500)
    expect(st.xpAt(2, 90_000)).toBeCloseTo(750)
  })
  it('the team gap carries a margin: 0 on a snapshot, the largest halfway', () => {
    expect(st.teamGapAt(100, 120_000)).toEqual({ gap: 800, margin: 0 })
    const mid = st.teamGapAt(100, 150_000)
    expect(mid.margin).toBe(Math.round(TIMELINE_STATE_SPEC.teamGapP90At60s * Math.sqrt(15 / 30)))
  })
  it('who is ahead: uncertain when the margin straddles the threshold', () => {
    expect(teamCall(1600, 500, 1000)).toBe('ahead')
    expect(teamCall(1200, 500, 1000)).toBe('uncertain')
    expect(teamCall(300, 500, 1000)).toBe('even')
    expect(teamCall(-700, 500, 1000)).toBe('uncertain')
    expect(teamCall(-1600, 0, 1000)).toBe('behind')
  })
  it('the ledger reads the respawn from the exact level', () => {
    const tr = buildLedgerTrack({ info: { participants: parts } }, { info: { frames: frames.map((f, m) => ({ ...f, events: m === 1 ? events : [] })) } })!
    expect(tr.state.levelAt(1, 75_000)).toBe(4)
  })
})
