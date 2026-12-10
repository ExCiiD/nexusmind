import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/hooks/useToast'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { collabErrorKey } from '@/lib/collab'
import { FOLLOWUP_KPI_CATALOG, type FollowupKpiDef } from '@/lib/teamFollowup'
import type {
  Agenda as BackAgenda, AgendaItemInput, AttendanceRow as BackAttendance, FollowupKpiSeries, FollowupPointStatus, FollowupSession,
  FollowupWeek, TeamFollowupApi, TeamFollowupOverview, VodMoment,
} from '@/lib/teamFollowup'
import { useGroupTeam } from '@/components/team/GroupTeamGate'
import { readCollectiveFilters } from '@/lib/collectiveFilterStore'
import {
  EMPTY_FOLLOWUP, type Agenda, type AgendaItem, type AttendanceRow, type KpiCatalogEntry, type PointStatus,
  type TeamFollowup, type TrackedKpi,
} from './followupTypes'

/**
 * The screens' actions (Lot 19). Back's layer is `TeamFollowupApi` (src/lib/teamFollowup.ts, methods `followup*`, the
 * desktop IPC and web/src/api.ts alike); this adapter is the only place that knows it: it maps Back's rows onto the
 * screens' model (followupTypes.ts) and the screens' actions onto Back's calls. A missing method (an older build, the
 * web before its adapter) keeps the action disabled; a missing table (migration not applied yet) shows the empty state.
 */
export interface FollowupApi {
  teamFollowupAddPoint: (groupId: string, input: { title: string; dueDate: string | null; kpiId: string | null }) => Promise<unknown>
  teamFollowupUpdatePoint: (pointId: string, patch: { status?: PointStatus; dueDate?: string | null; title?: string; kpiId?: string | null }) => Promise<unknown>
  teamFollowupDeletePoint: (pointId: string) => Promise<unknown>
  teamFollowupAddNote: (groupId: string, input: { body: string; pointId: string | null }) => Promise<unknown>
  teamFollowupDeleteNote: (noteId: string) => Promise<unknown>
  teamFollowupAddResource: (groupId: string, input: { url: string; title: string | null; pointId: string | null; noteId: string | null }) => Promise<unknown>
  teamFollowupDeleteResource: (resourceId: string) => Promise<unknown>
  teamFollowupFollowKpi: (groupId: string, input: { key: string; target: number | null }) => Promise<unknown>
  teamFollowupUnfollowKpi: (kpiId: string) => Promise<unknown>
  /** The coach's week: rating 1-5 and a word, or skipped (« Pas cette semaine »). */
  teamFollowupSavePulse: (groupId: string, input: { rating: number | null; word: string | null; skipped: boolean }) => Promise<unknown>
  /** A player's own week (skipped clears it). */
  teamFollowupSaveMyPulse: (groupId: string, input: { rating: number | null; word: string | null; skipped: boolean }) => Promise<unknown>
  teamFollowupSaveAgenda: (groupId: string, eventId: string, input: { items: Array<Omit<AgendaItem, 'id'> & { id?: string }>; visibleToPlayers: boolean }) => Promise<unknown>
  /** A player opened the agenda (« ouvert par 4 joueurs sur 5 »). */
  teamFollowupMarkAgendaOpened: (groupId: string, eventId: string) => Promise<unknown>
  /** A player opened a resource (Assiduité « ressource vue »). */
  teamFollowupMarkResourceSeen: (resourceId: string) => Promise<unknown>
}

type Back = Partial<TeamFollowupApi>
const back = (): Back => (typeof window !== 'undefined' ? (window.api as unknown as Back) : {})

/** A KPI of Back's catalogue (FOLLOWUP_KPI_CATALOG), named as on the screen it comes from (labelKey + suffix). */
export const kpiDef = (key: string): FollowupKpiDef | undefined => FOLLOWUP_KPI_CATALOG.find((d) => d.key === key)
export const kpiLabelOf = (t: (k: string) => string) => (key: string) => {
  const d = kpiDef(key)
  return d ? [t(d.labelKey), d.labelSuffix].filter(Boolean).join(' ') : key
}

/** Back's layer is wired on this platform. */
export const followupAvailable = () => typeof back().followupOverview === 'function'

/** The migration is not applied yet (table or function unknown): the tab shows its empty state, no error toast. */
const missingTable = (err: unknown) => /does not exist|42P01|PGRST20[0-9]|schema cache|Could not find the (table|function)/i.test((err as Error)?.message ?? '')

const toStatus = (s: FollowupPointStatus): PointStatus => (s === 'in_progress' ? 'active' : s)
const fromStatus = (s: PointStatus): FollowupPointStatus => (s === 'active' ? 'in_progress' : s)
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const DAY = 86_400_000
/** Index (0 = S-5 … 5 = this week) of the week holding `iso`, null outside the 6 weeks. */
function weekIndex(iso: string, now = new Date()): number | null {
  const monday = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime() }
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso)
  if (Number.isNaN(d.getTime())) return null
  const back = Math.round((monday(now) - monday(d)) / (7 * DAY))
  return back >= 0 && back <= 5 ? 5 - back : null
}

export interface Raw {
  overview: TeamFollowupOverview
  weeks: FollowupWeek[]
  sessions: FollowupSession[]
  agendas: BackAgenda[]
  moments: VodMoment[]
  /** Loaded after the rest (the first call reads the games): null until then. */
  series: FollowupKpiSeries | null
  /** Staff: the weekly agenda open rates (0-1), null for a player or until loaded. */
  openRates: Array<number | null> | null
}

async function loadRaw(groupId: string): Promise<Raw> {
  const b = back()
  const soft = <T,>(p: Promise<T> | undefined, fallback: T) => (p ? p.catch((err) => { if (missingTable(err)) return fallback; throw err }) : Promise.resolve(fallback))
  const [overview, weeks, sessions, moments, openRates] = await Promise.all([
    b.followupOverview!(groupId),
    soft(b.followupWeeks?.(groupId, 6), [] as FollowupWeek[]),
    soft(b.followupSessions?.(groupId), [] as FollowupSession[]),
    // Staff only (FORBIDDEN for a player): the « À ajouter » moments.
    b.followupVodMoments ? b.followupVodMoments(groupId).catch(() => [] as VodMoment[]) : Promise.resolve([] as VodMoment[]),
    // Staff only too: the « ordre du jour ouvert » curve of Ordres du jour.
    b.followupAgendaOpenRates ? b.followupAgendaOpenRates(groupId, 6).catch(() => null) : Promise.resolve(null),
  ])
  const agendas = sessions.length && b.followupAgendas ? await soft(b.followupAgendas(groupId, sessions.map((s) => s.eventId).slice(0, 100)), [] as BackAgenda[]) : []
  return { overview, weeks: weeks ?? [], sessions: sessions ?? [], agendas: agendas ?? [], moments: moments ?? [], series: null, openRates: openRates ?? null }
}

/** Back's rows → the screens' model. */
export function toView(raw: Raw, labels: { kind: (kind: string) => string; kpi: (key: string) => string }, now = new Date()): TeamFollowup {
  const { overview, series } = raw
  const kpis: TrackedKpi[] = overview.kpis.map((k) => {
    const d = kpiDef(k.kpiKey)
    const sv = series?.byKpi[k.id]
    return {
      id: k.id, key: k.kpiKey, label: labels.kpi(k.kpiKey), sources: [d?.source ?? k.source], format: d?.format ?? 'num', decimals: d?.decimals ?? 0,
      better: d?.better ?? 'up', target: k.target, weekly: sv?.weekly ?? [], pointSetWeek: sv ? sv.pointSetWeek : weekIndex(k.pinnedOn, now),
      pinnedValue: sv?.pinnedValue ?? null,
    }
  })
  const kpiIdOfKey = (key: string | null) => (key ? kpis.find((k) => k.key === key)?.id ?? null : null)
  const points = overview.points.map((p) => ({
    id: p.id, title: p.title, status: toStatus(p.status), dueDate: p.dueOn, kpiId: kpiIdOfKey(p.kpiKey), createdAt: p.createdAt,
    lastActivityAt: p.lastNewsAt ?? p.updatedAt, staleDays: p.staleDays,
  }))
  const notes = overview.notes.map((n) => ({ id: n.id, body: n.body, pointId: n.pointId, authorId: n.createdBy, createdAt: n.createdAt }))
  const resources = overview.resources.map((r) => ({
    id: r.id, title: r.title, url: r.url, kind: r.kind === 'youtube' ? 'youtube' as const : 'web' as const, host: r.host, durationMin: r.durationMin,
    pointId: r.pointId, noteId: r.noteId, createdAt: r.createdAt,
  }))

  const cur = raw.weeks[0]
  const pulse = cur ? {
    weekStart: cur.weekStart,
    coach: cur.coach ? { rating: cur.coach.rating, word: cur.coach.word, skipped: cur.coach.skipped } : null,
    players: cur.players ? { avg: cur.players.average, count: cur.players.responses, total: cur.players.players, words: cur.players.words } : { avg: null, count: 0, total: 0, words: [] },
    mine: cur.mine ? { rating: cur.mine.rating, word: cur.mine.word, skipped: false } : null,
    history: raw.weeks.slice(0, 6).reverse().map((w) => w.players?.average ?? null),
  } : null

  const momentLabel = (sid: string | null, sec: number | null) => {
    const m = raw.moments.find((x) => x.vodSessionId === sid && (sec == null || x.atSec === sec))
    return m ? `${m.sessionTitle} · ${mmss(m.atSec)}` : sec != null ? `VOD · ${mmss(sec)}` : 'VOD'
  }
  const itemLabel = (it: BackAgenda['items'][number]) => it.label ?? (
    it.kind === 'point' ? points.find((p) => p.id === it.pointId)?.title
      : it.kind === 'resource' ? resources.find((r) => r.id === it.resourceId)?.title
      : it.kind === 'note' ? notes.find((n) => n.id === it.noteId)?.body
      : it.kind === 'vod' ? momentLabel(it.vodSessionId, it.vodAtSec) : ''
  ) ?? ''
  const agendas: Record<string, Agenda> = {}
  for (const a of raw.agendas) {
    agendas[a.eventId] = {
      id: a.id, eventId: a.eventId, visibleToPlayers: a.visibleToPlayers, visibleSince: null, openedBy: a.opens.map((o) => o.userId),
      items: [...a.items].sort((x, y) => x.position - y.position).map((it) => ({
        id: it.id, kind: it.kind, label: itemLabel(it),
        refId: it.kind === 'vod' ? `${it.vodSessionId}@${it.vodAtSec ?? 0}` : it.pointId ?? it.resourceId ?? it.noteId ?? null,
        minutes: it.kind === 'resource' && it.watchBefore ? null : it.durationMin,
      })),
    }
  }
  const sessions = raw.sessions.map((s) => ({
    eventId: s.eventId, startsAt: s.startsAt, title: s.title, kind: labels.kind(s.kind), state: s.agendaState, visibleToPlayers: s.visibleToPlayers,
  }))

  const dm = (iso: string) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` }
  const candidates = [
    ...raw.moments.map((m) => ({ kind: 'vod' as const, refId: `${m.vodSessionId}@${m.atSec}`, label: `${m.sessionTitle} · ${mmss(m.atSec)}, ${m.body}`.slice(0, 200), meta: dm(m.createdAt) })),
    ...points.filter((p) => p.status === 'todo' || p.status === 'active').map((p) => ({ kind: 'point' as const, refId: p.id, label: p.title, meta: p.dueDate ? dm(p.dueDate) : '' })),
    ...resources.map((r) => ({ kind: 'resource' as const, refId: r.id, label: r.title, meta: [r.host, r.durationMin != null ? `${r.durationMin} min` : null].filter(Boolean).join(' · ') })),
  ]

  // « Ta progression »: my own curve for each player KPI of the catalogue that has at least one value.
  const myCurves: TrackedKpi[] = FOLLOWUP_KPI_CATALOG.filter((d) => d.scope === 'player' && (series?.mine[d.key] ?? []).some((v) => v != null)).map((d) => ({
    id: `mine:${d.key}`, key: d.key, label: labels.kpi(d.key), sources: [d.source], format: d.format, decimals: d.decimals, better: d.better,
    target: null, weekly: series!.mine[d.key], pointSetWeek: null,
  }))
  const openRates = raw.openRates ? raw.openRates.map((r) => (r == null ? null : Math.round(r * 100))) : null

  return { points, kpis, notes, resources, pulse, sessions, agendas, attendance: {}, candidates, myProgress: myCurves[0] ?? null, myCurves, openRates, catalogWeekly: series?.catalog, heats: series?.heats }
}

/** Back's attendance rows → the Assiduité card's. */
export const toAttendance = (rows: BackAttendance[], nameOf: (id: string) => string): AttendanceRow[] => rows.map((r) => ({
  userId: r.userId, name: r.name ?? nameOf(r.userId), lane: null, agendaOpened: r.agendaOpened,
  resourcesSeen: r.watchBefore.total === 0 ? null : r.watchBefore.seen >= r.watchBefore.total, sheets: r.sheets, presence: r.presence,
}))

export async function loadAttendance(groupId: string, eventId: string, nameOf: (id: string) => string): Promise<AttendanceRow[] | null> {
  const fn = back().followupAttendance
  if (!fn) return null
  try { return toAttendance(await fn(groupId, eventId), nameOf) } catch { return null }
}

export function useTeamFollowup(groupId: string) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [data, setData] = useState<TeamFollowup | null>(null)
  const dataRef = useRef<TeamFollowup | null>(null)
  const rawRef = useRef<Raw | null>(null)
  // The KPI curves: the same team as Stats collectives (this device's team linked to the group).
  const teamId = useGroupTeam(groupId).team?.id ?? null
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const set = (d: TeamFollowup) => { dataRef.current = d; if (alive.current) setData(d) }

  const load = useCallback(async () => {
    const b = back()
    try {
      if (b.followupOverview) {
        const labels = { kind: (kind: string) => t(`planning.kind.${kind}`, { defaultValue: kind }), kpi: kpiLabelOf(t) }
        const raw = await loadRaw(groupId)
        raw.series = rawRef.current?.series ?? null
        rawRef.current = raw
        set(toView(raw, labels))
        if (teamId && b.followupKpiSeries) {
          // 10/12: the Stats collectives shared filters of this team (the same games as there).
          const series = await b.followupKpiSeries(groupId, teamId, { weeks: 6, filters: readCollectiveFilters(teamId) }).catch(() => null)
          if (series && rawRef.current === raw) { raw.series = series; set(toView(raw, labels)) }
        }
      } else set(EMPTY_FOLLOWUP)
    } catch (err) {
      set(EMPTY_FOLLOWUP)
      if (!missingTable(err)) toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [groupId, teamId, t, toast])

  useEffect(() => { setData(null); void load() }, [load])
  useSharedDataRefresh(['coaching'], load, { groupId })

  const actions = useActions(dataRef)
  /** Runs one of the screens' actions, then reloads; a missing call is a no-op (its button is disabled). */
  const run = useCallback(<K extends keyof FollowupApi>(name: K, ...args: Parameters<FollowupApi[K]>) => {
    const fn = actions[name] as ((...a: Parameters<FollowupApi[K]>) => Promise<unknown>) | undefined
    if (!fn || !can(name)) return Promise.resolve(false)
    return fn(...args).then(() => { void load(); return true }, (err: unknown) => {
      toast({ title: t(followupErrorKey(err)), variant: 'destructive' })
      return false
    })
  }, [actions, load, t, toast])

  return { data, reload: load, run, can, available: followupAvailable() }
}

export type FollowupHandle = ReturnType<typeof useTeamFollowup>

/** Back's LIMIT_REACHED / INVALID, then the usual collab errors. */
function followupErrorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  if (msg.includes('LIMIT_REACHED')) return 'followup.errors.limit'
  if (msg.includes('INVALID')) return 'followup.errors.invalid'
  return collabErrorKey(err)
}

/** Which Back method each screen action needs. */
const NEEDS: Record<keyof FollowupApi, keyof Back> = {
  teamFollowupAddPoint: 'followupPointCreate',
  teamFollowupUpdatePoint: 'followupPointUpdate',
  teamFollowupDeletePoint: 'followupPointDelete',
  teamFollowupAddNote: 'followupNoteCreate',
  teamFollowupDeleteNote: 'followupNoteDelete',
  teamFollowupAddResource: 'followupResourceAdd',
  teamFollowupDeleteResource: 'followupResourceDelete',
  teamFollowupFollowKpi: 'followupKpiAdd',
  teamFollowupUnfollowKpi: 'followupKpiRemove',
  teamFollowupSavePulse: 'followupWeekSetCoach',
  teamFollowupSaveMyPulse: 'followupWeekSetMine',
  teamFollowupSaveAgenda: 'followupAgendaSave',
  teamFollowupMarkAgendaOpened: 'followupAgendaMarkOpened',
  teamFollowupMarkResourceSeen: 'followupResourceMarkSeen',
}
function can(name: keyof FollowupApi): boolean {
  return typeof back()[NEEDS[name]] === 'function'
}

function useActions(dataRef: React.MutableRefObject<TeamFollowup | null>): FollowupApi {
  const keyOf = (kpiId: string | null | undefined) => (kpiId ? dataRef.current?.kpis.find((k) => k.id === kpiId)?.key ?? null : null)
  const week = () => dataRef.current?.pulse?.weekStart ?? mondayOf(new Date())
  const titleOf = (url: string) => { try { const u = new URL(url); return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, '').slice(0, 120) } catch { return url.slice(0, 120) } }
  const b = back
  return {
    teamFollowupAddPoint: (groupId, i) => b().followupPointCreate!(groupId, { title: i.title, dueOn: i.dueDate, kpiKey: keyOf(i.kpiId) }),
    teamFollowupUpdatePoint: (id, p) => b().followupPointUpdate!(id, {
      ...(p.title !== undefined ? { title: p.title } : {}), ...(p.status ? { status: fromStatus(p.status) } : {}),
      ...(p.dueDate !== undefined ? { dueOn: p.dueDate } : {}), ...(p.kpiId !== undefined ? { kpiKey: keyOf(p.kpiId) } : {}),
    }),
    teamFollowupDeletePoint: (id) => b().followupPointDelete!(id),
    teamFollowupAddNote: (groupId, i) => b().followupNoteCreate!(groupId, { body: i.body, pointId: i.pointId }),
    teamFollowupDeleteNote: (id) => b().followupNoteDelete!(id),
    teamFollowupAddResource: (groupId, i) => b().followupResourceAdd!(groupId, { url: i.url, title: i.title ?? titleOf(i.url), pointId: i.pointId, noteId: i.noteId }),
    teamFollowupDeleteResource: (id) => b().followupResourceDelete!(id),
    teamFollowupFollowKpi: (groupId, i) => b().followupKpiAdd!(groupId, { kpiKey: i.key, source: kpiDef(i.key)?.source ?? 'collective', target: i.target }),
    teamFollowupUnfollowKpi: (id) => b().followupKpiRemove!(id),
    teamFollowupSavePulse: (groupId, i) => b().followupWeekSetCoach!(groupId, week(), i.skipped || i.rating == null ? { skipped: true } : { rating: i.rating, word: i.word }),
    teamFollowupSaveMyPulse: (groupId, i) => (i.skipped || i.rating == null
      ? (b().followupWeekClearMine ? b().followupWeekClearMine!(groupId, week()) : Promise.resolve())
      : b().followupWeekSetMine!(groupId, week(), { rating: i.rating, word: i.word })),
    teamFollowupSaveAgenda: (_groupId, eventId, i) => b().followupAgendaSave!(eventId, { visibleToPlayers: i.visibleToPlayers, items: i.items.map(toItemInput).filter((x): x is AgendaItemInput => !!x) }),
    teamFollowupMarkAgendaOpened: async (_groupId, eventId) => {
      const id = dataRef.current?.agendas[eventId]?.id
      if (id) await b().followupAgendaMarkOpened!(id)
    },
    teamFollowupMarkResourceSeen: (id) => b().followupResourceMarkSeen!(id, true),
  }
}

/** A screen agenda line → Back's input (the label travels as the line's caption). */
export function toItemInput(it: Omit<AgendaItem, 'id'>): AgendaItemInput | null {
  const label = it.label || null
  const durationMin = it.minutes
  switch (it.kind) {
    case 'text': return label ? { kind: 'text', label, durationMin } : null
    case 'point': return it.refId ? { kind: 'point', pointId: it.refId, label, durationMin } : null
    case 'note': return it.refId ? { kind: 'note', noteId: it.refId, label, durationMin } : null
    case 'resource': return it.refId ? { kind: 'resource', resourceId: it.refId, label, durationMin, watchBefore: it.minutes == null } : null
    case 'vod': {
      const [sid, sec] = (it.refId ?? '').split('@')
      return sid ? { kind: 'vod', vodSessionId: sid, vodAtSec: Number(sec) || 0, label, durationMin } : null
    }
  }
}

function mondayOf(d: Date): string {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7))
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}

/** « Ajouter un KPI suivi »: Back's catalogue, the team KPIs only (the player ones are for « Ta progression »). */
export function kpiCatalog(t: (k: string) => string): KpiCatalogEntry[] {
  const label = kpiLabelOf(t)
  return FOLLOWUP_KPI_CATALOG.filter((d) => d.scope === 'team').map((d) => ({
    key: d.key, label: label(d.key), sources: [d.source], category: d.category ?? 'result', unit: d.unit ?? (d.format === 'pct' ? 'pct' : 'perGame'),
    format: d.format, decimals: d.decimals, better: d.better,
  }))
}
