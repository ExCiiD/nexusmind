import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

vi.mock('../../electron/main/database', () => ({ getPrisma: () => ({}) }))
vi.mock('../../electron/main/riotClient', () => ({ extractPlayerStats: () => null }))

/** 30/11/2026: « partiel (replay) »: the back end tells the UI which games come from a .rofl / ReplayBook CSV import. */
describe('roflMatchIdsIn (matchStore)', () => {
  it('asks the cache once for the real ids (no live_, no duplicates) and returns the replay-built ones', async () => {
    const { roflMatchIdsIn } = await import('../../electron/main/matchStore')
    const calls: unknown[][] = []
    const prisma = { $queryRawUnsafe: async (...args: unknown[]) => { calls.push(args); return [{ matchId: 'SG2_167857356' }] } }
    const set = await roflMatchIdsIn(prisma as any, ['SG2_167857356', 'EUW1_1', 'SG2_167857356', 'live_1764', ''])
    expect([...set]).toEqual(['SG2_167857356'])
    expect(calls).toHaveLength(1)
    expect(calls[0].slice(1)).toEqual(['SG2_167857356', 'EUW1_1'])
    expect(String(calls[0][0])).toContain(`instr("matchJson", '"dataVersion":"rofl"')`)
  })

  it('no query for an empty list; a failing query means "none", never an error', async () => {
    const { roflMatchIdsIn } = await import('../../electron/main/matchStore')
    const spy = vi.fn(async () => { throw new Error('db') })
    expect((await roflMatchIdsIn({ $queryRawUnsafe: spy } as any, [])).size).toBe(0)
    expect(spy).not.toHaveBeenCalled()
    expect((await roflMatchIdsIn({ $queryRawUnsafe: spy } as any, ['EUW1_1'])).size).toBe(0)
  })
})

describe('where the flag reaches the UI (source contract)', () => {
  const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
  it('History rows, detailed stats meta, the review game and the progress rows carry partialReplay', () => {
    const stats = read('electron/main/ipc/stats.ipc.ts')
    expect(stats.match(/partialReplay: partial\.has\(id\)/g)?.length).toBe(2)
    expect(stats).toMatch(/partialReplay: cached \? isRoflMatch\(cached\.matchJson\) : false/)
    expect(stats).toMatch(/if \(partialReplay\) timelineData = null/)
    expect(read('electron/main/ipc/review.ipc.ts')).toMatch(/partialReplay: partial\.has\(g\.matchId\)/)
    expect(read('electron/main/refonteData.ts')).toMatch(/partialReplay: true/)
  })
  it('Riot\'s body replacing the replay body drops the detailed stats computed from the replay', () => {
    expect(read('electron/main/roflImport.ts')).toMatch(/gameDetailedStats\.deleteMany\(\{ where: \{ gameId: game\.id \} \}\)/)
  })
})
