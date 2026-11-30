import { describe, it, expect } from 'vitest'
import {
  buildRoster, detectionMemberPuuids, hasGameDetails, filterStatsPlayers, teamSyncMembers, findGuestsInMatch, gamesByGuest, gamesInPeriod, guestSyncInputs, normalizeSelection,
  parseGuestInput, resolveStatsSelection, statsPlayerKey, winRateOf, type RosterMemberRow,
} from '../../src/lib/tryoutsLogic'
import type { GuestGame, GuestPlayer, RosterEntry } from '../../src/lib/trials'

const P = (c: string) => c.repeat(30)

function guest(over: Partial<GuestPlayer> = {}): GuestPlayer {
  return {
    id: 'g1', groupId: 'grp', displayName: 'Tryout', gameName: 'Tryout', tagLine: 'EUW', platform: 'EUW1',
    puuid: P('t'), puuidStatus: 'verified', source: 'riot_id', lane: 'MID', lineup: null, mergeCandidateUserId: null, mergedUserId: null,
    mergedAt: null, createdBy: 'u0', createdAt: 't', updatedAt: 't', ...over,
  }
}
function member(over: Partial<RosterMemberRow> = {}): RosterMemberRow {
  return { userId: 'u1', role: 'player', displayName: 'Ana', riotId: 'Ana#EUW', puuid: P('a'), puuidStatus: 'verified', lineup: null, ...over }
}

describe('parseGuestInput', () => {
  it('reads a Riot ID (no platform)', () => {
    expect(parseGuestInput('  Faker Fan#KR1 ')).toEqual({ ok: true, gameName: 'Faker Fan', tagLine: 'KR1', platform: null, source: 'riot_id' })
  })

  it('reads every op.gg profile link shape, the tag after the last dash', () => {
    const cases = [
      'https://www.op.gg/summoners/euw/My-Name-EUW',
      'https://op.gg/lol/summoners/euw/My-Name-EUW',
      'op.gg/fr/lol/summoners/euw/My-Name-EUW?queue_type=FLEX',
      'https://op.gg/lol/summoners/euw/My%2DName-EUW/champions',
    ]
    for (const c of cases) expect(parseGuestInput(c)).toEqual({ ok: true, gameName: 'My-Name', tagLine: 'EUW', platform: 'EUW1', source: 'opgg' })
  })

  it('decodes spaces and an encoded # and maps the region slug', () => {
    expect(parseGuestInput('https://op.gg/summoners/kr/Hide%20on%20bush-KR1')).toMatchObject({ gameName: 'Hide on bush', tagLine: 'KR1', platform: 'KR' })
    expect(parseGuestInput('https://op.gg/summoners/na/Player%23NA1')).toMatchObject({ gameName: 'Player', tagLine: 'NA1', platform: 'NA1' })
    expect(parseGuestInput('https://op.gg/summoners/lan/Jugador-LAN')).toMatchObject({ platform: 'LA1' })
    expect(parseGuestInput('https://op.gg/summoners/xx/Player-EUW')).toMatchObject({ ok: true, platform: null })
  })

  it('refuses what cannot be one guest', () => {
    expect(parseGuestInput('')).toEqual({ ok: false, error: 'empty' })
    expect(parseGuestInput('NoTag')).toEqual({ ok: false, error: 'no_tag' })
    expect(parseGuestInput('ab#EUW')).toEqual({ ok: false, error: 'invalid' })
    expect(parseGuestInput('https://op.gg/multisearch/euw?summoners=A-EUW,B-EUW')).toEqual({ ok: false, error: 'multi' })
    expect(parseGuestInput('https://euw.op.gg/summoner/userName=Oldname')).toEqual({ ok: false, error: 'no_tag' })
    expect(parseGuestInput('https://op.gg/summoners/euw/NoDash')).toEqual({ ok: false, error: 'no_tag' })
    expect(parseGuestInput('https://u.gg/lol/profile/euw1/name-euw')).toEqual({ ok: false, error: 'invalid' })
  })
})

describe('statsPlayerKey', () => {
  it('prefers the puuid, else the folded Riot ID', () => {
    expect(statsPlayerKey({ puuid: P('x'), ign: 'A', tagLine: 'B' })).toBe(P('x'))
    expect(statsPlayerKey({ ign: 'My Name', tagLine: 'EUW' })).toBe('rid:myname#euw')
    expect(statsPlayerKey({ riotId: 'My Name#EUW' })).toBe('rid:myname#euw')
    expect(statsPlayerKey({})).toBeNull()
  })
})

describe('buildRoster', () => {
  it('lists playing members and unmerged guests, starters first', () => {
    const roster = buildRoster(
      [member({ userId: 'c', role: 'coach' }), member({ userId: 'u1', lineup: 'sub' }), member({ userId: 'u2', displayName: 'Bo', riotId: 'Bo#EUW', puuid: P('b'), lineup: 'starter' })],
      [guest(), guest({ id: 'g2', gameName: 'Gone', puuid: P('m'), mergedUserId: 'u9' })],
    )
    expect(roster.map((r) => r.userId ?? r.guestId)).toEqual(['u2', 'u1', 'g1'])
    expect(roster[2]).toMatchObject({ kind: 'guest', riotId: 'Tryout#EUW', key: P('t'), lane: 'MID' })
  })

  it('Cyber B1: keeps a guest whose Riot account a member declares, as a merge proposal only', () => {
    const roster = buildRoster([member({ puuid: P('t') }), member({ userId: 'u3', riotId: 'Cy#EUW', puuid: P('c'), puuidStatus: 'conflict' })], [guest()])
    const g = roster.find((r) => r.kind === 'guest')
    expect(g).toMatchObject({ guestId: 'g1', puuid: P('t'), mergeCandidateUserId: 'u1' })
    expect(roster.find((r) => r.userId === 'u3')?.key).toBe('rid:cy#euw')
  })

  it('no proposal from an unverified member puuid', () => {
    const roster = buildRoster([member({ puuid: P('t'), puuidStatus: 'not_found' })], [guest()])
    expect(roster.find((r) => r.kind === 'guest')?.mergeCandidateUserId).toBeNull()
  })
})

describe('resolveStatsSelection', () => {
  const entry = (key: string, lineup: RosterEntry['lineup'] = null) => ({ key, lineup, puuid: key, riotId: null })

  it('shows everyone up to 5 players', () => {
    expect(resolveStatsSelection(['a', 'b', 'c'].map((k) => entry(k)), ['a'])).toEqual({ keys: ['a', 'b', 'c'], source: 'all' })
  })

  it('defaults to the starters above 5 players, else everyone', () => {
    const roster = ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => entry(k, i < 5 ? 'starter' : 'sub'))
    expect(resolveStatsSelection(roster, null)).toEqual({ keys: ['a', 'b', 'c', 'd', 'e'], source: 'starters' })
    const none = ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => entry(k))
    expect(resolveStatsSelection(none, null).source).toBe('all')
  })

  it('keeps my saved choice, minus players who left (back to starters if none is left)', () => {
    const roster = ['a', 'b', 'c', 'd', 'e', 'f'].map((k, i) => entry(k, i < 5 ? 'starter' : 'sub'))
    expect(resolveStatsSelection(roster, ['f', 'a', 'gone'])).toEqual({ keys: ['a', 'f'], source: 'saved' })
    expect(resolveStatsSelection(roster, ['gone']).source).toBe('starters')
  })

  it('matches a choice saved under the Riot ID once the puuid is known', () => {
    const roster = [...['a', 'b', 'c', 'd', 'e'].map((k) => entry(k)), { key: P('z'), lineup: null, puuid: P('z'), riotId: 'Zed#EUW' }]
    expect(resolveStatsSelection(roster, ['rid:zed#euw']).keys).toEqual([P('z')])
  })
})

describe('normalizeSelection / filterStatsPlayers', () => {
  it('dedupes, caps and turns an empty choice into the default', () => {
    expect(normalizeSelection([' a ', 'a', 'b'])).toEqual(['a', 'b'])
    expect(normalizeSelection([])).toBeNull()
    expect(normalizeSelection(Array.from({ length: 40 }, (_, i) => `k${i}`))?.length).toBe(30)
  })

  it('keeps only the selected players, by puuid or Riot ID', () => {
    const players = [{ memberId: 'm1' }, { memberId: 'm2' }, { memberId: 'm3' }, { memberId: 'unknown' }]
    const members = [{ id: 'm1', puuid: P('a') }, { id: 'm2', ign: 'Bo', tagLine: 'EUW' }, { id: 'm3', puuid: P('c') }]
    const out = filterStatsPlayers(players, members, { keys: [P('a'), 'rid:bo#euw'], source: 'saved' })
    expect(out.map((p) => p.memberId)).toEqual(['m1', 'm2', 'unknown'])
    expect(filterStatsPlayers(players, members, { keys: [], source: 'all' })).toHaveLength(4)
  })
})

describe('findGuestsInMatch', () => {
  const members = new Set([P('a'), P('b'), P('c')])
  const match = (over: Record<string, unknown> = {}, participants?: Array<{ puuid: string; teamId: number; win: boolean }>) => ({
    metadata: { matchId: 'EUW1_123' },
    info: {
      queueId: 440, gameStartTimestamp: Date.UTC(2026, 10, 28, 20), gameDuration: 1800,
      participants: participants ?? [
        { puuid: P('a'), teamId: 100, win: true }, { puuid: P('b'), teamId: 100, win: true }, { puuid: P('t'), teamId: 100, win: true },
        { puuid: P('x'), teamId: 100, win: true }, { puuid: P('y'), teamId: 100, win: true },
        ...['1', '2', '3', '4', '5'].map((c) => ({ puuid: P(c), teamId: 200, win: false })),
      ],
      ...over,
    },
  })

  it('finds a guest on the same side as two members in flex', () => {
    expect(findGuestsInMatch(match(), [guest()], members)).toEqual([
      {
        guestId: 'g1', matchId: 'EUW1_123', queueId: 440, playedAt: '2026-11-28T20:00:00.000Z', win: true, teammates: 2,
        champion: null, kills: null, deaths: null, assists: null,
        teammateList: [{ puuid: P('a'), name: '?' }, { puuid: P('b'), name: '?' }],
      },
    ])
  })

  it('T-6: reads the guest champion, K/D/A and the group teammates with their name in that match', () => {
    const m = match({}, [
      { puuid: P('a'), teamId: 100, win: true, riotIdGameName: 'Alpha', summonerName: 'old' },
      { puuid: P('b'), teamId: 100, win: true, riotIdGameName: '  ', summonerName: 'Bravo' },
      { puuid: P('t'), teamId: 100, win: true, championName: 'MonkeyKing', kills: 5, deaths: 2, assists: 7 },
      { puuid: P('x'), teamId: 100, win: true, riotIdGameName: 'NotInGroup' },
    ] as never)
    expect(findGuestsInMatch(m, [guest()], members)[0]).toMatchObject({
      champion: 'MonkeyKing', kills: 5, deaths: 2, assists: 7, teammates: 2,
      teammateList: [{ puuid: P('a'), name: 'Alpha' }, { puuid: P('b'), name: 'Bravo' }],
    })
  })

  it('T-6: drops a champion or a K/D/A the server would refuse, without dropping the game', () => {
    const m = match({}, [
      { puuid: P('a'), teamId: 100, win: true }, { puuid: P('b'), teamId: 100, win: true },
      { puuid: P('t'), teamId: 100, win: true, championName: "Kai'Sa<script>", kills: 5, deaths: -1, assists: 7 },
    ] as never)
    expect(findGuestsInMatch(m, [guest()], members)[0]).toMatchObject({ champion: null, kills: null, deaths: null, assists: null, teammates: 2 })
  })

  it('T-6: hasGameDetails tells an old row (sent again to be completed) from a complete one', () => {
    const base: GuestGame = { guestId: 'g1', matchId: 'EUW1_1', queueId: 440, playedAt: null, win: true, teammates: 2 }
    expect(hasGameDetails(base)).toBe(false)
    expect(hasGameDetails({ ...base, champion: 'Ahri', kills: 0, deaths: 0, assists: 0, teammateList: [] })).toBe(true)
    expect(hasGameDetails({ ...base, champion: 'Ahri', kills: 1, teammateList: null })).toBe(false)
  })

  it('counts custom games (scrims), not soloQ, remakes or the other side', () => {
    expect(findGuestsInMatch(match({ queueId: 0 }), [guest()], members)).toHaveLength(1)
    expect(findGuestsInMatch(match({ queueId: 420 }), [guest()], members)).toEqual([])
    expect(findGuestsInMatch(match({ gameDuration: 200 }), [guest()], members)).toEqual([])
    const against = match({}, [{ puuid: P('a'), teamId: 100, win: true }, { puuid: P('b'), teamId: 100, win: true }, { puuid: P('t'), teamId: 200, win: false }])
    expect(findGuestsInMatch(against, [guest()], members)).toEqual([])
  })

  it('needs two group players beside the guest, other guests count but not without a member', () => {
    const one = match({}, [{ puuid: P('a'), teamId: 100, win: true }, { puuid: P('t'), teamId: 100, win: true }])
    expect(findGuestsInMatch(one, [guest()], members)).toEqual([])
    const twoGuests = match({}, [{ puuid: P('a'), teamId: 100, win: true }, { puuid: P('t'), teamId: 100, win: true }, { puuid: P('u'), teamId: 100, win: true }])
    expect(findGuestsInMatch(twoGuests, [guest(), guest({ id: 'g2', puuid: P('u') })], members)).toHaveLength(2)
    const guestsOnly = match({}, [{ puuid: P('t'), teamId: 100, win: true }, { puuid: P('u'), teamId: 100, win: true }, { puuid: P('v'), teamId: 100, win: true }])
    expect(findGuestsInMatch(guestsOnly, [guest(), guest({ id: 'g2', puuid: P('u') }), guest({ id: 'g3', puuid: P('v') })], members)).toEqual([])
  })

  it('ignores a guest without a puuid or who is a member, and broken bodies', () => {
    expect(findGuestsInMatch(match(), [guest({ puuid: null })], members)).toEqual([])
    expect(findGuestsInMatch(match(), [guest({ puuid: P('a') })], members)).toEqual([])
    expect(findGuestsInMatch(null, [guest()], members)).toEqual([])
    expect(findGuestsInMatch({ info: {} } as never, [guest()], members)).toEqual([])
  })
})

describe('guest games helpers', () => {
  const g = (matchId: string, playedAt: string | null, win: boolean | null, guestId = 'g1'): GuestGame => ({ guestId, matchId, queueId: 440, playedAt, win, teammates: 3 })

  it('groups per guest, newest first, one row per match', () => {
    const map = gamesByGuest([g('A', '2026-11-01T10:00:00Z', true), g('B', '2026-11-03T10:00:00Z', false), g('A', '2026-11-01T10:00:00Z', true), g('C', null, null, 'g2')])
    expect(map.get('g1')?.map((x) => x.matchId)).toEqual(['B', 'A'])
    expect(map.get('g2')).toHaveLength(1)
  })

  it('filters a trial period and computes the win rate', () => {
    const games = [g('A', '2026-11-01T10:00:00Z', true), g('B', '2026-11-05T10:00:00Z', false), g('C', '2026-11-09T10:00:00Z', true)]
    expect(gamesInPeriod(games, '2026-11-02', '2026-11-09').map((x) => x.matchId)).toEqual(['B', 'C'])
    expect(gamesInPeriod(games, null, null)).toHaveLength(3)
    expect(winRateOf(games)).toBeCloseTo(2 / 3)
    expect(winRateOf([g('D', null, null)])).toBeNull()
  })
})

describe('guestSyncInputs', () => {
  it('turns unmerged guests into players for the team sync, with lane and platform by Riot ID key', () => {
    const out = guestSyncInputs([guest({ platform: 'KR', tagLine: 'KR1', gameName: 'Hide' }), guest({ id: 'g2', mergedUserId: 'u1' })])
    expect(out.members).toEqual([{ role: 'player', displayName: 'Tryout', riotId: 'Hide#KR1', puuid: P('t') }])
    expect(out.lanes.get('hide#kr1')).toBe('MID')
    expect(out.platforms.get('hide#kr1')).toBe('KR')
  })
})

describe('Cyber B1 guards', () => {
  it('teamSyncMembers puts the guests first, so a member claiming a guest account cannot take its team member', () => {
    const list = teamSyncMembers([{ role: 'player', displayName: 'Thief', riotId: 'Tryout#EUW', puuid: P('t') }], [guest()])
    expect(list[0]).toMatchObject({ riotId: 'Tryout#EUW', displayName: 'Tryout' })
    expect(list).toHaveLength(2)
  })

  it('detectionMemberPuuids never counts a guest account as a member', () => {
    const set = detectionMemberPuuids([member({ puuid: P('t') }), member({ userId: 'u2', puuid: P('a') }), member({ userId: 'u3', puuid: P('b'), puuidStatus: 'not_found' })], [guest()])
    expect([...set]).toEqual([P('a')])
    // Once the staff confirmed the merge, the member's puuid is a member's again.
    expect(detectionMemberPuuids([member({ puuid: P('t') })], [guest({ mergedUserId: 'u1' })]).has(P('t'))).toBe(true)
  })
})
