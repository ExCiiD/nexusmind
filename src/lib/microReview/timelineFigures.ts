/**
 * « Moteur nuit » (30/11, docs/moteur/engine-reports/2026-11-30-upgrade-nuit.md; contract docs/contracts/refonte-v2-data.md
 * § Moteur nuit): figures a player game gives from its timeline, for the Stats screen. FIGURES ONLY: no mistake, no tag.
 *
 *  - lane phase: gold / XP / CS / level gap with the direct opponent at 10:00 and 15:00 (r with the win 0.21-0.29 on the
 *    cache);
 *  - recalls: the first recall (time, gold spent), recalls before 14:00, gold spent per recall;
 *  - vision before objectives: wards placed + wards cleared in the 90 s before each objective, the player and the team
 *    against the enemy (the team ahead in vision takes it 60-72 %, behind 28-40 %).
 *
 * Pure: a Match-V5 + Timeline-V5 pair and the player's participant id in; no Riot request. Every threshold in
 * TIMELINE_FIGURES_SPEC.
 */
import { buildLedgerTrack, type LedgerTrack } from './ledgerCore'
import { objectiveRules, type ObjectiveRulesBlock } from './objectiveRules'

export const TIMELINE_FIGURES_VERSION = 1

export const TIMELINE_FIGURES_SPEC = {
  laneMinutes: [10, 15] as readonly number[],
  /** Purchases less than this apart are one trip to the shop; the starting items (before 1:30) are not a recall. */
  shopClusterSec: 20, firstShopFromSec: 90,
  /** A shop this soon after a respawn is a death back, not a recall. */
  deathShopSec: 20,
  /** Recalls counted « early » before this. */
  earlyUntilSec: 840,
  /** A recall spending less than this is « small » (18 % of the cache's recalls). */
  smallRecallGold: 500,
  /** Vision window before an objective is taken. Grubs are left out (several camps, no pit setup). */
  visionBeforeSec: 90,
  /**
   * Cross-check of the Antigravity research (30/11, engine-reports/2026-11-30-croisement-antigravity.md): a death to the
   * lane opponent within 25 s of its level 6 while still level 4-5, between 4:30 and 8:00 (3.6 per 100 player-games, won
   * 35.8 %); a death to the enemy jungler during its first clear window 2:35-3:30 (5.1 per 100, won 44.8 %); the Baron
   * power play = team gold gap 3 minutes after our Baron minus at it (cache median +2 327 g; ≤ 0 in 22.8 %, won 54 % vs
   * 87 %); jungle CS at 3:00 (median 20, full clear 24).
   */
  spike6: { windowSec: 25, fromSec: 270, untilSec: 480 },
  firstClear: { fromSec: 155, untilSec: 210 },
  baronPowerPlayMin: 3,
  jungleCsAtMin: 3,
} as const

export interface LaneDiff { minute: number; gold: number; xp: number; cs: number; level: number }
export interface Recall { tSec: number; spent: number }
export interface VisionAtObjective { kind: string; atSec: number; ours: boolean; player: number; team: number; enemy: number; controlTeam: number; controlEnemy: number }

/** Match-V5 `challenges` read as they are (Riot's own counters; absent keys stay null). */
export const CHALLENGE_KEYS = ['scuttleCrabKills', 'initialCrabCount', 'enemyJungleMonsterKills', 'buffsStolen', 'soloKills', 'laneMinionsFirst10Minutes', 'wardTakedownsBefore20M', 'controlWardsPlaced'] as const
export type ChallengeKey = (typeof CHALLENGE_KEYS)[number]

export interface TimelineFigures {
  v: number
  role: string | null
  /** Riot `challenges` of the player (match only). */
  challenges: Partial<Record<ChallengeKey, number>>
  early: {
    /** Jungler only: jungle CS at 3:00. */
    jungleCsAt3: number | null
    level6SpikeDeaths: number
    firstClearGankDeaths: number
  }
  /** One per Baron of the player's team with 3 minutes after it: the team gold gap gained meanwhile. */
  baronPowerPlay: Array<{ tSec: number; gold: number }>
  /** At 10:00 and 15:00 when the game lasted that long and has a direct opponent (same teamPosition). */
  lane: LaneDiff[]
  recalls: {
    /** Recalls (not death backs) with the gold spent, read from the minute frames around the shop (exact when one shop that minute). */
    list: Recall[]
    first: Recall | null
    early: number
    /** Median gold spent per recall; null without one. */
    medianSpent: number | null
    small: number
  }
  vision: {
    objectives: VisionAtObjective[]
    /** Objectives where the team placed + cleared more than the enemy in the window. */
    teamAhead: number
    teamBehind: number
    /** Wards placed + cleared by the player per objective; null without objective. */
    playerPerObjective: number | null
  }
}

const median = (xs: number[]): number | null => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/** Lane gaps with the direct opponent at each spec minute. */
export function laneDiffs(match: any, timeline: any, pid: number, spec = TIMELINE_FIGURES_SPEC): LaneDiff[] {
  const parts: any[] = match?.info?.participants ?? []
  const me = parts.find((p) => p.participantId === pid)
  const opp = me?.teamPosition ? parts.find((p) => p.teamId !== me.teamId && p.teamPosition === me.teamPosition) : null
  const frames: any[] = timeline?.info?.frames ?? []
  if (!me || !opp) return []
  const out: LaneDiff[] = []
  for (const m of spec.laneMinutes) {
    const f = frames[m]
    if (!f || Number(match?.info?.gameDuration ?? 0) < m * 60) continue
    const a = f.participantFrames?.[String(pid)], b = f.participantFrames?.[String(opp.participantId)]
    if (!a || !b) continue
    const cs = (x: any) => (Number(x.minionsKilled) || 0) + (Number(x.jungleMinionsKilled) || 0)
    out.push({ minute: m, gold: (a.totalGold ?? 0) - (b.totalGold ?? 0), xp: (a.xp ?? 0) - (b.xp ?? 0), cs: cs(a) - cs(b), level: (a.level ?? 0) - (b.level ?? 0) })
  }
  return out
}

/** Recalls of the player: shop trips that are not death backs, with the gold spent. */
export function recallsOf(tr: LedgerTrack, pid: number, spec = TIMELINE_FIGURES_SPEC): Recall[] {
  const buys = tr.events.filter((e) => e.type === 'ITEM_PURCHASED' && e.participantId === pid && e.timestamp > spec.firstShopFromSec * 1000).map((e) => e.timestamp as number)
  const trips: number[] = []
  for (const t of buys) if (!trips.length || t - trips[trips.length - 1] > spec.shopClusterSec * 1000) trips.push(t)
  const lives = tr.lives.get(pid) ?? []
  const out: Recall[] = []
  for (const t of trips) {
    if (lives.some((l) => t >= l.ts && t <= l.respawn + spec.deathShopSec * 1000)) continue
    const i0 = Math.floor(t / 60000), i1 = i0 + 1
    if (i1 >= tr.frames.length) continue
    const f0 = tr.pframe(i0, pid), f1 = tr.pframe(i1, pid)
    const c0 = Number(f0?.currentGold), c1 = Number(f1?.currentGold)
    if (!Number.isFinite(c0) || !Number.isFinite(c1)) continue
    // Spent = gold in hand before + gold earned over the minute − gold in hand after.
    const spent = Math.round(c0 + (tr.goldOf(i1, pid) - tr.goldOf(i0, pid)) - c1)
    if (spent > 0) out.push({ tSec: Math.round(t / 1000), spent })
  }
  return out
}

/** Vision placed + cleared in the window before each objective (grubs and garbage time left out). */
export function visionBeforeObjectives(tr: LedgerTrack, pid: number, rules: ObjectiveRulesBlock | null, spec = TIMELINE_FIGURES_SPEC): VisionAtObjective[] {
  if (!rules) return []
  const us = tr.teamOf(pid)
  const wards = tr.events.filter((e) => (e.type === 'WARD_PLACED' && e.wardType !== 'UNDEFINED' && e.creatorId > 0) || (e.type === 'WARD_KILL' && e.killerId > 0))
  const out: VisionAtObjective[] = []
  for (const o of rules.objectives) {
    if (o.kind === 'grubs' || o.blocked === 'garbage') continue
    const from = (o.atSec - spec.visionBeforeSec) * 1000, to = o.atSec * 1000
    let player = 0, team = 0, enemy = 0, controlTeam = 0, controlEnemy = 0
    for (const e of wards) {
      if (e.timestamp < from || e.timestamp > to) continue
      const who = e.type === 'WARD_PLACED' ? e.creatorId : e.killerId
      const control = e.type === 'WARD_PLACED' && e.wardType === 'CONTROL_WARD'
      if (tr.teamOf(who) === us) { team++; if (control) controlTeam++; if (who === pid) player++ } else { enemy++; if (control) controlEnemy++ }
    }
    out.push({ kind: o.kind, atSec: Math.round(o.atSec), ours: o.ours, player, team, enemy, controlTeam, controlEnemy })
  }
  return out
}

/** Every figure of one player game; null when the pair cannot be read. `rules`: the player's team block, when already read. */
/** Jungle CS at 3:00 (jungler), level-6 spike deaths and deaths to the enemy jungler's first clear window. */
export function earlyFigures(match: any, tr: LedgerTrack, pid: number, spec = TIMELINE_FIGURES_SPEC): TimelineFigures['early'] {
  const parts: any[] = match?.info?.participants ?? []
  const me = parts.find((p) => p.participantId === pid)
  const opp = me?.teamPosition ? parts.find((p) => p.teamId !== me.teamId && p.teamPosition === me.teamPosition) : null
  const ejg = me ? parts.find((p) => p.teamId !== me.teamId && p.teamPosition === 'JUNGLE') : null
  const by = (k: any, id: number) => k.killerId === id || (k.assistingParticipantIds ?? []).includes(id)
  const deaths = tr.kills.filter((k) => k.victimId === pid)
  const lvl6 = (id: number) => tr.events.find((e) => e.type === 'LEVEL_UP' && e.participantId === id && e.level === 6)?.timestamp as number | undefined
  let level6SpikeDeaths = 0
  if (opp && me.teamPosition !== 'JUNGLE') {
    const o6 = lvl6(opp.participantId), m6 = lvl6(pid)
    if (o6 != null) level6SpikeDeaths = deaths.filter((k) => k.timestamp >= o6 && k.timestamp <= o6 + spec.spike6.windowSec * 1000 && (m6 == null || k.timestamp < m6)
      && k.timestamp >= spec.spike6.fromSec * 1000 && k.timestamp <= spec.spike6.untilSec * 1000 && by(k, opp.participantId)).length
  }
  const firstClearGankDeaths = ejg && me.teamPosition !== 'JUNGLE'
    ? deaths.filter((k) => k.timestamp >= spec.firstClear.fromSec * 1000 && k.timestamp <= spec.firstClear.untilSec * 1000 && by(k, ejg.participantId)).length : 0
  const f = me?.teamPosition === 'JUNGLE' ? tr.pframe(spec.jungleCsAtMin, pid) : null
  return { jungleCsAt3: f ? Number(f.jungleMinionsKilled) || 0 : null, level6SpikeDeaths, firstClearGankDeaths }
}

/** Team gold gap gained in the 3 minutes after each Baron of the team (needs those 3 minutes in the game). */
export function baronPowerPlay(tr: LedgerTrack, team: number, spec = TIMELINE_FIGURES_SPEC): TimelineFigures['baronPowerPlay'] {
  const gap = (i: number) => tr.parts.reduce((s, p) => s + (p.teamId === team ? 1 : -1) * tr.goldOf(i, p.participantId), 0)
  const out: TimelineFigures['baronPowerPlay'] = []
  for (const e of tr.events) {
    if (e.type !== 'ELITE_MONSTER_KILL' || e.monsterType !== 'BARON_NASHOR') continue
    if ((e.killerTeamId ?? tr.teamOf(e.killerId)) !== team) continue
    const i = Math.floor(e.timestamp / 60000)
    if (i + spec.baronPowerPlayMin >= tr.frames.length) continue
    out.push({ tSec: Math.round(e.timestamp / 1000), gold: Math.round(gap(i + spec.baronPowerPlayMin) - gap(i)) })
  }
  return out
}

export function timelineFigures(match: any, timeline: any, pid: number, opts: { track?: LedgerTrack | null; rules?: ObjectiveRulesBlock | null; spec?: typeof TIMELINE_FIGURES_SPEC } = {}): TimelineFigures | null {
  const tr = opts.track ?? buildLedgerTrack(match, timeline)
  if (!tr) return null
  const me = tr.parts.find((p) => p.participantId === pid)
  if (!me || (me.teamId !== 100 && me.teamId !== 200)) return null
  const spec = opts.spec ?? TIMELINE_FIGURES_SPEC
  let rules = opts.rules
  if (rules === undefined) { try { rules = objectiveRules(match, timeline, me.teamId, tr) } catch { rules = null } }
  const list = recallsOf(tr, pid, spec)
  const ch = me.challenges ?? {}
  const challenges: Partial<Record<ChallengeKey, number>> = {}
  for (const k of CHALLENGE_KEYS) if (typeof ch[k] === 'number' && Number.isFinite(ch[k])) challenges[k] = Math.round(ch[k] * 100) / 100
  const vision = visionBeforeObjectives(tr, pid, rules ?? null, spec)
  return {
    v: TIMELINE_FIGURES_VERSION,
    role: me.teamPosition || null,
    challenges,
    early: earlyFigures(match, tr, pid, spec),
    baronPowerPlay: baronPowerPlay(tr, me.teamId, spec),
    lane: laneDiffs(match, timeline, pid, spec),
    recalls: {
      list, first: list[0] ?? null,
      early: list.filter((r) => r.tSec < spec.earlyUntilSec).length,
      medianSpent: median(list.map((r) => r.spent)),
      small: list.filter((r) => r.spent < spec.smallRecallGold).length,
    },
    vision: {
      objectives: vision,
      teamAhead: vision.filter((v) => v.team > v.enemy).length,
      teamBehind: vision.filter((v) => v.team < v.enemy).length,
      playerPerObjective: vision.length ? Math.round((100 * vision.reduce((s, v) => s + v.player, 0)) / vision.length) / 100 : null,
    },
  }
}

/**
 * The per-game values the reference and the Stats aggregate read (null = not measurable in this game). No gold @15:
 * Back's ProgressGameRow.goldDiff15 is the one the screen shows (one number for one thing, 30/11); its lobby median is
 * referenceMedian(table, role, 'goldDiff15').
 */
export function figureValues(f: TimelineFigures | null): Record<FigureMetric, number | null> {
  const at = (m: number) => f?.lane.find((l) => l.minute === m) ?? null
  const v = f?.vision
  return {
    goldDiff10: at(10)?.gold ?? null, xpDiff10: at(10)?.xp ?? null, csDiff10: at(10)?.cs ?? null,
    xpDiff15: at(15)?.xp ?? null, csDiff15: at(15)?.cs ?? null,
    firstRecallSec: f?.recalls.first?.tSec ?? null, firstRecallSpent: f?.recalls.first?.spent ?? null,
    recallSpent: f?.recalls.medianSpent ?? null,
    visionObjWards: v?.playerPerObjective ?? null,
    visionObjLead: v && v.objectives.length ? Math.round((100 * v.teamAhead) / v.objectives.length) : null,
    jungleCsAt3: f?.early.jungleCsAt3 ?? null,
    level6SpikeDeaths: f ? f.early.level6SpikeDeaths : null,
    firstClearGankDeaths: f ? f.early.firstClearGankDeaths : null,
    baronPowerPlay: f && f.baronPowerPlay.length ? Math.round(f.baronPowerPlay.reduce((s, b) => s + b.gold, 0) / f.baronPowerPlay.length) : null,
    ...Object.fromEntries(CHALLENGE_KEYS.map((k) => [k, f?.challenges[k] ?? null])) as Record<ChallengeKey, number | null>,
  }
}
export const FIGURE_METRICS = ['goldDiff10', 'xpDiff10', 'csDiff10', 'xpDiff15', 'csDiff15', 'firstRecallSec', 'firstRecallSpent', 'recallSpent', 'visionObjWards', 'visionObjLead',
  'jungleCsAt3', 'level6SpikeDeaths', 'firstClearGankDeaths', 'baronPowerPlay', ...CHALLENGE_KEYS] as const
export type FigureMetric = (typeof FIGURE_METRICS)[number]
