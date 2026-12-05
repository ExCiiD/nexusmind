import { useCallback, useEffect, useMemo, useState } from 'react'
import { planCopyLastWeek, type CopyPlan } from '@/lib/planningCopyCore'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useTranslation } from 'react-i18next'
import { useRealtimeRefresh, useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarCheck, CalendarClock, Check, ChevronLeft, ChevronRight, Copy, Download, Link2, Loader2, Pencil, Plus, RotateCw, Send, Trash2, Users, X } from 'lucide-react'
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
  KIND_STYLE, kindTint, availableAnyTime, canRespond, dayAvailability, localDateKey, planningPlayers, planningStarterIds, presenceOf, windowLabel, type Presence,
} from '@/lib/planningView'
import type { CalendarEventKind } from '@/lib/calendar'
import { cn } from '@/lib/utils'
import { EventPopup, SESSION_KINDS } from '@/components/Planning/EventPopup'
import { RequestsColumn } from '@/components/Planning/RequestsColumn'
import type { Stage } from '@/lib/bracketCore'
import type { Tournament } from '@/lib/tournaments'
import { canManageTournaments } from '@/lib/tournamentView'
import { useTournaments } from '@/components/Tournaments/useTournaments'
import { TournamentPanel } from '@/components/Tournaments/TournamentPanel'
import { TournamentWindow } from '@/components/Tournaments/TournamentWindow'
import { ResultQuestionDialog } from '@/components/Tournaments/ResultQuestionDialog'
import { RegularTournamentDialog } from '@/components/Tournaments/RegularTournamentDialog'
import { OneshotTournamentDialog } from '@/components/Tournaments/OneshotTournamentDialog'
import { OrganizeGamesDialog, type PlayDay } from '@/components/Tournaments/OrganizeGamesDialog'
import { AnnouncementsCard } from '@/components/Planning/AnnouncementsCard'
import { MyAvailabilityDialog } from '@/components/Planning/MyAvailabilityDialog'
import { hmToMin } from '@/components/Planning/TimeSelect'
import type { NameOf } from '@/hooks/useCollab'
import { playsInGroup } from '@/lib/permissions'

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
import { groupKey, invalidateGroupCalendar } from '@/lib/groupQueries'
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
  const [regularFor, setRegularFor] = useState<string | null>(null)
  const [oneshotFor, setOneshotFor] = useState<string | null>(null)
  const [organize, setOrganize] = useState<{ tid: string; days: PlayDay[]; attendees: string[] } | null>(null)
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
          <h2 className="t-section shrink-0">{t('planning.heading')}</h2>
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

      {groupId && <AnnouncementsCard groupId={groupId} canEdit={canEdit} nameOf={nameOf} />}

      <div role="tablist" aria-label={t('planning.tabs.label')} className="flex gap-1 border-b border-rule xl:hidden">
        {(['week', 'side'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={narrowView === v} onClick={() => setNarrowView(v)}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              narrowView === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {v === 'week' ? t('planning.tabs.week') : t('planning.tabs.side')}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
        <div className={cn('min-w-0 space-y-3 xl:col-span-9', narrowView === 'side' && 'max-xl:hidden')}>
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

        {/* Layout audit 02/12: the side panels scroll inside the height of the week (no page scroll for them). 03/12: the
            week fills the window's height, so the panels take exactly its column's height (absolute in a stretched cell). */}
        <div className={cn('relative xl:col-span-3 xl:self-stretch', narrowView === 'week' && 'max-xl:hidden')}>
        {/* Under 1280 px (its own tab) the panels scroll inside the window's height too. */}
        <aside className="space-y-3 max-xl:relative max-xl:max-h-[calc(100vh-26.5rem)] max-xl:overflow-y-auto xl:absolute xl:inset-0 xl:overflow-y-auto xl:pr-1">
          {showRequests && canEdit && groupId ? (
            <RequestsColumn groupId={groupId} requests={pending} events={events ?? []} rules={rules} exceptions={exceptions} starterIds={starterIds}
              nameOf={nameOf} focusId={focusRequest} onPlace={(r) => setPlacing(r)} onChanged={() => { loadRequests(); load() }}
              onClose={() => { setShowRequests(false); setFocusRequest(null) }} />
          ) : (<>
          {/* Lot 26: the week's tournament reminder, the results to give, the live tournaments. */}
          {tournaments && group && (
            <TournamentPanel group={group} myUserId={myUserId} bundle={tournaments} events={weekEventMap} canManage={manageTournaments}
              onPlan={(tour) => planTournament(tour)} onOpen={setWindowTid} onAnswer={setResultMatchId}
              onNew={(kind) => (kind === 'regular' ? setRegularFor('') : setOneshotFor(''))} />
          )}
          {/* Common windows */}
          <section className="panel-surface rounded-xl border border-rule p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-2 border-b border-rule pb-2">
              <h3 className="flex min-w-0 items-center gap-1.5 whitespace-nowrap font-condensed text-lg font-extrabold text-ink-hi">
                <Users className="h-4 w-4 shrink-0 text-win" />{t('planning.windows.title')}
              </h3>
              {starterIds.length > 0 && <span className="shrink-0 tabular-nums text-xs text-win">{t('planning.windows.starters', { n: starterIds.length })}</span>}
            </div>
            {starterIds.length === 0 ? (
              <p className="text-xs text-ink-low">{t('planning.noStarters', { defaultValue: 'No starters with a linked account in the published roster yet.' })}</p>
            ) : windows.length === 0 ? (
              <p className="text-xs text-ink-low">{t('planning.noCommonSlot', { defaultValue: 'No common free slot this week.' })}</p>
            ) : (
              <ul className="space-y-2">
                {windows.map((w, i) => (
                  <li key={i} className={cn('rounded-md border p-2.5', w.busy ? 'border-rule bg-ground/30' : 'border-win/35 bg-win/[0.07]')}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="tabular-nums text-xs font-bold text-ink-hi">
                        {new Date(`${w.date}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric' })} · {w.startTime}–{w.endTime}
                      </span>
                      {!w.busy && canEdit && (
                        <button onClick={() => bookWindow(w)} className="flex items-center gap-0.5 rounded border border-brand/50 px-1.5 py-0.5 tabular-nums text-xs font-bold text-brand hover:bg-brand/15">
                          <Plus className="h-3 w-3" />{t('planning.windows.book')}
                        </button>
                      )}
                    </div>
                    <p className={cn('mt-0.5 truncate tabular-nums text-xs', w.busy ? 'text-grave' : 'text-win')}>
                      {w.busy ? t('planning.windows.busy', { title: w.busy.title }) : t('planning.windows.free')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Lot 26: a « Tournoi » slot opens its tournament's window (« Notre parcours »). */}
          {selected && tournamentMatchOf(selected.id) && (
            <Button size="sm" variant="outline" className="w-full border-brand/60 text-brand" onClick={() => setWindowTid(tournamentMatchOf(selected.id)!.tournamentId)}>
              {t('tournament.panel.openPath')}
            </Button>
          )}
          {/* Selected event inspector */}
          <section className="panel-surface rounded-xl border border-rule p-4">
            {!selected ? (
              <p className="text-xs text-ink-low">{t('planning.inspector.empty')}</p>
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
          </section>

          <PlayersAvailability
            ids={starterIds}
            fromRoster={followed.fromRoster}
            days={days}
            rules={rules}
            exceptions={exceptions}
            nameOf={(id) => roster.find((r) => r.userId === id)?.displayName || nameOf(id)}
          />

          {/* Legend */}
          <section className="panel-surface rounded-xl border border-rule p-4">
            <h3 className="mb-2 tabular-nums text-xs font-bold text-ink">{t('planning.legend')}</h3>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {(['scrim', 'tournament', 'team_review', 'warmup_draft', 'one_on_one', 'meeting', 'soloq_block', 'rest'] as CalendarEventKind[]).map((k) => (
                <li key={k} className="flex items-center gap-1.5 text-[11px] text-ink">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: KIND_STYLE[k].accent }} />{t(`planning.tag.${k}`, { defaultValue: k })}
                </li>
              ))}
              <li className="col-span-2 flex items-center gap-1.5 text-[11px] text-ink">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-win/50 bg-win/20" />{t('planning.legendFree')}
              </li>
            </ul>
          </section>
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
          onNewTournament={(kind, name) => (kind === 'regular' ? setRegularFor(name) : setOneshotFor(name))}
        />
      )}
      {groupId && group && tournaments && (
        <>
          <TournamentWindow open={!!windowTid} onOpenChange={(o) => { if (!o) setWindowTid(null) }} group={group} bundle={tournaments} tournamentId={windowTid}
            events={tourEvents} teamName={teamName} canManage={manageTournaments} onPlan={planTournament}
            onShowEvent={(id) => { setWindowTid(null); setSearchParams((prev) => { const n = new URLSearchParams(prev); n.set('event', id); return n }, { replace: true }) }} />
          <ResultQuestionDialog open={!!resultMatch} onOpenChange={(o) => {
            if (o) return
            setResultMatchId(null)
            if (searchParams.get('tournamentResult')) setSearchParams((prev) => { const n = new URLSearchParams(prev); n.delete('tournamentResult'); return n }, { replace: true })
          }}
            group={group} bundle={tournaments} match={resultMatch} endedAt={resultMatch?.calendarEventId ? weekEventMap.get(resultMatch.calendarEventId)?.endsAt ?? null : resultMatch?.playedAt ?? null} teamName={teamName} />
          <RegularTournamentDialog open={regularFor !== null} onOpenChange={(o) => { if (!o) setRegularFor(null) }} group={group} initialName={regularFor ?? ''}
            onCreated={(id) => { if (creatingRange || newSlot) setTournamentPreset({ tournamentId: id, stage: null }) }} />
          <OneshotTournamentDialog open={oneshotFor !== null} onOpenChange={(o) => { if (!o) setOneshotFor(null) }} group={group} initialName={oneshotFor ?? ''}
            initialDay={days.find((d) => toDateKey(d) >= toDateKey(new Date())) ?? days[0]} starterIds={starterIds}
            members={group.members.map((m) => ({ userId: m.userId, name: (m.displayName || m.riotId || '—').split('#')[0], tag: m.role === 'player' ? null : m.role }))}
            onCreated={(id, playDays, attendees, doOrganize) => { if (doOrganize) setOrganize({ tid: id, days: playDays, attendees }) }} />
          <OrganizeGamesDialog open={!!organize} onOpenChange={(o) => { if (!o) setOrganize(null) }} groupId={groupId}
            tournament={organize ? tournaments.tournaments.find((x) => x.id === organize.tid) ?? null : null}
            teams={organize ? tournaments.teams.filter((x) => x.tournamentId === organize.tid) : []}
            days={organize?.days ?? []} attendeeIds={organize?.attendees ?? []} onSaved={load} />
        </>
      )}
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
export function PlayersAvailability({ ids, fromRoster, days, rules, exceptions, nameOf }: {
  ids: string[]
  fromRoster: boolean
  days: Date[]
  rules: AvailabilityRule[]
  exceptions: AvailabilityException[]
  nameOf: NameOf
}) {
  const { t, i18n } = useTranslation()
  const dayName = (d: Date) => d.toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '')
  return (
    <section className="panel-surface rounded-xl border border-rule p-4">
      <h3 className="mb-3 flex items-center gap-1.5 border-b border-rule pb-2 font-condensed text-lg font-extrabold text-ink-hi">
        <CalendarCheck className="h-4 w-4 shrink-0 text-brand" />{t('planning.players.title')}
      </h3>
      {ids.length === 0 ? (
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
            {ids.map((id) => (
              <tr key={id}>
                <td className="truncate pr-1 text-ink-hi" title={nameOf(id)}>{nameOf(id)}</td>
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
                        className={cn('h-5 rounded-sm border',
                          day.state === 'free' && 'border-win/60 bg-win/35',
                          day.state === 'off' && 'border-fatale/50 bg-fatale/25',
                          day.state === 'unknown' && 'border-dashed border-rule')}
                      ><span className="sr-only">{`${nameOf(id)} · ${label}`}</span></div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-low">
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-win/60 bg-win/35" />{t('planning.players.legendFree')}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-fatale/50 bg-fatale/25" />{t('planning.players.legendOff')}</span>
        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-rule" />{t('planning.players.legendUnknown')}</span>
      </div>
      {ids.length > 0 && <p className="mt-1.5 text-xs text-ink-low">{t(fromRoster ? 'planning.players.fromRoster' : 'planning.players.fromGroup')}</p>}
    </section>
  )
}

/** Week navigation + "today: are all starters available?" + hours mode. */
function WeekHeader({ weekStart, lastDay, locale, onShift, todayFree, starters, mode, onMode, onCopyLastWeek, copying = false }: {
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
    <div className="flex flex-wrap items-center justify-between gap-3">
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
          <span className={cn('flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 tabular-nums text-[11px] ', allFree ? 'border-rule text-win' : 'border-rule text-grave')}>
            <Users className="h-3.5 w-3.5" />{t('planning.grid.todayAvail', { free: todayFree, total: starters })} {allFree ? t('common.yes', { defaultValue: 'oui' }) : t('common.no', { defaultValue: 'non' })}
          </span>
        )}
        <div className="hidden rounded-lg border border-rule p-0.5 md:flex" role="group" aria-label={t('planning.grid.hours')}>
          {(Object.keys(GRID_MODES) as GridMode[]).map((m) => (
            <button key={m} onClick={() => onMode(m)} aria-pressed={mode === m}
              className={cn('rounded-md px-3 py-1.5 tabular-nums text-[11px] font-semibold ', mode === m ? 'bg-brand text-ground' : 'text-ink-hi hover:bg-raised')}>
              {t(`planning.grid.mode.${m}`)}
            </button>
          ))}
        </div>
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
        <div className="absolute right-0 top-full z-20 mt-1 w-80 rounded-lg border border-rule bg-raised p-3 shadow-lg">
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
