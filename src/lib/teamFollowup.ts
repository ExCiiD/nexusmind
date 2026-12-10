/**
 * Coaching › Suivi équipe (Lot 19, 03/12/2026, DIRECTION « Lot 19 »): the types and the window.api surface. The data
 * lives in Supabase (migration 20261203100000_team_followup.sql), read and written through src/lib/teamFollowupCore.ts
 * on the desktop (electron/main/ipc/teamFollowup.ipc.ts) and on the web (web/src/teamFollowupWeb.ts) alike.
 *
 * Rights (RLS, the screens only mirror them; DECISIONS 03/12 « le staff voit, seul le coach modifie »):
 *   - the coach and the owner write everything (FollowupAccess.canEdit);
 *   - the whole staff (owner, coach, manager, analyst) reads everything the coach reads (FollowupAccess.canView): the
 *     staff notes, the « sans nouvelle » state (lastNewsAt / staleDays), the coach's weekly entry, the anonymous
 *     players' summary, the hidden agendas, who opened an agenda or saw a resource, the Assiduité card;
 *   - every member reads the points, the tracked KPIs, the resources, the team notes and the agendas made visible;
 *   - a player (starter, sub, tryout) writes their own weekly entry, which nobody else reads (the staff gets an
 *     anonymous count, mean and words), and marks the resources they saw.
 */

/** À démarrer · En cours · Atteint · Abandonné. */
export type FollowupPointStatus = 'todo' | 'in_progress' | 'reached' | 'dropped'
export const FOLLOWUP_POINT_STATUSES: readonly FollowupPointStatus[] = ['todo', 'in_progress', 'reached', 'dropped']

/** Where a tracked KPI comes from: the team's Stats collectives, or the team-session sheets (fiches de session). */
export type FollowupKpiSource = 'collective' | 'sheet'
export const FOLLOWUP_KPI_SOURCES: readonly FollowupKpiSource[] = ['collective', 'sheet']

export type FollowupNewsKind = 'created' | 'status' | 'note' | 'agenda'
export type AgendaItemKind = 'vod' | 'point' | 'resource' | 'note' | 'text'
export const AGENDA_ITEM_KINDS: readonly AgendaItemKind[] = ['vod', 'point', 'resource', 'note', 'text']
export type FollowupResourceKind = 'youtube' | 'link'
/** Agenda state shown in « Séances du Planning »: no line yet, lines but hidden from the players, visible. */
export type AgendaState = 'empty' | 'draft' | 'ready'

/** A point not reached nor dropped with no note, status change or agenda line for this many days is « sans nouvelle ». */
export const STALE_AFTER_DAYS = 14

/** Same limits as the database checks. */
export const FOLLOWUP_LIMITS = {
  pointTitle: 120,
  noteBody: 4000,
  resourceTitle: 120,
  resourceUrl: 2048,
  kpiKey: 64,
  weeklyWord: 40,
  agendaLabel: 200,
  agendaItems: 40,
  agendaDurationMin: 240,
  resourceDurationMin: 600,
  kpisPerGroup: 12,
  pointsPerGroup: 200,
  notesPerGroup: 500,
  resourcesPerGroup: 300,
} as const

export interface FollowupPoint {
  id: string
  groupId: string
  title: string
  status: FollowupPointStatus
  /** YYYY-MM-DD, or null without a deadline. */
  dueOn: string | null
  /** Key of the linked KPI (same keys as FollowupKpi.kpiKey), or null. */
  kpiKey: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
  /** Staff only (null for a player): last news, i.e. creation, status change, linked note or agenda line. */
  lastNewsAt: string | null
  lastNewsKind: FollowupNewsKind | null
  /** Staff only: days without news when STALE_AFTER_DAYS or more and the point is open (todo, in_progress); null otherwise. A
   *  player always gets null and shows the plain status (« En cours »). */
  staleDays: number | null
}

export interface FollowupNote {
  id: string
  groupId: string
  /** The point this note is attached to, or null. */
  pointId: string | null
  body: string
  /** true: staff only (never reaches a player, RLS). */
  staffOnly: boolean
  createdBy: string | null
  /** The author's display name in the group, null when unknown or gone. */
  createdByName: string | null
  createdAt: string
  updatedAt: string
}

export interface FollowupKpi {
  id: string
  groupId: string
  kpiKey: string
  source: FollowupKpiSource
  /** Target value, or null without a target. */
  target: number | null
  /** « Point posé »: YYYY-MM-DD, the day the coach started tracking it (golden marker on the curve). */
  pinnedOn: string
  createdBy: string | null
  createdAt: string
  updatedAt: string
}

export interface FollowupResource {
  id: string
  groupId: string
  url: string
  title: string
  kind: FollowupResourceKind
  /** Host shown under the title (youtube.com…), '' when the URL does not parse. */
  host: string
  /** Length in minutes (video, read), null when unknown. */
  durationMin: number | null
  noteId: string | null
  pointId: string | null
  createdBy: string | null
  createdAt: string
}

/** Everything the tab needs but the weeks and the agendas, in one call. */
export interface TeamFollowupOverview {
  points: FollowupPoint[]
  notes: FollowupNote[]
  kpis: FollowupKpi[]
  resources: FollowupResource[]
}

export interface WeeklyCoachEntry {
  /** 1-5, null when skipped. */
  rating: number | null
  word: string | null
  /** « Pas cette semaine ». */
  skipped: boolean
  updatedAt: string
}

/** The players' answers of a week, anonymous (staff only): never who answered. */
export interface WeeklyPlayersSummary {
  responses: number
  /** Members who play in the group (starter, sub, tryout): « 4 sur 5 ». */
  players: number
  /** Mean rating rounded to one decimal; null under 3 answers (Cyber TF2: one or two answers point at their authors). */
  average: number | null
  /** The words given, in alphabetical order (chips); empty under 3 answers. */
  words: string[]
}

export interface MyWeeklyEntry {
  rating: number
  word: string | null
  updatedAt: string
}

export interface FollowupWeek {
  /** Monday, YYYY-MM-DD. */
  weekStart: string
  /** Staff only (null for a player, or when the coach gave nothing). */
  coach: WeeklyCoachEntry | null
  /** Staff only (null for a player). */
  players: WeeklyPlayersSummary | null
  /** My own answer as a player, null when none. */
  mine: MyWeeklyEntry | null
}

export interface AgendaItem {
  id: string
  position: number
  kind: AgendaItemKind
  /** Free text of a 'text' line, optional caption of the others. */
  label: string | null
  durationMin: number | null
  pointId: string | null
  resourceId: string | null
  noteId: string | null
  vodSessionId: string | null
  /** Moment of the VOD, in seconds. */
  vodAtSec: number | null
  /** A resource the players watch before the session (« à voir avant »). */
  watchBefore: boolean
}

export interface AgendaOpen {
  userId: string
  firstOpenedAt: string
  lastOpenedAt: string
}

export interface Agenda {
  id: string
  groupId: string
  /** The Planning event (calendar_events.id) this agenda is for. */
  eventId: string
  visibleToPlayers: boolean
  items: AgendaItem[]
  /** Sum of the lines' durations, in minutes. */
  totalMinutes: number
  createdBy: string | null
  updatedAt: string
  /** Staff only: who opened it (a player gets only their own row). */
  opens: AgendaOpen[]
}

export interface NewFollowupPointInput {
  title: string
  status?: FollowupPointStatus
  dueOn?: string | null
  kpiKey?: string | null
}
export type FollowupPointPatch = Partial<NewFollowupPointInput>

export interface NewFollowupNoteInput {
  body: string
  pointId?: string | null
  staffOnly?: boolean
}
export type FollowupNotePatch = Partial<NewFollowupNoteInput>

export interface NewFollowupKpiInput {
  kpiKey: string
  source: FollowupKpiSource
  target?: number | null
  /** Defaults to today. */
  pinnedOn?: string
}
export interface FollowupKpiPatch {
  target?: number | null
  pinnedOn?: string
}

export interface NewFollowupResourceInput {
  url: string
  title: string
  durationMin?: number | null
  noteId?: string | null
  pointId?: string | null
}
export type FollowupResourcePatch = Partial<NewFollowupResourceInput>

/** The coach's weekly entry: a rating and an optional word, or « Pas cette semaine ». */
export type WeeklyCoachInput = { rating: number; word?: string | null } | { skipped: true }
export interface WeeklyPlayerInput {
  rating: number
  word?: string | null
}

export type AgendaItemInput =
  | { kind: 'vod'; vodSessionId: string; vodAtSec: number; label?: string | null; durationMin?: number | null }
  | { kind: 'point'; pointId: string; label?: string | null; durationMin?: number | null }
  | { kind: 'resource'; resourceId: string; label?: string | null; durationMin?: number | null; watchBefore?: boolean }
  | { kind: 'note'; noteId: string; label?: string | null; durationMin?: number | null }
  | { kind: 'text'; label: string; durationMin?: number | null }

export interface AgendaSaveInput {
  visibleToPlayers: boolean
  /** The whole agenda, in order (replaces the previous lines). */
  items: AgendaItemInput[]
}

/**
 * A KPI that can be followed, with the SAME label keys and computation as the screen it comes from:
 *  - source 'collective', scope 'team': the Stats collectives strip (collectiveStatsCore.teamKpis);
 *  - source 'sheet', scope 'team': the team block of the session sheets (sessionSheets → SessionCollective, divided as
 *    CollectiveSheets.tsx does with perGameOf / pctOf);
 *  - source 'sheet', scope 'player': a player's session sheet tiles (PlayerSheet.tsx, buildPlayerSessionStats), for
 *    « Ta progression » (the signed-in player's own curve), not for a team follow-up.
 * label: an i18n key, plus a literal suffix when the screen shows one next to it (the gold lead minute).
 */
export interface FollowupKpiDef {
  key: string
  source: FollowupKpiSource
  scope: 'team' | 'player'
  labelKey: string
  labelSuffix?: string
  format: 'pct' | 'num' | 'signed'
  decimals: 0 | 1 | 2
  better: 'up' | 'down'
  /** 10/12 (« Ajouter un KPI suivi », searchable picker): its group and what its number is. */
  category?: FollowupKpiCategory
  unit?: FollowupKpiUnit
}

export type FollowupKpiCategory = 'result' | 'objectives' | 'gold' | 'fights' | 'vision' | 'map'
export const FOLLOWUP_KPI_CATEGORIES: readonly FollowupKpiCategory[] = ['result', 'objectives', 'gold', 'fights', 'vision', 'map']
/** pct = %, gold = gold, perGame = per game, perMin = per minute, ratio = a ratio (KDA), score = a score. */
export type FollowupKpiUnit = 'pct' | 'gold' | 'perGame' | 'perMin' | 'ratio' | 'score'

export const FOLLOWUP_KPI_CATALOG: readonly FollowupKpiDef[] = [
  // Stats collectives (team.collective.kpi.*)
  { key: 'winRate', source: 'collective', scope: 'team', labelKey: 'team.collective.kpi.wr', format: 'pct', decimals: 0, better: 'up', category: 'result', unit: 'pct' },
  { key: 'kda', source: 'collective', scope: 'team', labelKey: 'team.collective.kpi.kda', format: 'num', decimals: 1, better: 'up', category: 'fights', unit: 'ratio' },
  { key: 'goldPerMin', source: 'collective', scope: 'team', labelKey: 'team.collective.kpi.gm', format: 'num', decimals: 0, better: 'up', category: 'gold', unit: 'perMin' },
  { key: 'damagePerMin', source: 'collective', scope: 'team', labelKey: 'playerSheet.dmgMin', format: 'num', decimals: 0, better: 'up', category: 'fights', unit: 'perMin' },
  { key: 'visionPerGame', source: 'collective', scope: 'team', labelKey: 'team.collective.kpi.vs', format: 'num', decimals: 1, better: 'up', category: 'vision', unit: 'score' },
  // 10/12: the Stats collectives v2 figures (teamRecapCore, over every game played together)
  { key: 'deathsPerGame', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.deathsPerGame', format: 'num', decimals: 1, better: 'down', category: 'fights', unit: 'perGame' },
  { key: 'wardsPlaced', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wardsPlaced', format: 'num', decimals: 1, better: 'up', category: 'vision', unit: 'perGame' },
  { key: 'wardsKilled', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wardsKilled', format: 'num', decimals: 1, better: 'up', category: 'vision', unit: 'perGame' },
  { key: 'recap.wrBlue', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrBlue', format: 'pct', decimals: 0, better: 'up', category: 'result', unit: 'pct' },
  { key: 'recap.wrRed', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrRed', format: 'pct', decimals: 0, better: 'up', category: 'result', unit: 'pct' },
  { key: 'recap.dragonShare', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.dragonShare', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.grubsShare', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.grubsShare', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.heraldShare', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.heraldShare', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.baronShare', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.baronShare', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.towerShare', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.towerShare', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.wrFirstDragon', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrFirstDragon', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.wrHerald', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrHerald', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.wrGrubs', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrGrubs', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.wrSoul', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.wrSoul', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'recap.baronEfficiency', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.baronEfficiency', format: 'num', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'recap.elderEfficiency', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.elderEfficiency', format: 'num', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'recap.enemyJungleEarly', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.enemyJungleEarly', format: 'pct', decimals: 0, better: 'up', category: 'map', unit: 'pct' },
  { key: 'recap.riverEarly', source: 'collective', scope: 'team', labelKey: 'followup.kpiCat.k.riverEarly', format: 'pct', decimals: 0, better: 'up', category: 'map', unit: 'pct' },
  // Session sheets, team block (team.collective.sheets.*); 10/12: over every game with a timeline (Parties)
  { key: 'goldLead10', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.gold', labelSuffix: '10:00', format: 'signed', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'goldLead15', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.gold', labelSuffix: '15:00', format: 'signed', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'goldLead20', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.gold', labelSuffix: '20:00', format: 'signed', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'recap.goldLead25', source: 'collective', scope: 'team', labelKey: 'team.collective.sheets.gold', labelSuffix: '25:00', format: 'signed', decimals: 0, better: 'up', category: 'gold', unit: 'gold' },
  { key: 'fightConversion', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.conversion', format: 'pct', decimals: 0, better: 'up', category: 'fights', unit: 'pct' },
  { key: 'firstBlood', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.first.blood', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'firstTower', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.first.tower', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'firstDragon', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.first.dragon', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'firstHerald', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.first.herald', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'dragonsPerGame', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.obj.dragons', format: 'num', decimals: 1, better: 'up', category: 'objectives', unit: 'perGame' },
  { key: 'grubsPerGame', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.obj.grubs', format: 'num', decimals: 1, better: 'up', category: 'objectives', unit: 'perGame' },
  { key: 'heraldsPerGame', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.obj.herald', format: 'num', decimals: 1, better: 'up', category: 'objectives', unit: 'perGame' },
  { key: 'baronsPerGame', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.obj.baron', format: 'num', decimals: 1, better: 'up', category: 'objectives', unit: 'perGame' },
  { key: 'towersPerGame', source: 'sheet', scope: 'team', labelKey: 'team.collective.sheets.obj.towers', format: 'num', decimals: 1, better: 'up', category: 'objectives', unit: 'perGame' },
  { key: 'prepPct', source: 'sheet', scope: 'team', labelKey: 'team.lot20.recap.prep', format: 'pct', decimals: 0, better: 'up', category: 'objectives', unit: 'pct' },
  { key: 'isolatedDeaths', source: 'sheet', scope: 'team', labelKey: 'team.lot20.recap.deaths', format: 'num', decimals: 1, better: 'down', category: 'fights', unit: 'perGame' },
  { key: 'isolatedDeathsEarly', source: 'sheet', scope: 'team', labelKey: 'followup.kpiCat.k.isolatedDeathsEarly', format: 'num', decimals: 1, better: 'down', category: 'fights', unit: 'perGame' },
  // Session sheets, a player's tiles (playerSheet.*)
  { key: 'player.kda', source: 'sheet', scope: 'player', labelKey: 'playerSheet.kda', format: 'num', decimals: 2, better: 'up' },
  { key: 'player.csPerMin', source: 'sheet', scope: 'player', labelKey: 'playerSheet.csMin', format: 'num', decimals: 1, better: 'up' },
  { key: 'player.goldPerMin', source: 'sheet', scope: 'player', labelKey: 'playerSheet.goldMin', format: 'num', decimals: 0, better: 'up' },
  { key: 'player.damagePerMin', source: 'sheet', scope: 'player', labelKey: 'playerSheet.dmgMin', format: 'num', decimals: 0, better: 'up' },
  { key: 'player.visionScore', source: 'sheet', scope: 'player', labelKey: 'playerSheet.vision', format: 'num', decimals: 1, better: 'up' },
  { key: 'player.damageShare', source: 'sheet', scope: 'player', labelKey: 'playerSheet.dmgShare', format: 'pct', decimals: 0, better: 'up' },
  { key: 'player.kp', source: 'sheet', scope: 'player', labelKey: 'playerSheet.kp', format: 'pct', decimals: 0, better: 'up' },
  { key: 'player.deaths', source: 'sheet', scope: 'player', labelKey: 'playerSheet.deathsPerGame', format: 'num', decimals: 1, better: 'down' },
]

/** Weekly values of the tracked KPIs and of the signed-in player's own sheet KPIs (followupKpiSeries). */
export interface FollowupKpiSeries {
  /** The local Mondays of the weeks, oldest first; the last one is the current week. */
  weekStarts: string[]
  /** By tracked KPI id (team_followup_kpis.id). */
  byKpi: Record<string, {
    /** One value a week, oldest first; null for a week without a game (or an unknown key). */
    weekly: Array<number | null>
    /** Index in `weekly` of the « point posé » week (FollowupKpi.pinnedOn), null when it is older than the weeks shown. */
    pointSetWeek: number | null
    /** The value of the « point posé » week, even when it is older than the weeks shown (the « avant » of avant / après). */
    pinnedValue: number | null
  }>
  /** The signed-in player's own curve for each player-scope key of the catalogue ('player.kda'…), empty for the staff. */
  mine: Record<string, Array<number | null>>
  /**
   * 10/12 (« Ajouter un KPI suivi »): every team KPI of the catalogue, weekly (same weeks), so the picker shows a KPI's
   * current value and trend before it is followed. Absent from an older backend.
   */
  catalog?: Record<string, Array<number | null>>
  /** 10/12: the heatmap carousel (Cette semaine): this week's maps and the same over the weeks before it. */
  heats?: {
    thisWeek: ReturnType<typeof import('./teamRecapCore').heatSetsBySide>
    before: ReturnType<typeof import('./teamRecapCore').heatSetsBySide>
  }
}

/** What I may do in the tab: canEdit (coach, owner) writes, canView (whole staff) reads the staff data. */
export interface FollowupAccess {
  canEdit: boolean
  canView: boolean
}

/** A team session of the Planning (calendar event) and the state of its agenda. */
export interface FollowupSession {
  eventId: string
  title: string
  /** Planning kind: scrim, flex, tournament, meeting, team_review, warmup_draft. */
  kind: string
  startsAt: string
  endsAt: string
  agendaId: string | null
  agendaState: AgendaState
  visibleToPlayers: boolean
}

/** One player of the Assiduité card (staff only), for the session of `eventId`. */
export interface AttendanceRow {
  userId: string
  name: string | null
  /** Opened the agenda of this session; null when the session has no agenda visible to the players. */
  agendaOpened: boolean | null
  /** « À voir avant » resources of this agenda seen by the player (total 0: none to see). */
  watchBefore: { seen: number; total: number }
  /** Team sessions of the current week already started, with the player's session sheet (team_session_feedback). */
  sheets: { done: number; total: number }
  /** The last 6 team sessions held, where the player was marked present (team_session_attendance). */
  presence: { done: number; total: number }
}

/** A recent VOD comment with its moment (« À ajouter » of the agenda). */
export interface VodMoment {
  commentId: string
  vodSessionId: string
  sessionTitle: string
  atSec: number
  body: string
  createdAt: string
}

/** window.api surface (desktop preload and web adapter alike). Errors: 'FORBIDDEN', 'LIMIT_REACHED', 'INVALID', 'NOT_FOUND'. */
export interface TeamFollowupApi {
  followupAccess: (groupId: string) => Promise<FollowupAccess>
  followupOverview: (groupId: string) => Promise<TeamFollowupOverview>

  followupPointCreate: (groupId: string, input: NewFollowupPointInput) => Promise<string>
  followupPointUpdate: (pointId: string, patch: FollowupPointPatch) => Promise<void>
  followupPointDelete: (pointId: string) => Promise<void>

  followupNoteCreate: (groupId: string, input: NewFollowupNoteInput) => Promise<string>
  followupNoteUpdate: (noteId: string, patch: FollowupNotePatch) => Promise<void>
  followupNoteDelete: (noteId: string) => Promise<void>

  followupKpiAdd: (groupId: string, input: NewFollowupKpiInput) => Promise<string>
  followupKpiUpdate: (kpiId: string, patch: FollowupKpiPatch) => Promise<void>
  followupKpiRemove: (kpiId: string) => Promise<void>

  followupResourceAdd: (groupId: string, input: NewFollowupResourceInput) => Promise<string>
  followupResourceUpdate: (resourceId: string, patch: FollowupResourcePatch) => Promise<void>
  followupResourceDelete: (resourceId: string) => Promise<void>
  /** A member marks a resource as seen (seen=false takes it back). */
  followupResourceMarkSeen: (resourceId: string, seen: boolean) => Promise<void>

  /** The last `weeks` weeks (default 6, at most 26), newest first, the current week included. */
  followupWeeks: (groupId: string, weeks?: number) => Promise<FollowupWeek[]>
  followupWeekSetCoach: (groupId: string, weekStart: string, input: WeeklyCoachInput) => Promise<void>
  followupWeekClearCoach: (groupId: string, weekStart: string) => Promise<void>
  /** A player's own answer: current or previous week only. */
  followupWeekSetMine: (groupId: string, weekStart: string, input: WeeklyPlayerInput) => Promise<void>
  followupWeekClearMine: (groupId: string, weekStart: string) => Promise<void>

  /** The agendas of these Planning events (at most 100 ids); a player gets only the visible ones. */
  followupAgendas: (groupId: string, eventIds: string[]) => Promise<Agenda[]>
  followupAgendaGet: (eventId: string) => Promise<Agenda | null>
  /** Creates or replaces the agenda of an event in one transaction. Returns the agenda id. */
  followupAgendaSave: (eventId: string, input: AgendaSaveInput) => Promise<string>
  followupAgendaSetVisible: (agendaId: string, visible: boolean) => Promise<void>
  followupAgendaDelete: (agendaId: string) => Promise<void>
  /** Records that I opened this agenda (players, before the session). */
  followupAgendaMarkOpened: (agendaId: string) => Promise<void>

  /** Team sessions of the Planning from 14 days ago to 28 days ahead, oldest first, with their agenda state. */
  followupSessions: (groupId: string) => Promise<FollowupSession[]>
  /** Staff only: the Assiduité card for the session of this Planning event. */
  followupAttendance: (groupId: string, eventId: string) => Promise<AttendanceRow[]>
  /** Staff only: weekly rate (0-1) of the agenda opened before the session, oldest first, null for a week without a
   *  visible agenda (« ordre du jour ouvert avant la séance (équipe) »). Default 6 weeks. */
  followupAgendaOpenRates: (groupId: string, weeks?: number) => Promise<(number | null)[]>
  /**
   * Weekly values of the group's tracked KPIs, with the Stats collectives computation (`teamId`: the team the Stats
   * collectives tab reads, local team on the desktop, cloud team on the web). Default 6 weeks. Heavy on the first call
   * (match bodies, cache first), kept 5 min.
   */
  followupKpiSeries: (groupId: string, teamId: string, opts?: { weeks?: number; refresh?: boolean; filters?: import('./collectiveFilterStore').CollectiveFilters }) => Promise<FollowupKpiSeries>
  /** The 30 latest VOD comments with a moment, newest first. */
  followupVodMoments: (groupId: string) => Promise<VodMoment[]>
}
