/**
 * « Conversion fight » (DECISIONS 03/12): after a won fight, the enemy jungle camps and the plates the team took
 * (Engine: FightItem.enemyCampsTaken / platesTaken, docs/moteur/RAPPORT_03-12_fiches_session.md § 7). Null = the source
 * has no such events (custom game read by the LoL client): the sheet shows « — », never 0.
 */
import type { FightItem } from '@/lib/teamCollectiveStatsCore'

export interface ConversionExtras { enemyCamps: number | null; plates: number | null }

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function convExtras(item: Pick<FightItem, 'enemyCampsTaken' | 'platesTaken'>): ConversionExtras {
  return { enemyCamps: num(item.enemyCampsTaken), plates: num(item.platesTaken) }
}
