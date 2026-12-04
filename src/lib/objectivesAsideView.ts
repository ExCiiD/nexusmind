/**
 * Stats collectives › Objectifs, right column (CollectiveObjectivesAside): what it shows, read from the session sheets' team
 * figures. Pure, so the shapes it must survive are tested (tests/unit/objectivesAsideView.test.ts).
 *
 * beta.36 crash: the page opens on the stats cached by an older app, whose sheets have no crossmap halves (before14 /
 * after14), no prioSide / prioMid, no wardsKnownItems. Every missing figure reads as « — » or 0 here, never a throw.
 */
import type { SheetTeamFigures } from './collectiveStatsCore'
import type { SetupKind } from './teamCollectiveStatsCore'

export interface PrepRow { kind: SetupKind; taken: number; total: number; prioPct: number | null; wards: number | null }
export interface CrossSplit { traded: number; justified: number; noTrade: number }
export interface ObjectivesAsideFigures {
  prep: PrepRow[]
  /** Null: the sheets carry no crossmap. */
  cross: CrossSplit | null
  given: number
  topExcuse: string | null
  lost: Array<{ kind: SetupKind; lost: number }>
}

const KINDS: ReadonlySet<string> = new Set<SetupKind>(['dragon', 'elder', 'grubs', 'herald', 'baron'])
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
type Half = { traded?: number; justified?: number; noTrade?: number } | null | undefined
type Tally = { ours?: number; even?: number; theirs?: number } | null | undefined

export function objectivesAsideFigures(team: SheetTeamFigures | null | undefined): ObjectivesAsideFigures {
  const byKind = (Array.isArray(team?.setup?.byKind) ? team!.setup!.byKind : []).filter((k) => k && KINDS.has(k.kind))
  const prep = byKind.map((k): PrepRow => {
    const side = k.prioSide as Tally
    const read = num(side?.ours) + num(side?.even) + num(side?.theirs)
    return {
      kind: k.kind,
      taken: num(k.taken),
      total: num(k.taken) + num(k.lost) + num(k.contested),
      prioPct: read > 0 ? Math.round((num(side?.ours) / read) * 100) : null,
      wards: typeof k.avgWardsTaken === 'number' && Number.isFinite(k.avgWardsTaken) ? k.avgWardsTaken : null,
    }
  })
  const cm = team?.rules?.crossmap
  const b = cm?.before14 as Half, a = cm?.after14 as Half
  const cross = cm ? {
    traded: num(b?.traded) + num(a?.traded),
    justified: num(b?.justified) + num(a?.justified),
    noTrade: num(b?.noTrade) + num(a?.noTrade),
  } : null
  const given = cross ? cross.traded + cross.justified + cross.noTrade : 0
  const excuses = cm?.justifiedBy && typeof cm.justifiedBy === 'object' ? Object.entries(cm.justifiedBy as Record<string, unknown>) : []
  const topExcuse = excuses.map(([r, n]) => [r, num(n)] as const).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1])[0]?.[0] ?? null
  const lost = byKind.map((k) => ({ kind: k.kind, lost: num(k.lost) })).filter((k) => k.lost > 0).sort((x, y) => y.lost - x.lost)
  return { prep, cross, given, topExcuse, lost }
}
