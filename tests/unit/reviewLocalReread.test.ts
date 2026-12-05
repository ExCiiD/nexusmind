import { describe, expect, it } from 'vitest'
import { rereadLocalSummaries, type SessionSheetData } from '../../src/lib/collectiveStatsData'

// 05/12: the « Bilan des sessions » re-extracts, from this PC's raw timelines, the summaries written before the fight block.
const game = (id: string, timelineSummary: unknown, matchJson: unknown = { info: {} }) => ({
  playedAt: 1, source: 'scrim' as const, sessionId: 's',
  input: { id, matchId: `EUW1_${id}`, matchJson, ourTeamId: 100 as const, timelineSummary },
})

describe('rereadLocalSummaries', () => {
  it('re-extracts the games whose summary is stale, keeps the others, never throws', async () => {
    const data = { games: [game('old', { version: 0 }), game('nomatch', null, null), game('fail', null), game('gone', null)], members: [], sessions: [] } as unknown as SessionSheetData
    const asked: string[] = []
    const fresh = { version: 1, events: [], goldDiffByMinute: [], players: { fights: [] } }
    const out = await rereadLocalSummaries(data, async (id) => {
      asked.push(id)
      if (id === 'fail') throw new Error('boom')
      if (id === 'gone') return { unavailable: 'no-local-timeline' }
      return fresh
    })
    expect(asked.sort()).toEqual(['fail', 'gone', 'old'])
    expect(out.games[0].input.timelineSummary).toBe(fresh)
    expect(out.games[2].input.timelineSummary).toBeNull()
    expect(out.games[3].input.timelineSummary).toBeNull()
  })

  it('reads nothing when every summary is current', async () => {
    const data = { games: [], members: [], sessions: [] } as unknown as SessionSheetData
    let calls = 0
    await rereadLocalSummaries(data, async () => { calls++; return null })
    expect(calls).toBe(0)
  })
})
