import type { SupabaseClient } from '@supabase/supabase-js'
import { fail } from './supabaseErrors'
import {
  AGENDA_ITEM_KINDS, FOLLOWUP_KPI_SOURCES, FOLLOWUP_LIMITS, FOLLOWUP_POINT_STATUSES, STALE_AFTER_DAYS,
  type Agenda, type AgendaItem, type AgendaItemInput, type AgendaItemKind, type AgendaOpen, type AgendaSaveInput, type AgendaState,
  type FollowupKpi, type FollowupKpiPatch, type FollowupKpiSource, type FollowupNewsKind, type FollowupNote, type FollowupNotePatch,
  type FollowupPoint, type FollowupPointPatch, type FollowupPointStatus, type FollowupResource, type FollowupResourceKind,
  type FollowupResourcePatch, type FollowupWeek, type FollowupAccess, type FollowupSession, type AttendanceRow, type VodMoment, type NewFollowupKpiInput, type NewFollowupNoteInput, type NewFollowupPointInput,
  type NewFollowupResourceInput, type TeamFollowupOverview, type WeeklyCoachInput, type WeeklyPlayerInput,
} from './teamFollowup'

/**
 * Coaching › Suivi équipe (Lot 19, 03/12/2026): reads and writes of the team follow-up tables (migration
 * 20261203100000_team_followup.sql), same pattern as devPlanCore.ts. Purely server-side, so the desktop main process
 * and the web app call these identically. The RLS is the guard: the checks below only turn a bad input into 'INVALID'
 * before the round trip, and the staff test only decides what to compute (never what to show beyond the RLS).
 */

const DAY_MS = 86_400_000
const STAFF_ROLES = ['owner', 'coach', 'manager', 'analyst']
/** Planning kinds that are team sessions (an agenda makes sense): not 1:1, soloQ blocks, rest or « other ». */
export const TEAM_SESSION_KINDS = ['scrim', 'flex', 'tournament', 'meeting', 'team_review', 'warmup_draft'] as const
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
/** Same rule as the database check on kpi_key. */
export const KPI_KEY_RE = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/
const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be', 'www.youtube-nocookie.com', 'youtube-nocookie.com'])

function invalid(): never {
  throw new Error('INVALID')
}

/** Maps the database errors of these tables: the caps become 'LIMIT_REACHED', a failed check 'INVALID'. */
function failFollowup(error: { message: string; code?: string } | null, fallback: string): never {
  const msg = error?.message ?? ''
  if (/LIMIT_REACHED/.test(msg)) throw new Error('LIMIT_REACHED')
  if (error?.code === 'P0002' || /NOT_FOUND/.test(msg)) throw new Error('NOT_FOUND')
  if (['23514', '22023', '23503', '22P02', '23502'].includes(error?.code ?? '') || /INVALID/.test(msg)) throw new Error('INVALID')
  fail(error, fallback)
}

// ─── Pure helpers (exported for the screens and the tests) ────────────────────────────────────────────────────────

/** Days without news when the point counts as « sans nouvelle » (≥ STALE_AFTER_DAYS, not reached), else null. */
export function staleDaysOf(lastNewsAt: string | null, status: FollowupPointStatus, now: number = Date.now()): number | null {
  if (!lastNewsAt || status === 'reached' || status === 'dropped') return null
  const t = Date.parse(lastNewsAt)
  if (!Number.isFinite(t)) return null
  const days = Math.floor((now - t) / DAY_MS)
  return days >= STALE_AFTER_DAYS ? days : null
}

/** A resource link: http(s) only, no credentials in it, at most 2048 characters. Throws 'INVALID' otherwise. */
export function normalizeResourceUrl(raw: string): string {
  const s = raw.trim()
  if (s.length === 0 || s.length > FOLLOWUP_LIMITS.resourceUrl || /\s/.test(s)) invalid()
  let u: URL
  try { u = new URL(s) } catch { invalid() }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname || u.username || u.password) invalid()
  if (!/^https?:\/\//i.test(s)) invalid()
  return s
}

export function resourceKindOf(url: string): FollowupResourceKind {
  try {
    return YOUTUBE_HOSTS.has(new URL(url).hostname.toLowerCase()) ? 'youtube' : 'link'
  } catch {
    return 'link'
  }
}

/** Monday of the week holding `d`, in local time, as YYYY-MM-DD (the key of the weekly entries). */
export function weekStartOf(d: Date = new Date()): string {
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const back = (day.getDay() + 6) % 7
  day.setDate(day.getDate() - back)
  return localDate(day)
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addDays(isoDate: string, days: number): string {
  const [y, m, dd] = isoDate.split('-').map(Number)
  return localDate(new Date(y, m - 1, dd + days))
}

export function agendaStateOf(agenda: Pick<Agenda, 'items' | 'visibleToPlayers'> | null): AgendaState {
  if (!agenda || agenda.items.length === 0) return 'empty'
  return agenda.visibleToPlayers ? 'ready' : 'draft'
}

function isMonday(isoDate: string): boolean {
  if (!DATE_RE.test(isoDate)) return false
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d && dt.getUTCDay() === 1
}

function text(raw: string | null | undefined, max: number, opts: { required: boolean }): string | null {
  const s = (raw ?? '').trim()
  if (s.length === 0) {
    if (opts.required) invalid()
    return null
  }
  if (s.length > max) invalid()
  return s
}

function dateOrNull(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (!DATE_RE.test(raw)) invalid()
  return raw
}

function kpiKeyOrNull(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (!KPI_KEY_RE.test(raw)) invalid()
  return raw
}

function rating(raw: number): number {
  if (!Number.isInteger(raw) || raw < 1 || raw > 5) invalid()
  return raw
}

/** What I may do (same rule as private.can_manage_followup / can_view_followup, read from my group_members row). It
 *  decides what to show and compute, never what the RLS lets through. */
export async function getAccess(sb: SupabaseClient, groupId: string, myUserId: string): Promise<FollowupAccess> {
  // Lot 25: the coach's level and the group's referent manager, once 20261204150000_planning_staff_roles is in.
  let res = await sb.from('group_members').select('role, staff_roles, coach_level').eq('group_id', groupId).eq('user_id', myUserId).maybeSingle()
  if (res.error?.code === '42703') res = await sb.from('group_members').select('role, staff_roles').eq('group_id', groupId).eq('user_id', myUserId).maybeSingle()
  if (res.error) fail(res.error, 'load role')
  const row = res.data as { role?: string | null; staff_roles?: string[] | null; coach_level?: string | null } | null
  if (!row) return { canEdit: false, canView: false }
  const roles = [row.role ?? '', ...(row.staff_roles ?? [])]
  let referent = false
  if (roles.includes('manager')) {
    const g = await sb.from('groups').select('referent_manager').eq('id', groupId).maybeSingle()
    referent = !g.error && (g.data as { referent_manager?: string | null } | null)?.referent_manager === myUserId
  }
  // private.can_manage_followup: owner, head coach (a coach without a level is one), referent manager.
  const headCoach = roles.includes('coach') && (row.coach_level ?? 'head') === 'head'
  return { canEdit: roles.includes('owner') || headCoach || referent, canView: roles.some((r) => STAFF_ROLES.includes(r)) }
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

function resourceDuration(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (!Number.isInteger(raw) || raw < 1 || raw > FOLLOWUP_LIMITS.resourceDurationMin) invalid()
  return raw
}

// ─── Overview: points, notes, KPIs, resources ────────────────────────────────────────────────────────────────────

interface PointRow { id: string; group_id: string; title: string; status: FollowupPointStatus; due_on: string | null; kpi_key: string | null; created_by: string | null; created_at: string; updated_at: string }
interface NewsRow { point_id: string; last_news_at: string; last_news_kind: FollowupNewsKind }
interface NoteRow { id: string; group_id: string; point_id: string | null; body: string; staff_only: boolean; created_by: string | null; created_at: string; updated_at: string }
interface KpiRow { id: string; group_id: string; kpi_key: string; source: FollowupKpiSource; target: number | string | null; pinned_on: string; created_by: string | null; created_at: string; updated_at: string }
interface ResourceRow { id: string; group_id: string; url: string; title: string; duration_min: number | null; note_id: string | null; point_id: string | null; created_by: string | null; created_at: string }

const POINT_COLS = 'id, group_id, title, status, due_on, kpi_key, created_by, created_at, updated_at'
const NOTE_COLS = 'id, group_id, point_id, body, staff_only, created_by, created_at, updated_at'
const KPI_COLS = 'id, group_id, kpi_key, source, target, pinned_on, created_by, created_at, updated_at'
const RESOURCE_COLS = 'id, group_id, url, title, duration_min, note_id, point_id, created_by, created_at'

export async function getOverview(sb: SupabaseClient, groupId: string, now: number = Date.now()): Promise<TeamFollowupOverview> {
  const [pointsRes, newsRes, notesRes, kpisRes, resourcesRes] = await Promise.all([
    sb.from('team_followup_points').select(POINT_COLS).eq('group_id', groupId).order('created_at', { ascending: false }),
    // Staff only (RLS): a player gets no row, so no « sans nouvelle ».
    sb.from('team_followup_point_news').select('point_id, last_news_at, last_news_kind').eq('group_id', groupId),
    sb.from('team_followup_notes').select(NOTE_COLS).eq('group_id', groupId).order('created_at', { ascending: false }),
    sb.from('team_followup_kpis').select(KPI_COLS).eq('group_id', groupId).order('created_at'),
    sb.from('team_followup_resources').select(RESOURCE_COLS).eq('group_id', groupId).order('created_at', { ascending: false }),
  ])
  if (pointsRes.error) fail(pointsRes.error, 'load points')
  if (newsRes.error) fail(newsRes.error, 'load point news')
  if (notesRes.error) fail(notesRes.error, 'load notes')
  if (kpisRes.error) fail(kpisRes.error, 'load kpis')
  if (resourcesRes.error) fail(resourcesRes.error, 'load resources')

  const news = new Map<string, NewsRow>()
  for (const n of (newsRes.data ?? []) as NewsRow[]) news.set(n.point_id, n)

  const points: FollowupPoint[] = ((pointsRes.data ?? []) as PointRow[]).map((p) => {
    const n = news.get(p.id)
    return {
      id: p.id, groupId: p.group_id, title: p.title, status: p.status, dueOn: p.due_on, kpiKey: p.kpi_key,
      createdBy: p.created_by, createdAt: p.created_at, updatedAt: p.updated_at,
      lastNewsAt: n?.last_news_at ?? null, lastNewsKind: n?.last_news_kind ?? null,
      staleDays: n ? staleDaysOf(n.last_news_at, p.status, now) : null,
    }
  })

  const noteRows = (notesRes.data ?? []) as NoteRow[]
  const names = await memberNames(sb, groupId, noteRows.map((n) => n.created_by))
  const notes: FollowupNote[] = noteRows.map((n) => ({
    id: n.id, groupId: n.group_id, pointId: n.point_id, body: n.body, staffOnly: n.staff_only,
    createdBy: n.created_by, createdByName: (n.created_by && names.get(n.created_by)) || null,
    createdAt: n.created_at, updatedAt: n.updated_at,
  }))

  const kpis: FollowupKpi[] = ((kpisRes.data ?? []) as KpiRow[]).map((k) => ({
    id: k.id, groupId: k.group_id, kpiKey: k.kpi_key, source: k.source,
    target: k.target === null ? null : Number(k.target), pinnedOn: k.pinned_on,
    createdBy: k.created_by, createdAt: k.created_at, updatedAt: k.updated_at,
  }))

  const resources: FollowupResource[] = ((resourcesRes.data ?? []) as ResourceRow[]).map((r) => ({
    id: r.id, groupId: r.group_id, url: r.url, title: r.title, kind: resourceKindOf(r.url), host: hostOf(r.url), durationMin: r.duration_min,
    noteId: r.note_id, pointId: r.point_id, createdBy: r.created_by, createdAt: r.created_at,
  }))

  return { points, notes, kpis, resources }
}

async function memberNames(sb: SupabaseClient, groupId: string, ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))]
  const out = new Map<string, string>()
  if (wanted.length === 0) return out
  const { data, error } = await sb.from('group_members').select('user_id, display_name').eq('group_id', groupId).in('user_id', wanted)
  if (error) return out
  for (const r of (data ?? []) as { user_id: string; display_name: string | null }[]) {
    if (r.display_name) out.set(r.user_id, r.display_name)
  }
  return out
}

/** The group's tracked KPIs as the weekly curves need them (followupKpiSeriesCore.TrackedKpiRef). */
export async function trackedKpiRefs(sb: SupabaseClient, groupId: string): Promise<Array<{ id: string; kpiKey: string; source: FollowupKpiSource; pinnedOn: string }>> {
  const { data, error } = await sb.from('team_followup_kpis').select('id, kpi_key, source, pinned_on').eq('group_id', groupId).order('created_at')
  if (error) fail(error, 'load kpis')
  return ((data ?? []) as { id: string; kpi_key: string; source: FollowupKpiSource; pinned_on: string }[])
    .map((k) => ({ id: k.id, kpiKey: k.kpi_key, source: k.source, pinnedOn: k.pinned_on }))
}

// ─── Points ──────────────────────────────────────────────────────────────────────────────────────────────────────

function pointStatus(raw: FollowupPointStatus | undefined): FollowupPointStatus | undefined {
  if (raw === undefined) return undefined
  if (!FOLLOWUP_POINT_STATUSES.includes(raw)) invalid()
  return raw
}

export async function createPoint(sb: SupabaseClient, groupId: string, input: NewFollowupPointInput): Promise<string> {
  const row = {
    group_id: groupId,
    title: text(input.title, FOLLOWUP_LIMITS.pointTitle, { required: true }),
    status: pointStatus(input.status) ?? 'todo',
    due_on: dateOrNull(input.dueOn),
    kpi_key: kpiKeyOrNull(input.kpiKey),
  }
  const { data, error } = await sb.from('team_followup_points').insert(row).select('id').single()
  if (error) failFollowup(error, 'create point')
  return (data as { id: string }).id
}

export async function updatePoint(sb: SupabaseClient, pointId: string, patch: FollowupPointPatch): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.title !== undefined) row.title = text(patch.title, FOLLOWUP_LIMITS.pointTitle, { required: true })
  if (patch.status !== undefined) row.status = pointStatus(patch.status)
  if (patch.dueOn !== undefined) row.due_on = dateOrNull(patch.dueOn)
  if (patch.kpiKey !== undefined) row.kpi_key = kpiKeyOrNull(patch.kpiKey)
  if (Object.keys(row).length === 0) return
  const { error } = await sb.from('team_followup_points').update(row).eq('id', pointId)
  if (error) failFollowup(error, 'update point')
}

export async function deletePoint(sb: SupabaseClient, pointId: string): Promise<void> {
  const { error } = await sb.from('team_followup_points').delete().eq('id', pointId)
  if (error) failFollowup(error, 'delete point')
}

// ─── Notes ───────────────────────────────────────────────────────────────────────────────────────────────────────

export async function createNote(sb: SupabaseClient, groupId: string, input: NewFollowupNoteInput): Promise<string> {
  const row = {
    group_id: groupId,
    body: text(input.body, FOLLOWUP_LIMITS.noteBody, { required: true }),
    point_id: input.pointId ?? null,
    staff_only: input.staffOnly ?? false,
  }
  const { data, error } = await sb.from('team_followup_notes').insert(row).select('id').single()
  if (error) failFollowup(error, 'create note')
  return (data as { id: string }).id
}

export async function updateNote(sb: SupabaseClient, noteId: string, patch: FollowupNotePatch): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.body !== undefined) row.body = text(patch.body, FOLLOWUP_LIMITS.noteBody, { required: true })
  if (patch.pointId !== undefined) row.point_id = patch.pointId
  if (patch.staffOnly !== undefined) row.staff_only = patch.staffOnly
  if (Object.keys(row).length === 0) return
  const { error } = await sb.from('team_followup_notes').update(row).eq('id', noteId)
  if (error) failFollowup(error, 'update note')
}

export async function deleteNote(sb: SupabaseClient, noteId: string): Promise<void> {
  const { error } = await sb.from('team_followup_notes').delete().eq('id', noteId)
  if (error) failFollowup(error, 'delete note')
}

// ─── Tracked KPIs ────────────────────────────────────────────────────────────────────────────────────────────────

function target(raw: number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (!Number.isFinite(raw) || Math.abs(raw) > 1e9) invalid()
  return raw
}

export async function addKpi(sb: SupabaseClient, groupId: string, input: NewFollowupKpiInput, today: string = localDate(new Date())): Promise<string> {
  if (!FOLLOWUP_KPI_SOURCES.includes(input.source)) invalid()
  const key = kpiKeyOrNull(input.kpiKey)
  if (!key) invalid()
  const row = { group_id: groupId, kpi_key: key, source: input.source, target: target(input.target), pinned_on: dateOrNull(input.pinnedOn) ?? today }
  const { data, error } = await sb.from('team_followup_kpis').insert(row).select('id').single()
  if (error) failFollowup(error, 'add kpi')
  return (data as { id: string }).id
}

export async function updateKpi(sb: SupabaseClient, kpiId: string, patch: FollowupKpiPatch): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.target !== undefined) row.target = target(patch.target)
  if (patch.pinnedOn !== undefined) {
    const d = dateOrNull(patch.pinnedOn)
    if (!d) invalid()
    row.pinned_on = d
  }
  if (Object.keys(row).length === 0) return
  const { error } = await sb.from('team_followup_kpis').update(row).eq('id', kpiId)
  if (error) failFollowup(error, 'update kpi')
}

export async function removeKpi(sb: SupabaseClient, kpiId: string): Promise<void> {
  const { error } = await sb.from('team_followup_kpis').delete().eq('id', kpiId)
  if (error) failFollowup(error, 'remove kpi')
}

// ─── Resources ───────────────────────────────────────────────────────────────────────────────────────────────────

export async function addResource(sb: SupabaseClient, groupId: string, input: NewFollowupResourceInput): Promise<string> {
  const row = {
    group_id: groupId,
    url: normalizeResourceUrl(input.url),
    title: text(input.title, FOLLOWUP_LIMITS.resourceTitle, { required: true }),
    duration_min: resourceDuration(input.durationMin),
    note_id: input.noteId ?? null,
    point_id: input.pointId ?? null,
  }
  const { data, error } = await sb.from('team_followup_resources').insert(row).select('id').single()
  if (error) failFollowup(error, 'add resource')
  return (data as { id: string }).id
}

export async function updateResource(sb: SupabaseClient, resourceId: string, patch: FollowupResourcePatch): Promise<void> {
  const row: Record<string, unknown> = {}
  if (patch.url !== undefined) row.url = normalizeResourceUrl(patch.url)
  if (patch.title !== undefined) row.title = text(patch.title, FOLLOWUP_LIMITS.resourceTitle, { required: true })
  if (patch.durationMin !== undefined) row.duration_min = resourceDuration(patch.durationMin)
  if (patch.noteId !== undefined) row.note_id = patch.noteId
  if (patch.pointId !== undefined) row.point_id = patch.pointId
  if (Object.keys(row).length === 0) return
  const { error } = await sb.from('team_followup_resources').update(row).eq('id', resourceId)
  if (error) failFollowup(error, 'update resource')
}

export async function deleteResource(sb: SupabaseClient, resourceId: string): Promise<void> {
  const { error } = await sb.from('team_followup_resources').delete().eq('id', resourceId)
  if (error) failFollowup(error, 'delete resource')
}

/** A member marks a resource as seen (seen_at set by the database), or takes it back. */
export async function markResourceSeen(sb: SupabaseClient, resourceId: string, myUserId: string, seen: boolean): Promise<void> {
  const { error } = seen
    ? await sb.from('team_followup_resource_views').upsert({ resource_id: resourceId, user_id: myUserId }, { onConflict: 'resource_id,user_id' })
    : await sb.from('team_followup_resource_views').delete().eq('resource_id', resourceId).eq('user_id', myUserId)
  if (error) failFollowup(error, 'mark resource seen')
}

// ─── Weekly follow-up ────────────────────────────────────────────────────────────────────────────────────────────

interface CoachWeekRow { week_start: string; rating: number | null; word: string | null; skipped: boolean; updated_at: string }
interface PlayerWeekRow { week_start: string; user_id: string; rating: number; word: string | null; updated_at: string }
interface SummaryRow { r_week_start: string; r_responses: number; r_average: number | string | null; r_words: string[] | null; r_players: number }

export async function getWeeks(
  sb: SupabaseClient, groupId: string, myUserId: string, weeks = 6, now: Date = new Date(),
): Promise<FollowupWeek[]> {
  const n = Math.min(Math.max(Math.trunc(weeks) || 6, 1), 26)
  const current = weekStartOf(now)
  const starts = Array.from({ length: n }, (_, i) => addDays(current, -7 * i))
  const oldest = starts[starts.length - 1]

  const access = await getAccess(sb, groupId, myUserId)
  const [coachRes, mineRes, summaryRes] = await Promise.all([
    access.canView
      ? sb.from('team_followup_weekly_coach').select('week_start, rating, word, skipped, updated_at').eq('group_id', groupId).gte('week_start', oldest)
      : Promise.resolve({ data: [], error: null }),
    // My own rows only (RLS): nobody reads another player's answer.
    sb.from('team_followup_weekly_player').select('week_start, user_id, rating, word, updated_at').eq('group_id', groupId).eq('user_id', myUserId).gte('week_start', oldest),
    // The staff's anonymous aggregate (count, mean, words without names).
    access.canView ? sb.rpc('team_followup_weekly_summary', { p_group: groupId, p_from: oldest }) : Promise.resolve({ data: [], error: null }),
  ])
  if (coachRes.error) fail(coachRes.error, 'load coach weeks')
  if (mineRes.error) fail(mineRes.error, 'load my weeks')
  if (summaryRes.error) fail(summaryRes.error, 'load weekly summary')

  const coachBy = new Map<string, CoachWeekRow>()
  for (const r of (coachRes.data ?? []) as CoachWeekRow[]) coachBy.set(r.week_start, r)
  const summaryBy = new Map<string, SummaryRow>()
  let playersCount = 0
  for (const r of (summaryRes.data ?? []) as SummaryRow[]) { summaryBy.set(r.r_week_start, r); playersCount = r.r_players }
  const myRows = ((mineRes.data ?? []) as PlayerWeekRow[]).filter((r) => r.user_id === myUserId)

  return starts.map((weekStart) => {
    const mine = myRows.find((r) => r.week_start === weekStart) ?? null
    const c = access.canView ? coachBy.get(weekStart) : undefined
    let players: FollowupWeek['players'] = null
    if (access.canView) {
      const sm = summaryBy.get(weekStart)
      players = {
        responses: sm?.r_responses ?? 0,
        players: playersCount,
        average: sm?.r_average === null || sm?.r_average === undefined ? null : Number(sm.r_average),
        words: sm?.r_words ?? [],
      }
    }
    return {
      weekStart,
      coach: c ? { rating: c.rating, word: c.word, skipped: c.skipped, updatedAt: c.updated_at } : null,
      players,
      mine: mine ? { rating: mine.rating, word: mine.word, updatedAt: mine.updated_at } : null,
    }
  })
}

export async function setCoachWeek(sb: SupabaseClient, groupId: string, weekStart: string, input: WeeklyCoachInput): Promise<void> {
  if (!isMonday(weekStart)) invalid()
  const row = 'skipped' in input
    ? { group_id: groupId, week_start: weekStart, rating: null, word: null, skipped: true }
    : { group_id: groupId, week_start: weekStart, rating: rating(input.rating), word: text(input.word, FOLLOWUP_LIMITS.weeklyWord, { required: false }), skipped: false }
  const { error } = await sb.from('team_followup_weekly_coach').upsert(row, { onConflict: 'group_id,week_start' })
  if (error) failFollowup(error, 'set coach week')
}

export async function clearCoachWeek(sb: SupabaseClient, groupId: string, weekStart: string): Promise<void> {
  if (!isMonday(weekStart)) invalid()
  const { error } = await sb.from('team_followup_weekly_coach').delete().eq('group_id', groupId).eq('week_start', weekStart)
  if (error) failFollowup(error, 'clear coach week')
}

export async function setMyWeek(sb: SupabaseClient, groupId: string, myUserId: string, weekStart: string, input: WeeklyPlayerInput): Promise<void> {
  if (!isMonday(weekStart)) invalid()
  const row = { group_id: groupId, week_start: weekStart, user_id: myUserId, rating: rating(input.rating), word: text(input.word, FOLLOWUP_LIMITS.weeklyWord, { required: false }) }
  const { error } = await sb.from('team_followup_weekly_player').upsert(row, { onConflict: 'group_id,week_start,user_id' })
  if (error) failFollowup(error, 'set my week')
}

export async function clearMyWeek(sb: SupabaseClient, groupId: string, myUserId: string, weekStart: string): Promise<void> {
  if (!isMonday(weekStart)) invalid()
  const { error } = await sb.from('team_followup_weekly_player').delete()
    .eq('group_id', groupId).eq('week_start', weekStart).eq('user_id', myUserId)
  if (error) failFollowup(error, 'clear my week')
}

// ─── Agendas ─────────────────────────────────────────────────────────────────────────────────────────────────────

interface AgendaRow { id: string; group_id: string; event_id: string; visible_to_players: boolean; created_by: string | null; updated_at: string }
interface ItemRow {
  id: string; agenda_id: string; position: number; kind: AgendaItemKind; label: string | null; duration_min: number | null
  point_id: string | null; resource_id: string | null; note_id: string | null; vod_session_id: string | null; vod_at_sec: number | null
  watch_before: boolean
}
interface OpenRow { agenda_id: string; user_id: string; first_opened_at: string; last_opened_at: string }

const AGENDA_COLS = 'id, group_id, event_id, visible_to_players, created_by, updated_at'
const ITEM_COLS = 'id, agenda_id, position, kind, label, duration_min, point_id, resource_id, note_id, vod_session_id, vod_at_sec, watch_before'

async function hydrateAgendas(sb: SupabaseClient, rows: AgendaRow[]): Promise<Agenda[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const [itemsRes, opensRes] = await Promise.all([
    sb.from('team_followup_agenda_items').select(ITEM_COLS).in('agenda_id', ids).order('position'),
    sb.from('team_followup_agenda_reads').select('agenda_id, user_id, first_opened_at, last_opened_at').in('agenda_id', ids),
  ])
  if (itemsRes.error) fail(itemsRes.error, 'load agenda items')
  if (opensRes.error) fail(opensRes.error, 'load agenda reads')
  const items = (itemsRes.data ?? []) as ItemRow[]
  const opens = (opensRes.data ?? []) as OpenRow[]
  return rows.map((a) => {
    const mine: AgendaItem[] = items.filter((i) => i.agenda_id === a.id).map((i) => ({
      id: i.id, position: i.position, kind: i.kind, label: i.label, durationMin: i.duration_min,
      pointId: i.point_id, resourceId: i.resource_id, noteId: i.note_id, vodSessionId: i.vod_session_id, vodAtSec: i.vod_at_sec,
      watchBefore: !!i.watch_before,
    }))
    const agendaOpens: AgendaOpen[] = opens.filter((o) => o.agenda_id === a.id)
      .map((o) => ({ userId: o.user_id, firstOpenedAt: o.first_opened_at, lastOpenedAt: o.last_opened_at }))
    return {
      id: a.id, groupId: a.group_id, eventId: a.event_id, visibleToPlayers: a.visible_to_players, items: mine,
      totalMinutes: mine.reduce((s, i) => s + (i.durationMin ?? 0), 0),
      createdBy: a.created_by, updatedAt: a.updated_at, opens: agendaOpens,
    }
  })
}

export async function listAgendas(sb: SupabaseClient, groupId: string, eventIds: string[]): Promise<Agenda[]> {
  const ids = [...new Set(eventIds)]
  if (ids.length === 0) return []
  if (ids.length > 100) invalid()
  const { data, error } = await sb.from('team_followup_agendas').select(AGENDA_COLS).eq('group_id', groupId).in('event_id', ids)
  if (error) fail(error, 'load agendas')
  return hydrateAgendas(sb, (data ?? []) as AgendaRow[])
}

export async function getAgenda(sb: SupabaseClient, eventId: string): Promise<Agenda | null> {
  const { data, error } = await sb.from('team_followup_agendas').select(AGENDA_COLS).eq('event_id', eventId).maybeSingle()
  if (error) fail(error, 'load agenda')
  if (!data) return null
  const [agenda] = await hydrateAgendas(sb, [data as AgendaRow])
  return agenda ?? null
}

/** The lines as the RPC takes them (snake_case, one object per line, in order). Exported for the tests. */
export function agendaItemsPayload(items: AgendaItemInput[]): Record<string, unknown>[] {
  if (items.length > FOLLOWUP_LIMITS.agendaItems) invalid()
  return items.map((i) => {
    if (!AGENDA_ITEM_KINDS.includes(i.kind)) invalid()
    const duration = i.durationMin ?? null
    if (duration !== null && (!Number.isInteger(duration) || duration < 1 || duration > FOLLOWUP_LIMITS.agendaDurationMin)) invalid()
    const label = text(i.label, FOLLOWUP_LIMITS.agendaLabel, { required: i.kind === 'text' })
    const base = { kind: i.kind, label, duration_min: duration, point_id: null, resource_id: null, note_id: null, vod_session_id: null, vod_at_sec: null, watch_before: false }
    switch (i.kind) {
      case 'vod':
        if (!Number.isInteger(i.vodAtSec) || i.vodAtSec < 0 || i.vodAtSec > 86_400) invalid()
        return { ...base, vod_session_id: i.vodSessionId, vod_at_sec: i.vodAtSec }
      case 'point': return { ...base, point_id: i.pointId }
      case 'resource': return { ...base, resource_id: i.resourceId, watch_before: i.watchBefore ?? false }
      case 'note': return { ...base, note_id: i.noteId }
      default: return base
    }
  })
}

export async function saveAgenda(sb: SupabaseClient, eventId: string, input: AgendaSaveInput): Promise<string> {
  const { data, error } = await sb.rpc('save_team_followup_agenda', {
    p_event: eventId, p_visible: input.visibleToPlayers, p_items: agendaItemsPayload(input.items),
  })
  if (error) failFollowup(error, 'save agenda')
  return data as string
}

export async function setAgendaVisible(sb: SupabaseClient, agendaId: string, visible: boolean): Promise<void> {
  const { error } = await sb.from('team_followup_agendas').update({ visible_to_players: visible }).eq('id', agendaId)
  if (error) failFollowup(error, 'set agenda visible')
}

export async function deleteAgenda(sb: SupabaseClient, agendaId: string): Promise<void> {
  const { error } = await sb.from('team_followup_agendas').delete().eq('id', agendaId)
  if (error) failFollowup(error, 'delete agenda')
}

/** first_opened_at stays the first one, last_opened_at is set by the database (trigger), whatever is sent. */
export async function markAgendaOpened(sb: SupabaseClient, agendaId: string, myUserId: string): Promise<void> {
  const { error } = await sb.from('team_followup_agenda_reads')
    .upsert({ agenda_id: agendaId, user_id: myUserId }, { onConflict: 'agenda_id,user_id' })
  if (error) failFollowup(error, 'mark agenda opened')
}

// ─── Planning sessions, Assiduité, VOD moments ───────────────────────────────────────────────────────────────────

interface EventRow { id: string; title: string; kind: string; starts_at: string; ends_at: string }

/** Team sessions of the Planning from 14 days ago to 28 days ahead, oldest first, with the state of their agenda. */
export async function listSessions(sb: SupabaseClient, groupId: string, now: number = Date.now()): Promise<FollowupSession[]> {
  const { data, error } = await sb.from('calendar_events').select('id, title, kind, starts_at, ends_at')
    .eq('group_id', groupId).in('kind', [...TEAM_SESSION_KINDS])
    .gte('starts_at', new Date(now - 14 * DAY_MS).toISOString()).lte('starts_at', new Date(now + 28 * DAY_MS).toISOString())
    .order('starts_at').limit(100)
  if (error) fail(error, 'load sessions')
  const events = (data ?? []) as EventRow[]
  const agendas = await listAgendas(sb, groupId, events.map((e) => e.id))
  const byEvent = new Map(agendas.map((a) => [a.eventId, a]))
  return events.map((e) => {
    const a = byEvent.get(e.id) ?? null
    return {
      eventId: e.id, title: e.title, kind: e.kind, startsAt: e.starts_at, endsAt: e.ends_at,
      agendaId: a?.id ?? null, agendaState: agendaStateOf(a), visibleToPlayers: a?.visibleToPlayers ?? false,
    }
  })
}

interface MemberRow { user_id: string; display_name: string | null }
interface TeamSessionRow { id: string; status: string; event_starts_at: string | null }

/** Monday 00:00 of the week holding `now`, local time. */
function weekStartInstant(now: number): Date {
  const [y, m, d] = weekStartOf(new Date(now)).split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Staff only: the Assiduité card of the session of `eventId`, one row per member who plays (starter, sub, tryout).
 * Reuses the existing data: agenda reads and resource views (this lot), session sheets (team_session_feedback) and
 * presence (team_session_attendance). Says nothing about the weekly answers (anonymous).
 */
export async function getAttendance(sb: SupabaseClient, groupId: string, eventId: string, now: number = Date.now()): Promise<AttendanceRow[]> {
  const [membersRes, agendaRes, weekRes, heldRes] = await Promise.all([
    sb.from('group_members').select('user_id, display_name').eq('group_id', groupId).overlaps('roles', ['starter', 'sub', 'tryout']),
    sb.from('team_followup_agendas').select('id, visible_to_players').eq('group_id', groupId).eq('event_id', eventId).maybeSingle(),
    sb.from('team_sessions').select('id, status, event_starts_at').eq('group_id', groupId)
      .gte('event_starts_at', weekStartInstant(now).toISOString()).lte('event_starts_at', new Date(now).toISOString()),
    sb.from('team_sessions').select('id, status, event_starts_at').eq('group_id', groupId).neq('status', 'scheduled')
      .lte('event_starts_at', new Date(now).toISOString()).order('event_starts_at', { ascending: false }).limit(6),
  ])
  if (membersRes.error) fail(membersRes.error, 'load players')
  if (agendaRes.error) fail(agendaRes.error, 'load agenda')
  if (weekRes.error) fail(weekRes.error, 'load week sessions')
  if (heldRes.error) fail(heldRes.error, 'load held sessions')

  const members = (membersRes.data ?? []) as MemberRow[]
  const agenda = agendaRes.data as { id: string; visible_to_players: boolean } | null
  const weekIds = ((weekRes.data ?? []) as TeamSessionRow[]).map((s) => s.id)
  const heldIds = ((heldRes.data ?? []) as TeamSessionRow[]).map((s) => s.id)

  const none = Promise.resolve({ data: [] as unknown[], error: null })
  const [readsRes, itemsRes, sheetsRes, presenceRes] = await Promise.all([
    agenda ? sb.from('team_followup_agenda_reads').select('user_id').eq('agenda_id', agenda.id) : none,
    agenda ? sb.from('team_followup_agenda_items').select('resource_id').eq('agenda_id', agenda.id).eq('watch_before', true) : none,
    weekIds.length ? sb.from('team_session_feedback').select('session_id, user_id').in('session_id', weekIds) : none,
    heldIds.length ? sb.from('team_session_attendance').select('session_id, user_id, present').in('session_id', heldIds) : none,
  ])
  for (const r of [readsRes, itemsRes, sheetsRes, presenceRes]) if (r.error) fail(r.error, 'load attendance')
  const watchIds = [...new Set(((itemsRes.data ?? []) as { resource_id: string | null }[]).map((i) => i.resource_id).filter((x): x is string => !!x))]
  const viewsRes = watchIds.length
    ? await sb.from('team_followup_resource_views').select('resource_id, user_id').in('resource_id', watchIds)
    : { data: [], error: null }
  if (viewsRes.error) fail(viewsRes.error, 'load resource views')

  const opened = new Set(((readsRes.data ?? []) as { user_id: string }[]).map((r) => r.user_id))
  const views = (viewsRes.data ?? []) as { resource_id: string; user_id: string }[]
  const sheets = (sheetsRes.data ?? []) as { session_id: string; user_id: string }[]
  const presence = (presenceRes.data ?? []) as { session_id: string; user_id: string; present: boolean }[]

  return members.map((m) => ({
    userId: m.user_id,
    name: m.display_name,
    agendaOpened: agenda?.visible_to_players ? opened.has(m.user_id) : null,
    watchBefore: { seen: new Set(views.filter((v) => v.user_id === m.user_id).map((v) => v.resource_id)).size, total: watchIds.length },
    sheets: { done: new Set(sheets.filter((s) => s.user_id === m.user_id).map((s) => s.session_id)).size, total: weekIds.length },
    presence: { done: presence.filter((p) => p.user_id === m.user_id && p.present).length, total: heldIds.length },
  }))
}

/**
 * Staff only: « ordre du jour ouvert avant la séance (équipe) », one rate per week over the last `weeks` weeks, oldest
 * first (the last one is the current week). For the team sessions held that week with an agenda visible to the
 * players: reads opened before the session starts / (agendas × members who play). null for a week without such agenda.
 */
export async function getAgendaOpenRates(sb: SupabaseClient, groupId: string, weeks = 6, now: number = Date.now()): Promise<(number | null)[]> {
  const n = Math.min(Math.max(Math.trunc(weeks) || 6, 1), 26)
  const firstMonday = weekStartInstant(now - 7 * (n - 1) * DAY_MS)
  const [eventsRes, playersRes] = await Promise.all([
    sb.from('calendar_events').select('id, starts_at').eq('group_id', groupId).in('kind', [...TEAM_SESSION_KINDS])
      .gte('starts_at', firstMonday.toISOString()).lte('starts_at', new Date(now).toISOString()).limit(500),
    sb.from('group_members').select('user_id').eq('group_id', groupId).overlaps('roles', ['starter', 'sub', 'tryout']),
  ])
  if (eventsRes.error) fail(eventsRes.error, 'load sessions')
  if (playersRes.error) fail(playersRes.error, 'load players')
  const events = (eventsRes.data ?? []) as { id: string; starts_at: string }[]
  const players = new Set(((playersRes.data ?? []) as { user_id: string }[]).map((p) => p.user_id))
  const empty = Array.from({ length: n }, () => null as number | null)
  if (events.length === 0 || players.size === 0) return empty

  const agendas = await listAgendas(sb, groupId, events.map((e) => e.id).slice(0, 100))
  const startOf = new Map(events.map((e) => [e.id, Date.parse(e.starts_at)]))
  // Week keys as local Mondays (robust to the daylight-saving shifts a plain ms difference would trip on).
  const mondays = Array.from({ length: n }, (_, i) => addDays(weekStartOf(new Date(now)), -7 * (n - 1 - i)))
  const opened = Array.from({ length: n }, () => 0)
  const expected = Array.from({ length: n }, () => 0)
  for (const a of agendas) {
    if (!a.visibleToPlayers) continue
    const start = startOf.get(a.eventId)
    if (start === undefined) continue
    const week = mondays.indexOf(weekStartOf(new Date(start)))
    if (week < 0) continue
    expected[week] += players.size
    opened[week] += a.opens.filter((o) => players.has(o.userId) && Date.parse(o.firstOpenedAt) <= start).length
  }
  return expected.map((e, i) => (e > 0 ? Math.round((opened[i] / e) * 100) / 100 : null))
}

/** The 30 latest VOD comments with a moment, newest first (« À ajouter » of the agenda). */
export async function listVodMoments(sb: SupabaseClient, groupId: string): Promise<VodMoment[]> {
  const { data: sessions, error } = await sb.from('vod_review_sessions').select('id, title')
    .eq('group_id', groupId).order('created_at', { ascending: false }).limit(20)
  if (error) fail(error, 'load vod sessions')
  const titles = new Map(((sessions ?? []) as { id: string; title: string }[]).map((s) => [s.id, s.title]))
  if (titles.size === 0) return []
  const { data, error: cErr } = await sb.from('vod_review_comments').select('id, session_id, video_time_sec, body, created_at')
    .in('session_id', [...titles.keys()]).not('video_time_sec', 'is', null).order('created_at', { ascending: false }).limit(30)
  if (cErr) fail(cErr, 'load vod moments')
  return ((data ?? []) as { id: string; session_id: string; video_time_sec: number; body: string; created_at: string }[]).map((c) => ({
    commentId: c.id, vodSessionId: c.session_id, sessionTitle: titles.get(c.session_id) ?? '', atSec: c.video_time_sec, body: c.body, createdAt: c.created_at,
  }))
}
