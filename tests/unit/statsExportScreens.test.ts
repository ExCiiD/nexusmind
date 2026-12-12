import { describe, expect, it } from 'vitest'
import { buildCompareSource, buildEvalSource, buildSheetSource, buildDraftStatsSource, buildFollowupSource, buildMatchSource, buildProfileSource, buildTeamSessionsSource, buildWeeklyReportSource } from '../../src/lib/statsExport/sources/screens'
import { assertSafeColumns } from '../../src/lib/statsExport/rules'
import { datasetCsv } from '../../src/lib/statsExport/data'
import type { ExportSource } from '../../src/lib/statsExport/types'
import type { DetailedGameStats } from '../../src/lib/ipc'
import type { TeamWeeklyReport } from '../../src/lib/report'
import type { DraftStats } from '../../src/lib/draftStatsCore'

const tr = (k: string, o?: Record<string, unknown>) => (o && 'count' in o ? `${k}:${o.count}` : k)
const safe = (s: ExportSource) => { for (const d of s.datasets) { assertSafeColumns(d.columns.map((c) => c.key)); expect(() => datasetCsv(s, d, 'fr')).not.toThrow() } }

describe('statsExport screen sources', () => {
  it('profile: counters as rows and a card', () => {
    const s = buildProfileSource({ games: 184, reviews: 57, sessions: 30, recordings: 12, clips: 34, bookmarks: 0, mistakes: 25, externalReviews: 5, assessments: 3, xp: 4200, streakDays: 64, memberSince: '2026-09-01' }, 'ExCiiD', tr, 'fr')
    expect(s.datasets[0].rows.find((r) => r.measure === 'statsExport.profile.games')?.value).toBe(184)
    expect(s.cards[0].hero?.value).toBe('184')
    safe(s)
  })
  it('match: measures flattened, the lane opponent compared, no Riot ID', () => {
    const d = {
      laning: { gold15: 5400, csDiff15: 12, firstBloodParticipation: true }, economy: { goldPerMin: 410, csPerMin: '7.2', teamGoldPercent: 21 }, combat: { killParticipation: 64, damagePerMin: 720 },
      objectives: {}, vision: { wardsPlaced: 11 }, behavioral: {},
      meta: { champion: 'LeeSin', role: 'JUNGLE', win: true, kills: 6, deaths: 2, assists: 9, cs: 180, visionScore: 30, duration: 1800, gameEndAt: Date.UTC(2026, 11, 12), matchId: 'EUW1_1', opponentChampion: 'Vi', accountName: 'Me#EUW' },
      opponent: { champion: 'Vi', kills: 2, deaths: 6, assists: 3, cs: 150, csPerMin: 5, goldPerMin: 350, damagePerMin: 500, visionScore: 20, killParticipation: 40 },
    } as unknown as DetailedGameStats
    const s = buildMatchSource(d, 'ExCiiD', tr, 'fr', (k) => k)
    const rows = s.datasets[0].rows
    expect(rows.find((r) => r.key === 'laning.csDiff15')?.value).toBe(12)
    expect(rows.find((r) => r.key === 'laning.firstBloodParticipation')?.value).toBe(1)
    expect(rows.find((r) => r.key === 'economy.csPerMin')?.value).toBe(7.2)
    expect(s.datasets[1].rows.find((r) => r.measure === 'statsExport.col.kills')).toMatchObject({ me: 6, opponent: 2, diff: 4 })
    expect(JSON.stringify(s)).not.toContain('EUW1_1')
    expect(JSON.stringify(s)).not.toContain('Me#EUW')
    safe(s)
  })
  it('weekly report: players, mistakes, recurring', () => {
    const r: TeamWeeklyReport = { groupId: 'g', weekStart: '2026-12-07', weekEnd: '2026-12-14', totalGames: 25, avgWinrate: 52, players: [
      { playerId: 'a', displayName: 'Kaito', gamesPlayed: 14, winrate: 57, reviewsDone: 9, reviewsPending: 5, mistakeTrends: [{ label: 'Overstay', thisWeek: 5, lastWeek: 7, direction: 'down' }], objectivesAssigned: 2, objectivesCompleted: 1, experimentVerdicts: [] },
      { playerId: 'b', displayName: 'Vexa', gamesPlayed: 11, winrate: 45, reviewsDone: 6, reviewsPending: 5, mistakeTrends: [], objectivesAssigned: 1, objectivesCompleted: 0, experimentVerdicts: [] },
    ], recurringMistakes: [{ label: 'Overstay', count: 9, previousCount: 9, players: 2 }] }
    const s = buildWeeklyReportSource(r, 'Ascend Esport', '07/12 – 14/12', 'Hebdomadaire', tr, 'fr')
    expect(s.datasets.map((d) => d.id)).toEqual(['players', 'mistakes', 'recurring'])
    expect(s.datasets[0].rows[0]).toMatchObject({ player: 'Kaito', mainMistake: 'Overstay', mistakeNow: 5, mistakeBefore: 7 })
    expect(s.kpis[2].value).toBe('15/25')
    safe(s)
  })
  it('draft stats: played games only, percentages from 0-1 rates', () => {
    const cell = (games: number, wins: number) => ({ games, decided: games, wins, winRate: wins / games, level: 'ok' as const })
    const st = {
      games: 10, decided: 10, rosterUnknown: 0, flexExcluded: 0, global: cell(10, 6),
      bansAgainstUs: { basis: 10, rows: [{ champion: 'Ahri', count: 4, rate: { n: 4, of: 10, pct: 0.4 } }] }, banRateOfOurPicks: [], bansBySide: {} as never,
      hurtfulPicks: { table: [{ champion: 'Vi', games: 5, cell: cell(5, 1), delta: -0.4 }], fold: [] }, mostPickedAgainst: { basis: 10, rows: [] },
      bySide: { blue: cell(6, 4), red: cell(4, 2) }, ourMostPlayed: { basis: 10, rows: [{ champion: 'LeeSin', games: 5, rate: { n: 5, of: 10, pct: 0.5 }, cell: cell(5, 3) }] },
      ourMostBanned: { basis: 10, rows: [] }, theirPicksByLane: {} as never,
    } as unknown as DraftStats
    const s = buildDraftStatsSource(st, 'Ascend Esport', [], '30 j', tr, 'fr', (k) => k)
    expect(s.screen).toBe('draftStats')
    expect(s.datasets.find((d) => d.id === 'ourPicks')!.rows[0]).toMatchObject({ champion: 'LeeSin', pickRate: 50, winRate: 60 })
    expect(s.datasets.find((d) => d.id === 'hurtful')!.rows[0].delta).toBeCloseTo(-40)
    expect(s.kpis[0].value).toBe('60 %')
    safe(s)
  })
  it('follow-up: one row per KPI and week, the direction respected in the delta', () => {
    const s = buildFollowupSource([
      { key: 'deathsPerGame', label: 'Morts / partie', format: 'num', decimals: 1, better: 'down', target: 4, weekly: [6, 5.5, null, 5, 4.6, 4.2] },
      { key: 'winRate', label: 'Winrate', format: 'pct', decimals: 0, better: 'up', target: 55, weekly: [45, 48, 50, 51, 53, 55] },
    ], [{ title: 'Moins mourir avant 15', status: 'active', dueDate: '2026-12-20', kpiLabel: 'Morts / partie', createdAt: '2026-11-20', staleDays: null }], 'Ascend Esport', ['2 nov.', '9 nov.', '16 nov.', '23 nov.', '30 nov.', '7 déc.'], tr, 'fr')
    expect(s.datasets[0].rows).toHaveLength(12)
    expect(s.kpis[0]).toMatchObject({ value: '4,2', delta: { up: true } })
    expect(s.cards.some((c) => c.bars)).toBe(true)
    safe(s)
  })
  it('team sessions: opponent column flagged for the public card', () => {
    const s = buildTeamSessionsSource([{ title: 'Scrim vs Kryptos', kind: 'Scrim', opponent: 'Kryptos', startsAt: '2026-12-10T19:00:00Z', games: 3, wins: 2, losses: 1, playedSec: 5400, objectivesHeld: 2, objectivesTotal: 3, review: 'faite' }],
      { sessions: 1, games: 3, wins: 2, losses: 1, winRate: 66.7, objectivesHeld: 2, objectivesTotal: 3, reviewed: 1 }, 'Ascend Esport', [], '30 j', tr, 'fr')
    expect(s.datasets[0].columns.find((c) => c.key === 'opponent')?.opponent).toBe(true)
    expect(s.cards[0].hero?.value).toBe('67 %')
    safe(s)
  })
  it('compare: stats for everyone, the grid in the data only, never in the card', () => {
    const s = buildCompareSource({ roleLabel: 'Mid', windowLabel: '5 déc. → 12 déc.', players: [{ name: 'Nyra', kind: 'Titulaire' }, { name: 'Saphir', kind: 'Essai' }],
      stats: [{ key: 'wr', label: 'WR', format: 'pct', values: [55, 48] }, { key: 'kda', label: 'KDA', format: 'dec1', values: [4.2, 3.1] }],
      grid: [{ label: 'Global', level: 'overall', values: [null, 3.4] }, { label: 'Communication', level: 'family', values: [null, 2.8] }] }, 'Ascend Esport', tr, 'fr')
    expect(s.datasets.map((d) => d.id)).toEqual(['stats', 'statsLong', 'grid'])
    expect(s.datasets[1].rows).toHaveLength(4)
    expect(JSON.stringify(s.cards)).not.toContain('3,4')
    expect(s.cards[0].table!.rows[0].best).toEqual([0, 1])
    safe(s)
  })
  it('player sheet: played games only, partial sheets drop the missing figures', () => {
    const pt = (index: number, played: boolean, win: boolean | null) => ({ index, played, win, championKey: 'Azir', kda: 3, kills: 3, deaths: 2, assists: 3, cs: 200, csPerMin: 7, damagePerMin: 700, goldPerMin: 400, visionScore: 20, kpPct: 60, damagePct: 25, durationSec: 1800 })
    const s = buildSheetSource({ series: [pt(1, true, true), pt(2, false, null), pt(3, true, false)], line: { gamesPlayed: 2, winRate: 50, averages: { kda: 3, csPerMin: 7, damagePerMin: 700 }, shares: { kpPct: 60 } }, partial: true }, 'Saphir', 'Mid', 'Fiche d’essai', '…', 'trials', tr, 'fr', (k) => k)
    expect(s.datasets[0].rows).toHaveLength(2)
    expect(s.datasets[0].rows[0].damagePerMin).toBeNull()
    expect(s.cards[0].strip).toEqual([true, false])
    safe(s)
  })
  it('evaluation: a staff export has no card, the player\'s own has one', () => {
    const input = { playerName: 'Kaito', laneLabel: 'Top', current: [{ label: 'Global', level: 'overall' as const, value: 3.4 }, { label: 'Communication', level: 'family' as const, value: 2.9 }], rounds: [{ date: '2026-12-10T10:00:00Z', note: null, scores: [{ criterion: 'Shotcalling', score: 3, note: 'plus tôt' }] }], work: [{ label: 'Shotcalling', value: 2.5 }] }
    expect(buildEvalSource({ ...input, withCard: false }, tr, 'fr').cards).toHaveLength(0)
    const mine = buildEvalSource({ ...input, withCard: true }, tr, 'fr')
    expect(mine.cards).toHaveLength(1)
    expect(JSON.stringify(mine)).not.toContain('createdBy')
    safe(mine)
  })
})
