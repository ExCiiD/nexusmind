import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  GuestAddResult, GuestPlayer, NewGuestInput, NewTrialCandidateInput, NewTrialEvaluationInput, TrialCandidate,
  TrialCandidatePatch, TrialEvaluation, TrialRole, TrialStatus,
} from './trials'
import { fail } from './supabaseErrors'
import { addGuest, listGuestGames, listGuests, updateGuest } from './tryoutsCore'
import { gamesByGuest } from './tryoutsLogic'

/**
 * Recruitment trials (E10), same pattern as devPlanCore.ts. Purely server-side, staff-only: desktop and web call
 * these identically. 29/11/2026 (tryouts): 'invited' status, a trial file can point at a guest player (games found
 * with the team, merge when they join Ascend), decided_at. Read by owner, coach, manager, analyst, written by
 * owner, coach, manager (RLS of 20261129200000_tryouts_guests_lineup).
 */

interface CandidateRow {
  id: string; group_id: string; display_name: string; role: TrialCandidate['role']; user_id: string | null
  status: TrialStatus; period_start: string | null; period_end: string | null; notes: string | null
  guest_id?: string | null; decided_at?: string | null
  created_by: string | null; created_at: string; updated_at: string
}
interface EvaluationRow { id: string; candidate_id: string; criterion: string; score: number; note: string | null; created_by: string; created_at: string }

const BASE_SELECT = 'id, group_id, display_name, role, user_id, status, period_start, period_end, notes, created_by, created_at, updated_at'
const FULL_SELECT = `${BASE_SELECT}, guest_id, decided_at`
/** Ids per `.in()` request: keeps the query string well under URL limits. */
const IN_CHUNK = 100

const toEvaluation = (r: EvaluationRow): TrialEvaluation => ({
  id: r.id, candidateId: r.candidate_id, criterion: r.criterion, score: r.score, note: r.note,
  createdBy: r.created_by, createdAt: r.created_at,
})

/** All the evaluations of these candidates, in one request per 100 candidates (was one request per candidate). */
async function evaluationsOf(sb: SupabaseClient, ids: string[]): Promise<Map<string, TrialEvaluation[]>> {
  const out = new Map<string, TrialEvaluation[]>()
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await sb.from('trial_evaluations')
      .select('id, candidate_id, criterion, score, note, created_by, created_at')
      .in('candidate_id', ids.slice(i, i + IN_CHUNK)).order('created_at', { ascending: false })
    if (error) fail(error, 'evaluations')
    for (const r of data as EvaluationRow[]) {
      const list = out.get(r.candidate_id) ?? []
      list.push(toEvaluation(r))
      out.set(r.candidate_id, list)
    }
  }
  return out
}

export async function listCandidates(sb: SupabaseClient, groupId: string): Promise<TrialCandidate[]> {
  const query = (select: string) => sb.from('trial_candidates').select(select)
    .eq('group_id', groupId).order('status').order('created_at', { ascending: false })
  let res = await query(FULL_SELECT)
  // Before the tryouts migration: no guest_id / decided_at.
  if (res.error?.code === '42703') res = await query(BASE_SELECT)
  if (res.error) fail(res.error, 'list candidates')
  const rows = (res.data ?? []) as unknown as CandidateRow[]
  if (rows.length === 0) return []
  const withGuest = rows.some((r) => r.guest_id)
  const [evaluations, guests, games] = await Promise.all([
    evaluationsOf(sb, rows.map((r) => r.id)),
    withGuest ? listGuests(sb, groupId) : Promise.resolve([] as GuestPlayer[]),
    withGuest ? listGuestGames(sb, groupId) : Promise.resolve([]),
  ])
  const guestById = new Map(guests.map((g) => [g.id, g]))
  const gamesOf = gamesByGuest(games)
  return rows.map((c) => ({
    id: c.id, groupId: c.group_id, displayName: c.display_name, role: c.role, userId: c.user_id, status: c.status,
    periodStart: c.period_start, periodEnd: c.period_end, notes: c.notes,
    guestId: c.guest_id ?? null, guest: c.guest_id ? guestById.get(c.guest_id) ?? null : null,
    decidedAt: c.decided_at ?? null, games: c.guest_id ? gamesOf.get(c.guest_id) ?? [] : [],
    evaluations: evaluations.get(c.id) ?? [],
    createdBy: c.created_by, createdAt: c.created_at, updatedAt: c.updated_at,
  }))
}

export async function createCandidate(sb: SupabaseClient, groupId: string, input: NewTrialCandidateInput): Promise<string> {
  const row: Record<string, unknown> = {
    group_id: groupId, display_name: input.displayName, role: input.role,
    period_start: input.periodStart ?? null, period_end: input.periodEnd ?? null, notes: input.notes ?? null,
  }
  // Only sent when set, so an older database (no guest_id, no 'invited') keeps accepting a plain candidate.
  if (input.status) row.status = input.status
  if (input.guestId) row.guest_id = input.guestId
  const { data, error } = await sb.from('trial_candidates').insert(row).select('id').single()
  if (error?.code === '23505') throw new Error('DUPLICATE')
  if (error) fail(error, 'create candidate')
  return data.id
}

export async function setCandidateStatus(sb: SupabaseClient, id: string, status: TrialStatus): Promise<void> {
  const { error } = await sb.from('trial_candidates').update({ status }).eq('id', id)
  if (error) fail(error, 'set status')
}

/** 29/11: a key left out is kept, null clears it. */
export async function updateCandidate(sb: SupabaseClient, id: string, patch: TrialCandidatePatch): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.displayName !== undefined) row.display_name = patch.displayName
  if (patch.role !== undefined) row.role = patch.role
  if (patch.status !== undefined) row.status = patch.status
  if (patch.periodStart !== undefined) row.period_start = patch.periodStart
  if (patch.periodEnd !== undefined) row.period_end = patch.periodEnd
  if (patch.notes !== undefined) row.notes = patch.notes
  if (patch.guestId !== undefined) row.guest_id = patch.guestId
  if (Object.keys(row).length === 0) return
  const { error } = await sb.from('trial_candidates').update(row).eq('id', id)
  if (error?.code === '23505') throw new Error('DUPLICATE')
  if (error) fail(error, 'update candidate')
  // 02/12: the trial's target role is the guest's lane everywhere (Lobby, Champion Pool, stats, Planning, Bilan).
  if (patch.role !== undefined) {
    const { data } = await sb.from('trial_candidates').select('guest_id').eq('id', id).maybeSingle()
    const guestId = (data as { guest_id?: string | null } | null)?.guest_id
    if (guestId) await updateGuest(sb, guestId, { lane: patch.role })
  }
}

export async function deleteCandidate(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('trial_candidates').delete().eq('id', id)
  if (error) fail(error, 'delete candidate')
}

export async function addEvaluation(sb: SupabaseClient, candidateId: string, input: NewTrialEvaluationInput): Promise<void> {
  const { error } = await sb.from('trial_evaluations').insert({
    candidate_id: candidateId, criterion: input.criterion, score: input.score, note: input.note ?? null,
  })
  if (error) fail(error, 'add evaluation')
}

/** Audit v2 (07/12): a whole evaluation grid in one insert (it was one call a criterion). */
export async function addEvaluations(sb: SupabaseClient, candidateId: string, inputs: NewTrialEvaluationInput[]): Promise<void> {
  if (inputs.length === 0) return
  const { error } = await sb.from('trial_evaluations').insert(inputs.map((input) => ({
    candidate_id: candidateId, criterion: input.criterion, score: input.score, note: input.note ?? null,
  })))
  if (error) fail(error, 'add evaluations')
}

export async function deleteEvaluation(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('trial_evaluations').delete().eq('id', id)
  if (error) fail(error, 'delete evaluation')
}

export type TrialInviteInput = NewGuestInput & {
  role: TrialRole; status?: TrialStatus; notes?: string | null; periodStart?: string | null; periodEnd?: string | null
}

/**
 * 29/11: a candidate from a Riot ID or an op.gg link: the guest player (no lineup: not a starter or a sub yet) and
 * their trial file, status 'invited' unless given. The guest's lane is the role tried.
 */
export async function inviteCandidate(sb: SupabaseClient, groupId: string, input: TrialInviteInput): Promise<{ candidateId: string } & GuestAddResult> {
  const added = await addGuest(sb, groupId, { ...input, lane: input.lane ?? input.role, lineup: input.lineup ?? null })
  const candidateId = await createCandidate(sb, groupId, {
    displayName: added.guest.displayName, role: input.role, status: input.status ?? 'invited', guestId: added.guest.id,
    notes: input.notes ?? null, periodStart: input.periodStart ?? null, periodEnd: input.periodEnd ?? null,
  })
  return { candidateId, ...added }
}
