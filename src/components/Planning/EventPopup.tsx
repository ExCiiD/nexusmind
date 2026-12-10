import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Trash2, CalendarClock, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { collabErrorKey, type GroupMember } from '@/lib/collab'
import { resolveAttendeeScope } from '@/lib/calendarCore'
import { KIND_STYLE, completeTitle, localDateKey, suggestTitle } from '@/lib/planningView'
import type { AttendeeScope, AvailabilityException, AvailabilityRule, CalendarEvent, CalendarEventKind, CommonFreeWindow, NewEventRequestInput } from '@/lib/calendar'
import { availableCount as availableAt } from '@/lib/planningView'
import { isMatchKind, type KnownOpponent } from '@/lib/matchEvent'
import {
  OPPONENT_ROLES, createLabelKey, draftFromDetail, emptyMatchDraft, endMinFor, matchDraftErrors, matchErrorKey, toMatchInput,
  type MatchDraft, type OpponentRole, type RosterSlot,
} from '@/lib/matchEventView'
import type { HourRange } from './WeekGrid'
import { TimeSelect, hmToMin } from './TimeSelect'
import { MatchEventFields } from './MatchEventFields'
import { invalidateGroupCalendar } from '@/lib/groupQueries'
import { useGuestMarks, GuestTag, NoAccount } from '@/components/team/GuestMark'
import { defaultEventGuestIds, placeGuestsInSlots } from '@/lib/guestMarkCore'
import { canSetEventGuests, guestAttendanceApi } from '@/lib/guestAttendanceApi'
import { laneOf, sortByRole } from '@/lib/roleOrder'
import { samePerson } from '@/lib/personMatch'
import { formatMinutes } from '@/lib/clockFormat'
import type { Stage } from '@/lib/bracketCore'
import type { TournamentBundle } from '@/lib/tournaments'
import { stageLabel, bracketConfig, isActiveTournament } from '@/lib/tournamentView'
import { PrefillBanner, TournamentFields, draftFor, draftStage, emptyDraft, saveTournamentMatch, type TournamentDraft } from '@/components/Tournaments/TournamentFields'
import { invalidateTournaments } from '@/components/Tournaments/useTournaments'
import { useClockMode } from '@/hooks/useClockFormat'
import {
  ONE_ON_ONE_MAX, oneOnOneKindOf, preselectedFor, staffTagOf, type EventRequestV2, type OneOnOneKind, type StaffGroup, type StaffMember, type StaffTag,
} from '@/lib/planningStaffView'

/** The four big tiles (most frequent team activities), then the rest as chips. */
const MAIN_KINDS: CalendarEventKind[] = ['scrim', 'team_review', 'tournament', 'warmup_draft']
/** Lot 25: « Entretien 1:1 » is a chip of its own (a one_on_one with the interview sub-type). */
type Chip = CalendarEventKind | 'interview'
const OTHER_CHIPS: Chip[] = ['one_on_one', 'interview', 'meeting', 'soloq_block', 'flex', 'rest', 'other']
/** Event kinds that open a team session (TeamSessionPage). */
export const SESSION_KINDS: CalendarEventKind[] = ['scrim', 'flex', 'tournament', 'meeting']
const DURATIONS = [1, 2, 3]
/** No hour limit (user, 30/11): an event may end up to the next day's 23:45. */
const MAX_END_MIN = 1440 + 1425
/** Lot 25: an interview is proposed for 30 minutes. */
const INTERVIEW_MIN = 30

/** Date for a "YYYY-MM-DD" key + minutes since midnight (1440 = next day 00:00). */
function atMinutes(dayKey: string, minutes: number): Date {
  const [y, m, d] = dayKey.split('-').map(Number)
  return new Date(y, m - 1, d, 0, minutes, 0, 0)
}
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes()

/** create: a staff member places an event; request: someone without the right asks for one (Lot 25); place: the staff
 *  places a request (« Placer la demande »), pre-filled with what was asked. */
export type EventPopupMode = 'create' | 'request' | 'place'

interface Props {
  groupId: string
  members: GroupMember[]
  myUserId: string
  /** Lot 25: the group with its staff tags (preselection of a 1:1, tags in the lists of people). */
  group?: StaffGroup
  mode?: EventPopupMode
  /** « Placer la demande »: the request being placed. */
  request?: EventRequestV2 | null
  /** #49: the published roster (role per player), the starters, and the availability, for « Notre roster ». */
  roster?: Array<{ userId: string; displayName: string; role: string }>
  starterIds?: string[]
  rules?: AvailabilityRule[]
  exceptions?: AvailabilityException[]
  /** Titles already used this week — extra autocomplete candidates. */
  recentTitles?: string[]
  /** Set when creating from a grid drag selection. */
  initialRange: HourRange | null
  /** Set when creating from the "+ New event" button (#36): focus goes to Start. */
  newSlot?: { day: Date; startMin: number; endMin: number } | null
  /** The 7 days of the shown week (Day select). */
  weekDays: Date[]
  /** Common free windows of the followed players, for the green hint. */
  commonFree?: CommonFreeWindow[]
  starterCount?: number
  /** Set when opening an existing event (view/edit/delete). */
  editingEvent: CalendarEvent | null
  canDelete: boolean
  onClose: () => void
  onSaved: () => void
  /** Lot 26: the group's tournaments (null before the migration: « Tournoi » keeps the #49 match form). */
  tournaments?: TournamentBundle | null
  /** « Oui, le planifier » / « Planifier »: the tournament (and stage) the new slot opens on. */
  tournamentPreset?: { tournamentId: string; stage: Stage | null } | null
  /** The week's slots (start times), for « Notre parcours ». */
  tournamentEvents?: ReadonlyMap<string, { startsAt: string }>
  canManageTournaments?: boolean
  /** Tournois v2: « Nouveau tournoi » (and « Tournoi » with no active tournament): the setup dialog. */
  onNewTournament?: () => void
  /** « Compléter » a draft tournament: the setup dialog on it. */
  onEditTournament?: (tournamentId: string) => void
  /** The team's name in the banners (« SLAY a gagné son quart… »). */
  teamName?: string
}

/**
 * Quick-slot popup (redesign 17/11/2026) opened from a grid drag or an event click. Title is pre-filled from who is
 * concerned (2 people → 1:1, whole team → team meeting, players + coach → VOD review…) until the user types; typing
 * shows an inline completion accepted with Tab or Enter.
 * Lot 25 (maquettes v2/51-planning-1 to -3, -8, -10): two columns — when and the type on the left, the type's fields,
 * the title and the notes on the right. « Scrim » (its BO1 / BO3 / BO5 apart), « Coaching 1:1 » and « Entretien 1:1 »
 * with « Avec qui · 2 personnes au plus » (the head coach or the referent manager preselected); the same form asks for
 * an event (request) or places a request (place).
 */
export function EventPopup({ groupId, members, myUserId, group, mode = 'create', request = null, roster = [], starterIds = [], rules = [], exceptions = [], recentTitles = [], initialRange, newSlot = null, weekDays, commonFree = [], starterCount = 0, editingEvent, canDelete, onClose, onSaved, tournaments = null, tournamentPreset = null, tournamentEvents, canManageTournaments = false, onNewTournament, onEditTournament, teamName = '' }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const clock = useClockMode()
  const open = !!initialRange || !!editingEvent || !!newSlot || (mode === 'place' && !!request)
  const asking = mode === 'request'
  const placing = mode === 'place'

  const [kind, setKind] = useState<CalendarEventKind>('scrim')
  const [oneKind, setOneKind] = useState<OneOnOneKind>('coaching')
  const [title, setTitle] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  // Day / Start / End (#36): explicit, keyboard-operable; a grid drag pre-fills them.
  const [dayKey, setDayKey] = useState('')
  const [startMin, setStartMin] = useState(20 * 60)
  const [endMin, setEndMin] = useState(21 * 60)
  const [notes, setNotes] = useState('')
  // #49: the Scrim / Officiel part (format, opponent, our five), saved with calendarSaveMatchEvent.
  const [matchDraft, setMatchDraft] = useState<MatchDraft | null>(null)
  const [knownOpponents, setKnownOpponents] = useState<KnownOpponent[]>([])
  const [attendeeScope, setAttendeeScope] = useState<AttendeeScope>('all_players')
  const [customIds, setCustomIds] = useState<Set<string>>(new Set([myUserId]))
  // Lot 26: the « Tournoi » part (maquettes 52-tournoi-1, -3).
  const [tDraft, setTDraft] = useState<TournamentDraft>(emptyDraft())
  // Lot 25: the two people of a 1:1 (the first preselected).
  const [pick, setPick] = useState<string[]>([])
  const [pickTouched, setPickTouched] = useState(false)
  const [saving, setSaving] = useState(false)
  // Lot 12 (v2/37 § 2): trials and guests without an account. Hidden until the attendance API exists (migration).
  const guestsOn = canSetEventGuests() && !asking
  const guestMarks = useGuestMarks(guestsOn && open ? groupId : null)
  const eventGuestList = useMemo(() => guestMarks.eventGuests.filter((g) => !roster.some((r) => samePerson({ name: r.displayName }, { riotId: g.name }))
    && !members.some((m) => samePerson({ riotId: m.riotId, name: m.displayName }, { riotId: g.name }))), [guestMarks.eventGuests, roster, members])
  const [guestIds, setGuestIds] = useState<Set<string>>(new Set())
  const [guestsTouched, setGuestsTouched] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const typeRef = useRef<HTMLDivElement>(null)
  // No DialogTrigger: remember the element focused when the popup opened and give focus back on close.
  const returnTo = useRef<HTMLElement | null>(null)

  const staffGroup: StaffGroup | null = group ?? null
  const preselected = (k: OneOnOneKind) => (staffGroup ? preselectedFor(k, staffGroup, myUserId) : null)
  /** The 1:1's people when it opens: the preselected person (a request adds me first). */
  const defaultPick = (k: OneOnOneKind) => {
    const p = preselected(k)
    const list = asking ? [myUserId, ...(p && p !== myUserId ? [p] : [])] : p ? [p] : []
    return list.slice(0, ONE_ON_ONE_MAX)
  }

  useEffect(() => {
    if (placing && request) {
      const k = request.kind ?? 'other'
      setKind(k)
      setOneKind(request.oneOnOneKind ?? 'coaching')
      setTitle(request.eventName)
      setTitleTouched(true)
      const s = request.preferredStart ? new Date(request.preferredStart) : new Date()
      const e = request.preferredEnd ? new Date(request.preferredEnd) : new Date(s.getTime() + 3_600_000)
      setDayKey(localDateKey(s))
      setStartMin(minutesOf(s))
      setEndMin(minutesOf(s) + Math.round((e.getTime() - s.getTime()) / 60000))
      setNotes(request.notes ?? '')
      const ids = request.attendeeUserIds?.length ? request.attendeeUserIds : request.requestedBy ? [request.requestedBy] : []
      setAttendeeScope('custom')
      setCustomIds(new Set(ids))
      setPick(ids.slice(0, ONE_ON_ONE_MAX))
      setPickTouched(true)
      setGuestsTouched(true)
    } else if (editingEvent) {
      setKind(editingEvent.kind)
      setOneKind(oneOnOneKindOf(editingEvent) ?? 'coaching')
      setTitle(editingEvent.title)
      setTitleTouched(true)
      const s = new Date(editingEvent.startsAt), e = new Date(editingEvent.endsAt)
      setDayKey(localDateKey(s))
      setStartMin(minutesOf(s))
      // An event may run past midnight: the end is kept as minutes from the start day's midnight (> 1440).
      setEndMin(minutesOf(s) + Math.round((e.getTime() - s.getTime()) / 60000))
      setNotes(editingEvent.notes ?? '')
      setAttendeeScope(editingEvent.attendeeScope)
      setCustomIds(new Set(editingEvent.attendeeUserIds))
      setPick(editingEvent.kind === 'one_on_one' ? editingEvent.attendeeUserIds.slice(0, ONE_ON_ONE_MAX) : [])
      setPickTouched(true)
      setGuestIds(new Set((editingEvent as CalendarEvent & { attendeeGuestIds?: string[] }).attendeeGuestIds ?? []))
      setGuestsTouched(true)
    } else if (initialRange || newSlot) {
      const day = initialRange ? initialRange.day : newSlot!.day
      // A request opens on « Coaching 1:1 » (what a player asks for most, maquette 51-8); the staff on a Scrim.
      const first: CalendarEventKind = asking ? 'one_on_one' : 'scrim'
      setKind(first)
      setOneKind('coaching')
      setTitle(t(`planning.smartTitle.kind.${first}`))
      setTitleTouched(false)
      setDayKey(localDateKey(day))
      const from = initialRange ? Math.round(initialRange.startHour * 60) : newSlot!.startMin
      setStartMin(from)
      // A new slot opens as a Scrim: with the match API, its end follows the default format (Bo3, 2 h 30).
      setEndMin(!asking && window.api.calendarSaveMatchEvent ? endMinFor(from, 'bo3') : initialRange ? Math.round(initialRange.endHour * 60) : newSlot!.endMin)
      setNotes('')
      setAttendeeScope('all_players')
      setCustomIds(new Set([myUserId]))
      setPick(first === 'one_on_one' ? defaultPick('coaching') : [])
      setPickTouched(false)
      setGuestsTouched(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opening the popup sets it once
  }, [editingEvent, initialRange, newSlot, request, placing, asking, myUserId, t])

  // Lot 26: a tournament slot opens on its tournament — the edited slot's match, or the pre-set tournament and stage.
  const noEvents = useMemo(() => new Map<string, { startsAt: string }>(), [])
  const tEvents = tournamentEvents ?? noEvents
  useEffect(() => {
    if (!tournaments) { setTDraft(emptyDraft()); return }
    if (editingEvent) {
      const m = tournaments.matches.find((x) => x.calendarEventId === editingEvent.id)
      const tour = m ? tournaments.tournaments.find((x) => x.id === m.tournamentId) : null
      setTDraft(tour ? draftFor(tournaments, tour, editingEvent.id, tEvents) : emptyDraft())
      return
    }
    if ((initialRange || newSlot) && tournamentPreset) {
      const tour = tournaments.tournaments.find((x) => x.id === tournamentPreset.tournamentId)
      if (!tour) return
      const d = draftFor(tournaments, tour, null, tEvents)
      const st = tournamentPreset.stage
      const next = st ? { ...d, roundFromEnd: st.phase === 'pool' ? null : 'roundFromEnd' in st ? st.roundFromEnd : 0, side: st.phase === 'lower' ? 'lower' as const : 'upper' as const } : d
      setTDraft(next)
      setKind('tournament')
      setTitleTouched(false)
      const from = initialRange ? Math.round(initialRange.startHour * 60) : newSlot!.startMin
      setEndMin(endMinFor(from, next.bo))
    } else if (initialRange || newSlot) {
      setTDraft(emptyDraft())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opening the popup sets it once
  }, [editingEvent, initialRange, newSlot, tournamentPreset, tournaments])

  // « Tous les joueurs » / « Toute l'équipe » tick the trials and guests (decision 2) until the user changes them.
  useEffect(() => {
    if (!guestsTouched) setGuestIds(new Set(defaultEventGuestIds(attendeeScope, eventGuestList)))
  }, [attendeeScope, eventGuestList, guestsTouched])
  const toggleGuest = (id: string) => {
    setGuestsTouched(true)
    setGuestIds((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }

  const oneOnOne = kind === 'one_on_one'
  const attendeeIds = useMemo(
    () => (oneOnOne ? pick : attendeeScope === 'custom' ? [...customIds] : resolveAttendeeScope(attendeeScope, members)),
    [oneOnOne, pick, attendeeScope, customIds, members],
  )

  // ── #49 Scrim / Officiel ───────────────────────────────────────────────
  const tournamentMode = kind === 'tournament' && !!tournaments && !asking && !placing
  const tourSel = tournamentMode ? tournaments!.tournaments.find((x) => x.id === tDraft.tournamentId) ?? null : null
  const matchMode = isMatchKind(kind) && !!window.api.calendarSaveMatchEvent && !asking && !placing && !tournamentMode
  const freeOn = (userId: string): boolean | null => {
    if (!dayKey || rules.length === 0 || !rules.some((r) => r.userId === userId)) return null
    return availableAt(rules, exceptions, [userId], dayKey, startMin, Math.min(endMin, 1440)) === 1
  }
  const nameOfMember = (userId: string) => roster.find((r) => r.userId === userId)?.displayName
    || members.find((m) => m.userId === userId)?.displayName || members.find((m) => m.userId === userId)?.riotId || '—'
  /** Our five slots: the published starters by role, else the players of the roster with that role. */
  const starterSlots = (ids?: string[]): RosterSlot[] => OPPONENT_ROLES.map((role: OpponentRole) => {
    const byRole = roster.filter((r) => laneOf(r.role) === role)
    const pickIt = ids
      ? byRole.find((r) => ids.includes(r.userId)) ?? (ids.map((id) => roster.find((r) => r.userId === id)).find((r) => r && laneOf(r.role) === role))
      : byRole.find((r) => starterIds.includes(r.userId)) ?? byRole[0]
    return { role, userId: pickIt?.userId ?? null, name: pickIt?.displayName ?? null, available: pickIt ? freeOn(pickIt.userId) : null }
  })
  const slotMembers = useMemo(() => {
    const ids = new Set([...roster.map((r) => r.userId), ...members.filter((m) => m.role === 'player' || m.alsoPlays).map((m) => m.userId)])
    // Lane order (DECISIONS 02/12); a member without a lane in the roster comes after Support.
    return sortByRole([...ids].map((userId) => ({ userId, name: nameOfMember(userId), available: freeOn(userId), role: roster.find((r) => r.userId === userId)?.role ?? null })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, members, rules, exceptions, dayKey, startMin, endMin])

  // The match part: an edit loads the slot's detail; a new slot starts from the starters.
  useEffect(() => {
    if (!open || !isMatchKind(kind) || !window.api.calendarSaveMatchEvent || asking || placing) { setMatchDraft(null); return }
    let alive = true
    window.api.calendarListKnownOpponents?.(groupId).then((k) => { if (alive) setKnownOpponents(k) }).catch(() => {})
    if (editingEvent && isMatchKind(editingEvent.kind) && window.api.calendarGetMatchEvent) {
      window.api.calendarGetMatchEvent(editingEvent.id)
        .then((d) => { if (alive) setMatchDraft(d ? draftFromDetail(d, starterSlots(editingEvent.attendeeUserIds)) : emptyMatchDraft(starterSlots(editingEvent.attendeeUserIds))) })
        .catch(() => { if (alive) setMatchDraft(emptyMatchDraft(starterSlots(editingEvent.attendeeUserIds))) })
    } else setMatchDraft((d) => d ?? emptyMatchDraft(starterSlots()))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kind, editingEvent, groupId, asking, placing])
  // Lot 12: an edited Scrim / Officiel gets its saved guests back in their slots, once the guests are known.
  const placedGuests = useRef(false)
  useEffect(() => { placedGuests.current = false }, [editingEvent])
  useEffect(() => {
    if (placedGuests.current || !guestsOn || !editingEvent || !matchDraft || eventGuestList.length === 0) return
    placedGuests.current = true
    const saved = (editingEvent as CalendarEvent & { attendeeGuestIds?: string[] }).attendeeGuestIds ?? []
    if (saved.length) setMatchDraft((d) => (d ? { ...d, roster: placeGuestsInSlots(d.roster, saved, eventGuestList) } : d))
  }, [guestsOn, editingEvent, matchDraft, eventGuestList])
  // Availability dots follow the slot's day and hours.
  useEffect(() => {
    setMatchDraft((d) => (d ? { ...d, roster: d.roster.map((s) => ({ ...s, available: s.userId ? freeOn(s.userId) : null })) } : d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey, startMin, endMin, rules, exceptions])
  const matchErrors = matchDraft ? matchDraftErrors(matchDraft) : {}
  // Until the user types a title: « Scrim vs Karmine Academy ».
  useEffect(() => {
    if (!matchMode || titleTouched || editingEvent || !matchDraft?.name.trim()) return
    setTitle(`${t(`planning.smartTitle.kind.${kind}`)} vs ${matchDraft.name.trim()}`)
  }, [matchMode, titleTouched, editingEvent, matchDraft?.name, kind, t])
  const errorKeyOf = (err: unknown): string => matchErrorKey(err, collabErrorKey(err))

  const shortName = (id: string) => nameOfMember(id).split('#')[0]
  /** Title the popup proposes for the current kind + people concerned (a 1:1: « Coaching 1:1 · Kael × Rook »). */
  const proposedTitle = (k: CalendarEventKind, scope: AttendeeScope, ids: string[]) => {
    if (k === 'one_on_one') {
      const base = t(`planning.smartTitle.kind.${oneKind === 'interview' ? 'interview' : 'one_on_one'}`)
      return ids.length ? `${base} · ${ids.map(shortName).join(' × ')}` : base
    }
    const s = suggestTitle(scope, ids, members, myUserId)
    if (s.key === 'kind') return t(`planning.smartTitle.kind.${k}`)
    return t(`planning.smartTitle.${s.key}`, { name: s.name })
  }
  // Lot 26: a tournament slot is titled « Ligue Nova · Div 2 · Demi-finale » until the user types.
  useEffect(() => {
    if (!open || titleTouched || editingEvent || !tournamentMode || !tourSel) return
    const st = draftStage(tourSel, tDraft)
    setTitle(st ? `${tourSel.name} · ${stageLabel(bracketConfig(tourSel), st, t, { short: false })}` : tourSel.name)
  }, [open, titleTouched, editingEvent, tournamentMode, tourSel, tDraft, t])
  // Keep the pre-filled title in sync until the user types their own.
  useEffect(() => {
    // Audit v2 (07/12): a Tournoi slot with no tournament picked yet is titled « Tournoi » (it kept « Scrim »).
    if (!open || titleTouched || editingEvent || placing || (tournamentMode && tourSel) || (matchMode && matchDraft?.name.trim())) return
    setTitle(proposedTitle(kind, attendeeScope, attendeeIds))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, oneKind, attendeeScope, attendeeIds, open, titleTouched, editingEvent, tournamentMode, tourSel?.id])

  // Autocomplete candidates: every kind's usual titles + titles used this week.
  const candidates = useMemo(() => {
    const base = [...MAIN_KINDS, ...OTHER_CHIPS.filter((k): k is CalendarEventKind => k !== 'interview')].flatMap((k) => (t(`planning.smartTitle.suggestions.${k}`, { returnObjects: true }) as string[]) ?? [])
    return [...new Set([...base, ...recentTitles].filter((s) => typeof s === 'string' && s.trim()))]
  }, [t, recentTitles])
  const kindOfSuggestion = (label: string): CalendarEventKind | null => {
    for (const k of [...MAIN_KINDS, ...OTHER_CHIPS.filter((x): x is CalendarEventKind => x !== 'interview')]) {
      const list = t(`planning.smartTitle.suggestions.${k}`, { returnObjects: true }) as string[]
      if (Array.isArray(list) && list.includes(label)) return k
    }
    return null
  }
  const completion = titleTouched ? completeTitle(title, candidates) : null

  /** Switching a new slot to Scrim / Officiel sets its end from the format (Bo3 by default); a 1:1 gets its people. */
  const pickKind = (chip: Chip) => {
    const k: CalendarEventKind = chip === 'interview' ? 'one_on_one' : chip
    const sub: OneOnOneKind = chip === 'interview' ? 'interview' : 'coaching'
    // Tournois v2: « Tournoi » with no planned or ongoing tournament opens the setup dialog straight away.
    if (k === 'tournament' && kind !== 'tournament' && !editingEvent && !asking && !placing && tournaments && canManageTournaments
      && !tournaments.tournaments.some(isActiveTournament)) onNewTournament?.()
    if (!editingEvent && !placing && isMatchKind(k) && !isMatchKind(kind) && window.api.calendarSaveMatchEvent && !asking) setEndMin(endMinFor(startMin, matchDraft?.bo ?? 'bo3'))
    if (k === 'one_on_one') {
      if (!pickTouched || kind !== 'one_on_one') setPick(defaultPick(sub))
      else if (sub !== oneKind) {
        // The preselected person follows the type (the head coach for a coaching, the referent for an interview).
        const before = preselected(oneKind), after = preselected(sub)
        setPick((p) => p.map((id) => (id === before && after ? after : id)).filter((id, i, all) => all.indexOf(id) === i))
      }
      if (!editingEvent && !placing) {
        if (sub === 'interview') setEndMin(startMin + INTERVIEW_MIN)
        else if (isMatchKind(kind) || oneKind === 'interview') setEndMin(startMin + 60)
      }
      setOneKind(sub)
    }
    setKind(k)
  }

  const acceptCompletion = () => {
    if (!completion) return false
    setTitle(completion)
    const k = kindOfSuggestion(completion)
    if (k && !editingEvent) pickKind(k)
    return true
  }

  const start = dayKey ? atMinutes(dayKey, startMin) : null
  const end = dayKey ? atMinutes(dayKey, endMin) : null
  const durationH = (endMin - startMin) / 60
  const setDuration = (hours: number) => setEndMin(Math.min(startMin + hours * 60, MAX_END_MIN))
  // Full 24 h cycle (user, 30/11 and 02/12): an end time at or before the start is the next day, never an error.
  const endFromClock = (c: number, from: number) => (c <= from ? c + 1440 : c)
  const changeEnd = (c: number) => setEndMin(endFromClock(c % 1440, startMin))
  // Moving the start keeps the duration (a 23:00 BO3 moved to 22:00 still lasts 2h30).
  const changeStart = (s: number) => { const d = Math.max(endMin - startMin, 15); setStartMin(s); setEndMin(Math.min(s + d, s + 1440)) }
  const endNextDay = endMin > 1440
  const endInvalid = endMin <= startMin || endMin - startMin > 1440
  // Green hint when the slot fits a common free window of the followed players.
  const freeWindow = commonFree.find((w) => w.date === dayKey && hmToMin(w.startTime) <= startMin && endMin <= (hmToMin(w.endTime) || 1440))
  const fmtDuration = (min: number) => (min % 60 ? t('planning.popup.durationHm', { h: Math.floor(min / 60), m: String(min % 60).padStart(2, '0') }) : t('planning.popup.durationH', { h: min / 60 }))
  const fmt = (min: number) => formatMinutes(min, clock)
  const dayOptions = useMemo(() => {
    const keys = weekDays.map((d) => localDateKey(d))
    if (dayKey && !keys.includes(dayKey)) keys.push(dayKey)
    return keys.sort()
  }, [weekDays, dayKey])
  const dayLabel = (key: string) => {
    const s = atMinutes(key, 12 * 60).toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'short' })
    return s.charAt(0).toUpperCase() + s.slice(1)
  }
  // Lot 25: under the times, who is free (« Kael et Rook sont libres de 17:00 à 19:00 », « Kael est dispo sur ce créneau »).
  const oneOnOneHint = (() => {
    if (!oneOnOne) return null
    const others = pick.filter((id) => !(asking && id === myUserId))
    if (others.length === 0) return null
    const known = others.map((id) => ({ id, free: freeOn(id) }))
    const busy = known.filter((x) => x.free === false)
    if (busy.length) return { ok: false, text: t('planning.popup.oneOnOne.notFree', { names: busy.map((x) => shortName(x.id)).join(t('planning.popup.oneOnOne.and')) }) }
    if (known.every((x) => x.free === true)) {
      return { ok: true, text: t('planning.popup.oneOnOne.free', { count: others.length, names: others.map(shortName).join(t('planning.popup.oneOnOne.and')), from: fmt(startMin), to: fmt(endMin) }) }
    }
    return null
  })()

  const toggleCustomMember = (userId: string) => {
    setCustomIds((prev) => {
      const next = new Set(prev)
      if (next.has(userId)) next.delete(userId); else next.add(userId)
      return next
    })
  }

  const canSave = title.trim().length > 0 && !!start && !!end && !endInvalid
    && (!matchMode || (!!matchDraft && !matchErrors.name && !matchErrors.tag))
    && (!oneOnOne || (pick.length >= 1 && pick.length <= ONE_ON_ONE_MAX))
    && (!tournamentMode || !!tourSel)

  const save = async () => {
    if (!canSave) return
    setSaving(true)
    try {
      if (asking) {
        // Lot 25: the request carries the type, the people and the reason; a build without those columns keeps the old ones.
        const input: NewEventRequestInput = {
          eventName: title.trim(), peopleConcerned: attendeeIds.map(shortName).slice(0, 30), preferredStart: start!.toISOString(), preferredEnd: end!.toISOString(),
          kind, oneOnOneKind: oneOnOne ? oneKind : null, attendeeUserIds: attendeeIds.slice(0, 20), notes: notes.trim() || null,
        }
        await window.api.calendarCreateRequest(groupId, input)
        toast({ title: t('planning.requests.sent'), variant: 'gold' })
        onSaved()
        onClose()
        return
      }
      if (tournamentMode && tourSel) {
        // Lot 26: the « Tournoi » slot (our five), then its match (stage, opponent, format).
        const ids = starterSlots().map((x) => x.userId).filter((x): x is string => !!x)
        const input = {
          kind: 'tournament' as const, title: title.trim(), startsAt: start!.toISOString(), endsAt: end!.toISOString(), notes: notes.trim() || null,
          attendeeScope: 'custom' as const, attendeeUserIds: ids.length ? ids : attendeeIds,
        }
        let eventId = editingEvent?.id ?? null
        if (eventId) await window.api.calendarUpdateEvent(eventId, input)
        else eventId = await window.api.calendarCreateEvent(groupId, input)
        const existing = tournaments!.matches.find((x) => x.calendarEventId === eventId) ?? null
        await saveTournamentMatch(tourSel, tDraft, eventId, existing)
        invalidateGroupCalendar(groupId)
        invalidateTournaments(groupId)
        savedToast()
        onSaved()
        onClose()
        return
      }
      if (matchMode && matchDraft && isMatchKind(kind)) {
        // #49: the slot, its attendees (our five), the scrim and the opponent, in one call.
        const ids = matchDraft.roster.map((s) => s.userId).filter((x): x is string => !!x)
        const slotGuests = matchDraft.roster.map((s) => s.guestId).filter((x): x is string => !!x)
        const eventId = await window.api.calendarSaveMatchEvent!(groupId, {
          ...(editingEvent ? { id: editingEvent.id } : {}),
          kind, title: title.trim(), startsAt: start!.toISOString(), endsAt: end!.toISOString(), notes: notes.trim() || null,
          ...(ids.length ? { attendeeScope: 'custom' as const, attendeeUserIds: ids } : {}),
        }, toMatchInput(matchDraft))
        // Lot 12: the guests of our five, set after the slot (contract § 8.5).
        if (guestsOn && eventId && (slotGuests.length || editingEvent)) await guestAttendanceApi().calendarSetEventGuests!(eventId, slotGuests)
        savedToast()
        onSaved()
        onClose()
        return
      }
      const payload = {
        kind, title: title.trim(), startsAt: start!.toISOString(), endsAt: end!.toISOString(),
        // The « Lier à un scrim existant » select is gone (#49): an existing link is kept as it is.
        notes: notes.trim() || null, linkedScrimId: editingEvent?.linkedScrimId ?? null,
        attendeeScope: oneOnOne ? 'custom' as const : attendeeScope, attendeeUserIds: attendeeIds,
        // Lot 25: the 1:1's sub-type (coaching or interview); ignored by a build without it.
        ...(oneOnOne ? { oneOnOneKind: oneKind } : {}),
        ...(guestsOn && !oneOnOne ? { attendeeGuestIds: [...guestIds].filter((id) => eventGuestList.some((g) => g.guestId === id)) } : {}),
      }
      if (placing && request) {
        // « Confirmer et prévenir » : the event as edited, and the request accepted (Back's RPC when the build has it).
        if (window.api.calendarScheduleRequest) await window.api.calendarScheduleRequest(request.id, { ...payload, attendeeUserIds: attendeeIds })
        else {
          await window.api.calendarCreateEvent(groupId, payload)
          await window.api.calendarSetRequestStatus(request.id, 'accepted')
        }
        toast({ title: t('planning.requests.placed', { name: request.requestedBy ? shortName(request.requestedBy) : '' }), variant: 'gold' })
      } else if (editingEvent) { await window.api.calendarUpdateEvent(editingEvent.id, payload); savedToast() }
      else { await window.api.calendarCreateEvent(groupId, payload); savedToast() }
      invalidateGroupCalendar(groupId) // perf gain 3: every cached copy of the group's calendar refetches
      onSaved()
      onClose()
    } catch (err) {
      toast({ title: t(errorKeyOf(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  /** Audit v2 (07/12): the event created / saved says so (nothing did before). */
  function savedToast() {
    toast({ title: t(editingEvent ? 'planning.saved.updated' : 'planning.saved.created', { title: title.trim() }), variant: 'gold' })
  }

  const remove = async () => {
    if (!editingEvent) return
    setSaving(true)
    try {
      await window.api.calendarDeleteEvent(editingEvent.id)
      invalidateGroupCalendar(groupId)
      onSaved()
      onClose()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const label = 'mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text'
  const requester = placing && request?.requestedBy ? shortName(request.requestedBy) : ''
  const footHint = asking ? t('planning.popup.requestFoot')
    : oneOnOne && pick.length ? t('planning.popup.oneOnOne.onlyThey', { names: pick.map(shortName).join(t('planning.popup.oneOnOne.and')) })
      : matchMode && kind === 'scrim' ? t('planning.popup.scrimFoot')
        : tournamentMode ? (tourSel ? t('tournament.fields.foot', { bo: tDraft.bo.toUpperCase() }) : t('tournament.fields.pickFirst')) : ''
  const submitLabel = asking ? t('planning.requests.send')
    : placing ? t('planning.requests.confirmAndTell', { name: requester })
      : editingEvent ? t('planning.saveEvent', { defaultValue: 'Save' })
        : tournamentMode ? t('tournament.fields.create')
          : matchMode && isMatchKind(kind) ? t(createLabelKey(kind)) : t('planning.popup.submit')

  const titleAndNotes = (
    <>
      {/* Title with inline completion */}
      <section>
        <label className={label} htmlFor="slot-title">{t('planning.popup.titleLabel')}</label>
        <div className="relative rounded-md bg-hextech-black/60">
          {completion && (
            <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center whitespace-pre px-3 text-sm font-medium">
              <span className="invisible">{title}</span>
              <span className="text-hextech-text-dim">{completion.slice(title.length)}</span>
            </div>
          )}
          <input
            id="slot-title"
            ref={titleRef}
            value={title}
            maxLength={120}
            autoComplete="off"
            onChange={(e) => { setTitle(e.target.value); setTitleTouched(true) }}
            onKeyDown={(e) => {
              if ((e.key === 'Tab' || e.key === 'Enter') && completion) { e.preventDefault(); acceptCompletion() }
              else if (e.key === 'Enter') e.preventDefault()
            }}
            placeholder={t('planning.eventTitlePlaceholder', { defaultValue: 'Event title…' })}
            className="relative z-10 h-10 w-full rounded-md border border-hextech-border-dim bg-transparent px-3 text-sm font-medium text-hextech-text-bright outline-none focus:border-hextech-gold"
            aria-describedby={completion ? 'slot-title-hint' : undefined}
          />
        </div>
        {completion && <p id="slot-title-hint" className="mt-1 text-[11px] text-hextech-text-dim">{t('planning.popup.completionHint', { value: completion })}</p>}
      </section>

      <section>
        <label className={label} htmlFor="slot-notes">{asking ? t('planning.requests.why') : t('planning.popup.notes')}</label>
        <Textarea id="slot-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000}
          placeholder={asking ? t('planning.requests.whyPlaceholder') : t('planning.notesPlaceholder', { defaultValue: 'Notes (optional)…' })} />
        {oneOnOne && oneKind === 'interview' && <p className="mt-1 text-[11px] text-hextech-text-dim">{t('planning.popup.oneOnOne.privateNotes')}</p>}
      </section>
    </>
  )

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        className="flex max-h-[92vh] w-[95vw] max-w-[880px] flex-col gap-0 overflow-hidden border-hextech-gold/30 bg-hextech-dark p-0 [&>button.absolute]:hidden"
        onOpenAutoFocus={(e) => {
          returnTo.current = document.activeElement as HTMLElement | null
          // #36: from the "+ New event" button, start on Start; from a grid drag, on Type.
          if (editingEvent) return
          e.preventDefault()
          if (newSlot) startRef.current?.focus()
          else typeRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], button')?.focus()
        }}
        onCloseAutoFocus={(e) => {
          const el = returnTo.current
          returnTo.current = null
          if (el && el !== document.body && el.isConnected) { e.preventDefault(); el.focus() }
        }}
      >
        {/* Audit v2 (07/12): the dialog fits the window — its header and its footer (Annuler / Créer) stay, the body
            between them scrolls (at 1024 × 768 the buttons were under the fold). */}
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Header */}
          <div className="mx-5 mt-5 flex shrink-0 items-start justify-between gap-3 border-b border-hextech-border-dim pb-3">
            <div>
              <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">
                {asking ? t('planning.requests.kicker') : placing ? t('planning.requests.placeKicker', { name: requester }) : `${t('planning.popup.kicker')} // ${start?.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'short' }) ?? ''}`}
              </DialogDescription>
              <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">
                {asking ? t('planning.requests.title') : placing ? t('planning.requests.placeTitle') : editingEvent ? t('planning.popup.editTitle') : t('planning.popup.newTitle', { time: start ? fmt(startMin) : '' })}
              </DialogTitle>
            </div>
            <button onClick={onClose} aria-label={t('common.close')} className="rounded p-1 text-hextech-text hover:bg-hextech-elevated hover:text-hextech-text-bright"><X className="h-4 w-4" /></button>
          </div>

          <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4', tournamentMode ? 'space-y-3' : 'space-y-4')}>
          {tournamentMode && tourSel && !editingEvent && tournaments && <PrefillBanner b={tournaments} t={tourSel} teamName={teamName} events={tEvents} />}
          <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
            {/* ── Left: when, then the type ── */}
            <div className="space-y-4">
              <section>
                <span className={label}>{t('planning.popup.when')}</span>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-hextech-text-dim" htmlFor="slot-day">{t('planning.popup.day')}</label>
                    <Select value={dayKey} onValueChange={setDayKey}>
                      <SelectTrigger id="slot-day" className="w-[180px]"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {dayOptions.map((k) => <SelectItem key={k} value={k}>{dayLabel(k)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-hextech-text-dim" htmlFor="slot-start">{t('planning.popup.start')}</label>
                    <TimeSelect ref={startRef} id="slot-start" value={startMin} to={1425} onChange={changeStart} className="w-[104px]" />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-hextech-text-dim" htmlFor="slot-end">{t('planning.popup.end')}</label>
                    <div className="flex items-center gap-2">
                      <TimeSelect id="slot-end" value={endMin} to={1425} onChange={changeEnd} className="w-[104px]"
                        invalid={endInvalid} describedBy={endInvalid ? 'slot-end-error' : endNextDay ? 'slot-next-day' : freeWindow ? 'slot-free' : undefined} />
                      {endNextDay && <span id="slot-next-day" className="whitespace-nowrap rounded bg-hextech-gold/15 px-1.5 py-0.5 text-xs font-semibold text-hextech-gold">{t('planning.popup.nextDay', { defaultValue: 'le lendemain' })}</span>}
                    </div>
                  </div>
                </div>
                {endInvalid ? (
                  <p id="slot-end-error" role="alert" className="mt-1.5 text-xs text-hextech-red">{t('planning.popup.endBeforeStart', { time: fmt(startMin) })}</p>
                ) : oneOnOneHint ? (
                  <p className={cn('mt-1.5 text-xs', oneOnOneHint.ok ? 'text-hextech-green' : 'text-grave')}>{oneOnOneHint.text}</p>
                ) : freeWindow && starterCount > 0 ? (
                  <p id="slot-free" className="mt-1.5 text-xs text-hextech-green">
                    {t('planning.popup.freeHint', { count: starterCount, from: fmt(hmToMin(freeWindow.startTime)), to: fmt(hmToMin(freeWindow.endTime) || 1440), duration: fmtDuration(endMin - startMin) })}
                  </p>
                ) : null}
              </section>

              <section>
                <span className={label}>{t('planning.popup.type')}</span>
                <div ref={typeRef} className="grid grid-cols-2 gap-2">
                  {MAIN_KINDS.map((k) => <KindTile key={k} chip={k} active={kind === k} onClick={() => pickKind(k)} big />)}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {OTHER_CHIPS.map((c) => (
                    <KindTile key={c} chip={c} onClick={() => pickKind(c)}
                      active={c === 'interview' ? oneOnOne && oneKind === 'interview' : c === 'one_on_one' ? oneOnOne && oneKind === 'coaching' : kind === c} />
                  ))}
                </div>
              </section>

              {/* Duration shortcuts (they set End); a match takes its length from the format, a 1:1 from its type. */}
              {!matchMode && !oneOnOne && !tournamentMode && <section>
                <span className={label}>{t('planning.popup.duration')}</span>
                <div className="grid grid-cols-3 gap-2">
                  {DURATIONS.map((h) => {
                    const active = Math.abs(durationH - h) < 0.01
                    return (
                      <button key={h} type="button" onClick={() => setDuration(h)} aria-pressed={active}
                        className={cn('rounded-md border py-2 font-mono text-xs font-semibold transition-colors',
                          active ? 'border-hextech-gold bg-hextech-gold text-hextech-black' : 'border-hextech-border-dim text-hextech-text-bright hover:border-hextech-border')}>
                        {h}h {start && <span className="font-normal opacity-80">({fmt(startMin)}–{fmt(startMin + h * 60)})</span>}
                      </button>
                    )
                  })}
                </div>
              </section>}
              {/* A Scrim or a Tournoi fills the right column with the match: its title and notes go left. */}
              {(matchMode || tournamentMode) && titleAndNotes}
            </div>

            {/* ── Right: the type's fields, the title, the notes ── */}
            <div className="space-y-4">
              {tournamentMode && tournaments && (
                <TournamentFields b={tournaments} group={group ?? null} draft={tDraft} canManage={canManageTournaments}
                  onChange={(d) => { if (d.bo !== tDraft.bo && !editingEvent) setEndMin(endMinFor(startMin, d.bo)); setTDraft(d) }}
                  onNewTournament={() => onNewTournament?.()} onEditTournament={onEditTournament}
                  roster={starterSlots().map((x) => ({ role: x.role, name: x.name ? x.name.split('#')[0] : null, available: x.available }))} />
              )}
              {matchMode && matchDraft && (
                <MatchEventFields
                  draft={matchDraft}
                  onChange={(u) => setMatchDraft((p) => (p ? (typeof u === 'function' ? u(p) : u) : p))}
                  onFormatChange={(bo) => setEndMin(endMinFor(startMin, bo))}
                  knownOpponents={knownOpponents}
                  members={slotMembers}
                  guests={guestsOn ? eventGuestList : undefined}
                  onCheckRiotId={window.api.riotAccountExists
                    ? (riotId, region) => window.api.riotAccountExists!(riotId, region || 'EUW1').then((r) => r.exists)
                    : undefined}
                  disabled={saving}
                />
              )}

              {oneOnOne && (
                <WithWhom group={staffGroup} members={members as StaffMember[]} myUserId={myUserId} asking={asking} oneKind={oneKind}
                  preselectedId={preselected(oneKind)} pick={pick} onPick={(ids) => { setPick(ids); setPickTouched(true) }}
                  nameOf={nameOfMember} laneOf={(id) => roster.find((r) => r.userId === id)?.role ?? null} freeOn={freeOn} />
              )}

              {!matchMode && !oneOnOne && !tournamentMode && <section>
                <span className={label}>{t('planning.attendees', { defaultValue: 'People concerned' })}</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['whole_team', 'all_players', 'all_staff', 'custom'] as AttendeeScope[]).map((s) => (
                    <button key={s} type="button" onClick={() => setAttendeeScope(s)} aria-pressed={attendeeScope === s}
                      className={cn('rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                        attendeeScope === s ? 'border-hextech-gold bg-hextech-gold text-hextech-black' : 'border-hextech-border-dim text-hextech-text-bright hover:border-hextech-border')}>
                      {t(`planning.attendeeScope.${s}`)}
                    </button>
                  ))}
                </div>
                {guestsOn && eventGuestList.length > 0 && (
                  <div className="mt-2 rounded-md border border-hextech-border-dim p-2" data-event-guests>
                    <p className="mb-1.5 text-[11px] text-hextech-text-dim">
                      <span className="font-semibold text-hextech-text">{t('planning.guests.title')}</span>
                      {' · '}{t('planning.guests.hint')}
                    </p>
                    <ul className="space-y-1">
                      {eventGuestList.map((g) => (
                        <li key={g.guestId}>
                          <label className="flex cursor-pointer items-center gap-2 text-xs">
                            <input type="checkbox" checked={guestIds.has(g.guestId)} onChange={() => toggleGuest(g.guestId)} className="accent-hextech-gold" />
                            <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-rule-strong text-[9px] font-semibold text-ink">{g.name.slice(0, 2).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5"><span className="truncate font-semibold text-hextech-text-bright">{g.name}</span><GuestTag kind={g.kind} /></span>
                              <span className="block text-[10px] text-hextech-text-dim">{g.role ? `${t(`tryouts.roles.${g.role}`, { defaultValue: g.role })} · ` : ''}<NoAccount /></span>
                            </span>
                            <span className="shrink-0 text-[10px] text-hextech-text-dim">{t('planning.guests.noAvailability')}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                    {guestIds.size > 0 && (
                      <p className="mt-1.5 text-[11px] text-hextech-text-dim">
                        {t('planning.guests.warn', { names: eventGuestList.filter((g) => guestIds.has(g.guestId)).map((g) => g.name.split('#')[0]).join(', ') })}
                      </p>
                    )}
                  </div>
                )}
                {attendeeScope === 'custom' && (
                  <div className="mt-2 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto rounded-md border border-hextech-border-dim p-2">
                    {members.map((m) => {
                      const tag = staffGroup ? staffTagOf(staffGroup, m as StaffMember) : null
                      return (
                        <button key={m.userId} type="button" onClick={() => toggleCustomMember(m.userId)} aria-pressed={customIds.has(m.userId)}
                          className={cn('rounded px-2 py-0.5 text-xs', customIds.has(m.userId) ? 'bg-hextech-gold/25 text-hextech-gold-bright ring-1 ring-hextech-gold/50' : 'bg-hextech-elevated text-hextech-text')}>
                          {m.displayName || m.riotId || '—'}
                          <span className="ml-1 text-[10px] text-hextech-text-dim">{tag ? t(`staffTags.tag.${tag}`) : t(`coaching.roles.${m.role}`, { defaultValue: m.role })}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </section>}

              {!matchMode && !tournamentMode && titleAndNotes}

              {asking && <p className="rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs leading-5 text-hextech-text-bright">{t('planning.requests.explain')}</p>}
              {placing && request?.notes && <p className="text-xs text-hextech-text-dim">{t('planning.requests.asked', { name: requester, text: request.notes })}</p>}
            </div>
          </div>

          {editingEvent && SESSION_KINDS.includes(editingEvent.kind) && (
            <Button type="button" variant="outline" className="w-full" onClick={() => navigate(`/team-session/${editingEvent.id}`)}>
              <CalendarClock className="mr-2 h-4 w-4" />{t('planning.openTeamSession', { defaultValue: 'Open team session' })}
            </Button>
          )}

          </div>
          {/* Footer */}
          <div className="mx-5 mb-5 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
            {editingEvent && canDelete ? (
              <Button variant="ghost" onClick={remove} disabled={saving} className="text-hextech-red">
                <Trash2 className="mr-1 h-3.5 w-3.5" />{t('common.delete', { defaultValue: 'Delete' })}
              </Button>
            ) : <span className="min-w-0 flex-1 text-xs text-hextech-text-dim">{footHint}</span>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
              <Button onClick={save} disabled={!canSave || saving} className="font-condensed text-base font-extrabold uppercase tracking-wide">{submitLabel}</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Lot 25 « Avec qui · 2 personnes au plus » (maquettes 51-2, -3, -8): the preselected person (the head coach for a
 * coaching, the referent manager for an interview) with ✕ to replace them, then the second person picked in a list with
 * each one's availability on the slot. A request starts with « Toi ».
 */
function WithWhom({ group, members, myUserId, asking, oneKind, preselectedId, pick, onPick, nameOf, laneOf: lane, freeOn }: {
  group: StaffGroup | null
  members: StaffMember[]
  myUserId: string
  asking: boolean
  oneKind: OneOnOneKind
  preselectedId: string | null
  pick: string[]
  onPick: (ids: string[]) => void
  nameOf: (id: string) => string
  laneOf: (id: string) => string | null
  freeOn: (id: string) => boolean | null
}) {
  const { t } = useTranslation()
  const label = 'mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text'
  const tagOf = (id: string): StaffTag | null => { const m = members.find((x) => x.userId === id); return group && m ? staffTagOf(group, m) : null }
  const roleLabel = (id: string) => {
    const m = members.find((x) => x.userId === id)
    const l = lane(id)
    return l ? t(`team.pool.board.role.${l.toUpperCase()}`, { defaultValue: l }) : m ? t(`coaching.roles.${m.role}`, { defaultValue: m.role }) : ''
  }
  const fixed = asking ? [myUserId] : []
  const chosen = pick.filter((id) => !fixed.includes(id))
  // The list picks the last free place: the second person (or the first once the preselected one was removed).
  const candidates = sortByRole(members.filter((m) => !fixed.includes(m.userId) && !chosen.slice(0, Math.max(0, chosen.length - 1)).includes(m.userId))
    .map((m) => ({ ...m, role: lane(m.userId) ?? (m.role === 'player' ? 'ZZ' : 'ZZZ') })), { roleOf: (x) => x.role }) as unknown as StaffMember[]
  const listSlot = fixed.length + Math.max(0, chosen.length - (chosen.length >= ONE_ON_ONE_MAX - fixed.length ? 1 : 0))
  const choose = (id: string) => {
    const next = [...pick]
    next[Math.min(listSlot, ONE_ON_ONE_MAX - 1)] = id
    onPick(next.filter((x, i, all) => !!x && all.indexOf(x) === i).slice(0, ONE_ON_ONE_MAX))
  }
  const availability = (id: string) => {
    const f = freeOn(id)
    return f === true ? { text: t('planning.popup.oneOnOne.available'), cls: 'text-hextech-green' }
      : f === false ? { text: t('planning.popup.oneOnOne.unavailable'), cls: 'text-grave' }
        : { text: t('planning.popup.oneOnOne.unknown'), cls: 'text-hextech-text-dim' }
  }
  const Avatar = ({ id }: { id: string }) => <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-rule-strong text-[9px] font-bold text-ink">{nameOf(id).slice(0, 2).toUpperCase()}</span>
  const TagPill = ({ id }: { id: string }) => {
    const tag = tagOf(id)
    return tag ? <span className={cn('rounded-full border px-1.5 text-[10px] font-semibold', tag === 'head' ? 'border-side/60 text-side' : tag === 'referent' ? 'border-brand/60 text-brand' : 'border-win/60 text-win')}>{t(`staffTags.tag.${tag}`)}</span> : null
  }
  const rows = pick.slice(0, ONE_ON_ONE_MAX)
  return (
    <section data-testid="with-whom">
      <span className={label}>{t('planning.popup.oneOnOne.title')}</span>
      <div className="space-y-1.5">
        {rows.map((id) => {
          const me = asking && id === myUserId
          const pre = id === preselectedId && !me
          return (
            <div key={id} className="flex h-10 items-center gap-2 rounded-md border border-hextech-border-dim px-2.5 text-xs">
              <span className="w-14 shrink-0 text-hextech-text-dim">{me ? t('planning.popup.oneOnOne.you') : pre ? t(`planning.popup.oneOnOne.role.${oneKind}`) : t('planning.popup.oneOnOne.with')}</span>
              <Avatar id={id} />
              <b className="truncate text-hextech-text-bright">{nameOf(id).split('#')[0]}</b>
              <TagPill id={id} />
              {!pre && !me && <span className="truncate text-hextech-text-dim">{roleLabel(id)}</span>}
              {pre && <span className="text-hextech-text-dim">{t('planning.popup.oneOnOne.preselected')}</span>}
              {!me && (
                <button type="button" onClick={() => onPick(pick.filter((x) => x !== id))} aria-label={t('planning.popup.oneOnOne.remove', { name: nameOf(id) })}
                  className="ml-auto rounded p-0.5 text-hextech-text-dim hover:text-hextech-text-bright"><X className="h-3.5 w-3.5" /></button>
              )}
            </div>
          )
        })}
        {(rows.length < ONE_ON_ONE_MAX || !asking) && (
          <div className="rounded-md border border-hextech-border-dim p-1.5" role="radiogroup" aria-label={t('planning.popup.oneOnOne.with')}>
            <ul className="max-h-40 overflow-y-auto">
              {candidates.map((m) => {
                const on = pick[listSlot] === m.userId || (rows.length === ONE_ON_ONE_MAX && pick[ONE_ON_ONE_MAX - 1] === m.userId)
                const a = availability(m.userId)
                return (
                  <li key={m.userId}>
                    <button type="button" role="radio" aria-checked={on} onClick={() => choose(m.userId)}
                      className={cn('flex h-8 w-full items-center gap-2 rounded px-1.5 text-left text-xs hover:bg-hextech-elevated', on && 'bg-hextech-gold/10')}>
                      <span aria-hidden className={cn('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border', on ? 'border-hextech-gold' : 'border-hextech-text-dim')}>{on && <span className="h-1.5 w-1.5 rounded-full bg-hextech-gold" />}</span>
                      <Avatar id={m.userId} />
                      <b className="truncate text-hextech-text-bright">{nameOf(m.userId).split('#')[0]}</b>
                      <TagPill id={m.userId} />
                      <span className="truncate text-hextech-text-dim">{roleLabel(m.userId)}</span>
                      <span className={cn('ml-auto shrink-0', a.cls)}>{a.text}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}

function KindTile({ chip, active, onClick, big }: { chip: Chip; active: boolean; onClick: () => void; big?: boolean }) {
  const { t } = useTranslation()
  const accent = KIND_STYLE[chip === 'interview' ? 'one_on_one' : chip].accent
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn('flex items-center gap-2 rounded-md border text-left font-mono uppercase transition-colors',
        big ? 'px-3 py-2.5 text-xs font-semibold' : 'px-2 py-1 text-[10px]',
        active ? 'text-hextech-text-bright' : 'border-hextech-border-dim text-hextech-text hover:border-hextech-border')}
      style={active ? { borderColor: accent, backgroundColor: `color-mix(in srgb, ${accent} 18%, transparent)` } : undefined}>
      {big && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />}
      {t(`planning.tag.${chip}`)}
      {chip === 'interview' && <span className="rounded-full border border-hextech-gold/60 px-1 text-[9px] normal-case text-hextech-gold">{t('planning.popup.newBadge')}</span>}
    </button>
  )
}
