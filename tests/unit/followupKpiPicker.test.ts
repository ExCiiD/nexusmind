/**
 * 10/12 « Ajouter un KPI suivi »: every team KPI has a category and a unit, the series give each one's current value
 * before it is followed, a target is suggested in its unit, and « Efficacité baron / elder » read the same window as
 * Objectifs › « Gold après un objectif majeur ».
 */
import { describe, it, expect } from 'vitest'
import { currentOf, kpiWeekSeries, suggestTarget, trendOf, type KpiSeriesInputs } from '../../src/lib/followupKpiSeriesCore'
import { FOLLOWUP_KPI_CATALOG, FOLLOWUP_KPI_CATEGORIES } from '../../src/lib/teamFollowup'
import type { DatedMatch } from '../../src/lib/collectiveStatsCore'
import type { TeamGameTimeline } from '../../src/lib/analyst'
import { AFTER_MIN } from '../../src/lib/teamRecapCore'

const NOW = new Date(2026, 11, 10, 12).getTime()
const members = ['p1', 'p2', 'p3', 'p4', 'p5'].map((puuid, i) => ({ id: `m${i}`, displayName: puuid, ign: puuid, role: '', puuid }))

function game(daysAgo: number, win: boolean, events: TeamGameTimeline['events'], perMinute = 1000): DatedMatch {
  const participants = [
    ...members.map((m) => ({ puuid: m.puuid, teamId: 100, win, teamPosition: 'MIDDLE', kills: 2, deaths: 1, assists: 3, goldEarned: 10_000, wardsPlaced: 10, wardsKilled: 2 })),
    ...[6, 7, 8, 9, 10].map((n) => ({ puuid: `x${n}`, teamId: 200, win: !win, kills: 1, deaths: 2, assists: 1 })),
  ]
  const summary: TeamGameTimeline = {
    version: 1, gameId: `g${daysAgo}`, matchId: `EUW1_${daysAgo}`, playedAt: new Date(NOW - daysAgo * 86_400_000).toISOString(), durationSec: 1800,
    source: 'flex', side: 'blue', win, opponentName: null, patch: '', grubsAvailable: 3, events, goldDiffByMinute: Array.from({ length: 31 }, (_, m) => m * 100),
    players: { players: members.map((_, i) => ({ pid: i + 1, teamId: 100 as const, xp: [], gold: Array.from({ length: 31 }, (_, m) => m * perMinute / 5) })), kills: [] },
  }
  return { durationSec: 1800, participants, playedAt: NOW - daysAgo * 86_400_000, source: 'flex', matchId: `EUW1_${daysAgo}`, raw: { key: `EUW1_${daysAgo}`, matchJson: null, summary, ourTeamId: 100, sessionId: null, unplanned: false } }
}

describe('catalogue', () => {
  it('every team KPI has a category and a unit; Efficacité baron / elder are gold', () => {
    for (const d of FOLLOWUP_KPI_CATALOG.filter((x) => x.scope === 'team')) {
      expect(FOLLOWUP_KPI_CATEGORIES).toContain(d.category)
      expect(d.unit).toBeTruthy()
    }
    expect(FOLLOWUP_KPI_CATALOG.find((d) => d.key === 'recap.baronEfficiency')).toMatchObject({ unit: 'gold', category: 'gold' })
    expect(FOLLOWUP_KPI_CATALOG.find((d) => d.key === 'recap.elderEfficiency')).toMatchObject({ unit: 'gold', category: 'gold' })
    // No key twice (the picker lists by key).
    const keys = FOLLOWUP_KPI_CATALOG.map((d) => d.key)
    expect(new Set(keys).size).toBe(keys.length)
  })
})

describe('series: the catalogue values before a KPI is followed', () => {
  const inputs: KpiSeriesInputs = {
    members, minTogether: 3, sessions: null,
    matches: [game(1, true, [{ kind: 'baron', atSec: 1210, ours: true }, { kind: 'dragon', atSec: 400, ours: true }]), game(2, false, [{ kind: 'dragon', atSec: 400, ours: false }])],
  }
  it('gives every team KPI a weekly series; Efficacité baron = gold gained in the AFTER_MIN minutes after it', () => {
    const s = kpiWeekSeries(inputs, [], { now: NOW, weeks: 2, myUserId: null })
    const last = (k: string) => s.catalog![k][s.catalog![k].length - 1]
    // Our team gold grows 1000 a minute (5 players × 200): the window adds AFTER_MIN × 1000.
    expect(last('recap.baronEfficiency')).toBe(AFTER_MIN * 1000)
    expect(last('recap.elderEfficiency')).toBeNull()
    expect(last('recap.dragonShare')).toBe(50)
    expect(last('recap.wrFirstDragon')).toBe(100)
    expect(last('winRate')).toBe(50)
    expect(last('wardsPlaced')).toBe(50)
  })
  it('the shared filters pick the games (an unchecked player under « min du roster »)', () => {
    const s = kpiWeekSeries({ ...inputs, filters: { minTogether: 5, excluded: ['m0'] } }, [], { now: NOW, weeks: 2, myUserId: null })
    expect(s.catalog!.winRate.every((v) => v == null)).toBe(true)
  })
})

describe('current value, trend and suggested target', () => {
  it('current = mean of the last 3 weeks with a value; trend = last − first', () => {
    expect(currentOf([null, 40, 50, null, 60])).toBe(50)
    expect(currentOf([null, null])).toBeNull()
    expect(trendOf([null, 40, 55])).toBe(15)
    expect(trendOf([40])).toBeNull()
  })
  it('suggests a target in the KPI unit', () => {
    expect(suggestTarget({ format: 'pct', decimals: 0, better: 'up', unit: 'pct' }, 52.4)).toBe(57)
    expect(suggestTarget({ format: 'pct', decimals: 0, better: 'up', unit: 'pct' }, 98)).toBe(100)
    expect(suggestTarget({ format: 'signed', decimals: 0, better: 'up', unit: 'gold' }, -300)).toBe(-150)
    expect(suggestTarget({ format: 'num', decimals: 0, better: 'up', unit: 'gold' }, 2950)).toBe(3250)
    expect(suggestTarget({ format: 'num', decimals: 1, better: 'down', unit: 'perGame' }, 4)).toBe(3.6)
    expect(suggestTarget({ format: 'num', decimals: 1, better: 'up', unit: 'perGame' }, 0.4)).toBe(0.5)
    expect(suggestTarget({ format: 'num', decimals: 1, better: 'up', unit: 'perGame' }, null)).toBeNull()
  })
})
