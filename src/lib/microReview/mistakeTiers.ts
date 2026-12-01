/**
 * Severity of the Mistake Lab, refonte v2 (docs/moteur/engine-reports/2026-11-29-refonte-v2-gold.md, decisions 29/11):
 * fatale / grave / moyenne / anodine, from the GOLD the mistake cost the team, against thresholds that follow the clock.
 * It replaces the 28/11 tiers (docs/moteur/engine-reports/2026-11-28-tiers-erreurs.md) and keeps their ids: `fatal` =
 * fatale, `critical` = grave, `medium` = moyenne, `trivial` = anodine (SEVERITY_OF_TIER gives the v2 words). The pending
 * « critique » rule (V1-V4, lane gap) is dropped: grave = team cost ≥ 0.45 F(t).
 *
 * The cost is counted event by event in the "wake" of the mistake (the bounty of a death, the farm lost while dead, what
 * the enemy takes meanwhile minus what we take back), and the minute curve is read only for the team snowball. Pure: a
 * Match-V5 + Timeline-V5 pair and the player's mistakes in, a tier, its gold and its reason out. No Riot request. Every
 * threshold lives in TIER_SPEC (calibrated by scripts/calibrate-tiers.ts and the 29/11 gold calibration).
 */
import { dist, inBaseBox, type Point, type TeamId } from './geometry'
import { leaderWeight, winconStints, type WeightReason } from './winCondition'
import { buildLedgerTrack, killChains, killGold, plateGold, type LedgerTrack } from './ledgerCore'
import { GARBAGE_HIGH, GARBAGE_LOW, OBJECTIVE_WEIGHT, objectiveGoldEq, objectiveKindOf, winProbAt, winProbabilityCurve } from './winProbability'
import { objectiveRules, type ObjectiveRulesBlock } from './objectiveRules'

/** 3 = refonte v2 gold severity (29/11); 4 = exact levels, gold at the time, anchored positions (02/12): every stored tier is recomputed. */
export const TIER_VERSION = 4

export type MistakeTier = 'fatal' | 'critical' | 'medium' | 'trivial'
/** The v2 words of a tier (DIRECTION.md « Système de design v2 » § V1). */
export type MistakeSeverity = 'fatale' | 'grave' | 'moyenne' | 'anodine'
export const SEVERITY_OF_TIER: Record<MistakeTier, MistakeSeverity> = { fatal: 'fatale', critical: 'grave', medium: 'moyenne', trivial: 'anodine' }
export const TIER_OF_SEVERITY: Record<MistakeSeverity, MistakeTier> = { fatale: 'fatal', grave: 'critical', moyenne: 'medium', anodine: 'trivial' }

/**
 * `team-gap`: the wake cost (every severity). `team-snowball`: three falling minutes of the team curve. `after-fatal`,
 * `precedes`, `garbage`: the rules kept from the 28/11 tiers. `lane-gap`, `lane-snowball`, `deficit`: 28/11 only, no
 * longer produced (kept so older payloads still type-check).
 */
export type TierReasonKind =
  | 'team-gap' | 'team-snowball' | 'lane-gap' | 'lane-snowball' | 'deficit' | 'after-fatal' | 'precedes' | 'garbage'
export interface TierReason {
  kind: TierReasonKind
  /** The amount in gold (team), or the gap lost over the snowball. */
  gold: number
  /** Length of the window the amount was counted over, in minutes (wake or snowball). */
  minutes?: number
  /** Snowball: the gap before and after. */
  fromGold?: number
  toGold?: number
  /** after-fatal: game second of the player's fatal mistake. */
  afterSec?: number
  /** precedes: game second of the mistake this one caused. */
  atSec?: number
  /** precedes: the tier taken from the effect. */
  chainTier?: 'fatal' | 'critical'
  /** What the immediate cost is made of (gold). */
  parts?: { bounty: number; farm: number; plates: number; towers: number; objectives: number; kills: number; retaliation: number }
}
export interface TierResult {
  tier: MistakeTier
  reason: TierReason | null
  /**
   * What the mistake cost the team, in gold (the wake cost, ≥ 0, rounded), whatever its severity: garbage time and
   * « after a fatal » change the severity, never the gold. Absent for a manual mistake with no date.
   */
  gold?: number
  /** late back / unused gold and the mistake they caused share a chain: counted once in the "fatales de la partie". */
  chainId?: string
  chainRole?: 'cause' | 'effect'
  /**
   * ×2 when the player was a win condition of their team at that moment (decision W2, 27/11; phase 3): detected mistakes
   * only, never a trivial one. Independent of the tier (the tier says what the mistake cost, the weight who made it).
   */
  weight?: 1 | 2
  weightReason?: WeightReason | null
}
export interface TierMistake { key: string; tagSlug: string; tSec: number; autoDetected: boolean }

// ── Spec ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const TIER_SPEC = {
  /** F(t) in gold, piecewise linear: 700 until 5:00, 1 600 at 25:00 (+45 g/min), 3 000 at 35:00 (+140 g/min), flat after. */
  fatal: { early: 700, earlyUntilSec: 300, mid: 1600, midAtSec: 1500, late: 3000, lateAtSec: 2100 },
  /** grave ≥ this share of F(t), moyenne ≥ that one; below = anodine (decision 29/11, report § 1.3). */
  graveShare: 0.45, mediumShare: 0.2,
  /** XP counts less than gold, and not before 5:00 (team curve of the snowball). */
  xpWeight: 0.4, xpFromSec: 300,
  minionGold: 21,
  /** Window of the farm rate that a death costs. */
  farmLookbackSec: 180,
  wakeAfterRespawnSec: 30, momentWakeSec: 60,
  towerGold: 300, inhibitorGold: 200,
  /** Kills of other allies at 4v5 count when this close to the mistake. */
  nearRadius: 3000, fightGapSec: 20,
  /** An objective taken after two allies were already dead is not imputed. */
  alreadyDeadAllies: 2,
  snowball: { steps: 3, preSlopePerMin: -50, shareOfFatal: 0.5, eligibleBeforeSec: 60, eligibleAfterSec: 60 },
  /** late back → mistake that follows, within this window and with no trip to base in between. */
  chainWindowSec: 90,
  /** Garbage time is judged from `fromSec` only: early on the P(win) estimate swings with a single kill. */
  garbage: { low: GARBAGE_LOW, high: GARBAGE_HIGH, fromSec: 1200 },
} as const
type Widen<T> = T extends number ? number : T extends object ? { [K in keyof T]: Widen<T[K]> } : T
export type TierSpec = Widen<typeof TIER_SPEC>

/** F(t), the fatale threshold at `sec`. */
export function fatalThreshold(sec: number, spec: TierSpec = TIER_SPEC): number {
  const F = spec.fatal
  if (sec <= F.earlyUntilSec) return F.early
  if (sec <= F.midAtSec) return F.early + ((F.mid - F.early) * (sec - F.earlyUntilSec)) / (F.midAtSec - F.earlyUntilSec)
  if (sec <= F.lateAtSec) return F.mid + ((F.late - F.mid) * (sec - F.midAtSec)) / (F.lateAtSec - F.midAtSec)
  return F.late
}
/** The grave threshold (0.45 F). The name stays from the 28/11 tiers (`critical` = grave). */
export const criticalThreshold = (sec: number, spec: TierSpec = TIER_SPEC): number => spec.graveShare * fatalThreshold(sec, spec)
export const mediumThreshold = (sec: number, spec: TierSpec = TIER_SPEC): number => spec.mediumShare * fatalThreshold(sec, spec)

/** The thresholds the help shows (« Seuils des glyphes »), rounded to 5 g. */
export function severityThresholds(sec: number, spec: TierSpec = TIER_SPEC): { fatale: number; grave: number; moyenne: number } {
  const r5 = (x: number) => Math.round(x / 5) * 5
  return { fatale: r5(fatalThreshold(sec, spec)), grave: r5(criticalThreshold(sec, spec)), moyenne: r5(mediumThreshold(sec, spec)) }
}

/** The severity of a gold cost at `sec`, before the game rules (garbage, after a fatal, chains, snowball). */
export function tierOfGold(gold: number, sec: number, spec: TierSpec = TIER_SPEC): MistakeTier {
  if (gold >= fatalThreshold(sec, spec)) return 'fatal'
  if (gold >= criticalThreshold(sec, spec)) return 'critical'
  if (gold >= mediumThreshold(sec, spec)) return 'medium'
  return 'trivial'
}

/** Gold equivalent of an objective (winProbability.ts), re-exported for the tiers' callers. */
export { objectiveGoldEq }

// ── Context ──────────────────────────────────────────────────────────────────────────────────────────────────────

interface Ctx {
  spec: TierSpec
  tr: LedgerTrack
  pid: number
  us: TeamId
  them: TeamId
  teamGap: number[]
  curve: number[]
  rules: ObjectiveRulesBlock | null
  ourIds: number[]
  enemyIds: number[]
}

const minutesOf = (sec: number) => sec / 60

/** Per-team pieces of a context, shared by the players of a team (the objective rules are the costly part). */
interface TeamPieces { teamGap: number[]; curve: number[]; rules: ObjectiveRulesBlock | null; ourIds: number[]; enemyIds: number[] }

function teamPieces(match: any, timeline: any, tr: LedgerTrack, us: TeamId, spec: TierSpec): TeamPieces {
  const them: TeamId = us === 100 ? 200 : 100
  const ourIds = tr.parts.filter((p) => p.teamId === us).map((p) => p.participantId as number)
  const enemyIds = tr.parts.filter((p) => p.teamId === them).map((p) => p.participantId as number)
  // Value of a frame for a player: gold, plus XP at a lower weight from 5:00 (decision 1, 28/11).
  const value = (i: number, id: number) => tr.goldOf(i, id) + (i * 60 >= spec.xpFromSec ? spec.xpWeight * tr.xpOf(i, id) : 0)
  const sum = (i: number, list: number[]) => list.reduce((s, id) => s + value(i, id), 0)
  const teamGap = Array.from({ length: tr.frames.length }, (_, i) => sum(i, ourIds) - sum(i, enemyIds))
  let rules: ObjectiveRulesBlock | null = null
  try { rules = objectiveRules(match, timeline, us, tr) } catch { rules = null }
  return { teamGap, curve: winProbabilityCurve(tr.frames, (id) => tr.teamOf(id), us), rules, ourIds, enemyIds }
}

function buildCtx(match: any, timeline: any, pid: number, spec: TierSpec, trIn?: LedgerTrack | null, pieces?: Map<number, TeamPieces>): Ctx | null {
  const tr = trIn ?? buildLedgerTrack(match, timeline)
  if (!tr) return null
  const me = tr.parts.find((p) => p.participantId === pid)
  if (!me || (me.teamId !== 100 && me.teamId !== 200)) return null
  const us = me.teamId as TeamId
  const them: TeamId = us === 100 ? 200 : 100
  let tp = pieces?.get(us)
  if (!tp) { tp = teamPieces(match, timeline, tr, us, spec); pieces?.set(us, tp) }
  return { spec, tr, pid, us, them, ...tp }
}

/** Per-minute CS (lane + jungle) of a group over the lookback before `ms`. */
function csRate(c: Ctx, ids: number[], ms: number): number {
  const i1 = Math.max(0, Math.min(c.tr.frames.length - 1, Math.floor(ms / 60000)))
  const i0 = Math.max(0, i1 - Math.round(c.spec.farmLookbackSec / 60))
  if (i1 <= i0) return 0
  return ids.reduce((s, id) => s + (c.tr.csOf(i1, id) - c.tr.csOf(i0, id)), 0) / (i1 - i0)
}

const teamOfEv = (c: Ctx, e: any): number | undefined => (typeof e.killerId === 'number' && e.killerId > 0 ? c.tr.teamOf(e.killerId) : undefined)

/** Cost of an objective taken by the enemy: its value, capped by the real fall of the team curve, net of our cross-map. */
function objectiveCost(c: Ctx, e: any): number {
  const kind = objectiveKindOf(e)
  if (!kind || kind === 'tower' || kind === 'inhibitor') return 0
  const sec = e.timestamp / 1000
  const eq = objectiveGoldEq(OBJECTIVE_WEIGHT[kind], minutesOf(sec))
  let offset = 0
  const entry = c.rules?.objectives.find((o) => !o.ours && o.kind === kind && Math.abs(o.atSec - sec) <= (kind === 'grubs' ? 90 : 5))
  if (entry?.crossmap) {
    const r = entry.crossmap.resources
    offset = r.plates * plateGold(minutesOf(sec)) + r.towers * c.spec.towerGold + r.kills * 300 + (r.objective ? eq / 2 : 0)
  }
  // 02/12: from the take itself (timelineState), not from the snapshot up to 60 s before it.
  const end = c.tr.clock.endMs
  const gapAt = (ms: number) => { const g = c.tr.state.teamGapAt(c.us, Math.min(ms, end)).gap; return g }
  const drop = Math.max(0, gapAt(sec * 1000) - gapAt((sec + c.spec.snowball.steps * 60) * 1000))
  return Math.max(0, Math.min(eq - offset, drop))
}

interface Cost { team: number; parts: NonNullable<TierReason['parts']>; minutes: number }

/**
 * Immediate cost in the wake of a mistake at `tMs`. A death (`ev`) is counted from the kill to the respawn + 30 s, a
 * moment without a death 60 s from it. What comes from elsewhere is not imputed: a fight's net is shared between our
 * deaths of the fight (the first takes the 4v5), an independent death of an ally is out, an objective taken once two
 * allies were already dead is out.
 */
function wakeCost(c: Ctx, tMs: number, death: any | null): Cost {
  const S = c.spec
  const life = death ? c.tr.lives.get(c.pid)?.find((d) => Math.abs(d.ts - tMs) <= 1500) : undefined
  const endMs = death ? (life ? life.respawn : tMs + 30_000) + S.wakeAfterRespawnSec * 1000 : tMs + S.momentWakeSec * 1000
  const here: Point | null = death?.position ?? c.tr.posAt(c.pid, tMs)
  const near = (p: Point | undefined | null) => !!p && !!here && dist(p, here) <= S.nearRadius
  const parts = { bounty: 0, farm: 0, plates: 0, towers: 0, objectives: 0, kills: 0, retaliation: 0 }
  const durMin = death && life ? (life.respawn - life.ts) / 60000 : 0

  // The fight this death belongs to (kills less than 20 s apart, around the same place).
  let fightIds = new Set<any>()
  let fightNet = 0
  let first = true
  let laterBounty = 0
  if (death) {
    const chain = killChains(c.tr.kills, S.fightGapSec * 1000).find((ch) => ch.includes(death))
    if (chain) {
      const around = chain.filter((k) => !k.position || near(k.position))
      fightIds = new Set(around)
      const ourDeaths = around.filter((k) => c.tr.teamOf(k.victimId) === c.us)
      const theirDeaths = around.filter((k) => c.tr.teamOf(k.victimId) === c.them)
      fightNet = ourDeaths.reduce((s, k) => s + killGold(k), 0) - theirDeaths.reduce((s, k) => s + killGold(k), 0)
      first = ourDeaths[0] === death
      laterBounty = ourDeaths.filter((k) => k !== death).reduce((s, k) => s + killGold(k), 0)
    }
  }
  if (death) {
    parts.bounty = killGold(death)
    parts.farm = csRate(c, [c.pid], tMs) * durMin * S.minionGold
    if (fightIds.size > 1) {
      // The fight's NET loss is shared between our deaths of the fight: a won fight costs no bounty; in a lost one the first
      // death takes the 4v5 (the net minus what the later deaths cost), the later ones only their bounty.
      parts.bounty = fightNet <= 0 ? 0 : first ? Math.max(0, fightNet - laterBounty) : Math.min(parts.bounty, fightNet)
    }
  }

  const deadAlliesBefore = c.ourIds.filter((id) => id !== c.pid && c.tr.deadAt(id, tMs - 1)).length
  let ourBack = 0
  for (const e of c.tr.events) {
    if (e.timestamp <= tMs || e.timestamp > endMs) continue
    if (e.type === 'TURRET_PLATE_DESTROYED') {
      const by = teamOfEv(c, e) ?? (e.teamId === c.us ? c.them : c.us)
      if (by === c.them) parts.plates += plateGold(minutesOf(e.timestamp / 1000)); else ourBack += plateGold(minutesOf(e.timestamp / 1000))
    } else if (e.type === 'BUILDING_KILL') {
      const gold = e.buildingType === 'INHIBITOR_BUILDING' ? S.inhibitorGold : e.buildingType === 'TOWER_BUILDING' ? S.towerGold : 0
      if (!gold) continue
      if (e.teamId === c.us) parts.towers += gold; else ourBack += gold
    } else if (e.type === 'ELITE_MONSTER_KILL') {
      const by = e.killerTeamId ?? teamOfEv(c, e)
      if (by === c.them) { if (deadAlliesBefore < S.alreadyDeadAllies) parts.objectives += objectiveCost(c, e) }
      else if (by === c.us) ourBack += objectiveGoldEq(OBJECTIVE_WEIGHT[objectiveKindOf(e) ?? 'dragon'], minutesOf(e.timestamp / 1000)) / 2
    } else if (e.type === 'CHAMPION_KILL' && !fightIds.has(e)) {
      if (!near(e.position)) continue
      const victimTeam = c.tr.teamOf(e.victimId)
      if (victimTeam === c.us && e.victimId !== c.pid) parts.kills += killGold(e)
      else if (victimTeam === c.them) ourBack += killGold(e)
    }
  }
  parts.retaliation = Math.min(ourBack, parts.plates + parts.towers + parts.objectives + parts.kills)
  const team = Math.max(0, parts.bounty + parts.farm + parts.plates + parts.towers + parts.objectives + parts.kills - parts.retaliation)
  return { team, parts, minutes: (endMs - tMs) / 60000 }
}

/**
 * The team cost of every death of a game, from the victim's side (kill event → gold): what a fight cost one team is what
 * it brought the other, which gives the good moments (gameMoments.ts). One objective-rules read per team.
 */
export function deathCosts(match: any, timeline: any, tr: LedgerTrack, spec: TierSpec = TIER_SPEC): Map<any, number> {
  const pieces = new Map<number, TeamPieces>()
  const ctxOf = new Map<number, Ctx | null>()
  const out = new Map<any, number>()
  for (const k of tr.kills) {
    if (!ctxOf.has(k.victimId)) ctxOf.set(k.victimId, buildCtx(match, timeline, k.victimId, spec, tr, pieces))
    const c = ctxOf.get(k.victimId)
    if (c) out.set(k, wakeCost(c, k.timestamp, k).team)
  }
  return out
}

// ── Falls of the curves (snowball) ──────────────────────────────────────────────────────────────────────────────

interface Fall { startSec: number; loss: number; from: number; to: number }

function falls(curve: number[], threshold: (sec: number) => number, spec: TierSpec): Fall[] {
  const S = spec.snowball
  const out: Fall[] = []
  for (let i = 0; i + S.steps < curve.length; i++) {
    let dropping = true
    for (let k = 0; k < S.steps; k++) if (!(curve[i + k + 1] < curve[i + k])) { dropping = false; break }
    if (!dropping) continue
    const pre = i >= 2 ? (curve[i] - curve[i - 2]) / 2 : 0
    if (pre < S.preSlopePerMin) continue // already falling: the fall is not new
    const loss = curve[i] - curve[i + S.steps]
    if (loss >= S.shareOfFatal * threshold(i * 60)) {
      out.push({ startSec: i * 60, loss, from: curve[i], to: curve[i + S.steps] })
      i += S.steps - 1 // one fall at a time
    }
  }
  return out
}

// ── Severity ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Checkpoint mistakes (a lane gap at a minute, no moment of their own): never the start of a snowball. */
const DEFICIT = new Set(['cs-deficit', 'xp-deficit'])
const rounded = (n: number) => Math.round(n)

interface Raw { m: TierMistake; death: any | null; gold: number | undefined; tier: MistakeTier; reason: TierReason | null }

function tierFromCost(c: Ctx, sec: number, w: Cost): { tier: MistakeTier; reason: TierReason } {
  return { tier: tierOfGold(w.team, sec, c.spec), reason: { kind: 'team-gap', gold: rounded(w.team), minutes: Math.max(1, Math.round(w.minutes)), parts: w.parts } }
}

/**
 * Severity of one player's mistakes in one game. `pid` = the player's participant id. Null when the pair cannot be read
 * (the caller shows "unknown severity"). Garbage time makes a mistake anodine; a moyenne after the player's OWN fatale is
 * anodine until the end of the game; late back / unused gold take the severity of what they caused.
 */
export function computeTiers(match: any, timeline: any, pid: number, mistakes: TierMistake[], spec: TierSpec = TIER_SPEC, track?: LedgerTrack | null): Map<string, TierResult> | null {
  const c = buildCtx(match, timeline, pid, spec, track)
  if (!c) return null
  const out = new Map<string, TierResult>()
  const dated = [...mistakes].sort((a, b) => a.tSec - b.tSec)
  const deaths = c.tr.kills.filter((k) => k.victimId === pid)
  const deathNear = (sec: number) => deaths.find((k) => Math.abs(k.timestamp / 1000 - sec) <= 3) ?? null
  const undated = (m: TierMistake) => !m.autoDetected && m.tSec <= 0

  const rawOf = new Map<string, Raw>()
  const evaluate = (m: TierMistake): Raw => {
    const cached = rawOf.get(m.key)
    if (cached) return cached
    let r: Raw
    if (undated(m)) {
      r = { m, death: null, gold: undefined, tier: 'medium', reason: null }
    } else {
      const death = deathNear(m.tSec)
      const w = wakeCost(c, death ? death.timestamp : m.tSec * 1000, death)
      const t = tierFromCost(c, m.tSec, w)
      r = { m, death, gold: rounded(w.team), tier: t.tier, reason: t.reason }
    }
    rawOf.set(m.key, r)
    return r
  }

  // 1. Immediate cost of every mistake (late back / unused gold too: their own gold, before the chain).
  for (const m of dated) evaluate(m)
  const economy = (m: TierMistake) => m.tagSlug === 'late-back' || m.tagSlug === 'unused-gold'

  // 2. Team snowball: the FIRST mistake of the player around the start of each fall of the team curve becomes fatale.
  const teamFalls = falls(c.teamGap, (s) => fatalThreshold(s, c.spec), c.spec)
  const E = c.spec.snowball
  const eligible = (f: Fall) => dated.filter((m) => !economy(m) && !DEFICIT.has(m.tagSlug) && !undated(m) && m.tSec >= f.startSec - E.eligibleBeforeSec && m.tSec < f.startSec + E.eligibleAfterSec)[0]
  for (const f of teamFalls) {
    const m = eligible(f)
    if (!m) continue
    const r = rawOf.get(m.key)!
    if (r.tier !== 'fatal') { r.tier = 'fatal'; r.reason = { kind: 'team-snowball', gold: rounded(f.loss), minutes: E.steps, fromGold: rounded(f.from), toGold: rounded(f.to) } }
  }

  // 3. Late back / unused gold take the severity of what they caused (fatale or grave), sharing its chain.
  const baseVisit = (fromMs: number, toMs: number): boolean => {
    if (c.tr.shopsOf(pid).some((s) => s > fromMs && s < toMs)) return true
    for (let t = fromMs; t < toMs; t += 5000) { const p = c.tr.posAt(pid, t); if (p && inBaseBox(p, c.us)) return true }
    return false
  }
  const severe = (t: MistakeTier): t is 'fatal' | 'critical' => t === 'fatal' || t === 'critical'
  const others = dated.filter((m) => !economy(m))
  for (const m of dated) {
    if (!economy(m) || undated(m)) continue
    const own = rawOf.get(m.key)!
    let res: TierResult = { tier: own.tier, reason: own.reason, gold: own.gold }
    if (m.tagSlug === 'unused-gold') {
      const death = deathNear(m.tSec)
      const effect = death ? others.find((x) => Math.abs(x.tSec - m.tSec) <= 3) : null
      if (effect) {
        const r = rawOf.get(effect.key)!
        if (severe(r.tier)) res = { tier: r.tier, reason: { kind: 'precedes', gold: r.reason?.gold ?? 0, atSec: effect.tSec, chainTier: r.tier }, gold: own.gold, chainId: `chain:${effect.key}`, chainRole: 'cause' }
      } else if (death && severe(own.tier)) {
        res = { ...res, chainId: `chain:death:${rounded(death.timestamp / 1000)}`, chainRole: 'cause' }
      }
    } else {
      // late-back: the first death or dated mistake in the next 90 s with no trip to base in between.
      const tMs = m.tSec * 1000
      const linkedDeath = deaths.find((k) => k.timestamp > tMs && k.timestamp <= tMs + c.spec.chainWindowSec * 1000)
      const linkedMistake = others.find((x) => x.tSec > m.tSec && x.tSec <= m.tSec + c.spec.chainWindowSec && !undated(x))
      const cand = [linkedDeath ? { ms: linkedDeath.timestamp, death: linkedDeath, mk: null as TierMistake | null } : null, linkedMistake ? { ms: linkedMistake.tSec * 1000, death: null, mk: linkedMistake } : null]
        .filter((x): x is { ms: number; death: any; mk: TierMistake | null } => !!x).sort((a, b) => a.ms - b.ms)[0]
      if (cand && !baseVisit(tMs + 1000, cand.ms)) {
        const r = cand.mk ? rawOf.get(cand.mk.key)! : tierFromCost(c, cand.ms / 1000, wakeCost(c, cand.ms, cand.death))
        if (severe(r.tier)) {
          const at = Math.round(cand.ms / 1000)
          res = { tier: r.tier, reason: { kind: 'precedes', gold: r.reason?.gold ?? 0, atSec: at, chainTier: r.tier }, gold: own.gold, chainId: cand.mk ? `chain:${cand.mk.key}` : `chain:death:${at}`, chainRole: 'cause' }
        }
      }
    }
    out.set(m.key, res)
  }
  // The effect shares the chain of its cause.
  for (const r of [...out.values()]) {
    if (r.chainRole !== 'cause' || !r.chainId || r.chainId.startsWith('chain:death:')) continue
    const effectKey = r.chainId.slice('chain:'.length)
    const eff = rawOf.get(effectKey)
    if (eff && !out.has(effectKey)) out.set(effectKey, { tier: eff.tier, reason: eff.reason, gold: eff.gold, chainId: r.chainId, chainRole: 'effect' })
  }
  for (const [k, r] of rawOf) if (!out.has(k)) out.set(k, { tier: r.tier, reason: r.reason, ...(r.gold != null ? { gold: r.gold } : {}) })

  // 4. Garbage time: anodine (the gold stays).
  for (const m of dated) {
    const p = winProbAt(c.curve, m.tSec * 1000)
    const r = out.get(m.key)
    if (r && p != null && m.tSec >= c.spec.garbage.fromSec && (p < c.spec.garbage.low || p > c.spec.garbage.high) && !undated(m)) {
      out.set(m.key, { tier: 'trivial', reason: { kind: 'garbage', gold: 0 }, ...(r.gold != null ? { gold: r.gold } : {}) })
    }
  }

  // 5. After the player's OWN fatale, the moyennes are anodine until the end of the game.
  const firstFatal = dated.map((m) => ({ m, r: out.get(m.key)! })).filter((x) => x.r && x.r.tier === 'fatal').sort((a, b) => a.m.tSec - b.m.tSec)[0]
  if (firstFatal) {
    for (const m of dated) {
      const r = out.get(m.key)
      if (r && r.tier === 'medium' && m.tSec > firstFatal.m.tSec) out.set(m.key, { tier: 'trivial', reason: { kind: 'after-fatal', gold: 0, afterSec: firstFatal.m.tSec }, ...(r.gold != null ? { gold: r.gold } : {}) })
    }
  }

  // 6. The leader weight: a detected mistake made while the player was a win condition counts double (never an anodine one).
  const stints = winconStints(c.tr, c.us)
  for (const m of dated) {
    const r = out.get(m.key)
    if (!r || !m.autoDetected || r.tier === 'trivial') continue
    const w = leaderWeight(c.tr, stints, pid, m.tSec)
    if (w.weight === 2) out.set(m.key, { ...r, weight: 2, weightReason: w.reason })
  }
  return out
}

/** Counts per severity; a chain counts once. `unknown` = the severity could not be computed (no timeline). */
export function countTiers(results: Array<TierResult | null | undefined>): Record<MistakeTier | 'unknown', number> {
  const n = { fatal: 0, critical: 0, medium: 0, trivial: 0, unknown: 0 }
  const seen = new Set<string>()
  for (const r of results) {
    if (!r) { n.unknown++; continue }
    if (r.chainId && (r.tier === 'fatal' || r.tier === 'critical')) {
      if (seen.has(r.chainId)) continue
      seen.add(r.chainId)
    }
    n[r.tier]++
  }
  return n
}

/**
 * Gold the player lost to their own mistakes in a game: the sum of the occurrences' gold, a chain counted once (its
 * effect, the mistake that cost the gold). Anodines count (0 g most of the time); missed opportunities never do.
 */
export function goldLost(results: Array<TierResult | null | undefined>): number {
  let total = 0
  const chains = new Map<string, number>()
  for (const r of results) {
    if (!r || r.gold == null) continue
    if (r.chainId) chains.set(r.chainId, Math.max(chains.get(r.chainId) ?? 0, r.gold))
    else total += r.gold
  }
  for (const g of chains.values()) total += g
  return total
}
