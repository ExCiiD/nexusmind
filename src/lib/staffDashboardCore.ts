import type { SupabaseClient } from '@supabase/supabase-js'
import type { DashboardAlert, PlayerDashboardRow } from './staffDashboard'
import { fetchAllPages } from './supabasePages'
import { hasKnownResult, knownWinrate } from './gameResult'

/**
 * E2 staff dashboard: one row per player, aggregated client-side from
 * `sync_records` (RLS already gates each player's rows by their own
 * sharing consent — a player who opted out simply returns no rows here).
 *
 * Simplifications vs the full plan (documented, not silently dropped):
 * - "objectif en cours" uses the most recent CoachingExperiment row,
 *   whichever its status; a player with no running experiment shows null.
 * - the C2 alert ("verdict sans effet 2 fois sur le même objectif") is
 *   simplified to "the latest experiment's verdict is no_effect" — true
 *   same-objective-twice tracking is a follow-up.
 * - "humeur" (E6) is the average of the player's last 3 wellbeing
 *   check-ins; null unless they opted in to `share_wellbeing` for this group.
 * - "comparaison vs moyenne d'équipe" is winrateLast10 minus the team's own
 *   average over players who have one — not a historical trend, just the
 *   current snapshot.
 * - "perf index de l'assistant" is the player's most recent self-assessment
 *   (`Assessment`/`AssessmentScore`, 1-10 per fundamental) averaged and
 *   scaled by 10 to read roughly 0-100; null if they've never run one.
 */

const DAY = 86_400_000
const INACTIVE_DAYS = 5
const BACKLOG_THRESHOLD = 3
const RECENT_GAMES_WINDOW = 10

/** Every `data` field getStaffDashboard reads, across the seven tables. */
const DASHBOARD_FIELD_NAMES = [
  'id', 'gameEndAt', 'win', 'matchId', 'duration', 'gameId', 'label', 'tagId', 'problemId', 'status', 'verdict', 'passRate', 'startedAt',
  'createdAt', 'assessmentId', 'score',
] as const
export const DASHBOARD_FIELDS = ['user_id', 'table_name', ...DASHBOARD_FIELD_NAMES.map((f) => `${f}:data->${f}`)].join(', ')

export async function getStaffDashboard(sb: SupabaseClient, groupId: string): Promise<PlayerDashboardRow[]> {
  const { data: members, error: membersErr } = await sb.from('group_members')
    .select('user_id, display_name').eq('group_id', groupId).eq('role', 'player')
  if (membersErr) throw new Error(membersErr.message)
  const players = (members ?? []) as Array<{ user_id: string; display_name: string | null }>
  if (players.length === 0) return []

  const playerIds = players.map((p) => p.user_id)
  const [syncRes, checkinsRes] = await Promise.all([
    // Only the JSON fields read below (20/11/2026: the whole `data` of every Game, Review — notes included — and
    // Mistake was downloaded to build a few lines). `data->x` keeps each value's JSON type.
    // Every row, by pages of 1 000 (the API's per-request cap; supabasePages.ts). `seq` is unique: stable pages.
    fetchAllPages((from, to) => sb.from('sync_records')
      .select(DASHBOARD_FIELDS)
      .in('user_id', playerIds)
      .eq('deleted', false)
      .in('table_name', ['Game', 'Review', 'Mistake', 'MistakeTag', 'CoachingExperiment', 'Assessment', 'AssessmentScore'])
      .order('seq')
      .range(from, to), { max: 20000 }),
    // RLS-filtered: only players who opted in via `share_wellbeing` (E6) are returned here.
    sb.from('wellbeing_checkins').select('user_id, mood, created_at').in('user_id', playerIds).order('created_at', { ascending: false }).limit(500),
  ])
  if (syncRes.error) throw new Error(syncRes.error.message)
  if (checkinsRes.error) throw new Error(checkinsRes.error.message)
  // The projected fields stand in for `data` (the aggregation below reads `r.data.x`).
  const rows = ((syncRes.data ?? []) as any[]).map((r) => ({ user_id: r.user_id as string, table_name: r.table_name as string, data: r }))

  const byUser = new Map<string, typeof rows>()
  for (const r of rows ?? []) {
    const list = byUser.get(r.user_id) ?? []
    list.push(r)
    byUser.set(r.user_id, list)
  }

  const moodsByUser = new Map<string, number[]>()
  for (const c of checkinsRes.data ?? []) {
    const list = moodsByUser.get(c.user_id) ?? []
    if (list.length < 3) list.push(c.mood)
    moodsByUser.set(c.user_id, list)
  }

  const now = Date.now()
  const ts = (v: unknown) => (typeof v === 'number' ? v : Date.parse(String(v ?? '')) || 0)

  const playerRows = players.map((p): PlayerDashboardRow => {
    const userRows = byUser.get(p.user_id) ?? []
    const games = userRows.filter((r) => r.table_name === 'Game').map((r) => r.data as any)
      .sort((a, b) => ts(b.gameEndAt) - ts(a.gameEndAt))
    const reviewedGameIds = new Set(userRows.filter((r) => r.table_name === 'Review').map((r) => (r.data as any).gameId))
    const mistakeTagLabels = new Map<string, string>()
    for (const r of userRows.filter((r) => r.table_name === 'MistakeTag')) {
      mistakeTagLabels.set((r.data as any).id, (r.data as any).label ?? '?')
    }
    const recentGameIds = new Set(games.slice(0, RECENT_GAMES_WINDOW).map((g) => g.id))
    const mistakeCounts = new Map<string, number>()
    for (const r of userRows.filter((r) => r.table_name === 'Mistake')) {
      const m = r.data as any
      if (!recentGameIds.has(m.gameId)) continue
      mistakeCounts.set(m.tagId, (mistakeCounts.get(m.tagId) ?? 0) + 1)
    }
    let dominantMistake: PlayerDashboardRow['dominantMistake'] = null
    for (const [tagId, count] of mistakeCounts) {
      if (!dominantMistake || count > dominantMistake.count) {
        dominantMistake = { label: mistakeTagLabels.get(tagId) ?? tagId, count }
      }
    }

    const last10 = games.slice(0, RECENT_GAMES_WINDOW)
    // 11/12: the last 10 games with a known result (a custom Riot never returned keeps a placeholder `win: false`).
    const winrateLast10 = knownWinrate(games.filter(hasKnownResult).slice(0, RECENT_GAMES_WINDOW)).winrate
    const weekAgo = now - 7 * DAY
    const gamesThisWeek = games.filter((g) => ts(g.gameEndAt) >= weekAgo).length
    const reviewsDone = last10.filter((g) => reviewedGameIds.has(g.id)).length
    const reviewsPending = last10.length - reviewsDone
    const daysSinceLastGame = games.length > 0 ? Math.floor((now - ts(games[0].gameEndAt)) / DAY) : null

    const experiments = userRows.filter((r) => r.table_name === 'CoachingExperiment').map((r) => r.data as any)
      .sort((a, b) => ts(b.startedAt) - ts(a.startedAt))
    const latestExperiment = experiments[0]
    const currentObjective: PlayerDashboardRow['currentObjective'] = latestExperiment
      ? { problemId: latestExperiment.problemId, status: latestExperiment.status, verdict: latestExperiment.verdict ?? null, passRate: latestExperiment.passRate ?? null }
      : null

    const alerts: DashboardAlert[] = []
    if (daysSinceLastGame !== null && daysSinceLastGame >= INACTIVE_DAYS) alerts.push('inactive')
    if (reviewsPending > BACKLOG_THRESHOLD) alerts.push('review_backlog')
    if (currentObjective?.verdict === 'no_effect') alerts.push('objective_failing')

    const moods = moodsByUser.get(p.user_id) ?? []
    const recentMood = moods.length > 0 ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null

    const assessments = userRows.filter((r) => r.table_name === 'Assessment').map((r) => r.data as any)
      .sort((a, b) => ts(b.createdAt) - ts(a.createdAt))
    const latestAssessmentId = assessments[0]?.id
    const latestScores = latestAssessmentId
      ? userRows.filter((r) => r.table_name === 'AssessmentScore' && (r.data as any).assessmentId === latestAssessmentId).map((r) => (r.data as any).score as number)
      : []
    const perfIndex = latestScores.length > 0
      ? Math.round((latestScores.reduce((a, b) => a + b, 0) / latestScores.length) * 10)
      : null

    return {
      playerId: p.user_id, displayName: p.display_name ?? '?',
      gamesThisWeek, winrateLast10, reviewsDone, reviewsPending,
      dominantMistake, currentObjective, daysSinceLastGame, alerts, recentMood, perfIndex,
      winrateVsTeamAvg: null, // filled in below, once every row's winrate is known
    }
  })

  const withWinrate = playerRows.filter((r) => r.winrateLast10 !== null)
  const teamAvg = withWinrate.length > 0
    ? withWinrate.reduce((sum, r) => sum + (r.winrateLast10 ?? 0), 0) / withWinrate.length
    : null
  if (teamAvg !== null) {
    for (const r of playerRows) {
      if (r.winrateLast10 !== null) r.winrateVsTeamAvg = Math.round(r.winrateLast10 - teamAvg)
    }
  }
  return playerRows
}
