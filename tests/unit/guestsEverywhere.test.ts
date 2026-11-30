import { describe, it, expect, vi, beforeEach } from 'vitest'
import { candidateIds, detectGuestGames, listTeamGuests, resetGuestDetectCacheForTests } from '../../src/lib/guestDetectData'
import { findGuestsInMatch, guestCountsForTeam, guestIsEventPlayer, guestsMissingFromTeam } from '../../src/lib/tryoutsLogic'
import { guestIdOfKey, guestKey, sessionMembers, sideIdentity } from '../../src/lib/sessionRosterCore'
import { matchParticipantToMember } from '../../src/lib/teamSessionStatsCore'
import { resolveOurTeamId } from '../../src/lib/matchSide'
import type { GuestPlayer } from '../../src/lib/trials'

const P = (c: string) => c.repeat(40)
const NOW = Date.UTC(2026, 10, 30, 12)
const at = (d: number, m = 10) => Date.UTC(2026, m, d, 20)

function guest(id: string, over: Partial<GuestPlayer> = {}): GuestPlayer {
  return {
    id, groupId: 'g1', displayName: id, gameName: id, tagLine: 'EUW', platform: 'EUW1', puuid: P(id[0]), puuidStatus: 'verified',
    source: 'riot_id', lane: null, lineup: null, mergeCandidateUserId: null, mergedUserId: null, mergedAt: null,
    createdBy: null, createdAt: '', updatedAt: '', ...over,
  } as GuestPlayer
}

let n = 0
/** A flex game: `ours` on side 100, an enemy on 200. */
function match(ours: string[], when = at(20), queueId = 440) {
  n++
  return {
    metadata: { matchId: `EUW1_${n}` },
    info: {
      queueId, gameDuration: 1800, gameStartTimestamp: when,
      participants: [
        ...ours.map((p) => ({ puuid: p, teamId: 100, win: true, championName: 'Jinx', kills: 1, deaths: 1, assists: 1, riotIdGameName: p.slice(0, 3) })),
        { puuid: P('z'), teamId: 200, win: false, championName: 'Zed', kills: 0, deaths: 0, assists: 0, riotIdGameName: 'enemy' },
      ],
    },
  }
}

describe('decision 1 and 2: which guests count', () => {
  const trials = new Map([['t', 'trialing'], ['r', 'rejected'], ['i', 'invited']])
  it('a starter, a sub or an active trial counts for the team; a rejected trial or a plain guest does not', () => {
    expect(guestCountsForTeam(guest('s', { lineup: 'starter' }), trials)).toBe(true)
    expect(guestCountsForTeam(guest('u', { lineup: 'sub' }), trials)).toBe(true)
    expect(guestCountsForTeam(guest('t', { lane: 'ADC' }), trials)).toBe(true)
    expect(guestCountsForTeam(guest('i'), trials)).toBe(true)
    expect(guestCountsForTeam(guest('r', { lane: 'ADC' }), trials)).toBe(false)
    expect(guestCountsForTeam(guest('p', { lane: 'MID' }), trials)).toBe(false)
    expect(guestCountsForTeam(guest('m', { lineup: 'starter', mergedUserId: 'u1' }), trials)).toBe(false)
  })
  it('without the trials (a player): a guest with a lane counts', () => {
    expect(guestCountsForTeam(guest('r', { lane: 'ADC' }), null)).toBe(true)
    expect(guestCountsForTeam(guest('p'), null)).toBe(false)
  })
  it('« Tous les joueurs »: a lane or a lineup, or an active trial', () => {
    expect(guestIsEventPlayer(guest('p', { lane: 'MID' }), trials)).toBe(true)
    expect(guestIsEventPlayer(guest('i'), trials)).toBe(true)
    expect(guestIsEventPlayer(guest('r'), trials)).toBe(false)
  })
})

describe('findGuestsInMatch: the teammate guests', () => {
  it('a guest counts toward the 3 only when in teammateGuests', () => {
    const m = match([P('a'), P('t'), P('x')])
    const guests = [guest('t'), guest('x')]
    expect(findGuestsInMatch(m, guests, new Set([P('a')]))).toHaveLength(2)
    // x is not a team guest: t has 1 teammate of the group only.
    expect(findGuestsInMatch(m, guests, new Set([P('a')]), { teammateGuests: new Set([P('t')]) }).map((g) => g.guestId)).toEqual(['x'])
  })
})

describe('candidateIds (source b)', () => {
  it('a guest id listed for 2 players of the group, a member among them', () => {
    expect(candidateIds(['A', 'B', 'C', 'D'], [['A', 'B', 'C'], ['A']], [['B'], ['D']])).toEqual(['A', 'B'])
  })
})

describe('detectGuestGames', () => {
  beforeEach(() => { n = 0; resetGuestDetectCacheForTests() })

  function sbWith(t: Record<string, unknown>, rpc = vi.fn().mockResolvedValue({ data: 1, error: null })) {
    const from = vi.fn((table: string) => {
      const c: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'order', 'limit', 'in']) c[m] = vi.fn(() => c)
      c.maybeSingle = vi.fn(() => Promise.resolve({ data: t[`${table}:me`] ?? null, error: null }))
      c.then = (resolve: (v: unknown) => void) => resolve({ data: t[table] ?? [], error: null })
      return c
    })
    return { sb: { from, rpc } as never, rpc }
  }
  const memberRows = [
    { user_id: 'u1', role: 'player', display_name: 'A', riot_id: 'A#1', puuid: P('a'), puuid_status: 'verified' },
    { user_id: 'u2', role: 'player', display_name: 'B', riot_id: 'B#1', puuid: P('b'), puuid_status: 'verified' },
  ]
  const guestRow = (id: string, over: Record<string, unknown> = {}) => ({
    id, group_id: 'g1', display_name: id, game_name: id, tag_line: 'EUW', platform: 'EUW1', puuid: P(id[0]), puuid_status: 'verified',
    source: 'riot_id', lane: 'ADC', lineup: null, merged_user_id: null, merged_at: null, created_by: null, created_at: '', updated_at: '', ...over,
  })

  it('finds a guest in a session game (a), a Riot flex game (b) and the desktop cache (c); current season only; records as staff', async () => {
    const sessionGame = match([P('a'), P('b'), P('t')])
    const riotGame = match([P('a'), P('t'), P('s')])
    const oldGame = match([P('a'), P('b'), P('t')], Date.UTC(2025, 11, 30))
    const localGame = match([P('a'), P('b'), P('t')], at(25))
    const { sb, rpc } = sbWith({
      group_members: memberRows, 'group_members:me': { role: 'owner', staff_roles: [] },
      group_guest_players: [guestRow('t'), guestRow('s', { lineup: 'starter' })],
      group_guest_games: [],
      trial_candidates: [{ guest_id: 't', status: 'trialing' }],
      team_sessions: [{ id: 's1' }],
      team_session_games: [{ match_json: sessionGame }],
    })
    const lists: Record<string, string[]> = {
      [P('t')]: [riotGame.metadata.matchId, oldGame.metadata.matchId, 'EUW1_999'],
      [P('a')]: [riotGame.metadata.matchId, oldGame.metadata.matchId, 'EUW1_999'],
      [P('s')]: [riotGame.metadata.matchId],
      [P('b')]: [oldGame.metadata.matchId],
    }
    const bodies = vi.fn(async (ids: string[]) => new Map(ids.map((id) => [id, [riotGame, oldGame].find((m) => m.metadata.matchId === id)] as [string, unknown]).filter(([, b]) => b)))
    const out = await detectGuestGames(sb, 'g1', 'u1', {
      listIds: vi.fn(async (puuid: string) => lists[puuid] ?? []),
      bodies,
      localScan: vi.fn(async (open, groupPuuids, teammateGuests) => ({ scanned: 1, hits: findGuestsInMatch(localGame, open, groupPuuids, { teammateGuests }) })),
      now: () => NOW,
    })
    // EUW1_999: listed for the guest and one member only (1 teammate): not read.
    expect(bodies).toHaveBeenCalledWith([riotGame.metadata.matchId, oldGame.metadata.matchId])
    const sent = (rpc.mock.calls[0][1] as { p_games: Array<{ guest_id: string; match_id: string }> }).p_games.map((g) => `${g.guest_id}|${g.match_id}`).sort()
    expect(sent).toEqual([
      `s|${riotGame.metadata.matchId}`, `t|${localGame.metadata.matchId}`, `t|${riotGame.metadata.matchId}`, `t|${sessionGame.metadata.matchId}`,
    ].sort())
    expect(out.recorded).toBe(1)
  })

  it('a player only counts (no record); a game already recorded with its details is not sent again', async () => {
    const g = match([P('a'), P('b'), P('t')])
    const { sb, rpc } = sbWith({
      group_members: memberRows, 'group_members:me': { role: 'player', staff_roles: [] },
      group_guest_players: [guestRow('t')],
      group_guest_games: [{ guest_id: 't', match_id: g.metadata.matchId, queue_id: 440, played_at: new Date(at(20)).toISOString(), win: true, teammates: 2, champion: 'Jinx', kills: 1, deaths: 1, assists: 1, teammate_puuids: [], teammate_names: [] }],
      team_sessions: [{ id: 's1' }], team_session_games: [{ match_json: g }],
    })
    const listIds = vi.fn(async () => [])
    const out = await detectGuestGames(sb, 'g1', 'u2', { listIds, bodies: vi.fn(async () => new Map()), now: () => NOW })
    expect(out).toEqual({ scanned: 1, found: 0, recorded: 0 })
    // Cyber D1: a player never spends Riot quota on the lists (source b is staff only).
    expect(listIds).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('listTeamGuests: the staff sees the trial statuses, a player falls back to the lane', async () => {
    const tables = {
      group_guest_players: [guestRow('t', { lane: 'ADC' }), guestRow('r', { lane: 'MID' }), guestRow('s', { lane: null, lineup: 'sub' })],
      trial_candidates: [{ guest_id: 't', status: 'trialing' }, { guest_id: 'r', status: 'rejected' }],
    }
    const staff = sbWith({ ...tables, 'group_members:me': { role: 'coach', staff_roles: [] } })
    expect((await listTeamGuests(staff.sb, 'g1', 'u1')).map((g) => g.id)).toEqual(['t', 's'])
    const player = sbWith({ ...tables, 'group_members:me': { role: 'player', staff_roles: [] } })
    expect((await listTeamGuests(player.sb, 'g1', 'u2')).map((g) => g.id)).toEqual(['t', 'r', 's'])
  })
})

describe('session sheets: members and guests, same guest:<id> key', () => {
  const members = sessionMembers(
    [{ user_id: 'u1', riot_id: 'Ann#1', display_name: 'Ann', puuid: P('a'), puuid_status: 'verified' },
      { user_id: 'u2', riot_id: 'Talon#EUW', display_name: 'Bob', puuid: null, puuid_status: null }],
    [{ id: 'gt', display_name: 'Talon', game_name: 'Talon', tag_line: 'EUW', puuid: P('t'), puuid_status: 'verified', merged_user_id: null },
      { id: 'gm', display_name: 'Old', game_name: 'Old', tag_line: 'EUW', puuid: P('o'), puuid_status: 'verified', merged_user_id: 'u9' }],
  )
  it('the guests after the members, merged ones out, keyed guest:<id>', () => {
    expect(members.map((m) => m.userId)).toEqual(['u1', 'u2', 'guest:gt'])
    expect(guestIdOfKey(guestKey('gt'))).toBe('gt')
    expect(guestIdOfKey('u1')).toBeNull()
  })
  it('the verified puuid wins over a name a member declares (Cyber B1), the name otherwise', () => {
    const p = { puuid: P('t'), teamId: 100, riotIdGameName: 'Talon' } as never
    expect(matchParticipantToMember(p, members)?.userId).toBe('guest:gt')
    const renamed = { puuid: P('a'), teamId: 100, riotIdGameName: 'NewName' } as never
    expect(matchParticipantToMember(renamed, members)?.userId).toBe('u1')
    const byName = { puuid: P('q'), teamId: 100, riotIdGameName: 'ann' } as never
    expect(matchParticipantToMember(byName, members)?.userId).toBe('u1')
  })
  it('Cyber D2: a name a member and a guest both declare matches nobody (an unverified guest never feeds a member)', () => {
    const list = sessionMembers(
      [{ user_id: 'u3', riot_id: 'Sam#EUW', display_name: 'Sam', puuid: null, puuid_status: null }],
      [{ id: 'gs', display_name: 'Sam', game_name: 'Sam', tag_line: 'EUW', puuid: null, puuid_status: null, merged_user_id: null }],
    )
    expect(matchParticipantToMember({ puuid: P('s'), teamId: 100, riotIdGameName: 'Sam' } as never, list)).toBeUndefined()
    // The verified guest Talon keeps its games by puuid; another account named Talon is ambiguous (u2 declares it too).
    expect(matchParticipantToMember({ puuid: P('x'), teamId: 100, riotIdGameName: 'Talon' } as never, members)).toBeUndefined()
  })
  it('our side by puuid when the names do not match', () => {
    const side = sideIdentity(members)
    const parts = [{ teamId: 100, puuid: P('z'), riotIdGameName: 'x' }, { teamId: 200, puuid: P('t'), riotIdGameName: 'Renamed' }, { teamId: 200, puuid: P('a'), riotIdGameName: 'Other' }]
    expect(resolveOurTeamId(parts, side.riotIds, side.puuids)).toBe(200)
    expect(resolveOurTeamId(parts, side.riotIds)).toBeNull()
  })
})

describe('guestsMissingFromTeam (web stats roster)', () => {
  it('a guest already in the published roster by puuid or Riot ID is not added twice', () => {
    const team = [{ puuid: P('a'), ign: 'Ann', tagLine: '1' }, { puuid: null, ign: 'Sam', tagLine: 'EUW' }]
    const out = guestsMissingFromTeam(team, [guest('a'), guest('Sam', { puuid: P('S') }), guest('t'), guest('m', { mergedUserId: 'u' })])
    expect(out.map((g) => g.id)).toEqual(['t'])
  })
})
