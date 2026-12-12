import { publishableLocalAccounts } from '../../src/lib/staffLinkedAccountsCore'
import { describe, expect, it } from 'vitest'
import {
  planStaffLocalSync, staffLinkAccountsByOwner, staffLinkErrorOf, staffLinkedPuuidsOf, unknownSessionAccounts, type StaffLinkedAccount,
} from '../../src/lib/staffLinkedAccountsCore'
import { attachLinkedAccounts, listGroupLinkedAccounts } from '../../src/lib/linkedAccountsCore'
import type { MemberAccount } from '../../src/lib/memberMatch'
import { loadCollectiveStats, resetCollectiveStatsCacheForTests } from '../../src/lib/collectiveStatsData'

const P = (c: string) => c.repeat(30)
const link = (over: Partial<StaffLinkedAccount>): StaffLinkedAccount => ({
  id: 'l', groupId: 'g', targetUserId: null, targetGuestId: null, gameName: 'Smurf', tagLine: 'EUW', platform: 'EUW1',
  puuid: P('s'), status: 'verified', source: 'riot_id', sourceSessionId: null, linkedBy: 'coach', linkedAt: '2026-12-12T10:00:00Z', ...over,
})

describe('staffLinkAccountsByOwner', () => {
  it('keys a member by user id, a guest by guest:<id>, a merged guest by its member; only verified links', () => {
    const map = staffLinkAccountsByOwner([
      link({ id: '1', targetUserId: 'u1', puuid: P('a') }),
      link({ id: '2', targetGuestId: 'g1', puuid: P('b') }),
      link({ id: '3', targetGuestId: 'g2', puuid: P('c') }),
      link({ id: '4', targetUserId: 'u1', puuid: null, status: 'pending' }),
      link({ id: '5', targetUserId: 'u1', puuid: null, status: 'conflict' }),
    ], [{ id: 'g1' }, { id: 'g2', mergedUserId: 'u2' }])
    expect(map.get('u1')?.map((a) => a.puuid)).toEqual([P('a')])
    expect(map.get('guest:g1')?.map((a) => a.puuid)).toEqual([P('b')])
    expect(map.get('u2')?.map((a) => a.puuid)).toEqual([P('c')])
    expect(map.has('guest:g2')).toBe(false)
  })
  it('staffLinkedPuuidsOf lists one player\'s verified accounts', () => {
    const links = [link({ targetGuestId: 'g1', puuid: P('b') }), link({ targetGuestId: 'g1', puuid: null, status: 'not_found' }), link({ targetUserId: 'u1', puuid: P('a') })]
    expect(staffLinkedPuuidsOf(links, { guestId: 'g1' })).toEqual([{ puuid: P('b'), platform: 'EUW1' }])
    expect(staffLinkedPuuidsOf(links, { userId: 'u1' })).toEqual([{ puuid: P('a'), platform: 'EUW1' }])
  })
})

describe('staffLinkErrorOf', () => {
  it('maps the RPC errors and the missing migration', () => {
    expect(staffLinkErrorOf({ message: 'REFUSED' })).toBe('REFUSED')
    expect(staffLinkErrorOf({ code: '42883', message: 'function public.staff_link_account does not exist' })).toBe('NOT_AVAILABLE')
    expect(staffLinkErrorOf({ code: 'PGRST202', message: 'Could not find the function public.staff_link_session_account' })).toBe('NOT_AVAILABLE')
    expect(() => staffLinkErrorOf({ message: 'boom' })).toThrow('boom')
  })
})

describe('unknownSessionAccounts', () => {
  const part = (puuid: string, name: string, teamId = 100) => ({ puuid, riotIdGameName: name, riotIdTagline: 'EUW', teamId, teamPosition: 'TOP' })
  it('lists our side\'s accounts nobody knows, once each with their games; skips the enemy and the known; a placeholder puuid is kept by its Riot ID', () => {
    const games = [
      { id: 'sg1', matchId: 'M1', ourTeamId: 100, matchJson: { info: { participants: [part(P('f'), 'freedom1021'), part(P('a'), 'Known'), part('lcu-unknown-1', 'X'), part(P('e'), 'Enemy', 200)] } } },
      { id: 'sg2', matchId: 'M2', ourTeamId: 100, matchJson: { info: { participants: [part(P('f'), 'freedom1021')] } } },
    ]
    const out = unknownSessionAccounts(games, new Set([P('a')]))
    expect(out).toHaveLength(2)
    expect(out[0]).toMatchObject({ key: P('f'), puuid: P('f'), gameName: 'freedom1021', tagLine: 'EUW' })
    expect(out[1]).toMatchObject({ key: 'rid:x#euw', puuid: null, gameName: 'X' })
    expect(out[0].games.map((g) => g.sessionGameId)).toEqual(['sg1', 'sg2'])
  })
})

describe('planStaffLocalSync (the confirmed player\'s own accounts)', () => {
  const l = (puuid: string, status: StaffLinkedAccount['status'] = 'verified') => ({ puuid, status, gameName: 'N', tagLine: 'T', platform: 'EUW1' })
  it('adds the verified links not on this PC, never the main', () => {
    const p = planStaffLocalSync({ localPuuids: [P('m')], mainPuuid: P('m'), added: [], links: [l(P('s')), l(P('m')), l(P('x'), 'pending')] })
    expect(p.create.map((c) => c.puuid)).toEqual([P('s')])
    expect(p.added).toEqual([P('s')])
  })
  it('removes only the accounts it added that are no longer linked (unlinked or refused)', () => {
    const p = planStaffLocalSync({ localPuuids: [P('s'), P('own')], mainPuuid: null, added: [P('s')], links: [] })
    expect(p.remove).toEqual([P('s')])
    expect(p.added).toEqual([])
  })
  it('an account the player added himself is never taken over nor removed', () => {
    const p = planStaffLocalSync({ localPuuids: [P('own')], mainPuuid: null, added: [], links: [l(P('own'))] })
    expect(p.create).toEqual([])
    expect(p.remove).toEqual([])
    expect(p.added).toEqual([])
  })
})

/** A tiny Supabase stand-in: from(table).select().eq().in()…, answering per table. */
function fakeSb(tables: Record<string, any[]>) {
  const q = (rows: any[]) => {
    let out = [...rows]
    const api: any = {
      select: () => api,
      eq: (k: string, v: unknown) => { out = out.filter((r) => r[k] === v); return api },
      in: (k: string, vs: unknown[]) => { out = out.filter((r) => vs.includes(r[k])); return api },
      order: () => api,
      then: (res: (v: { data: any[]; error: null }) => unknown) => Promise.resolve({ data: out, error: null }).then(res),
    }
    return api
  }
  return { from: (t: string) => q(tables[t] ?? []) } as any
}

describe('listGroupLinkedAccounts with staff links', () => {
  it('hangs a member\'s and a guest\'s staff-linked accounts on their roster rows', async () => {
    const sb = fakeSb({
      group_members: [{ group_id: 'g', user_id: 'u1', riot_id: 'Ayura#1', puuid: P('a'), puuid_status: 'verified' }],
      member_riot_accounts: [],
      group_staff_linked_accounts: [
        { id: '1', group_id: 'g', target_user_id: 'u1', target_guest_id: null, game_name: 'AyuSmurf', tag_line: 'EUW', platform: 'EUW1', puuid: P('s'), puuid_status: 'verified', source: 'riot_id', source_session_id: null, linked_by: 'c', linked_at: '' },
        { id: '2', group_id: 'g', target_user_id: null, target_guest_id: 'g1', game_name: 'freedom1021', tag_line: 'EUW', platform: 'EUW1', puuid: P('f'), puuid_status: 'verified', source: 'session', source_session_id: 's', linked_by: 'c', linked_at: '' },
      ],
      group_guest_players: [{ group_id: 'g', id: 'g1', game_name: 'Sxynix', tag_line: 'King', puuid: P('x'), puuid_status: 'verified', merged_user_id: null }],
    })
    const owners = await listGroupLinkedAccounts(sb, 'g')
    expect(owners.find((o) => o.userId === 'u1')?.accounts.map((a) => a.puuid)).toEqual([P('s')])
    expect(owners.find((o) => o.userId === 'guest:g1')?.accounts.map((a) => a.puuid)).toEqual([P('f')])
    // A guest's row (session roster: guest:<id>, or a local team row matched on the guest's puuid) gets them.
    type Row = { userId?: string; puuid?: string; ign?: string; tagLine?: string; accounts?: MemberAccount[] }
    const rows = attachLinkedAccounts<Row>([{ userId: 'guest:g1', puuid: P('x') }, { puuid: P('x'), ign: 'Sxynix', tagLine: 'King' }], owners)
    expect(rows.every((r) => r.accounts?.some((a) => a.puuid === P('f')))).toBe(true)
  })
})

describe('Stats collectives: a player\'s linked accounts bring their flex, counted once', () => {
  it('lists the smurf too, and two accounts of one player never make two roster players', async () => {
    resetCollectiveStatsCacheForTests()
    const NOW = Date.UTC(2026, 11, 12, 12)
    const part = (puuid: string, pos: string) => ({ puuid, teamId: 100, win: true, teamPosition: pos, kills: 1, deaths: 1, assists: 1, totalMinionsKilled: 100, neutralMinionsKilled: 0, goldEarned: 9000, totalDamageDealtToChampions: 9000, totalDamageTaken: 9000, visionScore: 20, wardsPlaced: 5, wardsKilled: 1, champExperience: 9000, championName: 'Garen' })
    const body = (id: string, parts: any[]) => ({ metadata: { matchId: id, participants: parts.map((p) => p.puuid) }, info: { gameCreation: NOW - 86_400_000, gameDuration: 1800, queueId: 440, participants: parts } })
    // M1: three players, C on his smurf. M2: only two players, under « min 3 ».
    const bodies = new Map<string, any>([
      ['M1', body('M1', [part(P('a'), 'TOP'), part(P('b'), 'JUNGLE'), part(P('s'), 'MIDDLE')])],
      ['M2', body('M2', [part(P('a'), 'TOP'), part(P('b'), 'JUNGLE')])],
    ])
    const roster = [
      { id: 'r1', displayName: 'A', role: 'TOP', puuid: P('a'), region: 'EUW1' },
      { id: 'r2', displayName: 'B', role: 'JUNGLE', puuid: P('b'), region: 'EUW1' },
      { id: 'r3', displayName: 'C', role: 'MID', puuid: P('c'), region: 'EUW1', accounts: [{ puuid: P('s'), gameName: 'CSmurf', tagLine: 'EUW' }] },
    ]
    const listed: string[] = []
    const s = await loadCollectiveStats('t', { source: 'flex', period: '30d', minTogether: 3 }, {
      roster: async () => roster as any,
      listFlexIds: async (puuid) => { listed.push(puuid); return [...bodies.entries()].filter(([, b]) => b.metadata.participants.includes(puuid)).map(([id]) => id) },
      bodies: async (byRegion) => new Map([...byRegion.values()].flat().map((id) => [id, bodies.get(id)])),
      customs: async () => [],
      reference: () => null,
      now: () => NOW,
    })
    expect(listed).toContain(P('s'))
    expect(s.matchCount).toBe(1)
    expect(s.players.find((p) => p.memberId === 'r3')?.gamesPlayed).toBe(1)
  })
})

describe('Cyber 12/12 (b): what is never published as my own account', () => {
  it('every puuid a staff link or a refusal ties to me, whatever the status', async () => {
    const { myStaffTiedPuuids } = await import('../../src/lib/staffLinkedAccountsCore')
    const sb = fakeSb({
      group_staff_linked_accounts: [{ target_user_id: 'me', puuid: P('a') }, { target_user_id: 'me', puuid: null }, { target_user_id: 'other', puuid: P('o') }],
      staff_linked_account_refusals: [{ user_id: 'me', puuid: P('r') }, { user_id: 'other', puuid: P('x') }],
    })
    expect((await myStaffTiedPuuids(sb, 'me')).sort()).toEqual([P('a'), P('r')].sort())
  })
})

describe('publishableLocalAccounts (Cyber B5-1)', () => {
  const accounts = [{ puuid: 'p-mine' }, { puuid: 'p-staff' }, { puuid: 'p-refused' }]
  it('leaves out every puuid the staff links or my refusals tie to me', () => {
    expect(publishableLocalAccounts(accounts, ['p-staff', 'p-refused'])).toEqual([{ puuid: 'p-mine' }])
  })
  it('publishes nothing when that list could not be read', () => {
    expect(publishableLocalAccounts(accounts, null)).toBeNull()
  })
  it('an empty list (no links) keeps every account', () => {
    expect(publishableLocalAccounts(accounts, [])).toEqual(accounts)
  })
})
