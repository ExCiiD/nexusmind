import { describe, expect, it } from 'vitest'
import { friezeNudges } from '@/components/analyst/ObjectivesView'
import { sectorCategories } from '@/components/Charts/RadarSectors'
import { FOLLOWUP_KPI_CATALOG } from '@/lib/teamFollowup'

// Audit 10/12, lot « Stats collectives » (AUDIT_V2_PRE_RELEASE § Lot du 10/12).
describe('frieze markers that would overlap (MINEUR, 1024)', () => {
  it('leaves spaced events on the middle line', () => {
    expect(friezeNudges([{ atSec: 100 }, { atSec: 600 }, { atSec: 1200 }], 1800)).toEqual([0, 0, 0])
  })
  it('alternates close events above and below, in time order whatever the input order', () => {
    const dy = friezeNudges([{ atSec: 630 }, { atSec: 600 }, { atSec: 650 }, { atSec: 1500 }], 1800)
    // 600, 630, 650 are one run → −6, +6, −6 in time order; 1500 alone → 0.
    expect(dy).toEqual([6, -6, -6, 0])
  })
  it('uses the gap it is given (the track width at 1024)', () => {
    expect(friezeNudges([{ atSec: 600 }, { atSec: 660 }], 1800, 0.02)).toEqual([0, 0])
    expect(friezeNudges([{ atSec: 600 }, { atSec: 660 }], 1800, 0.05)).toEqual([-6, 6])
  })
})

describe('Empreinte radar legend (I-10.9)', () => {
  it('lists each category once, in drawing order', () => {
    expect(sectorCategories(['kp', 'kda', 'dmgm', 'eff', 'goldm', 'csm', 'gold15', 'cs15'])).toEqual(['combat', 'economy', 'laning'])
  })
})

describe('KPI picker (MINEUR)', () => {
  it('orders the gold leads by minute: 10, 15, 20, 25', () => {
    const order = FOLLOWUP_KPI_CATALOG.filter((k) => /goldLead\d+$/.test(k.key)).map((k) => k.labelSuffix)
    expect(order).toEqual(['10:00', '15:00', '20:00', '25:00'])
  })
})
