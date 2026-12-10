import { beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import { RIOT_SILENT_AFTER_TRIES, liveTeamSessions, routeNewGame, sessionsTakingCustoms, setLiveTeamSessionsProvider } from '../../electron/main/teamRoutingCore'

/**
 * 01/12/2026, docs/audits/BUG_SESSION_EQUIPE_CUSTOMS_01-12.md: a team session auto-started (scrim, 19:00-21:00), a
 * solo session started at the first game and took the customs; nothing reached the team session.
 */
const db = vi.hoisted(() => ({
  active: null as null | { id: string; autoStarted: boolean; _count: { games: number } },
  off: { id: 'off-container' },
  created: [] as unknown[],
}))
vi.mock('../../electron/main/database', () => ({
  getPrisma: () => ({
    session: {
      findFirst: async ({ where }: any) => (where.objectiveId === '__review_only__' ? db.off : db.active),
      create: async ({ data }: any) => { db.created.push(data); return { id: 'new-solo' } },
    },
    user: { findFirst: async () => ({ id: 'u1' }) },
  }),
}))
vi.mock('../../electron/main/streak', () => ({ bumpStreak: async () => {} }))

beforeEach(() => { db.active = null; db.created = []; setLiveTeamSessionsProvider(null) })

describe('routing rules (teamRoutingCore)', () => {
  it('a team session wins over an automatic solo session, never over one the player started', () => {
    expect(routeNewGame({ id: 's', autoStarted: true }, true)).toBe('off-session')
    expect(routeNewGame({ id: 's', autoStarted: false }, true)).toBe('active')
    expect(routeNewGame({ id: 's', autoStarted: true }, false)).toBe('active')
    expect(routeNewGame(null, true)).toBe('off-session')
  })

  it('customs go to the live sessions filtered scrim / all (or unfiltered), not flex / ranked5', () => {
    const s = [{ id: 'a', queueFilter: 'scrim' }, { id: 'b', queueFilter: 'flex' }, { id: 'c', queueFilter: 'all' }, { id: 'd', queueFilter: null }, { id: 'e', queueFilter: 'ranked5' }]
    expect(sessionsTakingCustoms(s).map((x) => x.id)).toEqual(['a', 'c', 'd'])
  })

  it('live sessions: none without a provider, ended ones dropped, a failing provider means none', async () => {
    expect(await liveTeamSessions()).toEqual([])
    setLiveTeamSessionsProvider(async () => [{ id: 'x', status: 'live' }, { id: 'y', status: 'ended' }])
    expect((await liveTeamSessions()).map((s) => s.id)).toEqual(['x'])
    setLiveTeamSessionsProvider(async () => { throw new Error('offline') })
    expect(await liveTeamSessions()).toEqual([])
  })

  it('Riot counts as silent after ~30 s of tries', () => {
    expect(RIOT_SILENT_AFTER_TRIES).toBe(5)
  })
})

describe('sessionForNewGame with a live team session', () => {
  it('the 30/11 case: the automatic solo session no longer takes the game', async () => {
    const { sessionForNewGame } = await import('../../electron/main/offSessionGames')
    db.active = { id: 'auto-solo', autoStarted: true, _count: { games: 0 } }
    setLiveTeamSessionsProvider(async () => [{ id: 'team', status: 'live', queueFilter: 'scrim' }])
    expect(await sessionForNewGame('u1')).toEqual({ sessionId: 'off-container', inSession: false })
  })
  it('without a team session nothing changes', async () => {
    const { sessionForNewGame } = await import('../../electron/main/offSessionGames')
    db.active = { id: 'auto-solo', autoStarted: true, _count: { games: 1 } }
    expect(await sessionForNewGame('u1')).toEqual({ sessionId: 'auto-solo', inSession: true })
  })
  it('a solo session the player started is kept even during a team session', async () => {
    const { sessionForNewGame } = await import('../../electron/main/offSessionGames')
    db.active = { id: 'my-solo', autoStarted: false, _count: { games: 1 } }
    setLiveTeamSessionsProvider(async () => [{ id: 'team', status: 'live' }])
    expect(await sessionForNewGame('u1')).toEqual({ sessionId: 'my-solo', inSession: true })
  })
})

describe('wiring (source contracts)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('no automatic solo session while a team session is live', () => {
    const src = read('electron/main/ipc/session.ipc.ts')
    const check = src.indexOf('if ((await liveTeamSessions()).length > 0)')
    expect(check).toBeGreaterThan(-1)
    // 10/12: the creation also takes the personal review's goals (multi-line data): anchored on its fixed fields.
    const create = src.indexOf("userId: user.id, objectiveId: '', autoStarted: true")
    expect(create).toBeGreaterThan(-1)
    expect(check).toBeLessThan(create)
  })
  it('the detector reports a silent game-log id once, and marks a never-found one as custom', () => {
    const src = read('electron/main/gameDetector.ts')
    expect(src).toMatch(/if \(gameRef && attempt \+ 1 === RIOT_SILENT_AFTER_TRIES\)/)
    expect(src).toMatch(/data: \{ queueType: 'custom', isSessionEligible: false \}/)
    const index = read('electron/main/index.ts')
    expect(index).toMatch(/void reportCustomToLiveTeamSessions\(matchId\)/)
    expect(index).toMatch(/void importCustomSoon\(provisionalMatchId, matchId\)/)
  })
  it('a recorder resume never falls back to the whole screen', () => {
    // 10/12: a game recording resumes on the game window only; the whole screen only for a review whose display the
    // coach chose (team .rofl replays, captureDisplayId).
    expect(read('electron/main/wgcRecorder.ts')).toMatch(/const chosen = picked\?\.kind === \(this\.lastSettings\.captureDisplayId \? 'screen' : 'window'\) \? picked : null/)
  })
})
