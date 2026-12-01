/**
 * Calibration "before" runs (02/12, RAPPORT_02-12_precision_positions.md): puts the old straight-line positions back on a
 * ledger track, every one of them trusted (confidence radius 0), as the engine read them before positionTrack.ts.
 */
import type { LedgerTrack } from '../../src/lib/microReview/ledgerCore'

export function useOldPositions(tr: LedgerTrack): LedgerTrack {
  tr.posAt = tr.posLinearAt
  tr.posInfoAt = (id, ms) => {
    const pos = tr.posLinearAt(id, ms)
    return pos ? { pos, radius: 0, bound: 0, kind: tr.deadAt(id, ms) ? 'dead' : 'between', gapSec: 0 } : null
  }
  return tr
}

export const OLD = process.argv.includes('--old')
