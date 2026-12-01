import { describe, expect, it } from 'vitest'
import {
  REFERENCE_PERCENTILES, percentileOf, pickReference, referenceMedian, referenceScore, type RankReferenceFile, type RankReferenceTable,
} from '../../src/lib/rankReferenceCore'
import { ReferenceBuilder, participantMetrics, quantile } from '../../src/lib/rankReferenceBuild'
import { currentReference } from '../../src/lib/rankReference'
import { RADAR_AXES, buildFundamentalsRadar } from '../../src/lib/fundamentalsRadarCore'

const roles = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
function match(i: number, opts: { queueId?: number; duration?: number; year?: number } = {}) {
  return {
    info: {
      queueId: opts.queueId ?? 420, gameDuration: opts.duration ?? 1800, gameVersion: '16.22.1', gameCreation: Date.UTC(opts.year ?? 2026, 5, 1),
      participants: Array.from({ length: 10 }, (_, k) => ({
        participantId: k + 1, teamId: k < 5 ? 100 : 200, teamPosition: roles[k % 5],
        kills: i % 10, deaths: 1 + (i % 5), assists: 5, totalMinionsKilled: 150 + i, neutralMinionsKilled: 10, goldEarned: 12000 + 10 * i,
        totalDamageDealtToChampions: 20000, visionScore: 30 + (k % 5), visionWardsBoughtInGame: 2, wardsKilled: 3, firstBloodKill: k === 0,
      })),
    },
  }
}

describe('metrics of a participant (same definitions as parseMatchStats)', () => {
  it('per-minute stats, KP, vision gap with the lane opponent; @15 only with a timeline', () => {
    const m = match(3)
    const x = participantMetrics(m, null, m.info.participants[0])
    expect(x.csm).toBeCloseTo(163 / 30)
    expect(x.goldm).toBeCloseTo(12030 / 30)
    expect(x.kda).toBe(8 / 4)
    expect(x.kp).toBeCloseTo(100 * 8 / 15)
    expect(x.vsdiff).toBe(0)
    expect(x.fb).toBe(1)
    expect(x.gold15).toBeUndefined()
  })
})

describe('building and reading a table', () => {
  const b = new ReferenceBuilder()
  for (let i = 0; i < 100; i++) b.addGame(match(i), null, 2026)
  it('keeps ranked solo games of the season of at least 15 min only', () => {
    expect(b.addGame(match(1, { queueId: 440 }), null, 2026)).toBe(false)
    expect(b.addGame(match(1, { duration: 800 }), null, 2026)).toBe(false)
    expect(b.addGame(match(1, { year: 2025 }), null, 2026)).toBe(false)
    expect(b.games).toBe(100)
  })
  const t = b.build('lobbies', 2026, '2026-11-29T00:00:00Z')
  it('stores the percentiles per role and metric, a rate metric as a mean', () => {
    expect(t).toMatchObject({ source: 'lobbies', labelKey: 'refonte.reference.lobbies', season: 2026, games: 100, patches: ['16.22'] })
    expect(t.roles.TOP!.csm!.q).toHaveLength(REFERENCE_PERCENTILES.length)
    expect(t.roles.TOP!.fb).toEqual({ n: 200, mean: 0.5 })
    expect(referenceMedian(t, 'TOP', 'fb')).toBe(0.5)
  })
  it('percentile of a value, linear between the points; deaths reversed; unknown role or metric: null', () => {
    const med = referenceMedian(t, 'TOP', 'goldm')!
    expect(percentileOf(med, t.roles.TOP!.goldm)).toBe(50)
    expect(percentileOf(0, t.roles.TOP!.goldm)).toBe(1)
    expect(percentileOf(1e9, t.roles.TOP!.goldm)).toBe(99)
    expect(referenceScore(t, 'TOP', 'deaths', 1)).toBeGreaterThan(90)
    expect(referenceScore(t, 'SUPPORT', 'goldm', med)).not.toBeNull()
    expect(referenceScore(t, 'NONE', 'goldm', med)).toBeNull()
    expect(referenceScore(t, 'TOP', 'fb', 1)).toBeNull()
    expect(percentileOf(null, t.roles.TOP!.goldm)).toBeNull()
  })
  it('the Emerald II sample wins over the lobbies; another season is ignored', () => {
    const file: RankReferenceFile = { v: 1, tables: [t, { ...t, source: 'emerald2' } as RankReferenceTable, { ...t, source: 'emerald2', season: 2025 } as RankReferenceTable] }
    expect(pickReference(file, 2026)!.source).toBe('emerald2')
    expect(pickReference({ v: 1, tables: [t] }, 2026)!.source).toBe('lobbies')
    expect(pickReference({ v: 1, tables: [t] }, 2027)).toBeNull()
  })
  it('the radar uses the percentile where the reference covers the axis, the fixed scale elsewhere', () => {
    const avg = { meta: { avgKills: 5, avgAssists: 5, avgDeaths: 2 }, economy: { csPerMin: 5.4, goldPerMin: referenceMedian(t, 'TOP', 'goldm') }, combat: { damagePerMin: 600, killParticipation: 50 }, laning: { firstBloodRate: 20 } }
    const pts = buildFundamentalsRadar(avg, null, RADAR_AXES, { table: t, role: 'TOP' })
    expect(pts.find((p) => p.key === 'goldm')).toMatchObject({ scale: 'percentile', recentScore: 50 })
    expect(pts.find((p) => p.key === 'fb')).toMatchObject({ scale: 'fixed', recentScore: 20 })
    expect(buildFundamentalsRadar(avg, null, RADAR_AXES)[0].scale).toBeUndefined()
  })
  it('quantile is linear between ranks', () => {
    expect(quantile([0, 10], 50)).toBe(5)
    expect(Number.isNaN(quantile([], 50))).toBe(true)
  })
})

describe('the table shipped in the app', () => {
  it('is the cache lobbies of 2026, labelled as a sample (02/12), every role covered', () => {
    const t = currentReference(new Date(Date.UTC(2026, 10, 29)))!
    expect(t.source).toBe('lobbies')
    expect(t.labelKey).toBe('refonte.reference.frozen') // 02/12: the developer's lobbies are a sample, not « ton niveau »
    for (const r of roles) expect((t.roles as any)[r].kda.n).toBeGreaterThan(1000)
    expect(t.patches.every((p) => p.startsWith('16.'))).toBe(true)
    expect(currentReference(new Date(Date.UTC(2027, 0, 2)))).toBeNull()
  })
})
