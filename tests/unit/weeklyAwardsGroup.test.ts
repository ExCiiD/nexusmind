/**
 * 04/12/2026 · Weekly awards of a GROUP's team (DECISIONS 04/12, docs/notes/RAPPORT_CADRES_HEBDO_04-12.md):
 * electron/main/weeklyAwards.ts on a throw-away SQLite database, Riot replaced by fixtures and the group's server
 * (cloud/weeklyAwardsShared.ts) by a fake. Covers: the group's roster used in place of this PC's team, no week stored
 * with an incomplete roster, a week computed again when the roster changes, and the shared results and readings.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { rmSync } from 'fs'
import { join } from 'path'

const h = vi.hoisted(() => {
  const { mkdtempSync } = require('fs') as typeof import('fs')
  const { tmpdir } = require('os') as typeof import('os')
  const { join } = require('path') as typeof import('path')
  const root = mkdtempSync(join(tmpdir(), 'nxm-awards-group-'))
  process.env.NEXUSMIND_DB_PATH = join(root, 'data', 'test.db')
  return {
    root,
    matches: new Map<string, any>(),
    rosters: new Map<string, { roster: { players: Array<{ puuid: string; platform: string | null }>; missing: number }; canonical: boolean } | null>(),
    shared: [] as any[],
    sharedReadings: [] as any[],
    submittedWeeks: [] as Array<{ groupId: string; weekKey: string; roster: string[]; rule: number; rows: any[] }>,
    submittedReadings: [] as Array<{ groupId: string; puuids: string[] }>,
    live: [] as Array<{ groupId: string; weekKey: string; race: any; roster: string[]; ruleVersion: number; computedAt: number }>,
    sessionGames: [] as Array<{ groupId: string; id: string; matchId: string; ourTeamId: 100 | 200 | null; body: any }>,
    /** Counter-audit N1: the highest rule the fake server takes, and whether it refused ours. */
    ruleMax: 4,
    capped: false,
  }
})

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => join(h.root, 'userData'), getAppPath: () => process.cwd(), getVersion: () => '0.0.0-test' },
  ipcMain: { handle: () => {}, on: () => {} },
}))

vi.mock('../../electron/main/riotTransport', () => ({
  RiotAuthError: class RiotAuthError extends Error {},
}))

vi.mock('../../electron/main/riotClient', () => ({
  getAccountByRiotId: vi.fn(async () => { throw new Error('Account not found (404).') }),
  getLeagueEntriesByPuuid: vi.fn(async () => []),
  getMatch: vi.fn(async (id: string) => {
    const m = h.matches.get(id)
    if (!m) throw new Error('Riot API error 404: Not Found')
    return m
  }),
  getMatchIdsInRange: vi.fn(async (puuid: string, _region: string, queue: number, startSec: number) =>
    [...h.matches.values()]
      .filter((m) => m.info.queueId === queue && m.info.gameStartTimestamp >= startSec * 1000)
      .filter((m) => m.info.participants.some((p: any) => p.puuid === puuid))
      .map((m) => m.metadata.matchId)),
  getAllQueueIdsSince: vi.fn(async (puuid: string, _region: string, startSec: number) =>
    [...h.matches.values()]
      .filter((m) => m.info.gameStartTimestamp >= startSec * 1000)
      .filter((m) => m.info.participants.some((p: any) => p.puuid === puuid))
      .map((m) => m.metadata.matchId)),
}))

vi.mock('../../electron/main/cloud/weeklyAwardsShared', () => ({
  // Counter-audit N1: the server takes rule 4 here (its fallback is tested in weeklyAwardsRuleFallback.test.ts).
  sharedWeekRule: () => (h.capped ? 3 : 4),
  fetchGroupRoster: vi.fn(async (groupId: string) => h.rosters.get(groupId) ?? null),
  fetchSharedWeeks: vi.fn(async (groupId: string, keys: string[]) => h.shared.filter((r) => r.groupId === groupId && keys.includes(r.weekKey))),
  submitSharedWeek: vi.fn(async (groupId: string, weekKey: string, roster: string[], rule: number, rows: any[]) => {
    if (rule > h.ruleMax) { h.capped = true; return 'bad_rule' }
    h.submittedWeeks.push({ groupId, weekKey, roster: [...roster], rule, rows })
    // The server keeps the first result: the rows it holds for the week.
    if (!h.shared.some((r) => r.groupId === groupId && r.weekKey === weekKey)) {
      for (const r of rows) {
        h.shared.push({ groupId, kind: r.kind, weekKey, winnerPuuid: r.winner_puuid, value: r.value, games: r.games, race: r.race, roster: [...roster], ruleVersion: rule })
      }
    }
    return h.shared.filter((r) => r.groupId === groupId && r.weekKey === weekKey)
  }),
  fetchSharedReadings: vi.fn(async () => h.sharedReadings),
  fetchLiveRaces: vi.fn(async (groupId: string, keys: string[]) => h.live.filter((r) => r.groupId === groupId && keys.includes(r.weekKey))),
  submitLiveRace: vi.fn(async (groupId: string, weekKey: string, roster: string[], ruleVersion: number, race: any, computedAt: number) => {
    const old = h.live.find((r) => r.groupId === groupId && r.weekKey === weekKey)
    // The latest computed_at wins.
    if (!old) h.live.push({ groupId, weekKey, race, roster: [...roster], ruleVersion, computedAt })
    else if (old.computedAt < computedAt) Object.assign(old, { race, roster: [...roster], ruleVersion, computedAt })
    return h.live.find((r) => r.groupId === groupId && r.weekKey === weekKey)
  }),
  fetchSessionGameRefs: vi.fn(async (groupId: string) => h.sessionGames.filter((g) => g.groupId === groupId).map((g) => ({ id: g.id, matchId: g.matchId, ourTeamId: g.ourTeamId }))),
  fetchSessionGameBodies: vi.fn(async (ids: string[]) => new Map(h.sessionGames.filter((g) => ids.includes(g.id)).map((g) => [g.id, g.body]))),
  submitSharedReadings: vi.fn(async (groupId: string, rows: Array<{ puuid: string }>) => {
    h.submittedReadings.push({ groupId, puuids: [...new Set(rows.map((r) => r.puuid))] })
    return true
  }),
}))

import { initDatabase, closeDatabase, getPrisma } from '../../electron/main/database'
import * as shared from '../../electron/main/cloud/weeklyAwardsShared'
import { getWeeklyAwards, recordRankSnapshots, syncTeam } from '../../electron/main/weeklyAwards'
import { MVP_RULE_VERSION, ROLE_NORMS, decodeStoredRace, zonedTime, type ScoreRole } from '../../src/lib/weeklyAwardsCore'
import { ladderScore } from '../../src/lib/rankCore'

// Thursday 19 November 2026, 15:00 in Paris: last week 2026-11-09 (over for more than 24 h), current 2026-11-16.
const NOW = zonedTime(2026, 10, 19, 15, 0)
const day = (d: number, hour = 20) => zonedTime(2026, 10, d, hour).getTime()
const POSITION: Record<ScoreRole, string> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MID: 'MIDDLE', ADC: 'BOTTOM', SUPPORT: 'UTILITY' }
const ROLES: ScoreRole[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']

function addMatch(id: string, startMs: number, queueId: number, stars: Array<{ puuid: string; role: ScoreRole; boost: number }>) {
  const participant = (puuid: string, teamId: number, role: ScoreRole, boost: number) => {
    const n = ROLE_NORMS[role]
    return {
      puuid, teamId, teamPosition: POSITION[role], win: teamId === 100, gameEndedInEarlySurrender: false,
      kills: 100 * n.kp * boost, deaths: (100 * n.kp) / n.kda, assists: 0,
      totalDamageDealtToChampions: n.damage * 10_000 * boost, goldEarned: n.gold * 30 * boost,
      totalMinionsKilled: n.cs * 30 * boost, neutralMinionsKilled: 0, visionScore: n.vision * 30 * boost,
    }
  }
  const participants = ROLES.flatMap((role) => {
    const star = stars.find((s) => s.role === role)
    return [participant(star?.puuid ?? `${id}-blue-${role}`, 100, role, star?.boost ?? 1), participant(`${id}-red-${role}`, 200, role, 1)]
  })
  h.matches.set(id, { metadata: { matchId: id }, info: { queueId, gameDuration: 1800, gameCreation: startMs - 60_000, gameStartTimestamp: startMs, participants } })
}

const solo = (tier: 'GOLD' | 'PLATINUM', division: 'I' | 'IV', lp: number) => ladderScore({ tier, division, lp })
const player = (puuid: string) => ({ puuid, platform: null })

let userId = ''
async function groupTeam(groupId: string, members: Array<{ name: string; puuid: string }>): Promise<{ teamId: string; ids: Record<string, string> }> {
  const prisma = getPrisma()
  const team = await prisma.team.create({ data: { userId, name: groupId, groupId } })
  const ids: Record<string, string> = {}
  for (const m of members) {
    ids[m.puuid] = (await prisma.teamMember.create({ data: { teamId: team.id, displayName: m.name, ign: m.name, tagLine: 'EUW', region: 'EUW1', role: 'MID', puuid: m.puuid } })).id
  }
  return { teamId: team.id, ids }
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  await initDatabase()
  const prisma = getPrisma()
  userId = (await prisma.user.create({ data: { summonerName: 'Coach', puuid: 'puuid-coach', region: 'EUW1', nextAssessmentAt: new Date() } })).id
  // Last week: Ana carries three Flex games with Bee and Cid on her side (team games for a roster of the three).
  for (const [i, d] of [10, 11, 12].entries()) {
    addMatch(`EUW1_10${i}`, day(d), 440, [{ puuid: 'pa', role: 'MID', boost: 2 }, { puuid: 'pb', role: 'ADC', boost: 1 }, { puuid: 'pc', role: 'SUPPORT', boost: 1 }])
  }
  // This PC read Ana's rank once; Bee's readings come from another PC of the group (group_rank_readings).
  await recordRankSnapshots([{ puuid: 'pa', at: day(14), ranks: { solo: { queue: 'solo', tier: 'GOLD', division: 'I', lp: 30, wins: 26, losses: 21 }, flex: null } }])
  h.sharedReadings = [
    { puuid: 'pb', ladder: solo('GOLD', 'I', 60), wins: 30, losses: 33, takenAt: day(8), seenAt: day(8) },
    { puuid: 'pb', ladder: solo('PLATINUM', 'IV', 20), wins: 36, losses: 35, takenAt: day(14), seenAt: day(14) },
  ]
}, 60_000)

afterAll(async () => {
  vi.useRealTimers()
  await closeDatabase()
  try { rmSync(h.root, { recursive: true, force: true }) } catch { /* Windows may hold the file */ }
})

describe('a group team, shared tables available', () => {
  it("computes with the GROUP's roster, sends the finished weeks and stores the group's result", async () => {
    // This PC's team lacks Cid (its sync with the group comes later): before 04/12, no team game, no MVP.
    const { teamId, ids } = await groupTeam('g1', [{ name: 'Ana', puuid: 'pa' }, { name: 'Bee', puuid: 'pb' }])
    h.rosters.set('g1', { roster: { players: [player('pa'), player('pb'), player('pc')], missing: 0 }, canonical: true })
    await syncTeam(teamId)

    // This PC's readings of the group's players went up.
    expect(h.submittedReadings.find((r) => r.groupId === 'g1')?.puuids).toContain('pa')
    // The four weeks of the window are over for more than 24 h: each sent once, with the group's roster.
    const sent = h.submittedWeeks.filter((w) => w.groupId === 'g1')
    expect(sent.map((w) => w.weekKey)).toEqual(['2026-11-09', '2026-11-02', '2026-10-26', '2026-10-19'])
    expect(sent[0].roster.sort()).toEqual(['pa', 'pb', 'pc'])
    expect(sent[0].rule).toBe(MVP_RULE_VERSION)
    const lastWeek = Object.fromEntries(sent[0].rows.map((r) => [r.kind, r]))
    expect(lastWeek.mvp).toMatchObject({ winner_puuid: 'pa', games: 3 })
    // Bee's +60 LP comes from the readings another PC sent.
    expect(lastWeek.grinder).toMatchObject({ winner_puuid: 'pb', value: 60, games: 8 })
    expect(lastWeek.addicted.winner_puuid).toBeNull()

    // Stored here as the group's result, by this PC's member ids (Cid has no card here: kept by puuid).
    const mvp = await getPrisma().teamWeeklyAward.findUnique({ where: { teamId_kind_weekKey: { teamId, kind: 'mvp', weekKey: '2026-11-09' } } })
    expect(mvp).toMatchObject({ memberId: ids.pa, puuid: 'pa' })
    const race = decodeStoredRace(mvp!.raceJson)
    expect(race).toMatchObject({ roster: 'pa,pb,pc', source: 'shared' })
    expect(race.race.map((e) => e.memberId)).toEqual([ids.pa, ids.pb, 'p:pc'])

    const awards = await getWeeklyAwards(teamId)
    expect(awards.holders.map((x) => [x.kind, x.memberId, x.live])).toEqual([['mvp', ids.pa, false], ['grinder', ids.pb, false]])
  })

  it('counter-audit N1: a server that refuses rule 4 gets the weeks under rule 3, and the frames keep showing', async () => {
    h.ruleMax = 3
    try {
      const { teamId, ids } = await groupTeam('g9', [{ name: 'Ana', puuid: 'pa' }, { name: 'Bee', puuid: 'pb' }])
      h.rosters.set('g9', { roster: { players: [player('pa'), player('pb'), player('pc')], missing: 0 }, canonical: true })
      await syncTeam(teamId)
      const sent = h.submittedWeeks.filter((w) => w.groupId === 'g9')
      expect(sent.map((w) => w.weekKey)).toEqual(['2026-11-09', '2026-11-02', '2026-10-26', '2026-10-19'])
      expect(sent.every((w) => w.rule === 3)).toBe(true)
      const mvp = await getPrisma().teamWeeklyAward.findUnique({ where: { teamId_kind_weekKey: { teamId, kind: 'mvp', weekKey: '2026-11-09' } } })
      expect(decodeStoredRace(mvp!.raceJson)).toMatchObject({ source: 'shared' })
      const awards = await getWeeklyAwards(teamId)
      expect(awards.holders.find((x) => x.kind === 'grinder')).toMatchObject({ memberId: ids.pb })
      expect(awards.holders.some((x) => x.kind === 'mvp')).toBe(sent[0].rows.some((r) => r.kind === 'mvp' && r.winner_puuid))
    } finally { h.ruleMax = 4; h.capped = false }
  })

  it("keeps the group's result when another PC computes the week differently", async () => {
    // Another PC of the group already wrote last week: Bee MVP. This PC stores that, not its own result.
    const { teamId, ids } = await groupTeam('g4', [{ name: 'Ana', puuid: 'pa' }, { name: 'Bee', puuid: 'pb' }])
    h.rosters.set('g4', { roster: { players: [player('pa'), player('pb'), player('pc')], missing: 0 }, canonical: true })
    const theirs = (kind: string, winner: string | null) => ({ groupId: 'g4', kind, weekKey: '2026-11-09', winnerPuuid: winner, value: winner ? 70 : null, games: winner ? 3 : null, race: winner ? [{ puuid: winner, value: 70, games: 3 }] : [], roster: ['pa', 'pb', 'pc'], ruleVersion: MVP_RULE_VERSION })
    h.shared.push(theirs('mvp', 'pb'), theirs('grinder', null), theirs('addicted', null))
    const before = h.submittedWeeks.length
    await syncTeam(teamId)
    expect(h.submittedWeeks.slice(before).map((w) => w.weekKey)).not.toContain('2026-11-09')
    const awards = await getWeeklyAwards(teamId)
    expect(awards.holders.find((x) => x.kind === 'mvp')).toMatchObject({ memberId: ids.pb, live: false, value: 70 })
  })
})

describe('a group team, roster incomplete', () => {
  it('stores no week and sends none while a player has no verified puuid', async () => {
    const { teamId } = await groupTeam('g2', [{ name: 'Ana', puuid: 'pa' }, { name: 'Bee', puuid: 'pb' }, { name: 'Cid', puuid: 'pc' }])
    h.rosters.set('g2', { roster: { players: [player('pa'), player('pb'), player('pc')], missing: 1 }, canonical: true })
    await syncTeam(teamId)
    expect(await getPrisma().teamWeeklyAward.count({ where: { teamId } })).toBe(0)
    expect(h.submittedWeeks.filter((w) => w.groupId === 'g2')).toEqual([])
    // The cards still show last week, computed live (not frozen).
    const awards = await getWeeklyAwards(teamId)
    expect(awards.holders.find((x) => x.kind === 'mvp')).toMatchObject({ live: false, games: 3 })
  })
})

describe('a group team, shared tables not there yet (migration not applied)', () => {
  it('stores the weeks locally, and computes them again when the roster changes', async () => {
    const { teamId, ids } = await groupTeam('g3', [{ name: 'Ana', puuid: 'pa' }, { name: 'Bee', puuid: 'pb' }, { name: 'Cid', puuid: 'pc' }])
    // Cid not in the group yet: no team game last week, no MVP.
    h.rosters.set('g3', { roster: { players: [player('pa'), player('pb')], missing: 0 }, canonical: false })
    await syncTeam(teamId)
    const mvpOf = () => getPrisma().teamWeeklyAward.findUnique({ where: { teamId_kind_weekKey: { teamId, kind: 'mvp', weekKey: '2026-11-09' } } })
    expect(await mvpOf()).toMatchObject({ memberId: null })
    expect(decodeStoredRace((await mvpOf())!.raceJson)).toMatchObject({ roster: 'pa,pb', source: 'local' })
    expect(h.submittedWeeks.filter((w) => w.groupId === 'g3')).toEqual([])
    expect(shared.fetchSharedWeeks).not.toHaveBeenCalledWith('g3', expect.anything())

    // Cid joins the group: the frozen week no longer matches the roster, it is computed again.
    h.rosters.set('g3', { roster: { players: [player('pa'), player('pb'), player('pc')], missing: 0 }, canonical: false })
    await syncTeam(teamId)
    expect(await mvpOf()).toMatchObject({ memberId: ids.pa, puuid: 'pa' })
    expect(decodeStoredRace((await mvpOf())!.raceJson)).toMatchObject({ roster: 'pa,pb,pc', source: 'local' })
    expect(await getPrisma().teamWeeklyAward.count({ where: { teamId } })).toBe(12)
  })

  it('keeps the stored weeks as they are while the group cannot be read', async () => {
    const teamId = (await getPrisma().team.findFirstOrThrow({ where: { groupId: 'g3' } })).id
    h.rosters.set('g3', null)
    await syncTeam(teamId)
    const mvp = await getPrisma().teamWeeklyAward.findUnique({ where: { teamId_kind_weekKey: { teamId, kind: 'mvp', weekKey: '2026-11-09' } } })
    expect(decodeStoredRace(mvp!.raceJson).roster).toBe('pa,pb,pc')
  })
})

describe("06/12: the MVP counts team games only, and the live race is the group's", () => {
  it('counts the session customs (roster lane, Riot ID), never Solo/Duo, and publishes the live race', async () => {
    const { teamId, ids } = await groupTeam('g5', [{ name: 'Dan', puuid: 'pd' }, { name: 'Eve', puuid: 'pe' }, { name: 'Fox', puuid: 'pf' }, { name: 'Gus', puuid: 'pg' }, { name: 'Hal', puuid: 'ph' }])
    h.rosters.set('g5', { roster: { players: ['pd', 'pe', 'pf', 'pg', 'ph'].map(player), missing: 0 }, canonical: true })
    // This week: three Solo/Duo games where Dan, Eve and Fox are (impossibly) on one side: never counted for the MVP.
    for (const [i, d] of [16, 17, 18].entries()) {
      addMatch(`EUW1_50${i}`, day(d, 14), 420, [{ puuid: 'pd', role: 'MID', boost: 3 }, { puuid: 'pe', role: 'ADC', boost: 1 }, { puuid: 'pf', role: 'SUPPORT', boost: 1 }])
    }
    // Three scrims of a team session (customs, queue 0): the client gave no position and the app did not know Eve's
    // Riot ID when it read the game (an lcu-unknown puuid); Eve is matched by her Riot ID, every player by roster lane.
    // The fourth scrim had an outside player on our side: it never counts (DECISIONS 06/12), however well Dan played.
    for (const [i, d] of [16, 17, 18, 19].entries()) {
      const id = `EUW1_60${i}`
      const ringer = i === 3
      addMatch(id, day(d, 21), 0, [
        { puuid: 'pd', role: 'MID', boost: ringer ? 5 : 1 }, { puuid: 'pe', role: 'ADC', boost: ringer ? 1 : 3 }, { puuid: 'pf', role: 'SUPPORT', boost: 1 },
        { puuid: 'pg', role: 'TOP', boost: 1 }, ...(ringer ? [] : [{ puuid: 'ph', role: 'JUNGLE' as const, boost: 1 }]),
      ])
      const body = structuredClone(h.matches.get(id))
      h.matches.delete(id) // never on Riot: only the session's stored copy
      for (const p of body.info.participants) {
        p.teamPosition = ''
        if (p.puuid === 'pe') { p.puuid = 'lcu-unknown-3'; p.riotIdGameName = 'Eve'; p.riotIdTagline = 'EUW' }
      }
      h.sessionGames.push({ groupId: 'g5', id: `s${i}`, matchId: id, ourTeamId: 100, body })
    }
    await syncTeam(teamId)

    const published = h.live.find((r) => r.groupId === 'g5' && r.weekKey === '2026-11-16')
    expect(published?.ruleVersion).toBe(MVP_RULE_VERSION)
    expect(published?.roster.sort()).toEqual(['pd', 'pe', 'pf', 'pg', 'ph'])
    // Eve carried the three scrims (all won): she leads, three games each; Dan's Solo/Duo games and the scrim with an
    // outside player are not there.
    expect(published?.race.mvp[0]).toMatchObject({ puuid: 'pe', games: 3 })
    expect(published?.race.mvp.every((e: any) => e.games === 3)).toBe(true)
    expect(published?.race.mvp[0].value).toBeGreaterThan(85)
    // Addicted unchanged: the Solo/Duo games count there (the customs are not on Riot's list here).
    expect(published?.race.addicted.find((e: any) => e.puuid === 'pd')).toMatchObject({ value: 3 })

    const awards = await getWeeklyAwards(teamId)
    expect(awards.holders.find((x) => x.kind === 'mvp')).toMatchObject({ memberId: ids.pe, live: true, games: 3 })
  })

  it("shows the group's live race, not this PC's own computation", async () => {
    const teamId = (await getPrisma().team.findFirstOrThrow({ where: { groupId: 'g5' } })).id
    const ids = Object.fromEntries((await getPrisma().teamMember.findMany({ where: { teamId } })).map((m) => [m.puuid, m.id]))
    // Another PC computed later (a scrim this PC has not read yet): Fox leads there.
    const row = h.live.find((r) => r.groupId === 'g5' && r.weekKey === '2026-11-16')!
    row.computedAt += 60_000
    row.race = { mvp: [{ puuid: 'pf', value: 91, games: 4 }, { puuid: 'pe', value: 88, games: 4 }], grinder: [], addicted: [] }
    vi.setSystemTime(NOW.getTime() + 5 * 60_000) // the live race is read again once a minute old
    try {
      const awards = await getWeeklyAwards(teamId)
      expect(awards.holders.find((x) => x.kind === 'mvp')).toMatchObject({ memberId: ids.pf, value: 91, games: 4, live: true })
      expect(awards.race.mvp.map((e) => e.memberId)).toEqual([ids.pf, ids.pe])
    } finally {
      vi.setSystemTime(NOW)
    }
  })
})
