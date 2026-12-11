import type { SupabaseClient } from '@supabase/supabase-js'
import type { MistakeTrend, PlayerWeeklyReport, RecurringMistake, ReportShare, TeamWeeklyReport } from './report'
import { generateReportShareToken } from './report'
import { fail } from './supabaseErrors'
import { fetchAllPages } from './supabasePages'
import { isRemake, knownWinrate } from './gameResult'

/**
 * Weekly (and, since 14/11/2026, tournament-period) team/player report
 * (E9), same pattern as staffDashboardCore.ts: aggregated client-side from
 * `sync_records` (RLS already gates each player's rows by their own
 * sharing consent) plus `assigned_objectives`. No new table — a report is
 * a point-in-time computation, not stored.
 */

const RECENT_WINDOW = 10
/** The longest period report: a scrim block, a tournament, a split stage. */
export const MAX_PERIOD_DAYS = 92
const DAY_MS = 86_400_000
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * The window of a period report: `from` and `to` are "YYYY-MM-DD", both inclusive. Returns [start, end) in UTC and the
 * start of the equal-length window right before, or throws a readable error for a bad range.
 */
export function periodRange(from: string, to: string): { start: Date; end: Date; prevStart: Date } {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) throw new Error('INVALID_PERIOD: dates must be YYYY-MM-DD')
  const start = new Date(`${from}T00:00:00Z`)
  const end = new Date(new Date(`${to}T00:00:00Z`).getTime() + DAY_MS)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new Error('INVALID_PERIOD: not a date')
  if (end.getTime() <= start.getTime()) throw new Error('INVALID_PERIOD: the end is before the start')
  if ((end.getTime() - start.getTime()) / DAY_MS > MAX_PERIOD_DAYS) throw new Error(`INVALID_PERIOD: at most ${MAX_PERIOD_DAYS} days`)
  return { start, end, prevStart: new Date(start.getTime() - (end.getTime() - start.getTime())) }
}

/** The mistakes that recur across the team: summed over the players' trends, the most frequent first. Pure. */
export function recurringMistakes(players: PlayerWeeklyReport[], limit = 5): RecurringMistake[] {
  const byLabel = new Map<string, RecurringMistake>()
  for (const p of players) {
    for (const t of p.mistakeTrends) {
      const cur = byLabel.get(t.label) ?? { label: t.label, count: 0, previousCount: 0, players: 0 }
      cur.count += t.thisWeek
      cur.previousCount += t.lastWeek
      if (t.thisWeek > 0) cur.players++
      byLabel.set(t.label, cur)
    }
  }
  return [...byLabel.values()].filter((m) => m.count > 0).sort((a, b) => b.count - a.count || b.players - a.players || a.label.localeCompare(b.label)).slice(0, limit)
}

function ts(v: unknown): number {
  return typeof v === 'number' ? v : Date.parse(String(v ?? '')) || 0
}

/**
 * The shared aggregation: everything in `[rangeStart, rangeEnd)`, with
 * mistake trends compared against the equal-length period right before it
 * (`[prevRangeStart, rangeStart)`). The weekly report uses the prior week as
 * that comparison period; a tournament report uses the same-length window
 * right before the tournament started.
 */
async function computeTeamReportForRange(
  sb: SupabaseClient, groupId: string, rangeStart: Date, rangeEnd: Date, prevRangeStart: Date,
): Promise<TeamWeeklyReport> {
  const rangeStartMs = rangeStart.getTime(), rangeEndMs = rangeEnd.getTime(), prevRangeStartMs = prevRangeStart.getTime()
  const weekStart = rangeStart.toISOString().slice(0, 10)
  const weekEnd = rangeEnd.toISOString().slice(0, 10)

  const { data: members, error: membersErr } = await sb.from('group_members')
    .select('user_id, display_name').eq('group_id', groupId).eq('role', 'player')
  if (membersErr) throw new Error(membersErr.message)
  const players = (members ?? []) as Array<{ user_id: string; display_name: string | null }>
  if (players.length === 0) {
    return { groupId, weekStart, weekEnd, players: [], totalGames: 0, avgWinrate: null }
  }
  const playerIds = players.map((p) => p.user_id)

  const [syncRes, objectivesRes] = await Promise.all([
    // Every row, by pages of 1 000 (the API's per-request cap; supabasePages.ts). `seq` / `id` are unique: stable pages.
    fetchAllPages((from, to) => sb.from('sync_records').select('user_id, table_name, data')
      .in('user_id', playerIds).eq('deleted', false)
      .in('table_name', ['Game', 'Review', 'Mistake', 'MistakeTag', 'CoachingExperiment'])
      .order('seq')
      .range(from, to), { max: 20000 }),
    fetchAllPages((from, to) => sb.from('assigned_objectives').select('player_id, status, created_at, updated_at')
      .eq('group_id', groupId).in('player_id', playerIds)
      .order('id')
      .range(from, to), { max: 2000 }),
  ])
  if (syncRes.error) throw new Error(syncRes.error.message)
  if (objectivesRes.error) throw new Error(objectivesRes.error.message)

  const byUser = new Map<string, typeof syncRes.data>()
  for (const r of syncRes.data ?? []) {
    const list = byUser.get(r.user_id) ?? []
    list.push(r)
    byUser.set(r.user_id, list)
  }

  const reports: PlayerWeeklyReport[] = players.map((p): PlayerWeeklyReport => {
    const userRows = byUser.get(p.user_id) ?? []
    // Remakes never count (gameResult.ts).
    const games = userRows.filter((r) => r.table_name === 'Game').map((r) => r.data as any).filter((g) => !isRemake(g))
    const thisRangeGames = games.filter((g) => ts(g.gameEndAt) >= rangeStartMs && ts(g.gameEndAt) < rangeEndMs)
    const prevRangeGames = games.filter((g) => ts(g.gameEndAt) >= prevRangeStartMs && ts(g.gameEndAt) < rangeStartMs)
    const thisRangeIds = new Set(thisRangeGames.map((g) => g.id))
    const prevRangeIds = new Set(prevRangeGames.map((g) => g.id))

    const reviewedGameIds = new Set(userRows.filter((r) => r.table_name === 'Review').map((r) => (r.data as any).gameId))
    const mistakeTagLabels = new Map<string, string>()
    for (const r of userRows.filter((r) => r.table_name === 'MistakeTag')) {
      mistakeTagLabels.set((r.data as any).id, (r.data as any).label ?? '?')
    }
    const thisRangeCounts = new Map<string, number>()
    const prevRangeCounts = new Map<string, number>()
    for (const r of userRows.filter((r) => r.table_name === 'Mistake')) {
      const m = r.data as any
      if (thisRangeIds.has(m.gameId)) thisRangeCounts.set(m.tagId, (thisRangeCounts.get(m.tagId) ?? 0) + 1)
      else if (prevRangeIds.has(m.gameId)) prevRangeCounts.set(m.tagId, (prevRangeCounts.get(m.tagId) ?? 0) + 1)
    }
    const tagIds = new Set([...thisRangeCounts.keys(), ...prevRangeCounts.keys()])
    const mistakeTrends: MistakeTrend[] = [...tagIds].map((tagId) => {
      const thisWeek = thisRangeCounts.get(tagId) ?? 0
      const lastWeek = prevRangeCounts.get(tagId) ?? 0
      const direction: MistakeTrend['direction'] = thisWeek > lastWeek ? 'up' : thisWeek < lastWeek ? 'down' : 'flat'
      return { label: mistakeTagLabels.get(tagId) ?? tagId, thisWeek, lastWeek, direction }
    }).sort((a, b) => b.thisWeek - a.thisWeek).slice(0, RECENT_WINDOW)

    // 11/12: over the games with a known result only (a custom Riot never returned stays `win: false`, gameResult.ts).
    const { decided: decidedGames, winrate } = knownWinrate(thisRangeGames)
    const reviewsDone = thisRangeGames.filter((g) => reviewedGameIds.has(g.id)).length
    const reviewsPending = thisRangeGames.length - reviewsDone

    const experiments = userRows.filter((r) => r.table_name === 'CoachingExperiment').map((r) => r.data as any)
      .filter((e) => ts(e.startedAt) >= rangeStartMs && ts(e.startedAt) < rangeEndMs)
    const experimentVerdicts = experiments.map((e) => ({ problemId: e.problemId, verdict: e.verdict ?? null }))

    const playerObjectives = (objectivesRes.data ?? []).filter((o) => o.player_id === p.user_id)
    const objectivesAssigned = playerObjectives.filter((o) => {
      const t = Date.parse(o.created_at)
      return t >= rangeStartMs && t < rangeEndMs
    }).length
    const objectivesCompleted = playerObjectives.filter((o) => {
      if (o.status !== 'done') return false
      const t = Date.parse(o.updated_at)
      return t >= rangeStartMs && t < rangeEndMs
    }).length

    return {
      playerId: p.user_id, displayName: p.display_name ?? '?',
      gamesPlayed: thisRangeGames.length, winrate, decidedGames, reviewsDone, reviewsPending,
      mistakeTrends, objectivesAssigned, objectivesCompleted, experimentVerdicts,
    }
  })

  const totalGames = reports.reduce((sum, r) => sum + r.gamesPlayed, 0)
  const withWinrate = reports.filter((r) => r.winrate !== null)
  const avgWinrate = withWinrate.length > 0
    ? Math.round(withWinrate.reduce((sum, r) => sum + (r.winrate ?? 0), 0) / withWinrate.length)
    : null

  return { groupId, weekStart, weekEnd, players: reports, totalGames, avgWinrate }
}

/**
 * Period report (analyst page, PROPOSITION_ANALYSTE § 5): results and collective stats of any window the analyst
 * picks, mistakes that recur across the team, compared with the window right before. The analyst's conclusions are
 * added by the caller (`analystConclusions`) when the report is shared.
 */
export async function computeTeamPeriodReport(sb: SupabaseClient, groupId: string, from: string, to: string): Promise<TeamWeeklyReport> {
  const { start, end, prevStart } = periodRange(from, to)
  const report = await computeTeamReportForRange(sb, groupId, start, end, prevStart)
  return { ...report, recurringMistakes: recurringMistakes(report.players) }
}

export async function computeTeamWeeklyReport(sb: SupabaseClient, groupId: string, weekStartDate: string): Promise<TeamWeeklyReport> {
  const weekStart = new Date(`${weekStartDate}T00:00:00Z`)
  const weekEnd = new Date(weekStart); weekEnd.setUTCDate(weekEnd.getUTCDate() + 7)
  const prevWeekStart = new Date(weekStart); prevWeekStart.setUTCDate(prevWeekStart.getUTCDate() - 7)
  return computeTeamReportForRange(sb, groupId, weekStart, weekEnd, prevWeekStart)
}

/**
 * Post-tournament report: the given `calendar_event` (expected kind
 * 'tournament', but any event works) defines the window; the comparison
 * period is the equal-length stretch right before it started.
 */
export async function computeTeamReportForEvent(sb: SupabaseClient, groupId: string, eventId: string): Promise<TeamWeeklyReport> {
  const { data: event, error } = await sb.from('calendar_events').select('starts_at, ends_at').eq('id', eventId).single()
  if (error) throw new Error(error.message)
  const rangeStart = new Date(event.starts_at)
  const rangeEnd = new Date(event.ends_at)
  const prevRangeStart = new Date(rangeStart.getTime() - (rangeEnd.getTime() - rangeStart.getTime()))
  return computeTeamReportForRange(sb, groupId, rangeStart, rangeEnd, prevRangeStart)
}

interface ReportShareRow { id: string; group_id: string; token: string; group_name: string; report: TeamWeeklyReport; created_at: string }
const toReportShare = (r: ReportShareRow, baseUrl: string): ReportShare => ({
  id: r.id, groupId: r.group_id, token: r.token, groupName: r.group_name, report: r.report, createdAt: r.created_at,
  url: `${baseUrl}/functions/v1/team-report/${r.token}`,
})

/**
 * Snapshots `report` (already computed through the caller's own RLS-gated
 * session — the exact same data "Copy as text" would have pasted) behind a
 * stable, revocable link served by the `team-report` Edge Function. Not a
 * live recomputation: the point-in-time snapshot is the whole privacy
 * story here, see report.ts's ReportShare doc comment.
 */
export async function createReportShare(sb: SupabaseClient, groupId: string, groupName: string, report: TeamWeeklyReport, baseUrl: string): Promise<ReportShare> {
  const token = generateReportShareToken()
  const { data, error } = await sb.from('report_shares')
    .insert({ group_id: groupId, token, group_name: groupName, report })
    .select('id, group_id, token, group_name, report, created_at').single()
  if (error) fail(error, 'create report share')
  return toReportShare(data as ReportShareRow, baseUrl)
}

export async function revokeReportShare(sb: SupabaseClient, id: string): Promise<void> {
  const { error } = await sb.from('report_shares').delete().eq('id', id)
  if (error) fail(error, 'revoke report share')
}

/** A plain-text summary a staff member can paste into Discord or a message — no live link (that would need an Edge Function). */
export function reportToText(report: TeamWeeklyReport, groupName: string): string {
  const lines = [
    `${groupName} — report (${report.weekStart} → ${report.weekEnd})`,
    `Team: ${report.totalGames} games, ${report.avgWinrate ?? '—'}% average winrate`,
    '',
  ]
  for (const p of report.players) {
    const base = p.decidedGames !== undefined && p.decidedGames < p.gamesPlayed ? ` (${p.decidedGames} with a known result)` : ''
    lines.push(`${p.displayName}: ${p.gamesPlayed} games, ${p.winrate ?? '—'}% winrate${base}, ${p.reviewsDone}/${p.gamesPlayed} reviewed`)
    const topMistake = p.mistakeTrends[0]
    if (topMistake) {
      const arrow = topMistake.direction === 'up' ? '↑' : topMistake.direction === 'down' ? '↓' : '→'
      lines.push(`  top mistake: ${topMistake.label} ${arrow} (${topMistake.lastWeek} → ${topMistake.thisWeek})`)
    }
    if (p.objectivesAssigned > 0 || p.objectivesCompleted > 0) {
      lines.push(`  objectives: ${p.objectivesCompleted}/${p.objectivesAssigned} completed`)
    }
    for (const e of p.experimentVerdicts) {
      lines.push(`  experiment "${e.problemId}": ${e.verdict ?? 'in progress'}`)
    }
  }
  if (report.recurringMistakes?.length) {
    lines.push('', 'Recurring mistakes:')
    for (const m of report.recurringMistakes) lines.push(`  ${m.label}: ${m.count} (before: ${m.previousCount}), ${m.players} player(s)`)
  }
  const conclusions = report.analystConclusions?.trim()
  if (conclusions) lines.push('', 'Analyst conclusions:', conclusions)
  return lines.join('\n')
}
