/**
 * Staff XP (DECISIONS 06/12 « XP du staff : toutes les actions », then « XP du staff sur le serveur »).
 *
 * Every action a coach, manager, analyst or owner can do earns XP, for whoever performs it (a captain who organises
 * earns too). Frequent actions give little, rare ones more; the longer the action takes on paper, the more XP.
 * The player's own XP (session games, reviews, micro-reviews, assessment) is not touched here.
 *
 * Two kinds of actions (STAFF_XP_ACTIONS[...].where):
 *   - 'server': the group's actions (planning, tasks, trials, members, tournaments, coaching, follow-up, team sessions,
 *     analyst, « À revoir »). Paid by Supabase itself, by a trigger on the table the action writes
 *     (supabase/migrations/20261206180000_staff_xp_server.sql, public.staff_xp_actions = this table, checked by
 *     tests/unit/staffXpServerSync.test.ts). Works on the desktop and the web app alike; no client can ask for XP.
 *     STAFF_XP_SERVER_CHANNELS: the desktop channels after which it re-reads its server XP (toast, level).
 *   - 'local': what only exists on this PC (local teams, drafts, imports, .rofl, LFT export, a solo game's « À revoir »).
 *     Paid by the main process after the handler resolved (electron/main/staffXp.ts, STAFF_XP_CHANNELS), into the local
 *     ledger (Prisma StaffXpEntry) and the local XP, like a game or a review.
 *
 * Level (desktop and web): local XP (published by the desktop, public.set_my_local_xp) + server staff XP (public.my_xp).
 *
 * Guardrails, the same on both sides (server: SQL; local: decideAwards / decideRevokes, tests/unit/staffXpCore.test.ts):
 *   - once per object: the same action on the same object never pays twice, deleted or not;
 *   - deleting within 24 h takes the XP back (create, delete, recreate earns once);
 *   - a per-action daily cap and a global staff cap per day (taken-back entries still count, churn burns the cap);
 *   - nothing on failure: a refused action, a thrown error, `{ ok: false }`, `{ canceled: true }`, an empty import.
 *
 * Calibration (docs/notes/XP_STAFF_BAREME_06-12.md): one active staff week ≈ 600-1 000 XP, like an active player week
 * (a 3-game session with 2 reviews = 175 XP).
 */

export const STAFF_XP_GLOBAL_DAILY_CAP = 300
/** Deleting the object within this window takes the XP back. */
export const STAFF_XP_REVOKE_WINDOW_MS = 24 * 60 * 60 * 1000

export type StaffXpArea = 'planning' | 'tasks' | 'trials' | 'members' | 'tournaments' | 'coaching' | 'followup' | 'sessions' | 'analyst' | 'imports' | 'review'

export interface StaffXpAction {
  xp: number
  /** Most times the action pays per local day. */
  dailyCap: number
  area: StaffXpArea
  /** Who pays it: the Supabase trigger of the action's table, or this PC's main process. */
  where: 'server' | 'local'
}

/** Action ids double as i18n keys: `staffXp.actions.<id>`. */
export const STAFF_XP_ACTIONS = {
  // ── Management › Planning ───────────────────────────────────────────────
  event_create: { xp: 8, dailyCap: 6, area: 'planning', where: 'server' },
  match_create: { xp: 12, dailyCap: 4, area: 'planning', where: 'server' },
  event_edit: { xp: 2, dailyCap: 5, area: 'planning', where: 'server' },
  scrim_prep: { xp: 20, dailyCap: 3, area: 'planning', where: 'server' },
  scrim_result: { xp: 15, dailyCap: 3, area: 'planning', where: 'server' },
  event_request_create: { xp: 3, dailyCap: 3, area: 'planning', where: 'server' },
  event_request_schedule: { xp: 6, dailyCap: 4, area: 'planning', where: 'server' },
  event_request_answer: { xp: 2, dailyCap: 5, area: 'planning', where: 'server' },
  event_remind: { xp: 3, dailyCap: 3, area: 'planning', where: 'server' },
  calendar_ics: { xp: 10, dailyCap: 1, area: 'planning', where: 'server' },
  // 11/12: announcements are gone (DECISIONS 11/12), nothing earns these two any more. Kept for the XP already earned:
  // staff_xp_ledger rows reference staff_xp_actions, and the history still names them.
  announcement_create: { xp: 8, dailyCap: 3, area: 'planning', where: 'server' },
  announcement_pin: { xp: 1, dailyCap: 3, area: 'planning', where: 'server' },
  discussion_add: { xp: 2, dailyCap: 10, area: 'planning', where: 'server' },
  wellbeing_threshold: { xp: 5, dailyCap: 1, area: 'planning', where: 'server' },
  // ── Management › Tâches ─────────────────────────────────────────────────
  task_create: { xp: 4, dailyCap: 10, area: 'tasks', where: 'server' },
  task_done: { xp: 3, dailyCap: 10, area: 'tasks', where: 'server' },
  pov_request: { xp: 6, dailyCap: 5, area: 'tasks', where: 'server' },
  review_request: { xp: 5, dailyCap: 3, area: 'tasks', where: 'server' },
  // ── Management › Essais ─────────────────────────────────────────────────
  trial_create: { xp: 15, dailyCap: 5, area: 'trials', where: 'server' },
  trial_update: { xp: 3, dailyCap: 5, area: 'trials', where: 'server' },
  trial_status: { xp: 5, dailyCap: 5, area: 'trials', where: 'server' },
  trial_verdict: { xp: 25, dailyCap: 3, area: 'trials', where: 'server' },
  trial_evaluation: { xp: 30, dailyCap: 4, area: 'trials', where: 'server' },
  // ── Management › Groupe, membres, rôles, LFT, rapports ──────────────────
  group_create: { xp: 50, dailyCap: 1, area: 'members', where: 'server' },
  group_logo: { xp: 5, dailyCap: 1, area: 'members', where: 'server' },
  invite_create: { xp: 5, dailyCap: 3, area: 'members', where: 'server' },
  member_roles: { xp: 3, dailyCap: 6, area: 'members', where: 'server' },
  member_remove: { xp: 2, dailyCap: 3, area: 'members', where: 'server' },
  guest_add: { xp: 8, dailyCap: 5, area: 'members', where: 'server' },
  guest_update: { xp: 2, dailyCap: 5, area: 'members', where: 'server' },
  guest_merge: { xp: 5, dailyCap: 5, area: 'members', where: 'server' },
  roster_lineup: { xp: 5, dailyCap: 2, area: 'members', where: 'server' },
  stats_selection: { xp: 2, dailyCap: 1, area: 'members', where: 'server' },
  lft_export: { xp: 20, dailyCap: 1, area: 'members', where: 'local' },
  report_share: { xp: 30, dailyCap: 1, area: 'members', where: 'server' },
  // ── Management › Tournois ───────────────────────────────────────────────
  tournament_create: { xp: 30, dailyCap: 2, area: 'tournaments', where: 'server' },
  tournament_edit: { xp: 3, dailyCap: 3, area: 'tournaments', where: 'server' },
  tournament_series: { xp: 15, dailyCap: 2, area: 'tournaments', where: 'server' },
  tournament_team: { xp: 4, dailyCap: 10, area: 'tournaments', where: 'server' },
  tournament_match: { xp: 5, dailyCap: 8, area: 'tournaments', where: 'server' },
  tournament_other_match: { xp: 2, dailyCap: 15, area: 'tournaments', where: 'server' },
  tournament_result: { xp: 12, dailyCap: 4, area: 'tournaments', where: 'server' },
  tournament_finish: { xp: 30, dailyCap: 1, area: 'tournaments', where: 'server' },
  // ── Coaching › Joueurs ──────────────────────────────────────────────────
  game_comment: { xp: 5, dailyCap: 10, area: 'coaching', where: 'server' },
  comment_resolve: { xp: 1, dailyCap: 10, area: 'coaching', where: 'server' },
  objective_assign: { xp: 15, dailyCap: 5, area: 'coaching', where: 'server' },
  objective_close: { xp: 3, dailyCap: 5, area: 'coaching', where: 'server' },
  devplan_create: { xp: 40, dailyCap: 2, area: 'coaching', where: 'server' },
  devplan_axis: { xp: 5, dailyCap: 5, area: 'coaching', where: 'server' },
  devplan_axis_status: { xp: 3, dailyCap: 5, area: 'coaching', where: 'server' },
  devplan_checkin: { xp: 10, dailyCap: 5, area: 'coaching', where: 'server' },
  devplan_progress: { xp: 3, dailyCap: 3, area: 'coaching', where: 'server' },
  micro_correction: { xp: 4, dailyCap: 25, area: 'coaching', where: 'server' },
  codex_rule: { xp: 10, dailyCap: 3, area: 'coaching', where: 'server' },
  staff_note: { xp: 5, dailyCap: 6, area: 'coaching', where: 'server' },
  vod_session_create: { xp: 25, dailyCap: 2, area: 'coaching', where: 'server' },
  vod_comment: { xp: 10, dailyCap: 3, area: 'coaching', where: 'server' },
  vod_action_item: { xp: 3, dailyCap: 6, area: 'coaching', where: 'server' },
  vod_assignment: { xp: 5, dailyCap: 5, area: 'coaching', where: 'server' },
  vod_assignment_done: { xp: 3, dailyCap: 5, area: 'coaching', where: 'server' },
  // ── Coaching › Suivi d'équipe ───────────────────────────────────────────
  followup_agenda: { xp: 30, dailyCap: 2, area: 'followup', where: 'server' },
  followup_agenda_publish: { xp: 2, dailyCap: 2, area: 'followup', where: 'server' },
  followup_point: { xp: 4, dailyCap: 8, area: 'followup', where: 'server' },
  followup_note: { xp: 8, dailyCap: 5, area: 'followup', where: 'server' },
  followup_kpi: { xp: 8, dailyCap: 3, area: 'followup', where: 'server' },
  followup_resource: { xp: 8, dailyCap: 3, area: 'followup', where: 'server' },
  followup_week_coach: { xp: 25, dailyCap: 1, area: 'followup', where: 'server' },
  // ── Sessions d'équipe ───────────────────────────────────────────────────
  team_session_start: { xp: 15, dailyCap: 2, area: 'sessions', where: 'server' },
  team_session_end: { xp: 10, dailyCap: 2, area: 'sessions', where: 'server' },
  team_session_attendance: { xp: 2, dailyCap: 2, area: 'sessions', where: 'server' },
  team_session_objectives: { xp: 8, dailyCap: 2, area: 'sessions', where: 'server' },
  team_session_game_info: { xp: 2, dailyCap: 6, area: 'sessions', where: 'server' },
  team_session_objective_result: { xp: 3, dailyCap: 6, area: 'sessions', where: 'server' },
  team_session_review: { xp: 30, dailyCap: 3, area: 'sessions', where: 'server' },
  team_session_feedback: { xp: 10, dailyCap: 2, area: 'sessions', where: 'server' },
  group_fundamental: { xp: 8, dailyCap: 2, area: 'sessions', where: 'server' },
  prep_message: { xp: 5, dailyCap: 2, area: 'sessions', where: 'server' },
  prep_player_objectives: { xp: 4, dailyCap: 10, area: 'sessions', where: 'server' },
  prep_draft: { xp: 6, dailyCap: 4, area: 'sessions', where: 'server' },
  prep_reorder: { xp: 1, dailyCap: 2, area: 'sessions', where: 'server' },
  // ── Analyste ────────────────────────────────────────────────────────────
  draft_log: { xp: 6, dailyCap: 6, area: 'analyst', where: 'server' },
  draft_log_edit: { xp: 1, dailyCap: 6, area: 'analyst', where: 'server' },
  dossier_save: { xp: 15, dailyCap: 3, area: 'analyst', where: 'server' },
  dossier_publish: { xp: 20, dailyCap: 2, area: 'analyst', where: 'server' },
  dossier_refresh: { xp: 3, dailyCap: 3, area: 'analyst', where: 'server' },
  // ── Équipes locales, imports ────────────────────────────────────────────
  team_create: { xp: 15, dailyCap: 2, area: 'imports', where: 'local' },
  team_member_add: { xp: 3, dailyCap: 10, area: 'imports', where: 'local' },
  team_pool: { xp: 2, dailyCap: 10, area: 'imports', where: 'local' },
  team_publish: { xp: 15, dailyCap: 1, area: 'imports', where: 'server' },
  roster_link: { xp: 3, dailyCap: 5, area: 'imports', where: 'server' },
  team_scout: { xp: 5, dailyCap: 3, area: 'imports', where: 'local' },
  draft_plan: { xp: 5, dailyCap: 4, area: 'imports', where: 'local' },
  game_import: { xp: 3, dailyCap: 10, area: 'imports', where: 'local' },
  rofl_import: { xp: 8, dailyCap: 5, area: 'imports', where: 'local' },
  external_import: { xp: 10, dailyCap: 3, area: 'imports', where: 'local' },
  custom_csv_import: { xp: 10, dailyCap: 2, area: 'imports', where: 'local' },
  // ── « À revoir » ────────────────────────────────────────────────────────
  moment_dismiss: { xp: 3, dailyCap: 10, area: 'review', where: 'server' },
  /** The same, on a solo game's « À revoir » (local micro-review, no group). */
  moment_dismiss_solo: { xp: 3, dailyCap: 10, area: 'review', where: 'local' },
} as const satisfies Record<string, StaffXpAction>

export type StaffXpActionId = keyof typeof STAFF_XP_ACTIONS

// ── IPC channel → action (local) and channels the server pays for ───────────────────────────────────────────────────

/** What one successful IPC call earns: the action, and the objects it is counted once for (none = no XP). */
export interface StaffXpGrant { action: StaffXpActionId; objectIds: string[] }

export interface StaffXpChannelRule {
  /** Earn: the action and its objects, from the call's arguments and result. null = this call earns nothing. */
  earn?: (args: readonly unknown[], result: unknown) => StaffXpGrant | null
  /** Take back (a delete): the actions whose entry on these objects is reversed when younger than 24 h. */
  revoke?: (args: readonly unknown[], result: unknown) => { actions: StaffXpActionId[]; objectIds: string[] } | null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : typeof v === 'number' ? String(v) : null)
const field = (v: unknown, k: string): unknown => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined)
/** A created row's id: the result itself (string) or its `id`. */
const resultId = (r: unknown): string | null => str(r) ?? str(field(r, 'id'))
/** The local day (YYYY-MM-DD) of `now`, for « once per day » objects. */
export const localDay = (now: Date): string =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/** Short, stable fingerprint of a text (for rows whose insert returns no id). */
export function textKey(s: unknown): string {
  const t = typeof s === 'string' ? s.trim().toLowerCase() : ''
  let h = 2166136261
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) }
  return (h >>> 0).toString(36)
}

const one = (action: StaffXpActionId, id: string | null): StaffXpGrant | null => (id ? { action, objectIds: [id] } : null)
const join = (...parts: Array<string | null>): string | null => (parts.every((p) => p) ? parts.join(':') : null)
/** Earn `action` once per object found by `pick`. */
const on = (action: StaffXpActionId, pick: (args: readonly unknown[], result: unknown) => string | null): StaffXpChannelRule =>
  ({ earn: (a, r) => one(action, pick(a, r)) })
const created = (_a: readonly unknown[], r: unknown) => resultId(r)
const takeBack = (actions: StaffXpActionId[], i = 0): StaffXpChannelRule['revoke'] =>
  (a) => { const id = str(a[i]); return id ? { actions, objectIds: [id] } : null }

/**
 * Channels whose action is paid by the SERVER (supabase/migrations/20261206180000_staff_xp_server.sql: a trigger on the
 * table the action writes). The desktop only re-reads its server XP after them, for the toast and the level.
 */
export const STAFF_XP_SERVER_CHANNELS: readonly string[] = [
  'calendar:create-event',
  'calendar:save-match-event',
  'calendar:update-event',
  'calendar:delete-event',
  'calendar:update-match-detail',
  'calendar:create-request',
  'calendar:delete-request',
  'calendar:schedule-request',
  'calendar:set-request-status',
  'calendar:decline-request',
  'organisation:remind',
  'calendar:create-subscription',
  'discussion:add',
  'discussion:delete',
  'wellbeing:set-load-threshold',
  'tasks:create',
  'tasks:set-status',
  'tasks:delete',
  'tasks:request-pov',
  'tasks:request-review',
  'trials:create',
  'trials:invite',
  'trials:update',
  'trials:set-status',
  'trials:delete',
  'trials:add-evaluation',
  'collab:create-group',
  'collab:set-group-logo',
  'collab:create-invite',
  'collab:set-member-role',
  'collab:set-member-staff-roles',
  'collab:set-member-coach-level',
  'collab:set-captain',
  'collab:set-referent-manager',
  'roster:set-roles',
  'collab:remove-member',
  'guests:add',
  'guests:update',
  'guests:remove',
  'guests:confirm-merge',
  'roster:set-lineup',
  'stats-selection:set',
  'report:create-share',
  'tournaments:save',
  'tournaments:delete',
  'tournaments:save-series',
  'tournaments:delete-series',
  'tournaments:save-team',
  'tournaments:delete-team',
  'tournaments:save-match',
  'tournaments:delete-match',
  'tournaments:save-other-match',
  'tournaments:delete-other-match',
  'tournaments:set-result',
  'tournaments:finish',
  'tournaments:upload-logo',
  'tournaments:set-reminder',
  'tournaments:skip-week',
  'collab:add-comment',
  'collab:delete-comment',
  'collab:resolve-comment',
  'collab:assign-objective',
  'collab:set-assignment-status',
  'devplan:create',
  'devplan:add-axis',
  'devplan:set-axis-status',
  'devplan:add-checkin',
  'devplan:set-progress',
  'microreview-cloud:set-verdict',
  'team-codex:add',
  'staffnotes:add',
  'vodreview:create-session',
  'vodreview:delete-session',
  'vodreview:add-comment',
  'vodreview:add-action-item',
  'vodreview:set-assignment',
  'vodreview:set-assignment-status',
  'followup:agenda-save',
  'followup:agenda-set-visible',
  'followup:point-create',
  'followup:point-delete',
  'followup:note-create',
  'followup:note-delete',
  'followup:kpi-add',
  'followup:kpi-remove',
  'followup:resource-add',
  'followup:resource-delete',
  'followup:week-set-coach',
  'team-session:start',
  'team-session:end',
  'team-session:set-attendance',
  'team-session:set-objectives',
  'team-session:set-our-team-id',
  'team-session:set-enemy-team-name',
  'team-session-history:set-objective-result',
  'team-session-history:delete',
  'team-session-review:create',
  'team-session-review:feedback-submit',
  'group-fundamentals:add',
  'session-prep:set-message',
  'session-prep:set-player-objectives',
  'session-prep:attach-draft',
  'session-prep:attach-local-draft',
  'session-prep:attach-shared-draft',
  'session-prep:reorder-drafts',
  'analyst:draft-log-create',
  'analyst:draft-log-update',
  'analyst:draft-log-delete',
  'analyst:dossier-save',
  'analyst:dossier-publish',
  'analyst:dossier-refresh',
  'team:publish-to-group',
  'team:link-roster-member',
  'review-dismissals:dismiss',
  'review-dismissals:undo'
]

/** The LOCAL actions' channels: what each successful call earns (or takes back) on this PC. */
export const STAFF_XP_CHANNELS: Record<string, StaffXpChannelRule> = {
  // Groupe, membres, rôles
  'lft:export-png': { earn: (_a, r) => (field(r, 'copied') === true || str(field(r, 'filePath')) ? one('lft_export', 'poster') : null) },
  // Équipes locales, imports
  'team:create': on('team_create', created),
  'team:delete': { revoke: takeBack(['team_create']) },
  'team:add-member': on('team_member_add', created),
  'team:remove-member': { revoke: takeBack(['team_member_add']) },
  'team:pool-upsert': { earn: (a) => one('team_pool', join(str(a[0]), str(a[1]), str(a[2]))) },
  'team:scout-team': { earn: (a) => (Array.isArray(a[0]) ? one('team_scout', textKey(JSON.stringify([...a[0]].sort()))) : null) },
  'draft:create': on('draft_plan', created),
  'draft:delete': { revoke: takeBack(['draft_plan']) },
  'session:import-games': {
    earn: (_a, r) => {
      if (!Array.isArray(r)) return null
      const ids = r.map((g) => str(field(g, 'matchId')) ?? resultId(g)).filter((x): x is string => !!x)
      return ids.length > 0 ? { action: 'game_import', objectIds: ids } : null
    },
  },
  'replay:import-rofl': { earn: (_a, r) => (field(r, 'ok') === true ? one('rofl_import', str(field(r, 'matchId')) ?? str(field(r, 'gameId'))) : null) },
  'external:import': { earn: (_a, r) => (Number(field(r, 'added')) > 0 ? one('external_import', join(str(field(r, 'seriesId')) ?? 'new', String(field(r, 'added')), textKey(JSON.stringify(field(r, 'skipped') ?? null)))) : null) },
  'external:import-paths': { earn: (a, r) => (Number(field(r, 'added')) > 0 ? one('external_import', join(str(field(r, 'seriesId')) ?? 'new', textKey(JSON.stringify(a[1] ?? null)))) : null) },
  'team:import-custom-game-csv': { earn: (a, r) => (r != null && field(r, 'ok') !== false && field(r, 'canceled') !== true ? one('custom_csv_import', join(str(a[0]), resultId(r) ?? textKey(JSON.stringify(r)))) : null) },
  // « À revoir »
  'microreview:dismiss-moment': { earn: (a) => one('moment_dismiss_solo', join(str(field(a[0], 'gameId')), str(field(a[0], 'momentKey')))) },
}

/** A handler result that reports a failure without throwing earns nothing. */
export function isFailedResult(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false
  const o = r as Record<string, unknown>
  return o.ok === false || o.canceled === true || o.cancelled === true || (typeof o.error === 'string' && o.error.length > 0)
}

// ── Ledger decisions (pure) ────────────────────────────────────────────────

export interface LedgerRow { action: string; objectId: string; xp: number; createdAt: Date; revokedAt: Date | null }

export interface AwardDecision { action: StaffXpActionId; objectId: string; xp: number }

/**
 * What a grant pays, given the ledger rows already there for this user: `existing` (same action, any of the objects,
 * any date) and `today` (every staff row of the local day, revoked or not). Objects already in the ledger pay nothing;
 * the rest pay the action's XP while the action's daily count and the global daily XP allow (the last one may be cut).
 */
export function decideAwards(grant: StaffXpGrant, existing: readonly LedgerRow[], today: readonly LedgerRow[]): AwardDecision[] {
  const def = STAFF_XP_ACTIONS[grant.action]
  if (!def) return []
  const seen = new Set(existing.filter((r) => r.action === grant.action).map((r) => r.objectId))
  let count = today.filter((r) => r.action === grant.action).length
  let total = today.reduce((s, r) => s + r.xp, 0)
  const out: AwardDecision[] = []
  for (const objectId of new Set(grant.objectIds)) {
    if (!objectId || objectId.length > 191 || seen.has(objectId)) continue
    if (count >= def.dailyCap) break
    const xp = Math.min(def.xp, STAFF_XP_GLOBAL_DAILY_CAP - total)
    if (xp <= 0) break
    out.push({ action: grant.action, objectId, xp })
    seen.add(objectId)
    count++
    total += xp
  }
  return out
}

/** The rows a delete takes back: not yet revoked, younger than 24 h. */
export function decideRevokes<T extends LedgerRow>(rows: readonly T[], now: Date): T[] {
  return rows.filter((r) => r.revokedAt == null && r.xp > 0 && now.getTime() - r.createdAt.getTime() < STAFF_XP_REVOKE_WINDOW_MS)
}

/** Start of the local day of `now` (caps reset at local midnight). */
export function startOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

// ── Bridge contract (window.api: electron/preload + electron/main/staffXp.ts, web/src/staffXpWeb.ts) ─────────

export interface StaffXpGained { action: StaffXpActionId; xp: number; total: number }
export interface StaffXpHistoryRow { action: string; xp: number; createdAt: string; revoked: boolean }
export interface StaffXpTotals { localXp: number; staffXp: number; totalXp: number }
export interface StaffXpApi {
  /** Local XP + server staff XP = the level, the same on the desktop and the web (null: unknown, signed out). */
  xpTotals: () => Promise<StaffXpTotals | null>
  /** The latest staff actions paid (newest first). */
  xpHistory: (limit?: number) => Promise<StaffXpHistoryRow[]>
  /** One event per paid action (« +N XP · action » toast). Returns the unsubscribe. */
  onXpGained: (cb: (e: StaffXpGained) => void) => () => void
  /**
   * Counter-audit N20: a group action was done while the server cannot pay staff XP yet (20261206180000 not applied).
   * Optional (an older bridge has none). Returns the unsubscribe.
   */
  onXpPending?: (cb: () => void) => () => void
}

/**
 * Counter-audit N20: the server has no staff XP yet (its table or functions are missing: PGRST202 / PGRST205 / 42P01 /
 * 42883). Then a group action pays nothing, said once a session instead of a warning after each action.
 */
export function isStaffXpServerMissing(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null
  const code = typeof e?.code === 'string' ? e.code : ''
  const msg = typeof e?.message === 'string' ? e.message : ''
  return ['PGRST202', 'PGRST205', '42883', '42P01'].includes(code) || /could not find the (function|table)|(function|relation) [^ ]+ does not exist/i.test(msg)
}

/** Number of distinct actions in the table (for the doc and the report). */
export const STAFF_XP_ACTION_COUNT = Object.keys(STAFF_XP_ACTIONS).length
