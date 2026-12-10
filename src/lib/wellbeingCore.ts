import type { SupabaseClient } from '@supabase/supabase-js'
import type { EnergyWinrateCorrelation, NewWellbeingCheckinInput, WellbeingAlertOutcome, WellbeingCheckin, WellbeingConsent, WellbeingConsentVersion, WellbeingEventAlert, WellbeingRecoveryAnswer } from './wellbeing'
import { WELLBEING_CRITICAL, WELLBEING_LOW } from './wellbeing'
import { fail } from './supabaseErrors'

/**
 * Wellbeing & load (E6), same pattern as devPlanCore.ts. Purely server-side
 * — desktop and web call these identically.
 */

interface CheckinRow { id: string; user_id: string; energy: number; mood: number; sleep: number; note: string | null; created_at: string }

const toCheckin = (r: CheckinRow): WellbeingCheckin => ({
  id: r.id, userId: r.user_id, energy: r.energy, mood: r.mood, sleep: r.sleep, note: r.note, createdAt: r.created_at,
})

/**
 * Audit v2 B3: never lose a check-in. A server still on 1-5 refuses a 0 (23514): the check-in is saved again with each
 * 0 raised to 1, and `zeroRaised` tells the screen to say so.
 */
export async function addCheckin(sb: SupabaseClient, input: NewWellbeingCheckinInput): Promise<{ zeroRaised: boolean }> {
  const row = { energy: input.energy, mood: input.mood, sleep: input.sleep, note: input.note ?? null }
  const { error } = await sb.from('wellbeing_checkins').insert(row)
  if (!error) return { zeroRaised: false }
  if (error.code === '23514' && Math.min(row.energy, row.mood, row.sleep) === 0) {
    const raised = { ...row, energy: Math.max(1, row.energy), mood: Math.max(1, row.mood), sleep: Math.max(1, row.sleep) }
    const retry = await sb.from('wellbeing_checkins').insert(raised)
    if (!retry.error) return { zeroRaised: true }
    fail(retry.error, 'add check-in')
  }
  fail(error, 'add check-in')
}

/** Audit v2 B3: the lowest value the server accepts, 0 once wellbeing_scale exists (20261207120000), else 1. */
export async function getScaleMin(sb: SupabaseClient): Promise<0 | 1> {
  const { data, error } = await sb.rpc('wellbeing_scale')
  if (error || !data || typeof (data as { min?: unknown }).min !== 'number') return 1
  return (data as { min: number }).min === 0 ? 0 : 1
}

export async function listMine(sb: SupabaseClient, userId: string, limit = 30): Promise<WellbeingCheckin[]> {
  const { data, error } = await sb.from('wellbeing_checkins')
    .select('id, user_id, energy, mood, sleep, note, created_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(limit)
  if (error) fail(error, 'list check-ins')
  return (data as CheckinRow[]).map(toCheckin)
}

/** RLS-filtered: rows for players who have not opted in (`share_wellbeing`) for this group are simply absent. */
export async function listForGroup(sb: SupabaseClient, playerIds: string[], limit = 200): Promise<WellbeingCheckin[]> {
  if (playerIds.length === 0) return []
  const { data, error } = await sb.from('wellbeing_checkins')
    .select('id, user_id, energy, mood, sleep, note, created_at')
    .in('user_id', playerIds).order('created_at', { ascending: false }).limit(limit)
  if (error) fail(error, 'list group check-ins')
  return (data as CheckinRow[]).map(toCheckin)
}

// ── Weekly load threshold (E6 v2) ───────────────────────────────────────
// The combined "weekly play load > X h + declining mood" alert
// (run_weekly_load_check, pg_cron) is server-side and gated on BOTH
// share_stats AND share_wellbeing — a player with only one of the two
// consents never triggers it. X itself is a per-group staff setting.

export async function getWeeklyLoadThreshold(sb: SupabaseClient, groupId: string): Promise<number> {
  const { data, error } = await sb.from('groups').select('weekly_load_threshold_hours').eq('id', groupId).single()
  if (error) fail(error, 'get weekly load threshold')
  return data.weekly_load_threshold_hours
}

/** Narrow RPC (not a direct table update) so coach/analyst can tune this
 *  one operational setting without the general `groups` UPDATE policy
 *  (owner-only, for name/kind) being widened for them. */
export async function setWeeklyLoadThreshold(sb: SupabaseClient, groupId: string, hours: number): Promise<void> {
  const { error } = await sb.rpc('set_weekly_load_threshold', { p_group: groupId, p_hours: hours })
  if (error) fail(error, 'set weekly load threshold')
}

// ── pure helpers (no I/O) ───────────────────────────────────────────────

/** True when the daily-average mood has strictly declined for the last 3 days that have a check-in. */
export function computeMoodDeclineAlert(checkins: WellbeingCheckin[]): boolean {
  const byDay = new Map<string, number[]>()
  for (const c of checkins) {
    const day = c.createdAt.slice(0, 10)
    const arr = byDay.get(day) ?? []
    arr.push(c.mood)
    byDay.set(day, arr)
  }
  const days = [...byDay.entries()]
    .map(([day, moods]) => ({ day, avg: moods.reduce((a, b) => a + b, 0) / moods.length }))
    .sort((a, b) => a.day.localeCompare(b.day))
  if (days.length < 3) return false
  const [d1, d2, d3] = days.slice(-3)
  return d1.avg > d2.avg && d2.avg > d3.avg
}

/** Win rate on days where the player's average logged energy was low (<=2) vs. every other day with a game. */
export function computeEnergyWinrateCorrelation(
  checkins: WellbeingCheckin[],
  games: Array<{ win: boolean; gameEndAt: number | string | null }>,
): EnergyWinrateCorrelation {
  const energyByDay = new Map<string, number[]>()
  for (const c of checkins) {
    const day = c.createdAt.slice(0, 10)
    const arr = energyByDay.get(day) ?? []
    arr.push(c.energy)
    energyByDay.set(day, arr)
  }

  let lowWins = 0, lowTotal = 0, otherWins = 0, otherTotal = 0
  for (const g of games) {
    if (g.gameEndAt == null) continue
    const day = new Date(g.gameEndAt).toISOString().slice(0, 10)
    const energies = energyByDay.get(day)
    if (!energies || energies.length === 0) continue
    const avgEnergy = energies.reduce((a, b) => a + b, 0) / energies.length
    if (avgEnergy <= 2) { lowTotal++; if (g.win) lowWins++ } else { otherTotal++; if (g.win) otherWins++ }
  }

  return {
    lowEnergyGames: lowTotal, lowEnergyWinrate: lowTotal > 0 ? Math.round((lowWins / lowTotal) * 100) : null,
    otherGames: otherTotal, otherWinrate: otherTotal > 0 ? Math.round((otherWins / otherTotal) * 100) : null,
  }
}

// ── Alerts on the Planning (07/12, migration 20261207120000) ─────────────────────────────────────────────────────

interface AlertRow {
  id: string; group_id: string; event_id: string; user_id: string; reported_at: string; prompt_sent_at: string | null
  deadline_at: string | null; auto_cancel: boolean; answer: WellbeingRecoveryAnswer | null; kept_by: string | null
  outcome: WellbeingAlertOutcome | null; outcome_reason: WellbeingEventAlert['outcomeReason']
}
const ALERT_COLUMNS = 'id, group_id, event_id, user_id, reported_at, prompt_sent_at, deadline_at, auto_cancel, answer, kept_by, outcome, outcome_reason'
const toAlert = (r: AlertRow): WellbeingEventAlert => ({
  id: r.id, groupId: r.group_id, eventId: r.event_id, userId: r.user_id, reportedAt: r.reported_at, promptSentAt: r.prompt_sent_at,
  deadlineAt: r.deadline_at, autoCancel: r.auto_cancel, answer: r.answer, keptBy: r.kept_by, outcome: r.outcome, outcomeReason: r.outcome_reason,
})
/** Before the migration the table does not exist: no alert, not an error. */
const missingTable = (e: { code?: string } | null) => e?.code === '42P01' || e?.code === 'PGRST205'

/**
 * The alerts of a group that still matter: open, or asking for a sub (the event stays greyed). Cyber W1/W2: through
 * list_wellbeing_event_alerts, for the player concerned and the people told (coach, managers, the owner without a
 * manager); a neutral status only, the answer and its reason are never returned (null here).
 */
export async function listEventAlerts(sb: SupabaseClient, groupId: string): Promise<WellbeingEventAlert[]> {
  const { data, error } = await sb.rpc('list_wellbeing_event_alerts', { p_group: groupId })
  if (missingTable(error) || error?.code === 'PGRST202' || error?.code === '42883') return []
  if (error) fail(error, 'list wellbeing alerts')
  return ((data ?? []) as Array<Omit<AlertRow, 'answer' | 'outcome_reason'>>).map((r) => toAlert({ ...r, answer: null, outcome_reason: null }))
}

/** My questions waiting for an answer. */
export async function listMyRecoveryChecks(sb: SupabaseClient, userId: string): Promise<WellbeingEventAlert[]> {
  const { data, error } = await sb.from('wellbeing_event_alerts').select(ALERT_COLUMNS)
    .eq('user_id', userId).is('outcome', null).is('answer', null).not('prompt_sent_at', 'is', null).limit(20)
  if (missingTable(error)) return []
  if (error) fail(error, 'list my wellbeing questions')
  return (data as AlertRow[]).map(toAlert)
}

export async function answerRecovery(sb: SupabaseClient, alertId: string, answer: WellbeingRecoveryAnswer): Promise<WellbeingAlertOutcome> {
  const { data, error } = await sb.rpc('answer_wellbeing_recovery', { p_alert: alertId, p_answer: answer })
  if (error) fail(error, 'answer wellbeing question')
  return data as WellbeingAlertOutcome
}

export async function keepScrim(sb: SupabaseClient, alertId: string): Promise<void> {
  const { error } = await sb.rpc('keep_wellbeing_scrim', { p_alert: alertId })
  if (error) fail(error, 'keep scrim')
}

export type WellbeingStateKey = 'energy' | 'mood' | 'sleep'
const STATE_KEYS: WellbeingStateKey[] = ['energy', 'mood', 'sleep']

/** The states of a check-in at or under `max` (pure, tested): what the server would name to the staff. */
export function statesAtOrUnder(c: Pick<NewWellbeingCheckinInput, WellbeingStateKey>, max: number): Array<{ state: WellbeingStateKey; value: number }> {
  return STATE_KEYS.filter((k) => c[k] <= max).map((k) => ({ state: k, value: c[k] }))
}

/** 'critical' (a 0), 'low' (2 or less), or null. */
export function checkinLevel(c: Pick<NewWellbeingCheckinInput, WellbeingStateKey>): 'critical' | 'low' | null {
  const min = Math.min(c.energy, c.mood, c.sleep)
  return min <= WELLBEING_CRITICAL ? 'critical' : min <= WELLBEING_LOW ? 'low' : null
}

/**
 * What a check-in tells each group's staff (pure, tested), shown before saving it: a 0 always flags the coming events
 * (« possible indisponibilité »), the state and value only where wellbeing is shared; a low (1-2) reaches only the
 * groups where it is shared.
 */
export function sharePreview(c: Pick<NewWellbeingCheckinInput, WellbeingStateKey>, groups: Array<{ id: string; name: string; shared: boolean }>):
  Array<{ groupId: string; groupName: string; tells: 'details' | 'unavailability' | 'nothing'; states: Array<{ state: WellbeingStateKey; value: number }> }> {
  const level = checkinLevel(c)
  return groups.map((g) => {
    const states = statesAtOrUnder(c, level === 'critical' ? WELLBEING_CRITICAL : WELLBEING_LOW)
    const tells = level === null ? 'nothing' : g.shared ? 'details' : level === 'critical' ? 'unavailability' : 'nothing'
    return { groupId: g.id, groupName: g.name, tells, states: tells === 'details' ? states : [] }
  })
}

/** An event is greyed while an alert on it is open or asks for a sub (pure, tested). */
export function greyedEventIds(alerts: WellbeingEventAlert[]): Set<string> {
  return new Set(alerts.filter((a) => a.outcome === null || a.outcome === 'sub_needed').map((a) => a.eventId))
}

// ── Consent (legal texts v0.3) ───────────────────────────────────────────────

interface ConsentEventRow { granted: boolean; version: string; created_at: string }

/** The consent state from the user's events, newest first (pure, tested). */
export function consentFromEvents(events: ConsentEventRow[]): WellbeingConsent {
  const latest = events[0]
  if (!latest) return { status: 'none', version: null, grantedAt: null, withdrawnAt: null }
  const lastGrant = events.find((e) => e.granted)
  return {
    status: latest.granted ? 'granted' : 'withdrawn',
    version: latest.version,
    grantedAt: lastGrant?.created_at ?? null,
    withdrawnAt: latest.granted ? null : latest.created_at,
  }
}

/** Current consent of `userId` (their own events: RLS lets nobody else read them). */
export async function getConsent(sb: SupabaseClient, userId: string): Promise<WellbeingConsent> {
  const { data, error } = await sb.from('wellbeing_consent_events')
    .select('granted, version, created_at')
    .eq('user_id', userId).order('created_at', { ascending: false }).limit(50)
  if (error) fail(error, 'read consent')
  return consentFromEvents(data as ConsentEventRow[])
}

/**
 * Grants or withdraws the consent through set_wellbeing_consent (server time, append-only log). A withdrawal also
 * deletes the check-ins and turns share_wellbeing off, in the same transaction, server side.
 */
export async function setConsent(sb: SupabaseClient, userId: string, granted: boolean, version: WellbeingConsentVersion): Promise<WellbeingConsent> {
  const { error } = await sb.rpc('set_wellbeing_consent', { p_granted: granted, p_version: version })
  if (error) fail(error, 'set consent')
  return getConsent(sb, userId)
}
