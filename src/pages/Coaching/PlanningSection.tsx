import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { planCopyLastWeek, type CopyPlan } from '@/lib/planningCopyCore'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useTranslation } from 'react-i18next'
import { useRealtimeRefresh, useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarCheck, CalendarClock, Check, ChevronLeft, ChevronRight, Copy, Download, HelpCircle, Link2, Loader2, Pencil, Plus, RotateCw, Send, Trash2, Users, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import { isLegacyStaff } from '@/lib/permissions'
import { canEditPlanning, pendingRequests, requestBlocks, type EventRequestV2 } from '@/lib/planningStaffView'
import { isMatchKind } from '@/lib/matchEvent'
import { MatchInspector } from '@/components/Planning/MatchInspector'
import { eventsToICS, type AvailabilityException, type AvailabilityRule, type CalendarEvent, type CalendarSubscription, type CommonFreeWindow, type EventResponseStatus } from '@/lib/calendar'
import { findCommonAvailability } from '@/lib/calendarCore'
import type { ScrimSummary } from '@/lib/scrims'
import { WeekGrid, GRID_MODES, type GridMode, type HourRange } from '@/components/Planning/WeekGrid'
import { readGridMode } from '@/lib/planningWindow'
import {
  KIND_STYLE, kindTint, attendanceOf, availableAnyTime, canRespond, dayAvailability, localDateKey, myTasksByDay, planningPlayers, planningStaffIds, planningStarterIds, presenceOf, windowLabel, type Presence,
} from '@/lib/planningView'
import type { CalendarEventKind } from '@/lib/calendar'
import { cn } from '@/lib/utils'
import { EventPopup, SESSION_KINDS } from '@/components/Planning/EventPopup'
import { RequestsColumn } from '@/components/Planning/RequestsColumn'
import type { Stage } from '@/lib/bracketCore'
import type { Tournament } from '@/lib/tournaments'
import { canManageTournaments } from '@/lib/tournamentView'
import { useTournaments } from '@/components/Tournaments/useTournaments'
import { TournamentBanner } from '@/components/Tournaments/TournamentPanel'
import { TournamentWindow } from '@/components/Tournaments/TournamentWindow'
import { ResultQuestionDialog } from '@/components/Tournaments/ResultQuestionDialog'
import { TournamentSetupDialog } from '@/components/Tournaments/TournamentSetupDialog'
import { MyAvailabilityDialog } from '@/components/Planning/MyAvailabilityDialog'
import { PlanningTasksDialog } from '@/components/Planning/PlanningTasksDialog'
import type { Task } from '@/lib/teamOps'
import { hmToMin } from '@/components/Planning/TimeSelect'
import type { NameOf } from '@/hooks/useCollab'
import { playsInGroup } from '@/lib/permissions'
import { WellbeingPlanningBanner } from '@/components/Wellbeing/WellbeingPlanningBanner'
import { greyedEventIds } from '@/lib/wellbeingCore'
import type { WellbeingEventAlert } from '@/lib/wellbeing'

interface PlanningWeek {
  events: CalendarEvent[]
  scrims: ScrimSummary[]
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  rosterStarterIds: string[]
  roster: Array<{ userId: string; displayName: string; role: string }>
}
const EMPTY_WEEK: PlanningWeek = { events: [], scrims: [], rules: [], exceptions: [], rosterStarterIds: [], roster: [] }
import { useCachedResource } from '@/hooks/useCachedResource'
import { PhoneDayList } from '@/components/Planning/PhoneDayList'
import { groupKey, invalidateGroupCalendar, invalidateGroupTasks } from '@/lib/groupQueries'
import { laneLabel } from '@/lib/laneLabel'

function startOfWeek(d: Date): Date {
  const out = new Date(d)
  const day = out.getDay()
  const diff = (day === 0 ? -6 : 1) - day // Monday-based week
  out.setDate(out.getDate() + diff)
  out.setHours(0, 0, 0, 0)
  return out
}
// Local calendar day (see localDateKey): the week is shown in the viewer's timezone.
const toDateKey = localDateKey
/** ISO-8601 week number (weeks start Monday; week 1 holds Jan 4th). */
function isoWeek(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}
// 05/12: a new key, so every device opens on « Globale » once (the new default), then keeps its own choice.
const MODE_KEY = 'ascend_planning_mode_v2'
const toTimeKey = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`

interface Props { groups: Group[]; myUserId: string; nameOf: NameOf }

/** E4/Phase 1 (docs/PLAN_GESTION_EQUIPE.md §9): Google-Calendar-style week
 *  grid — click/drag to create events, a per-day rail to click/drag your own
 *  availability, event requests for non-editors. */
export function PlanningSection({ groups, myUserId, nameOf }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const groupId = groups[0]?.id ?? null
  const group = groups.find((g) => g.id === groupId)
  // The captain has the manager's hand on the planning (permissions.ts); Lot 25: not the assistant coach, who requests.
  const canEdit = !!group && canEditPlanning(group, myUserId)

  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))
  const weekEnd = useMemo(() => { const d = new Date(weekStart); d.setDate(d.getDate() + 7); return d }, [weekStart])
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return d }), [weekStart])

  // Perf gain 3: the week through the shared cache, one entry per group and week; coming back shows it at once and
  // refreshes behind. A change here (or a Realtime `calendar` event) invalidates the group's calendar everywhere.
  const weekQ = useCachedResource<PlanningWeek>(groupId ? groupKey(groupId, `calendar:planning:${toDateKey(weekStart)}`) : null, async () => {
    const gid = groupId!
    const [ev, sc, r, ex, shared, groupRoster] = await Promise.all([
      // The Sunday evening runs until Monday 06:00 (« Soirée » view, 02/12).
      window.api.calendarListEvents(gid, weekStart.toISOString(), new Date(weekEnd.getTime() + 6 * 3600_000).toISOString()),
      window.api.scrimsListForGroup(gid).catch(() => []),
      window.api.availabilityListRules(gid),
      window.api.availabilityListExceptions(gid, toDateKey(weekStart), toDateKey(weekEnd)),
      window.api.teamGetShared(gid).catch(() => ({ roster: [] as { userId: string | null; status: string; displayName: string; role: string }[] })),
      // 03/12: the starters come from the group's roles (the Lobby), the one source (planningStarterIds).
      (window.api.groupRosterList ?? window.api.rosterList)(gid).catch(() => null),
    ])
    return {
      events: ev,
      // Only standalone scrims not yet linked to a calendar event — linked ones already render as their own event block.
      scrims: sc.filter((s) => !ev.some((e) => e.linkedScrimId === s.id)),
      rules: r,
      exceptions: ex,
      rosterStarterIds: planningStarterIds(groupRoster, shared.roster),
      roster: shared.roster.filter((m) => m.userId).map((m) => ({ userId: m.userId as string, displayName: m.displayName, role: m.role })),
    }
  })
  const week = weekQ.data ?? (weekQ.failed ? EMPTY_WEEK : null)
  // 03/12: an event dragged in the grid shows at its new place at once; the override goes when the week reloads, or
  // is dropped (the card goes back) when the save fails.
  const [movedEvents, setMovedEvents] = useState<Record<string, { startsAt: string; endsAt: string }>>({})
  const events: CalendarEvent[] | null = useMemo(() => {
    const list = week?.events ?? null
    if (!list || Object.keys(movedEvents).length === 0) return list
    return list.map((e) => (movedEvents[e.id] ? { ...e, ...movedEvents[e.id] } : e))
  }, [week, movedEvents])
  const scrims = week?.scrims ?? EMPTY_WEEK.scrims
  const rules = week?.rules ?? EMPTY_WEEK.rules
  const exceptions = week?.exceptions ?? EMPTY_WEEK.exceptions
  const rosterStarterIds = week?.rosterStarterIds ?? EMPTY_WEEK.rosterStarterIds
  const roster = week?.roster ?? EMPTY_WEEK.roster
  // 07/12 (Bien-être : alertes sur le planning): the events a player may miss (a 0 declared in the 48 h before) are
  // greyed with a warning. The alerts hold no health data; the staff reads the group's, a player only theirs.
  const alertsQ = useCachedResource<WellbeingEventAlert[]>(groupId && window.api.wellbeingEventAlerts ? groupKey(groupId, 'wellbeing-alerts') : null,
    () => window.api.wellbeingEventAlerts!(groupId!).catch(() => []))
  useRealtimeRefresh(['notifications'], alertsQ.load, 5 * 60_000, { enabled: !!groupId, immediate: false })
  const wellbeingAlerts = useMemo(() => alertsQ.data ?? [], [alertsQ.data])
  // 10/12/2026: my tasks due this week, a chip in each day's header (only mine, never the others', staff included).
  // The group's task list is cached per group and shared with Mon espace / Tâches.
  const tasksQ = useCachedResource<Task[]>(groupId ? groupKey(groupId, 'tasks') : null, () => window.api.tasksList(groupId!))
  const tasksByDay = useMemo(() => myTasksByDay(tasksQ.data, myUserId, days.map(toDateKey)), [tasksQ.data, myUserId, days])
  const [tasksDay, setTasksDay] = useState<Date | null>(null)
  const toggleTask = async (task: Task) => {
    const status = task.status === 'done' ? 'open' : 'done'
    tasksQ.set((list) => (list ?? []).map((x) => (x.id === task.id ? { ...x, status } : x)))
    try { await window.api.tasksSetStatus(task.id, status); if (groupId) invalidateGroupTasks(groupId) } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
      void tasksQ.load()
    }
  }
  // The team roster's name first (the Lobby's), else the member's.
  const playerName = useCallback((id: string) => roster.find((m) => m.userId === id)?.displayName || nameOf(id).split('#')[0], [roster, nameOf])
  const atRisk = useMemo(() => {
    const greyed = greyedEventIds(wellbeingAlerts)
    const out = new Map<string, string>()
    for (const a of wellbeingAlerts) {
      if (!greyed.has(a.eventId)) continue
      const label = a.outcome === 'sub_needed'
        ? t('wellbeingAlerts.grid.subNeeded', { name: playerName(a.userId) })
        : t('wellbeingAlerts.grid.atRisk', { name: playerName(a.userId) })
      out.set(a.eventId, out.has(a.eventId) ? `${out.get(a.eventId)} · ${label}` : label)
    }
    return out
  }, [wellbeingAlerts, playerName, t])
  // § 17: « Préparation prête » on the cards, one request for the week's events.
  const [prepReady, setPrepReady] = useState<Set<string>>(new Set())
  const eventIds = (events ?? []).map((e) => e.id).join(',')
  useEffect(() => {
    if (!eventIds || !window.api.sessionPrepReadyForEvents) { setPrepReady(new Set()); return }
    let alive = true
    window.api.sessionPrepReadyForEvents(eventIds.split(','))
      .then((ids) => { if (alive) setPrepReady(new Set(ids)) })
      .catch(() => { if (alive) setPrepReady(new Set()) })
    return () => { alive = false }
  }, [eventIds])
  const [creatingRange, setCreatingRange] = useState<HourRange | null>(null)
  // #36 keyboard paths: "+ New event" and "My availability".
  const [newSlot, setNewSlot] = useState<{ day: Date; startMin: number; endMin: number } | null>(null)
  const [myAvailOpen, setMyAvailOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null)
  // Lot 25: « Demander un événement » (the same form, request mode), the staff's « Demandes » column and « Placer la demande ».
  const [asking, setAsking] = useState(false)
  const [placing, setPlacing] = useState<EventRequestV2 | null>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const [showRequests, setShowRequests] = useState(false)
  // Lot 26: tournaments (maquettes 52-tournoi-*): the column, the tournament's window, the result question, the dialogs.
  const { bundle: tournaments } = useTournaments(groupId)
  const manageTournaments = !!group && canManageTournaments(group)
  const [tournamentPreset, setTournamentPreset] = useState<{ tournamentId: string; stage: Stage | null } | null>(null)
  const [windowTid, setWindowTid] = useState<string | null>(null)
  const [resultMatchId, setResultMatchId] = useState<string | null>(searchParams.get('tournamentResult'))
  // Tournois v2: the one setup dialog, new (tournamentId null) or editing.
  const [setup, setSetup] = useState<{ tournamentId: string | null } | null>(null)
  const [tourEvents, setTourEvents] = useState<Map<string, { startsAt: string; endsAt: string }>>(new Map())
  const weekEventMap = useMemo(() => new Map((events ?? []).map((e) => [e.id, { startsAt: e.startsAt, endsAt: e.endsAt }])), [events])
  const tournamentMatchOf = (eventId: string | null | undefined) => (eventId && tournaments ? tournaments.matches.find((m) => m.calendarEventId === eventId) ?? null : null)
  // The tournament's own slots (its dates may cover other weeks), for « Notre parcours ».
  useEffect(() => {
    const tour = tournaments?.tournaments.find((x) => x.id === windowTid)
    if (!tour || !groupId) return
    let alive = true
    const end = new Date(`${tour.endsOn}T23:59:59`)
    window.api.calendarListEvents(groupId, new Date(`${tour.startsOn}T00:00:00`).toISOString(), end.toISOString())
      .then((list) => { if (alive) setTourEvents(new Map(list.map((e) => [e.id, { startsAt: e.startsAt, endsAt: e.endsAt }]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [windowTid, tournaments, groupId])
  const [focusRequest, setFocusRequest] = useState<string | null>(null)
  const [requests, setRequests] = useState<EventRequestV2[]>([])
  const loadRequests = useCallback(() => {
    if (!groupId) { setRequests([]); return }
    window.api.calendarListRequests(groupId).then(setRequests).catch(() => setRequests([]))
  }, [groupId])
  useEffect(() => { loadRequests() }, [loadRequests])
  useSharedDataRefresh(['calendar'], loadRequests, { groupId, enabled: !!groupId })
  // The requester sees theirs, the staff all of them (RLS returns what each may read).
  const pending = useMemo(() => pendingRequests(canEdit ? requests : requests.filter((r) => r.requestedBy === myUserId)), [requests, canEdit, myUserId])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // #49: ?event=<id> (the old /scrims?scrim= links) opens that slot: its week, its panel.
  const eventParam = searchParams.get('event')
  useEffect(() => {
    if (!eventParam) return
    let alive = true
    window.api.calendarGetEvent(eventParam).then((ev) => {
      if (!alive || !ev) return
      setWeekStart(startOfWeek(new Date(ev.startsAt)))
      setSelectedId(ev.id)
    }).catch(() => {}).finally(() => {
      if (alive) setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('event'); return n }, { replace: true })
    })
    return () => { alive = false }
  }, [eventParam, setSearchParams])
  // « Soirée » (18h–6h) by default; the old stored « esport » / « day » map to « Soirée » / « Journée » (02/12).
  const [mode, setModeState] = useState<GridMode>(() => { try { return readGridMode(localStorage.getItem(MODE_KEY)) } catch { return 'global' } })
  const setMode = (m: GridMode) => { setModeState(m); try { localStorage.setItem(MODE_KEY, m) } catch { /* per-device preference */ } }
  // 03/12 (no page scroll at 1024 × 768): under 1280 px the week and the side panels (windows, players) are two tabs.
  const [narrowView, setNarrowView] = useState<'week' | 'side'>('week')
  // Refonte Management + Planning (05/12): the side panel is one fixed-height panel with two tabs, « Dispos » (the
  // players' week and the common windows) and « Détail » (the selected event); a click on an event shows its detail.
  const [sideTab, setSideTab] = useState<'week' | 'detail'>('week')
  useEffect(() => { setSideTab(selectedId ? 'detail' : 'week') }, [selectedId])
  // Final check 10/12 (F4): next week's events for the « Détail » tab (read only while that tab shows its overview).
  const nextWeekEnd = useMemo(() => { const d = new Date(weekEnd); d.setDate(d.getDate() + 7); return d }, [weekEnd])
  const nextWeekQ = useCachedResource<CalendarEvent[]>(groupId && sideTab === 'detail' && !selectedId ? groupKey(groupId, `calendar:next:${toDateKey(weekEnd)}`) : null,
    () => window.api.calendarListEvents(groupId!, weekEnd.toISOString(), nextWeekEnd.toISOString()))

  // A failed read: the toast it always had (the week shows empty).
  const weekError = weekQ.failed ? weekQ.error : null
  useEffect(() => { if (weekError) toast({ title: t(collabErrorKey(weekError)), variant: 'destructive' }) }, [weekError]) // eslint-disable-line react-hooks/exhaustive-deps
  const reloadWeek = weekQ.load
  const load = useCallback(async () => {
    if (!groupId) return
    invalidateGroupCalendar(groupId)
    await reloadWeek()
  }, [groupId, reloadWeek])

  // 03/12: drag-and-drop in the grid. Saved by the event popup's own update (same right, same call): the event's fields
  // as they are, with the new start and end; the attendees are left as they are (no attendeeUserIds).
  const moveEvent = async (e: CalendarEvent, to: { startsAt: string; endsAt: string }) => {
    if (!groupId) return
    setMovedEvents((m) => ({ ...m, [e.id]: to }))
    const drop = () => setMovedEvents((m) => { const { [e.id]: _gone, ...rest } = m; return rest })
    try {
      await window.api.calendarUpdateEvent(e.id, {
        kind: e.kind, title: e.title, startsAt: to.startsAt, endsAt: to.endsAt, notes: e.notes,
        linkedScrimId: e.linkedScrimId, attendeeScope: e.attendeeScope,
      })
      await load()
      drop()
    } catch (err) {
      drop()
      toast({ title: t('planning.move.failed'), description: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  // « Reprendre la semaine dernière » (DECISIONS 03/12): last week's events recreated in the week shown, as blank cards
  // (lib/planningCopyCore). Reads both weeks fresh, asks with the count, then creates them one by one.
  const [copyPlan, setCopyPlan] = useState<CopyPlan | null>(null)
  const [copying, setCopying] = useState(false)
  const prepareCopy = async () => {
    if (!groupId) return
    setCopying(true)
    try {
      const prev = new Date(weekStart)
      prev.setDate(prev.getDate() - 7)
      const [last, current] = await Promise.all([
        window.api.calendarListEvents(groupId, prev.toISOString(), weekStart.toISOString()),
        window.api.calendarListEvents(groupId, weekStart.toISOString(), weekEnd.toISOString()),
      ])
      const plan = planCopyLastWeek(last, current, weekStart)
      if (plan.toCreate.length === 0) toast({ title: plan.skipped > 0 ? t('planning.copyWeek.allThere') : t('planning.copyWeek.nothing') })
      else setCopyPlan(plan)
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally { setCopying(false) }
  }
  const runCopy = async (plan: CopyPlan) => {
    if (!groupId) return
    setCopying(true)
    let made = 0
    try {
      for (const input of plan.toCreate) { await window.api.calendarCreateEvent(groupId, input); made++ }
      toast({ title: t('planning.copyWeek.done', { count: made }), variant: 'gold' })
    } catch (err) {
      toast({ title: t('planning.copyWeek.partial', { done: made, total: plan.toCreate.length }), description: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setCopying(false)
      await load()
    }
  }
  // Realtime: an event or an answer of this group reloads the week while the Planning stays open (it used to reload
  // only on opening); a 10 min backup poll while Realtime is not live.
  useRealtimeRefresh(['calendar'], load, 10 * 60_000, { enabled: !!groupId, groupId, immediate: false })

  // Management › Tournois « Planifier »: ?planTournament=<id>[&planStage=<json>] opens the pop-up on that tournament
  // (and stage), on today 20:00 – 21:00.
  const planParam = searchParams.get('planTournament')
  useEffect(() => {
    if (!planParam || !tournaments) return
    const tour = tournaments.tournaments.find((x) => x.id === planParam)
    let stage: Stage | null = null
    try { stage = JSON.parse(searchParams.get('planStage') ?? 'null') as Stage | null } catch { stage = null }
    setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('planTournament'); n.delete('planStage'); return n }, { replace: true })
    if (!tour) return
    setWindowTid(null)
    setTournamentPreset({ tournamentId: tour.id, stage: stage && typeof stage === 'object' && 'phase' in stage ? stage : null })
    setEditingEvent(null)
    setCreatingRange(null)
    setNewSlot({ day: new Date(), startMin: 20 * 60, endMin: 21 * 60 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per link
  }, [planParam, tournaments])

  if (groups.length === 0) return null

  // Starters of the published roster, or every player of the group when no
  // roster with linked accounts was published (planningView.planningPlayers).
  const followed = planningPlayers(rosterStarterIds, group?.members ?? [])
  const starterIds = followed.ids
  const respond = async (eventId: string, status: EventResponseStatus, note?: string | null) => {
    try {
      await window.api.calendarRespond(eventId, status, note ?? null)
      toast({ title: t(status === 'confirmed' ? 'planning.respond.youConfirmed' : 'planning.respond.youDeclined'), variant: 'gold' })
      load()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  const commonFree: CommonFreeWindow[] =starterIds.length > 0 ? findCommonAvailability(rules, exceptions, starterIds, toDateKey(weekStart)) : []
  const myExceptions = exceptions.filter((e) => e.userId === myUserId)
  const selected = (events ?? []).find((e) => e.id === selectedId) ?? null
  // The « Détail » tab with nothing selected lists the week's events (counter-audit 10/12).
  const weekEvents = (events ?? [])
    .filter((e) => { const s = new Date(e.startsAt).getTime(); return s >= weekStart.getTime() && s < weekEnd.getTime() })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  // Final check 10/12 (F4, « pas de vide »): the « Détail » tab with nothing selected also lists next week's events and
  // the week's common free slots still to come, so the panel uses the grid's height with real planning content.
  const nextWeekRows = (nextWeekQ.data ?? [])
    .filter((e) => { const s = new Date(e.startsAt).getTime(); return s >= weekEnd.getTime() && s < nextWeekEnd.getTime() })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5))
  const windows = commonFree.map((w) => {
    const busy = (events ?? []).find((e) => {
      if (toDateKey(new Date(e.startsAt)) !== w.date) return false
      const s = new Date(e.startsAt).getHours() * 60 + new Date(e.startsAt).getMinutes()
      const en = s + (Date.parse(e.endsAt) - Date.parse(e.startsAt)) / 60000
      return s < toMin(w.endTime) && en > toMin(w.startTime)
    })
    return { ...w, busy }
  })
  const nowMs = Date.now()
  const upcomingFree = windows.filter((w) => !w.busy && new Date(`${w.date}T${w.endTime === '00:00' ? '23:59' : w.endTime}:00`).getTime() > nowMs)
  const bookWindow = (w: CommonFreeWindow) => {
    const [y, m, d] = w.date.split('-').map(Number)
    const startHour = Math.ceil(toMin(w.startTime) / 60)
    const endHour = Math.min(Math.floor(toMin(w.endTime) / 60) || 24, startHour + 2)
    setEditingEvent(null)
    setCreatingRange({ day: new Date(y, m - 1, d), startHour, endHour: Math.max(endHour, startHour + 1) })
  }
  const deleteSelected = async () => {
    if (!selected) return
    try { await window.api.calendarDeleteEvent(selected.id); setSelectedId(null); load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }

  const selectAvailabilityRange = async (range: HourRange) => {
    try {
      // An availability is kept per date: a drag past midnight (« Soirée ») is two slots, the evening and the next morning.
      await window.api.availabilitySetException(groupId!, {
        date: toDateKey(range.day), available: true, startTime: toTimeKey(range.startHour), endTime: toTimeKey(Math.min(range.endHour, 24)),
      })
      if (range.endHour > 24) {
        const next = new Date(range.day.getFullYear(), range.day.getMonth(), range.day.getDate() + 1)
        await window.api.availabilitySetException(groupId!, { date: toDateKey(next), available: true, startTime: toTimeKey(0), endTime: toTimeKey(range.endHour - 24) })
      }
      load()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  /** "+ New event": the next common free slot of the shown week (≤ 1 h), else today 20:00–21:00. */
  const openRequest = () => { setAsking(true); openNewEvent() }
  // Lot 26: « Oui, le planifier » / « Planifier »: the pop-up on that tournament and stage.
  const planTournament = (tour: Tournament, stage: Stage | null = null) => { setWindowTid(null); setTournamentPreset({ tournamentId: tour.id, stage }); openNewEvent() }
  const teamName = group?.name ?? ''
  const resultMatch = resultMatchId && tournaments ? tournaments.matches.find((m) => m.id === resultMatchId) ?? null : null
  const openNewEvent = () => {
    const todayKey = toDateKey(new Date())
    const next = windows.find((w) => !w.busy && w.date >= todayKey)
    setEditingEvent(null)
    setCreatingRange(null)
    if (next) {
      const [y, m, d] = next.date.split('-').map(Number)
      const s = hmToMin(next.startTime)
      const e = hmToMin(next.endTime) || 1440
      setNewSlot({ day: new Date(y, m - 1, d), startMin: s, endMin: Math.min(e, s + 60) })
    } else {
      const inWeek = days.some((d) => toDateKey(d) === todayKey)
      setNewSlot({ day: inWeek ? new Date() : days[0], startMin: 20 * 60, endMin: 21 * 60 })
    }
  }

  const removeAvailabilityException = async (id: string) => {
    try { await window.api.availabilityDeleteException(id); load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }

  const downloadICS = async () => {
    if (!groupId) return
    try {
      const from = new Date()
      const to = new Date(); to.setDate(to.getDate() + 60)
      const [upcoming, upcomingScrims] = await Promise.all([
        window.api.calendarListEvents(groupId, from.toISOString(), to.toISOString()),
        window.api.scrimsListForGroup(groupId).catch(() => []),
      ])
      const scrimEvents: CalendarEvent[] = upcomingScrims
        .filter((s) => !upcoming.some((e) => e.linkedScrimId === s.id))
        .filter((s) => new Date(s.scheduledAt) >= from && new Date(s.scheduledAt) < to)
        .map((s) => ({
          id: s.id, groupId: groupId!, kind: 'other', title: s.opponent ? `${s.title} vs ${s.opponent}` : s.title,
          startsAt: s.scheduledAt, endsAt: new Date(new Date(s.scheduledAt).getTime() + s.durationMin * 60000).toISOString(),
          notes: null, linkedScrimId: s.id, attendeeScope: 'whole_team', attendeeUserIds: [],
          createdBy: '', createdAt: s.scheduledAt, updatedAt: s.scheduledAt,
        }))
      const ics = eventsToICS([...upcoming, ...scrimEvents], group?.name ?? 'Ascend')
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${(group?.name ?? 'ascend').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4 max-xl:space-y-3">
      {/* Page header */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        {/* Layout audit 02/12: title, windows and hint on one line (the hint as the line's tooltip), actions on the right. */}
        <div className="flex min-w-0 items-baseline gap-3" title={t('planning.hint')}>
          {/* Refonte v2 (V3, lot 4): a section title in normal case, the windows as a coloured word; the grid's hint only
              where the grid is (768 px and up). */}
          {/* 06/12: the Planning is its own page, its title is the page's; « Publier une annonce » is gone (user). */}
          <h2 className="sr-only">{t('planning.heading')}</h2>
          <p className="truncate text-[13px] font-medium text-ink">
            {starterIds.length > 0 && <span className="text-win">{t('planning.windowsBadge', { count: commonFree.length })}</span>}
            <span className="hidden 2xl:inline">{starterIds.length > 0 ? ' · ' : ''}{t('planning.hint')}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          {!canEdit && groupId && (
            <Button size="sm" variant="outline" onClick={openRequest} title={t('planning.requests.button')}>
              <Send className="mr-1 h-3.5 w-3.5 max-xl:mr-0" aria-hidden /><span className="max-xl:sr-only">{t('planning.requests.button')}</span>
            </Button>
          )}
          {groupId && (
            <Button size="sm" variant="outline" onClick={() => setMyAvailOpen(true)} title={t('planning.myAvailability.button')}>
              <CalendarCheck className="mr-1 h-3.5 w-3.5 max-xl:mr-0" aria-hidden /><span className="max-xl:sr-only">{t('planning.myAvailability.button')}</span>
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={downloadICS}>
            <Download className="mr-1 h-3.5 w-3.5 max-xl:mr-0" aria-hidden /><span className="max-xl:sr-only">{t('planning.exportIcs', { defaultValue: 'Export .ics' })}</span>
          </Button>
          {canEdit && groupId && (pending.length > 0 || showRequests) && (
            <Button size="sm" variant="outline" aria-pressed={showRequests} onClick={() => { setShowRequests((v) => !v); setFocusRequest(null); setNarrowView('side') }}
              className={cn(showRequests && 'border-brand text-brand')}>
              {t('planning.requests.column')}<span className="ml-1.5 rounded-full bg-brand px-1.5 text-[11px] font-bold tabular-nums text-ground">{pending.length}</span>
            </Button>
          )}
          {canEdit && groupId && (
            <Button size="sm" onClick={openNewEvent}>
              <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />{t('planning.newEvent')}
            </Button>
          )}
          {canEdit && groupId && <LiveSyncButton groupId={groupId} />}
        </div>
      </div>

      <div role="tablist" aria-label={t('planning.tabs.label')} className="flex gap-1 border-b border-rule xl:hidden">
        {(['week', 'side'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={narrowView === v} onClick={() => setNarrowView(v)}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              narrowView === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {v === 'week' ? t('planning.tabs.week') : t('planning.tabs.side')}
          </button>
        ))}
      </div>

      {/* 07/12 (user: « laisse le planning comme il est »): the week's controls stay one row, in the same order and sizes —
          the row spans the page (above the grid and the side panel) since the « ? » legend no longer fit the grid's width. */}
      <div className={cn('space-y-3', narrowView === 'side' && 'max-xl:hidden')}>
          {/* Lot 26 → 05/12: the week's tournament reminder and the results to give, only when there is one. */}
          {tournaments && group && (
            <TournamentBanner group={group} bundle={tournaments} events={weekEventMap} canManage={manageTournaments}
              onPlan={(tour) => planTournament(tour)} onAnswer={setResultMatchId} />
          )}
          {groupId && events && (
            <WellbeingPlanningBanner groupId={groupId} alerts={wellbeingAlerts} events={events} nameOf={playerName}
              onOpenEvent={(id) => setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('event', id); return n }, { replace: true })}
              onChanged={() => { void alertsQ.load() }} />
          )}
          <WeekHeader
            weekStart={weekStart}
            lastDay={days[6]}
            locale={i18n.language}
            onShift={(delta) => { setSelectedId(null); setWeekStart((w) => { const d = new Date(w); d.setDate(d.getDate() + 7 * delta); return d }) }}
            todayFree={starterIds.length ? availableAnyTime(rules, exceptions, starterIds, toDateKey(new Date())) : null}
            starters={starterIds.length}
            mode={mode}
            onMode={setMode}
            onCopyLastWeek={canEdit && groupId ? () => { void prepareCopy() } : undefined}
            copying={copying}
            legend={<LegendPopover />}
          />
          <ConfirmDialog
            open={copyPlan !== null}
            onOpenChange={(o) => { if (!o) setCopyPlan(null) }}
            title={t('planning.copyWeek.title', { count: copyPlan?.toCreate.length ?? 0 })}
            description={copyPlan && copyPlan.skipped > 0
              ? `${t('planning.copyWeek.desc')} ${t('planning.copyWeek.skipped', { count: copyPlan.skipped })}`
              : t('planning.copyWeek.desc')}
            confirmLabel={t('planning.copyWeek.confirm')}
            destructive={false}
            onConfirm={() => { const p = copyPlan; setCopyPlan(null); if (p) void runCopy(p) }}
          />
      </div>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
        {/* 07/12 (user: « c'est pas aligné »): no space-y here — the phone list (hidden from 768 px) came first, so the
            grid got a 12 px top margin and sat lower than the side panel. */}
        <div className={cn('min-w-0 xl:col-span-9', narrowView === 'side' && 'max-xl:hidden')}>

          {events === null ? (
            <Loader2 className="h-5 w-5 animate-spin text-ink-low" />
          ) : (
            <>
            {/* Refonte v2 lot 4 (A-5 / S-4): a list per day on a phone, the week grid from 768 px. */}
            <PhoneDayList className="md:hidden" days={days} events={events} selectedId={selectedId}
              onSelect={(e) => setSelectedId((cur) => (cur === e.id ? null : e.id))} onAdd={canEdit && groupId ? openNewEvent : undefined} />
            <div className="hidden md:block">
            <WeekGrid
              days={days}
              mode={mode}
              events={events}
              scrims={scrims}
              rules={rules}
              exceptions={exceptions}
              starterIds={starterIds}
              commonFree={commonFree}
              myAvailabilityExceptions={myExceptions}
              canEditCalendar={canEdit}
              prepReady={prepReady}
              atRisk={atRisk}
              tasksByDay={tasksByDay}
              onTasksClick={setTasksDay}
              onSelectEventRange={setCreatingRange}
              onSelectAvailabilityRange={selectAvailabilityRange}
              onRemoveAvailabilityException={removeAvailabilityException}
              onEventClick={(e) => setSelectedId((cur) => (cur === e.id ? null : e.id))}
              onEventMove={canEdit && groupId ? (e, to) => { void moveEvent(e, to) } : undefined}
              selectedEventId={selectedId}
              requests={requestBlocks(pending, (id) => nameOf(id).split('#')[0], canEdit ? t('planning.requests.toConfirm') : t('planning.requests.waiting'))}
              onRequestClick={canEdit ? (id) => { setShowRequests(true); setFocusRequest(id); setNarrowView('side') } : undefined}
            />
            </div>
            </>
          )}
        </div>

        {/* Refonte Management + Planning (05/12, « la colonne de droite ne doit plus défiler »): two tabs, nothing scrolls
            inside: the common windows show what fits. 07/12 (user: « gros gap vide »): the panel takes its content's height,
            at most the week's (absolute in a stretched cell), so no empty box under « Créneaux communs ». */}
        <div className={cn('relative xl:col-span-3 xl:self-stretch', narrowView === 'week' && 'max-xl:hidden')}>
        <aside className="panel-surface flex flex-col overflow-hidden rounded-xl border border-rule max-xl:relative max-xl:h-[calc(100vh-20rem)] max-xl:min-h-[420px] xl:absolute xl:inset-x-0 xl:top-0 xl:max-h-full" data-testid="planning-side">
          {showRequests && canEdit && groupId ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <RequestsColumn groupId={groupId} requests={pending} events={events ?? []} rules={rules} exceptions={exceptions} starterIds={starterIds}
                nameOf={nameOf} focusId={focusRequest} onPlace={(r) => setPlacing(r)} onChanged={() => { loadRequests(); load() }}
                onClose={() => { setShowRequests(false); setFocusRequest(null) }} />
            </div>
          ) : (<>
          <div role="tablist" aria-label={t('planning.side.label')} className="flex shrink-0 border-b border-rule">
            {(['week', 'detail'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={sideTab === v} onClick={() => setSideTab(v)}
                className={cn('-mb-px flex h-10 flex-1 items-center justify-center gap-1.5 border-b-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  sideTab === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                {v === 'week' ? <Users className="h-3.5 w-3.5" aria-hidden /> : <CalendarClock className="h-3.5 w-3.5" aria-hidden />}
                {t(`planning.side.${v}`)}
                {v === 'detail' && selected && <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />}
              </button>
            ))}
          </div>
          {sideTab === 'week' ? (
            // Audit 10/12 (1024, « Créneaux & joueurs »: 1 window then « +4 autres » under the players with the staff rows):
            // below 1280 px the panel has the page's width, so the players and the windows stand side by side.
            <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 max-xl:grid max-xl:grid-cols-2 max-xl:grid-rows-[minmax(0,1fr)] max-xl:gap-5" role="tabpanel" data-testid="planning-side-week">
              <PlayersAvailability
                bare
                ids={starterIds}
                staffIds={planningStaffIds(group?.members ?? [], starterIds)}
                fromRoster={followed.fromRoster}
                days={days}
                rules={rules}
                exceptions={exceptions}
                nameOf={(id) => roster.find((r) => r.userId === id)?.displayName || nameOf(id)}
              />
              {/* 07/12: from 1280 px the panel takes its content's height, so the windows list does too (all of it shows). */}
              <section className="flex min-h-0 flex-1 flex-col border-t border-rule pt-3 max-xl:border-l max-xl:border-t-0 max-xl:pl-5 max-xl:pt-0 xl:flex-none">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
                  <h3 className="flex min-w-0 items-center gap-1.5 whitespace-nowrap font-condensed text-base font-extrabold text-ink-hi">
                    <CalendarCheck className="h-4 w-4 shrink-0 text-win" />{t('planning.windows.title')}
                  </h3>
                  {starterIds.length > 0 && <span className="shrink-0 tabular-nums text-xs text-win">{t('planning.windows.starters', { n: starterIds.length })}</span>}
                </div>
                {starterIds.length === 0 ? (
                  <p className="text-xs text-ink-low">{t('planning.noStarters', { defaultValue: 'No starters with a linked account in the published roster yet.' })}</p>
                ) : windows.length === 0 ? (
                  <p className="text-xs text-ink-low">{t('planning.noCommonSlot', { defaultValue: 'No common free slot this week.' })}</p>
                ) : (
                  <FitList count={windows.length} rowHeight={WINDOW_ROW} roomyHeight={WINDOW_ROW_ROOMY} more={(n) => t('planning.windows.more', { count: n })}>
                    {(i, roomy, height) => {
                      const w = windows[i]
                      return (
                        <li key={i} className={cn('flex shrink-0 items-center gap-2 rounded-md border px-2.5', w.busy ? 'border-rule bg-ground/30' : 'border-win/35 bg-win/[0.07]')} style={{ height }}
                          title={w.busy ? t('planning.windows.busy', { title: w.busy.title }) : t('planning.windows.free')}>
                          <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', w.busy ? 'bg-grave' : 'bg-win')} aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate tabular-nums text-xs font-bold text-ink-hi">
                              {new Date(`${w.date}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })} · {w.startTime}–{w.endTime}
                              {w.busy && !roomy && <span className="ml-1.5 font-normal text-grave">{w.busy.title}</span>}
                            </span>
                            {roomy && <span className={cn('block truncate text-xs', w.busy ? 'text-grave' : 'text-win')}>{w.busy ? t('planning.windows.busy', { title: w.busy.title }) : t('planning.windows.free')}</span>}
                          </span>
                          {!w.busy && canEdit && (
                            <button onClick={() => bookWindow(w)} className="flex shrink-0 items-center gap-0.5 rounded border border-brand/50 px-1.5 py-0.5 tabular-nums text-xs font-bold text-brand hover:bg-brand/15">
                              <Plus className="h-3 w-3" />{t('planning.windows.book')}
                            </button>
                          )}
                        </li>
                      )
                    }}
                  </FitList>
                )}
              </section>
            </div>
          ) : (
            <div className="relative min-h-0 flex-1 space-y-3 overflow-y-auto p-3" role="tabpanel" data-testid="planning-side-detail">
              {/* Lot 26: a « Tournoi » slot opens its tournament's window (« Notre parcours »). */}
              {selected && tournamentMatchOf(selected.id) && (
                <Button size="sm" variant="outline" className="w-full border-brand/60 text-brand" onClick={() => setWindowTid(tournamentMatchOf(selected.id)!.tournamentId)}>
                  {t('tournament.panel.openPath')}
                </Button>
              )}
              {!selected ? (
                // Counter-audit 10/12 (empty state then ~400-570 px of nothing): the week's events, a click opens one.
                <>
                  <p className="flex items-start gap-2 text-xs text-ink-low">
                    <CalendarClock className="mt-px h-4 w-4 shrink-0" aria-hidden />{t('planning.inspector.empty')}
                  </p>
                  <section className="border-t border-rule pt-3">
                    <h3 className="mb-2 font-condensed text-base font-extrabold text-ink-hi">{t('planning.inspector.weekTitle')}</h3>
                    {weekEvents.length === 0 ? (
                      <p className="text-xs text-ink-low">{t('planning.inspector.weekNone')}</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {weekEvents.map((ev) => {
                          // Who comes (said so, or free without answering), out of the attendees: the grid card's count.
                          const att = ev.attendeeUserIds.length > 0 ? attendanceOf(ev, rules, exceptions) : null
                          const past = Date.parse(ev.endsAt) < Date.now()
                          return (
                            <li key={ev.id}>
                              <button type="button" onClick={() => setSelectedId(ev.id)}
                                className={cn('flex w-full items-center gap-2.5 rounded-md border border-rule px-2.5 py-1.5 text-left hover:border-rule-strong hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', past && 'opacity-60')}>
                                <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: (KIND_STYLE[ev.kind] ?? KIND_STYLE.other).accent }} aria-hidden />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-semibold text-ink-hi">{ev.title}</span>
                                  <span className="block truncate tabular-nums text-xs text-ink-low">
                                    {new Date(ev.startsAt).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })} · {new Date(ev.startsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })} · {t(`planning.tag.${(KIND_STYLE[ev.kind] ?? KIND_STYLE.other).tagKey}`, { defaultValue: ev.kind })}
                                  </span>
                                </span>
                                {att && (
                                  <span className={cn('shrink-0 rounded-full border px-1.5 py-0.5 tabular-nums text-[11px] font-semibold',
                                    att.present >= att.total ? 'border-win/50 text-win' : att.declined > 0 ? 'border-grave/50 text-grave' : 'border-rule text-ink')}
                                    title={t('planning.inspector.attendance', { present: att.present, total: att.total })}>
                                    {att.present}/{att.total}
                                  </span>
                                )}
                              </button>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </section>
                  {/* Final check 10/12 (F4): the week's common free slots still to come, bookable from here too. */}
                  {starterIds.length > 0 && (
                    <section className="border-t border-rule pt-3">
                      <h3 className="mb-2 flex items-center gap-1.5 font-condensed text-base font-extrabold text-ink-hi">
                        <CalendarCheck className="h-4 w-4 shrink-0 text-win" aria-hidden />{t('planning.inspector.freeTitle')}
                      </h3>
                      {upcomingFree.length === 0 ? (
                        <p className="text-xs text-ink-low">{t('planning.inspector.freeNone')}</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {upcomingFree.map((w, i) => (
                            <li key={i} className="flex items-center gap-2 rounded-md border border-win/35 bg-win/[0.07] px-2.5 py-1.5">
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-win" aria-hidden />
                              <span className="min-w-0 flex-1 truncate tabular-nums text-xs font-bold text-ink-hi">
                                {new Date(`${w.date}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })} · {w.startTime}–{w.endTime}
                              </span>
                              {canEdit && (
                                <button type="button" onClick={() => bookWindow(w)} className="flex shrink-0 items-center gap-0.5 rounded border border-brand/50 px-1.5 py-0.5 tabular-nums text-xs font-bold text-brand hover:bg-brand/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                                  <Plus className="h-3 w-3" aria-hidden />{t('planning.windows.book')}
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}
                  <section className="border-t border-rule pt-3">
                    <h3 className="mb-2 font-condensed text-base font-extrabold text-ink-hi">{t('planning.inspector.nextWeekTitle')}</h3>
                    {nextWeekQ.data === undefined && nextWeekQ.loading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-ink-low" aria-hidden />
                    ) : nextWeekRows.length === 0 ? (
                      <p className="text-xs text-ink-low">{t('planning.inspector.nextWeekNone')}</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {nextWeekRows.map((ev) => (
                          <li key={ev.id}>
                            {/* A click opens that week with the event's detail (the ?event= path). */}
                            <button type="button" onClick={() => { setWeekStart(startOfWeek(new Date(ev.startsAt))); setSelectedId(ev.id) }}
                              className="flex w-full items-center gap-2.5 rounded-md border border-rule px-2.5 py-1.5 text-left hover:border-rule-strong hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                            <span className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: (KIND_STYLE[ev.kind] ?? KIND_STYLE.other).accent }} aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-ink-hi">{ev.title}</span>
                              <span className="block truncate tabular-nums text-xs text-ink-low">
                                {new Date(ev.startsAt).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })} · {new Date(ev.startsAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })} · {t(`planning.tag.${(KIND_STYLE[ev.kind] ?? KIND_STYLE.other).tagKey}`, { defaultValue: ev.kind })}
                              </span>
                            </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </>
              ) : isMatchKind(selected.kind) && selected.match && window.api.calendarGetMatchEvent && groupId ? (
                // #49: a Scrim / Officiel slot with its match detail — the 8-block panel.
                <MatchInspector
                  event={selected}
                  groupId={groupId}
                  roster={roster}
                  myUserId={myUserId}
                  nameOf={nameOf}
                  canEditSlot={canEdit}
                  canEditPrep={canEdit || (!!group && isLegacyStaff(group.myRole, group.myStaffRoles))}
                  onRespond={(status) => respond(selected.id, status)}
                  onEdit={() => setEditingEvent(selected)}
                  onDelete={deleteSelected}
                  onClose={() => setSelectedId(null)}
                  onChanged={load}
                />
              ) : (
                <EventInspector
                  event={selected}
                  roster={roster}
                  members={group?.members ?? []}
                  rules={rules}
                  exceptions={exceptions}
                  canEdit={canEdit}
                  myUserId={myUserId}
                  nameOf={nameOf}
                  onRespond={(status, note) => respond(selected.id, status, note)}
                  onClose={() => setSelectedId(null)}
                  onEdit={() => setEditingEvent(selected)}
                  onDelete={deleteSelected}
                />
              )}
            </div>
          )}
          </>)}
        </aside>
        </div>
      </div>

      {groupId && (
        <EventPopup
          groupId={groupId}
          members={group?.members ?? []}
          myUserId={myUserId}
          group={group}
          mode={placing ? 'place' : asking ? 'request' : 'create'}
          request={placing}
          roster={roster}
          starterIds={starterIds}
          rules={rules}
          exceptions={exceptions}
          recentTitles={[...new Set((events ?? []).map((e) => e.title))]}
          initialRange={creatingRange}
          newSlot={newSlot}
          weekDays={days}
          commonFree={commonFree}
          starterCount={starterIds.length}
          editingEvent={editingEvent}
          canDelete={canEdit}
          onClose={() => { setCreatingRange(null); setEditingEvent(null); setNewSlot(null); setAsking(false); setPlacing(null); setTournamentPreset(null) }}
          onSaved={() => { load(); loadRequests() }}
          tournaments={tournaments}
          tournamentPreset={tournamentPreset}
          tournamentEvents={weekEventMap}
          canManageTournaments={manageTournaments}
          teamName={teamName}
          onNewTournament={() => setSetup({ tournamentId: null })}
          onEditTournament={(id) => setSetup({ tournamentId: id })}
        />
      )}
      {groupId && group && tournaments && (
        <>
          <TournamentWindow open={!!windowTid} onOpenChange={(o) => { if (!o) setWindowTid(null) }} group={group} bundle={tournaments} tournamentId={windowTid}
            events={tourEvents} teamName={teamName} canManage={manageTournaments} onPlan={planTournament} onEdit={(id) => setSetup({ tournamentId: id })}
            onShowEvent={(id) => { setWindowTid(null); setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('event', id); return n }, { replace: true }) }} />
          <ResultQuestionDialog open={!!resultMatch} onOpenChange={(o) => {
            if (o) return
            setResultMatchId(null)
            if (searchParams.get('tournamentResult')) setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('tournamentResult'); return n }, { replace: true })
          }}
            group={group} bundle={tournaments} match={resultMatch} endedAt={resultMatch?.calendarEventId ? weekEventMap.get(resultMatch.calendarEventId)?.endsAt ?? null : resultMatch?.playedAt ?? null} teamName={teamName} />
          <TournamentSetupDialog open={!!setup} onOpenChange={(o) => { if (!o) setSetup(null) }} group={group} bundle={tournaments} tournamentId={setup?.tournamentId ?? null}
            initialStart={toDateKey(newSlot?.day ?? creatingRange?.day ?? new Date())}
            onSaved={(id, created) => { if (created && (creatingRange || newSlot)) setTournamentPreset({ tournamentId: id, stage: null }) }} />
        </>
      )}
      <PlanningTasksDialog day={tasksDay} tasks={tasksDay ? tasksByDay.get(toDateKey(tasksDay)) ?? [] : []} myUserId={myUserId}
        onOpenChange={(open) => { if (!open) setTasksDay(null) }} onToggle={(task) => { void toggleTask(task) }} />
      {groupId && (
        <MyAvailabilityDialog
          open={myAvailOpen}
          onOpenChange={setMyAvailOpen}
          groupId={groupId}
          days={days}
          myRules={rules.filter((r) => r.userId === myUserId)}
          myExceptions={myExceptions}
          onSaved={load}
        />
      )}
    </div>
  )
}

const PRESENCE_STYLE: Record<Presence, string> = {
  confirmed: 'bg-win/25 text-win',
  declined: 'bg-fatale/20 text-fatale',
  free: 'bg-win/10 text-win',
  unknown: 'bg-grave/15 text-grave',
}

/** Side panel for the event clicked in the grid: details, who will be
 *  there, and — for an attendee — "I'll be there" / "I can't come". */
function EventInspector({ event, roster, members, rules, exceptions, canEdit, myUserId, nameOf, onRespond, onClose, onEdit, onDelete }: {
  event: CalendarEvent
  roster: Array<{ userId: string; displayName: string; role: string }>
  members: Group['members']
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  canEdit: boolean
  myUserId: string
  nameOf: NameOf
  onRespond: (status: EventResponseStatus, note?: string | null) => Promise<void>
  onClose: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [declining, setDeclining] = useState(false)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  useEffect(() => { setConfirming(false); setDeclining(false); setNote('') }, [event.id])
  const accent = (KIND_STYLE[event.kind] ?? KIND_STYLE.other).accent
  const start = new Date(event.startsAt)
  const mine = event.responses?.find((r) => r.userId === myUserId) ?? null
  const answerable = canRespond(event, myUserId)
  const send = async (status: EventResponseStatus, withNote?: string) => {
    setSending(true)
    try { await onRespond(status, withNote?.trim() || null); setDeclining(false) } finally { setSending(false) }
  }
  const ids = event.attendeeUserIds.length ? event.attendeeUserIds
    : members.filter((m) => event.attendeeScope === 'whole_team'
      || (event.attendeeScope === 'all_players' && playsInGroup(m))
      || (event.attendeeScope === 'all_staff' && m.role !== 'player')).map((m) => m.userId)
  const hm = (d: Date) => d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <span className="rounded border px-1.5 py-0.5 tabular-nums text-xs font-bold" style={{ borderColor: kindTint(accent, 40), color: accent }}>
          {t(`planning.tag.${event.kind}`, { defaultValue: event.kind })}
        </span>
        <button onClick={onClose} aria-label={t('common.close', { defaultValue: 'Close' })} className="text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" /></button>
      </div>
      <div>
        <h3 className="font-condensed text-xl font-extrabold leading-tight text-ink-hi">{event.title}</h3>
        <p className="mt-0.5 tabular-nums text-[11px] text-ink">
          {start.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'short' })} · {hm(start)}–{hm(new Date(event.endsAt))}
        </p>
      </div>
      {event.notes && <p className="whitespace-pre-wrap rounded-md border border-rule bg-ground/30 p-2 text-xs text-ink">{event.notes}</p>}
      {SESSION_KINDS.includes(event.kind) && (
        <Button size="sm" className="w-full gap-1.5" onClick={() => navigate(`/team-session/${event.id}`)}>
          <CalendarClock className="h-3.5 w-3.5" />{canEdit && new Date(event.startsAt).getTime() > Date.now() ? t('sessionPrep.prepare') : t('planning.openTeamSession')}
        </Button>
      )}
      {answerable && (
        <div className="space-y-2 rounded-md border border-rule bg-ground/30 p-2.5">
          <div className="tabular-nums text-xs font-bold text-ink">{t('planning.respond.title')}</div>
          <div className="flex gap-2">
            <Button size="sm" variant={mine?.status === 'confirmed' ? 'default' : 'outline'} className="flex-1 gap-1" disabled={sending}
              onClick={() => send('confirmed')}>
              <Check className="h-3.5 w-3.5" />{t('planning.respond.confirm')}
            </Button>
            <Button size="sm" variant="outline" disabled={sending}
              className={cn('flex-1 gap-1', mine?.status === 'declined' && 'border-fatale/60 bg-fatale/15 text-fatale hover:text-fatale')}
              onClick={() => setDeclining((v) => !v)}>
              <X className="h-3.5 w-3.5" />{t('planning.respond.decline')}
            </Button>
          </div>
          {declining && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send('declined', note) }}>
              <Input autoFocus value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={t('planning.respond.notePlaceholder')} className="h-8 text-xs" />
              <Button size="sm" type="submit" disabled={sending} className="shrink-0">{t('planning.respond.send')}</Button>
            </form>
          )}
          {mine && !declining && (
            <p className={cn('text-[11px]', mine.status === 'declined' ? 'text-fatale' : 'text-win')}>
              {mine.status === 'declined' ? t('planning.respond.youDeclined') : t('planning.respond.youConfirmed')}
              {mine.status === 'declined' && mine.note && <span className="text-ink-low"> — « {mine.note} »</span>}
            </p>
          )}
        </div>
      )}
      {ids.length > 0 && (
        <div>
          <div className="mb-1.5 tabular-nums text-xs font-bold text-ink">{t('planning.inspector.presence')}</div>
          <ul className="space-y-1">
            {ids.map((id) => {
              const { presence, note: why } = presenceOf(event, id, rules, exceptions)
              const r = roster.find((x) => x.userId === id)
              return (
                <li key={id} className="text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-ink-hi">
                      {r?.displayName || nameOf(id)}{r?.role && <span className="ml-1 tabular-nums text-xs text-ink-low">{laneLabel(r.role)}</span>}
                    </span>
                    <span className={cn('shrink-0 rounded px-1.5 tabular-nums text-xs font-bold ', PRESENCE_STYLE[presence])}>
                      {t(`planning.inspector.${presence}`)}
                    </span>
                  </div>
                  {why && <p className="mt-0.5 truncate text-[11px] text-ink-low" title={why}>« {why} »</p>}
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {canEdit && (
        <div className="flex gap-2 pt-1">
          <Button size="sm" variant="outline" className="flex-1 gap-1" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />{t('planning.inspector.edit')}</Button>
          <Button size="sm" variant="outline" className="gap-1 text-fatale hover:text-fatale" onClick={() => (confirming ? onDelete() : setConfirming(true))}><Trash2 className="h-3.5 w-3.5" />{confirming ? t('planning.inspector.confirmDelete') : t('common.delete', { defaultValue: 'Delete' })}</Button>
        </div>
      )}
    </div>
  )
}

/** Each followed player's week: free (with the hours on hover), marked
 *  unavailable, or nothing said. What the staff reads to plan. */
/** The week's players × days availability (also on the manager's Organisation dashboard, § 18.1). */
export function PlayersAvailability({ ids, staffIds = [], fromRoster, days, rules, exceptions, nameOf, bare = false, action }: {
  /** Inside the Planning's side panel: no frame of its own, its legend in the « ? » of the week. */
  bare?: boolean
  ids: string[]
  /** 10/12/2026 (« Mes dispos » for the staff too): staff members who do not play, after the players, tagged « Staff ». */
  staffIds?: string[]
  /** A control at the end of the title (Organisation: « Mes dispos »). */
  action?: React.ReactNode
  fromRoster: boolean
  days: Date[]
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  nameOf: NameOf
}) {
  const { t, i18n } = useTranslation()
  const dayName = (d: Date) => d.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')
  return (
    <section className={cn(!bare && 'panel-surface rounded-xl border border-rule p-4', bare && 'shrink-0')}>
      <h3 className={cn('flex items-center gap-1.5 font-condensed font-extrabold text-ink-hi', bare ? 'mb-1.5 text-base' : 'mb-3 border-b border-rule pb-2 text-lg')}>
        <CalendarCheck className="h-4 w-4 shrink-0 text-brand" />{t('planning.players.title')}
        {action && <span className="ml-auto font-sans text-sm font-normal">{action}</span>}
      </h3>
      {ids.length === 0 && staffIds.length === 0 ? (
        <p className="text-xs text-ink-low">{t('planning.players.none')}</p>
      ) : (
        <table className="w-full table-fixed border-separate border-spacing-[3px] text-xs">
          <thead>
            <tr>
              <th className="w-[38%]" />
              {days.map((d) => (
                <th key={d.toISOString()} className="tabular-nums text-xs font-semibold text-ink-low">{dayName(d).slice(0, 2)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Audit 10/12 (« Coach … » cut at 1440): the staff under one « Staff » row, their names at full width. */}
            {[...ids.map((id) => ({ id, staff: false })), ...staffIds.filter((id) => !ids.includes(id)).map((id) => ({ id, staff: true }))].map(({ id, staff }, i, rows) => (
              <Fragment key={id}>
              {staff && !rows[i - 1]?.staff && (
                <tr data-staff-head>
                  <th colSpan={days.length + 1} scope="rowgroup" className="pt-0.5 text-left text-[10px] font-semibold uppercase leading-3 tracking-wide text-ink-low">{t('planning.players.staffTag')}</th>
                </tr>
              )}
              <tr data-staff={staff || undefined}>
                <td className="truncate pr-1 text-ink-hi" title={staff ? `${nameOf(id)} · ${t('planning.players.staffTag')}` : nameOf(id)}>
                  {nameOf(id)}
                </td>
                {days.map((d) => {
                  const day = dayAvailability(rules, exceptions, id, toDateKey(d))
                  const label = day.state === 'free'
                    ? t('planning.players.free', { day: dayName(d), hours: day.windows.map(windowLabel).join(', ') })
                    : day.state === 'off'
                      ? t('planning.players.off', { day: dayName(d) }) + (day.note ? ` — « ${day.note} »` : '')
                      : t('planning.players.unknown', { day: dayName(d) })
                  return (
                    <td key={d.toISOString()} className="p-0">
                      <div
                        title={label}
                        className={cn(bare && !staff ? 'h-6' : 'h-5', 'rounded-sm border',
                          day.state === 'free' && 'border-win/60 bg-win/35',
                          day.state === 'off' && 'border-fatale/50 bg-fatale/25',
                          day.state === 'unknown' && 'border-dashed border-rule')}
                      ><span className="sr-only">{`${nameOf(id)} · ${label}`}</span></div>
                    </td>
                  )
                })}
              </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      {!bare && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-low">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-win/60 bg-win/35" />{t('planning.players.legendFree')}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-fatale/50 bg-fatale/25" />{t('planning.players.legendOff')}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-rule" />{t('planning.players.legendUnknown')}</span>
      </div>}
      {ids.length > 0 && <p className={cn('text-xs text-ink-low', bare ? 'mt-1' : 'mt-1.5')}>{t(fromRoster ? 'planning.players.fromRoster' : 'planning.players.fromGroup')}</p>}
    </section>
  )
}

/** A common window's row (px, its gap included), one line or two (« Libre · Prêt à réserver ») when the panel has room. */
const WINDOW_ROW = 36
const WINDOW_ROW_ROOMY = 58

/**
 * 05/12 (no inner scroll): a list showing the rows that fit in its height, then « +N autres » (the grid shows them all).
 * Measured with a ResizeObserver; every row has the same height (rowHeight, its gap included).
 */
function FitList({ count, rowHeight, roomyHeight, more, children }: {
  count: number; rowHeight: number
  /** A taller row used when every row fits at that height. */
  roomyHeight?: number
  more: (n: number) => string
  children: (i: number, roomy: boolean, height: number) => React.ReactNode
}) {
  const box = useRef<HTMLUListElement>(null)
  const [fit, setFit] = useState(count)
  const [roomy, setRoomy] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    // 07/12: from 1280 px the side panel takes its content's height, capped at the week's: the list has no box of its
    // own to measure, so its room is what it takes now minus what overflows the panel. Every window shows when they
    // fit (roomy if they fit tall), else as many as fit and « +N ». Below 1280 px the list fills its box as before.
    const panel = el.closest<HTMLElement>('[data-testid="planning-side"]')
    const measure = () => {
      const wide = !!window.matchMedia?.('(min-width: 1280px)').matches
      // The panel's cap is its cell's height (the week's): the list may grow by what is left under that cap.
      const cap = panel?.parentElement?.clientHeight ?? 0
      const room = wide && panel && cap > 0 ? el.offsetHeight + (cap - panel.scrollHeight) : el.clientHeight
      if (wide && room >= count * (roomyHeight ?? rowHeight)) { setFit(count); setRoomy(!!roomyHeight); return }
      const rows = Math.max(1, Math.floor(room / rowHeight))
      setFit(rows >= count ? count : Math.max(1, rows - 1))
      setRoomy(!!roomyHeight && Math.floor(room / roomyHeight) >= count)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    if (panel) ro.observe(panel)
    return () => ro.disconnect()
  }, [count, rowHeight, roomyHeight])
  const shown = Math.min(fit, count)
  const h = roomy && roomyHeight ? roomyHeight : rowHeight
  return (
    <ul ref={box} className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden xl:flex-none" data-testid="fit-list">
      {Array.from({ length: shown }, (_, i) => children(i, roomy, h - 6))}
      {shown < count && <li className="shrink-0 px-1 text-xs text-ink-low" style={{ height: rowHeight - 6 }}>{more(count - shown)}</li>}
    </ul>
  )
}

/** 05/12: the week's legend (event types, common window, players' days) behind a « ? » next to the hours' switch. */
function LegendPopover() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  const swatch = 'h-2.5 w-2.5 shrink-0 rounded-sm'
  return (
    <div ref={box} className="relative hidden md:block">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={t('planning.legend')} title={t('planning.legend')}
        className={cn('flex h-8 w-8 items-center justify-center rounded-lg border border-rule text-ink-low hover:text-ink-hi', open && 'border-brand text-ink-hi')}>
        <HelpCircle className="h-4 w-4" aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label={t('planning.legend')} className="absolute right-0 top-full z-popover mt-1.5 w-[260px] rounded-lg border border-rule bg-raised p-3 shadow-xl" data-testid="planning-legend">
          <p className="mb-2 text-xs font-bold text-ink">{t('planning.legend')}</p>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {(['scrim', 'tournament', 'team_review', 'warmup_draft', 'one_on_one', 'meeting', 'soloq_block', 'rest'] as CalendarEventKind[]).map((k) => (
              <li key={k} className="flex items-center gap-1.5 text-[11px] text-ink">
                <span className={swatch} style={{ backgroundColor: KIND_STYLE[k].accent }} />{t(`planning.tag.${k}`, { defaultValue: k })}
              </li>
            ))}
            <li className="col-span-2 flex items-center gap-1.5 text-[11px] text-ink"><span className={cn(swatch, 'border border-win/50 bg-win/20')} />{t('planning.legendFree')}</li>
          </ul>
          <p className="mb-1.5 mt-3 border-t border-rule pt-2 text-xs font-bold text-ink">{t('planning.players.title')}</p>
          <ul className="space-y-1 text-[11px] text-ink">
            <li className="flex items-center gap-1.5"><span className={cn(swatch, 'border border-win/60 bg-win/35')} />{t('planning.players.legendFree')}</li>
            <li className="flex items-center gap-1.5"><span className={cn(swatch, 'border border-fatale/50 bg-fatale/25')} />{t('planning.players.legendOff')}</li>
            <li className="flex items-center gap-1.5"><span className={cn(swatch, 'border border-dashed border-rule')} />{t('planning.players.legendUnknown')}</li>
          </ul>
        </div>
      )}
    </div>
  )
}

/** Week navigation + "today: are all starters available?" + hours mode. */
function WeekHeader({ weekStart, lastDay, locale, onShift, todayFree, starters, mode, onMode, onCopyLastWeek, copying = false, legend }: {
  /** 05/12: the « ? » legend, next to the hours' switch. */
  legend?: React.ReactNode
  weekStart: Date
  lastDay: Date
  locale: string
  onShift: (delta: number) => void
  todayFree: number | null
  starters: number
  mode: GridMode
  onMode: (m: GridMode) => void
  /** Staff who can create events: « Reprendre la semaine dernière ». */
  onCopyLastWeek?: () => void
  copying?: boolean
}) {
  const { t } = useTranslation()
  const fmt = (d: Date) => d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const allFree = todayFree !== null && todayFree === starters
  return (
    // 07/12: one row at 1024 too (the « ? » legend added 05/12 made it wrap by 27 px): a little less padding below 1280.
    <div className="flex flex-wrap items-center justify-between gap-3 max-xl:gap-2">
      <div className="flex items-center gap-3">
        <Button size="icon" variant="outline" className="h-10 w-10 md:h-9 md:w-9" onClick={() => onShift(-1)} aria-label={t('planning.grid.prevWeek')}><ChevronLeft className="h-4 w-4" /></Button>
        <div className="text-center">
          <p className="text-xs font-medium tabular-nums text-ink-low">{t('planning.grid.week', { n: isoWeek(weekStart) })}</p>
          <p className="text-base font-semibold tabular-nums text-ink-hi md:font-condensed md:text-xl md:font-bold">{fmt(weekStart)} – {fmt(lastDay)}</p>
        </div>
        <Button size="icon" variant="outline" className="h-10 w-10 md:h-9 md:w-9" onClick={() => onShift(1)} aria-label={t('planning.grid.nextWeek')}><ChevronRight className="h-4 w-4" /></Button>
        {onCopyLastWeek && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={onCopyLastWeek} disabled={copying} title={t('planning.copyWeek.hint')}>
            {copying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Copy className="h-3.5 w-3.5" />}{/* 03/12: the icon alone under 1280 px (the week header on one line at 1024). */}<span className="max-xl:sr-only">{t('planning.copyWeek.button')}</span>
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {todayFree !== null && (
          <span className={cn('flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 tabular-nums text-[11px] max-xl:px-2', allFree ? 'border-rule text-win' : 'border-rule text-grave')}>
            <Users className="h-3.5 w-3.5" />{t('planning.grid.todayAvail', { free: todayFree, total: starters })} {allFree ? t('common.yes', { defaultValue: 'oui' }) : t('common.no', { defaultValue: 'non' })}
          </span>
        )}
        <div className="hidden rounded-lg border border-rule p-0.5 md:flex" role="group" aria-label={t('planning.grid.hours')}>
          {(Object.keys(GRID_MODES) as GridMode[]).map((m) => (
            <button key={m} onClick={() => onMode(m)} aria-pressed={mode === m} title={t(`planning.grid.mode.${m}`)}
              className={cn('rounded-md px-3 py-1.5 tabular-nums text-[11px] font-semibold max-xl:px-2', mode === m ? 'bg-brand text-ground' : 'text-ink-hi hover:bg-raised')}>
              {/* 07/12: below 1280 px the hours move to the tooltip, so the row stays one line at 1024. */}
              <span className="max-xl:hidden">{t(`planning.grid.mode.${m}`)}</span>
              <span className="xl:hidden">{t(`planning.grid.mode.${m}`).replace(/\s*\(.*\)\s*$/, '')}</span>
            </button>
          ))}
        </div>
        {legend}
      </div>
    </div>
  )
}

/**
 * E4 v2: live calendar subscription — unlike "Export .ics" (a one-off
 * download), this is a stable URL a calendar app re-fetches on its own
 * schedule (served by the `team-calendar-ics` Edge Function). Staff-only:
 * revoking it breaks the feed for everyone who subscribed, so generating
 * it is a team-wide decision, not a personal export.
 */
function LiveSyncButton({ groupId }: { groupId: string }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [sub, setSub] = useState<CalendarSubscription | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setSub(undefined)
    window.api.calendarGetSubscription(groupId).then(setSub).catch(() => setSub(null))
  }, [groupId])

  const enable = async () => {
    setBusy(true)
    try { setSub(await window.api.calendarCreateSubscription(groupId)); setOpen(true) }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(false) }
  }

  const regenerate = async () => {
    if (!sub) return
    setBusy(true)
    try {
      await window.api.calendarRevokeSubscription(sub.id)
      setSub(await window.api.calendarCreateSubscription(groupId))
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!sub) return
    await navigator.clipboard.writeText(sub.icsUrl).catch(() => {})
    toast({ title: t('planning.liveSyncCopied', { defaultValue: 'Link copied' }), variant: 'gold' })
  }

  if (sub === undefined) return null

  if (!sub) {
    return (
      <Button size="sm" variant="outline" onClick={enable} disabled={busy} title={t('planning.enableLiveSync', { defaultValue: 'Enable live sync' })}>
        {busy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Link2 className="mr-1 h-3.5 w-3.5" />}
        <span className="max-xl:sr-only">{t('planning.enableLiveSync', { defaultValue: 'Enable live sync' })}</span>
      </Button>
    )
  }

  return (
    <div className="relative">
      <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
        <Link2 className="mr-1 h-3.5 w-3.5 max-xl:mr-0" /><span className="max-xl:sr-only">{t('planning.liveSync', { defaultValue: 'Live sync' })}</span>
      </Button>
      {open && (
        <div className="absolute right-0 top-full z-popover mt-1 w-80 rounded-lg border border-rule bg-raised p-3 shadow-lg">
          <p className="mb-2 text-xs text-ink-low">
            {t('planning.liveSyncHint', { defaultValue: 'Paste this URL into Google/Apple/Outlook "subscribe by URL" — it updates on its own.' })}
          </p>
          <div className="flex items-center gap-1">
            <Input readOnly value={sub.icsUrl} className="flex-1 text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button aria-label={t('common.copy')} size="sm" variant="outline" onClick={copy}><Copy className="h-3.5 w-3.5" /></Button>
          </div>
          <div className="mt-2 flex justify-end">
            <Button size="sm" variant="ghost" onClick={regenerate} disabled={busy} className="text-ink-low">
              <RotateCw className="mr-1 h-3.5 w-3.5" />{t('planning.regenerateLiveSync', { defaultValue: 'Revoke & regenerate' })}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
