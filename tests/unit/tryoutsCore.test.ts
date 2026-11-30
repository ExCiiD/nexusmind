import { describe, it, expect, vi } from 'vitest'
import { addGuest, confirmGuestMerge, undoGuestMerge, getStatsSelection, listGuestGames, listGuests, listRoster, recordGuestGames, resolveGuest, setLineup, setStatsSelection, updateGuest } from '../../src/lib/tryoutsCore'

const P = (c: string) => c.repeat(30)
const guestRow = {
  id: 'gu1', group_id: 'g1', display_name: 'Tryout', game_name: 'Tryout', tag_line: 'EUW', platform: 'EUW1', puuid: P('t'),
  puuid_status: 'verified', source: 'opgg', lane: 'MID', lineup: null, merged_user_id: null, merged_at: null, created_by: 'u1',
  created_at: 't', updated_at: 't',
}

function chain(result: unknown) {
  const c: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order', 'in', 'limit', 'is']) c[m] = vi.fn().mockReturnValue(c)
  c.maybeSingle = vi.fn(() => Promise.resolve(result))
  c.then = (resolve: (v: unknown) => void) => resolve(result)
  return c
}

describe('addGuest', () => {
  it('parses an op.gg link, calls the RPC with its region, then asks the server for the puuid', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 'gu1', error: null })
    const invoke = vi.fn().mockResolvedValue({ data: { status: 'verified', puuid: P('t') }, error: null })
    const sb = { rpc, functions: { invoke }, from: vi.fn(() => chain({ data: guestRow, error: null })) } as never
    const out = await addGuest(sb, 'g1', { input: 'https://op.gg/lol/summoners/euw/Tryout-EUW', platform: 'KR', lineup: 'sub' })
    expect(rpc).toHaveBeenCalledWith('add_group_guest', {
      p_group: 'g1', p_display_name: 'Tryout', p_game_name: 'Tryout', p_tag_line: 'EUW', p_platform: 'EUW1', p_source: 'opgg', p_lane: null, p_lineup: 'sub',
    })
    expect(invoke).toHaveBeenCalledWith('resolve-guest-puuid', { method: 'POST', body: { guestId: 'gu1' } })
    expect(out.resolve).toBe('verified')
    expect(out.guest.puuid).toBe(P('t'))
  })

  it('refuses a bad input before any call', async () => {
    const rpc = vi.fn()
    const sb = { rpc } as never
    await expect(addGuest(sb, 'g1', { input: 'nope' })).rejects.toThrow('INVALID_INPUT:no_tag')
    await expect(addGuest(sb, 'g1', { input: 'Name#EUW', platform: 'XX9' })).rejects.toThrow('INVALID_PLATFORM')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('passes the RPC error codes through, and NOT_AVAILABLE before the migration', async () => {
    const sb = (error: unknown) => ({ rpc: vi.fn().mockResolvedValue({ data: null, error }) }) as never
    await expect(addGuest(sb({ message: 'DUPLICATE', code: '23505' }), 'g1', { input: 'Name#EUW' })).rejects.toThrow('DUPLICATE')
    await expect(addGuest(sb({ message: 'FORBIDDEN', code: '42501' }), 'g1', { input: 'Name#EUW' })).rejects.toThrow('FORBIDDEN')
    await expect(addGuest(sb({ message: 'LIMIT', code: 'P0001' }), 'g1', { input: 'Name#EUW' })).rejects.toThrow('LIMIT')
    await expect(addGuest(sb({ message: 'no function', code: 'PGRST202' }), 'g1', { input: 'Name#EUW' })).rejects.toThrow('NOT_AVAILABLE')
  })
})

describe('resolveGuest', () => {
  it('is pending when the function cannot run, FORBIDDEN on 403', async () => {
    const sb = (error: unknown, data: unknown = null) => ({ functions: { invoke: vi.fn().mockResolvedValue({ data, error }) } }) as never
    expect(await resolveGuest(sb({ message: 'not deployed', context: { status: 500 } }), 'gu1')).toBe('pending')
    await expect(resolveGuest(sb({ message: 'x', context: { status: 403 } }), 'gu1')).rejects.toThrow('FORBIDDEN')
    expect(await resolveGuest(sb(null, { status: 'merged' }), 'gu1')).toBe('merged')
    expect(await resolveGuest(sb(null, { status: 'weird' }), 'gu1')).toBe('pending')
  })
})

describe('updateGuest / setLineup', () => {
  it('sends only the patched keys and does not resolve when the Riot ID is unchanged', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const invoke = vi.fn()
    const sb = { rpc, functions: { invoke } } as never
    expect(await updateGuest(sb, 'gu1', { lineup: 'starter', lane: null })).toBeNull()
    expect(rpc).toHaveBeenCalledWith('update_group_guest', { p_guest: 'gu1', p_patch: { lane: null, lineup: 'starter' } })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('resolves again after a new Riot ID', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const invoke = vi.fn().mockResolvedValue({ data: { status: 'not_found' }, error: null })
    const sb = { rpc, functions: { invoke }, from: vi.fn(() => chain({ data: { ...guestRow, puuid: null, puuid_status: null }, error: null })) } as never
    expect(await updateGuest(sb, 'gu1', { input: 'Other#EUW' })).toBe('not_found')
    expect(rpc.mock.calls[0][1]).toEqual({ p_guest: 'gu1', p_patch: { game_name: 'Other', tag_line: 'EUW', platform: 'EUW1' } })
  })

  it('setLineup calls set_member_lineup for a member, update_group_guest for a guest', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const sb = { rpc } as never
    await setLineup(sb, 'g1', { userId: 'u1' }, 'sub')
    await setLineup(sb, 'g1', { guestId: 'gu1' }, null)
    expect(rpc).toHaveBeenNthCalledWith(1, 'set_member_lineup', { p_group: 'g1', p_user: 'u1', p_lineup: 'sub' })
    expect(rpc).toHaveBeenNthCalledWith(2, 'update_group_guest', { p_guest: 'gu1', p_patch: { lineup: null } })
  })
})

describe('reads before / after the migration', () => {
  it('listGuests is empty when the table does not exist yet', async () => {
    const sb = { from: vi.fn(() => chain({ data: null, error: { code: 'PGRST205', message: 'missing' } })) } as never
    expect(await listGuests(sb, 'g1')).toEqual([])
  })

  it('listRoster merges members and guests, and reads members without lineup on an older database', async () => {
    let memberCalls = 0
    const members = [{ user_id: 'u1', role: 'player', display_name: 'Ana', riot_id: 'Ana#EUW', puuid: P('a'), puuid_status: 'verified' }]
    const sb = {
      rpc: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'no list_group_roster' } }), 
      from: vi.fn((t: string) => t === 'group_members'
        ? chain(memberCalls++ === 0 ? { data: null, error: { code: '42703', message: 'no lineup' } } : { data: members, error: null })
        : chain({ data: [guestRow], error: null })),
    } as never
    const roster = await listRoster(sb, 'g1')
    // Before the roles migration: a member who plays with no place counts as sub (same rule as the migration), so
    // before the guest with no lineup; its lineup column stays null.
    expect(roster.map((r) => r.kind)).toEqual(['member', 'guest'])
    expect(roster.find((r) => r.kind === 'member')).toMatchObject({ lineup: null, roles: ['sub'], plays: true })
  })
})

describe('stats selection', () => {
  it('reads my keys, null when nothing saved', async () => {
    const sb = { from: vi.fn(() => chain({ data: { player_keys: ['a'] }, error: null })) } as never
    expect(await getStatsSelection(sb, 'u1', 'g1')).toEqual(['a'])
    const none = { from: vi.fn(() => chain({ data: null, error: null })) } as never
    expect(await getStatsSelection(none, 'u1', 'g1')).toBeNull()
  })

  it('upserts my row filtered by my uid, deletes it to go back to the default', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null })
    const eqs: unknown[][] = []
    const del = { eq: vi.fn(function (this: unknown, ...a: unknown[]) { eqs.push(a); return del }), then: (r: (v: unknown) => void) => r({ error: null }) }
    const sb = { from: vi.fn(() => ({ upsert, delete: () => del })) } as never
    await setStatsSelection(sb, 'u1', 'g1', ['b', 'b', 'a'])
    expect(upsert).toHaveBeenCalledWith({ group_id: 'g1', user_id: 'u1', player_keys: ['b', 'a'] }, { onConflict: 'group_id,user_id' })
    await setStatsSelection(sb, 'u1', 'g1', [])
    expect(eqs).toEqual([['group_id', 'g1'], ['user_id', 'u1']])
  })
})

describe('recordGuestGames', () => {
  it('sends the games in chunks of 200 and sums what was added', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 150, error: null })
    const sb = { rpc } as never
    const games = Array.from({ length: 250 }, (_, i) => ({ guestId: 'gu1', matchId: `EUW1_${i}`, queueId: 440, playedAt: null, win: true, teammates: 3 }))
    expect(await recordGuestGames(sb, 'g1', games)).toBe(300)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(rpc.mock.calls[1][1].p_games).toHaveLength(50)
  })

  it('T-6: sends the champion, K/D/A and the teammates as two arrays in the same order', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 1, error: null })
    await recordGuestGames({ rpc } as never, 'g1', [{
      guestId: 'gu1', matchId: 'EUW1_1', queueId: 440, playedAt: null, win: true, teammates: 2,
      champion: 'Ahri', kills: 1, deaths: 2, assists: 3, teammateList: [{ puuid: P('a'), name: 'A' }, { puuid: P('b'), name: 'B' }],
    }, { guestId: 'gu1', matchId: 'EUW1_2', queueId: 440, playedAt: null, win: false, teammates: 2 }])
    expect(rpc.mock.calls[0][1].p_games).toEqual([
      { guest_id: 'gu1', match_id: 'EUW1_1', queue_id: 440, played_at: null, win: true, teammates: 2, champion: 'Ahri', kills: 1, deaths: 2, assists: 3, teammate_puuids: [P('a'), P('b')], teammate_names: ['A', 'B'] },
      { guest_id: 'gu1', match_id: 'EUW1_2', queue_id: 440, played_at: null, win: false, teammates: 2, champion: null, kills: null, deaths: null, assists: null, teammate_puuids: null, teammate_names: null },
    ])
  })
})

describe('listGuestGames (T-6 details)', () => {
  const row = { guest_id: 'gu1', match_id: 'EUW1_1', queue_id: 440, played_at: 't', win: true, teammates: 2 }
  it('reads the details and pairs the teammates', async () => {
    const sb = { from: vi.fn(() => chain({ data: [{ ...row, champion: 'Ahri', kills: 1, deaths: 2, assists: 3, teammate_puuids: [P('a'), P('b')], teammate_names: ['A', 'B'] }], error: null })) } as never
    expect(await listGuestGames(sb, 'g1')).toEqual([{
      guestId: 'gu1', matchId: 'EUW1_1', queueId: 440, playedAt: 't', win: true, teammates: 2, champion: 'Ahri', kills: 1, deaths: 2, assists: 3,
      teammateList: [{ puuid: P('a'), name: 'A' }, { puuid: P('b'), name: 'B' }],
    }])
  })

  it('falls back to the older columns before the migration, details null', async () => {
    const from = vi.fn()
      .mockReturnValueOnce(chain({ data: null, error: { code: '42703', message: 'column champion does not exist' } }))
      .mockReturnValueOnce(chain({ data: [row], error: null }))
    const out = await listGuestGames({ from } as never, 'g1')
    expect(from).toHaveBeenCalledTimes(2)
    expect(out[0]).toMatchObject({ champion: null, kills: null, teammateList: null, teammates: 2 })
  })
})

describe('merge (Cyber B1: staff only)', () => {
  it('calls confirm_guest_merge and passes the server refusals through', async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    await confirmGuestMerge({ rpc } as never, 'gu1', 'u1')
    expect(rpc).toHaveBeenCalledWith('confirm_guest_merge', { p_guest: 'gu1', p_user: 'u1' })
    const refuse = (message: string) => ({ rpc: vi.fn().mockResolvedValue({ error: { message, code: 'P0001' } }) }) as never
    await expect(confirmGuestMerge(refuse('NOT_MATCHING'), 'gu1', 'u1')).rejects.toThrow('NOT_MATCHING')
    await expect(confirmGuestMerge(refuse('ALREADY_MERGED'), 'gu1', 'u1')).rejects.toThrow('ALREADY_MERGED')
    await expect(undoGuestMerge(refuse('NOT_MERGED'), 'gu1')).rejects.toThrow('NOT_MERGED')
  })

  it('reads member_match from the lookup', async () => {
    const sb = { functions: { invoke: vi.fn().mockResolvedValue({ data: { status: 'member_match' }, error: null }) } } as never
    expect(await resolveGuest(sb, 'gu1')).toBe('member_match')
  })
})
