/**
 * The Lab's tiers as the app computes them (electron/main/mistakeTiers.ts), from the cached match and timeline.
 * Regression of 29/11/2026: timelineFromRow gives the timeline as JSON TEXT, and beta.27/.28 handed that string to
 * computeTiers. Every tier came out unknown, so the Lab hid the tiers. The pure tests (mistakeTiers.test.ts) passed
 * objects and never saw it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import fixture from './fixtures/objective-rules-real-game.json'

const h = vi.hoisted(() => ({ stored: [] as any[] }))
vi.mock('../../electron/main/database', () => ({
  getPrisma: () => ({
    mistake: {
      findMany: async () => [
        { id: 'm1', gameId: 'g1', gameTimeSec: 600, autoDetected: true, tag: { slug: 'caught-out' } },
        { id: 'm2', gameId: 'g1', gameTimeSec: 1300, autoDetected: false, tag: { slug: 'bad-positioning' } },
      ],
    },
    game: { findUnique: async () => ({ id: 'g1', matchId: 'EUW1_1', champion: 'Vi', win: true }) },
    matchCache: { findUnique: async () => ({ matchId: 'EUW1_1', matchJson: JSON.stringify(fixture.match), timelineJson: 'stored' }) },
    user: { findFirst: async () => ({ id: 'u1', puuid: 'p1' }) },
    account: { findMany: async () => [] },
    $queryRawUnsafe: async () => h.stored,
    $executeRawUnsafe: async (sql: string, ...args: any[]) => { if (sql.startsWith('INSERT')) h.stored.push(args) },
  }),
}))
// As in the app: the decoded timeline is a JSON string.
vi.mock('../../electron/main/matchStore', () => ({ timelineFromRow: () => JSON.stringify(fixture.timeline) }))
vi.mock('../../electron/main/mistakeDetector', () => ({ participantIdOf: () => 3 }))

import { ensureGameTiers } from '../../electron/main/mistakeTiers'

beforeEach(() => { h.stored = [] })

describe('tiers computed by the app from the cache', () => {
  it('reads the timeline text and gives every mistake a tier (none left unknown)', async () => {
    const tiers = await ensureGameTiers('g1')
    expect([...tiers.keys()].sort()).toEqual(['m1', 'm2'])
    for (const t of tiers.values()) expect(['fatal', 'critical', 'medium', 'trivial']).toContain(t.tier)
    expect(h.stored).toHaveLength(2)
  })
})
