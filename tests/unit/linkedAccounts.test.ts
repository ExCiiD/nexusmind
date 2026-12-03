import { describe, it, expect, vi } from 'vitest'
import { attachLinkedAccounts, listGroupLinkedAccounts, planLinkedAccountsSync, syncMyLinkedAccounts, type AccountOwner } from '../../src/lib/linkedAccountsCore'
import { matchParticipantToMember, type RiotIdMember } from '../../src/lib/teamSessionStatsCore'
import { collectiveStats, type CollectiveMember, type DatedMatch } from '../../src/lib/collectiveStatsCore'

const P = (c: string) => c.repeat(40)
const NOW = Date.UTC(2026, 11, 2, 12)

describe('publishing my linked accounts', () => {
  it('plans inserts and deletes by Riot ID (case, spaces), a changed platform is replaced', () => {
    const plan = planLinkedAccountsSync(
      [{ gameName: 'Kayakoo', tagLine: 'BEME', platform: 'EUW1' }, { gameName: 'SECRET', tagLine: '501', platform: 'EUN1' }],
      [{ id: 'r1', game_name: 'kayakoo', tag_line: 'beme', platform: 'EUW1' }, { id: 'r2', game_name: 'XCXCXC', tag_line: '3XC', platform: 'EUW1' }, { id: 'r3', game_name: 'SECRET', tag_line: '501', platform: 'EUW1' }],
    )
    expect(plan.insert).toEqual([])
    expect(plan.remove.sort()).toEqual(['r2', 'r3'])
    expect(planLinkedAccountsSync([{ gameName: 'New', tagLine: 'EUW', platform: 'EUW1' }], []).insert).toHaveLength(1)
  })

  it('reads and deletes MY rows only (user_id filter, never RLS alone), then asks the server to verify', async () => {
    const eqs: Array<[string, unknown]> = []
    const del = { eq: vi.fn((k: string, v: unknown) => { eqs.push([k, v]); return { in: async () => ({ error: null }) } }) }
    const insert = vi.fn(async () => ({ error: null }))
    const invoke = vi.fn(async () => ({ data: {}, error: null }))
    const sb = {
      from: () => ({
        select: () => ({ eq: (k: string, v: unknown) => { eqs.push([k, v]); return Promise.resolve({ data: [{ id: 'old', game_name: 'Gone', tag_line: 'EUW', platform: 'EUW1', puuid_status: 'verified' }], error: null }) } }),
        delete: () => del, insert,
      }),
      functions: { invoke },
    } as never
    const res = await syncMyLinkedAccounts(sb, 'me', [{ gameName: 'Kayakoo', tagLine: 'BEME', platform: 'EUW1' }])
    expect(res).toEqual({ inserted: 1, removed: 1 })
    expect(eqs.every(([k, v]) => k === 'user_id' && v === 'me')).toBe(true)
    expect(insert).toHaveBeenCalledWith({ game_name: 'Kayakoo', tag_line: 'BEME', platform: 'EUW1' })
    expect(invoke).toHaveBeenCalledWith('verify-member-puuid', { method: 'POST' })
  })

  it('before the migration: nothing written, null', async () => {
    const sb = { from: () => ({ select: () => ({ eq: async () => ({ data: null, error: { code: '42P01', message: 'relation "member_riot_accounts" does not exist' } }) }) }) } as never
    expect(await syncMyLinkedAccounts(sb, 'me', [{ gameName: 'A', tagLine: 'EUW', platform: 'EUW1' }])).toBeNull()
  })
})

describe('reading a group\'s linked accounts', () => {
  it('only verified rows, hung on their member', async () => {
    const calls: string[] = []
    const sb = {
      from: (t: string) => {
        calls.push(t)
        if (t === 'group_members') return { select: () => ({ eq: async () => ({ data: [{ user_id: 'u1', riot_id: '3XC#AIGRI', puuid: P('x'), puuid_status: 'verified' }, { user_id: 'u2', riot_id: 'kzy#1101', puuid: P('z'), puuid_status: 'verified' }], error: null }) }) }
        return { select: () => ({ in: () => ({ eq: (k: string, v: string) => { expect([k, v]).toEqual(['puuid_status', 'verified']); return Promise.resolve({ data: [{ user_id: 'u1', game_name: 'Kayakoo', tag_line: 'BEME', puuid: P('k') }], error: null }) } }) }) }
      },
    } as never
    const owners = await listGroupLinkedAccounts(sb, 'g')
    expect(owners).toEqual([{ userId: 'u1', puuid: P('x'), riotId: '3XC#AIGRI', accounts: [{ puuid: P('k'), gameName: 'Kayakoo', tagLine: 'BEME' }] }])
  })
})

// ExCiiD (3XC#AIGRI) plays a game on his linked Kayakoo#BEME: one player, not two.
const owners: AccountOwner[] = [{ userId: 'u1', puuid: P('x'), riotId: '3XC#AIGRI', accounts: [{ puuid: P('k'), gameName: 'Kayakoo', tagLine: 'BEME' }] }]

describe('one member = one player, whatever account', () => {
  it('attaches the accounts by user id, main puuid or main Riot ID; other rows unchanged', () => {
    type Row = { userId?: string | null; puuid?: string | null; riotId?: string | null; ign?: string | null; tagLine?: string | null; accounts?: AccountOwner['accounts'] | null }
    const rows = attachLinkedAccounts<Row>([
      { userId: 'u1', puuid: null, riotId: null }, { puuid: P('x') }, { ign: '3xc', tagLine: 'aigri' }, { ign: 'kzy', tagLine: '1101' },
    ], owners)
    expect(rows.slice(0, 3).every((r) => r.accounts?.[0]?.gameName === 'Kayakoo')).toBe(true)
    expect(rows[3].accounts).toBeUndefined()
    expect(attachLinkedAccounts(rows, owners)[0].accounts).toHaveLength(1) // attached twice: no duplicate
  })

  it('session sheets and Bilan: the linked account\'s puuid is the member', () => {
    const members = attachLinkedAccounts<RiotIdMember>([{ userId: 'u1', riotId: '3XC#AIGRI', displayName: 'ExCiiD', puuid: P('x') }, { userId: 'u2', riotId: 'kzy#1101', displayName: 'kzy', puuid: P('z') }], owners)
    expect(matchParticipantToMember({ puuid: P('k'), riotIdGameName: 'Kayakoo', riotIdTagline: 'BEME' } as never, members)?.userId).toBe('u1')
  })

  it('Stats collectives: his main and linked games add up on one row', () => {
    const roster = attachLinkedAccounts<CollectiveMember & { userId?: string }>([
      { id: 'top', displayName: 'ExCiiD', ign: '3XC', tagLine: 'AIGRI', role: 'TOP', puuid: P('x') },
      { id: 'mid', displayName: 'kzy', ign: 'kzy', tagLine: '1101', role: 'MID', puuid: P('z') },
    ], owners)
    const part = (puuid: string, name: string, tag: string) => ({ puuid, riotIdGameName: name, riotIdTagline: tag, teamId: 100, win: true, teamPosition: 'TOP', championName: 'Jax', kills: 1, deaths: 1, assists: 1 })
    const game = (who: ReturnType<typeof part>): DatedMatch => ({ durationSec: 1800, playedAt: NOW - 86_400_000, source: 'flex', participants: [who, part(P('z'), 'kzy', '1101')] })
    const res = collectiveStats(roster, [game(part(P('x'), '3XC', 'AIGRI')), game(part(P('k'), 'Kayakoo', 'BEME'))], { source: 'flex', period: '30d', minTogether: 2, now: NOW })
    expect(res.players.find((p) => p.memberId === 'top')?.gamesPlayed).toBe(2)
    expect(res.players.some((p) => p.displayName === 'Kayakoo')).toBe(false)
  })
})

describe('Cyber LA1: a puuid two members claim matches nobody', () => {
  const clash: AccountOwner[] = [{ userId: 'u2', puuid: P('z'), riotId: 'kzy#1101', accounts: [{ puuid: P('x'), gameName: '3XC', tagLine: 'AIGRI' }] }]
  it('session sheets: ExCiiD\'s main also linked by kzy → nobody (no guess by name either)', () => {
    const members = attachLinkedAccounts<RiotIdMember>([{ userId: 'u1', riotId: '3XC#AIGRI', displayName: 'ExCiiD', puuid: P('x') }, { userId: 'u2', riotId: 'kzy#1101', displayName: 'kzy', puuid: P('z') }], clash)
    expect(matchParticipantToMember({ puuid: P('x'), riotIdGameName: '3XC', riotIdTagline: 'AIGRI' } as never, members)).toBeUndefined()
  })
  it('Stats: the same', async () => {
    const { memberMatcher } = await import('../../src/lib/memberMatch')
    const rows = attachLinkedAccounts([{ id: 'a', ign: '3XC', tagLine: 'AIGRI', puuid: P('x') }, { id: 'b', ign: 'kzy', tagLine: '1101', puuid: P('z') }], clash)
    expect(memberMatcher(rows)({ puuid: P('x'), riotIdGameName: '3XC', riotIdTagline: 'AIGRI' })).toBeUndefined()
    expect(memberMatcher(rows)({ puuid: P('z') })?.id).toBe('b')
  })
})
