import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  CARD_AWARDS_A_WEEK, CORNER_NATIVE, MVP_COMBO_CANDIDATES, MVP_COMBO_COUNT, MVP_PIECES, MVP_SLOTS, STAFF_CARD_ROLES, STAFF_TITLE_COUNT,
  buildAwardPayload, buildPlayerStats, cardFinish, cardSeed, comboCandidates, comboDigestInput, comboFromDigest, comboKey, editionOf,
  firstUnusedCombo, frameDigestInput, frameFromDigest,
  kdaOf, mvpEligible, mvpRanking, needsReveal, parseCard, parseCombo, pickMvp, rarityOfRoll,
  seededRandom, seriesStars, sortTournamentCards, staffBackLines, staffRoleOf, staffTitleKey, undefeated, veinPaths,
  type PlayerTournamentStats, type TournamentRosterEntry,
} from '@/lib/tournamentCardsCore'
import fr from '@/i18n/locales/fr.json'
import en from '@/i18n/locales/en.json'

const T = '11111111-1111-1111-1111-111111111111'
const U = '22222222-2222-2222-2222-222222222222'

describe('seeds', () => {
  it('draws the same numbers from the same seed, different ones from another', () => {
    const a = seededRandom('x'), b = seededRandom('x'), c = seededRandom('y')
    const sa = [a(), a(), a()], sb = [b(), b(), b()], sc = [c(), c(), c()]
    expect(sa).toEqual(sb)
    expect(sa).not.toEqual(sc)
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true)
  })
  it('spreads evenly enough (10 buckets of 20,000 draws)', () => {
    const r = seededRandom('spread'), buckets = new Array(10).fill(0)
    for (let i = 0; i < 20_000; i++) buckets[Math.floor(r() * 10)]++
    for (const n of buckets) expect(n).toBeGreaterThan(1800)
  })
  it('seeds a card by tournament and person', () => {
    expect(cardSeed(T, U)).toBe(`${T}:${U}`)
  })
})

describe('MVP combinations', () => {
  it('counts the pool', () => {
    expect(MVP_COMBO_COUNT).toBe(8 * 8 * 8 * 8 * 4 * 4 * 3)
    expect(MVP_SLOTS).toEqual(['cadre', 'lisere', 'sceau', 'fond', 'coin', 'cimier', 'foil'])
  })
  it('gives 16 distinct valid candidates, the same for the same seed', () => {
    const a = comboCandidates(cardSeed(T, U)), b = comboCandidates(cardSeed(T, U))
    expect(a).toHaveLength(16)
    expect(a).toEqual(b)
    expect(new Set(a.map(comboKey)).size).toBe(16)
    for (const c of a) expect(parseCombo(c)).toEqual(c)
    expect(comboCandidates(cardSeed(T, 'other'))[0]).not.toEqual(a[0])
  })
  it('never gives a player a combination twice: the first unused one', () => {
    const c = comboCandidates('s')
    expect(firstUnusedCombo(c, [])).toEqual(c[0])
    expect(firstUnusedCombo(c, [comboKey(c[0]), comboKey(c[1])])).toEqual(c[2])
    expect(firstUnusedCombo(c, c.map(comboKey))).toBeNull()
  })
  it('keys and parses a combination in slot order', () => {
    const c = { cadre: 'A', lisere: 'B', sceau: 'C', fond: 'D', coin: 'A', cimier: 'B', foil: 'C' }
    expect(comboKey(c)).toBe('A-B-C-D-A-B-C')
    expect(parseCombo({ ...c, coin: 'E' })).toBeNull()
    expect(parseCombo({ ...c, foil: 'D' })).toBeNull()
    expect(parseCombo(null)).toBeNull()
  })
  it('knows corner C is drawn for the top-right corner', () => {
    expect(CORNER_NATIVE.C).toBe('tr')
    expect([...MVP_PIECES.coin].filter((l) => CORNER_NATIVE[l] === 'tl')).toEqual(['A', 'B', 'D'])
  })
})

describe('procedural finish', () => {
  it('draws the same veins from the same seed, inside the card', () => {
    const v = veinPaths('seed'), w = veinPaths('seed')
    expect(v).toEqual(w)
    expect(v.length).toBeGreaterThanOrEqual(4)
    expect(v.length).toBeLessThanOrEqual(6)
    for (const p of v) {
      const nums = p.d.replace(/[ML]/g, ' ').trim().split(/[ ,]+/).map(Number)
      for (let i = 0; i < nums.length; i += 2) {
        expect(nums[i]).toBeGreaterThanOrEqual(0); expect(nums[i]).toBeLessThanOrEqual(250)
        expect(nums[i + 1]).toBeGreaterThanOrEqual(0); expect(nums[i + 1]).toBeLessThanOrEqual(437.5)
      }
    }
    expect(veinPaths('other')).not.toEqual(v)
  })
  it('picks the fine settings from the seed', () => {
    const f = cardFinish('s')
    expect(f).toEqual(cardFinish('s'))
    expect(f.foilAngle).toBeGreaterThanOrEqual(20)
    expect(f.emberOpacity).toBeGreaterThanOrEqual(0.45)
  })
})

// The server's seeded choices (Cyber TC2): md5 as Postgres computes it (private.tournament_card_combo / _frame).
const md5 = (s: string) => createHash('md5').update(s).digest()
describe("the server's combination and frame", () => {
  it('maps the digest bytes to pieces, one byte a slot', () => {
    const bytes = [0, 9, 15, 7, 5, 3, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    expect(comboFromDigest(bytes)).toEqual({ cadre: 'A', lisere: 'B', sceau: 'H', fond: 'H', coin: 'B', cimier: 'D', foil: 'B' })
    expect(frameFromDigest([0])).toBe(1)
    expect(frameFromDigest([5])).toBe(3)
    expect(frameFromDigest([255])).toBe(1)
  })
  it('hashes what the server hashes', () => {
    expect(comboDigestInput(`${T}:${U}`, 3)).toBe(`tournament-card:combo:${T}:${U}:3`)
    expect(frameDigestInput(`${T}:${U}`)).toBe(`tournament-card:frame:${T}:${U}`)
    // A known md5: the empty string's first bytes d4 1d 8c d9 8f 00 b2 → E F E B D A B.
    expect(comboFromDigest(md5(''))).toEqual({ cadre: 'E', lisere: 'F', sceau: 'E', fond: 'B', coin: 'D', cimier: 'A', foil: 'B' })
  })
  it('spreads the 64 candidates: mostly distinct, every piece valid, all three frames used', () => {
    const seed = cardSeed(T, U)
    const combos = Array.from({ length: MVP_COMBO_CANDIDATES }, (_, k) => comboFromDigest(md5(comboDigestInput(seed, k))))
    for (const c of combos) expect(parseCombo(c)).toEqual(c)
    expect(new Set(combos.map(comboKey)).size).toBeGreaterThan(60)
    const frames = new Set(Array.from({ length: 60 }, (_, i) => frameFromDigest(md5(frameDigestInput(`${T}:u${i}`)))))
    expect([...frames].sort()).toEqual([1, 2, 3])
  })
  it('caps the awards at three a week', () => {
    expect(CARD_AWARDS_A_WEEK).toBe(3)
  })
})

describe('staff draw', () => {
  it('maps a roll to the rarity: 70 / 24 / 5 / 1 %', () => {
    expect(rarityOfRoll(0)).toBe('commune')
    expect(rarityOfRoll(6999)).toBe('commune')
    expect(rarityOfRoll(7000)).toBe('rare')
    expect(rarityOfRoll(9399)).toBe('rare')
    expect(rarityOfRoll(9400)).toBe('epique')
    expect(rarityOfRoll(9899)).toBe('epique')
    expect(rarityOfRoll(9900)).toBe('mythique')
    expect(rarityOfRoll(9999)).toBe('mythique')
    const counts = { commune: 0, rare: 0, epique: 0, mythique: 0 }
    for (let r = 0; r < 10000; r++) counts[rarityOfRoll(r)]++
    expect(counts).toEqual({ commune: 7000, rare: 2400, epique: 500, mythique: 100 })
  })
  it('draws a title among the role list', () => {
    expect(staffTitleKey('coach', 0)).toBe('coach.0')
    expect(staffTitleKey('coach', 9)).toBe(`coach.${9 % STAFF_TITLE_COUNT}`)
    expect(staffTitleKey('analyst', -1)).toBe(`analyst.${STAFF_TITLE_COUNT - 1}`)
  })
  it('has every title in French and English', () => {
    for (const locale of [fr, en] as Array<Record<string, any>>) {
      for (const role of STAFF_CARD_ROLES) {
        const list = locale.tournamentCards.titles[role]
        for (let i = 0; i < STAFF_TITLE_COUNT; i++) expect(typeof list[String(i)]).toBe('string')
      }
    }
  })
  it('reads the staff role of a member', () => {
    expect(staffRoleOf({ role: 'owner', staffRoles: ['coach'] })).toBe('owner')
    expect(staffRoleOf({ role: 'player', staffRoles: ['manager', 'coach'] })).toBe('manager')
    expect(staffRoleOf({ role: 'coach', coachLevel: 'assistant' })).toBe('assistant_coach')
    expect(staffRoleOf({ role: 'coach', coachLevel: null })).toBe('coach')
    expect(staffRoleOf({ role: 'analyst' })).toBe('analyst')
    expect(staffRoleOf({ role: 'player', staffRoles: [] })).toBeNull()
  })
  it('shows the four largest contributions first', () => {
    expect(staffBackLines({ scrims: 2, reviews: 7, tasks: 9 })).toEqual([['tasks', 9], ['reviews', 7], ['scrims', 2], ['matches', 0]])
    expect(staffBackLines(null)).toEqual([['scrims', 0], ['reviews', 0], ['matches', 0], ['results', 0]])
  })
})

describe('edition and series', () => {
  it('crowns the winner, then the undefeated', () => {
    expect(editionOf(1, ['win', 'loss'])).toBe('couronnee')
    expect(editionOf(2, ['win', 'forfeit_win'])).toBe('invaincu')
    expect(editionOf(2, ['win', 'forfeit_loss'])).toBe('standard')
    expect(editionOf(3, [])).toBe('standard')
    expect(undefeated([null, 'win'])).toBe(true)
    expect(undefeated([null])).toBe(false)
  })
  it('counts the MVP titles in a row', () => {
    expect(seriesStars(['u', 'u', 'v', 'u'], 'u')).toBe(2)
    expect(seriesStars(['v', 'u'], 'u')).toBe(0)
    expect(seriesStars([], 'u')).toBe(0)
  })
})

// ── Games ───────────────────────────────────────────────────────────────────

const POS = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
/** A custom game: the roster on blue (p1 … p5), five strangers on red. `k`: each roster player's kills. */
function game(id: string, win: boolean, k: Record<string, number>, champs: Record<string, string> = {}, deaths = 3) {
  const participants: any[] = []
  for (let i = 0; i < 5; i++) {
    const puuid = `p${i + 1}`
    participants.push({
      puuid, teamId: 100, win, teamPosition: POS[i], championName: champs[puuid] ?? `Champ${i + 1}`,
      kills: k[puuid] ?? 2, deaths, assists: 5, totalDamageDealtToChampions: 12000 + (k[puuid] ?? 2) * 2500,
      goldEarned: 9000 + (k[puuid] ?? 2) * 400, totalMinionsKilled: 150, neutralMinionsKilled: 10, visionScore: 20,
    })
  }
  for (let i = 0; i < 5; i++) {
    participants.push({ puuid: `e${i + 1}`, teamId: 200, win: !win, teamPosition: POS[i], championName: `Enemy${i}`, kills: 3, deaths: 4, assists: 4,
      totalDamageDealtToChampions: 14000, goldEarned: 10000, totalMinionsKilled: 150, neutralMinionsKilled: 10, visionScore: 20 })
  }
  return { metadata: { matchId: `EUW1_${id}` }, info: { queueId: 0, gameDuration: 1800, gameStartTimestamp: Date.UTC(2026, 11, 1), participants } }
}
const roster = (played: Record<string, number>, total: number): TournamentRosterEntry[] =>
  ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].map((p, i) => ({ playerKey: `user:${p}`, userId: i === 5 ? null : `u${i + 1}`, puuid: p, displayName: p.toUpperCase(), gamesPlayed: played[p] ?? total, gamesTotal: total }))

describe('player stats over the tournament', () => {
  const games = [
    { matchJson: game('1', true, { p1: 10, p2: 1 }, { p1: 'Ahri' }), opponent: 'Kryptos' },
    { matchJson: game('2', false, { p1: 0, p2: 1 }, { p1: 'Syndra' }, 9) },
    { matchJson: game('3', true, { p1: 6 }, { p1: 'Ahri' }) },
  ]
  const stats = buildPlayerStats(games, roster({}, 3))
  const p1 = stats.find((s) => s.playerKey === 'user:p1')!
  it('sums the lines of the team side', () => {
    expect(p1.games).toBe(3)
    expect(p1.wins).toBe(2)
    expect(p1.kills).toBe(16)
    expect(p1.deaths).toBe(15)
    expect(p1.kda).toBe(kdaOf(16, 15, 15))
    expect(p1.winRate).toBe(67)
    expect(p1.role).toBe('TOP')
  })
  it('scores each game against the same result and averages', () => {
    expect(p1.scoredGames).toBe(3)
    expect(p1.avgScore).not.toBeNull()
  })
  it('knows the main champion and the one played best', () => {
    expect(p1.mainChampion).toBe('Ahri')
    expect(p1.bestChampion).toBe('Ahri')
    expect(p1.bestMatch).toMatchObject({ opponent: 'Kryptos', champion: 'Ahri', kills: 10 })
  })
  it('keeps a player with no readable game at zero', () => {
    const p6 = stats.find((s) => s.playerKey === 'user:p6')!
    expect(p6).toMatchObject({ games: 0, avgScore: null, mainChampion: null, bestMatch: null, winRate: null })
  })
  it('skips a game the roster is not in', () => {
    const g = game('4', true, {})
    for (const p of g.info.participants) p.puuid = `x-${p.puuid}`
    expect(buildPlayerStats([{ matchJson: g }], roster({}, 1)).every((s) => s.games === 0)).toBe(true)
  })
})

describe('MVP', () => {
  const s = (key: string, avgScore: number | null, kda: number, played = 10, total = 10, userId: string | null = key): PlayerTournamentStats => ({
    playerKey: key, userId, displayName: key, gamesPlayed: played, gamesTotal: total, games: played, wins: 0, kills: 0, deaths: 0, assists: 0,
    kda, winRate: 50, avgScore, scoredGames: played, mainChampion: 'Ahri', bestChampion: 'Ahri', role: 'MID', bestMatch: null,
  })
  it('needs 60 % of the games, a score and an account', () => {
    expect(mvpEligible(s('a', 60, 3, 6, 10))).toBe(true)
    expect(mvpEligible(s('a', 60, 3, 5, 10))).toBe(false)
    expect(mvpEligible(s('a', 60, 3, 3, 5))).toBe(true)
    expect(mvpEligible(s('a', null, 3))).toBe(false)
    expect(mvpEligible(s('a', 60, 3, 10, 10, null))).toBe(false)
  })
  it('takes the best average, the best KDA on a tie', () => {
    expect(pickMvp([s('a', 55, 3), s('b', 61, 2), s('c', 70, 5, 4, 10)])?.playerKey).toBe('b')
    expect(pickMvp([s('a', 61, 3), s('b', 61, 4)])?.playerKey).toBe('b')
    expect(mvpRanking([s('a', 61, 3, 8), s('b', 61, 3, 9)]).map((x) => x.playerKey)).toEqual(['b', 'a'])
    expect(pickMvp([s('c', 70, 5, 4, 10)])).toBeNull()
  })
  it('builds the payload: the manager may change the MVP, every member who played gets a card', () => {
    const stats = [s('u1', 55, 3), s('u2', 61, 2), s('g', 80, 9, 10, 10, null), s('u3', 40, 1, 0, 10)]
    const auto = buildAwardPayload(stats, 'u2')
    expect(auto).toMatchObject({ mvpUserId: 'u2', autoMvpUserId: 'u2', mvpChampion: 'Ahri' })
    expect(auto.players.map((p) => p.userId)).toEqual(['u1', 'u2'])
    // Cyber TC1 / TC2: no combination, frame or draw in what the client sends.
    expect(Object.keys(auto).sort()).toEqual(['autoMvpUserId', 'mvpChampion', 'mvpUserId', 'players'])
    for (const p of auto.players) expect(Object.keys(p).sort()).toEqual(['stats', 'userId'])
    const changed = buildAwardPayload(stats, 'u1')
    expect(changed).toMatchObject({ mvpUserId: 'u1', autoMvpUserId: 'u2' })
    expect(buildAwardPayload(stats, null)).toMatchObject({ mvpUserId: null, mvpChampion: null })
  })
})

describe('stored cards', () => {
  const base = { id: 'c1', user_id: U, tournament_name: 'Ligue Nova', finished_on: '2026-12-16', color: '#4DA3FF', seed: 's' }
  it('reads each tier and refuses broken rows', () => {
    expect(parseCard({ ...base, tier: 'participant', frame: 2 })).toMatchObject({ tier: 'participant', frame: 2, combo: null, edition: null })
    const combo = comboCandidates('s')[0]
    expect(parseCard({ ...base, tier: 'mvp', combo, edition: 'invaincu', series: 2 })).toMatchObject({ tier: 'mvp', combo, edition: 'invaincu', series: 2 })
    expect(parseCard({ ...base, tier: 'mvp', combo: { cadre: 'Z' } })).toBeNull()
    expect(parseCard({ ...base, tier: 'staff', rarity: 'mythique', staff_role: 'owner', draw_no: 9950 })).toMatchObject({ rarity: 'mythique', drawNo: 9950 })
    expect(parseCard({ ...base, tier: 'staff', rarity: 'legendary', staff_role: 'owner' })).toBeNull()
    expect(parseCard({ ...base, tier: 'other' })).toBeNull()
    expect(parseCard({ ...base, tier: 'participant', color: 'red' })?.color).toBe('#E5A93C')
  })
  it('sorts the palmarès: mythique, MVP, épique, rare, commune, participants, newest first', () => {
    const c = (id: string, tier: 'participant' | 'mvp' | 'staff', rarity: any, finishedOn = '2026-12-01') => ({ id, tier, rarity, finishedOn })
    const sorted = sortTournamentCards([c('p', 'participant', null), c('r', 'staff', 'rare'), c('m', 'mvp', null), c('y', 'staff', 'mythique'),
      c('e', 'staff', 'epique'), c('co', 'staff', 'commune'), c('m2', 'mvp', null, '2026-12-10')])
    expect(sorted.map((x) => x.id)).toEqual(['y', 'm2', 'm', 'e', 'r', 'co', 'p'])
  })
  it('reveals my own unseen card only, never with reduced motion', () => {
    expect(needsReveal({ userId: U, seenAt: null }, U, false)).toBe(true)
    expect(needsReveal({ userId: U, seenAt: '2026-12-07' }, U, false)).toBe(false)
    expect(needsReveal({ userId: U, seenAt: null }, 'other', false)).toBe(false)
    expect(needsReveal({ userId: U, seenAt: null }, U, true)).toBe(false)
  })
})
