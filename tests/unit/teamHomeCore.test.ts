import { describe, it, expect, vi, beforeEach } from 'vitest'
import { costliestTeamMistake, type TeamMistakeOccurrence } from '../../src/lib/teamHomeCore'
import { loadTeamHome } from '../../src/lib/teamHomeData'
import { resetLobbyFormCacheForTests } from '../../src/lib/lobbyFormData'

const occ = (matchId: string, tagSlug: string, gold: number | null = null, userId = 'u1'): TeamMistakeOccurrence =>
  ({ matchId, userId, tagSlug, label: tagSlug.toUpperCase(), gold })
const TEAM = ['m1', 'm2', 'm3', 'm4']
const ALL = new Set(TEAM)

describe('costliestTeamMistake', () => {
  it('before any gold: the most frequent recurring one (games, then occurrences)', () => {
    const out = costliestTeamMistake(TEAM, [
      occ('m1', 'vision'), occ('m2', 'vision'), occ('m3', 'vision', null, 'u2'),
      occ('m1', 'wave'), occ('m1', 'wave'), occ('m2', 'wave'),
      occ('m4', 'solo'),
      occ('other', 'vision'),
    ], ALL)
    expect(out).toEqual({ tagSlug: 'vision', label: 'VISION', gamesWith: 3, games: 4, occurrences: 3, players: 2, avgGold: null, totalGold: null, rankedBy: 'frequency' })
  })

  it('with Engine gold: the one that cost the team the most', () => {
    const out = costliestTeamMistake(TEAM, [
      occ('m1', 'vision', 100), occ('m2', 'vision', 120), occ('m3', 'vision', 80),
      occ('m1', 'objective', 900), occ('m2', 'objective', 580),
    ], ALL)
    expect(out).toMatchObject({ tagSlug: 'objective', gamesWith: 2, avgGold: 740, totalGold: 1480, rankedBy: 'gold' })
  })

  it('« sur N parties » counts only team games with readable data; nothing recurring is null', () => {
    expect(costliestTeamMistake(TEAM, [occ('m1', 'a'), occ('m2', 'a')], new Set(['m1', 'm2']))?.games).toBe(2)
    expect(costliestTeamMistake(TEAM, [occ('m1', 'a'), occ('m1', 'a')], ALL)).toBeNull()
  })
})

describe('loadTeamHome', () => {
  beforeEach(() => resetLobbyFormCacheForTests())
  const P = (c: string) => c.repeat(30)
  const NOW = Date.UTC(2026, 10, 30, 12)

  function body(id: number, win: boolean) {
    return {
      metadata: { matchId: `EUW1_${id}` },
      info: { queueId: 440, gameDuration: 1800, gameEndTimestamp: NOW - id * 3600_000, participants: ['a', 'b', 'c'].map((c) => ({ puuid: P(c), teamId: 100, win, championName: 'Ahri', kills: 1, deaths: 1, assists: 1 })) },
    }
  }

  function sbWith(sync: Record<string, unknown[]>) {
    const members = ['a', 'b', 'c'].map((c) => ({ user_id: `u${c}`, role: 'player', display_name: c, riot_id: `${c}#EUW`, puuid: P(c), puuid_status: 'verified', lineup: 'starter' }))
    const userFilters: unknown[] = []
    const from = vi.fn((table: string) => {
      let syncTable = ''
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'order']) c[m] = vi.fn(() => c)
      c.eq = vi.fn((col: string, v: unknown) => { if (col === 'table_name') syncTable = String(v); return c })
      c.in = vi.fn((col: string, v: unknown) => { if (col === 'user_id') userFilters.push(v); return c })
      c.range = vi.fn(() => Promise.resolve({ data: sync[syncTable] ?? [], error: null }))
      c.then = (resolve: (v: unknown) => void) => resolve({ data: table === 'group_members' ? members : [], error: null })
      return c
    })
    return { sb: { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'no list_group_roster' } }), from } as never, userFilters }
  }

  it('form of the last team games, the costliest mistake from the synced rows, the coverage', async () => {
    const { sb, userFilters } = sbWith({
      Game: [
        { user_id: 'ua', id: 'g1', matchId: 'EUW1_1' }, { user_id: 'ua', id: 'g2', matchId: 'EUW1_2' },
        { user_id: 'ub', id: 'g1', matchId: 'EUW1_2' },
      ],
      Mistake: [
        { user_id: 'ua', gameId: 'g1', tagId: 't1', gold: 700 }, { user_id: 'ua', gameId: 'g2', tagId: 't1', gold: '780' },
        { user_id: 'ub', gameId: 'g1', tagId: 'tb', gold: null },
      ],
      MistakeTag: [{ user_id: 'ua', id: 't1', slug: 'objective-no-setup', label: 'Objectif cédé sans setup' }, { user_id: 'ub', id: 'tb', slug: 'objective-no-setup', label: 'Objectif cédé sans setup' }],
    })
    const deps = {
      listIds: vi.fn(async () => ['EUW1_1', 'EUW1_2', 'EUW1_3']),
      bodies: vi.fn(async (ids: string[]) => new Map(ids.map((id, i) => [id, body(Number(id.split('_')[1]), i !== 2)] as [string, unknown]))),
      now: () => NOW,
    }
    const out = await loadTeamHome(sb, 'g1', deps)
    expect(out.form).toEqual({ games: 3, wins: 2, losses: 1, lastResults: ['W', 'W', 'L'] })
    expect(out.costliestMistake).toMatchObject({ tagSlug: 'objective-no-setup', gamesWith: 2, games: 2, occurrences: 3, players: 2, avgGold: 740, rankedBy: 'gold' })
    expect(out.coverage).toEqual({ playersRead: 2, players: 3 })
    expect(userFilters.every((v) => JSON.stringify(v) === JSON.stringify(['ua', 'ub', 'uc']))).toBe(true)
  })
})
