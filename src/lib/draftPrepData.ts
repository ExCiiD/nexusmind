import type { SupabaseClient } from '@supabase/supabase-js'
import {
  prepToRow, rowToPrep, rowToSuggestion,
  type DraftPrep, type DraftPrepInput, type PrepEventOption, type PrepSuggestion, type PrepSuggestionInput,
} from './draftPrep'
import { fail } from './supabaseErrors'

/**
 * Drafter lot 11 (spec 6.8, migration 20261217000000_draft_preps): reads and writes of the preparations, shared by the
 * desktop (electron/main/cloud/draftPrep.ts) and the web (web/src/draftPrepWeb.ts). Rights are the database's: members
 * read, the staff writes draft_preps, any member proposes in draft_prep_suggestions, keep_prep_suggestion runs as the
 * caller. Errors come back as NOT_AVAILABLE (migration not applied), FORBIDDEN, INVALID, LIMIT or CONFLICT.
 */

type PgError = { code?: string; message: string } | null
const isMissingRelation = (e: PgError) => e?.code === '42P01' || e?.code === 'PGRST205' || e?.code === 'PGRST202'

function rethrow(error: PgError, what: string): never {
  if (isMissingRelation(error)) throw new Error('NOT_AVAILABLE')
  if (error?.code === '42501' || /PREP_FORBIDDEN|PREP_WRONG_GROUP|row-level security/i.test(error?.message ?? '')) throw new Error('FORBIDDEN')
  if (error?.code === '54000' || /PREP_SUGGESTION_LIMIT/.test(error?.message ?? '')) throw new Error('LIMIT')
  if (['23514', '22P02', '23503', '22023', 'P0002'].includes(error?.code ?? '') || /PREP_BAD_SUGGESTION|PREP_NOT_FOUND/.test(error?.message ?? '')) throw new Error('INVALID')
  fail(error, what)
}

const PREP_COLS = 'id, group_id, name, note, position, opponent_key, opponent_name, event_id, active, threats, scenarios, switch, legacy_draft_id, updated_by, created_at, updated_at'
const SUGG_COLS = 'id, group_id, prep_id, kind, payload, created_by, created_at'

export async function listPreps(sb: SupabaseClient, groupId: string): Promise<DraftPrep[]> {
  const { data, error } = await sb.from('draft_preps').select(PREP_COLS).eq('group_id', groupId).order('updated_at', { ascending: false }).limit(200)
  if (error) rethrow(error, 'draft_preps')
  return (data ?? []).map(rowToPrep)
}

export async function createPrep(sb: SupabaseClient, groupId: string, input: DraftPrepInput): Promise<DraftPrep> {
  const { data: last } = await sb.from('draft_preps').select('position').eq('group_id', groupId).order('position', { ascending: false }).limit(1)
  const position = Math.min(10000, ((last?.[0] as { position?: number } | undefined)?.position ?? -1) + 1)
  const { data, error } = await sb.from('draft_preps').insert({ group_id: groupId, position, ...prepToRow(input) }).select(PREP_COLS).single()
  if (error) rethrow(error, 'draft_preps insert')
  return rowToPrep(data)
}

export async function updatePrep(sb: SupabaseClient, id: string, input: DraftPrepInput, expectedUpdatedAt: string): Promise<DraftPrep> {
  const { data, error } = await sb.from('draft_preps').update(prepToRow(input)).eq('id', id).eq('updated_at', expectedUpdatedAt).select(PREP_COLS)
  if (error) rethrow(error, 'draft_preps update')
  if (!data?.length) {
    // Nothing updated: someone saved in between (the row is there) or the staff right is gone (RLS hides the update).
    const { data: still } = await sb.from('draft_preps').select('id').eq('id', id).maybeSingle()
    throw new Error(still ? 'CONFLICT' : 'FORBIDDEN')
  }
  return rowToPrep(data[0])
}

export async function setPrepActive(sb: SupabaseClient, id: string, active: boolean): Promise<DraftPrep> {
  const { data, error } = await sb.from('draft_preps').update({ active }).eq('id', id).select(PREP_COLS)
  if (error) rethrow(error, 'draft_preps active')
  if (!data?.length) throw new Error('FORBIDDEN')
  return rowToPrep(data[0])
}

export async function deletePrep(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('draft_preps').delete().eq('id', id).select('id')
  if (error) rethrow(error, 'draft_preps delete')
  if (!data?.length) throw new Error('FORBIDDEN')
}

export async function listSuggestions(sb: SupabaseClient, groupId: string): Promise<PrepSuggestion[]> {
  const { data, error } = await sb.from('draft_prep_suggestions').select(SUGG_COLS).eq('group_id', groupId).order('created_at').limit(500)
  if (error) rethrow(error, 'draft_prep_suggestions')
  return (data ?? []).map(rowToSuggestion)
}

export async function suggest(sb: SupabaseClient, groupId: string, prepId: string, userId: string, input: PrepSuggestionInput): Promise<PrepSuggestion> {
  const { data, error } = await sb.from('draft_prep_suggestions')
    .insert({ group_id: groupId, prep_id: prepId, kind: input.kind, payload: input.payload, created_by: userId }).select(SUGG_COLS).single()
  if (error) rethrow(error, 'draft_prep_suggestions insert')
  return rowToSuggestion(data)
}

export async function keepSuggestion(sb: SupabaseClient, id: string): Promise<DraftPrep> {
  const { data, error } = await sb.rpc('keep_prep_suggestion', { p_id: id })
  if (error) rethrow(error, 'keep_prep_suggestion')
  const row = Array.isArray(data) ? data[0] : data
  if (!row?.id) throw new Error('INVALID')
  return rowToPrep(row)
}

export async function dropSuggestion(sb: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await sb.from('draft_prep_suggestions').delete().eq('id', id).select('id')
  if (error) rethrow(error, 'draft_prep_suggestions delete')
  if (!data?.length) throw new Error('FORBIDDEN')
}

/** Scrims and tournaments of the group from 7 days ago on, with the scrim's opponent when it has one. */
export async function listPrepEvents(sb: SupabaseClient, groupId: string): Promise<PrepEventOption[]> {
  const from = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const { data, error } = await sb.from('calendar_events').select('id, kind, title, starts_at')
    .eq('group_id', groupId).in('kind', ['scrim', 'tournament']).gte('starts_at', from).order('starts_at').limit(60)
  if (error) rethrow(error, 'calendar_events')
  const rows = (data ?? []) as { id: string; kind: string; title: string; starts_at: string }[]
  const names = new Map<string, string>()
  if (rows.length) {
    const { data: scrims } = await sb.from('scrims').select('calendar_event_id, opponent').in('calendar_event_id', rows.map((r) => r.id))
    for (const s of (scrims ?? []) as { calendar_event_id: string | null; opponent: string | null }[]) if (s.calendar_event_id && s.opponent?.trim()) names.set(s.calendar_event_id, s.opponent.trim())
  }
  return rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, startsAt: r.starts_at, opponentName: names.get(r.id) ?? null }))
}

