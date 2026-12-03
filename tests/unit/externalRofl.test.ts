/**
 * 03/12 · session sheets of outside games (.rofl): season rule, order, followed team, the sheet through the engine's
 * builders (no timeline), team objectives summed from the players, and the CSV / HTML exports (formulas and markup of
 * untrusted names neutralised).
 */
import { describe, it, expect } from 'vitest'
import {
  MAX_DROPPED_FILES, PDF_FOOTER, buildExternalSheet, buildOpponentSheet, csvCell, defaultOrder, droppedPathProblem, externalSheetCsv, externalSheetHtml, followedOf,
  isCurrentSeason, opponentOf, seasonMajor, sideOf,
  type ExternalGameData,
} from '../../electron/main/externalRoflCore'
import { teamObjectives, type RoflPlayer } from '../../electron/main/roflCore'

const NOW = new Date(2026, 11, 3).getTime()

function player(i: number, team: 100 | 200, name: string, win: boolean, extra: Record<string, number> = {}): RoflPlayer {
  const champs = ['Gwen', 'Pantheon', 'Taliyah', 'Aphelios', 'Milio', 'Kayle', 'Diana', 'Sion', 'Yasuo', 'Senna']
  return {
    puuid: `raw-${name}-puuid-000000000000`, riotIdGameName: name, riotIdTagline: 'PRO', championName: champs[i], teamId: team, win,
    teamPosition: '', individualPosition: '',
    stats: {
      kills: 3, deaths: 2, assists: 5, totalMinionsKilled: i % 5 === 4 ? 30 : 200, neutralMinionsKilled: i % 5 === 1 ? 150 : 5,
      goldEarned: 11_000, totalDamageDealtToChampions: 18_000, visionScore: 25, wardsPlaced: 10, wardsKilled: 3,
      summoner1Id: 4, summoner2Id: i % 5 === 1 ? 11 : i % 5 === 0 ? 12 : 14, item0: i % 5 === 4 ? 3870 : 1055,
      ...extra,
    },
  }
}
const teamA = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']
const teamB = ['Fox', 'Golf', 'Hotel', 'India', 'Juliet']
function game(id: string, position: number, aSide: 100 | 200, aWins: boolean): ExternalGameData {
  const players = [
    ...teamA.map((n, i) => player(i, aSide, n, aWins, i === 1 ? { dragonKills: 2, baronKills: 1 } : i === 0 ? { turretKills: 2 } : {})),
    ...teamB.map((n, i) => player(i + 5, aSide === 100 ? 200 : 100, n, !aWins, i === 1 ? { dragonKills: 1 } : {})),
  ]
  return { id, position, matchId: `EUW1_70000000${position}`, gameVersion: '16.23.735.1234', gameLengthMs: 1_800_000, fileDate: null, players, ourTeamId: aSide }
}

describe('rules', () => {
  it('current season only: 16.x in 2026', () => {
    expect(seasonMajor(NOW)).toBe(16)
    expect(isCurrentSeason('16.23.735.1234', NOW)).toBe(true)
    expect(isCurrentSeason('15.24.1.1', NOW)).toBe(false)
    expect(isCurrentSeason('garbage', NOW)).toBe(false)
  })

  it('default order: file dates, then match ids, then names', () => {
    const files = [
      { name: 'c.rofl', fileDate: 300, matchId: null }, { name: 'b.rofl', fileDate: 100, matchId: 'EUW1_9' },
      { name: 'a.rofl', fileDate: null, matchId: 'EUW1_5' }, { name: 'd.rofl', fileDate: null, matchId: 'EUW1_2' },
    ]
    expect(defaultOrder(files).map((f) => f.name)).toEqual(['b.rofl', 'c.rofl', 'd.rofl', 'a.rofl'])
  })

  it('followed team: chosen from a side of G1, then recognised by 3 of its players whatever the side', () => {
    const g1 = game('g1', 0, 100, true)
    const followed = followedOf(g1.players, 100)
    expect(followed).toEqual(['alpha#pro', 'bravo#pro', 'charlie#pro', 'delta#pro', 'echo#pro'])
    expect(sideOf(game('g2', 1, 200, false).players, followed)).toBe(200)
    expect(sideOf(game('g3', 2, 100, true).players, ['alpha#pro', 'zulu#pro'])).toBeNull()
  })

  it('team objectives: summed from the players of each side, no first flag', () => {
    const g = game('g1', 0, 100, true)
    expect(teamObjectives(g.players, 100)).toEqual({ champion: { kills: 15 }, dragon: { kills: 2 }, baron: { kills: 1 }, tower: { kills: 2 }, inhibitor: { kills: 0 } })
    expect(teamObjectives(g.players, 200).dragon.kills).toBe(1)
  })
})

describe('the sheet (engine builders, no timeline)', () => {
  const games = [game('g1', 0, 100, true), game('g2', 1, 200, false), game('g3', 2, 100, true)]
  const followed = followedOf(games[0].players, 100)
  const sheet = buildExternalSheet(games, followed)

  it('the followed players, three games each, with the sheet tiles', () => {
    expect(sheet.players.map((p) => p.displayName).sort()).toEqual(teamA)
    const alpha = sheet.players.find((p) => p.displayName === 'Alpha')!
    expect(alpha.gamesCounted).toBe(3)
    expect(alpha.total.base.averages.kda).toBeCloseTo(4, 5) // (3 + 5) / 2
    expect(alpha.total.base.averages.csPerMin).toBeCloseTo(205 / 30, 1)
  })

  it('the team block: objectives from the summed counters, sides, and no timeline blocks', () => {
    const t = sheet.team!
    expect(t.gamesCounted).toBe(3)
    expect(t.objectives.dragons).toEqual({ ours: 6, theirs: 3 })
    expect(t.objectives.baron).toEqual({ ours: 3, theirs: 0 })
    expect(t.bySide.blue).toEqual({ games: 2, wins: 2 })
    expect(t.bySide.red).toEqual({ games: 1, wins: 0 })
    expect(t.goldLead.avgAt15).toBeNull()
    expect(t.deaths).toBeNull()
  })
})

describe('exports', () => {
  it('csvCell: numbers with a decimal comma, quoting, and formulas neutralised', () => {
    expect(csvCell(3.14159)).toBe('3,14')
    expect(csvCell('a;b')).toBe('"a;b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    for (const f of ['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)']) expect(csvCell(f).replace(/^"/, '').startsWith("'")).toBe(true)
  })

  it('the CSV: BOM, one row per player and game, averages, objectives; a hostile name stays text', () => {
    const games = [game('g1', 0, 100, true)]
    games[0].players[5].riotIdGameName = '=cmd|calc'
    const sheet = buildExternalSheet(games, followedOf(games[0].players, 100))
    const csv = externalSheetCsv('LEC S3', games, sheet)
    expect(csv.startsWith('﻿')).toBe(true)
    expect(csv.split('\r\n').filter((l) => l.startsWith('G1;')).length).toBe(10)
    expect(csv).toContain("'=cmd|calc")
    expect(csv).not.toContain(';=cmd')
    expect(csv).toContain('Dragons;2;1')
  })

  it('the PDF page: every name escaped, no script, a strict CSP', () => {
    const games = [game('g1', 0, 100, true)]
    games[0].players[0].riotIdGameName = '<img src=x onerror=alert(1)>'
    const html = externalSheetHtml('<b>Série</b>', games, buildExternalSheet(games, ['<img src=x onerror=alert(1)>#pro', 'bravo#pro', 'charlie#pro']))
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;b&gt;Série&lt;/b&gt;')
    expect(html).not.toMatch(/<script/i)
    expect(html).toContain("default-src 'none'")
  })
})

describe('03/12 · Front lot 21: opponent sheet, PDF options, dropped paths', () => {
  const games = [game('g1', 0, 100, true), game('g2', 1, 200, false), game('g3', 2, 100, true)]
  const followed = followedOf(games[0].players, 100)
  const sheet = buildExternalSheet(games, followed)

  it('the opponent sheet: the other side of each game, through the same builders', () => {
    expect(opponentOf(games).sort()).toEqual(teamB.map((n) => `${n.toLowerCase()}#pro`).sort())
    const opp = buildOpponentSheet(games)
    expect(opp.players.map((p) => p.displayName).sort()).toEqual(teamB)
    expect(opp.team?.gamesCounted).toBe(3)
    expect(opp.team?.objectives.dragons).toEqual({ ours: 3, theirs: 6 })
    // A game whose followed side is unknown is left out.
    const partial = buildOpponentSheet([games[0], { ...games[1], ourTeamId: null }])
    expect(partial.team?.gamesCounted).toBe(1)
  })

  it('the PDF: page 2 and tables follow the options; black and white has no gold; names stay escaped', () => {
    const opp = buildOpponentSheet(games)
    const all = externalSheetHtml('Nexus Cup', games, sheet, opp, { followed: true, opponent: true, perGame: true, champions: true, colors: 'theme' }, Date.UTC(2026, 11, 3), followed)
    expect(all).toContain('Joueurs · équipe suivie')
    expect(all).toContain('Joueurs · adversaire')
    expect(all).toContain('Détail par partie')
    expect(all).toContain('#8a5f14')
    expect(all).toContain('Gwen')
    expect(all).toContain('importée le 03/12/2026')
    expect(all).toMatch(/Suivie<\/em> 2 – 1/)
    const lean = externalSheetHtml('Nexus Cup', games, sheet, opp, { followed: true, opponent: false, perGame: false, champions: false, colors: 'mono' })
    expect(lean).not.toContain('Joueurs · adversaire')
    expect(lean).not.toContain('Détail par partie')
    expect(lean).not.toContain('#8a5f14')
    expect(lean).not.toContain('<th>Champions</th>')
    const hostile = [game('g1', 0, 100, true)]
    hostile[0].players[7].riotIdGameName = '<img src=x onerror=alert(1)>'
    const h = externalSheetHtml('S', hostile, buildExternalSheet(hostile, followed), buildOpponentSheet(hostile))
    expect(h).not.toContain('<img')
    expect(h).not.toMatch(/<script/i)
    expect(h).toContain("default-src 'none'")
    expect(PDF_FOOTER).toContain('pageNumber')
    expect(PDF_FOOTER).not.toMatch(/<script/i)
  })

  it('a dropped path: a local absolute .rofl only', () => {
    for (const ok of ['C:\\Users\\me\\Documents\\League of Legends\\Replays\\EUW1-7000000001.rofl', 'D:/scrims/G1.ROFL']) expect(droppedPathProblem(ok, 'win32'), ok).toBeNull()
    for (const bad of ['\\\\server\\share\\g1.rofl', '//server/share/g1.rofl', '\\\\?\\C:\\x\\g1.rofl', '\\\\.\\pipe\\x.rofl', 'g1.rofl', 'C:g1.rofl',
      'C:\\replays\\..\\secret\\g1.rofl', 'C:\\a\\.\\g1.rofl', 'C:\\x\\g1.rofl\u0000.exe', 42, null, 'C:\\' + 'a'.repeat(1100) + '.rofl']) {
      expect(droppedPathProblem(bad, 'win32'), String(bad)).toBe('invalid')
    }
    // Cyber DP1: an NTFS alternate data stream.
    expect(droppedPathProblem('C:\\x\\notes.txt:hidden.rofl', 'win32')).toBe('invalid')
    expect(droppedPathProblem('C:\\x\\notes.txt', 'win32')).toBe('not-a-replay')
    expect(droppedPathProblem('C:\\x\\g1.rofl.lnk', 'win32')).toBe('not-a-replay')
    expect(MAX_DROPPED_FILES).toBe(7)
  })
})
