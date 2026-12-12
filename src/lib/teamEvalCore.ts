import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import type { TrialRole } from './trials'
import { defaultTeamGrid, type EvalRound, type EvalScore, type NewEvalRound, type TeamGrid, type TeamGridCriterion, type TeamGridFamily } from './teamEval'

/**
 * Team-play grid and player evaluations (12/12, migration 20261220100000): Supabase calls shared by the desktop and
 * the web. The rights are the server's (RLS): the grid is read by every member and written by the owner and the head
 * coach; the rounds are read by the staff, written by the trials' managers, their scores by their author only; the
 * player reads their visible rounds through my_team_evaluations(), without the author.
 * Before the migration: the default grid, no rounds; the writes answer NOT_AVAILABLE.
 */

const missing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || e.code === '42883' || /does not exist|schema cache/i.test(e.message ?? ''))
const notAvailable = (e: { code?: string; message?: string } | null | undefined, what: string): never => {
  if (missing(e)) throw new Error('NOT_AVAILABLE')
  return fail(e as never, what)
}

interface FamilyRow { key: string; label: string; position: number; archived_at: string | null }
interface CriterionRow { key: string; family_key: string; label: string; lane_labels: Record<string, string> | null; lanes: string[] | null; position: number; archived_at: string | null }

/** The group's grid; the default one when nothing is stored (or before the migration). */
export async function getTeamGrid(sb: SupabaseClient, groupId: string): Promise<TeamGrid> {
  const [f, c] = await Promise.all([
    sb.from('team_eval_families').select('key, label, position, archived_at').eq('group_id', groupId),
    sb.from('team_eval_criteria').select('key, family_key, label, lane_labels, lanes, position, archived_at').eq('group_id', groupId),
  ])
  if (missing(f.error) || missing(c.error)) return defaultTeamGrid()
  if (f.error) fail(f.error, 'read grid')
  if (c.error) fail(c.error, 'read grid')
  const families = (f.data ?? []) as FamilyRow[]
  if (families.length === 0) return defaultTeamGrid()
  return {
    custom: true,
    families: families.map((r) => ({ key: r.key, label: r.label, position: r.position, archived: !!r.archived_at })),
    criteria: ((c.data ?? []) as CriterionRow[]).map((r) => ({
      key: r.key, family: r.family_key, label: r.label, laneLabels: (r.lane_labels as TeamGridCriterion['laneLabels']) ?? null,
      lanes: (r.lanes as TrialRole[] | null) ?? null, position: r.position, archived: !!r.archived_at,
    })),
  }
}

const famRow = (groupId: string, x: TeamGridFamily) => ({ group_id: groupId, key: x.key, label: x.label.trim(), position: x.position, archived_at: x.archived ? new Date().toISOString() : null })
const critRow = (groupId: string, x: TeamGridCriterion) => ({
  group_id: groupId, key: x.key, family_key: x.family, label: x.label.trim(),
  lane_labels: x.laneLabels && Object.keys(x.laneLabels).length ? Object.fromEntries(Object.entries(x.laneLabels).map(([k, v]) => [k, (v ?? '').trim()])) : null,
  lanes: x.lanes && x.lanes.length ? x.lanes : null, position: x.position, archived_at: x.archived ? new Date().toISOString() : null,
})

/**
 * Saves the grid: inserts what is new, updates what changed (keys never change; a removed row is archived, never
 * deleted). The first save of a group copies the default grid with the same keys.
 */
export async function saveTeamGrid(sb: SupabaseClient, groupId: string, next: TeamGrid): Promise<void> {
  const current = await getTeamGrid(sb, groupId)
  const before = current.custom ? current : { custom: false, families: [], criteria: [] }
  const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b)
  const strip = (r: Record<string, unknown>) => { const { archived_at, ...rest } = r; return { ...rest, archived: archived_at != null } }

  // Families first (the criteria point at them).
  const famNew = next.families.filter((f) => !before.families.some((b) => b.key === f.key))
  const famChanged = next.families.filter((f) => { const b = before.families.find((x) => x.key === f.key); return b && !same(strip(famRow(groupId, b)), strip(famRow(groupId, f))) })
  if (famNew.length) { const { error } = await sb.from('team_eval_families').insert(famNew.map((f) => famRow(groupId, f))); if (error) notAvailable(error, 'save grid') }
  for (const f of famChanged) {
    const { error } = await sb.from('team_eval_families').update({ label: f.label.trim(), position: f.position, archived_at: f.archived ? new Date().toISOString() : null }).eq('group_id', groupId).eq('key', f.key)
    if (error) notAvailable(error, 'save grid')
  }
  const critNew = next.criteria.filter((c) => !before.criteria.some((b) => b.key === c.key))
  const critChanged = next.criteria.filter((c) => { const b = before.criteria.find((x) => x.key === c.key); return b && !same(strip(critRow(groupId, b)), strip(critRow(groupId, c))) })
  if (critNew.length) { const { error } = await sb.from('team_eval_criteria').insert(critNew.map((c) => critRow(groupId, c))); if (error) notAvailable(error, 'save grid') }
  await Promise.all(critChanged.map(async (c) => {
    const { group_id: _g, key: _k, ...patch } = critRow(groupId, c)
    const { error } = await sb.from('team_eval_criteria').update(patch).eq('group_id', groupId).eq('key', c.key)
    if (error) notAvailable(error, 'save grid')
  }))
}

interface RoundRow { id: string; group_id: string; player_id: string; lane: TrialRole | null; visible_to_player: boolean; note: string | null; created_by: string | null; created_at: string; player_eval_scores?: Array<{ criterion: string; score: number; note: string | null }> }

const toRound = (r: RoundRow): EvalRound => ({
  id: r.id, groupId: r.group_id, playerId: r.player_id, lane: r.lane, visible: r.visible_to_player, note: r.note,
  createdBy: r.created_by, createdAt: r.created_at, scores: (r.player_eval_scores ?? []).map((s) => ({ criterion: s.criterion, score: s.score, note: s.note })),
})

/** The staff's view: every round of a player (or of several), newest first, with their scores. */
export async function listPlayerEvals(sb: SupabaseClient, groupId: string, playerIds: string[]): Promise<EvalRound[]> {
  if (playerIds.length === 0) return []
  const { data, error } = await sb.from('player_eval_rounds')
    .select('id, group_id, player_id, lane, visible_to_player, note, created_by, created_at, player_eval_scores (criterion, score, note)')
    .eq('group_id', groupId).in('player_id', playerIds).order('created_at', { ascending: false }).limit(2000)
  if (missing(error)) return []
  if (error) fail(error, 'list evaluations')
  return ((data ?? []) as RoundRow[]).map(toRound)
}

/** A new evaluation and its scores (the round is removed again if the scores are refused). */
export async function createPlayerEval(sb: SupabaseClient, groupId: string, input: NewEvalRound): Promise<string> {
  const { data, error } = await sb.from('player_eval_rounds')
    .insert({ group_id: groupId, player_id: input.playerId, lane: input.lane, visible_to_player: input.visible, note: input.note?.trim() || null })
    .select('id').single()
  if (error) notAvailable(error, 'create evaluation')
  const id = (data as { id: string }).id
  if (input.scores.length) {
    const { error: e2 } = await sb.from('player_eval_scores').insert(input.scores.map((s) => ({ round_id: id, criterion: s.criterion, score: s.score, note: s.note?.trim() || null })))
    if (e2) { await sb.from('player_eval_rounds').delete().eq('id', id); fail(e2, 'save scores') }
  }
  return id
}

/** Visibility (the author or a roster manager), note and lane (the author only, AUTHOR_ONLY otherwise). */
export async function updatePlayerEval(sb: SupabaseClient, roundId: string, patch: { visible?: boolean; note?: string | null; lane?: TrialRole | null }): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.visible !== undefined) row.visible_to_player = patch.visible
  if (patch.note !== undefined) row.note = patch.note?.trim() || null
  if (patch.lane !== undefined) row.lane = patch.lane
  if (Object.keys(row).length === 0) return
  const { data, error } = await sb.from('player_eval_rounds').update(row).eq('id', roundId).select('id')
  if (error?.message?.includes('AUTHOR_ONLY')) throw new Error('AUTHOR_ONLY')
  if (error) notAvailable(error, 'update evaluation')
  if (!data || (data as unknown[]).length === 0) throw new Error('FORBIDDEN')
}

/** The author replaces their scores (removed criteria deleted, the others upserted). */
export async function setPlayerEvalScores(sb: SupabaseClient, roundId: string, scores: EvalScore[]): Promise<void> {
  const { data: cur, error } = await sb.from('player_eval_scores').select('criterion').eq('round_id', roundId)
  if (error) notAvailable(error, 'read scores')
  const keep = new Set(scores.map((s) => s.criterion))
  const gone = ((cur ?? []) as Array<{ criterion: string }>).map((r) => r.criterion).filter((k) => !keep.has(k))
  if (gone.length) { const { error: e } = await sb.from('player_eval_scores').delete().eq('round_id', roundId).in('criterion', gone); if (e) fail(e, 'save scores') }
  if (scores.length) {
    const { error: e } = await sb.from('player_eval_scores').upsert(scores.map((s) => ({ round_id: roundId, criterion: s.criterion, score: s.score, note: s.note?.trim() || null })), { onConflict: 'round_id,criterion' })
    if (e) fail(e, 'save scores')
  }
}

export async function deletePlayerEval(sb: SupabaseClient, roundId: string): Promise<void> {
  const { data, error } = await sb.from('player_eval_rounds').delete().eq('id', roundId).select('id')
  if (error) notAvailable(error, 'delete evaluation')
  if (!data || (data as unknown[]).length === 0) throw new Error('FORBIDDEN')
}

interface MyRow { round_id: string; evaluated_at: string; lane: TrialRole | null; round_note: string | null; criterion: string | null; score: number | null; score_note: string | null }

/** The player's own visible evaluations, signed « le staff » (no author: createdBy null). */
export async function myTeamEvals(sb: SupabaseClient, groupId: string, myUserId: string): Promise<EvalRound[]> {
  const { data, error } = await sb.rpc('my_team_evaluations', { p_group: groupId })
  if (missing(error)) return []
  if (error) fail(error, 'my evaluations')
  const rounds = new Map<string, EvalRound>()
  for (const r of (data ?? []) as MyRow[]) {
    const cur = rounds.get(r.round_id) ?? { id: r.round_id, groupId, playerId: myUserId, lane: r.lane, visible: true, note: r.round_note, createdBy: null, createdAt: r.evaluated_at, scores: [] }
    // A round without any score comes as one row with a null criterion: the round is kept, with its note.
    if (r.criterion != null && r.score != null) cur.scores.push({ criterion: r.criterion, score: r.score, note: r.score_note })
    rounds.set(r.round_id, cur)
  }
  return [...rounds.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
