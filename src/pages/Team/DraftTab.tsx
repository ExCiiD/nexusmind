import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { championDisplayName } from '@/lib/championDisplay'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui/card'
import { Chip } from '@/components/ui/chip'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { Save, Copy, Plus, Trash2, Search, X, Ban, Users, Target, AlertTriangle, Flame, Crown, Crosshair, MessageSquare, Sparkles } from 'lucide-react'
import { DiscussionThread } from '@/components/team/DiscussionThread'
import { Link, useSearchParams } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useAllChampions, type ChampionMeta } from '@/hooks/useAllChampions'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import type { DraftPrep, Team, TeamMember, ChampionPoolEntry } from '@/lib/ipc'
import { championPlaysRole, getChampionRoles, ROLES, ROLE_LABEL_SHORT, type Role } from '@/lib/championRoles'
import {
  buildTeamThreatMap as buildTeamThreatMapCore,
  buildPrioPickMap,
  withPrioPicks,
  TIER_RANK,
  isTier,
  type ThreatLevel,
  type ChampionThreat,
  type ThreatPoolMember,
} from '@/lib/threatCore'
import { TIER_COLOR } from '@/lib/poolView'
import type { NameOf } from '@/hooks/useCollab'
import { nf, fmtDate } from '@/lib/format'
import { roleRank } from '@/lib/roleOrder'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { useTrialPools } from '@/pages/Team/TrialPoolSection'
import { PlayerStatusBadge } from '@/components/team/PlayerStatusBadge'
import { useProfileLaneOf } from '@/hooks/useGroupRoster'
import { buildLaneCandidates, DRAFT_LANES, laneOf as draftLaneOf, lineupStorageKey, parseLineup, resolveLineup, type DraftLane, type LaneCandidate, type Lineup } from '@/lib/draftLineupCore'
import { extraLanesOf, handPoolRoles, loadGroupPoolRoles, loadManualPoolRoles } from '@/lib/poolRolesCore'

export type { ThreatLevel, ChampionThreat }

// ──────────────────────────────────────────────────────────────────────────
// Threat analysis — surfaces "dangerous" opponent picks in the draft grid.
// The actual tier/threat rules (what counts as red/orange/yellow/prioPick,
// the role-swap guard, the per-player gate on "flex threat") live in the
// shared, pure src/lib/threatCore.ts (E12) so scouting, auto-fill and this
// grid can never drift apart. This file only adapts TeamMember → the
// narrow shape threatCore needs, and renders the result.
// ──────────────────────────────────────────────────────────────────────────

/** Adapts a desktop TeamMember (with its ChampionPoolEntry[] pool) to the
 *  narrow ThreatPoolMember shape threatCore operates on. */
function toThreatMember(member: TeamMember): ThreatPoolMember {
  return {
    displayName: member.displayName,
    role: member.role,
    champPool: (member.champPool ?? []).map((e) => ({
      championKey: e.championKey,
      role: e.role,
      games: e.playRate ?? 0,
      winRate: e.winRate ?? null,
      masteryPoints: e.masteryPoints ?? null,
      kda: e.kda ?? null,
      tier: e.tier,
      firstPlayedAt: e.firstPlayedAt ? new Date(e.firstPlayedAt).getTime() : null,
    })),
  }
}

function buildTeamThreatMap(team: Team | null): Map<string, ChampionThreat> {
  if (!team?.members) return new Map()
  return buildTeamThreatMapCore({ members: team.members.map(toThreatMember) })
}

/** Tailwind classes for each threat tier — applied as the border ring on
 *  champion icons. "played" intentionally has no ring: it's explicitly
 *  "not a real threat yet", so it must not visually compete with the real
 *  signals. Kept side-by-side so the visual identity is easy to tweak (and
 *  Tailwind's purge picks up every class). */
const THREAT_RING: Record<ThreatLevel, string> = {
  prioPick: 'ring-2 ring-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,0.8)]',
  red:      'ring-2 ring-red-500 shadow-[0_0_10px_rgba(239,68,68,0.7)]',
  orange:   'ring-2 ring-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.55)]',
  yellow:   'ring-2 ring-yellow-300/90 shadow-[0_0_8px_rgba(253,224,71,0.5)]',
  new:      'ring-2 ring-teal-300/80',
  played:   '',
}

/** Inline icon used inside threat tooltips. Saves duplicating the icon
 *  switch in three different render functions. `null` for "played" — no
 *  badge, see THREAT_RING comment above. */
function ThreatBadge({ level }: { level: ThreatLevel }) {
  if (level === 'prioPick') return <Crosshair className="h-3 w-3 text-fuchsia-300" />
  if (level === 'red') return <Flame className="h-3 w-3 text-red-400" />
  if (level === 'orange') return <Crown className="h-3 w-3 text-orange-300" />
  if (level === 'yellow') return <AlertTriangle className="h-3 w-3 text-yellow-300" />
  if (level === 'new') return <Sparkles className="h-3 w-3 text-teal-300" />
  return null
}

// Pro draft order — flat 20-slot sequence used to label each slot (B1..B20)
// and to drive auto-advance after a pick.
type Side = 'blue' | 'red'
type SlotType = 'pick' | 'ban'
interface DraftSlot {
  side: Side
  type: SlotType
  index: number // 0-4 within its side+type group
  order: number // 1-20 global order
}

const DRAFT_SEQUENCE: DraftSlot[] = [
  { side: 'blue', type: 'ban', index: 0, order: 1 },
  { side: 'red',  type: 'ban', index: 0, order: 2 },
  { side: 'blue', type: 'ban', index: 1, order: 3 },
  { side: 'red',  type: 'ban', index: 1, order: 4 },
  { side: 'blue', type: 'ban', index: 2, order: 5 },
  { side: 'red',  type: 'ban', index: 2, order: 6 },
  { side: 'blue', type: 'pick', index: 0, order: 7 },
  { side: 'red',  type: 'pick', index: 0, order: 8 },
  { side: 'red',  type: 'pick', index: 1, order: 9 },
  { side: 'blue', type: 'pick', index: 1, order: 10 },
  { side: 'blue', type: 'pick', index: 2, order: 11 },
  { side: 'red',  type: 'pick', index: 2, order: 12 },
  { side: 'red',  type: 'ban', index: 3, order: 13 },
  { side: 'blue', type: 'ban', index: 3, order: 14 },
  { side: 'red',  type: 'ban', index: 4, order: 15 },
  { side: 'blue', type: 'ban', index: 4, order: 16 },
  { side: 'red',  type: 'pick', index: 3, order: 17 },
  { side: 'blue', type: 'pick', index: 3, order: 18 },
  { side: 'blue', type: 'pick', index: 4, order: 19 },
  { side: 'red',  type: 'pick', index: 4, order: 20 },
]

/**
 * Each slot now holds an ARRAY of candidate champions (priority-ordered).
 * Empty array = no candidates yet. The first entry is the "leading pick"
 * used for the composition summary and the used-champ deduplication.
 */
type SlotOptions = string[]
interface DraftState {
  bluePicks: SlotOptions[]
  blueBans: SlotOptions[]
  redPicks: SlotOptions[]
  redBans: SlotOptions[]
}

function emptyDraft(): DraftState {
  const five = (): SlotOptions[] => [[], [], [], [], []]
  return { bluePicks: five(), blueBans: five(), redPicks: five(), redBans: five() }
}

/**
 * Parse stored JSON. Handles both the legacy flat `string[]` shape and the
 * new nested `string[][]` shape — lets old saved drafts load cleanly.
 */
function parseSlots(json: string): SlotOptions[] {
  try {
    const v = JSON.parse(json)
    if (!Array.isArray(v)) return []
    const out: SlotOptions[] = v.map((slot) => {
      if (Array.isArray(slot)) return slot.filter((c): c is string => typeof c === 'string')
      if (typeof slot === 'string') return slot ? [slot] : []
      return []
    })
    return padTo5(out)
  } catch { return [[], [], [], [], []] }
}

function padTo5(arr: SlotOptions[]): SlotOptions[] {
  const out: SlotOptions[] = [...arr]
  while (out.length < 5) out.push([])
  return out.slice(0, 5)
}

function fromDb(d: DraftPrep): DraftState {
  return {
    bluePicks: parseSlots(d.bluePicks),
    blueBans:  parseSlots(d.blueBans),
    redPicks:  parseSlots(d.redPicks),
    redBans:   parseSlots(d.redBans),
  }
}

interface Props {
  myTeam: Team | null
  /** Web-only (E7 v2): a draft only has a stable, cross-user id once it's a
   *  server-side `team_drafts` row within a group — on desktop a draft's id
   *  is a local-only SQLite row with no group, so these stay undefined
   *  there and the Discussion button never renders. */
  groupId?: string
  /** #7: the group whose opponents the "vs" picker lists (plus the unassigned
   *  ones). Desktop passes the section's group here; the web falls back to
   *  `groupId` (its adapter is group-scoped anyway). */
  opponentsGroupId?: string
  myUserId?: string
  nameOf?: NameOf
  isStaff?: boolean
  /** #40: a draft to open once the list is loaded (the Journal's « Ouvrir dans Préparation »). */
  openDraftId?: string | null
}

export function DraftTab({ myTeam, groupId, opponentsGroupId, myUserId, nameOf, isStaff, openDraftId }: Props) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const { champions } = useAllChampions()
  const [drafts, setDrafts] = useState<DraftPrep[]>([])
  const [opponentTeams, setOpponentTeams] = useState<Team[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [name, setName] = useState(() => t('team.draft.defaultName'))
  const [vsTeamId, setVsTeamId] = useState<string | null>(null)
  // Which side YOUR team plays — drives role attribution for each pick.
  const [myTeamSide, setMyTeamSide] = useState<Side>('blue')
  // « Nouvelle draft pour cette session » (§ 17, from the session prep): ?forSession=<sessionId>&forName=<title>&back=<eventId>.
  // The draft starts empty under « vs X »; each save also attaches it to the session (the same source replaces the copy).
  const [draftParams] = useSearchParams()
  const forSession = draftParams.get('forSession')
  const forName = draftParams.get('forName')
  const backTo = draftParams.get('back')
  const [attached, setAttached] = useState(false)
  const [draft, setDraft] = useState<DraftState>(emptyDraft())
  const [activeSlot, setActiveSlot] = useState<DraftSlot | null>(DRAFT_SEQUENCE[0])
  const [search, setSearch] = useState('')
  const [discussionOpen, setDiscussionOpen] = useState(false)
  // Role filter: 'ALL' or one of the 5 canonical roles. Drives the grid
  // (only show champions that play this role).
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL')
  // Which team's pool we display in the sidebar (my roster vs opponent).
  const [poolView, setPoolView] = useState<'mine' | 'opponent'>('mine')
  // 07/12 audit (1024: the Blue / Red columns were too narrow): under 1280 px the pools open on demand over the board.
  const [poolOpen, setPoolOpen] = useState(false)

  // ── Self-sizing draft area ────────────────────────────────────────────
  // Rather than guessing the chrome height above the draft (page title,
  // team selector card, tabs, toolbar — all of which vary with translation
  // length, button wrapping, etc.), we measure where the container actually
  // sits in the viewport and stretch it to fill exactly the rest. That way
  // the page never needs to scroll, regardless of layout shifts above.
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [areaHeight, setAreaHeight] = useState<number>(0)
  useLayoutEffect(() => {
    const recompute = () => {
      const el = containerRef.current
      if (!el) return
      const top = el.getBoundingClientRect().top
      // Leave a tiny bottom gap so cards don't kiss the window edge.
      const BOTTOM_PAD = 16
      // 07/12 audit: stop at the bottom of the scroll panel holding the tab (Coaching's inner panel ends above the
      // app's bottom dock); measuring to the window's bottom cut the last slots under it.
      let bottom = window.innerHeight
      for (let p = el.parentElement; p; p = p.parentElement) {
        const oy = getComputedStyle(p).overflowY
        if (oy === 'auto' || oy === 'scroll') { bottom = Math.min(bottom, p.getBoundingClientRect().bottom); break }
      }
      const next = Math.max(420, Math.floor(bottom - top - (bottom < window.innerHeight ? 2 : BOTTOM_PAD)))
      setAreaHeight(next)
    }
    recompute()
    window.addEventListener('resize', recompute)
    // Watch the body so we catch anything above the grid changing size:
    // toolbar wrapping when a team name is long, the active-team Card
    // growing when more teams are created, language switches resizing
    // tab labels, etc.
    const ro = new ResizeObserver(recompute)
    ro.observe(document.body)
    // 07/12: and the scroll panel holding the tab, and its column (the header and the dock settle after mount).
    for (let p = containerRef.current?.parentElement; p; p = p.parentElement) {
      const oy = getComputedStyle(p).overflowY
      if (oy === 'auto' || oy === 'scroll') { ro.observe(p); if (p.parentElement) ro.observe(p.parentElement); break }
    }
    return () => {
      window.removeEventListener('resize', recompute)
      ro.disconnect()
    }
  }, [])

  const loadDrafts = async () => {
    try {
      const list = await window.api.listDrafts()
      setDrafts(list)
      const toOpen = openDraftId ? list.find((d) => d.id === openDraftId) : undefined
      if (toOpen) loadDraft(toOpen)
    }
    catch (err) { console.error('[DraftTab] Failed to load drafts:', err) }
  }
  const loadOpponents = async () => {
    const scope = opponentsGroupId ?? groupId
    try { setOpponentTeams(await window.api.listTeams(scope ? { isOpponent: true, groupId: scope, includeUnassigned: true } : { isOpponent: true })) }
    catch (err) { console.error('[DraftTab] Failed to load opponent teams:', err) }
  }

  // Mount only: the parent remounts this tab when the group changes (key per group).
  useEffect(() => {
    loadDrafts(); loadOpponents()
    // « Nouvelle draft pour cette session »: an empty draft under « vs <opponent> » (the slot's « Scrim vs » dropped).
    if (forSession) { newDraft(); setName(forName ? `vs ${forName.replace(/^(scrim|tournoi|tournament)\s+vs\s+/i, '')}` : t('team.draft.defaultName')) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const loadDraft = (d: DraftPrep) => {
    setActiveId(d.id)
    setName(d.name)
    setVsTeamId(d.vsTeamId ?? null)
    setMyTeamSide(d.myTeamSide ?? 'blue')
    setDraft(fromDb(d))
    setActiveSlot(DRAFT_SEQUENCE[0])
  }

  const newDraft = () => {
    setActiveId(null)
    setName(t('team.draft.defaultName'))
    setVsTeamId(null)
    setMyTeamSide('blue')
    setDraft(emptyDraft())
    setActiveSlot(DRAFT_SEQUENCE[0])
  }

  const saveDraft = async () => {
    try {
      const payload = {
        name: name.trim() || 'Untitled',
        vsTeamId: vsTeamId,
        myTeamSide,
        bluePicks: draft.bluePicks,
        blueBans: draft.blueBans,
        redPicks: draft.redPicks,
        redBans: draft.redBans,
      }
      let savedId = activeId
      if (activeId) {
        await window.api.updateDraft(activeId, payload)
      } else {
        const created = await window.api.createDraft(payload)
        setActiveId(created.id)
        savedId = created.id
        if (savedLineup) storeLineup(savedLineup, created.id)
      }
      await loadDrafts()
      if (forSession && savedId) {
        // Desktop: the local Draft Sim draft; web: the group's draft.
        try {
          if (window.api.sessionPrepAttachLocalDraft) await window.api.sessionPrepAttachLocalDraft?.(forSession, savedId)
          else await window.api.sessionPrepAttachSharedDraft(forSession, savedId)
          setAttached(true)
          toast({ title: t('sessionPrep.draftAttached') })
        } catch {
          toast({ title: t('team.draft.saved', { defaultValue: 'Draft saved' }), description: t('sessionPrep.draftNotAttached'), variant: 'destructive' })
        }
        return
      }
      toast({ title: t('team.draft.saved', { defaultValue: 'Draft saved' }) })
    } catch (err) {
      toast({ title: t('team.draft.saveFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const duplicateDraft = async () => {
    if (!activeId) return
    try {
      const d = await window.api.duplicateDraft(activeId)
      if (savedLineup) storeLineup(savedLineup, d.id)
      await loadDrafts()
      loadDraft(d)
      toast({ title: t('team.draft.duplicated', { defaultValue: 'Draft duplicated' }) })
    } catch (err) {
      toast({ title: t('team.draft.duplicateFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const deleteDraft = async () => {
    if (!activeId) return
    try {
      await window.api.deleteDraft(activeId)
      await loadDrafts()
      newDraft()
    } catch (err) {
      toast({ title: t('team.draft.deleteFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  // Champions used as the LEADING pick anywhere — these are exclusive (can't be in 2 leading slots)
  // Secondary options are NOT counted as used since they're hypotheticals.
  const usedAsLeading = useMemo(() => {
    const used = new Set<string>()
    for (const list of [draft.bluePicks, draft.blueBans, draft.redPicks, draft.redBans]) {
      for (const opts of list) {
        if (opts.length > 0) used.add(opts[0])
      }
    }
    return used
  }, [draft])

  // EVERY champion mentioned anywhere in the draft (leading + alternatives).
  // Drives the "greyed-out in the right-side pool" treatment so the user
  // can see at a glance which of a player's champs have already been
  // considered/locked in this draft. Includes alternatives (not just
  // leading) because "I'm considering Aatrox or Renekton" should grey
  // BOTH in the pool sidebar.
  const usedAnywhere = useMemo(() => {
    const used = new Set<string>()
    for (const list of [draft.bluePicks, draft.blueBans, draft.redPicks, draft.redBans]) {
      for (const opts of list) {
        for (const c of opts) used.add(c)
      }
    }
    return used
  }, [draft])

  /**
   * Add a champion option to the currently-active slot. If the slot is empty
   * the champion becomes the leading pick; otherwise it's appended as an
   * alternative candidate. Auto-advances to the next slot only after the
   * leading pick is set (so consecutive clicks add alternatives to the same
   * slot until the user clicks elsewhere).
   */
  const addToActiveSlot = (key: string) => {
    if (!activeSlot) return
    setDraft((prev) => {
      const next = { ...prev }
      const sideKey = sideKeyFor(activeSlot)
      const arr = [...next[sideKey]]
      const existing = arr[activeSlot.index] ?? []
      if (existing.includes(key)) return prev // no duplicates within a slot
      arr[activeSlot.index] = [...existing, key]
      next[sideKey] = arr
      return next
    })
    // Auto-advance ONLY when slot was empty (first leading pick). When adding
    // alternatives we want to stay on the slot.
    const slotKey = sideKeyFor(activeSlot)
    const wasEmpty = (draft[slotKey][activeSlot.index] ?? []).length === 0
    if (wasEmpty) {
      const next = DRAFT_SEQUENCE.find((s) => s.order > activeSlot.order)
      if (next) setActiveSlot(next)
    }
  }

  const removeOption = (slot: DraftSlot, championKey: string) => {
    setDraft((prev) => {
      const next = { ...prev }
      const sideKey = sideKeyFor(slot)
      const arr = [...next[sideKey]]
      arr[slot.index] = (arr[slot.index] ?? []).filter((c) => c !== championKey)
      next[sideKey] = arr
      return next
    })
  }

  const promoteToLeading = (slot: DraftSlot, championKey: string) => {
    setDraft((prev) => {
      const next = { ...prev }
      const sideKey = sideKeyFor(slot)
      const arr = [...next[sideKey]]
      const opts = arr[slot.index] ?? []
      arr[slot.index] = [championKey, ...opts.filter((c) => c !== championKey)]
      next[sideKey] = arr
      return next
    })
  }

  const filteredChampions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return champions.filter((c) => {
      if (q && !c.name.toLowerCase().includes(q) && !c.key.toLowerCase().includes(q)) return false
      if (roleFilter !== 'ALL' && !championPlaysRole(c.key, roleFilter, c.tags)) return false
      return true
    })
  }, [champions, search, roleFilter])

  const vsTeam = opponentTeams.find((t) => t.id === vsTeamId) ?? null

  // ── Lineup (DECISIONS 02/12): one player per lane among the lane's starters, subs and trial players; the lane's
  // starter by default. The pools, threats and role guesses below read the picked five. Remembered per draft.
  const lineupGroup = opponentsGroupId ?? groupId ?? null
  const rosterQ = useCachedResource(lineupGroup ? groupKey(lineupGroup, 'roster') : null, () => window.api.rosterList(lineupGroup!))
  const trialPools = useTrialPools(lineupGroup)
  const profileLaneOf = useProfileLaneOf()
  // Beta.2 audit: the hand-added roles (Champion Pool) come from the synced preference, read once.
  const [rolesTick, setRolesTick] = useState(0)
  useEffect(() => { void loadManualPoolRoles().then(() => setRolesTick((n) => n + 1)) }, [])
  // 11/12: the roles the group's staff added (shared).
  useEffect(() => { void loadGroupPoolRoles(myTeam?.groupId ?? groupId ?? null).then(() => setRolesTick((n) => n + 1)) }, [myTeam?.groupId, groupId])
  const laneCandidates = useMemo(() => buildLaneCandidates(
    myTeam?.members ?? [],
    rosterQ.data ?? [],
    trialPools.available ? trialPools.all : [],
    // 11/12: a player is also offered in the lanes they play besides their main one (as in Champion Pool).
    (m) => extraLanesOf(m as TeamMember, handPoolRoles(m as TeamMember)),
    // 12/12: one roster on every screen (rosterCore); the profile's lane for a player the staff set none for.
    profileLaneOf,
  ), [myTeam, rosterQ.data, trialPools.available, trialPools.all, rolesTick, profileLaneOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const [savedLineup, setSavedLineup] = useState<Lineup | null>(null)
  useEffect(() => {
    if (!myTeam) return
    try { setSavedLineup(parseLineup(localStorage.getItem(lineupStorageKey(myTeam.id, activeId)))) } catch { setSavedLineup(null) }
  }, [myTeam, activeId])
  const lineup = useMemo(() => resolveLineup(laneCandidates, savedLineup), [laneCandidates, savedLineup])
  const storeLineup = (next: Lineup, draftId: string | null) => {
    if (!myTeam) return
    try { localStorage.setItem(lineupStorageKey(myTeam.id, draftId), JSON.stringify(next)) } catch { /* no memory */ }
  }
  const pickForLane = (lane: DraftLane, key: string) => {
    const next = { ...(savedLineup ?? {}), [lane]: key }
    setSavedLineup(next)
    storeLineup(next, activeId)
  }
  // The picked five as a team: members as they are, a trial player as a member whose pool is the trial's pool.
  const lineupTeam = useMemo<Team | null>(() => {
    if (!myTeam) return null
    const members: TeamMember[] = []
    for (const lane of DRAFT_LANES) {
      const c = lineup[lane]
      if (!c) continue
      if (c.memberId) { const m = myTeam.members?.find((x) => x.id === c.memberId); if (m) members.push(m) }
      else {
        const cand = c.trialId ? DRAFT_LANES.flatMap((l) => trialPools.byRole[l] ?? []).find((x) => x.id === c.trialId) : undefined
        const entries = cand ? trialPools.poolOf(cand)?.entries ?? [] : []
        members.push({ id: lineupMemberId(c), teamId: myTeam.id, displayName: c.name, role: lane, champPool: entries } as TeamMember)
      }
    }
    return { ...myTeam, members }
  }, [myTeam, lineup, trialPools])
  const poolTeam = poolView === 'mine' ? lineupTeam : vsTeam

  // Threat map for the OPPONENT team — used to highlight dangerous picks in
  // the main champion grid (and ONLY there — the champion-pool sidebar on
  // the right shows tiers, not threat colors, per user feedback: highlight
  // noise belongs in the grid you're drafting against, not in your own/the
  // opponent's pool browser). Recomputed only when the opponent's data
  // actually changes.
  const opponentThreats = useMemo(
    () => buildTeamThreatMap(vsTeam),
    [vsTeam],
  )
  // My own team's threats — needed only to cross-reference against the
  // opponent's for "prio pick" detection (a champion strong on both sides).
  const myTeamThreats = useMemo(
    () => buildTeamThreatMap(lineupTeam),
    [lineupTeam],
  )
  const prioPicks = useMemo(
    () => buildPrioPickMap(myTeamThreats, opponentThreats),
    [myTeamThreats, opponentThreats],
  )
  // Prio picks override the plain opponent-threat level in the grid since
  // they're the strongest signal — a champion good for both teams is worth
  // banning/picking over a champion that's merely good for the opponent.
  const gridThreats = useMemo(
    () => withPrioPicks(opponentThreats, prioPicks),
    [opponentThreats, prioPicks],
  )

  // Role distribution per side. Each side is mapped against either MY team
  // pool (if it's our side) or the opponent's pool (if scouted). When a pick
  // isn't in any pool we fall back to a tag-based heuristic, last resort "?".
  const blueRoles = useMemo(
    () => computeRoleDistribution(draft.bluePicks.map((o) => o[0] ?? null), myTeamSide === 'blue' ? lineupTeam : vsTeam, champions),
    [draft.bluePicks, lineupTeam, vsTeam, myTeamSide, champions],
  )
  const redRoles = useMemo(
    () => computeRoleDistribution(draft.redPicks.map((o) => o[0] ?? null), myTeamSide === 'red' ? lineupTeam : vsTeam, champions),
    [draft.redPicks, lineupTeam, vsTeam, myTeamSide, champions],
  )

  const sessionBanner = forSession && (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-hextech-gold/40 bg-hextech-gold/5 px-3 py-2 text-xs text-hextech-text">
      <span>{attached ? t('sessionPrep.draftForSessionAttached', { name: forName ?? '' }) : t('sessionPrep.draftForSession', { name: forName ?? '' })}</span>
      {backTo && <Link to={`/team-session/${encodeURIComponent(backTo)}`} className="font-medium text-hextech-gold hover:underline">{t('sessionPrep.backToPrep')}</Link>}
    </div>
  )

  return (
    <>
    {sessionBanner}
    {/* Height is measured at runtime (see useLayoutEffect above): the grid takes exactly the space left below the title, team selector, tabs and toolbar. The page never scrolls; the 4 columns share one height. */}
    <div
      ref={containerRef}
      className="relative grid grid-cols-1 gap-3 min-h-[420px] xl:grid-cols-[minmax(0,1fr)_340px]"
      style={areaHeight ? { height: `${areaHeight}px` } : undefined}
    >
      {/* Layout audit 02/12: the saved drafts moved from a stretched side column into the toolbar (menu + « Nouveau »). */}

      {/* Main draft area — flex column so the toolbar stays fixed at the
          top and the inner 3-col grid grabs all remaining vertical
          space. min-h-0 lets the grid actually shrink below its
          intrinsic content size. */}
      <div className="flex flex-col gap-3 min-w-0 h-full min-h-0">
        {/* Toolbar */}
        <Card className="p-2 flex items-center gap-2 flex-wrap shrink-0">
          <Select value={activeId ?? ''} onValueChange={(id) => { const d = drafts.find((x) => x.id === id); if (d) loadDraft(d) }} disabled={drafts.length === 0}>
            <SelectTrigger className="h-8 w-[200px] px-2 text-sm" aria-label={t('team.draft.savedDrafts')} title={t('team.draft.savedDrafts')}>
              <SelectValue placeholder={drafts.length === 0 ? t('team.draft.noDrafts', { defaultValue: 'No drafts saved yet.' }) : t('team.draft.savedDrafts')} />
            </SelectTrigger>
            <SelectContent>
              {drafts.map((d) => <SelectItem key={d.id} value={d.id}>{d.name} · {fmtDate(d.updatedAt)}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button size="sm" variant="outline" onClick={newDraft}>
            <Plus className="h-3 w-3 mr-1" />{t('team.draft.new', { defaultValue: 'New' })}
          </Button>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('team.draft.namePlaceholder', { defaultValue: 'Draft name' })} aria-label={t('team.draft.namePlaceholder', { defaultValue: 'Draft name' })}
            className="h-8 rounded-md border border-rule-strong bg-ground/60 px-2 text-sm font-semibold text-ink-hi flex-1 min-w-[150px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
          />
          <Select value={vsTeamId ?? NO_OPPONENT} onValueChange={(v) => setVsTeamId(v === NO_OPPONENT ? null : v)}>
            <SelectTrigger className="h-8 w-auto min-w-[160px] max-w-[220px] gap-2 px-2 text-sm"
              title={t('team.draft.vsTeamHint', { defaultValue: 'Pick the opponent team being drafted against' })}
              aria-label={t('team.draft.vsTeamHint', { defaultValue: 'Pick the opponent team being drafted against' })}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_OPPONENT}>{t('team.draft.noOpponent', { defaultValue: '— No opponent —' })}</SelectItem>
              {opponentTeams.map((tm) => <SelectItem key={tm.id} value={tm.id}>{tm.name}</SelectItem>)}
            </SelectContent>
          </Select>

          {/* My-side toggle — drives which side maps to MY team's pool for
              role attribution. */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-ink-low">{t('team.draft.mySide', { defaultValue: 'My side' })}</span>
            <Chip active={myTeamSide === 'blue'} onClick={() => setMyTeamSide('blue')} title={t('team.draft.mySideBlue', { defaultValue: 'I play blue side' })}>{t('team.draft.blueShort')}</Chip>
            <Chip active={myTeamSide === 'red'} onClick={() => setMyTeamSide('red')} title={t('team.draft.mySideRed', { defaultValue: 'I play red side' })}>{t('team.draft.redShort')}</Chip>
          </div>
          <Button size="sm" onClick={saveDraft}>
            <Save className="h-3 w-3 mr-1" />{t('team.draft.save', { defaultValue: 'Save' })}
          </Button>
          <Button size="sm" variant="outline" onClick={duplicateDraft} disabled={!activeId}>
            <Copy className="h-3 w-3 mr-1" />{t('team.draft.duplicate', { defaultValue: 'Duplicate' })}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setConfirmDeleteOpen(true)} disabled={!activeId} aria-label={t('common.delete')}>
            <Trash2 className="h-3 w-3" />
          </Button>
          <Button size="sm" variant={poolOpen ? 'default' : 'outline'} className="xl:hidden" onClick={() => setPoolOpen((v) => !v)} aria-expanded={poolOpen} aria-controls="draft-pool-sidebar">
            <Target className="h-3 w-3 mr-1" />{t('team.draft.poolSidebar', { defaultValue: 'Champion pools' })}
          </Button>
          <ConfirmDialog
            open={confirmDeleteOpen}
            onOpenChange={setConfirmDeleteOpen}
            title={t('team.draft.confirmDelete', { defaultValue: 'Delete this draft?' })}
            onConfirm={() => { void deleteDraft() }}
          />
          {/* Web-only (E7 v2) — see the Props comment for why desktop never
              gets groupId/myUserId/nameOf and this stays hidden there. */}
          {groupId && myUserId && nameOf && (
            <div className="relative">
              <Button size="sm" variant="outline" onClick={() => setDiscussionOpen((v) => !v)} disabled={!activeId}>
                <MessageSquare className="h-3 w-3 mr-1" />{t('discussion.title', { defaultValue: 'Discussion' })}
              </Button>
              {discussionOpen && activeId && (
                <div className="absolute right-0 top-full z-30 mt-1 w-96 max-h-[70vh] overflow-y-auto rounded-lg border border-hextech-border-dim bg-hextech-elevated p-3 shadow-lg">
                  <DiscussionThread groupId={groupId} subjectType="draft" subjectId={activeId} myUserId={myUserId} nameOf={nameOf} isStaff={!!isStaff} />
                </div>
              )}
            </div>
          )}
        </Card>

        <DraftPhaseBar activeSlot={activeSlot} />

        <div className="grid grid-cols-[1fr_1.4fr_1fr] gap-3 min-w-0 flex-1 min-h-0">
          {/* Blue side */}
          <SideColumn
            side="blue"
            picks={draft.bluePicks}
            bans={draft.blueBans}
            activeSlot={activeSlot}
            onSelectSlot={setActiveSlot}
            onRemoveOption={removeOption}
            onPromote={promoteToLeading}
            roles={blueRoles}
            isMySide={myTeamSide === 'blue'}
          />

          {/* Champion grid */}
          <Card className="p-2 h-full overflow-y-auto">
            <div className="sticky top-0 bg-hextech-dark/95 pb-2 z-10 space-y-1.5 mb-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-hextech-text-dim" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t('team.draft.searchPlaceholder', { defaultValue: 'Search…' })} aria-label={t('team.draft.searchPlaceholder', { defaultValue: 'Search…' })}
                    className="w-full bg-hextech-dark border border-hextech-border rounded pl-7 pr-2 py-1 text-sm"
                  />
                </div>
              </div>

              {/* Role filter — 5 toggle pills + "All". Mirrors the format used
                  by drafter.lol and lolalytics: click a role to show only
                  champions commonly played there. */}
              <div className="flex items-center gap-1 bg-hextech-dark border border-hextech-border rounded p-0.5">
                <button
                  onClick={() => setRoleFilter('ALL')}
                  className={cn(
                    'min-w-0 flex-1 px-1 py-1 text-xs font-bold uppercase tracking-wide rounded transition-colors',
                    roleFilter === 'ALL' ? 'bg-hextech-gold text-black' : 'text-hextech-text-dim hover:text-white',
                  )}
                >
                  {t('team.draft.allRoles', { defaultValue: 'All' })}
                </button>
                {ROLES.map((r) => (
                  <button
                    key={r}
                    onClick={() => setRoleFilter(r)}
                    className={cn(
                      'min-w-0 flex-1 px-1 py-1 text-xs font-bold uppercase tracking-wide rounded transition-colors',
                      roleFilter === r
                        ? ROLE_FILTER_ACTIVE[r]
                        : 'text-hextech-text-dim hover:text-white',
                    )}
                    title={t('team.draft.roleFilterTitle', { role: ROLE_LABEL_SHORT[r] })}
                  >
                    {ROLE_LABEL_SHORT[r]}
                  </button>
                ))}
              </div>
            </div>
            {activeSlot ? (
              <p className="text-xs text-brand uppercase tracking-wider mb-2 px-1">
                {t('team.draft.addingToSlot', {
                  slot: `${activeSlot.type === 'ban' ? 'B' : 'P'}${activeSlot.index + 1}`,
                  side: t(`team.draft.sideName.${activeSlot.side}`),
                })}
              </p>
            ) : (
              <p className="text-xs text-hextech-text-dim italic mb-2 px-1">{t('team.draft.selectSlotFirst', { defaultValue: 'Select a slot first' })}</p>
            )}
            {/* Threat legend — shown once at the top of the grid so users
                immediately know what the colored rings mean. Compact, no
                visual noise when no opponent is selected, and "played"
                entries (seen but not a real threat) don't count — they
                render with no ring at all, so a legend for them would be
                pointless. */}
            {vsTeam && Array.from(gridThreats.values()).some((t) => t.level !== 'played') && (
              <ThreatLegend />
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(58px,1fr))] gap-1.5">
              {filteredChampions.map((c) => (
                <ChampionPickButton
                  key={c.key}
                  champion={c}
                  // Only the LEADING pick locks a champion. Alternatives don't.
                  used={usedAsLeading.has(c.key)}
                  disabled={!activeSlot}
                  threat={gridThreats.get(c.key) ?? null}
                  onClick={() => addToActiveSlot(c.key)}
                />
              ))}
            </div>
          </Card>

          {/* Red side */}
          <SideColumn
            side="red"
            picks={draft.redPicks}
            bans={draft.redBans}
            activeSlot={activeSlot}
            onSelectSlot={setActiveSlot}
            onRemoveOption={removeOption}
            onPromote={promoteToLeading}
            roles={redRoles}
            isMySide={myTeamSide === 'red'}
          />
        </div>
      </div>

      {/* Right: champion pool sidebar with team toggle */}
      <div id="draft-pool-sidebar" className={cn('min-h-0 xl:contents', poolOpen ? 'absolute bottom-0 right-0 top-0 z-popover flex w-[340px] max-w-full flex-col shadow-2xl' : 'hidden')}>
      <PoolSidebar
        onClose={poolOpen ? () => setPoolOpen(false) : undefined}
        poolTeam={poolTeam}
        poolView={poolView}
        onSwitch={setPoolView}
        hasOpponent={!!vsTeam}
        myTeamName={myTeam?.name}
        opponentName={vsTeam?.name}
        usedChampions={usedAnywhere}
        lineup={poolView === 'mine' && lineupTeam ? { candidates: laneCandidates, picked: lineup, onPick: pickForLane } : undefined}
      />
      </div>
    </div>
    </>
  )
}

/** The opponent menu's « no opponent » item (a Radix item can't have an empty value). */
const NO_OPPONENT = '__none'

function sideKeyFor(slot: DraftSlot): keyof DraftState {
  return `${slot.side}${slot.type === 'pick' ? 'Picks' : 'Bans'}` as keyof DraftState
}

// ──────────────────────────────────────────────────────────────────────────
// Side column (Blue/Red) — renders slots in REAL pro draft order, grouped
// into the 4 official phases: Bans 1-3 → Picks 1-3 → Bans 4-5 → Picks 4-5.
// ──────────────────────────────────────────────────────────────────────────
interface PhaseGroup {
  label: string
  type: SlotType
  indices: number[] // indices within picks/bans arrays for this side
}

// Same structure for both sides — order is preserved per-side regardless of
// which side picks first (visually each team sees their own bans/picks in
// phase order, which matches how casters & sites present the draft).
const PHASES: PhaseGroup[] = [
  { label: 'Bans 1-3',  type: 'ban',  indices: [0, 1, 2] },
  { label: 'Picks 1-3', type: 'pick', indices: [0, 1, 2] },
  { label: 'Bans 4-5',  type: 'ban',  indices: [3, 4] },
  { label: 'Picks 4-5', type: 'pick', indices: [3, 4] },
]

function SideColumn({
  side, picks, bans, activeSlot, onSelectSlot, onRemoveOption, onPromote, roles, isMySide,
}: {
  side: Side
  picks: SlotOptions[]
  bans: SlotOptions[]
  activeSlot: DraftSlot | null
  onSelectSlot: (slot: DraftSlot) => void
  onRemoveOption: (slot: DraftSlot, championKey: string) => void
  onPromote: (slot: DraftSlot, championKey: string) => void
  roles: RoleDistribution
  isMySide: boolean
}) {
  const { t } = useTranslation()
  const sideText = side === 'blue' ? 'text-side' : 'text-fatale'
  const label = side === 'blue' ? t('team.draft.blueSide', { defaultValue: 'Blue side' }) : t('team.draft.redSide', { defaultValue: 'Red side' })

  return (
    // h-full + flex column lets the side column fill the grid cell its
    // parent (`flex-1`) sized for it. The flex children below divide
    // that height proportionally so all 10 slots get equal-ish rows.
    <Card className="p-2 h-full flex flex-col min-h-0 overflow-hidden">
      <h3 className={cn('mb-2 pb-1 flex items-center justify-between shrink-0 text-sm font-semibold', sideText)}>
        <span>{label}</span>
        {isMySide && (
          <span className="text-xs font-medium text-ink-low">{t('team.draft.myTeamTag', { defaultValue: 'MY TEAM' })}</span>
        )}
      </h3>

      {/* Slots area: takes the full remaining vertical space. Each phase
          gets a weight equal to its slot count so all 10 slots end up
          roughly the same row height regardless of phase. */}
      <div className="flex-1 flex flex-col gap-2 min-h-0">
        {PHASES.map((phase) => (
          <div
            key={phase.label}
            // Weight = number of slots in this phase. 3 for Bans 1-3 /
            // Picks 1-3, 2 for Bans 4-5 / Picks 4-5. Adds up to 10 total.
            // Using `flex` shorthand so flex-basis: 0 (children share
            // space purely by weight, ignoring intrinsic content size).
            style={{ flex: phase.indices.length }}
            className="flex flex-col min-h-0"
          >
            <p className={cn(
              'text-xs uppercase tracking-wider mb-1 font-semibold flex items-center gap-1.5 shrink-0',
              phase.type === 'ban' ? 'text-ink-low' : 'text-win',
            )}>
              {/* Tiny color dot mirrors the slot tint for instant association */}
              <span className={cn('h-1.5 w-1.5 rounded-full', phase.type === 'ban' ? 'bg-field' : 'bg-win')} />
              {phase.label}
            </p>
            {/* Inner column: distribute the phase's allocated height
                evenly between its slots. */}
            <div className="flex-1 flex flex-col gap-1 min-h-0">
              {phase.indices.map((i) => {
                const slot = DRAFT_SEQUENCE.find((s) => s.side === side && s.type === phase.type && s.index === i)!
                const options = phase.type === 'ban' ? (bans[i] ?? []) : (picks[i] ?? [])
                const isActive = activeSlot?.side === side && activeSlot?.type === phase.type && activeSlot?.index === i
                return (
                  <MultiOptionSlot
                    key={`${phase.type}-${i}`}
                    slot={slot}
                    options={options}
                    isActive={isActive}
                    side={side}
                    onSelect={() => onSelectSlot(slot)}
                    onRemove={(k) => onRemoveOption(slot, k)}
                    onPromote={(k) => onPromote(slot, k)}
                    isBan={phase.type === 'ban'}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Roles summary — pinned to the bottom, doesn't compete with the
          slots for vertical space. Only rendered once at least one pick
          exists to avoid an empty visual block on a fresh draft. */}
      {roles.totalPicks > 0 && (
        <div className="pt-2 mt-2 border-t border-hextech-border-dim shrink-0">
          <p className="text-xs text-hextech-text-dim uppercase tracking-wider mb-1 flex items-center gap-1">
            <span>{t('team.draft.roles', { defaultValue: 'Roles' })}</span>
            {roles.unknown > 0 && (
              <span className="text-xs italic text-hextech-text-dim/70">
                ({roles.unknown} {t('team.draft.unknownShort', { defaultValue: 'unknown' })})
              </span>
            )}
          </p>
          <div className="flex flex-wrap gap-1">
            {ROLE_ORDER.map((r) => (
              <RoleBadge
                key={r}
                role={r}
                champions={roles.byRole[r] ?? []}
              />
            ))}
            {roles.unknown > 0 && (
              // eslint-disable-next-line jsx-a11y/aria-role -- false positive: `role` is a RoleBadge prop (lane), not an ARIA role.
              <RoleBadge role="?" champions={roles.unknownChamps} />
            )}
          </div>
        </div>
      )}
    </Card>
  )
}

const ROLE_LABEL: Record<string, string> = {
  TOP: 'Top', JUNGLE: 'JG', MID: 'Mid', ADC: 'ADC', SUPPORT: 'Sup', '?': '?',
}
const ROLE_COLOR: Record<string, string> = {
  TOP:     'bg-orange-500/20 border-orange-500/50 text-orange-200',
  JUNGLE:  'bg-emerald-500/20 border-emerald-500/50 text-emerald-200',
  MID:     'bg-purple-500/20 border-purple-500/50 text-purple-200',
  ADC:     'bg-yellow-500/20 border-yellow-500/50 text-yellow-200',
  SUPPORT: 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200',
  '?':     'bg-zinc-500/20 border-zinc-500/50 text-zinc-300',
}
// Solid backgrounds for the role-filter pills — saturated enough to read
// clearly as "selected" against the toolbar.
const ROLE_FILTER_ACTIVE: Record<Role, string> = {
  TOP:     'bg-orange-500 text-black',
  JUNGLE:  'bg-emerald-500 text-black',
  MID:     'bg-purple-500 text-white',
  ADC:     'bg-yellow-500 text-black',
  SUPPORT: 'bg-cyan-500 text-black',
}

function RoleBadge({ role, champions }: { role: string; champions: string[] }) {
  const filled = champions.length > 0
  return (
    <span
      title={champions.join(', ') || `${ROLE_LABEL[role]}: empty`}
      className={cn(
        'text-xs rounded px-1.5 py-0.5 border font-semibold uppercase tracking-wider transition-opacity',
        filled ? ROLE_COLOR[role] : 'bg-white/5 border-white/10 text-hextech-text-dim/60 opacity-60',
      )}
    >
      {ROLE_LABEL[role]} <span className="font-bold">{champions.length}</span>
    </span>
  )
}

/**
 * A single draft slot row that holds multiple champion options.
 * Click the `+` (or any empty area) to make this slot active for the next
 * grid pick. Click an option to promote it to leading; the X removes it.
 *
 * Visual identity:
 *   - Bans:  neutral grey background (never a side colour: on a red theme a
 *            red ban box read as a red-side pick) + Ban icon overlay on each option
 *   - Picks: side-tinted background (blue or red) — matches the team color
 */
function MultiOptionSlot({
  slot, options, isActive, side, onSelect, onRemove, onPromote, isBan,
}: {
  slot: DraftSlot
  options: string[]
  isActive: boolean
  side: Side
  onSelect: () => void
  onRemove: (championKey: string) => void
  onPromote: (championKey: string) => void
  isBan?: boolean
}) {
  const { t } = useTranslation()
  // Distinct backgrounds make pick vs ban obvious at a glance without needing
  // to read the section header. Active slot always wins (gold ring).
  // 07/12 audit (Latte): theme tokens, so a light palette keeps light slots and readable ids.
  const baseBg = isBan
    ? 'bg-raised border-rule hover:border-rule-strong'
    : side === 'blue'
      ? 'bg-side/10 border-side/40 hover:bg-side/15'
      : 'bg-fatale/10 border-fatale/40 hover:bg-fatale/15'
  return (
    // flex-1 makes the slot share its phase's height evenly with sibling
    // slots. min-h-0 lets it shrink below its content's natural size if
    // needed (otherwise long alt-option lists would push it taller than
    // its allocation).
    <div
      className={cn(
        'relative flex items-center gap-2 px-2 py-1 rounded border transition-all flex-1 min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        isActive
          ? 'border-brand bg-brand/10 ring-1 ring-brand/30'
          : baseBg,
      )}
      title={t(isBan ? 'team.draft.slotTitleBan' : 'team.draft.slotTitlePick', { n: slot.order })}
    >
      {/* The slot's control: one button stretched over the row; the options and the + sit above it as siblings (a button holds no button). */}
      <button type="button" aria-pressed={isActive} onClick={onSelect} className="absolute inset-0 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t('team.draft.slotLabel', { slot: isBan ? `B${slot.index + 1}` : `P${slot.index + 1}`, champions: options.join(', ') || (isBan ? t('team.draft.noBan') : t('team.draft.noPick')) })}
      />
      <span className={cn(
        'text-xs font-bold w-6 text-center shrink-0 leading-tight',
        isActive ? 'text-brand' : isBan ? 'text-ink-low' : side === 'blue' ? 'text-side' : 'text-fatale',
      )}>
        {isBan ? `B${slot.index + 1}` : `P${slot.index + 1}`}
      </span>

      {options.length === 0 ? (
        // Counter-audit 10/12 (1024: « Clique sur un champi… »): a shorter help (team.draft.clickChampion) that fits the slot.
        <span className={cn('min-w-0 flex-1 truncate text-[11px] italic', isActive ? 'text-brand' : 'text-ink-low')} title={isActive ? t('team.draft.clickChampion') : undefined}>
          {isActive ? t('team.draft.clickChampion') : isBan ? t('team.draft.noBan') : t('team.draft.noPick')}
        </span>
      ) : (
        <div className="flex items-center gap-1 flex-wrap flex-1 min-w-0">
          {options.map((c, idx) => (
            <SlotOption
              key={c}
              championKey={c}
              isLeading={idx === 0}
              isBan={isBan}
              onPromote={(e) => { e.stopPropagation(); onPromote(c) }}
              onRemove={(e) => { e.stopPropagation(); onRemove(c) }}
            />
          ))}
        </div>
      )}

      <button
        onClick={(e) => { e.stopPropagation(); onSelect() }}
        title={t('team.draft.addOption')}
        aria-label={t('team.draft.addOption')}
        className={cn(
          // 07/12 audit (1024: the + stuck out of short rows): as tall as the row allows, 28 px at most.
          'relative shrink-0 h-full max-h-7 min-h-0 w-7 rounded flex items-center justify-center transition-colors',
          isActive ? 'bg-brand/25 text-brand' : 'bg-ink/10 text-ink-low hover:bg-ink/20 hover:text-ink-hi',
        )}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

function SlotOption({ championKey, isLeading, isBan, onPromote, onRemove }: {
  championKey: string
  isLeading: boolean
  isBan?: boolean
  onPromote: (e: React.MouseEvent) => void
  onRemove: (e: React.MouseEvent) => void
}) {
  const iconUrl = useChampionIconUrl(championKey)
  return (
    <div className="relative group/opt">
      <button
        onClick={onPromote}
        title={`${championDisplayName(championKey)}${isLeading ? ' (leading)' : ' — click to promote'}`}
        className={cn(
          // Bumped from h-7 w-7 (28px) to h-11 w-11 (44px) so the champion
          // portrait is actually readable in the now-larger slot rows.
          // Leading pick keeps a thicker gold border so it remains
          // visually distinct from alternatives even at a glance.
          'h-11 w-11 rounded overflow-hidden border-2 flex items-center justify-center bg-black/30',
          isLeading ? 'border-hextech-gold' : 'border-hextech-border-dim opacity-70 hover:opacity-100 hover:border-hextech-border',
        )}
      >
        {iconUrl && <img src={iconUrl} alt={championKey} loading="lazy" decoding="async" className="w-full h-full object-cover" />}
        {isBan && (
          <div className="absolute inset-0 bg-red-500/40 flex items-center justify-center pointer-events-none">
            <Ban className="h-4 w-4 text-white/80" />
          </div>
        )}
      </button>
      <button
        onClick={onRemove}
        title="Remove this option"
        className="absolute -top-1 -right-1 bg-red-500/80 hover:bg-red-500 rounded-full w-4 h-4 items-center justify-center opacity-0 group-hover/opt:opacity-100 transition-opacity flex"
      >
        <X className="h-2.5 w-2.5 text-white" />
      </button>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Champion pick button (grid)
// ──────────────────────────────────────────────────────────────────────────
function ChampionPickButton({ champion, used, disabled, threat, onClick }: {
  champion: ChampionMeta
  used: boolean
  disabled: boolean
  /** Threat assessment from the opponent's pool, or `null` if not a threat. */
  threat: ChampionThreat | null
  onClick: () => void
}) {
  const iconUrl = useChampionIconUrl(champion.key)
  // Tooltip text — appended to the champion name so the user gets context
  // on hover without an extra UI element.
  const tooltipParts: string[] = [used ? `${champion.name} (already leading pick)` : champion.name]
  if (threat?.level === 'played') tooltipParts.push(`Seen in pool (${threat.members.join(', ')}) — not yet a threat`)
  else if (threat?.level === 'new') tooltipParts.push(`NEW PICK: ${threat.reason}`)
  else if (threat) tooltipParts.push(`THREAT: ${threat.reason} — ${threat.members.join(', ')}`)
  return (
    <button
      onClick={onClick}
      disabled={disabled || used}
      title={tooltipParts.join('\n')}
      className={cn(
        'relative aspect-square rounded overflow-hidden transition-all border-2',
        used || disabled
          ? 'opacity-30 cursor-not-allowed grayscale'
          : 'hover:border-hextech-gold border-transparent hover:scale-105',
        // Threat ring sits on top of the icon — kept on a separate class
        // layer so opacity/hover scaling animations don't drag it around.
        // Greyed-out (used/disabled) champions keep their ring so the user
        // can still tell the threat is locked.
        threat && THREAT_RING[threat.level],
      )}
    >
      {/* Audit 10/12 (Divers): while the icon resolves (or if it fails), the tile shows the name, never an empty square. */}
      <span aria-hidden className="absolute inset-0 flex items-center justify-center bg-surface p-0.5 text-center text-[10px] font-semibold leading-tight text-ink-low">{champion.name}</span>
      {iconUrl && <img src={iconUrl} alt={champion.name} loading="lazy" decoding="async" className="relative w-full h-full object-cover" onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />}
      {threat && threat.level !== 'played' && (
        // Tiny corner badge — purely redundant with the ring, but useful
        // for colorblind users who'd otherwise miss the orange vs red
        // distinction.
        <span className="absolute top-0.5 right-0.5 bg-black/80 rounded-full p-px">
          <ThreatBadge level={threat.level} />
        </span>
      )}
    </button>
  )
}

/**
 * Inline legend explaining what the colored champion rings mean. Shown
 * above the grid when an opponent team is selected and at least one of
 * its champions is flagged as a threat. Hidden otherwise to avoid noise.
 */
function ThreatLegend() {
  const { t } = useTranslation()
  return (
    <div className="flex items-center flex-wrap gap-x-3 gap-y-1 mb-2 px-1 text-xs text-hextech-text-dim">
      <span className="font-bold uppercase tracking-wider">
        {t('team.draft.threats', { defaultValue: 'Opponent threats' })}:
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded ring-2 ring-red-500" />
        <Flame className="h-3 w-3 text-red-400" />
        {t('team.draft.threatRed', { defaultValue: '100+ games & most-played' })}
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded ring-2 ring-orange-400" />
        <Crown className="h-3 w-3 text-orange-300" />
        {t('team.draft.threatOrange', { defaultValue: '300k+ mastery' })}
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded ring-2 ring-yellow-300/90" />
        <AlertTriangle className="h-3 w-3 text-yellow-300" />
        {t('team.draft.threatYellow', { defaultValue: 'flex threat — 2+ players individually dangerous on it' })}
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded ring-2 ring-fuchsia-400" />
        <Crosshair className="h-3 w-3 text-fuchsia-300" />
        {t('team.draft.threatPrioPick', { defaultValue: 'priority pick/ban — a threat on both teams' })}
      </span>
      <span className="flex items-center gap-1">
        <span className="h-3 w-3 rounded ring-2 ring-teal-300/80" />
        <Sparkles className="h-3 w-3 text-teal-300" />
        {t('team.draft.threatNew', { defaultValue: 'new pick — 10+ games since picking it up less than 2 weeks ago' })}
      </span>
    </div>
  )
}

// ──────────────────────────────────────────────────────────────────────────
// Right sidebar: champion pool, switchable between My team and Opponent
// ──────────────────────────────────────────────────────────────────────────
/** Exported for Draft Sim › Préparation (lot 11, « Pools de champions »). */
export function PoolSidebar({
  poolTeam, poolView, onSwitch, hasOpponent, myTeamName, opponentName, usedChampions, lineup, onClose,
}: {
  /** Under 1280 px the sidebar is a panel over the board: its close button. */
  onClose?: () => void
  /** « Mon équipe » view: the lane rows with the lineup picker (DECISIONS 02/12). */
  lineup?: { candidates: Record<DraftLane, LaneCandidate[]>; picked: Record<DraftLane, LaneCandidate | null>; onPick: (lane: DraftLane, key: string) => void }
  poolTeam: Team | null
  poolView: 'mine' | 'opponent'
  onSwitch: (v: 'mine' | 'opponent') => void
  hasOpponent: boolean
  myTeamName?: string
  opponentName?: string
  /** Champions already picked/banned anywhere in the current draft —
   *  rendered with a greyscale + opacity treatment in the sidebar so the
   *  user can tell what's still on the board at a glance. */
  usedChampions: Set<string>
}) {
  const { t } = useTranslation()
  return (
    // Layout audit 02/12: no stretched empty column. 07/12 audit (300-400 px hole under it at 1440/1920): the card fills
    // the column and the players share its height (dividers between them); it scrolls inside when they don't fit.
    <Card className="flex h-full min-h-0 flex-col overflow-y-auto p-2">
      <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-hextech-text-dim mb-2 flex items-center gap-1.5">
        <Target className="h-3 w-3" />
        {t('team.draft.poolSidebar', { defaultValue: 'Champion pools' })}
        {onClose && (
          <button type="button" onClick={onClose} aria-label={t('common.close')} className="ml-auto rounded p-0.5 text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
            <X className="h-4 w-4" />
          </button>
        )}
      </h3>

      {/* Team toggle — only meaningful when we have an opponent */}
      <div className="flex bg-hextech-dark border border-hextech-border rounded p-0.5 mb-2">
        <button
          onClick={() => onSwitch('mine')}
          className={cn(
            'flex-1 px-2 py-1 text-xs font-bold uppercase tracking-wider rounded transition-colors',
            poolView === 'mine' ? 'bg-brand text-brand-on' : 'text-ink-low hover:text-ink-hi',
          )}
        >
          <Users className="h-3 w-3 inline mr-1" />
          {myTeamName ?? t('team.draft.myTeam', { defaultValue: 'My team' })}
        </button>
        <button
          onClick={() => onSwitch('opponent')}
          disabled={!hasOpponent}
          className={cn(
            'flex-1 px-2 py-1 text-xs font-bold uppercase tracking-wider rounded transition-colors',
            poolView === 'opponent'
              ? 'bg-fatale text-brand-on'
              : 'text-ink-low hover:text-ink-hi disabled:opacity-40 disabled:cursor-not-allowed',
          )}
        >
          <Target className="h-3 w-3 inline mr-1" />
          {opponentName ?? t('team.draft.opponent', { defaultValue: 'Opponent' })}
        </button>
      </div>

      {!poolTeam ? (
        <p className="text-xs text-hextech-text-dim italic text-center py-4 px-2">
          {poolView === 'mine'
            ? t('team.draft.noMyTeam', { defaultValue: 'No active team selected. Create or pick one above.' })
            : t('team.draft.noOpponentPool', { defaultValue: 'No opponent assigned to this draft. Pick one in the toolbar.' })}
        </p>
      ) : lineup ? (
        <div className="flex flex-1 flex-col justify-between gap-2">
          {DRAFT_LANES.map((lane) => {
            const picked = lineup.picked[lane]
            const m = picked ? (poolTeam.members ?? []).find((x) => x.id === lineupMemberId(picked)) : undefined
            if (!picked || !m) {
              return (
                <p key={lane} className="flex items-baseline gap-1.5 border-b border-rule pb-2 text-[13px] text-ink-low last:border-b-0">
                  {t('team.draft.lineupNobody')}<span className="ml-auto shrink-0 text-[11.5px]">{lane}</span>
                </p>
              )
            }
            const header = <LanePicker lane={lane} candidates={lineup.candidates[lane]} picked={picked} onPick={(k) => lineup.onPick(lane, k)} />
            // The pool of the lane the player is picked in (their main pool, or their pool in that other lane).
            return <MemberPoolBlock key={lane} member={m} role={lane} usedChampions={usedChampions} entries={picked.memberId ? undefined : m.champPool ?? NO_ENTRIES} header={header} />
          })}
          <TierLegend />
        </div>
      ) : (poolTeam.members ?? []).length === 0 ? (
        <p className="text-xs text-hextech-text-dim italic text-center py-4 px-2">
          {t('team.draft.noMembers', { defaultValue: 'No members on this team yet.' })}
        </p>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-2">
          {(poolTeam.members ?? [])
            .slice() // avoid in-place sort of the original array reference
            .sort((a, b) => roleOrder(a.role) - roleOrder(b.role))
            .map((m) => <MemberPoolBlock key={m.id} member={m} usedChampions={usedChampions} />)}
          <TierLegend />
        </div>
      )}
    </Card>
  )
}

const ROLE_ORDER = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT']
/** The shared lane order (src/lib/roleOrder.ts): Riot spellings too, a missing role last. */
function roleOrder(r: string): number {
  return roleRank(r)
}

const NO_ENTRIES: ChampionPoolEntry[] = []

/** A lane's player: a menu when the lane has a sub or a trial player, the status badge beside. */
function TierLegend() {
  return (
    <p className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11.5px] text-ink-low">
      {(['main', 'comfort', 'flex', 'new'] as const).map((tier) => (
        <span key={tier} className="flex items-center gap-1"><span aria-hidden className="h-2.5 w-2.5 rounded-sm border-2" style={{ borderColor: TIER_COLOR[tier] }} />{tier}</span>
      ))}
    </p>
  )
}

/** The pool team's member id of a lineup pick (a guest or trial player has no team member). */
function lineupMemberId(c: LaneCandidate): string {
  return c.memberId ?? `cand:${c.key}`
}

function LanePicker({ lane, candidates, picked, onPick }: { lane: DraftLane; candidates: LaneCandidate[]; picked: LaneCandidate; onPick: (key: string) => void }) {
  const { t } = useTranslation()
  return (
    <p className="mb-1 flex items-center gap-1.5">
      {candidates.length > 1 ? (
        <Select value={picked.key} onValueChange={onPick}>
          <SelectTrigger aria-label={t('team.draft.lineupPick', { lane })} title={t('team.draft.lineupPick', { lane })}
            className="h-7 w-auto min-w-0 max-w-[170px] gap-1 px-1.5 py-0 text-[13px] font-bold">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {candidates.map((c) => <SelectItem key={c.key} value={c.key}>{c.name} · {c.offRole ? t('team.pool.slots.offRole') : c.status === 'starter' ? t('playerStatus.starter') : c.status === 'sub' ? t('playerStatus.sub') : t('playerStatus.trial')}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <span className="truncate text-[13px] font-bold text-ink-hi">{picked.name}</span>
      )}
      <PlayerStatusBadge status={picked.status} />
      <span className="ml-auto shrink-0 text-[11.5px] text-ink-low">{lane}</span>
    </p>
  )
}

function MemberPoolBlock({ member, usedChampions, entries, header, role }: {
  /** 11/12: the lane to show (lineup); absent = the member's main role. */
  role?: string
  /** A trial player's pool, given (not read from the team roster). */
  entries?: ChampionPoolEntry[]
  /** Replaces the name line (the lineup picker). */
  header?: ReactNode
  member: TeamMember
  /** Champions already in the draft — greyed out in the displayed pool. */
  usedChampions: Set<string>
}) {
  const { t } = useTranslation()
  const [pool, setPool] = useState<ChampionPoolEntry[]>([])

  useEffect(() => {
    if (entries) { setPool(entries); return }
    let cancelled = false
    window.api.listChampionPool(member.id)
      .then((p) => { if (!cancelled) setPool(p) })
      .catch(() => { /* keep empty */ })
    return () => { cancelled = true }
  }, [member.id, entries])

  // Filter to the member's assigned role only — a TOP laner's draft pool
  // shouldn't show off-role flex picks (Braum on a TOP main, etc.).
  // Pool entries from older scouts may have other roles; they're hidden but
  // still in the DB for the dedicated Champion Pool tab.
  const memberRole = (role || member.role || '').toUpperCase()
  const groups = useMemo(() => {
    const out: Record<string, ChampionPoolEntry[]> = { main: [], new: [], comfort: [], flex: [], learning: [] }
    for (const e of pool) {
      // Lane names on both sides (MIDDLE / MID, UTILITY / SUPPORT…): the lineup passes a lane, the pool stores a role.
      if ((draftLaneOf(e.role) ?? e.role.toUpperCase()) !== (draftLaneOf(memberRole) ?? memberRole)) continue
      out[isTier(e.tier) ? e.tier : 'flex'].push(e)
    }
    return out
  }, [pool, memberRole])

  // Layout audit 02/12 (DIRECTION « Règles de mise en page », mock-up 43-draft): one line of icons per player, the tier
  // in the icon's border colour (main → comfort → flex → new; « learning » stays hidden), the legend under the list.
  const ordered = (['main', 'comfort', 'flex', 'new'] as const).flatMap((tier) => groups[tier])
  return (
    <div className="border-b border-rule pb-2 last:border-b-0">
      {header ?? (
        <p className="mb-1 flex items-baseline gap-1.5">
          <span className="truncate text-[13px] font-bold text-ink-hi">{member.displayName}</span>
          <span className="ml-auto shrink-0 text-[11.5px] text-ink-low">{member.role}</span>
        </p>
      )}
      {pool.length === 0 || ordered.length === 0 ? (
        <p className="text-xs italic text-ink-low">{t('team.draft.poolEmpty')}</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {ordered.map((e) => (
            <PoolMiniIcon
              key={e.id}
              championKey={e.championKey}
              tier={e.tier}
              winRate={e.winRate ?? undefined}
              playRate={e.playRate ?? undefined}
              masteryPoints={e.masteryPoints ?? undefined}
              kda={e.kda ?? undefined}
              used={usedChampions.has(e.championKey)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function PoolMiniIcon({ championKey, tier, winRate, playRate, masteryPoints, kda, used }: {
  championKey: string
  tier: string
  winRate?: number
  playRate?: number
  masteryPoints?: number
  kda?: number
  /** True when this champion is already used somewhere in the active draft
   *  — applies a grayscale + reduced opacity treatment so the user can
   *  scan a player's pool for what's still pickable. */
  used?: boolean
}) {
  const { t } = useTranslation()
  const iconUrl = useChampionIconUrl(championKey)
  // Tooltip aggregates everything we know — game count, win rate, mastery,
  // KDA. No threat info here on purpose: threat highlighting only belongs
  // in the central draft grid (see ThreatLegend/ChampionPickButton above),
  // never in this own/opponent pool browser — showing it twice just made
  // the sidebar noisy without adding information.
  const lines = [
    championKey,
    playRate ? t('team.pool.board.gamesShort', { count: playRate }) : null,
    winRate !== undefined ? `${winRate}% WR` : null,
    kda !== undefined ? `${nf(kda, 1)} KDA` : null,
    masteryPoints ? t('team.pool.board.masteryLine', { k: Math.round(masteryPoints / 1000) }) : null,
    used ? t('team.draft.alreadyInDraft') : null,
  ].filter(Boolean) as string[]
  return (
    <div
      title={lines.join('\n')}
      className={cn(
        // Larger icons (40×40) so champions are recognizable without hovering.
        // Tier color is on a thicker border to keep main/comfort/flex obvious
        // even at this size.
        // 07/12: 48 px on a wide screen, where the sidebar has the height for it.
        'relative h-10 w-10 min-[1700px]:h-12 min-[1700px]:w-12 rounded overflow-hidden border-2 bg-raised group/icon transition-all',
        !isTier(tier) && 'border-hextech-border-dim',
        // Greyed-out treatment for champions already in the draft. We
        // grayscale + dim instead of hiding so the user can still see
        // they're there (and use the WR/mastery info to compare).
        used && 'grayscale opacity-40',
      )}
      style={isTier(tier) ? { borderColor: TIER_COLOR[tier] } : undefined}
    >
      {iconUrl && <img src={iconUrl} alt={championKey} loading="lazy" decoding="async" className="w-full h-full object-cover" />}
      {/* Win rate badge on the bottom — only shown for entries with data
          (auto-filled / scouted). Manual entries stay clean. */}
      {winRate !== undefined && playRate !== undefined && (
        <span className="absolute bottom-0 inset-x-0 bg-black/75 text-xs font-bold text-white text-center leading-tight py-px">
          {winRate}%
        </span>
      )}
      {/* "Used" marker — small check-style overlay so the eye can spot
          drafted picks without needing to read the tooltip. */}
      {used && (
        <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="bg-black/70 rounded-full p-0.5">
            <X className="h-3 w-3 text-white/90" />
          </span>
        </span>
      )}
    </div>
  )
}

interface RoleDistribution {
  /** champions assigned per canonical role (TOP/JUNGLE/MID/ADC/SUPPORT) */
  byRole: Record<string, string[]>
  /** champions we couldn't confidently attribute */
  unknownChamps: string[]
  unknown: number
  totalPicks: number
}

/**
 * Best-effort role attribution for each pick:
 *   1. Look the champion up in the team's members' pools. If exactly one
 *      member has it, take that member's role. If multiple have it, pick
 *      the one where it's highest-tier (main > new > comfort > flex > learning).
 *   2. If not in any pool, fall back to a tag heuristic (Marksman→ADC,
 *      Support→SUPPORT, Mage→MID, Tank→TOP, Assassin→MID, Fighter→TOP).
 *      These defaults match the most common pro mapping; users can disagree
 *      and it'll fall into "?" if no tag matches.
 *   3. Otherwise classify as unknown ("?").
 *
 * Returns a stable object so all 5 canonical roles always appear in the UI
 * (empty roles render as faded badges).
 */
function computeRoleDistribution(
  picks: (string | null)[],
  team: Team | null,
  champions: ChampionMeta[],
): RoleDistribution {
  const byRole: Record<string, string[]> = { TOP: [], JUNGLE: [], MID: [], ADC: [], SUPPORT: [] }
  const unknownChamps: string[] = []
  let total = 0

  for (const key of picks) {
    if (!key) continue
    total++
    const role = attributeRole(key, team, champions)
    if (role && byRole[role]) {
      byRole[role].push(key)
    } else {
      unknownChamps.push(key)
    }
  }
  return { byRole, unknownChamps, unknown: unknownChamps.length, totalPicks: total }
}


function attributeRole(championKey: string, team: Team | null, champions: ChampionMeta[]): string | null {
  // 1) Search the team's pools — most accurate signal since the team has
  // explicitly assigned this champion to a member playing that role.
  if (team?.members) {
    let bestRole: string | null = null
    let bestScore = -1
    for (const m of team.members) {
      const entry = m.champPool?.find((e) => e.championKey === championKey)
      if (!entry) continue
      const score = isTier(entry.tier) ? TIER_RANK[entry.tier] : 0
      if (score > bestScore) {
        bestScore = score
        bestRole = entry.role.toUpperCase()
      }
    }
    if (bestRole && bestRole in { TOP: 1, JUNGLE: 1, MID: 1, ADC: 1, SUPPORT: 1 }) return bestRole
  }

  // 2) Curated mapping fallback (championRoles.ts) — uses the primary role
  // for unknown picks. Falls back internally to a tag heuristic for new
  // champions not yet in the catalog.
  const c = champions.find((c) => c.key === championKey)
  const roles = getChampionRoles(championKey, c?.tags ?? [])
  return roles[0] ?? null
}

/**
 * The draft's phase in one sentence (refonte v2): « Picks, phase 1 · Rouge choisit (R2) », and the step out of 20.
 * Phases are the four official ones: bans 1-3, picks 1-3, bans 4-5, picks 4-5.
 */
function DraftPhaseBar({ activeSlot }: { activeSlot: DraftSlot | null }) {
  const { t } = useTranslation()
  if (!activeSlot) return null
  const step = DRAFT_SEQUENCE.findIndex((x) => x.side === activeSlot.side && x.type === activeSlot.type && x.index === activeSlot.index) + 1
  const phase = activeSlot.type === 'ban' ? (activeSlot.index < 3 ? 1 : 2) : (activeSlot.index < 3 ? 1 : 2)
  const code = `${activeSlot.side === 'blue' ? 'B' : 'R'}${activeSlot.index + 1}`
  return (
    <p role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface px-4 py-2.5 text-sm text-ink-hi">
      <span className="flex items-center gap-2">
        <span aria-hidden className="h-2 w-2 rounded-full bg-fatale" style={{ backgroundColor: activeSlot.side === 'blue' ? 'var(--blue)' : 'var(--fatale)' }} />
        {t('team.draft.phaseLine', { kind: t(`team.draft.kind.${activeSlot.type}`), phase, side: t(`team.draft.sideName.${activeSlot.side}`), action: t(`team.draft.action.${activeSlot.type}`), slot: code })}
      </span>
      <span className="text-ink-low">{t('team.draft.stepOf', { step, total: DRAFT_SEQUENCE.length })}</span>
    </p>
  )
}
