import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { laneLabel } from '@/lib/laneLabel'
import { PlayerEvalTab } from '@/components/TeamEval/PlayerEvalTab'
import { laneOf } from '@/lib/teamEval'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { playerProfilePath } from '@/lib/playerProfilePath'
import { Check, ChevronRight, Loader2, Plus, Search, Send, UserRound, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ToggleChip } from '@/components/ui/game-controls'
import { DatePickerChip, isoDay } from '@/components/ui/date-picker'
import './PlayersSection.css'
import { tagLabel } from '@/components/MicroReview/text'
import { localizeDetectedNote, type Translate } from '@/lib/detectedMistakeNote'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/useToast'
import { useLocalizedFundamentals } from '@/lib/constants/useFundamentals'
import { cn } from '@/lib/utils'
import { championLabel } from '@/lib/statsInsights'
import { CommentThread } from '@/components/Coaching/CommentThread'
import { DevPlanCard } from '@/components/Coaching/DevPlanCard'
import { RequestReassessmentButton } from '@/components/Coaching/RequestReassessmentButton'
import { assignedLabels, resolveAssignInput, CUSTOM_OBJECTIVE_MAX, CUSTOM_OBJECTIVE_MIN } from '@/components/Coaching/assignedLabel'
import { PlayerMicroReviewsCard } from '@/components/MicroReview/CoachMicroReviews'
import { collabErrorKey, type AssignedObjective, type Group, type PlayerSessionView } from '@/lib/collab'
import type { StaffNote } from '@/lib/teamOps'
import type { NameOf } from '@/hooks/useCollab'
import { localizeConclusion } from '@/lib/autoConclusion'
import { playsInGroup } from '@/lib/permissions'
import { useGroupTeam } from '@/components/team/GroupTeamGate'
import { PlayerStatusBadge } from '@/components/team/PlayerStatusBadge'
import { useGroupRoster } from '@/hooks/useGroupRoster'
import type { RosterStatus } from '@/lib/rosterCore'
import {
  NOTE_TAGS, composeNote, groupByDay, mainRole, parseNote, playerStatus, reviewStats, topChampions,
  type NoteTag, type SessionDay,
} from '@/lib/playerDossier'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'
import { FramedTabs } from '@/components/ui/framed-tabs'

interface Props {
  staffGroups: Group[]
  myUserId: string
  nameOf: NameOf
}

interface PlayerRef { userId: string; groupId: string; name: string; group: string; lane?: string | null; status?: RosterStatus }

/** Section headings of the dossier (V3: Sofia Sans 16/600, no kicker, no icon). */
const h3 = 't-panel'
/** Layout audit 02/12: a card's own padding (12 × 14 px), never a card in a card. */
const panel = 'rounded-lg border border-rule bg-surface px-3.5 py-3'
type DossierTab = 'plan' | 'journal' | 'notes' | 'eval'
/** Dates on the day: JJ/MM only (lot 3). */
const dayMonth = (v: string | number | null | undefined, lang: string) =>
  (v ? new Date(typeof v === 'number' ? v : Date.parse(v)).toLocaleDateString(lang, { day: '2-digit', month: '2-digit' }) : '—')

/**
 * Coaching › Joueurs, refonte v2 lot 3 (docs/design/refonte-ui/v2/7-coaching-joueurs.png, A-16): three columns —
 * the roster (a dot flags an alert), the dossier (the alert in one sentence, the plan, the assigned goals as a table,
 * the staff notes with their author, the session journal, the micro-reviews) and the action (assign a goal, the next
 * deadline). No tiles, no nested cards. Every feature of the previous dossier stays.
 */
export function PlayersSection({ staffGroups, myUserId, nameOf }: Props) {
  const { t } = useTranslation()
  // 12/12 (DECISIONS « Un seul roster partout »): the players are the roster's (rosterCore), starters AND subs (the
  // user: « un sub ne devrait pas être exclu, il est lui aussi coachable »), in lane order, with the roster's lane.
  // Trials have their own tab (Essais); a guest without an account has no dossier.
  const here = staffGroups.length === 1 ? staffGroups[0] : null
  const { team: groupTeam } = useGroupTeam(here?.id ?? null)
  const groupRoster = useGroupRoster(here?.id ?? null, groupTeam?.members)
  const players = useMemo<PlayerRef[]>(() => {
    if (here && groupRoster.players.length > 0) {
      return groupRoster.players
        .filter((p) => p.userId && p.status !== 'trial')
        .map((p) => ({ userId: p.userId as string, groupId: here.id, name: p.name, group: here.name, lane: p.lane, status: p.status }))
    }
    const seen = new Map<string, PlayerRef>()
    for (const g of staffGroups) {
      for (const m of g.members) {
        // 05/12 (user): a member who plays is listed even when it is me (the owner or a coach who also plays): I can set
        // myself goals and a development plan (the server already allows the staff to, for any member of the group).
        if (playsInGroup(m) && !seen.has(m.userId)) {
          seen.set(m.userId, { userId: m.userId, groupId: g.id, name: m.displayName || m.riotId || '—', group: g.name })
        }
      }
    }
    return [...seen.values()]
  }, [staffGroups, here, groupRoster.players])
  const [selected, setSelected] = useState<string>('')
  const [sp] = useSearchParams()
  const evalOpen = sp.get('ptab') === 'eval'

  useEffect(() => {
    if (!selected && players[0]) setSelected(players[0].userId)
  }, [players, selected])

  // The roster's dots and lanes: every player's shared sessions, fetched together (one call each, in parallel).
  const [roster, setRoster] = useState<Record<string, { alert: boolean; role: string | null }>>({})
  const playerKey = players.map((p) => p.userId).join(',')
  useEffect(() => {
    let alive = true
    Promise.all(players.map(async (p) => {
      try {
        const s = await window.api.collabPlayerSessions(p.userId)
        const st = playerStatus(groupByDay(s), reviewStats(s))
        return [p.userId, { alert: st.tone === 'warn', role: mainRole(s) }] as const
      } catch { return [p.userId, { alert: false, role: null }] as const }
    })).then((rows) => { if (alive) setRoster(Object.fromEntries(rows)) })
    return () => { alive = false }
  }, [playerKey]) // eslint-disable-line react-hooks/exhaustive-deps -- the players' ids are the input

  const player = players.find((p) => p.userId === selected)

  if (players.length === 0) {
    return <p className="py-6 text-sm text-ink">{t('coaching.players.none')}</p>
  }

  // Layout audit 02/12 (mock-ups 43-coaching-joueurs-*): the roster is a row of chips above the dossier (it was a side
  // column stretched over 2 464 px), the dossier is in 3 tabs.
  return (
    // 12/12: the Évaluation tab fills the area (its grid scrolls inside), the other tabs keep their flow.
    <div className={evalOpen ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'} data-testid="coaching-players">
      {(() => { const rosterNav = (
      // DECISIONS 10/12 « Onglets »: the roster is the shared framed tabs, not pills.
      <nav aria-label={t('coachingV2.rosterLabel')} className="flex flex-wrap items-center gap-1.5">
        <span className="t-meta mr-1">{t('coachingV2.roster', { count: players.length })}</span>
        <FramedTabs wrap label={t('coachingV2.rosterLabel')} value={selected} onChange={setSelected}
          items={players.map((p) => {
            const info = roster[p.userId]
            return {
              id: p.userId,
              testId: `roster-${p.userId}`,
              label: p.name,
              trail: (
                <>
                  <span className="font-normal text-ink-low">{[laneLabel(p.lane !== undefined ? p.lane : info?.role), players.some((x) => x.group !== p.group) ? p.group : null].filter(Boolean).join(' · ')}</span>
                  {p.status === 'sub' && <PlayerStatusBadge status="sub" />}
                  {info?.alert && (
                    <span className="h-2 w-2 shrink-0 rounded-full bg-fatale" title={t('coachingV2.alertDot')}>
                      <span className="sr-only">{t('coachingV2.alertDot')}</span>
                    </span>
                  )}
                </>
              ),
            }
          })} />
      </nav>
      ); return player ? <PlayerView key={player.userId} player={player} group={staffGroups.find((g) => g.id === player.groupId) ?? null} myUserId={myUserId} nameOf={nameOf} roster={rosterNav} /> : rosterNav })()}
    </div>
  )
}

function PlayerView({ player, group, myUserId, nameOf, roster }: { player: PlayerRef; group: Group | null; myUserId: string; nameOf: NameOf; roster: React.ReactNode }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const fundamentals = useLocalizedFundamentals()
  const allObjectives = useMemo(() => fundamentals.flatMap((c) => c.fundamentals.map((f) => ({ id: f.id, label: f.label }))), [fundamentals])
  const label = useCallback((id: string) => allObjectives.find((o) => o.id === id)?.label ?? id, [allObjectives])

  const [sessions, setSessions] = useState<PlayerSessionView[] | null>(null)
  const [assignments, setAssignments] = useState<AssignedObjective[]>([])

  const load = useCallback(async () => {
    try {
      const [s, a] = await Promise.all([
        window.api.collabPlayerSessions(player.userId),
        window.api.collabListAssignments(player.userId, true),
      ])
      setSessions(s)
      setAssignments(a)
    } catch (err) {
      setSessions([])
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }, [player.userId, t, toast])

  useEffect(() => { load() }, [load])
  // 29/11: another member's change (Realtime), the window coming back, or 2 min while Realtime is down.
  useSharedDataRefresh(['coaching'], load, { groupId: player.groupId })

  const list = useMemo(() => sessions ?? [], [sessions])
  const stats = reviewStats(list)
  const days = useMemo(() => groupByDay(list), [list])
  const status = playerStatus(days, stats)
  const role = laneLabel(mainRole(list))
  const champs = topChampions(list)
  const [params, setParams] = useSearchParams()
  const tab: DossierTab = (['plan', 'journal', 'notes', 'eval'] as const).find((x) => x === params.get('ptab')) ?? 'plan'
  // 07/12 (audit v2: a 200 px hole beside the taller composer at 1920): the composer opens inside the objectives panel.
  const [assigning, setAssigning] = useState(false)
  const setTab = (x: DossierTab) => setParams((p) => { const n = new URLSearchParams(p); n.set('ptab', x); return n }, { replace: true })
  const open = assignments.filter((a) => a.status === 'open')
  const nextDue = open.filter((a) => a.dueDate).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0]

  const meta = [
    role,
    stats.games ? t('coachingV2.reviewRate', { pct: stats.pct, reviewed: stats.reviewed, games: stats.games }) : null,
    champs.length ? champs.map(championLabel).join(', ') : null,
  ].filter(Boolean)

  const tabs: Array<{ id: DossierTab; label: string }> = [
    { id: 'plan', label: t('coachingV2.tabs.plan') },
    { id: 'journal', label: t('coachingV2.tabs.journal', { count: days.length }) },
    { id: 'notes', label: t('coachingV2.tabs.notes') },
    // 12/12: the team-play evaluation (docs/notes/eval-joueurs/).
    ...(group ? [{ id: 'eval' as const, label: t('teamEval.tab') }] : []),
  ]

  return (
    <div className={cn('min-w-0', tab === 'eval' ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3')} data-testid="player-dossier">
      {/* One line: the player, their lane, review discipline and champions; the alert (or the status) on the right. */}
      {/* Audit 10/12 (Divers): the status keeps clear of the panel's scrollbar. */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pr-3">
        {roster}
        <span className="text-[13px] text-ink"><b className="font-semibold text-ink-hi">{player.name}</b> · {meta.join(' · ') || player.group}</span>
        {/* 07/12 (DECISIONS 07/12 « Profil joueur »): the player's profile, their tournaments and scrims all teams together. */}
        <Link to={playerProfilePath(player.userId, { name: player.name })} data-testid="player-open-profile"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-rule px-2 text-xs font-semibold text-ink hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          <UserRound className="h-3.5 w-3.5" aria-hidden />{t('playerProfile.open')}
        </Link>
        {/* 10/12 (DECISIONS « Réévaluation des fondamentaux »): a task for the player, closed once they have done it. */}
        <RequestReassessmentButton groupId={player.groupId} playerId={player.userId} playerName={player.name} />
        {status.tone === 'warn' ? (
          <p className="ml-auto flex items-center gap-2 text-[13px] font-medium text-ink-hi" role="status" data-testid="player-alert">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-fatale" />
            {t('coaching.dossier.status.alert', { date: dayMonth(status.date, i18n.language), games: status.games })}
          </p>
        ) : (
          <p className="ml-auto text-[13px] font-medium text-ink-low" title={t('coaching.players.desc')}>
            {t(`coaching.dossier.status.${status.key}`, { date: dayMonth(status.date, i18n.language), games: status.games, pct: status.pct })}
          </p>
        )}
      </header>

      <div role="tablist" aria-label={t('coachingV2.tabs.label')} className="flex gap-1 border-b border-rule">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors', tab === x.id ? 'border-[var(--series-gold)] text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'plan' && (
        <div className="space-y-3">
          <section className={panel}><DevPlanCard groupId={player.groupId} playerId={player.userId} mode="staff" bare /></section>
          {/* 07/12 (user: « réorganiser différemment »): the assigned objectives as cards; « Assigner un objectif » opens
              its composer in the same panel (audit v2: beside the list it left a hole at 1920). */}
          <section className={cn(panel, 'flex flex-col gap-3')}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1"><AssignedTable assignments={assignments} label={label} onChanged={load} /></div>
                <Button size="sm" variant={assigning ? 'ghost' : 'default'} className="shrink-0 gap-1.5" aria-expanded={assigning} aria-controls="assign-composer" onClick={() => setAssigning((v) => !v)}>
                  {assigning ? <X className="h-3.5 w-3.5" aria-hidden /> : <Plus className="h-3.5 w-3.5" aria-hidden />}
                  {assigning ? t('common.cancel') : t('coachingV2.assignTitle')}
                </Button>
              </div>
              {assigning && (
                <div id="assign-composer" className="border-t border-rule pt-3">
                  <AssignForm player={player} objectives={allObjectives} onChanged={() => { setAssigning(false); load() }} />
                </div>
              )}
              <p className="mt-auto border-t border-rule pt-2 text-[13px] text-ink-low" data-testid="player-actions">
                {t('coachingV2.nextDue')} :{' '}
                {nextDue ? <b className="font-semibold text-ink-hi">{dayMonth(nextDue.dueDate, i18n.language)} · {assignedLabels(nextDue, label).join(', ')}</b> : t('coaching.dossier.noDue')}
              </p>
          </section>
        </div>
      )}
      {tab === 'journal' && (
        <section className={panel}>
          {sessions === null ? <Loader2 className="h-5 w-5 animate-spin text-ink-low" aria-hidden />
            : <SessionJournal days={days} label={label} player={player} myUserId={myUserId} nameOf={nameOf} />}
        </section>
      )}
      {tab === 'eval' && group && (
        <PlayerEvalTab group={group} player={{ userId: player.userId, name: player.name }} lane={laneOf(player.lane ?? mainRole(list))} myUserId={myUserId} nameOf={nameOf} />
      )}
      {tab === 'notes' && (
        <div className="space-y-3">
          <section className={panel}><StaffNotesCard groupId={player.groupId} playerId={player.userId} playerName={player.name} nameOf={nameOf} /></section>
          <section className={panel}><PlayerMicroReviewsCard playerId={player.userId} groupId={player.groupId} bare /></section>
        </div>
      )}
    </div>
  )
}

/* ─── Assigned goals: cards (07/12, the state and the due date on each, a click on the state switches it) ─── */

function AssignedTable({ assignments, label, onChanged }: { assignments: AssignedObjective[]; label: (id: string) => string; onChanged: () => void }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const visible = assignments.filter((a) => a.status !== 'dismissed')
  const today = new Date().toISOString().slice(0, 10)

  const toggle = async (a: AssignedObjective) => {
    try {
      await window.api.collabSetAssignmentStatus(a.id, a.status === 'done' ? 'open' : 'done')
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    }
  }

  return (
    <section data-testid="assigned-goals">
      <h3 className={h3}>{t('coachingV2.assigned')}</h3>
      {visible.length === 0 ? (
        <p className="mt-2 text-sm text-ink">{t('coachingV2.noAssigned')}</p>
      ) : (
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {visible.map((a) => {
            const done = a.status === 'done'
            const late = !done && !!a.dueDate && a.dueDate.slice(0, 10) < today
            const state = done ? 'done' : late ? 'late' : 'open'
            return (
              <li key={a.id} className="ao-card" data-state={state}>
                <div className="flex items-start gap-2">
                  <span className="min-w-0 flex-1 text-sm font-semibold text-ink-hi">{assignedLabels(a, label).join(', ')}</span>
                  {a.dueDate && <span className="ao-due" title={t('coachingV2.col.due')}>{dayMonth(a.dueDate, i18n.language)}</span>}
                </div>
                {a.note && <p className="text-[13px] text-ink">{a.note}</p>}
                {/* The state switches done / open on a click, like before. */}
                <button type="button" onClick={() => void toggle(a)} title={t('coaching.assign.toggleHint')} className="ao-state">
                  {done && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {done ? t('coachingV2.state.done') : late ? t('coachingV2.state.late') : t('coachingV2.state.open')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* ─── Assign a goal (the action column) ─── */

function AssignForm({ player, objectives, onChanged }: { player: PlayerRef; objectives: Array<{ id: string; label: string }>; onChanged: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  // 03/12 (« Objectif personnalisé à assigner »): the coach writes the objective; « Liste » fills the field with one of
  // the existing objectives (its id is kept while the text is unchanged, else it becomes a custom objective).
  const [objective, setObjective] = useState('')
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!listOpen) return
    const close = (e: MouseEvent) => { if (!listRef.current?.contains(e.target as Node)) setListOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [listOpen])
  const [note, setNote] = useState('')
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState<false | 'empty' | 'tooShort'>(false)
  const presets = t('coaching.assign.presets', { returnObjects: true }) as string[]

  const assign = async () => {
    const what = resolveAssignInput(objective, objectives, pickedId)
    if (what === 'empty' || what === 'tooShort') { setMissing(what); return }
    setBusy(true)
    try {
      await window.api.collabAssignObjective({ groupId: player.groupId, playerId: player.userId, objectiveIds: what.objectiveIds, customLabel: what.customLabel, note: note.trim() || null, dueDate: due || null })
      setObjective(''); setPickedId(null); setNote(''); setDue('')
      toast({ title: t('coaching.assign.sent'), variant: 'gold' })
      onChanged()
    } catch (err) {
      toast({ title: t(collabErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  // 07/12 (user: « formulaire encore trop générique »): a small composer card in four steps — the objective (typed, or
  // picked from the list), the instruction (the suggestion chips fill it), the due date as chips (this week, in 2 weeks,
  // or a calendar), then « Assigner à … ».
  const endOfWeek = (() => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return isoDay(d) })()
  const inTwoWeeks = (() => { const d = new Date(); d.setDate(d.getDate() + 14); return isoDay(d) })()
  const dueChoice = due === '' ? 'none' : due === endOfWeek ? 'week' : due === inTwoWeeks ? 'two' : 'pick'
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!busy) void assign() }} noValidate data-testid="assign-form" className="ao-composer">
      <h3 className={h3}>{t('coachingV2.assignTitle')}</h3>
      <div className="ao-step">
        <Label htmlFor="assign-objective" className="ao-step-label"><span>1</span>{t('coaching.assign.stepObjective')}</Label>
        <div ref={listRef} className="relative flex items-center">
          <Input id="assign-objective" value={objective} maxLength={CUSTOM_OBJECTIVE_MAX} aria-invalid={missing ? true : undefined} placeholder={t('coaching.assign.write')}
            onChange={(e) => { setObjective(e.target.value); setMissing(false) }} className="h-9 rounded-r-none border-rule-strong bg-ground/60" />
          <Button type="button" variant="outline" className="h-9 shrink-0 rounded-l-none border-l-0 px-3" aria-haspopup="listbox" aria-expanded={listOpen}
            onClick={() => setListOpen((o) => !o)} onKeyDown={(e) => { if (e.key === 'Escape') setListOpen(false) }}>
            {t('coaching.assign.list')}
          </Button>
          {listOpen && (
            <ul role="listbox" aria-label={t('coaching.assign.list')} className="absolute left-0 top-full z-dropdown mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-rule-strong bg-surface py-1 shadow-menu">
              {objectives.map((o) => (
                <li key={o.id} role="option" aria-selected={pickedId === o.id && objective === o.label}>
                  <button type="button" className="w-full px-3 py-1.5 text-left text-[13px] text-ink hover:bg-raised hover:text-ink-hi"
                    onClick={() => { setObjective(o.label); setPickedId(o.id); setMissing(false); setListOpen(false) }}>{o.label}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {missing && <p role="alert" className="text-xs font-medium text-fatale">{t(missing === 'tooShort' ? 'coaching.assign.tooShort' : 'coachingV2.pickFirst', { min: CUSTOM_OBJECTIVE_MIN })}</p>}
      </div>
      <div className="ao-step">
        <Label htmlFor="assign-note" className="ao-step-label"><span>2</span>{t('coaching.assign.stepInstruction')}</Label>
        <Textarea id="assign-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} placeholder={t('coaching.assign.notePlaceholder')}
          className="min-h-0 resize-none border-rule-strong bg-ground/60 text-[13px]" />
        {Array.isArray(presets) && presets.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('coaching.assign.suggestions')}>
            {presets.map((p) => <ToggleChip key={p} pressed={note === p} onPressedChange={() => setNote(note === p ? '' : p)}>{p}</ToggleChip>)}
          </div>
        )}
      </div>
      <div className="ao-step">
        <span id="assign-due-label" className="ao-step-label"><span>3</span>{t('coaching.assign.due')}</span>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-labelledby="assign-due-label">
          <ToggleChip pressed={dueChoice === 'none'} onPressedChange={() => setDue('')}>{t('coaching.assign.dueNone')}</ToggleChip>
          <ToggleChip pressed={dueChoice === 'week'} onPressedChange={() => setDue(endOfWeek)}>{t('coaching.assign.dueThisWeek')}</ToggleChip>
          <ToggleChip pressed={dueChoice === 'two'} onPressedChange={() => setDue(inTwoWeeks)}>{t('coaching.assign.dueTwoWeeks')}</ToggleChip>
          <DatePickerChip value={dueChoice === 'pick' ? due : ''} onChange={setDue} label={t('coaching.assign.duePick')} pressed={dueChoice === 'pick'} />
        </div>
      </div>
      <Button type="submit" className="h-10 w-full gap-1.5 font-semibold" disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
        {t('coaching.assign.titleFor', { name: player.name })}
      </Button>
    </form>
  )
}

/* ─── Session journal ─── */

type DayFilter = 'all' | 'incomplete' | 'complete'
/** 05/12 (user): a period filter, « le dernier mois » by default, « Tout » shows every day. */
type DayPeriod = 'month' | 'quarter' | 'all'
const PERIOD_DAYS: Record<Exclude<DayPeriod, 'all'>, number> = { month: 30, quarter: 90 }

/** The journal's days within the period (ending now). */
function daysInPeriod(days: SessionDay[], period: DayPeriod, now = Date.now()): SessionDay[] {
  if (period === 'all') return days
  const from = now - PERIOD_DAYS[period] * 86_400_000
  return days.filter((d) => d.date >= from)
}

function SessionJournal({ days, label, player, myUserId, nameOf }: {
  days: SessionDay[]
  label: (id: string) => string
  player: PlayerRef
  myUserId: string
  nameOf: NameOf
}) {
  const { t, i18n } = useTranslation()
  const [filter, setFilter] = useState<DayFilter>('all')
  const [period, setPeriod] = useState<DayPeriod>('month')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<string | null>(days[0]?.key ?? null)

  const shown = daysInPeriod(days, period).filter((d) => {
    if (filter === 'incomplete' && d.status === 'complete') return false
    if (filter === 'complete' && d.status !== 'complete') return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    const date = new Date(d.date).toLocaleDateString(i18n.language).toLowerCase()
    return date.includes(q) || d.objectiveIds.some((id) => label(id).toLowerCase().includes(q)) || d.customObjectives.some((o) => o.text.toLowerCase().includes(q))
  })

  return (
    <section data-testid="session-journal">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className={h3}>{t('coaching.journal.kicker')} <span className="font-medium text-ink-low">· {t('coaching.journal.title', { count: shown.length })}</span></h3>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-md border border-rule-strong p-0.5" role="group" aria-label={t('coaching.journal.period.label')}>
            {(['month', 'quarter', 'all'] as DayPeriod[]).map((p) => (
              <button key={p} type="button" onClick={() => setPeriod(p)} aria-pressed={period === p}
                className={cn('h-7 rounded px-2.5 text-xs font-medium', period === p ? 'bg-raised font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>
                {t(`coaching.journal.period.${p}`)}
              </button>
            ))}
          </div>
          <div className="flex rounded-md border border-rule-strong p-0.5" role="group" aria-label={t('coaching.journal.kicker')}>
            {(['all', 'incomplete', 'complete'] as DayFilter[]).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
                className={cn('h-7 rounded px-2.5 text-xs font-medium', filter === f ? 'bg-raised font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>
                {t(`coaching.journal.filter.${f}`)}
              </button>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-low" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('coaching.journal.search')} aria-label={t('coaching.journal.search')} className="h-8 w-44 pl-7 text-xs" />
          </div>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="mt-3 text-sm text-ink">{days.length ? t('coaching.journal.noMatch') : t('coaching.players.noData')}</p>
      ) : (
        <ul className="mt-3 border-t border-rule">
          {shown.map((day) => {
            const isOpen = open === day.key
            const tone = day.status === 'alert' ? 'text-fatale' : day.status === 'complete' ? 'text-win' : 'text-grave'
            return (
              <li key={day.key} className="border-b border-rule">
                <button type="button" className="flex w-full flex-wrap items-center gap-3 py-2.5 text-left hover:bg-raised" onClick={() => setOpen(isOpen ? null : day.key)} aria-expanded={isOpen}>
                  <ChevronRight className={cn('h-4 w-4 shrink-0 text-ink-low', isOpen && 'rotate-90')} aria-hidden />
                  <span className="w-12 shrink-0 text-[13px] font-medium tabular-nums text-ink-hi">{dayMonth(day.date, i18n.language)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">
                    {day.objectiveIds.length || day.customObjectives.length
                      ? [...day.objectiveIds.map(label), ...day.customObjectives.map((o) => o.text)].join(' · ')
                      : <span className="font-medium text-fatale">{t('coaching.journal.autopilot')}</span>}
                  </span>
                  <span className={cn('shrink-0 text-[13px] font-semibold tabular-nums', tone)}>{t('coaching.journal.counts', { games: day.games, reviews: day.reviews })}</span>
                </button>
                {isOpen && (
                  <div className="space-y-2 pb-3 pl-7">
                    {day.sessions.map((s) => s.sessionConclusion && <p key={s.id} className="text-sm italic text-ink">« {localizeConclusion(s.sessionConclusion, t)} »</p>)}
                    {/* Layout audit 02/12: the day's games side by side, each with a one-line comment composer. */}
                    <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                    {day.sessions.flatMap((s) => s.games).map((g) => (
                      <div key={g.id} className="min-w-0 space-y-1.5 rounded-md border border-rule p-2.5">
                        <div className="flex flex-wrap items-baseline gap-2.5 text-[13px]">
                          <span className={cn('font-semibold', g.win ? 'text-win' : 'text-fatale')}>{g.win ? t('coaching.journal.w') : t('coaching.journal.l')}</span>
                          <span className="font-semibold text-ink-hi">{championLabel(g.champion)}</span>
                          <span className="font-medium tabular-nums text-ink-hi">{g.kills}/{g.deaths}/{g.assists}</span>
                          {g.role && <span className="font-medium text-ink-low">{laneLabel(g.role)}</span>}
                          {!g.review && <span className="ml-auto font-medium text-grave">{t('coaching.players.noReview')}</span>}
                        </div>
                        {g.review && (
                          <>
                            {g.review.freeText && <p className="whitespace-pre-wrap text-sm text-ink">{g.review.freeText}</p>}
                            {g.review.timelineNotes.length > 0 && (
                              <ul className="space-y-0.5 text-[13px] text-ink">
                                {/* Chief 02/12: the notes the app prefilled (micro-review moments: tagSlug) in the coach's language, in game-time order. */}
                                {sortByClock(g.review.timelineNotes).map((n, i) => <li key={i}><span className="inline-block w-11 font-medium tabular-nums text-ink-low">{n.time}</span>{(n as { tagSlug?: string | null }).tagSlug ? tagLabel(t, (n as { tagSlug?: string | null }).tagSlug, n.note) : localizeDetectedNote(n.note, t as Translate)}</li>)}
                              </ul>
                            )}
                            {Object.keys(g.review.kpiScores).length > 0 && (
                              <p className="text-[13px] text-ink">{Object.entries(g.review.kpiScores).map(([k, v]) => `${k} ${v}/10`).join(' · ')}</p>
                            )}
                            <CommentThread compact reviewId={g.review.id} playerId={player.userId} groupId={player.groupId} gameId={g.id} myUserId={myUserId} authorName={nameOf} />
                          </>
                        )}
                      </div>
                    ))}
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* ─── Private staff notes (« Notes 1:1 », with their author) ─── */

/** Staff-private notes (RLS-enforced: the player this is about can never read these). */
function StaffNotesCard({ groupId, playerId, playerName, nameOf }: { groupId: string; playerId: string; playerName: string; nameOf: NameOf }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [notes, setNotes] = useState<StaffNote[] | null>(null)
  const [body, setBody] = useState('')
  const [tag, setTag] = useState<NoteTag>('followup')
  const [adding, setAdding] = useState(false)
  const [writing, setWriting] = useState(false)

  const load = useCallback(async () => {
    try { setNotes(await window.api.staffNotesList(groupId, playerId)) }
    catch (err) { setNotes([]); toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }, [groupId, playerId, t, toast])

  useEffect(() => { load() }, [load])
  useSharedDataRefresh(['coaching'], load, { groupId })

  const add = async () => {
    if (!body.trim()) return
    setAdding(true)
    try { await window.api.staffNotesAdd(groupId, playerId, composeNote(tag, body.trim())); setBody(''); setWriting(false); await load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
    finally { setAdding(false) }
  }
  const remove = async (id: string) => {
    try { await window.api.staffNotesDelete(id); await load() }
    catch (err) { toast({ title: t(collabErrorKey(err)), variant: 'destructive' }) }
  }

  return (
    <section data-testid="staff-notes">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={h3}>{t('coaching.staffNotes.title')}</h3>
        {!writing && <button type="button" onClick={() => setWriting(true)} className="text-[13px] font-semibold text-brand underline-offset-4 hover:underline">{t('coachingV2.addNote')}</button>}
      </div>
      <p className="mt-1 text-xs font-medium text-ink-low">{t('coaching.staffNotes.hint')}</p>

      {writing && (
        <div className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('coaching.staffNotes.tagLabel')}>
            {NOTE_TAGS.map((x) => (
              <button key={x} type="button" onClick={() => setTag(x)} aria-pressed={tag === x}
                className={cn('h-7 rounded border px-2.5 text-xs font-medium', tag === x ? 'border-rule-strong bg-raised text-ink-hi' : 'border-rule text-ink hover:text-ink-hi')}>
                {t(`coaching.staffNotes.tag.${x}`)}
              </button>
            ))}
          </div>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={4000} autoFocus placeholder={t('coaching.staffNotes.placeholder')} aria-label={t('coaching.staffNotes.placeholder')} />
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={() => void add()} disabled={adding}>
              {adding && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden />}{t('coaching.staffNotes.add')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setWriting(false); setBody('') }}>{t('common.cancel')}</Button>
          </div>
          <p className="text-xs font-medium text-ink-low">{t('coaching.staffNotes.commentHint')}</p>
        </div>
      )}

      {notes === null ? (
        <Loader2 className="mt-3 h-4 w-4 animate-spin text-ink-low" aria-hidden />
      ) : notes.length === 0 ? (
        <p className="mt-3 text-sm text-ink">{t('coaching.staffNotes.empty', { name: playerName })}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {notes.map((n) => {
            const { tag: nTag, text } = parseNote(n.body)
            return (
              <li key={n.id} className="group">
                <p className="flex items-center gap-2 text-xs font-medium text-ink-low">
                  <span className="tabular-nums">{dayMonth(n.createdAt, i18n.language)}</span>
                  <span>·</span>
                  <span>{nameOf(n.createdBy)}</span>
                  {nTag && <><span>·</span><span>{t(`coaching.staffNotes.tag.${nTag}`)}</span></>}
                  <button type="button" onClick={() => void remove(n.id)} aria-label={t('common.delete')} title={t('common.delete')}
                    className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-ink-low opacity-0 transition-opacity hover:text-fatale focus:opacity-100 group-hover:opacity-100">
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-ink-hi">{text}</p>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Timeline notes in game-time order ("5:30" before "17:19"), the untimed ones last. */
function sortByClock<T extends { time: string }>(notes: T[]): T[] {
  const sec = (time: string) => { const m = time?.match(/^(\d+):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : Number.MAX_SAFE_INTEGER }
  return [...notes].sort((a, b) => sec(a.time) - sec(b.time))
}
