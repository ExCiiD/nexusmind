import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { extractTeamTimeline } from '../../src/lib/teamTimelineCore'
import { AFTER_MIN, goldWindow, recordOfGame, teamRecap, type TeamGameRecord } from '../../src/lib/teamRecapCore'

/**
 * v2.0 feedback (11/12): « gold après un nash » to check on real games, « gold après un ancestral » never had a value.
 * Four real ranked games from the local match cache, trimmed (tests/unit/fixtures/team-gold-after-real-games.json:
 * teams, wins, frames' totalGold, objective / kill events; no player data).
 */
interface Fixture { label: string; match: any; timeline: any }
const FIXTURES: Fixture[] = JSON.parse(readFileSync(new URL('./fixtures/team-gold-after-real-games.json', import.meta.url), 'utf8'))

function recordOf(f: Fixture, ourTeamId: 100 | 200): TeamGameRecord {
  const summary = extractTeamTimeline(f.match, f.timeline, { gameId: f.label, matchId: f.label, source: 'flex', ourTeamId, opponentName: null })
  return recordOfGame({
    key: `${f.label}:${ourTeamId}`, matchId: f.label, source: 'flex', playedAt: 1, sessionId: null, unplanned: false,
    participants: f.match.info.participants, durationSec: f.match.info.gameDuration, ourTeamId, summary, memberOf: () => null,
  })
}

/** Our team's totalGold straight from the raw frames at `sec` (between the frames by their own timestamps). */
function rawTeamGold(f: Fixture, team: 100 | 200, sec: number): number {
  const frames: any[] = f.timeline.info.frames
  const teamOf = new Map<number, number>(f.match.info.participants.map((p: any) => [p.participantId, p.teamId]))
  const sum = (fr: any) => Object.values<any>(fr.participantFrames).reduce((s, pf) => s + (teamOf.get(pf.participantId) === team ? pf.totalGold : 0), 0)
  const ms = sec * 1000
  const i = frames.findIndex((fr, k) => k + 1 < frames.length && frames[k + 1].timestamp >= ms)
  const a = frames[i], b = frames[i + 1]
  return sum(a) + (sum(b) - sum(a)) * ((ms - a.timestamp) / (b.timestamp - a.timestamp))
}

const eventsOf = (f: Fixture, kind: 'baron' | 'elder') => (f.timeline.info.frames as any[]).flatMap((fr) => fr.events)
  .filter((e) => e.type === 'ELITE_MONSTER_KILL' && (kind === 'baron' ? e.monsterType === 'BARON_NASHOR' : e.monsterSubType === 'ELDER_DRAGON'))

describe('gold after a nash / an elder on real games', () => {
  it('the timeline maps every ELITE_MONSTER_KILL DRAGON / ELDER_DRAGON and BARON_NASHOR to its team', () => {
    for (const f of FIXTURES) for (const team of [100, 200] as const) {
      const r = recordOf(f, team)
      for (const kind of ['baron', 'elder'] as const) {
        const raw = eventsOf(f, kind)
        const mapped = r.events.filter((e) => e.kind === kind)
        expect(mapped.length, `${f.label} ${kind}`).toBe(raw.length)
        expect(mapped.filter((e) => e.ours).length, `${f.label} ${kind} ours`).toBe(raw.filter((e) => e.killerTeamId === team).length)
      }
    }
  })

  it('keeps the gold series past minute 30 (every elder of the cache is after 29:00)', () => {
    for (const f of FIXTURES) {
      const r = recordOf(f, 100)
      expect(r.teamGold.length).toBe(f.timeline.info.frames.length)
      expect(r.goldDiff.length).toBe(f.timeline.info.frames.length)
    }
  })

  it('an elder now has a value for the team that took it, in every game', () => {
    for (const f of FIXTURES) {
      const taker = eventsOf(f, 'elder')[0].killerTeamId as 100 | 200
      const recap = teamRecap([recordOf(f, taker)])
      expect(recap.afterElder.count, f.label).toBeGreaterThan(0)
      expect(recap.afterElder.gained, f.label).not.toBeNull()
      expect(recap.afterElder.gained!, f.label).toBeGreaterThan(0)
    }
  })

  it('a full window equals the team gold read from the raw frames, AFTER_MIN minutes from the take', () => {
    // real-1: red took the elder at 34:14, the game ended at 39:01, so the 3 minutes fit.
    const f = FIXTURES[0]
    const elder = eventsOf(f, 'elder')[0]
    const at = Math.round(elder.timestamp / 1000)
    const team = elder.killerTeamId as 100 | 200
    const want = rawTeamGold(f, team, at + AFTER_MIN * 60) - rawTeamGold(f, team, at)
    const got = goldWindow(recordOf(f, team), at).gained!
    // Frames land a few hundred ms after each minute and takes are rounded to the second: within 1 %.
    expect(Math.abs(got - want) / want).toBeLessThan(0.01)
  })

  it('a take the game ends soon after reads until the end, scaled to AFTER_MIN minutes', () => {
    // real-3: blue took the elder at 30:14 and won at 31:16 (62 s): the gold of those 62 s, × 180 / 62.
    const f = FIXTURES[2]
    const elder = eventsOf(f, 'elder')[0]
    const at = Math.round(elder.timestamp / 1000)
    const team = elder.killerTeamId as 100 | 200
    const end = f.match.info.gameDuration
    const want = ((rawTeamGold(f, team, end - 0.001) - rawTeamGold(f, team, at)) * AFTER_MIN * 60) / (end - at)
    const got = goldWindow(recordOf(f, team), at).gained!
    expect(Math.abs(got - want) / want).toBeLessThan(0.02)
  })

  it('nash: only our takes count, and the swing is the gap change over the same window', () => {
    // real-2: blue nash at 20:54 (full window), red nash at 37:07 two minutes before the end.
    const f = FIXTURES[1]
    const blue = teamRecap([recordOf(f, 100)])
    const red = teamRecap([recordOf(f, 200)])
    expect(blue.afterBaron.count).toBe(1)
    expect(red.afterBaron.count).toBe(1)
    const at = Math.round(eventsOf(f, 'baron')[0].timestamp / 1000)
    const gain = (team: 100 | 200) => rawTeamGold(f, team, at + 180) - rawTeamGold(f, team, at)
    expect(Math.abs(blue.afterBaron.gained! - gain(100)) / gain(100)).toBeLessThan(0.01)
    expect(Math.abs(blue.afterBaron.swing! - (gain(100) - gain(200)))).toBeLessThan(0.01 * gain(100))
    // The red nash was taken 2 min before the end: still read (scaled), not dropped.
    expect(red.afterBaron.gained).not.toBeNull()
  })
})
