/**
 * Supabase Realtime instead of polling (scalability batch 1, 20/11/2026). Shared by the desktop (main process) and
 * the web. Contract: docs/contracts/realtime.md.
 *
 * - **Channels**: one per user (`user:<uid>`: their notifications, plus the tables with no group column, filtered by
 *   RLS) and one per group (`group:<gid>`: team sessions and calendar events of that group). Since
 *   29/11 the rest of the team data (Lobby, roster, team session content, scouting, coaching, Planning) has its own
 *   pair, `user-shared:<uid>` and `group-shared:<gid>` (REALTIME_TABLES, set 'shared').
 * - **What arrives**: a light event (topic, table, group, row id). The screen reloads what it shows with the
 *   existing Core calls: one request per actual change instead of one per poll.
 * - **INSERT and UPDATE only**: Postgres DELETE events are not filtered (by column or by RLS) and would reach every
 *   subscriber. Deletions are picked up by the catch-up after a reconnection and by the screens' own reload on
 *   focus.
 * - **RLS**: Realtime checks each subscriber's SELECT policies for every change. A filter (`group_id=eq.…`) only
 *   narrows what the server evaluates. It never widens what a user may read.
 * - **Live only once confirmed**: SUBSCRIBED only means the channel joined. The server then sends a `system`
 *   message for postgres_changes: `ok` (the hub counts the channel as live) or `error` (e.g. "Unable to subscribe"
 *   when a table is not in the publication: before the migration or after its rollback), treated like
 *   CHANNEL_ERROR. Without a confirmation the channel stays "connecting": the screens keep their normal polling.
 * - **Failure**: a channel that errors, times out or closes is removed at once and subscribed again by the hub alone,
 *   with a growing delay (5 s → 60 s, ±30 % jitter, 60 s straight on "Too many joins") that only starts again from
 *   5 s after 2 min live. Channels open one at a time, 250 ms apart. Meanwhile a slow fallback poll (3 min) emits
 *   `POLL` events, so the screens still refresh. Back online, one `POLL` per topic catches up what was missed, never
 *   more than one per topic and group per minute (incident 30/11, docs/audits/INCIDENT_2026-11-30_SUPABASE.md).
 * - **Kill switch**: public.app_flags `realtime` = false closes every channel of every app (readRealtimeSwitch).
 */

/**
 * - members: the group itself and its members (roster, roles, staff roles, card looks, card champion).
 * - team: the team data the staff publish (Lobby lanes, scouting, drafts, dossiers, draft log, codex).
 * - coaching: tasks, staff notes, dev plans, assignments, comments, VOD reviews, trials, micro-review verdicts.
 */
export type RealtimeTopic =
  | 'notifications' | 'team_sessions' | 'calendar' | 'team_session_reviews'
  | 'members' | 'team' | 'coaching'
export type RealtimeEventKind = 'INSERT' | 'UPDATE' | 'POLL'

export interface RealtimeEvent {
  topic: RealtimeTopic
  /** The table that changed ('' for a POLL). */
  table: string
  event: RealtimeEventKind
  /** The group of the row when the table has one, else null. */
  groupId: string | null
  /** The row's id when it has one, else null. */
  id: string | null
}

/** live: every channel subscribed. fallback: at least one is down and polled slowly. */
export type RealtimeStatus = 'stopped' | 'connecting' | 'live' | 'fallback'

export interface RealtimeTableSpec {
  table: string
  topic: RealtimeTopic
  /** user: filtered on `column = uid`. group: on `column = groupId`. rls: no column to filter on, RLS alone. */
  scope: 'user' | 'group' | 'rls'
  column?: string
  /**
   * core: the first tables (migration 20261120130207, announcements since dropped), on `user:` / `group:` channels.
   * shared: the team data added on 29/11 (migration 20261129120000), on their own `user-shared:` / `group-shared:`
   * channels, so an app that runs before that migration (tables not published: the server refuses the bindings)
   * only loses these, never the core channels.
   * draftlib: the Drafter's answer library and compositions (lot 7, migration 20261216000000), on `group-draftlib:`
   * channels for the same reason: an app shipped before that migration only loses these two tables.
   */
  set: 'core' | 'shared' | 'draftlib'
}

const core = (table: string, topic: RealtimeTopic, scope: RealtimeTableSpec['scope'], column?: string): RealtimeTableSpec =>
  ({ table, topic, scope, ...(column ? { column } : {}), set: 'core' })
const draftlib = (table: string, topic: RealtimeTopic): RealtimeTableSpec => ({ table, topic, scope: 'group', column: 'group_id', set: 'draftlib' })
const shared = (table: string, topic: RealtimeTopic, scope: RealtimeTableSpec['scope'], column?: string): RealtimeTableSpec =>
  ({ table, topic, scope, ...(column ? { column } : {}), set: 'shared' })

/**
 * The tables in the `supabase_realtime` publication. Every one has RLS on with SELECT policies scoped to the user
 * or to the user's groups (checked on production, 29/11): Realtime runs them as the subscriber for each change.
 *
 * Left out on purpose (docs/contracts/realtime.md): `sync_records` (large json, own devices), `team_pool_entries`
 * (a publish rewrites ~100 rows: 100 messages per member for nothing, the `team_rosters` rows of the same publish
 * already say "reload"), `wellbeing_checkins` (consent-scoped health data, staff screen reloads on open and focus).
 */
export const REALTIME_TABLES: RealtimeTableSpec[] = [
  core('notifications', 'notifications', 'user', 'user_id'),
  core('team_sessions', 'team_sessions', 'group', 'group_id'),
  core('calendar_events', 'calendar', 'group', 'group_id'),
  // 11/12: `announcements` left with the feature (DECISIONS 11/12; migration 20261211160000 drops the table).
  core('calendar_event_responses', 'calendar', 'rls'),
  core('team_session_reviews', 'team_session_reviews', 'rls'),

  // The Lobby. `group_members` is not published (Cyber M1, 29/11: a DELETE event sends its key, group_id + user_id,
  // to any subscriber without RLS). Instead a trigger stamps `groups.members_changed_at` at each join, leave, role or
  // look change, so one `groups` UPDATE tells every member to reload. Unfiltered on the user channel: RLS limits it to
  // my groups, including one I was just added to whose group channel is not open yet.
  shared('groups', 'members', 'rls'),
  // The team data the staff publish (Lobby lanes, scouting, drafts, dossiers, draft log, codex, custom games).
  shared('team_rosters', 'team', 'group', 'group_id'),
  shared('team_scouting', 'team', 'group', 'group_id'),
  shared('team_drafts', 'team', 'group', 'group_id'),
  shared('team_custom_games', 'team', 'group', 'group_id'),
  shared('opponent_dossiers', 'team', 'group', 'group_id'),
  shared('draft_log', 'team', 'group', 'group_id'),
  shared('team_codex_rules', 'team', 'group', 'group_id'),
  shared('team_discussion_comments', 'team', 'group', 'group_id'),
  // Planning.
  shared('scrims', 'calendar', 'group', 'group_id'),
  shared('availability_rules', 'calendar', 'group', 'group_id'),
  shared('availability_exceptions', 'calendar', 'group', 'group_id'),
  shared('calendar_event_requests', 'calendar', 'group', 'group_id'),
  shared('calendar_event_attendees', 'calendar', 'rls'),
  shared('scrim_availability', 'calendar', 'rls'),
  // A team session's content (no group column: the session's group is checked by RLS).
  shared('team_session_games', 'team_sessions', 'rls'),
  shared('team_session_attendance', 'team_sessions', 'rls'),
  shared('team_session_objectives', 'team_sessions', 'rls'),
  shared('team_session_player_objectives', 'team_sessions', 'rls'),
  shared('team_session_objective_results', 'team_sessions', 'rls'),
  shared('team_session_drafts', 'team_sessions', 'rls'),
  shared('team_session_prep_notes', 'team_sessions', 'rls'),
  shared('team_session_feedback', 'team_sessions', 'rls'),
  // Coaching.
  shared('tasks', 'coaching', 'group', 'group_id'),
  shared('staff_notes', 'coaching', 'group', 'group_id'),
  shared('dev_plans', 'coaching', 'group', 'group_id'),
  shared('assigned_objectives', 'coaching', 'group', 'group_id'),
  shared('review_comments', 'coaching', 'group', 'group_id'),
  shared('vod_review_sessions', 'coaching', 'group', 'group_id'),
  shared('trial_candidates', 'coaching', 'group', 'group_id'),
  shared('group_fundamentals', 'coaching', 'group', 'group_id'),
  shared('micro_review_verdicts', 'coaching', 'group', 'group_id'),
  shared('vod_review_assignments', 'coaching', 'rls'),
  shared('vod_review_action_items', 'coaching', 'rls'),
  shared('vod_review_comments', 'coaching', 'rls'),
  shared('dev_plan_axes', 'coaching', 'rls'),
  shared('dev_plan_progress', 'coaching', 'rls'),
  shared('dev_plan_checkins', 'coaching', 'rls'),
  shared('trial_evaluations', 'coaching', 'rls'),
  // Drafter lot 7: Draft Sim › Réponses and Compositions.
  draftlib('draft_answers', 'team'),
  draftlib('draft_compositions', 'team'),
]

/** The tables a migration must publish, per set (tests compare them with the migrations). */
export function publishedTables(set?: RealtimeTableSpec['set']): string[] {
  return [...new Set(REALTIME_TABLES.filter((t) => !set || t.set === set).map((t) => t.table))].sort()
}

export const FALLBACK_POLL_MS = 3 * 60_000
/**
 * Incident of 30/11/2026 (docs/audits/INCIDENT_2026-11-30_SUPABASE.md): channels that joined then dropped retried
 * after 1 s for ever (the delay was reset at each confirmation), two apps filled realtime.subscription and the Micro
 * database froze for 11 hours. Now: 5 s to 60 s, ±30 % jitter, reset only after STABLE_RESET_MS live.
 */
export const RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 40_000, 60_000]
export const MAX_RETRY_MS = 60_000
/** A channel counts as recovered (its retry delay starts again from the first step) after this long confirmed. */
export const STABLE_RESET_MS = 2 * 60_000
/** At most one catch-up POLL per topic and group in this window: later ones wait for its end, none is lost. */
export const POLL_MIN_INTERVAL_MS = 60_000
/** Channels open one after the other, this far apart (at start-up and after retries), never all in the same instant. */
export const JOIN_SPACING_MS = 250
/** The server refuses joins on a busy socket ("Too many joins on this socket"): wait the longest delay. */
const RATE_LIMITED = /too many/i

/** The part of a Supabase client this module uses (supabase-js v2). */
export interface RealtimeChannelLike {
  on(type: 'postgres_changes', filter: { event: string; schema: string; table: string; filter?: string }, cb: (payload: { new?: Record<string, unknown> | null; eventType?: string }) => void): RealtimeChannelLike
  on(type: 'system', filter: Record<string, never>, cb: (payload: { extension?: string; status?: string; message?: string }) => void): RealtimeChannelLike
  subscribe(cb?: (status: string, err?: unknown) => void): unknown
}
export interface RealtimeClientLike {
  channel(name: string): RealtimeChannelLike
  removeChannel(channel: RealtimeChannelLike): unknown
}

export interface RealtimeTimers {
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(h: unknown): void
  setInterval(fn: () => void, ms: number): unknown
  clearInterval(h: unknown): void
  /** The clock the timers run on (Date.now by default). */
  now?(): number
}
const defaultTimers: RealtimeTimers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => setInterval(fn, ms),
  clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>),
  now: () => Date.now(),
}

/** Pure: the wait before retry number `attempt` (0-based), `random` in [0, 1). Rate-limited: always the longest. */
export function retryDelay(attempt: number, random: number, rateLimited = false): number {
  const base = rateLimited ? MAX_RETRY_MS : RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]
  return Math.round(base * (0.7 + 0.6 * Math.min(Math.max(random, 0), 1)))
}

/**
 * The remote kill switch (incident 30/11): one row of public.app_flags, `realtime`, readable by everyone. `false`
 * closes every channel of every app at its next read and the screens go back to their normal polling, without a
 * release. Returns null when it cannot be read (database down, table missing): the caller keeps its current state.
 */
export const REALTIME_SWITCH_KEY = 'realtime'
export interface FlagsClientLike {
  from(table: 'app_flags'): {
    select(cols: 'enabled'): { eq(col: 'key', v: string): { maybeSingle(): PromiseLike<{ data: { enabled: boolean } | null; error: unknown }> } }
  }
}
export async function readRealtimeSwitch(client: FlagsClientLike): Promise<boolean | null> {
  try {
    const { data, error } = await client.from('app_flags').select('enabled').eq('key', REALTIME_SWITCH_KEY).maybeSingle()
    if (error) return null
    return data ? data.enabled !== false : true
  } catch {
    return null
  }
}
/** How often the apps read the switch. */
export const SWITCH_REFRESH_MS = 5 * 60_000

/** Accepts ids safe to put in a filter (uuid-like): anything else is never subscribed. */
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/

export interface ChannelPlan { name: string; tables: Array<{ table: string; topic: RealtimeTopic; filter?: string }> }

const CHANNEL_PREFIX = { core: { user: 'user', group: 'group' }, shared: { user: 'user-shared', group: 'group-shared' }, draftlib: { user: 'user-draftlib', group: 'group-draftlib' } } as const

/**
 * Pure: the channels a user needs. Two per scope: the core set (`user:<uid>`, `group:<gid>`) and the shared set
 * (`user-shared:<uid>`, `group-shared:<gid>`), plus one `group-draftlib:<gid>` per group (lot 7), so 2 + 3 × groups
 * channels on one connection.
 */
export function planChannels(uid: string, groupIds: string[]): ChannelPlan[] {
  if (!SAFE_ID.test(uid)) return []
  const gids = [...new Set(groupIds)].filter((g) => SAFE_ID.test(g)).sort()
  const plans: ChannelPlan[] = []
  for (const set of ['core', 'shared', 'draftlib'] as const) {
    const specs = REALTIME_TABLES.filter((t) => t.set === set)
    // A set with no user-scoped table (draftlib) opens no user channel.
    if (specs.some((t) => t.scope !== 'group')) plans.push({
      name: `${CHANNEL_PREFIX[set].user}:${uid}`,
      tables: specs.filter((t) => t.scope !== 'group').map((t) => ({
        table: t.table, topic: t.topic, ...(t.scope === 'user' ? { filter: `${t.column}=eq.${uid}` } : {}),
      })),
    })
    for (const gid of gids) {
      plans.push({
        name: `${CHANNEL_PREFIX[set].group}:${gid}`,
        tables: specs.filter((t) => t.scope === 'group').map((t) => ({ table: t.table, topic: t.topic, filter: `${t.column}=eq.${gid}` })),
      })
    }
  }
  return plans
}

/**
 * Pure: a membership of mine in a group I have no channel for yet (someone added me, or my role there changed
 * before the group list was read again): the caller reads my groups again so its channels open.
 */
export function joinsUnknownGroup(e: Pick<RealtimeEvent, 'topic' | 'table' | 'groupId'>, knownGroups: ReadonlySet<string>): boolean {
  return e.topic === 'members' && e.table === 'groups' && !!e.groupId && !knownGroups.has(e.groupId)
}

/** The group a channel is about (`group:<gid>`, `group-shared:<gid>`), else null. */
export function channelGroup(name: string): string | null {
  const m = /^group(?:-shared|-draftlib)?:(.+)$/.exec(name)
  return m ? m[1] : null
}

/**
 * Pure: a change payload as the event the screens get. `channelGroupId`: the group of the channel it came in on (a
 * group-filtered binding), which also names the group of a `groups` row (its column is `id`).
 */
export function toRealtimeEvent(table: string, topic: RealtimeTopic, payload: { new?: Record<string, unknown> | null; eventType?: string }, channelGroupId: string | null = null): RealtimeEvent {
  const row = payload.new ?? {}
  const str = (v: unknown) => (typeof v === 'string' ? v : null)
  return {
    topic,
    table,
    event: payload.eventType === 'UPDATE' ? 'UPDATE' : 'INSERT',
    groupId: channelGroupId ?? str(table === 'groups' ? row.id : row.group_id),
    id: str(row.id) ?? str(row.event_id) ?? null,
  }
}

interface ChannelState {
  plan: ChannelPlan
  channel: RealtimeChannelLike | null
  /** Bumped at each (re)open and each failure: callbacks of a replaced or dropped channel are ignored. */
  gen: number
  /** Joined (SUBSCRIBED), waiting for the server's postgres_changes confirmation. */
  joined: boolean
  /** Confirmed: events will arrive. */
  subscribed: boolean
  everSubscribed: boolean
  /** Failures since the channel was last stable for STABLE_RESET_MS: picks the retry delay. */
  attempt: number
  retry: unknown
  poll: unknown
  /** Set on confirmation: after STABLE_RESET_MS live, `attempt` goes back to 0. Cleared by a failure. */
  stable: unknown
  /** Waiting in the join queue. */
  queued: boolean
}

export interface RealtimeHubOptions {
  onEvent: (e: RealtimeEvent) => void
  onStatus?: (s: RealtimeStatus) => void
  fallbackPollMs?: number
  timers?: RealtimeTimers
  /** Gap between two channel joins (JOIN_SPACING_MS). 0 opens at once (tests). */
  joinSpacingMs?: number
  /** Jitter source, [0, 1). Math.random by default. */
  random?: () => number
}

/**
 * One rejoin path (incident 30/11): supabase-js would also rejoin an errored channel on its own while the hub
 * re-created it, so each failure gave two joins. Now a failed channel is removed at once (supabase-js forgets it)
 * and only the hub opens a new one, after its delay, through the spaced join queue.
 */
export function createRealtimeHub(client: RealtimeClientLike, opts: RealtimeHubOptions) {
  const timers = opts.timers ?? defaultTimers
  const now = () => (timers.now ? timers.now() : Date.now())
  const random = opts.random ?? Math.random
  const fallbackMs = opts.fallbackPollMs ?? FALLBACK_POLL_MS
  const spacing = opts.joinSpacingMs ?? JOIN_SPACING_MS
  const states = new Map<string, ChannelState>()
  let uid: string | null = null
  let groups: string[] = []
  let enabled = true
  let lastStatus: RealtimeStatus = 'stopped'
  const joinQueue: ChannelState[] = []
  let queueTimer: unknown = null
  let lastJoinAt = -Infinity
  /** Per topic and group: when the last POLL went out, and a deferred one if any. */
  const lastPoll = new Map<string, number>()
  const deferredPoll = new Map<string, unknown>()

  const emit = (e: RealtimeEvent) => { try { opts.onEvent(e) } catch { /* a listener must not break the hub */ } }
  const topicsOf = (plan: ChannelPlan) => [...new Set(plan.tables.map((t) => t.topic))]
  const groupOf = (plan: ChannelPlan) => channelGroup(plan.name)

  /** At most one POLL per topic and group per POLL_MIN_INTERVAL_MS. A later one is deferred to the window's end. */
  function poll(topic: RealtimeTopic, groupId: string | null) {
    const key = `${topic}|${groupId ?? ''}`
    if (deferredPoll.has(key)) return
    const wait = (lastPoll.get(key) ?? -Infinity) + POLL_MIN_INTERVAL_MS - now()
    const fire = () => {
      deferredPoll.delete(key)
      lastPoll.set(key, now())
      emit({ topic, table: '', event: 'POLL', groupId, id: null })
    }
    if (wait <= 0) fire()
    else deferredPoll.set(key, timers.setTimeout(fire, wait))
  }
  const pollEvents = (plan: ChannelPlan) => { for (const topic of topicsOf(plan)) poll(topic, groupOf(plan)) }

  function status(): RealtimeStatus {
    if (!uid || !enabled) return 'stopped'
    const all = [...states.values()]
    if (all.length === 0) return 'connecting'
    if (all.every((s) => s.subscribed)) return 'live'
    if (all.some((s) => s.poll)) return 'fallback'
    return 'connecting'
  }
  function report() {
    const s = status()
    if (s !== lastStatus) { lastStatus = s; try { opts.onStatus?.(s) } catch { /* ignore */ } }
  }

  function startFallback(st: ChannelState) {
    if (st.poll) return
    st.poll = timers.setInterval(() => pollEvents(st.plan), fallbackMs)
  }
  function stopFallback(st: ChannelState) {
    if (st.poll) { timers.clearInterval(st.poll); st.poll = null }
  }

  /** Drops the channel now (no rejoin by supabase-js), its late callbacks ignored. */
  function drop(st: ChannelState) {
    st.gen++
    if (st.channel) { try { client.removeChannel(st.channel) } catch { /* ignore */ } }
    st.channel = null
  }

  function fail(st: ChannelState, rateLimited = false) {
    if (st.stable) { timers.clearTimeout(st.stable); st.stable = null }
    st.joined = false
    st.subscribed = false
    drop(st)
    startFallback(st)
    scheduleRetry(st, rateLimited)
    report()
  }

  function confirm(st: ChannelState) {
    if (st.subscribed) return
    const recovered = st.everSubscribed || !!st.poll
    st.subscribed = true
    st.everSubscribed = true
    stopFallback(st)
    // The delay only starts again from the first step once the channel has held for a while.
    if (!st.stable) st.stable = timers.setTimeout(() => { st.stable = null; st.attempt = 0 }, STABLE_RESET_MS)
    if (recovered) pollEvents(st.plan) // catch up what was missed while down (rate-limited per topic)
    report()
  }

  function open(st: ChannelState) {
    st.queued = false
    if (states.get(st.plan.name) !== st || !enabled) return
    const gen = ++st.gen
    const current = () => states.get(st.plan.name) === st && st.gen === gen // not closed, not replaced, not dropped
    const gid = groupOf(st.plan)
    let ch = client.channel(st.plan.name)
    for (const t of st.plan.tables) {
      for (const event of ['INSERT', 'UPDATE']) {
        ch = ch.on('postgres_changes', { event, schema: 'public', table: t.table, ...(t.filter ? { filter: t.filter } : {}) }, (payload) => { if (current()) emit(toRealtimeEvent(t.table, t.topic, payload, gid)) })
      }
    }
    // The server's answer to the postgres_changes bindings: only an `ok` makes the channel live.
    ch = ch.on('system', {}, (payload) => {
      if (!current() || (payload?.extension && payload.extension !== 'postgres_changes')) return
      if (payload?.status === 'ok') { if (st.joined) confirm(st) }
      else if (payload?.status === 'error') fail(st, RATE_LIMITED.test(String(payload?.message ?? '')))
    })
    st.channel = ch
    st.joined = false
    st.subscribed = false
    lastJoinAt = now()
    ch.subscribe((s, err) => {
      if (!current()) return
      if (s === 'SUBSCRIBED') {
        st.joined = true
        report()
      } else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        const message = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
        fail(st, RATE_LIMITED.test(message))
      }
    })
  }

  /** Opens channels one at a time, `spacing` apart. */
  function pump() {
    queueTimer = null
    while (joinQueue.length > 0) {
      const wait = lastJoinAt + spacing - now()
      if (spacing > 0 && wait > 0) { queueTimer = timers.setTimeout(pump, wait); return }
      open(joinQueue.shift()!)
      if (spacing > 0 && joinQueue.length > 0) { queueTimer = timers.setTimeout(pump, spacing); return }
    }
  }
  function enqueue(st: ChannelState) {
    if (st.queued) return
    st.queued = true
    joinQueue.push(st)
    if (!queueTimer) pump()
  }
  function unqueue(st: ChannelState) {
    const i = joinQueue.indexOf(st)
    if (i >= 0) joinQueue.splice(i, 1)
    st.queued = false
  }

  function scheduleRetry(st: ChannelState, rateLimited: boolean) {
    if (st.retry) return
    const delay = retryDelay(st.attempt, random(), rateLimited)
    st.attempt++
    st.retry = timers.setTimeout(() => {
      st.retry = null
      if (states.get(st.plan.name) !== st) return
      enqueue(st)
    }, delay)
  }

  function close(st: ChannelState) {
    states.delete(st.plan.name)
    unqueue(st)
    stopFallback(st)
    if (st.retry) { timers.clearTimeout(st.retry); st.retry = null }
    if (st.stable) { timers.clearTimeout(st.stable); st.stable = null }
    drop(st)
  }

  function closeAll() {
    for (const st of [...states.values()]) close(st)
    for (const h of deferredPoll.values()) timers.clearTimeout(h)
    deferredPoll.clear()
    if (queueTimer) { timers.clearTimeout(queueTimer); queueTimer = null }
  }

  function apply() {
    const wanted = uid && enabled ? planChannels(uid, groups) : []
    const names = new Set(wanted.map((p) => p.name))
    for (const st of [...states.values()]) if (!names.has(st.plan.name)) close(st)
    for (const plan of wanted) {
      if (states.has(plan.name)) continue
      const st: ChannelState = { plan, channel: null, gen: 0, joined: false, subscribed: false, everSubscribed: false, attempt: 0, retry: null, poll: null, stable: null, queued: false }
      states.set(plan.name, st)
      enqueue(st)
    }
    report()
  }

  return {
    /** Subscribes for this user and these groups (call again on sign-in, or use setGroups). */
    start(userId: string, groupIds: string[] = []) {
      if (uid !== userId) closeAll()
      uid = userId
      groups = groupIds
      apply()
    },
    /** The user joined or left groups: their channels open or close. */
    setGroups(groupIds: string[]) {
      groups = groupIds
      apply()
    },
    /**
     * The remote kill switch (readRealtimeSwitch): false closes every channel and reports 'stopped', so the screens
     * keep their normal polling. true opens them again (spaced). The user and groups are kept.
     */
    setEnabled(on: boolean) {
      if (on === enabled) return
      enabled = on
      if (!on) closeAll()
      apply()
    },
    stop() {
      closeAll()
      uid = null
      report()
    },
    status,
    /** True when every channel is subscribed: the callers can slow their own polling down. */
    isLive: () => status() === 'live',
    /** For the tests and the diagnostics screen. */
    channels: () => [...states.keys()],
  }
}

export type RealtimeHub = ReturnType<typeof createRealtimeHub>

/** The wait between the first event of a burst and the screen's reload (useRealtimeRefresh). */
export const REFRESH_DEBOUNCE_MS = 1_000

/**
 * Pure, tested: the event handler of a screen (useRealtimeRefresh). Only `topics`; with `groupId`, only that group's
 * events (an event without a group, from an RLS-only table or a user-channel POLL, always counts). A burst (a publish
 * that rewrites the roster, several games reported together) gives one `run`, `delayMs` after its first event.
 */
export function createRefreshTrigger(opts: { topics: readonly RealtimeTopic[]; groupId?: string | null; run: () => void; delayMs?: number; timers?: Pick<RealtimeTimers, 'setTimeout' | 'clearTimeout'> }) {
  const timers = opts.timers ?? defaultTimers
  const wanted = new Set<string>(opts.topics)
  let pending: unknown = null
  return {
    onEvent(e: Pick<RealtimeEvent, 'topic' | 'groupId'>): void {
      if (!wanted.has(e.topic)) return
      if (opts.groupId && e.groupId && e.groupId !== opts.groupId) return
      if (pending) return
      pending = timers.setTimeout(() => { pending = null; opts.run() }, opts.delayMs ?? REFRESH_DEBOUNCE_MS)
    },
    dispose(): void {
      if (pending) { timers.clearTimeout(pending); pending = null }
    },
  }
}
