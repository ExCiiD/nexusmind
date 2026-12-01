/**
 * Win conditions (docs/moteur/engine-reports/2026-11-29-phase3-win-conditions.md; concept and answers W1-W5 in
 * 2026-11-27-prio-crossmap-duo.md § 3ter). Pure: reads the shared ledger track (ledgerCore.ts), no Riot request.
 *
 * - Who is a win condition, minute by minute, for each team: `fedScore` = ½ (gold + XP over the direct opponent)
 *   + ½ (gold + XP over the average of the four teammates), entry at 3 000 for 3 snapshots, exit under 1 500 for 3
 *   snapshots (hysteresis), at most 3 at once (more = the whole team is ahead: none). A support only with damage (W1).
 * - The leader weight (×2) of a player's detected mistakes while they are a win condition (W2), with its reason.
 * - From 14:00: deaths alone far from our win conditions, deaths alone to the enemy win condition (two Mistake Lab tags,
 *   off until the video review), the fights of our win conditions (figures only) and the enemy win condition figures.
 * Calibrated on 488 cached games (scripts/calibrate-win-conditions.ts). The timeline has no damage per target outside the
 * deaths (`victimDamageReceived`): focus and pressure on the enemy win condition are read from kills only.
 */
import { ALLY_RADIUS, PIT_FIGHT_RADIUS, dist, inBaseBox, type Point, type TeamId } from './geometry'
import type { LedgerTrack } from './ledgerCore'
import { nearOf } from './positionTrack'
import { isDamageSupport } from './championClasses'
import { GARBAGE_HIGH, GARBAGE_LOW, winProbAt, winProbabilityCurve } from './winProbability'

export const WINCON_SPEC = {
  /** The score is read from this minute on (gaps before it mean little). */
  fromMin: 10,
  /** Entry / exit thresholds of the fed score (decision 29/11: 3 000 / 1 500) and snapshots in a row to switch. */
  enter: 3000, exit: 1500, stableFrames: 3,
  /** More win conditions than this at once: none (the concept no longer tells anyone apart). */
  max: 3,
  /** A support is eligible with a damage champion and this share of the team's damage to champions, or this share alone. */
  supportShareListed: 0.18, supportShareAny: 0.25,
  /** Playing around the win condition is judged from 14:00; garbage time only from 20:00 (decision 28/11). */
  playFromSec: 840, garbageFromSec: 1200, garbageLow: GARBAGE_LOW, garbageHigh: GARBAGE_HIGH,
  /** Alone = no living ally this close; far = farther than this from every living win condition of ours. */
  allyRadius: ALLY_RADIUS, farRadius: 5000,
  /** A kill or a plate of the victim this long before the death: a trade, never tagged. */
  tradeLookbackSec: 30,
  /** Fights: kills this close and this close in time; an ally can join from this far; present this close to a kill. */
  fightRadius: PIT_FIGHT_RADIUS, fightGapSec: 20, reachRadius: 8000, presentRadius: PIT_FIGHT_RADIUS,
  /** An objective or a tower of ours lost this soon after the death makes a death to the enemy win condition heavier. */
  objectiveLostSec: 60,
  /** Our death "caused" by the enemy win condition: the killer, or this share of the damage the victim took. */
  causedDamageShare: 0.4,
} as const
type Widen<T> = T extends number ? number : T extends object ? { [K in keyof T]: Widen<T[K]> } : T
export type WinconSpec = Widen<typeof WINCON_SPEC>

// ── Types (stored in ObjectiveRulesBlock.wincon) ────────────────────────────────────────────────────────────────

/** A stretch of the game during which a player is a win condition of their team (`untilSec` null = until the end). */
export interface WinconStint { pid: number; fromSec: number; untilSec: number | null }
export interface FedRead { score: number; goldGap: number; xpGap: number }

/** 'uncertain' (02/12): the positions cannot tell whether an ally (or our win condition) was near: no reading, no tag. */
export type WinconDeathKind = 'far-alone' | 'near-alone' | 'not-alone' | 'to-enemy-wincon-alone' | 'uncertain'
export type WinconTag = 'died-far-from-wincon' | 'died-alone-to-enemy-wincon'
/** A death of ours from 14:00 while a win condition exists (ours, or theirs for the killer). `tag` null = no tag. */
export interface WinconDeath { pid: number; tSec: number; kind: WinconDeathKind; tag: WinconTag | null; severity: 2 | 3 }
/** A fight one of our win conditions took part in, with the allies who could join and those who did not. */
export interface WinconFight { tSec: number; winCons: number[]; eligible: number[]; missing: number[]; lost: boolean; winconDied: boolean }
export interface EnemyWinconFigures {
  /** Fights the enemy win condition took part in, those where it died, and died 1st or 2nd of its team (the focus). */
  fights: number
  died: number
  diedEarly: number
  /** Our takedowns (kill or assist) on it, per player. */
  takedowns: Array<{ pid: number; n: number }>
  /** Our deaths while it exists, and those it caused (killer, or a large share of the damage taken). */
  ourDeaths: number
  caused: Array<{ pid: number; n: number }>
}
export interface WinconBlock {
  ours: WinconStint[]
  theirs: WinconStint[]
  deaths: WinconDeath[]
  fights: WinconFight[]
  enemy: EnemyWinconFigures
}

/** The reason a detected mistake counts double (W2): the player was a win condition of their team. */
export interface WeightReason {
  kind: 'leader'
  /** Start and end (null = still on at the end) of the stretch, game seconds. */
  since: number
  until: number | null
  /** Fed score and gaps over the direct opponent at the snapshot before the mistake. */
  fedScore: number
  goldGap: number
  xpGap: number
  /** The other win conditions of the team at that moment (participant ids). */
  coWinCons: number[]
}

// ── Fed score and the timeline ──────────────────────────────────────────────────────────────────────────────────

const valueOf = (tr: LedgerTrack, i: number, id: number) => tr.goldOf(i, id) + tr.xpOf(i, id)

/** Fed score of a player at snapshot `minute`; null when the player is unknown. */
export function fedScoreAt(tr: LedgerTrack, pid: number, minute: number): FedRead | null {
  const me = tr.parts.find((p) => p.participantId === pid)
  if (!me) return null
  const i = Math.max(0, Math.min(tr.frames.length - 1, minute))
  const mates = tr.parts.filter((p) => p.teamId === me.teamId && p.participantId !== pid).map((p) => p.participantId as number)
  const opp = tr.parts.find((p) => p.teamId !== me.teamId && tr.positionOf(p) === tr.positionOf(me))?.participantId as number | undefined
  const v = valueOf(tr, i, pid)
  const vsOpp = opp != null ? v - valueOf(tr, i, opp) : 0
  const vsTeam = mates.length ? v - mates.reduce((s, id) => s + valueOf(tr, i, id), 0) / mates.length : 0
  return {
    score: Math.round(0.5 * vsOpp + 0.5 * vsTeam),
    goldGap: opp != null ? Math.round(tr.goldOf(i, pid) - tr.goldOf(i, opp)) : 0,
    xpGap: opp != null ? Math.round(tr.xpOf(i, pid) - tr.xpOf(i, opp)) : 0,
  }
}

const damageOf = (tr: LedgerTrack, i: number, id: number) => Number(tr.pframe(i, id)?.damageStats?.totalDamageDoneToChampions) || 0

/** The win conditions of `team`, as stretches of the game (entry / exit with hysteresis, at most `max` at once). */
export function winconStints(tr: LedgerTrack, team: TeamId, spec: WinconSpec = WINCON_SPEC): WinconStint[] {
  const ids = tr.parts.filter((p) => p.teamId === team).map((p) => p.participantId as number)
  const champ = (id: number) => tr.parts.find((p) => p.participantId === id)?.championName as string | undefined
  const n = tr.frames.length
  const on = new Set<number>(), up = new Map<number, number>(), down = new Map<number, number>()
  const kept: number[][] = Array.from({ length: n }, () => [])
  for (let i = spec.fromMin; i < n; i++) {
    const teamDamage = ids.reduce((s, id) => s + damageOf(tr, i, id), 0)
    for (const id of ids) {
      const read = fedScoreAt(tr, id, i)
      if (!read) continue
      let eligible = true
      if (tr.roleOfId(id) === 'UTILITY') {
        const share = teamDamage ? damageOf(tr, i, id) / teamDamage : 0
        eligible = (isDamageSupport(champ(id)) && share >= spec.supportShareListed) || share >= spec.supportShareAny
      }
      if (!on.has(id)) {
        const u = eligible && read.score >= spec.enter ? (up.get(id) ?? 0) + 1 : 0
        up.set(id, u)
        if (u >= spec.stableFrames) { on.add(id); down.set(id, 0) }
      } else {
        const d = !eligible || read.score < spec.exit ? (down.get(id) ?? 0) + 1 : 0
        down.set(id, d)
        if (d >= spec.stableFrames) { on.delete(id); up.set(id, 0) }
      }
    }
    kept[i] = on.size > spec.max ? [] : [...on]
  }
  // Stretches: minute i covers [i·60, (i+1)·60).
  const out: WinconStint[] = []
  for (const id of ids) {
    let start: number | null = null
    for (let i = 0; i < n; i++) {
      const has = kept[i].includes(id)
      if (has && start == null) start = i
      if (!has && start != null) { out.push({ pid: id, fromSec: start * 60, untilSec: i * 60 }); start = null }
    }
    if (start != null) out.push({ pid: id, fromSec: start * 60, untilSec: null })
  }
  return out.sort((a, b) => a.fromSec - b.fromSec || a.pid - b.pid)
}

/** The win conditions at game second `sec`. */
export const winconsAt = (stints: readonly WinconStint[], sec: number): number[] =>
  stints.filter((s) => s.fromSec <= sec && (s.untilSec == null || sec < s.untilSec)).map((s) => s.pid)

/** ×2 when the player is a win condition at `tSec` (W2: detected mistakes only, the caller checks that), with the reason. */
export function leaderWeight(tr: LedgerTrack, stints: readonly WinconStint[], pid: number, tSec: number): { weight: 1 | 2; reason: WeightReason | null } {
  const s = stints.find((x) => x.pid === pid && x.fromSec <= tSec && (x.untilSec == null || tSec < x.untilSec))
  if (!s) return { weight: 1, reason: null }
  const read = fedScoreAt(tr, pid, Math.floor(tSec / 60)) ?? { score: 0, goldGap: 0, xpGap: 0 }
  return {
    weight: 2,
    reason: { kind: 'leader', since: s.fromSec, until: s.untilSec, fedScore: read.score, goldGap: read.goldGap, xpGap: read.xpGap, coWinCons: winconsAt(stints, tSec).filter((x) => x !== pid) },
  }
}

// ── Deaths, fights and the enemy win condition ──────────────────────────────────────────────────────────────────

const alive = (tr: LedgerTrack, id: number, ms: number) => !tr.deadAt(id, ms)

/** Kills with a position, grouped into fights (close in space and time). */
function fightsOf(tr: LedgerTrack, spec: WinconSpec): any[][] {
  const out: any[][] = []
  for (const k of tr.kills) {
    if (!k.position) continue
    const last = out[out.length - 1]
    if (last && k.timestamp - last[last.length - 1].timestamp <= spec.fightGapSec * 1000 && dist(k.position, last[0].position) <= spec.fightRadius) last.push(k)
    else out.push([k])
  }
  return out
}

/** Everything the session figures and the two tags need, seen from team `us`. */
export function winconBlock(tr: LedgerTrack, us: TeamId, spec: WinconSpec = WINCON_SPEC): WinconBlock {
  const them: TeamId = us === 100 ? 200 : 100
  const ours = winconStints(tr, us, spec)
  const theirs = winconStints(tr, them, spec)
  const ourIds = tr.parts.filter((p) => p.teamId === us).map((p) => p.participantId as number)
  const curve = winProbabilityCurve(tr.frames, (id) => tr.teamOf(id), us)
  const garbage = (ms: number) => {
    if (ms < spec.garbageFromSec * 1000) return false
    const p = winProbAt(curve, ms)
    return p != null && (p < spec.garbageLow || p > spec.garbageHigh)
  }
  const fromMs = spec.playFromSec * 1000

  // Deaths of ours.
  const deaths: WinconDeath[] = []
  for (const k of tr.kills) {
    const v = k.victimId as number
    const t = k.timestamp as number
    if (tr.teamOf(v) !== us || !k.position || t < fromMs || garbage(t)) continue
    const sec = t / 1000
    const mine = winconsAt(ours, sec)
    if (mine.includes(v)) continue
    const enemyWc = winconsAt(theirs, sec)
    const traded = tr.kills.some((x) => x.killerId === v && x.timestamp >= t - spec.tradeLookbackSec * 1000 && x.timestamp < t)
      || tr.events.some((e) => e.type === 'TURRET_PLATE_DESTROYED' && e.killerId === v && e.timestamp >= t - spec.tradeLookbackSec * 1000 && e.timestamp <= t)
    if (traded) continue
    const pos = k.position as Point
    // 02/12: an ally is near or not only when its position says so with its confidence radius; else nothing is claimed.
    const near = ourIds.filter((x) => x !== v && alive(tr, x, t - 1000)).map((x) => nearOf(tr.posInfoAt(x, t), pos, spec.allyRadius))
    const allies = near.filter((x) => x === true).length
    const tSec = Math.round(sec)
    const unsure = allies === 0 && near.some((x) => x === undefined)
    const uncertain = () => deaths.push({ pid: v, tSec, kind: 'uncertain', tag: null, severity: 2 })
    if (allies === 0 && enemyWc.includes(k.killerId)) {
      if (unsure) { uncertain(); continue }
      const lost = tr.events.some((e) => e.timestamp > t && e.timestamp <= t + spec.objectiveLostSec * 1000
        && ((e.type === 'ELITE_MONSTER_KILL' && (e.killerTeamId === them || tr.teamOf(e.killerId) === them)) || (e.type === 'BUILDING_KILL' && e.teamId === us)))
      deaths.push({ pid: v, tSec, kind: 'to-enemy-wincon-alone', tag: 'died-alone-to-enemy-wincon', severity: lost ? 3 : 2 })
      continue
    }
    const living = mine.filter((w) => alive(tr, w, t - 1000))
    if (!living.length) continue
    if (allies > 0) { deaths.push({ pid: v, tSec, kind: 'not-alone', tag: null, severity: 2 }); continue }
    if (unsure) { uncertain(); continue }
    const farness = living.map((w) => nearOf(tr.posInfoAt(w, t), pos, spec.farRadius))
    if (farness.some((x) => x === undefined) && !farness.some((x) => x === true)) { uncertain(); continue }
    const far = farness.every((x) => x === false)
    deaths.push({ pid: v, tSec, kind: far ? 'far-alone' : 'near-alone', tag: far ? 'died-far-from-wincon' : null, severity: 2 })
  }

  // Fights of our win conditions, and of theirs.
  const fights: WinconFight[] = []
  const enemy: EnemyWinconFigures = { fights: 0, died: 0, diedEarly: 0, takedowns: [], ourDeaths: 0, caused: [] }
  const takedowns = new Map<number, number>(), caused = new Map<number, number>()
  const involved = (cl: any[], id: number) => cl.some((k) => k.victimId === id || tr.involves(k, id))
    || cl.some((k) => alive(tr, id, k.timestamp) && nearOf(tr.posInfoAt(id, k.timestamp), k.position, spec.presentRadius) === true)
  for (const cl of fightsOf(tr, spec)) {
    const t0 = cl[0].timestamp as number
    if (t0 < fromMs) continue
    const sec = t0 / 1000
    const mine = winconsAt(ours, sec)
    const inMine = mine.filter((id) => involved(cl, id))
    if (inMine.length && !garbage(t0)) {
      const eligible: number[] = [], missing: number[] = []
      for (const id of ourIds) {
        if (mine.includes(id)) continue
        const q = tr.posAt(id, t0)
        if (!q || !alive(tr, id, t0) || inBaseBox(q, us) || dist(q, cl[0].position) > spec.reachRadius) continue
        eligible.push(id)
        if (!involved(cl, id)) missing.push(id)
      }
      const ourDeaths = cl.filter((k) => tr.teamOf(k.victimId) === us).length
      fights.push({ tSec: Math.round(sec), winCons: inMine, eligible, missing, lost: ourDeaths > cl.length - ourDeaths, winconDied: cl.some((k) => inMine.includes(k.victimId)) })
    }
    const ew = winconsAt(theirs, sec).filter((id) => cl.some((k) => k.victimId === id || tr.involves(k, id)))
    if (ew.length) {
      enemy.fights++
      const theirDeaths = cl.filter((k) => tr.teamOf(k.victimId) === them)
      const idx = theirDeaths.findIndex((k) => ew.includes(k.victimId))
      if (idx >= 0) { enemy.died++; if (idx <= 1) enemy.diedEarly++ }
    }
  }
  for (const k of tr.kills) {
    if (k.timestamp < fromMs) continue
    const ew = winconsAt(theirs, k.timestamp / 1000)
    if (!ew.length) continue
    if (tr.teamOf(k.victimId) === us) {
      enemy.ourDeaths++
      const received: any[] = k.victimDamageReceived ?? []
      const total = received.reduce((s, x) => s + (Number(x.physicalDamage) || 0) + (Number(x.magicDamage) || 0) + (Number(x.trueDamage) || 0), 0)
      const byThem = received.filter((x) => ew.includes(x.participantId)).reduce((s, x) => s + (Number(x.physicalDamage) || 0) + (Number(x.magicDamage) || 0) + (Number(x.trueDamage) || 0), 0)
      if (ew.includes(k.killerId) || (total > 0 && byThem / total >= spec.causedDamageShare)) caused.set(k.victimId, (caused.get(k.victimId) ?? 0) + 1)
    } else if (ew.includes(k.victimId)) {
      for (const id of [k.killerId, ...(k.assistingParticipantIds ?? [])]) if (tr.teamOf(id) === us) takedowns.set(id, (takedowns.get(id) ?? 0) + 1)
    }
  }
  enemy.takedowns = [...takedowns].map(([pid, n]) => ({ pid, n })).sort((a, b) => a.pid - b.pid)
  enemy.caused = [...caused].map(([pid, n]) => ({ pid, n })).sort((a, b) => a.pid - b.pid)
  return { ours, theirs, deaths, fights, enemy }
}
