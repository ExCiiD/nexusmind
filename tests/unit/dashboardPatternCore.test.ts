import { describe, expect, it } from 'vitest'
import { biggestProgress, topMistake } from '@/lib/dashboardPatternCore'
import { buildFundamentalsRadar } from '@/lib/fundamentalsRadarCore'

const occ = (slug: string, game: string) => ({ tag: { id: slug, slug, label: slug.toUpperCase(), category: 'x' }, game: { id: game } }) as never

describe('Pattern et progression', () => {
  it('names the tag seen most often in the last games only', () => {
    const last = new Set(['g1', 'g2', 'g3'])
    const top = topMistake([occ('overstay', 'g1'), occ('overstay', 'g2'), occ('caught-out', 'g1'), occ('caught-out', 'old'), occ('caught-out', 'old2')], last)
    expect(top).toEqual({ slug: 'overstay', label: 'OVERSTAY', count: 2, games: 2 })
    expect(topMistake([occ('overstay', 'old')], last)).toBeNull()
  })

  it("picks the Empreinte axis that rose the most, from the Empreinte's own comparison", () => {
    const avg = (csPerMin: number, kp: number) => ({
      meta: { avgKills: 5, avgDeaths: 4, avgAssists: 6 }, economy: { csPerMin, goldPerMin: 400 },
      combat: { damagePerMin: 600, killParticipation: kp }, laning: { firstBloodRate: 20, cs15: 100, xp15: 6500, gold15: 5000 },
    })
    // CS/m 6 → 7.5 (+25 on its 3-9 scale), KP 50 → 55 (+5): CS/m is the biggest progress.
    const best = biggestProgress(buildFundamentalsRadar(avg(7.5, 55), avg(6, 50)))
    expect(best).toMatchObject({ key: 'csm', gain: 25 })
    // Nothing rose: no line.
    expect(biggestProgress(buildFundamentalsRadar(avg(6, 50), avg(6, 50)))).toBeNull()
  })
})
