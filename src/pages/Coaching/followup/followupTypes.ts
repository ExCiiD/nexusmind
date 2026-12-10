/**
 * Lot 19 · Coaching › Suivi équipe — what the screens read (front view model).
 *
 * The data layer belongs to Back (`src/lib/teamFollowupCore.ts`, its IPC and `web/src/api.ts`). Until its signatures
 * exist, the screens code against this shape; `useTeamFollowup` maps Back's rows onto it, so a change on Back's side
 * touches the adapter only, never the screens. Dates are ISO strings (calendar dates as YYYY-MM-DD).
 */

/** À démarrer · En cours · Atteint · Abandonné. « Sans nouvelle » is derived (staleDays), never stored. */
export type PointStatus = 'todo' | 'active' | 'reached' | 'dropped'

export interface FollowupPoint {
  id: string
  title: string
  status: PointStatus
  dueDate: string | null
  /** The tracked KPI it is measured by (null: judged by hand). */
  kpiId: string | null
  createdAt: string
  /** Last note, status change or agenda entry on it. */
  lastActivityAt: string
  /** The server's « sans nouvelle » days (staff only); undefined: computed from lastActivityAt. */
  staleDays?: number | null
}

/** How a KPI value is written: 61 %, 1,9, +540, +0,4. */
export type KpiFormat = 'pct' | 'num' | 'signed'

export interface TrackedKpi {
  id: string
  /** Key in the catalogue of Stats collectives / fiches de session KPIs. */
  key: string
  label: string
  /** Where it comes from (« Stats collectives », « fiches de session », both). */
  sources: Array<'collective' | 'sheet'>
  format: KpiFormat
  decimals: 0 | 1 | 2
  /** Which way is better. */
  better: 'up' | 'down'
  target: number | null
  /** One value a week, oldest first, the last one is this week (6 weeks; null = no game that week). */
  weekly: Array<number | null>
  /** Index in `weekly` of the week the linked point was set (« point posé »), null when none. */
  pointSetWeek: number | null
  /** The value of the « point posé » week, even older than the weeks shown (the « avant »). */
  pinnedValue?: number | null
}

export interface FollowupNote {
  id: string
  body: string
  pointId: string | null
  authorId: string | null
  createdAt: string
}

export type ResourceKind = 'youtube' | 'web' | 'doc'

export interface FollowupResource {
  id: string
  title: string
  url: string
  kind: ResourceKind
  /** Host shown under the title (youtube.com, site web…). */
  host: string
  durationMin: number | null
  pointId: string | null
  noteId: string | null
  createdAt: string
}

export interface PulseEntry { rating: number | null; word: string | null; skipped: boolean }

/** Suivi hebdo of one week (Monday). Players' answers are anonymous for the team: an average, a count and words. */
export interface WeeklyPulse {
  weekStart: string
  coach: PulseEntry | null
  players: { avg: number | null; count: number; total: number; words: string[] }
  /** The signed-in member's own answer this week (a player's view). */
  mine: PulseEntry | null
  /** Players' average of the last 6 weeks, oldest first (the empty state draws an example instead). */
  history: Array<number | null>
}

export type AgendaItemKind = 'vod' | 'point' | 'resource' | 'note' | 'text'

export interface AgendaItem {
  id: string
  kind: AgendaItemKind
  label: string
  /** The point, resource or recording moment it refers to. */
  refId: string | null
  /** Planned minutes; null with a resource = « à voir avant ». */
  minutes: number | null
}

/** vide · brouillon · prêt (· visible). */
export type AgendaState = 'empty' | 'draft' | 'ready'

export interface PlanningSession {
  eventId: string
  startsAt: string
  title: string
  /** Scrim, Entraînement, Officiel… as the Planning names it. */
  kind: string
  state: AgendaState
  visibleToPlayers: boolean
}

export interface Agenda {
  /** The agenda's own id (null before it is saved). */
  id?: string | null
  eventId: string
  items: AgendaItem[]
  visibleToPlayers: boolean
  /** Since when players see it, and who opened it (« ouvert par 4 joueurs sur 5 »). */
  visibleSince: string | null
  openedBy: string[]
}

export interface AttendanceRow {
  userId: string
  name: string
  lane: string | null
  /** null: the session has no agenda visible to the players. */
  agendaOpened: boolean | null
  /** null: no « à voir avant » resource in this agenda. */
  resourcesSeen: boolean | null
  /** Fiches de session this week, e.g. 3 of 3. */
  sheets: { done: number; total: number }
  /** Presence over the last 6 sessions. */
  presence: { done: number; total: number }
}

/** Something to drop in an agenda (« À ajouter »). */
export interface AgendaCandidate {
  kind: Exclude<AgendaItemKind, 'text'>
  refId: string
  label: string
  meta: string
}

export interface TeamFollowup {
  points: FollowupPoint[]
  kpis: TrackedKpi[]
  notes: FollowupNote[]
  resources: FollowupResource[]
  pulse: WeeklyPulse | null
  sessions: PlanningSession[]
  /** Agendas by planning event. */
  agendas: Record<string, Agenda>
  attendance: Record<string, AttendanceRow[]>
  candidates: AgendaCandidate[]
  /**
   * A player's view only: their own curve for the axis of their dev plan (« Ta progression », from their session
   * sheets), null when the coach has not linked a KPI to it or for the staff.
   */
  myProgress?: TrackedKpi | null
  /** A player's view: their own curves for each sheet KPI (« Ta progression », a chip each). */
  myCurves?: TrackedKpi[]
  /** 10/12: every team KPI of the catalogue, weekly (6 weeks), for « Ajouter un KPI suivi » (absent before the series land). */
  catalogWeekly?: Record<string, Array<number | null>>
  /** 10/12: the heatmap carousel of « Cette semaine » (this week, and the weeks before for the zone change). */
  heats?: import('@/lib/teamFollowup').FollowupKpiSeries['heats']
  /** Staff: the weekly share of players who opened the agenda before the session (0-100, null: no visible agenda). */
  openRates?: Array<number | null> | null
}

/** A KPI of the catalogue that can be followed (search in « Ajouter un KPI suivi »). */
export interface KpiCatalogEntry {
  key: string; label: string; sources: Array<'collective' | 'sheet'>
  /** 10/12 (searchable picker): its group, unit and how it reads (format, decimals, which way is better). */
  category: import('@/lib/teamFollowup').FollowupKpiCategory
  unit: import('@/lib/teamFollowup').FollowupKpiUnit
  format: KpiFormat; decimals: 0 | 1 | 2; better: 'up' | 'down'
}

export const EMPTY_FOLLOWUP: TeamFollowup = {
  points: [], kpis: [], notes: [], resources: [], pulse: null, sessions: [], agendas: {}, attendance: {}, candidates: [],
}

/** Days since the point's last news when it reaches the reminder (14 days or more), else null. Coach and staff only. */
export function staleDays(point: Pick<FollowupPoint, 'status' | 'lastActivityAt' | 'staleDays'>, now: Date = new Date()): number | null {
  if (point.staleDays !== undefined) return point.staleDays
  if (point.status === 'reached' || point.status === 'dropped') return null
  const days = Math.floor((now.getTime() - new Date(point.lastActivityAt).getTime()) / 86_400_000)
  return days >= 14 ? days : null
}
