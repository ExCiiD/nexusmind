/**
 * The moments of one game for the refonte v2 (docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md § 2-3, decisions
 * 29/11; contract docs/contracts/refonte-v2-data.md § Or): the player's mistakes with what they cost in gold, the good
 * moments « ! », the missed objective opportunities « ○ », and the team gold-lead curve. Pure: a Match-V5 + Timeline-V5
 * pair, the player's participant id and the severities of their mistakes (mistakeTiers.ts) in; no Riot request.
 */
import { BARON_PIT, DRAGON_PIT, dist, type TeamId } from './geometry'
import { buildLedgerTrack, killChains, type LedgerTrack } from './ledgerCore'
import { TIER_SPEC, SEVERITY_OF_TIER, deathCosts, fatalThreshold, goldLost, type MistakeSeverity, type TierMistake, type TierResult, type TierSpec } from './mistakeTiers'
import { objectiveRules, type ObjectiveRulesBlock, type RuleKind } from './objectiveRules'

export const MOMENTS_VERSION = 1

export const MOMENTS_SPEC = {
  /** A fight = kills less than this apart (same chains as the tiers' wake). */
  fightGapSec: 20,
  /** Good moment: the player is the killer of at least one kill of a fight netting ≥ goodShare × F(t) to their team (decision 3). */
  goodShare: 1,
  /** Free objective: at least `deadEnemies` enemies dead throughout `deadForSec`, none of us in the pit within `pitWithinSec`. */
  free: { deadEnemies: 2, deadForSec: 20, pitWithinSec: 40, pitRadius: 1500, stepSec: 5 },
  /** The clip starts this long before the moment (the video player seeks there). */
  clipLeadSec: 10,
  /** A recording offset beyond this is not trusted (same limit as the automatic bookmarks). */
  plausibleOffsetSec: 600,
} as const
type Widen<T> = T extends number ? number : T extends object ? { [K in keyof T]: Widen<T[K]> } : T
export type MomentsSpec = Widen<typeof MOMENTS_SPEC>

export type MomentKind = 'mistake' | 'good' | 'missed'
export type GoodSlug = 'fight-won'
export type MissedSlug = 'objective-free' | 'objective-no-trade'

export interface GameMoment {
  /** Stable within a game: the mistake id, `good:<sec>`, `missed:<kind>:<sec>`. */
  key: string
  tSec: number
  kind: MomentKind
  /** Mistakes only; null for good / missed. */
  severity: MistakeSeverity | null
  /** Signed: − what a mistake cost the team, + what a good moment brought it, 0 for a missed opportunity. */
  gold: number
  /** mistake: its tag; good: 'fight-won'; missed: 'objective-free' | 'objective-no-trade'. */
  tagSlug: string
  /** ×2 of the leader (mistakes only). */
  weight?: 1 | 2
  /** missed: the objective. */
  objective?: RuleKind
  /** good: kills of the player in the fight / kills of the team / deaths of the team. */
  fight?: { kills: number; teamKills: number; teamDeaths: number }
  /** The recording of the game, when there is one with a trusted offset. */
  recordingId: string | null
  /** Second of the VIDEO where the clip starts (moment − clipLeadSec, ≥ 0); null without a trusted recording. */
  clipSec: number | null
}

export interface GoldPoint { tSec: number; gap: number }

export interface GameMomentsBlock {
  v: number
  moments: GameMoment[]
  /** The 3 strongest in absolute gold, mistakes and good moments mixed (the banner), in time order. */
  top: string[]
  /** Team gold gap (us − them, gold only, no XP) at every minute frame plus the last instant of the game. */
  goldCurve: GoldPoint[]
  /** Gold lost to the player's own mistakes (a chain once; anodines count, missed opportunities never). */
  goldLost: number
  /** Gold brought by the good moments. */
  goldWon: number
}

export interface MomentMistake extends TierMistake { tier: TierResult | null }
export interface MomentRecording { id: string; startOffsetSec: number | null | undefined }

/** Gold gap curve: one point per minute frame, plus the game's end. */
export function goldCurveOf(tr: LedgerTrack, us: TeamId, gameDurationSec?: number): GoldPoint[] {
  const ids = tr.parts.map((p) => ({ id: p.participantId as number, sign: p.teamId === us ? 1 : -1 }))
  const gapAt = (i: number) => ids.reduce((s, x) => s + x.sign * tr.goldOf(i, x.id), 0)
  const out: GoldPoint[] = tr.frames.map((f, i) => ({ tSec: Math.round((f.timestamp ?? i * 60000) / 1000), gap: Math.round(gapAt(i)) }))
  const end = Math.round(gameDurationSec ?? 0)
  if (out.length && end > out[out.length - 1].tSec) out.push({ tSec: end, gap: out[out.length - 1].gap })
  return out
}

/** Height of the curve at `tSec`: linear between the two frames (the curve only exists at the minutes). */
export function goldAt(curve: GoldPoint[], tSec: number): number | null {
  if (!curve.length) return null
  if (tSec <= curve[0].tSec) return curve[0].gap
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1], b = curve[i]
    if (tSec <= b.tSec) return Math.round(a.gap + ((b.gap - a.gap) * (tSec - a.tSec)) / Math.max(1, b.tSec - a.tSec))
  }
  return curve[curve.length - 1].gap
}

/** Fights the player killed in that netted their team at least goodShare × F(t) (the victims' wake costs, both sides). */
export function goodMoments(tr: LedgerTrack, pid: number, costs: Map<any, number>, spec: MomentsSpec = MOMENTS_SPEC, tierSpec: TierSpec = TIER_SPEC): Array<{ tSec: number; gold: number; fight: NonNullable<GameMoment['fight']> }> {
  const us = tr.teamOf(pid)
  const out: Array<{ tSec: number; gold: number; fight: NonNullable<GameMoment['fight']> }> = []
  for (const ch of killChains(tr.kills, spec.fightGapSec * 1000)) {
    const mine = ch.filter((k) => k.killerId === pid).length
    if (!mine) continue
    let net = 0, teamKills = 0, teamDeaths = 0
    for (const k of ch) {
      const v = costs.get(k) ?? 0
      if (tr.teamOf(k.victimId) === us) { net -= v; teamDeaths++ } else { net += v; teamKills++ }
    }
    const tSec = Math.round(ch[0].timestamp / 1000)
    if (net > 0 && net >= spec.goodShare * fatalThreshold(tSec, tierSpec)) out.push({ tSec, gold: Math.round(net), fight: { kills: mine, teamKills, teamDeaths } })
  }
  return out
}

const pitOf = (kind: RuleKind) => (kind === 'dragon' || kind === 'elder' ? DRAGON_PIT : BARON_PIT)

/**
 * Missed objective opportunities, the only ones the data proves (decision 4): an enemy objective conceded with no
 * cross-map (`no-trade`), and an objective up while at least two enemies stayed dead 20 s with none of us in its pit
 * within 40 s. One per objective; the player must be alive at that moment.
 */
export function missedOpportunities(tr: LedgerTrack, pid: number, rules: ObjectiveRulesBlock | null, spec: MomentsSpec = MOMENTS_SPEC): Array<{ tSec: number; slug: MissedSlug; objective: RuleKind }> {
  if (!rules) return []
  const us = tr.teamOf(pid)
  const ours = tr.parts.filter((p) => p.teamId === us).map((p) => p.participantId as number)
  const theirs = tr.parts.filter((p) => p.teamId !== us).map((p) => p.participantId as number)
  const F = spec.free
  const out: Array<{ tSec: number; slug: MissedSlug; objective: RuleKind }> = []
  for (const o of rules.objectives) {
    if (o.blocked === 'garbage') continue
    if (!o.ours && o.crossmap?.verdict === 'no-trade' && !tr.deadAt(pid, o.atSec * 1000)) {
      out.push({ tSec: Math.round(o.atSec), slug: 'objective-no-trade', objective: o.kind })
      continue
    }
    const pit = pitOf(o.kind)
    for (let t = Math.ceil(o.spawnSec); t + F.deadForSec < o.atSec; t += F.stepSec) {
      if (tr.deadAt(pid, t * 1000)) continue
      const dead = theirs.filter((id) => tr.deadAt(id, t * 1000) && tr.deadAt(id, (t + F.deadForSec) * 1000)).length
      if (dead < F.deadEnemies) continue
      let came = false
      for (let s = t; s <= t + F.pitWithinSec && !came; s += F.stepSec) {
        came = ours.some((id) => { const p = tr.posAt(id, s * 1000); return !tr.deadAt(id, s * 1000) && !!p && dist(p, pit) <= F.pitRadius })
      }
      if (o.ours && o.atSec <= t + F.pitWithinSec + 30) came = true
      if (!came) { out.push({ tSec: t, slug: 'objective-free', objective: o.kind }); break }
    }
  }
  return out.sort((a, b) => a.tSec - b.tSec)
}

/**
 * Every moment of the player's game. `mistakes` carry their severity (null = unknown: listed with severity null and 0 g).
 * Null when the pair cannot be read.
 */
export function gameMoments(match: any, timeline: any, pid: number, mistakes: MomentMistake[], opts: { recording?: MomentRecording | null; track?: LedgerTrack | null; spec?: MomentsSpec; tierSpec?: TierSpec } = {}): GameMomentsBlock | null {
  const tr = opts.track ?? buildLedgerTrack(match, timeline)
  if (!tr) return null
  const me = tr.parts.find((p) => p.participantId === pid)
  if (!me || (me.teamId !== 100 && me.teamId !== 200)) return null
  const us = me.teamId as TeamId
  const spec = opts.spec ?? MOMENTS_SPEC
  const tierSpec = opts.tierSpec ?? TIER_SPEC
  const rec = opts.recording
  const offset = rec && typeof rec.startOffsetSec === 'number' && Number.isFinite(rec.startOffsetSec) && Math.abs(rec.startOffsetSec) <= spec.plausibleOffsetSec ? rec.startOffsetSec : null
  const clip = (tSec: number) => (offset == null ? null : Math.max(0, Math.round(tSec - offset - spec.clipLeadSec)))
  const recordingId = offset == null ? null : rec!.id

  const moments: GameMoment[] = []
  for (const m of mistakes) {
    if (!m.autoDetected && m.tSec <= 0) continue
    moments.push({
      key: m.key, tSec: m.tSec, kind: 'mistake', severity: m.tier ? SEVERITY_OF_TIER[m.tier.tier] : null, gold: -(m.tier?.gold ?? 0),
      tagSlug: m.tagSlug, ...(m.tier?.weight === 2 ? { weight: 2 as const } : {}), recordingId, clipSec: clip(m.tSec),
    })
  }
  const costs = deathCosts(match, timeline, tr, tierSpec)
  for (const g of goodMoments(tr, pid, costs, spec, tierSpec)) {
    moments.push({ key: `good:${g.tSec}`, tSec: g.tSec, kind: 'good', severity: null, gold: g.gold, tagSlug: 'fight-won', fight: g.fight, recordingId, clipSec: clip(g.tSec) })
  }
  let rules: ObjectiveRulesBlock | null = null
  try { rules = objectiveRules(match, timeline, us, tr) } catch { rules = null }
  for (const x of missedOpportunities(tr, pid, rules, spec)) {
    moments.push({ key: `missed:${x.objective}:${x.tSec}`, tSec: x.tSec, kind: 'missed', severity: null, gold: 0, tagSlug: x.slug, objective: x.objective, recordingId, clipSec: clip(x.tSec) })
  }
  moments.sort((a, b) => a.tSec - b.tSec || a.key.localeCompare(b.key))
  // A chain's cause (late back / unused gold) shows its own line, but the banner keeps only the effect (one cost, once).
  const causes = new Set(mistakes.filter((m) => m.tier?.chainRole === 'cause').map((m) => m.key))
  const top = moments.filter((m) => m.kind !== 'missed' && m.gold !== 0 && !causes.has(m.key))
    .sort((a, b) => Math.abs(b.gold) - Math.abs(a.gold) || a.tSec - b.tSec).slice(0, 3)
    .sort((a, b) => a.tSec - b.tSec).map((m) => m.key)
  return {
    v: MOMENTS_VERSION, moments, top,
    goldCurve: goldCurveOf(tr, us, match?.info?.gameDuration),
    goldLost: goldLost(mistakes.map((m) => m.tier)),
    goldWon: moments.filter((m) => m.kind === 'good').reduce((s, m) => s + m.gold, 0),
  }
}
