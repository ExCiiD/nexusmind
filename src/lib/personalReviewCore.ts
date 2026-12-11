/**
 * « Faire mon propre bilan » (Mon plan, 10/12/2026): a personal review the player writes and redoes every few weeks.
 * Five parts, in the user's own words:
 *   1. Rétrospection — LP won or lost since the last review (computed), and why, nuanced, in the player's words.
 *   2. Faits de jeu — what the player noticed, grouped under headings (« LANING PHASE », « MANQUE D'IMPACT »…).
 *   3. Points à travailler — Ascend suggests which fundamentals of the personal assessment each fact touches; the
 *      player picks the links himself.
 *   4. Focus — the KPIs to prioritise in sessions: KPIs of the fundamentals list, or KPIs the engine cannot measure
 *      (« comment aborder un teamfight »), judged by the player or a coach.
 *   5. Plan — what to work on, from when and for how long (deadlines).
 * The latest finished review gives the objectives of the sessions Ascend starts by itself.
 *
 * Pure: no database, no Electron, no React. Stored as JSON text columns of PersonalReview (prisma/schema.prisma).
 */
import type { FundamentalCategory } from './constants/fundamentals'
import { MAX_CUSTOM_OBJECTIVES, MAX_OBJECTIVE_LENGTH } from './customObjectives'

export const REVIEW_LIMITS = {
  retroText: 2000,
  groups: 8,
  groupTitle: 80,
  factsPerGroup: 12,
  factText: 300,
  linksPerFact: 6,
  focus: 8,
  focusText: 160,
  plan: 6,
  planNote: 300,
  maxWeeks: 12,
} as const

export type ReviewStatus = 'draft' | 'done'
export type FocusJudge = 'ascend' | 'self' | 'coach'

export interface Retrospective {
  /** What went well: the LP the player earned himself. */
  wentWell: string
  /** What cost LP and depended on the player. */
  costMe: string
  /** What did not depend on him (said once, without making it the whole story). */
  outsideControl: string
}

export interface GameFact {
  id: string
  text: string
  /** Fundamentals the player linked this fact to (his choice, never filled by Ascend alone). */
  fundamentalIds: string[]
}

export interface FactGroup {
  id: string
  title: string
  facts: GameFact[]
}

export interface FocusItem {
  id: string
  /** A fundamental of the list; null for a free KPI not tied to one. */
  fundamentalId: string | null
  /** A KPI of that fundamental; null for a free KPI (then `text` says what it is). */
  kpiId: string | null
  text: string | null
  /** Who judges it: Ascend's own measures (only where the engine has one), the player, or a coach. */
  judge: FocusJudge
}

export interface PlanItem {
  id: string
  fundamentalId: string
  /** KPIs of the focus to prioritise for this fundamental. */
  kpiIds: string[]
  /** Free KPIs of the focus (their FocusItem ids) to work with it. */
  focusIds: string[]
  /** Local day YYYY-MM-DD. */
  startOn: string
  weeks: number
  note: string
}

export interface PersonalReviewContent {
  retrospective: Retrospective
  groups: FactGroup[]
  /** « Où en es-tu ? » (DECISIONS 10/12): fundamentalId → score 1-10, only the fundamentals linked to the points. */
  assessment: Record<string, number>
  focus: FocusItem[]
  plan: PlanItem[]
}

export const EMPTY_RETRO: Retrospective = { wentWell: '', costMe: '', outsideControl: '' }

export function emptyContent(): PersonalReviewContent {
  return { retrospective: { ...EMPTY_RETRO }, groups: [], assessment: {}, focus: [], plan: [] }
}

// ─────────────────────────────────────────────────────────────── parsing ──

const ID = /^[A-Za-z0-9_-]{1,64}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/

function json(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw
  if (!raw) return null
  try { return JSON.parse(raw) } catch { return null }
}
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const ids = (v: unknown, max: number) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, max) : [])

export function parseRetrospective(raw: unknown): Retrospective {
  const v = json(raw) as Record<string, unknown> | null
  if (!v || typeof v !== 'object') return { ...EMPTY_RETRO }
  return {
    wentWell: str(v.wentWell, REVIEW_LIMITS.retroText),
    costMe: str(v.costMe, REVIEW_LIMITS.retroText),
    outsideControl: str(v.outsideControl, REVIEW_LIMITS.retroText),
  }
}

export function parseGroups(raw: unknown): FactGroup[] {
  const v = json(raw)
  if (!Array.isArray(v)) return []
  return v.slice(0, REVIEW_LIMITS.groups).flatMap((g: any) => {
    if (!g || typeof g.id !== 'string' || !ID.test(g.id)) return []
    const facts = Array.isArray(g.facts) ? g.facts.slice(0, REVIEW_LIMITS.factsPerGroup).flatMap((f: any) => {
      if (!f || typeof f.id !== 'string' || !ID.test(f.id)) return []
      return [{ id: f.id, text: str(f.text, REVIEW_LIMITS.factText), fundamentalIds: ids(f.fundamentalIds, REVIEW_LIMITS.linksPerFact) }]
    }) : []
    return [{ id: g.id, title: str(g.title, REVIEW_LIMITS.groupTitle), facts }]
  })
}

export function parseFocus(raw: unknown): FocusItem[] {
  const v = json(raw)
  if (!Array.isArray(v)) return []
  return v.slice(0, REVIEW_LIMITS.focus).flatMap((f: any) => {
    if (!f || typeof f.id !== 'string' || !ID.test(f.id)) return []
    const fundamentalId = typeof f.fundamentalId === 'string' && ID.test(f.fundamentalId) ? f.fundamentalId : null
    const kpiId = typeof f.kpiId === 'string' && ID.test(f.kpiId) ? f.kpiId : null
    const text = typeof f.text === 'string' && f.text.trim() ? f.text.slice(0, REVIEW_LIMITS.focusText) : null
    if (!kpiId && !text) return []
    const judge: FocusJudge = f.judge === 'ascend' || f.judge === 'coach' ? f.judge : 'self'
    return [{ id: f.id, fundamentalId, kpiId, text: kpiId ? null : text, judge }]
  })
}

export function parsePlan(raw: unknown): PlanItem[] {
  const v = json(raw)
  if (!Array.isArray(v)) return []
  return v.slice(0, REVIEW_LIMITS.plan).flatMap((p: any) => {
    if (!p || typeof p.id !== 'string' || !ID.test(p.id) || typeof p.fundamentalId !== 'string' || !ID.test(p.fundamentalId)) return []
    const weeks = Number.isFinite(p.weeks) ? Math.min(REVIEW_LIMITS.maxWeeks, Math.max(1, Math.round(p.weeks))) : 2
    return [{
      id: p.id, fundamentalId: p.fundamentalId, kpiIds: ids(p.kpiIds, 10), focusIds: ids(p.focusIds, REVIEW_LIMITS.focus),
      startOn: typeof p.startOn === 'string' && DAY.test(p.startOn) ? p.startOn : '', weeks, note: str(p.note, REVIEW_LIMITS.planNote),
    }]
  })
}

/** Scores 1-10 by fundamental (bad entries dropped, at most 6). */
export function parseAssessment(raw: unknown): Record<string, number> {
  const v = json(raw)
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, number> = {}
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!ID.test(k) || typeof n !== 'number' || !Number.isFinite(n)) continue
    out[k] = Math.min(10, Math.max(1, Math.round(n)))
    if (Object.keys(out).length >= MAX_ASSESSED) break
  }
  return out
}

/** The JSON columns of a stored review, read back (bad entries dropped). */
export function parseContent(row: { retrospective?: unknown; facts?: unknown; assessment?: unknown; focus?: unknown; plan?: unknown }): PersonalReviewContent {
  return {
    retrospective: parseRetrospective(row.retrospective),
    groups: parseGroups(row.facts),
    assessment: parseAssessment(row.assessment),
    focus: parseFocus(row.focus),
    plan: parsePlan(row.plan),
  }
}

/** The JSON columns to store (parsed again first: what is stored is always valid). */
export function serializeContent(c: PersonalReviewContent): { retrospective: string; facts: string; assessment: string; focus: string; plan: string } {
  return {
    retrospective: JSON.stringify(parseRetrospective(c.retrospective)),
    facts: JSON.stringify(parseGroups(c.groups)),
    assessment: JSON.stringify(parseAssessment(c.assessment ?? {})),
    focus: JSON.stringify(parseFocus(c.focus)),
    plan: JSON.stringify(parsePlan(c.plan)),
  }
}

/** A short random id. `random` injected by the tests. */
export function newReviewItemId(prefix: string, random: () => number = Math.random): string {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789'
  return `${prefix}-` + Array.from({ length: 8 }, () => abc[Math.floor(random() * abc.length)]).join('')
}

// ──────────────────────────────────────────────────────────────────── LP ──

export interface RankReadingLite {
  /** rankCore.ladderScore. */
  ladder: number
  wins: number
  losses: number
  /** epoch ms. */
  at: number
}

export interface LpSince {
  /** LP won (negative: lost). Null when either end is unknown (unranked, never read). */
  delta: number | null
  /** What the count starts from: the previous review, the first rank reading of the season, or nothing. */
  from: 'review' | 'season' | null
  /** epoch ms of the starting point. */
  since: number | null
  /** Ranked games, wins and losses in between (from the readings' win/loss counters); null when unknown. */
  games: number | null
  wins: number | null
  losses: number | null
}

/**
 * LP since the last review. The previous finished review froze the player's Solo/Duo rank when it was finished; with no
 * previous review, the first reading of the season stands in (« depuis le … »). Win/loss counters going backwards
 * (a new season, a reset) give no game count.
 */
export function lpSinceLastReview(previous: RankReadingLite | null, seasonFirst: RankReadingLite | null, current: RankReadingLite | null): LpSince {
  const start = previous ?? seasonFirst
  const from = previous ? 'review' as const : seasonFirst ? 'season' as const : null
  if (!start || !current) return { delta: null, from, since: start?.at ?? null, games: null, wins: null, losses: null }
  const wins = current.wins - start.wins
  const losses = current.losses - start.losses
  const counted = wins >= 0 && losses >= 0
  return {
    delta: current.ladder - start.ladder,
    from,
    since: start.at,
    games: counted ? wins + losses : null,
    wins: counted ? wins : null,
    losses: counted ? losses : null,
  }
}

// ─────────────────────────────────────────────────────── retrospective ──

export type NuanceHint = 'addWentWell' | 'addCostMe' | 'onlyOutside'

/**
 * Gentle nudges for a nuanced retrospective (« ne pas être full défaitiste ou full ego »): what you did well and what
 * cost you LP both belong in it, and what did not depend on you never stands alone. Empty when the three are balanced
 * or nothing is written yet.
 */
export function nuanceHints(r: Retrospective): NuanceHint[] {
  const has = (s: string) => s.trim().length >= 3
  if (!has(r.wentWell) && !has(r.costMe) && !has(r.outsideControl)) return []
  const out: NuanceHint[] = []
  if (has(r.outsideControl) && !has(r.costMe) && !has(r.wentWell)) return ['onlyOutside']
  if (!has(r.wentWell)) out.push('addWentWell')
  if (!has(r.costMe)) out.push('addCostMe')
  return out
}

// ───────────────────────────────────────────────── suggestions (engine) ──

/** Lowercase, accents stripped, apostrophes and punctuation as spaces: « Meurs de GANKS » → « meurs de ganks ». */
export function normalizeText(s: string): string {
  return ` ${s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9+]+/g, ' ').trim()} `
}

interface SuggestionRule {
  /** Tested on the normalized text (padded with spaces, so \b-like ' x' works). */
  re: RegExp
  /** What the rule recognised, shown under the suggestion (« gank »). */
  cue: string
  links: Array<{ f: string; w: number; kpis: string[] }>
}

/**
 * The engine's reading of a written fact: LoL words (French and English, the jargon stays English) → fundamentals of
 * the personal assessment and their KPIs (src/lib/constants/fundamentals.ts). Plain data: a new cue = one line.
 */
export const SUGGESTION_RULES: SuggestionRule[] = [
  { re: / (meur|mort|die|dies|dying|death|deaths|deces|feed)\w*/, cue: 'death', links: [
    { f: 'tempo', w: 2, kpis: ['death_regulation'] },
    { f: 'aggression_calibration', w: 2, kpis: ['resource_check_before_commit', 'jungle_respect_in_aggression'] },
    { f: 'trades', w: 1, kpis: ['losing_trade_recognition'] },
    { f: 'positioning', w: 1, kpis: ['overextend_awareness'] },
  ] },
  { re: / (gank|ganks|ganke|ganker|ganked|dive|dives|dived|plonge)\w*/, cue: 'gank', links: [
    { f: 'jungle_tracking', w: 3, kpis: ['jungler_prediction', 'position_adjustment'] },
    { f: 'weak_strong_side', w: 2, kpis: ['weak_side_safety', 'dive_respect'] },
    { f: 'vision_setup', w: 2, kpis: ['early_warding', 'lane_specific_warding'] },
    { f: 'map_awareness', w: 1, kpis: ['mia_reaction'] },
    { f: 'gank_effectiveness', w: 1, kpis: ['gank_setup', 'gank_execution'] },
  ] },
  { re: / (trade|trades|trading|echange|harass|poke)\w*/, cue: 'trade', links: [
    { f: 'trades', w: 3, kpis: ['trade_pattern', 'trade_timing', 'losing_trade_recognition'] },
    { f: 'spacing', w: 2, kpis: ['trade_distance'] },
    { f: 'aggression_calibration', w: 1, kpis: ['trade_windows'] },
  ] },
  { re: / (wave|waves|vague|vagues|freeze|slow push|fast push|push|crash|bounce|thinning)\w*/, cue: 'wave', links: [
    { f: 'wave_management', w: 3, kpis: ['wave_state_awareness', 'wave_manipulation_execution'] },
    { f: 'wave_management_objectives', w: 1, kpis: ['crash_timing_precision'] },
  ] },
  { re: / (rate|rates|rater|perd|perds|miss|missed|missing|lose|losing)\w* (pas mal de |beaucoup de |des |de |my |the |a lot of |many )?(waves|wave|vagues|cs|farm|sbires|minions)/, cue: 'waves ratées', links: [
    { f: 'csing_pathing', w: 3, kpis: ['wave_catch_rate', 'downtime_optimization'] },
    { f: 'lane_assignment', w: 1, kpis: ['assignment_awareness'] },
  ] },
  { re: / (cs|farm|farming|last hit|sbires|minions|gold|golds|xp|po|ressources)\b/, cue: 'gold / xp', links: [
    { f: 'csing_pathing', w: 2, kpis: ['cs_per_min', 'wave_catch_rate', 'last_hit_accuracy'] },
    { f: 'level_up_timers', w: 1, kpis: ['xp_lead_maintenance'] },
  ] },
  { re: / (tempo|late|en retard|retard|trop tard|too late|timing)\b/, cue: 'tempo', links: [
    { f: 'tempo', w: 3, kpis: ['accelerate_timing', 'reset_timing', 'sequence_chaining'] },
    { f: 'decision_making', w: 1, kpis: ['game_clock_reading'] },
    { f: 'recall_timing', w: 1, kpis: ['objective_sync_recall'] },
  ] },
  { re: / (objectif|objectifs|objective|objectives|drake|drakes|dragon|dragons|baron|nashor|herald|heraut|grub|grubs|larves|atakhan|soul|ame)\b/, cue: 'objectifs', links: [
    { f: 'decision_making', w: 2, kpis: ['objective_priority', 'game_clock_reading'] },
    { f: 'wave_management_objectives', w: 2, kpis: ['objective_prep_timing', 'reset_sync_after_setup'] },
    { f: 'vision_control', w: 1, kpis: ['objective_vision'] },
    { f: 'tempo', w: 1, kpis: ['reset_timing'] },
  ] },
  { re: / (lane assignment|assignment|assignement|attribution|side lane|sidelane|split|splitpush|split push|pressure side|pressure|first|cote|side)\b/, cue: 'lane assignment', links: [
    { f: 'lane_assignment', w: 3, kpis: ['assignment_awareness', 'pressure_distribution', 'objective_side_assignment'] },
    { f: 'rotation_positioning', w: 1, kpis: ['rotation_tempo', 'side_lane_fog'] },
  ] },
  { re: / (tp|teleport|teleportation|teleporte)\b/, cue: 'TP', links: [
    { f: 'summoner_spells', w: 3, kpis: ['tp_macro'] },
    { f: 'lane_assignment', w: 1, kpis: ['objective_side_assignment'] },
    { f: 'decision_making', w: 1, kpis: ['commit_vs_reset'] },
  ] },
  { re: / (teamfight|teamfights|tf|fight|fights|combat|combats|engage|skirmish|escarmouche)\w*/, cue: 'teamfight', links: [
    { f: 'prefight_positioning', w: 2, kpis: ['arrival_positioning', 'safe_angle'] },
    { f: 'threat_assessment', w: 2, kpis: ['primary_threat_id', 'focus_target'] },
    { f: 'role_identification', w: 2, kpis: ['role_clarity', 'role_execution'] },
    { f: 'positioning', w: 1, kpis: ['threat_line_awareness'] },
    { f: 'cd_management_fights', w: 1, kpis: ['patience', 'key_cd_tracking'] },
  ] },
  { re: / (impact\w*|carry|carries|fall down|fall off|falloff|fell off|win condition|wincon|condition de victoire|scaling|snowball\w*)\b/, cue: 'impact', links: [
    { f: 'wincon_identification', w: 3, kpis: ['adapting_wincon', 'snowball_vs_scale', 'resource_allocation'] },
    { f: 'decision_making', w: 2, kpis: ['risk_reward_assessment', 'numbers_advantage_play'] },
    { f: 'tempo', w: 1, kpis: ['accelerate_timing'] },
  ] },
  { re: / (laning|lane|phase de lane|laning phase|early)\b/, cue: 'laning', links: [
    { f: 'trades', w: 1, kpis: ['trade_pattern'] },
    { f: 'matchup_knowledge', w: 1, kpis: ['adaptation', 'level_one_plan'] },
    { f: 'wave_management', w: 1, kpis: ['wave_state_awareness'] },
  ] },
  { re: / (match up|matchup|match ups|matchups|counter|counters|rune|runes)\b/, cue: 'matchup', links: [
    { f: 'matchup_knowledge', w: 3, kpis: ['pregame_research', 'adaptation', 'rune_setup_accuracy'] },
    { f: 'champion_identity', w: 1, kpis: ['matchup_archetypes'] },
  ] },
  { re: / (vision|ward|wards|warding|pink|pinks|control ward|balise|balises|trinket)\w*/, cue: 'vision', links: [
    { f: 'vision_setup', w: 2, kpis: ['early_warding', 'ward_timing'] },
    { f: 'vision_control', w: 2, kpis: ['objective_vision', 'vision_denial'] },
  ] },
  { re: / (recall|recalls|back|backs|rappel|reset|resets)\b/, cue: 'recall', links: [
    { f: 'recall_timing', w: 3, kpis: ['recall_window', 'item_spike_recall'] },
    { f: 'tempo', w: 1, kpis: ['reset_timing'] },
  ] },
  { re: / (tilt|tilte|mental|frustr|rage|flame|enerv|nerveux|stress|fatigue|motivation)\w*/, cue: 'mental', links: [
    { f: 'resilience', w: 3, kpis: ['tilt_management', 'mistake_reset_speed'] },
    { f: 'fortitude', w: 2, kpis: ['discipline_under_frustration', 'mental_endurance'] },
  ] },
  { re: / (ping|pings|comm|communication|call|calls|shotcall|shotcalling|timer|timers)\b/, cue: 'communication', links: [
    { f: 'shotcalling_communication', w: 3, kpis: ['info_sharing', 'ping_clarity', 'timer_callouts'] },
  ] },
  { re: / (meca|mecanique|mecaniques|mechanic|mechanics|combo|combos|skillshot|skillshots|missclick|misclick|kite|kiting)\w*/, cue: 'mécanique', links: [
    { f: 'mastery', w: 3, kpis: ['combo_execution', 'mechanical_consistency'] },
    { f: 'spacing', w: 1, kpis: ['skillshot_dodging', 'kiting_patterns'] },
  ] },
  { re: / (item|items|build|builds|stuff|objet|objets|itemisation|itemization)\b/, cue: 'build', links: [
    { f: 'itemization', w: 3, kpis: ['situational_builds', 'defensive_item_timing'] },
  ] },
  { re: / (position|positionnement|positioning|placement|caught|catch|catche|facecheck|face check|overextend|surextension|overstay)\w*/, cue: 'positionnement', links: [
    { f: 'positioning', w: 3, kpis: ['overextend_awareness', 'threat_line_awareness'] },
    { f: 'rotation_positioning', w: 1, kpis: ['catch_prevention'] },
    { f: 'map_awareness', w: 1, kpis: ['threat_anticipation'] },
  ] },
  { re: / (agressi\w*|aggressi\w*|aggro|int|inting|force|forcer|forcing|all in|allin)\b/, cue: 'agressivité', links: [
    { f: 'aggression_calibration', w: 3, kpis: ['all_in_timing', 'disengage_judgment', 'resource_check_before_commit'] },
    { f: 'limits_knowledge', w: 1, kpis: ['enemy_spike_respect'] },
  ] },
  { re: / (roam|roams|roamer|roaming)\b/, cue: 'roam', links: [
    { f: 'roam_gank_timing', w: 3, kpis: ['priority_recognition', 'roam_cost_assessment', 'wave_prep_before_roam'] },
  ] },
  { re: / (minimap|map awareness|carte|mia|missing)\b/, cue: 'minimap', links: [
    { f: 'map_awareness', w: 3, kpis: ['minimap_frequency', 'mia_reaction'] },
  ] },
  { re: / (jungle|jungler|jungle tracking|tracking|track)\b/, cue: 'jungle tracking', links: [
    { f: 'jungle_tracking', w: 2, kpis: ['jungler_prediction', 'camp_deduction'] },
  ] },
  { re: / (flash|cooldown|cooldowns|cd|cds|summ|summs|sorts d invocateur|ignite|exhaust)\b/, cue: 'cooldowns', links: [
    { f: 'cooldown_tracking', w: 2, kpis: ['enemy_summs_tracking', 'window_punishment'] },
    { f: 'summoner_spells', w: 1, kpis: ['flash_timing'] },
  ] },
  { re: / (level|levels|niveau|niveaux|lvl ?[0-9]*|spike|spikes|pic|pics|powerspike|powerspikes)\b/, cue: 'spikes', links: [
    { f: 'level_up_timers', w: 2, kpis: ['level_2_spike', 'level_6_spike'] },
    { f: 'limits_knowledge', w: 1, kpis: ['power_spike_awareness'] },
  ] },
  { re: / (pool|champion pool|one trick|otp|picks|pick|draft|blind)\b/, cue: 'pool', links: [
    { f: 'pool_coherence', w: 2, kpis: ['blind_pick_safety', 'depth_over_width'] },
    { f: 'champion_identity', w: 1, kpis: ['draft_role_understanding'] },
  ] },
  { re: / (pv|hp|mana|potion|potions|sustain)\b/, cue: 'ressources', links: [
    { f: 'resource_management', w: 3, kpis: ['hp_management', 'mana_management'] },
  ] },
  { re: / (decision|decisions|choix|macro|mid game|late game|midgame|lategame)\b/, cue: 'macro', links: [
    { f: 'decision_making', w: 2, kpis: ['commit_vs_reset', 'risk_reward_assessment'] },
  ] },
]

/** Words of a heading that point at a family of fundamentals (a fact under « LANING PHASE » leans to the lane). */
const HEADING_FAMILIES: Array<{ re: RegExp; family: string }> = [
  { re: / (laning|lane|early|phase de lane)\b/, family: 'early_game_laning' },
  { re: / (macro|mid game|late game|midgame|lategame|impact|tempo|objectif|objectifs|objective|objectives|fall down|fall off)\b/, family: 'mid_late_macro' },
  { re: / (teamfight|teamfights|tf|fight|fights|combat|combats)\w*/, family: 'teamfighting' },
  { re: / (mental|tilt)\w*/, family: 'general_mental' },
  { re: / (micro|meca|mecanique|mechanics)\w*/, family: 'micro' },
]

/** Fundamentals the engine measures on its own (electron/main/assistant/problems.ts: a problem with a driverMetric). */
export const ENGINE_MEASURED_FUNDAMENTALS = ['trades', 'tempo', 'csing_pathing', 'vision_control', 'map_awareness'] as const

export function isEngineMeasured(fundamentalId: string | null): boolean {
  return !!fundamentalId && (ENGINE_MEASURED_FUNDAMENTALS as readonly string[]).includes(fundamentalId)
}

export interface FundamentalSuggestion {
  fundamentalId: string
  score: number
  /** KPIs of that fundamental the fact points at, most relevant first. */
  kpiIds: string[]
  /** What the engine recognised in the text (rule cues), for « pourquoi ». */
  cues: string[]
}

/** A personal-assessment score (1-10, SkillSlider) at or under this counts as weak. */
export const LOW_ASSESSMENT = 4

export interface SuggestOptions {
  /** The heading the fact sits under. */
  heading?: string
  /** Latest personal assessment: fundamentalId → score 1-10. A low score nudges its fundamental up. */
  assessment?: Record<string, number>
  /** Fundamental → its family (category) id, from the fundamentals list. */
  familyOf?: Record<string, string>
  /** Fundamental → its names (French and English, labelIndex): a fact that names a fundamental scores it 2 more. */
  labels?: Record<string, string[]>
  limit?: number
}

/**
 * The fundamentals a written fact touches, best first. Each rule the text matches adds its weights; the heading adds
 * one point to the fundamentals of its family when they already match; a weak self-assessment (≤ 4/10) adds half a point.
 * Never more than `limit` (4). Empty when nothing is recognised: the player links it himself.
 */
export function suggestFundamentals(text: string, opts: SuggestOptions = {}): FundamentalSuggestion[] {
  const body = normalizeText(text)
  const heading = normalizeText(opts.heading ?? '')
  const acc = new Map<string, { score: number; kpis: Map<string, number>; cues: Set<string> }>()
  const add = (rule: SuggestionRule, factor: number) => {
    for (const l of rule.links) {
      const e = acc.get(l.f) ?? { score: 0, kpis: new Map(), cues: new Set() }
      e.score += l.w * factor
      l.kpis.forEach((k, i) => e.kpis.set(k, (e.kpis.get(k) ?? 0) + (l.w * factor) / (i + 1)))
      e.cues.add(rule.cue)
      acc.set(l.f, e)
    }
  }
  for (const rule of SUGGESTION_RULES) if (rule.re.test(body)) add(rule, 1)
  const families = HEADING_FAMILIES.filter((h) => h.re.test(heading)).map((h) => h.family)
  for (const [fid, e] of acc) {
    if (opts.familyOf && families.includes(opts.familyOf[fid])) e.score += 1
    const s = opts.assessment?.[fid]
    if (typeof s === 'number' && s <= LOW_ASSESSMENT) e.score += 0.5
  }
  // A fact that names the fundamental itself (« tempo », « wave management »): the player already said where it belongs.
  for (const [fid, names] of Object.entries(opts.labels ?? {})) {
    if (!names.some((n) => n.trim().length >= 4 && body.includes(normalizeText(n)))) continue
    const e = acc.get(fid) ?? { score: 0, kpis: new Map<string, number>(), cues: new Set<string>() }
    e.score += 2
    e.cues.add(names[0])
    acc.set(fid, e)
  }
  return [...acc.entries()]
    .map(([fundamentalId, e]) => ({
      fundamentalId,
      score: Math.round(e.score * 10) / 10,
      kpiIds: [...e.kpis.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 3),
      cues: [...e.cues],
    }))
    .sort((a, b) => b.score - a.score || a.fundamentalId.localeCompare(b.fundamentalId))
    .slice(0, opts.limit ?? 4)
}

export function familyIndex(categories: FundamentalCategory[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of categories) for (const f of c.fundamentals) out[f.id] = c.id
  return out
}

/** Fundamental → its names in every list given (French and English), for SuggestOptions.labels. */
export function labelIndex(...lists: FundamentalCategory[][]): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const list of lists) for (const c of list) for (const f of c.fundamentals) {
    const names = (out[f.id] ??= [])
    if (!names.includes(f.label)) names.push(f.label)
  }
  return out
}

/** Every KPI id of a fundamental (its own and its subcategories'). */
export function kpiIdsOf(categories: FundamentalCategory[], fundamentalId: string): string[] {
  for (const c of categories) {
    const f = c.fundamentals.find((x) => x.id === fundamentalId)
    if (f) return [...f.kpis.map((k) => k.id), ...(f.subcategories ?? []).flatMap((s) => s.kpis.map((k) => k.id))]
  }
  return []
}

export interface WorkPoint {
  fundamentalId: string
  /** Facts the player linked to it. */
  factIds: string[]
  /** The engine's suggested KPIs for those facts, most frequent first. */
  kpiIds: string[]
}

/**
 * « Points à travailler »: the fundamentals the player linked his facts to, most linked first, each with the KPIs the
 * engine suggests for those facts. Only the player's links count; a suggestion he did not keep is not a point.
 */
export function workPoints(groups: FactGroup[], suggestionsOf: (fact: GameFact, group: FactGroup) => FundamentalSuggestion[]): WorkPoint[] {
  const acc = new Map<string, { factIds: string[]; kpis: Map<string, number> }>()
  for (const g of groups) for (const fact of g.facts) {
    if (!fact.text.trim()) continue
    const sugg = suggestionsOf(fact, g)
    for (const fid of fact.fundamentalIds) {
      const e = acc.get(fid) ?? { factIds: [] as string[], kpis: new Map<string, number>() }
      e.factIds.push(fact.id)
      sugg.find((s) => s.fundamentalId === fid)?.kpiIds.forEach((k, i) => e.kpis.set(k, (e.kpis.get(k) ?? 0) + 3 - i))
      acc.set(fid, e)
    }
  }
  return [...acc.entries()]
    .map(([fundamentalId, e]) => ({ fundamentalId, factIds: e.factIds, kpiIds: [...e.kpis.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k) }))
    .sort((a, b) => b.factIds.length - a.factIds.length || a.fundamentalId.localeCompare(b.fundamentalId))
}

// ──────────────────────────────────────────────────────────────── plan ──

/** Local YYYY-MM-DD of `startOn` + weeks × 7 − 1 days (the last day of the window). '' when there is no start. */
export function planDeadline(startOn: string, weeks: number): string {
  if (!DAY.test(startOn)) return ''
  const [y, m, d] = startOn.split('-').map(Number)
  const end = new Date(y, m - 1, d + Math.max(1, weeks) * 7 - 1)
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`
}

export type PlanPhase = 'upcoming' | 'current' | 'past'

export function planPhase(item: Pick<PlanItem, 'startOn' | 'weeks'>, today: string): PlanPhase {
  if (!DAY.test(item.startOn)) return 'current'
  if (today < item.startOn) return 'upcoming'
  return today > planDeadline(item.startOn, item.weeks) ? 'past' : 'current'
}

// ─────────────────────────────────────────────────────── steps / done ──

export type ReviewStep = 'retro' | 'facts' | 'points' | 'assess' | 'focus' | 'plan'
export const REVIEW_STEPS: ReviewStep[] = ['retro', 'facts', 'points', 'assess', 'focus', 'plan']

/** « Où en es-tu ? » re-scores at most this many fundamentals (DECISIONS 10/12: 3 to 6). */
export const MAX_ASSESSED = 6

export const MIN_ASSESSED = 3

/**
 * The fundamentals « Où en es-tu ? » re-scores (3 to 6): the ones the player linked his facts to, most linked first;
 * then the ones he already scored here; then, under 3, the `fill` list (the page's suggestions: fundamentals the
 * engine read in the facts, then the weakest of the last assessment).
 */
export function assessTargets(groups: FactGroup[], fill: string[] = [], assessed: Record<string, number> = {}): string[] {
  const count = new Map<string, number>()
  for (const g of groups) for (const f of g.facts) if (f.text.trim()) for (const id of f.fundamentalIds) count.set(id, (count.get(id) ?? 0) + 1)
  const out = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id)
  if (out.length === 0) return []
  for (const id of Object.keys(assessed)) if (!out.includes(id)) out.push(id)
  for (const id of fill) if (out.length < MIN_ASSESSED && !out.includes(id)) out.push(id)
  return out.slice(0, MAX_ASSESSED)
}

/**
 * Starting scores of « Où en es-tu ? »: what the stats suggest (coach:suggested-scores), else the last assessment, else
 * nothing (the player scores it). A score already given in this review is kept.
 */
export function prefillAssessment(targets: string[], current: Record<string, number>, suggested: Record<string, number>, previous: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const id of targets) {
    const v = current[id] ?? suggested[id] ?? previous[id]
    if (typeof v === 'number') out[id] = Math.min(10, Math.max(1, Math.round(v)))
  }
  return out
}

/** The complete assessment to store when a review is finished: the last one, with the fundamentals re-scored here. */
export function mergedAssessment(previous: Record<string, number>, rescored: Record<string, number>): Record<string, number> {
  return { ...previous, ...rescored }
}

/** What still blocks a step (empty = the step is complete). Finishing the review needs every step complete. */
export function stepIssues(step: ReviewStep, c: PersonalReviewContent): string[] {
  const facts = c.groups.flatMap((g) => g.facts).filter((f) => f.text.trim())
  switch (step) {
    case 'retro':
      return c.retrospective.wentWell.trim() || c.retrospective.costMe.trim() || c.retrospective.outsideControl.trim() ? [] : ['retroEmpty']
    case 'facts':
      return facts.length > 0 ? [] : ['noFact']
    case 'points':
      return facts.some((f) => f.fundamentalIds.length > 0) ? [] : ['noLink']
    case 'assess': {
      const targets = assessTargets(c.groups, [], c.assessment ?? {})
      if (targets.length === 0) return ['noLink']
      if (!targets.every((id) => typeof c.assessment?.[id] === 'number')) return ['notAssessed']
      return targets.length >= MIN_ASSESSED ? [] : ['tooFewAssessed']
    }
    case 'focus':
      return c.focus.length > 0 ? [] : ['noFocus']
    case 'plan': {
      if (c.plan.length === 0) return ['noPlan']
      return c.plan.every((p) => DAY.test(p.startOn)) ? [] : ['noStart']
    }
  }
}

export function canFinish(c: PersonalReviewContent): boolean {
  return REVIEW_STEPS.every((s) => stepIssues(s, c).length === 0)
}

// ────────────────────────────────────────────── automatic session goals ──

export interface AutoSessionGoals {
  objectiveIds: string[]
  selectedKpiIds: string[]
  customObjectives: Array<{ id: string; text: string; source: 'player'; fundamentalIds?: string[] }>
}

/**
 * The objectives of a session Ascend starts by itself, from the latest finished review: the fundamentals of the plan
 * items running today (none running: the ones starting next, else every plan item), the KPIs prioritised for them,
 * and the free KPIs of the focus (judged by the player or a coach) as written objectives. Null when the review gives
 * nothing to work on.
 */
export function autoSessionGoals(c: PersonalReviewContent, today: string, labelOf: (focus: FocusItem) => string = (f) => f.text ?? ''): AutoSessionGoals | null {
  if (c.plan.length === 0 && c.focus.length === 0) return null
  const current = c.plan.filter((p) => planPhase(p, today) === 'current')
  const upcoming = c.plan.filter((p) => planPhase(p, today) === 'upcoming').sort((a, b) => a.startOn.localeCompare(b.startOn))
  const items = current.length ? current : upcoming.length ? upcoming.filter((p) => p.startOn === upcoming[0].startOn) : c.plan
  const fundamentals = [...new Set(items.map((p) => p.fundamentalId))]
  const kpis = new Set(items.flatMap((p) => p.kpiIds))
  // No plan yet: the focus alone.
  if (items.length === 0) {
    for (const f of c.focus) {
      if (f.fundamentalId && !fundamentals.includes(f.fundamentalId)) fundamentals.push(f.fundamentalId)
      if (f.kpiId) kpis.add(f.kpiId)
    }
  }
  const freeIds = new Set(items.flatMap((p) => p.focusIds))
  const free = c.focus.filter((f) => !f.kpiId && (items.length === 0 || freeIds.has(f.id) || (f.fundamentalId && fundamentals.includes(f.fundamentalId))))
  const customObjectives = free.slice(0, MAX_CUSTOM_OBJECTIVES).flatMap((f) => {
    const text = labelOf(f).trim().slice(0, MAX_OBJECTIVE_LENGTH)
    if (!text) return []
    return [{ id: `pr-${f.id}`.slice(0, 64), text, source: 'player' as const, ...(f.fundamentalId ? { fundamentalIds: [f.fundamentalId] } : {}) }]
  })
  if (fundamentals.length === 0 && kpis.size === 0 && customObjectives.length === 0) return null
  return { objectiveIds: fundamentals.slice(0, 6), selectedKpiIds: [...kpis].slice(0, 12), customObjectives }
}

// ──────────────────────────────────────────────────────── IPC shapes ──

/** A stored review as the screens read it (electron/main/ipc/personalReview.ipc.ts). */
export interface PersonalReviewRow {
  id: string
  status: ReviewStatus
  content: PersonalReviewContent
  /** Solo/Duo rank frozen when the review was finished. */
  rank: { tier: string; division: string | null; lp: number } | null
  lpDelta: number | null
  lpFrom: 'review' | 'season' | null
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface PersonalReviewContext {
  lp: LpSince
  /** The Solo/Duo rank now (null: unranked, no Riot ID, or never read). */
  current: { tier: string; division: string | null; lp: number } | null
  /** Latest personal assessment (Réévaluation): fundamentalId → score 1-10. */
  assessment: Record<string, number>
  assessedAt: string | null
  /** Revue UX 11/12: what the games of the period suggest for the Rétrospection chips (empty: too few games). */
  signals?: RetroSignal[]
}

// ─────────────────────────────────────────── Rétrospection chips (11/12) ──

/**
 * Revue UX (DECISIONS 11/12, « puces pré-remplies »): one suggestion of the Rétrospection, read from the games of the
 * period. `key` picks the sentence (personalReview.retro.signal.<key>), `params` fill it; `tag` names a mistake tag.
 */
export interface RetroSignal {
  side: 'wentWell' | 'costMe'
  key: 'csUp' | 'csDown' | 'deathsDown' | 'deathsUp' | 'visionUp' | 'visionDown' | 'winrateHigh' | 'winStreak' | 'lossStreak' | 'tiltAfterLosses' | 'mistake'
  params: Record<string, string | number>
  tag?: { slug: string; label: string }
}

export interface SignalGame { win: boolean; deaths: number; cs: number; visionScore: number; duration: number; endAt: number }

const per = (games: SignalGame[], f: (g: SignalGame) => number) => {
  const mins = games.reduce((s, g) => s + Math.max(g.duration, 60) / 60, 0)
  return mins > 0 ? games.reduce((s, g) => s + f(g), 0) / mins : 0
}
const avg = (games: SignalGame[], f: (g: SignalGame) => number) => (games.length ? games.reduce((s, g) => s + f(g), 0) / games.length : 0)
const round1 = (x: number) => Math.round(x * 10) / 10

/**
 * The chips of the Rétrospection: what improved or got worse against the games just before the period, the streaks, the
 * games after two losses in a row, and the mistake tags that came back most. Needs 5 games in the period (else nothing:
 * no chip is better than a chip read from 2 games). At most 5 per side, strongest first.
 */
export function retroSignals(period: SignalGame[], before: SignalGame[], mistakes: Array<{ slug: string; label: string; count: number }>): RetroSignal[] {
  if (period.length < 5) return []
  const games = [...period].sort((a, b) => a.endAt - b.endAt)
  const good: Array<RetroSignal & { w: number }> = []
  const bad: Array<RetroSignal & { w: number }> = []
  const comparable = before.length >= 5
  if (comparable) {
    const cs = [per(before, (g) => g.cs), per(games, (g) => g.cs)]
    if (cs[1] - cs[0] >= 0.3) good.push({ side: 'wentWell', key: 'csUp', params: { from: round1(cs[0]), to: round1(cs[1]) }, w: 3 })
    if (cs[0] - cs[1] >= 0.3) bad.push({ side: 'costMe', key: 'csDown', params: { from: round1(cs[0]), to: round1(cs[1]) }, w: 3 })
    const d = [avg(before, (g) => g.deaths), avg(games, (g) => g.deaths)]
    if (d[0] - d[1] >= 0.5) good.push({ side: 'wentWell', key: 'deathsDown', params: { from: round1(d[0]), to: round1(d[1]) }, w: 4 })
    if (d[1] - d[0] >= 0.5) bad.push({ side: 'costMe', key: 'deathsUp', params: { from: round1(d[0]), to: round1(d[1]) }, w: 4 })
    const v = [per(before, (g) => g.visionScore), per(games, (g) => g.visionScore)]
    if (v[1] - v[0] >= 0.15) good.push({ side: 'wentWell', key: 'visionUp', params: { from: round1(v[0]), to: round1(v[1]) }, w: 2 })
    if (v[0] - v[1] >= 0.15) bad.push({ side: 'costMe', key: 'visionDown', params: { from: round1(v[0]), to: round1(v[1]) }, w: 2 })
  }
  const wins = games.filter((g) => g.win).length
  const wr = Math.round((wins / games.length) * 100)
  if (wr >= 55) good.push({ side: 'wentWell', key: 'winrateHigh', params: { wr, games: games.length }, w: 5 })
  let best = 0; let worst = 0; let run = 0; let lossRun = 0
  for (const g of games) {
    run = g.win ? run + 1 : 0
    lossRun = g.win ? 0 : lossRun + 1
    best = Math.max(best, run)
    worst = Math.max(worst, lossRun)
  }
  if (best >= 3) good.push({ side: 'wentWell', key: 'winStreak', params: { n: best }, w: 1 })
  if (worst >= 3) bad.push({ side: 'costMe', key: 'lossStreak', params: { n: worst }, w: 2 })
  // Games played right after two losses in a row (the tilt test): 3 at least, won under 40 %.
  const afterTwo = games.filter((_, i) => i >= 2 && !games[i - 1].win && !games[i - 2].win)
  if (afterTwo.length >= 3) {
    const r = Math.round((afterTwo.filter((g) => g.win).length / afterTwo.length) * 100)
    if (r < 40) bad.push({ side: 'costMe', key: 'tiltAfterLosses', params: { wr: r, games: afterTwo.length }, w: 3 })
  }
  for (const m of [...mistakes].filter((x) => x.count >= 3).sort((a, b) => b.count - a.count).slice(0, 3)) {
    bad.push({ side: 'costMe', key: 'mistake', params: { count: m.count }, tag: { slug: m.slug, label: m.label }, w: 6 + m.count / 100 })
  }
  const pick = (xs: Array<RetroSignal & { w: number }>) => xs.sort((a, b) => b.w - a.w).slice(0, 5).map(({ w: _w, ...s }) => s)
  return [...pick(good), ...pick(bad)]
}

/** A Rétrospection text read as its lines (« – » or « • » bullets stripped, empty lines dropped). */
export function retroLines(text: string): string[] {
  return text.split('\n').map((l) => l.replace(/^\s*[-–•]\s*/, '').trim()).filter(Boolean)
}

/** Adds the sentence as a new line, or removes it when it is already there (a chip toggled). */
export function toggleRetroLine(text: string, line: string): string {
  const lines = text.split('\n').filter((l) => l.trim())
  const at = lines.findIndex((l) => l.replace(/^\s*[-–•]\s*/, '').trim() === line)
  if (at >= 0) lines.splice(at, 1)
  else lines.push(`– ${line}`)
  return lines.join('\n')
}

export interface PersonalReviewApi {
  personalReviewList?: () => Promise<PersonalReviewRow[]>
  personalReviewContext?: (reviewId?: string | null) => Promise<PersonalReviewContext | null>
  personalReviewSave?: (input: { id?: string | null; content: PersonalReviewContent; finish?: boolean }) => Promise<PersonalReviewRow>
  personalReviewDelete?: (reviewId: string) => Promise<boolean>
  /** DECISIONS 10/12: why a full reassessment is offered now (null: not now), and the coaches' open requests. */
  reassessmentStatus?: () => Promise<{ reason: 'coach' | 'split' | 'sixWeeks' | 'never' | null; lastFullAt: string | null; requests: Array<{ taskId: string; groupId: string }> } | null>
  reassessmentSnooze?: () => Promise<boolean>
  /** A coach asks a player of the group for a full reassessment (a task). */
  reassessmentRequest?: (groupId: string, playerId: string, lang: string) => Promise<string>
}
