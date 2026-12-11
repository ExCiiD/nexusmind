/**
 * Drafter lot 7 (SPEC_DRAFTER_11-12.md, 6.1, 6.2, 6.4): the team's answer library (threat → answers → synergies) and its
 * compositions, shared by the desktop, the web and the draft room (lot 8, web/src/draft/). Tables: draft_answers and
 * draft_compositions (migration 20261216000000_draft_answers.sql).
 *
 * - Types and pure reads: what the room's help bubbles (lot 8) import. No React, no window, no network.
 * - The same refusals as the server (answersProblem, compositionProblem), so the editor says why before saving.
 * - Edition helpers for the compositions: a link is stored on one side only and counts both ways.
 * - Storage (Supabase client passed in): one row per threat, so two coaches editing two champions never overwrite each
 *   other. A save names the row's updated_at it started from: a row changed meanwhile gives DRAFT_LIBRARY_CONFLICT.
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export type AnswerKind = 'counter' | 'ban' | 'neutralize'
export const ANSWER_KINDS: readonly AnswerKind[] = ['counter', 'ban', 'neutralize']
export type CompLane = 'TOP' | 'JUNGLE' | 'MID' | 'ADC' | 'SUPPORT'
export const COMP_LANES: readonly CompLane[] = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
/** flex = passe-partout (goes with everything, the default), situational = depends on a linked pick. */
export type PickKind = 'flex' | 'situational'

export const LIBRARY_LIMITS = {
  answers: 8, synergies: 5, note: 200, alternatives: 4, links: 8, irreplaceableMin: 1, irreplaceableMax: 3,
  priorityBans: 5, compThreats: 6, name: 60, threatsPerGroup: 300, compositionsPerGroup: 40,
} as const

export interface ChampionNote { champion: string; note?: string | null }
export type DraftSynergy = ChampionNote
export interface DraftAnswer { champion: string; kind: AnswerKind; note?: string | null; synergies: DraftSynergy[] }
/** One row of draft_answers: a threatening champion of the library and its answers. */
export interface DraftThreat {
  id: string
  groupId: string
  champion: string
  answers: DraftAnswer[]
  note: string | null
  updatedAt: string
  updatedBy: string | null
}

export interface CompPick { champion: string; kind: PickKind; links: string[] }
export interface CompLaneEntry extends CompPick { lane: CompLane; irreplaceable: boolean; alternatives: CompPick[] }
export interface DraftComposition {
  id: string
  groupId: string
  /** null = a general composition (every opponent). */
  opponentKey: string | null
  name: string
  note: string | null
  active: boolean
  position: number
  champions: CompLaneEntry[]
  priorityBans: ChampionNote[]
  threats: ChampionNote[]
  updatedAt: string
  updatedBy: string | null
}
export type DraftCompositionInput = Pick<DraftComposition, 'opponentKey' | 'name' | 'note' | 'active' | 'position' | 'champions' | 'priorityBans' | 'threats'>

export interface DraftLibrary { threats: DraftThreat[]; compositions: DraftComposition[] }

// ──────────────────────────────────────────────────────────── parsing (defensive: rows come from the network)

const KEY = /^[A-Za-z0-9]{1,32}$/
export const isChampionKey = (v: unknown): v is string => typeof v === 'string' && KEY.test(v)
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})

function parseNotes(v: unknown): ChampionNote[] {
  return arr(v).map(obj).filter((e) => isChampionKey(e.champion)).map((e) => ({ champion: e.champion as string, note: str(e.note) }))
}
function parsePick(e: Record<string, unknown>): CompPick {
  return { champion: e.champion as string, kind: e.kind === 'situational' ? 'situational' : 'flex', links: arr(e.links).filter(isChampionKey) }
}

export function parseThreatRow(r: any): DraftThreat {
  return {
    id: String(r.id), groupId: String(r.group_id), champion: String(r.champion), note: str(r.note),
    updatedAt: String(r.updated_at ?? ''), updatedBy: str(r.updated_by),
    answers: arr(r.answers).map(obj).filter((a) => isChampionKey(a.champion)).map((a) => ({
      champion: a.champion as string,
      kind: (ANSWER_KINDS as readonly unknown[]).includes(a.kind) ? a.kind as AnswerKind : 'counter',
      note: str(a.note),
      synergies: parseNotes(a.synergies),
    })),
  }
}

export function parseCompositionRow(r: any): DraftComposition {
  const champions = arr(r.champions).map(obj).filter((e) => (COMP_LANES as readonly unknown[]).includes(e.lane) && isChampionKey(e.champion))
    .map((e): CompLaneEntry => ({
      ...parsePick(e), lane: e.lane as CompLane, irreplaceable: e.irreplaceable === true,
      alternatives: arr(e.alternatives).map(obj).filter((a) => isChampionKey(a.champion)).map(parsePick),
    }))
  champions.sort((a, b) => COMP_LANES.indexOf(a.lane) - COMP_LANES.indexOf(b.lane))
  return {
    id: String(r.id), groupId: String(r.group_id), opponentKey: str(r.opponent_key), name: String(r.name ?? ''), note: str(r.note),
    active: r.active === true, position: Number(r.position ?? 0), champions,
    priorityBans: parseNotes(r.priority_bans), threats: parseNotes(r.threats),
    updatedAt: String(r.updated_at ?? ''), updatedBy: str(r.updated_by),
  }
}

// ──────────────────────────────────────────────────────────── pure reads (lot 8 imports these)

/** The library row of a threat, or null. */
export function threatOf(lib: Pick<DraftLibrary, 'threats'>, champion: string): DraftThreat | null {
  return lib.threats.find((t) => t.champion === champion) ?? null
}
/** The answers to a threat (empty when the champion is not in the library). */
export function answersOf(lib: Pick<DraftLibrary, 'threats'>, threat: string): DraftAnswer[] {
  return threatOf(lib, threat)?.answers ?? []
}
/** The synergies of one answer to one threat. */
export function synergiesOf(lib: Pick<DraftLibrary, 'threats'>, threat: string, answer: string): DraftSynergy[] {
  return answersOf(lib, threat).find((a) => a.champion === answer)?.synergies ?? []
}

/** Every pick of a composition (starters then alternatives) with its lane. */
export function compPicks(comp: Pick<DraftComposition, 'champions'>): Array<CompPick & { lane: CompLane; starter: boolean; irreplaceable: boolean }> {
  return comp.champions.flatMap((e) => [
    { champion: e.champion, kind: e.kind, links: e.links, lane: e.lane, starter: true, irreplaceable: e.irreplaceable },
    ...e.alternatives.map((a) => ({ ...a, lane: e.lane, starter: false, irreplaceable: false })),
  ])
}
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
/** The checked pairs of a composition, both ways (a link is stored once). */
export function linkedPairs(comp: Pick<DraftComposition, 'champions'>): Set<string> {
  const out = new Set<string>()
  for (const p of compPicks(comp)) for (const l of p.links) out.add(pairKey(p.champion, l))
  return out
}
export function isLinked(comp: Pick<DraftComposition, 'champions'>, a: string, b: string): boolean {
  return linkedPairs(comp).has(pairKey(a, b))
}
/** The champions checked with one pick, both ways. */
export function partnersOf(comp: Pick<DraftComposition, 'champions'>, champion: string): string[] {
  const out: string[] = []
  for (const p of compPicks(comp)) {
    if (p.champion === champion) out.push(...p.links)
    else if (p.links.includes(champion)) out.push(p.champion)
  }
  return [...new Set(out)]
}
/** The linked lanes of a pick: the lanes of its partners (both ways). */
export function linkedLanesOf(comp: Pick<DraftComposition, 'champions'>, champion: string): CompLane[] {
  const lane = new Map(compPicks(comp).map((p) => [p.champion, p.lane]))
  return COMP_LANES.filter((l) => partnersOf(comp, champion).some((c) => lane.get(c) === l))
}
/**
 * 6.5: two champions of the composition, on two lanes, are incompatible in one case only: neither is flex, the lane of one
 * is a linked lane of the other, and the pair is not checked. A champion outside the composition is never incompatible.
 */
export function pairIncompatible(comp: Pick<DraftComposition, 'champions'>, a: string, b: string): boolean {
  const picks = new Map(compPicks(comp).map((p) => [p.champion, p]))
  const pa = picks.get(a), pb = picks.get(b)
  if (!pa || !pb || pa.lane === pb.lane || pa.kind === 'flex' || pb.kind === 'flex') return false
  if (isLinked(comp, a, b)) return false
  return linkedLanesOf(comp, a).includes(pb.lane) || linkedLanesOf(comp, b).includes(pa.lane)
}
/** The compositions the room may use (decision C2): active ones, general or tied to this opponent, in the coach's order. */
export function roomCompositions(comps: DraftComposition[], opponentKey: string | null): DraftComposition[] {
  return comps.filter((c) => c.active && (c.opponentKey === null || (opponentKey !== null && c.opponentKey === opponentKey)))
    .sort((a, b) => a.position - b.position)
}
/** « Jinx → Alistar ou Braum » lines of the editor: each situational pick with the links stored on its side. */
export function linkSummary(comp: Pick<DraftComposition, 'champions'>): Array<{ champion: string; partners: string[] }> {
  return compPicks(comp).filter((p) => p.kind === 'situational' && p.links.length).map((p) => ({ champion: p.champion, partners: p.links }))
}

/** How many threats lists (e.g. the preparations of lot 11) name each champion: the « N adversaires » mark. */
export function threatListCounts(lists: ReadonlyArray<ReadonlyArray<{ champion: string }>>): Map<string, number> {
  const out = new Map<string, number>()
  for (const l of lists) for (const c of new Set(l.map((x) => x.champion))) out.set(c, (out.get(c) ?? 0) + 1)
  return out
}

// ──────────────────────────────────────────────────────────── the server's refusals, client side

export function answersProblem(threat: string, answers: DraftAnswer[]): string | null {
  if (!isChampionKey(threat)) return 'CHAMPION'
  if (answers.length > LIBRARY_LIMITS.answers) return 'SIZE'
  const seen = new Set<string>()
  for (const a of answers) {
    if (!isChampionKey(a.champion)) return 'CHAMPION'
    if (a.champion === threat) return 'SELF'
    if (seen.has(a.champion)) return 'DUPLICATE'
    seen.add(a.champion)
    if (!ANSWER_KINDS.includes(a.kind)) return 'KIND'
    if ((a.note ?? '').length > LIBRARY_LIMITS.note) return 'NOTE'
    if (a.synergies.length > LIBRARY_LIMITS.synergies) return 'SIZE'
    const syn = new Set<string>()
    for (const s of a.synergies) {
      if (!isChampionKey(s.champion)) return 'CHAMPION'
      if ((s.note ?? '').length > LIBRARY_LIMITS.note) return 'NOTE'
      if (s.champion === a.champion) return 'SELF'
      if (syn.has(s.champion)) return 'DUPLICATE'
      syn.add(s.champion)
    }
  }
  return null
}

function notesProblem(list: ChampionNote[], n: number): string | null {
  if (list.length > n) return 'SIZE'
  const seen = new Set<string>()
  for (const e of list) {
    if (!isChampionKey(e.champion)) return 'CHAMPION'
    if ((e.note ?? '').length > LIBRARY_LIMITS.note) return 'NOTE'
    if (seen.has(e.champion)) return 'DUPLICATE'
    seen.add(e.champion)
  }
  return null
}

/** Same order of checks as private.draft_composition_problem. */
export function compositionProblem(c: Pick<DraftComposition, 'champions' | 'priorityBans' | 'threats' | 'name' | 'note'>): string | null {
  const lanes = new Set(c.champions.map((e) => e.lane))
  if (c.champions.length !== 5 || lanes.size !== 5 || ![...lanes].every((l) => COMP_LANES.includes(l))) return 'LANES'
  let irr = 0
  for (const e of c.champions) {
    if (!isChampionKey(e.champion)) return 'CHAMPION'
    if (e.alternatives.length > LIBRARY_LIMITS.alternatives) return 'SIZE'
    if (e.irreplaceable) {
      irr++
      if (e.alternatives.length) return 'IRREPLACEABLE_ALTERNATIVES'
      if (e.kind !== 'flex') return 'IRREPLACEABLE_SITUATIONAL'
    }
    for (const a of e.alternatives) if (!isChampionKey(a.champion)) return 'CHAMPION'
  }
  if (irr < LIBRARY_LIMITS.irreplaceableMin || irr > LIBRARY_LIMITS.irreplaceableMax) return 'IRREPLACEABLES'
  const picks = compPicks(c)
  const seen = new Set<string>()
  for (const p of picks) { if (seen.has(p.champion)) return 'DUPLICATE'; seen.add(p.champion) }
  const byChamp = new Map(picks.map((p) => [p.champion, p]))
  for (const p of picks) {
    if (p.kind === 'flex') { if (p.links.length) return 'FLEX_LINKED'; continue }
    const degree = p.links.length + picks.filter((x) => x.links.includes(p.champion)).length
    if (degree < 1) return 'SITUATIONAL_UNLINKED'
    if (degree > LIBRARY_LIMITS.links) return 'SIZE'
    const own = new Set<string>()
    for (const l of p.links) {
      if (!isChampionKey(l)) return 'CHAMPION'
      if (own.has(l)) return 'PAIR_TWICE'
      own.add(l)
      const target = byChamp.get(l)
      if (!target) return 'LINK_OUTSIDE'
      if (target.lane === p.lane) return 'LINK_SAME_LANE'
      if (target.kind !== 'situational') return 'LINK_TO_FLEX'
      if (target.links.includes(p.champion)) return 'PAIR_TWICE'
    }
  }
  return notesProblem(c.priorityBans, LIBRARY_LIMITS.priorityBans) ?? notesProblem(c.threats, LIBRARY_LIMITS.compThreats)
    ?? (c.name.trim().length < 1 || c.name.trim().length > LIBRARY_LIMITS.name ? 'NAME' : null)
    ?? ((c.note ?? '').length > LIBRARY_LIMITS.note ? 'NOTE' : null)
}

// ──────────────────────────────────────────────────────────── composition edition (pure, return a new list)

type Lanes = CompLaneEntry[]
const mapPicks = (lanes: Lanes, f: (p: CompPick, lane: CompLane) => CompPick): Lanes =>
  lanes.map((e) => ({ ...e, ...f(e, e.lane), lane: e.lane, irreplaceable: e.irreplaceable, alternatives: e.alternatives.map((a) => f(a, e.lane)) }))

/** Checks or unchecks a pair. The link is removed from both sides, then stored once on `a` when checked. */
export function setLinked(lanes: Lanes, a: string, b: string, on: boolean): Lanes {
  const cleared = mapPicks(lanes, (p) => (p.champion === a ? { ...p, links: p.links.filter((x) => x !== b) }
    : p.champion === b ? { ...p, links: p.links.filter((x) => x !== a) } : p))
  return on ? mapPicks(cleared, (p) => (p.champion === a ? { ...p, links: [...p.links, b] } : p)) : cleared
}
/** A pick turned flex loses its links, both ways (a flex pick is never the target of a link). */
export function setPickKind(lanes: Lanes, champion: string, kind: PickKind): Lanes {
  const next = mapPicks(lanes, (p) => (p.champion === champion ? { ...p, kind, links: kind === 'flex' ? [] : p.links } : p))
  return kind === 'flex' ? mapPicks(next, (p) => ({ ...p, links: p.links.filter((x) => x !== champion) })) : next
}
/** Irreplaceable: no alternative, always flex (decision C1). */
export function setIrreplaceable(lanes: Lanes, lane: CompLane, on: boolean): Lanes {
  const entry = lanes.find((e) => e.lane === lane)
  if (!entry) return lanes
  let next = on ? setPickKind(lanes, entry.champion, 'flex') : lanes
  if (on) for (const a of entry.alternatives) next = removePick(next, a.champion)
  return next.map((e) => (e.lane === lane ? { ...e, irreplaceable: on } : e))
}
/** Removes a champion (an alternative, or a starter replaced by its first alternative) and every link to it. */
export function removePick(lanes: Lanes, champion: string): Lanes {
  const out = lanes.map((e) => {
    if (e.champion === champion) {
      const [first, ...rest] = e.alternatives
      return first ? { ...e, ...first, alternatives: rest } : { ...e, champion: '', kind: 'flex' as PickKind, links: [] }
    }
    return { ...e, alternatives: e.alternatives.filter((a) => a.champion !== champion) }
  })
  return mapPicks(out, (p) => ({ ...p, links: p.links.filter((x) => x !== champion) }))
}
/** Puts a champion on a lane: the starter when the lane is empty, else a flex alternative. */
export function addPick(lanes: Lanes, lane: CompLane, champion: string): Lanes {
  return lanes.map((e) => {
    if (e.lane !== lane) return e
    if (!e.champion) return { ...e, champion, kind: 'flex', links: [] }
    return { ...e, alternatives: [...e.alternatives, { champion, kind: 'flex', links: [] }] }
  })
}
export function emptyLanes(): Lanes {
  return COMP_LANES.map((lane) => ({ lane, champion: '', kind: 'flex', links: [], irreplaceable: false, alternatives: [] }))
}

// ──────────────────────────────────────────────────────────── storage

const THREAT_COLS = 'id, group_id, champion, answers, note, updated_by, updated_at'
const COMP_COLS = 'id, group_id, opponent_key, name, note, active, position, champions, priority_bans, threats, updated_by, updated_at'

export class DraftLibraryError extends Error {
  constructor(public code: string, message?: string) { super(message ?? code) }
}
function fail(error: { message?: string; code?: string } | null, what: string): never {
  const m = /(DRAFT_(?:ANSWERS|COMP)_[A-Z_]+|DRAFT_LIBRARY_LIMIT)/.exec(error?.message ?? '')
  if (m) throw new DraftLibraryError(m[1])
  if (error?.code === '42501' || /row-level security|permission denied/i.test(error?.message ?? '')) throw new DraftLibraryError('FORBIDDEN')
  if (error?.code === '42P01' || error?.code === 'PGRST205' || /does not exist|schema cache/i.test(error?.message ?? '')) throw new DraftLibraryError('MISSING_TABLE', `${what}: ${error?.message ?? 'missing table'} (42P01)`)
  throw new DraftLibraryError('UNKNOWN', `${what}: ${error?.message ?? 'error'}`)
}

const toAnswersJson = (answers: DraftAnswer[]) => answers.map((a) => ({
  champion: a.champion, kind: a.kind, ...(a.note ? { note: a.note } : {}),
  synergies: a.synergies.map((s) => ({ champion: s.champion, ...(s.note ? { note: s.note } : {}) })),
}))
const toNotesJson = (l: ChampionNote[]) => l.map((e) => ({ champion: e.champion, ...(e.note ? { note: e.note } : {}) }))
const toCompRow = (c: DraftCompositionInput) => ({
  opponent_key: c.opponentKey, name: c.name.trim(), note: c.note || null, active: c.active, position: c.position,
  champions: c.champions.map((e) => ({
    lane: e.lane, champion: e.champion, irreplaceable: e.irreplaceable, kind: e.kind, links: e.links,
    alternatives: e.alternatives.map((a) => ({ champion: a.champion, kind: a.kind, links: a.links })),
  })),
  priority_bans: toNotesJson(c.priorityBans), threats: toNotesJson(c.threats),
})

/** The whole library of a group (one request per table, read under the caller's RLS). */
export async function loadDraftLibrary(sb: SupabaseClient, groupId: string): Promise<DraftLibrary> {
  const [t, c] = await Promise.all([
    sb.from('draft_answers').select(THREAT_COLS).eq('group_id', groupId).order('champion').limit(LIBRARY_LIMITS.threatsPerGroup),
    sb.from('draft_compositions').select(COMP_COLS).eq('group_id', groupId).order('position').limit(LIBRARY_LIMITS.compositionsPerGroup),
  ])
  if (t.error) fail(t.error, 'draft answers')
  if (c.error) fail(c.error, 'draft compositions')
  return { threats: (t.data ?? []).map(parseThreatRow), compositions: (c.data ?? []).map(parseCompositionRow) }
}

export async function createThreat(sb: SupabaseClient, groupId: string, champion: string): Promise<DraftThreat> {
  const { data, error } = await sb.from('draft_answers').insert({ group_id: groupId, champion, answers: [] }).select(THREAT_COLS).single()
  if (error) {
    if (error.code === '23505') throw new DraftLibraryError('DRAFT_LIBRARY_EXISTS')
    fail(error, 'add threat')
  }
  return parseThreatRow(data)
}

/** Saves one threat's answers. `since` = the updated_at it was read at: a row changed meanwhile → DRAFT_LIBRARY_CONFLICT. */
export async function saveThreat(sb: SupabaseClient, id: string, patch: { answers: DraftAnswer[]; note: string | null }, since: string): Promise<DraftThreat> {
  const { data, error } = await sb.from('draft_answers').update({ answers: toAnswersJson(patch.answers), note: patch.note || null })
    .eq('id', id).eq('updated_at', since).select(THREAT_COLS)
  if (error) fail(error, 'save threat')
  if (!data?.length) throw new DraftLibraryError('DRAFT_LIBRARY_CONFLICT')
  return parseThreatRow(data[0])
}

export async function deleteThreat(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('draft_answers').delete().eq('id', id)
  if (error) fail(error, 'delete threat')
}

export async function createComposition(sb: SupabaseClient, groupId: string, input: DraftCompositionInput): Promise<DraftComposition> {
  const { data, error } = await sb.from('draft_compositions').insert({ group_id: groupId, ...toCompRow(input) }).select(COMP_COLS).single()
  if (error) fail(error, 'add composition')
  return parseCompositionRow(data)
}

export async function saveComposition(sb: SupabaseClient, id: string, input: DraftCompositionInput, since: string): Promise<DraftComposition> {
  const { data, error } = await sb.from('draft_compositions').update(toCompRow(input)).eq('id', id).eq('updated_at', since).select(COMP_COLS)
  if (error) fail(error, 'save composition')
  if (!data?.length) throw new DraftLibraryError('DRAFT_LIBRARY_CONFLICT')
  return parseCompositionRow(data[0])
}

export async function deleteComposition(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('draft_compositions').delete().eq('id', id)
  if (error) fail(error, 'delete composition')
}

/** The window.api slice (desktop: IPC to the main process, web: the same core on the web client). */
export interface DraftLibraryApi {
  draftLibraryLoad?: (groupId: string) => Promise<DraftLibrary>
  draftThreatCreate?: (groupId: string, champion: string) => Promise<DraftThreat>
  draftThreatSave?: (id: string, patch: { answers: DraftAnswer[]; note: string | null }, since: string) => Promise<DraftThreat>
  draftThreatDelete?: (id: string) => Promise<void>
  draftCompositionCreate?: (groupId: string, input: DraftCompositionInput) => Promise<DraftComposition>
  draftCompositionSave?: (id: string, input: DraftCompositionInput, since: string) => Promise<DraftComposition>
  draftCompositionDelete?: (id: string) => Promise<void>
}
