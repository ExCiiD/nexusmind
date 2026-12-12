/**
 * Champion Pool (Coaching & Management → Champion Pool, and the web Team
 * page): one player's pool as a board of tiers, from the Penpot design
 * "Équipe — Champion Pool v2". A player selector, the pool header with its
 * actions, the share of games per champion, one lane per tier (Learning
 * folded) and a dialog to add champions by hand. A tile is dragged to
 * another lane, or clicked, to pick its tier by hand: auto-fill keeps it.
 * Tiers come from src/lib/threatCore.ts, the board's numbers from
 * src/lib/poolView.ts, the pieces from ./ChampionPoolBoard.tsx.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useToast } from '@/hooks/useToast'
import { useAllChampions } from '@/hooks/useAllChampions'
import { useProfilePrefs } from '@/components/Profile/ProfileCard'
import { useUserStore } from '@/store/useUserStore'
import { useBackgroundJobsStore } from '@/store/useBackgroundJobsStore'
import { ScopeDialog, type FetchScope } from '@/components/team/ScopeDialog'
import type { Team, TeamMember, ChampionPoolEntry } from '@/lib/ipc'
import { compareByRole, type Role } from '@/lib/championRoles'
import { lookForMember, type LookSources } from '@/lib/playerCard'
import { groupByTier, summarizePool, tierCounts } from '@/lib/poolView'
import type { Tier } from '@/lib/threatCore'
import { RenamedNote } from '@/components/team/RenamedNote'
import { riotErrorText } from '@/lib/riotErrors'
import {
  AddChampionDialog,
  LearningLane,
  PoolHeader,
  GamesDonut,
  TierLane,
  countsLabel,
  isPoolRole,
  useMemberLooks,
} from './ChampionPoolBoard'
import { TrialPoolBoard, slotCounts, starterFor, trialMeta, useTrialPools } from './TrialPoolSection'
import { LaneSlotsRow } from './LaneSlotsRow'
import { useRosterEntries } from '@/components/team/PlayerStatusBadge'
import { laneSlots, type LaneOption } from '@/lib/laneSlotsCore'
import { useProfileLaneOf } from '@/hooks/useGroupRoster'
import { laneOf, type Lane } from '@/lib/roleOrder'
import { iconUrl } from '@/lib/profile'
import { extraLanesOf, handPoolRoles, loadGroupPoolRoles, loadManualPoolRoles, setHandPoolRoles } from '@/lib/poolRolesCore'


/** Lanes shown open, in display order; "learning" is folded below them. */
const OPEN_LANES: Tier[] = ['main', 'comfort', 'flex', 'new']

interface Props {
  team: Team | null
  /** Called when team membership or pools change — parent should re-fetch */
  onChange?: () => void
  /** Lot 11: the cloud group (Coaching) — adds the « Joueurs en essai » row. */
  groupId?: string | null
}

const hasRiotId = (m: TeamMember) => !!(m.ign && m.tagLine && m.region)
const roleOf = (m: TeamMember | undefined): Role => {
  const r = laneOf(m?.role) ?? ''
  return isPoolRole(r) ? r : 'MID'
}

/** The slot chosen per lane, remembered per team (DECISIONS 02/12: « pouvoir changer le joueur de chacun des 5 slots »). */
const slotKey = (teamId: string, lane: Lane) => `ascend:pool-slot:${teamId}:${lane}`
function readChosen(teamId: string | undefined): Partial<Record<Lane, string>> {
  const out: Partial<Record<Lane, string>> = {}
  if (!teamId) return out
  try { for (const l of ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const) { const v = localStorage.getItem(slotKey(teamId, l)); if (v) out[l] = v } } catch { /* private window */ }
  return out
}

export function ChampPoolTab({ team, onChange, groupId }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const { champions, loading: champsLoading } = useAllChampions()
  const [pool, setPool] = useState<ChampionPoolEntry[]>([])
  const [poolLoading, setPoolLoading] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [learningOpen, setLearningOpen] = useState(false)
  // Refresh from Riot: the scope dialog opens first, for the selected
  // player or for the whole team.
  const [scopeFor, setScopeFor] = useState<'member' | 'team' | null>(null)
  // The fetch loop lives in the global store so it survives navigation;
  // a job whose label names this team is "ours".
  const runningAutoFill = useBackgroundJobsStore(
    (s) => s.jobs.find((j) => j.kind === 'autoFill' && team && j.label.includes(team.name)) ?? null,
  )
  const startAutoFillJob = useBackgroundJobsStore((s) => s.runAutoFill)
  const cancelJob = useBackgroundJobsStore((s) => s.cancelJob)

  // Natural lane order (TOP → JGL → MID → ADC → SUP).
  const members = useMemo(() => [...(team?.members ?? [])].sort(compareByRole), [team?.members])
  const eligibleMembers = useMemo(() => members.filter(hasRiotId), [members])

  // One slot per lane (DECISIONS 02/12): the starter by default, a sub or a trial player swapped in, remembered per lane.
  const trials = useTrialPools(groupId)
  const [chosen, setChosen] = useState<Partial<Record<Lane, string>>>(() => readChosen(team?.id))
  useEffect(() => { setChosen(readChosen(team?.id)) }, [team?.id])
  const rosterEntries = useRosterEntries(groupId)
  // 11/12 (« ExCiiD a fait des games supports… »): a member is also offered in the lanes they played in team games (their
  // pool has entries there, kept by the auto-fill) and in the lanes the staff added by hand (remembered on this PC).
  const [rolesTick, setRolesTick] = useState(0)
  // Beta.2 audit: the hand-added roles come from the synced preference (desktop), read once.
  useEffect(() => { void loadManualPoolRoles().then(() => setRolesTick((n) => n + 1)) }, [])
  // 11/12: and the roles the group's staff added (shared with every staff member's PC).
  useEffect(() => { void loadGroupPoolRoles(team?.groupId ?? groupId).then(() => setRolesTick((n) => n + 1)) }, [team?.groupId, groupId])
  const extraLanes = useCallback((m: TeamMember) => extraLanesOf(m, handPoolRoles(m)), [rolesTick]) // eslint-disable-line react-hooks/exhaustive-deps
  const changeHandRoles = (memberId: string, next: (cur: Lane[]) => Lane[]) => {
    const m = members.find((x) => x.id === memberId)
    if (!m) return
    setHandPoolRoles(m, next(handPoolRoles(m)), team?.groupId ?? groupId)
      .catch((err) => toast({ title: t(/NOT_STAFF/.test(String((err as Error)?.message ?? err)) ? 'team.pool.slots.staffOnly' : 'team.pool.slots.roleError'), variant: 'destructive' }))
      .finally(() => setRolesTick((n) => n + 1))
  }
  // 12/12: one roster on every screen (rosterCore): every trial file (a closed one ends the trial), the profile lane.
  const profileLaneOf = useProfileLaneOf()
  const slots = useMemo(() => laneSlots(members, rosterEntries, trials.all, chosen, extraLanes, profileLaneOf), [members, rosterEntries, trials.all, chosen, extraLanes, profileLaneOf])
  const [selectedLane, setSelectedLane] = useState<Lane | null>(null)
  const lane = (selectedLane && slots.find((s) => s.lane === selectedLane)?.shown ? selectedLane : null) ?? slots.find((s) => s.shown)?.lane ?? null
  const current: LaneOption | null = slots.find((s) => s.lane === lane)?.shown ?? null
  const choose = (l: Lane, key: string) => {
    setChosen((cur) => ({ ...cur, [l]: key }))
    if (team?.id) { try { localStorage.setItem(slotKey(team.id, l), key) } catch { /* no memory */ } }
  }
  // A member with no lane is in no slot: the board still opens on the first member then.
  const selectedMember = current ? (current.kind === 'member' ? current.member : undefined) : members[0]
  const effectiveMemberId = selectedMember?.id ?? null
  // The board is the pool of the slot's lane: the main role's pool, or that player's pool in an extra lane (only that
  // lane's champions and games; their main-role pool is untouched).
  const role: Role = current?.kind === 'member' && lane && isPoolRole(lane) ? lane : roleOf(selectedMember)

  // Lot 11: a trial player in the slot shows their pool (and the comparison with the starter).
  // A merged person (team member + trial candidate): their team pool once it is loaded and holds the lane, else the
  // trial pool (SoloQ and team games).
  const memberLanePool = pool.filter((e) => e.role === role).length
  const trialShown = current?.kind === 'trial' ? current.candidate
    : current?.kind === 'member' && current.candidate && !poolLoading && memberLanePool === 0 ? current.candidate : null
  const trialRole: Role | null = trialShown && lane ? lane : null
  const [compareOn, setCompareOn] = useState(false)
  // The trial pools load for the candidate each lane shows: keep it the one in the slot.
  useEffect(() => { if (trialShown && trialRole && trials.shown[trialRole]?.id !== trialShown.id) trials.choose(trialRole, trialShown.id) }, [trialShown, trialRole, trials])
  const trialStarter = useMemo(() => (trialRole ? starterFor(trialRole, trials.roster, members) : null), [trialRole, trials.roster, members])
  const [starterPool, setStarterPool] = useState<ChampionPoolEntry[] | null>(null)
  useEffect(() => {
    setStarterPool(null)
    if (!trialStarter) return
    let alive = true
    // The roster's pool, read in parallel with the trial's SoloQ pages (local, no Riot call).
    const local = trialStarter.champPool
    const load = local ? Promise.resolve(local) : window.api.listChampionPool(trialStarter.id)
    load.then((p) => { if (alive) setStarterPool(p) }).catch(() => { if (alive) setStarterPool([]) })
    return () => { alive = false }
  }, [trialStarter])

  // Profile looks for the selector (same sources as the roster cards).
  const user = useUserStore((s) => s.user)
  const prefs = useProfilePrefs(user?.id)
  const looks = useMemberLooks()
  const lookSources = useMemo<LookSources>(() => ({
    me: user
      ? {
          puuid: user.puuid,
          riotId: user.tagLine ? `${user.summonerName}#${user.tagLine}` : user.summonerName,
          look: prefs ? { iconId: prefs.iconId, bannerId: prefs.bannerId } : null,
        }
      : null,
    looks,
  }), [user, prefs, looks])

  const nameOf = useMemo(() => {
    const names = new Map(champions.map((c) => [c.key, c.name]))
    return (key: string) => names.get(key) ?? key
  }, [champions])

  // Duplicate detection — progressively looser keys (puuid, Riot ID, IGN,
  // display name); a member sharing any key with an earlier one is a dupe.
  const duplicateCount = useMemo(() => {
    const norm = (s?: string | null) => (s ?? '').toLowerCase().trim()
    const keyToCanonical = new Map<string, string>()
    let dupes = 0
    for (const m of members) {
      const candidates: string[] = []
      if (m.puuid) candidates.push(`puuid:${m.puuid}`)
      if (m.ign && m.tagLine) candidates.push(`riot:${norm(m.ign)}#${norm(m.tagLine)}`)
      if (m.ign) candidates.push(`ign:${norm(m.ign)}`)
      if (m.displayName) candidates.push(`name:${norm(m.displayName)}`)
      if (candidates.length === 0) continue
      const existingCanonical = candidates.map((c) => keyToCanonical.get(c)).find(Boolean)
      if (existingCanonical) dupes++
      for (const c of candidates) keyToCanonical.set(c, existingCanonical ?? candidates[0])
    }
    return dupes
  }, [members])
  const [dedupeRunning, setDedupeRunning] = useState(false)

  const reloadPool = useCallback((memberId: string) => {
    setPoolLoading(true)
    return window.api.listChampionPool(memberId)
      .then(setPool)
      .finally(() => setPoolLoading(false))
  }, [])

  useEffect(() => {
    if (!effectiveMemberId) {
      setPool([])
      return
    }
    let cancelled = false
    setPoolLoading(true)
    window.api.listChampionPool(effectiveMemberId)
      .then((res) => { if (!cancelled) setPool(res) })
      .finally(() => { if (!cancelled) setPoolLoading(false) })
    return () => { cancelled = true }
  }, [effectiveMemberId])

  // The selected player's pool in their role (off-role entries from a
  // multi-role scout stay in the database for the Draft Sim).
  const roleEntries = useMemo(() => pool.filter((p) => p.role === role), [pool, role])
  const groups = useMemo(() => groupByTier(roleEntries), [roleEntries])
  const summary = useMemo(() => summarizePool(roleEntries), [roleEntries])
  const entryOf = useCallback((championKey: string) => roleEntries.find((e) => e.championKey === championKey), [roleEntries])

  if (!team) {
    return <Card className="p-6 text-center text-hextech-text-dim">
      {t('team.pool.noTeam', { defaultValue: 'Create a team and add members first.' })}
    </Card>
  }
  if (members.length === 0) {
    return <Card className="p-6 text-center text-hextech-text-dim">
      {t('team.pool.noMembers', { defaultValue: 'Add at least one member to manage their pool.' })}
    </Card>
  }

  const countsOf = (m: TeamMember, inLane?: Lane): string | null => {
    const r = inLane && isPoolRole(inLane) ? inLane : roleOf(m)
    const entries = (m.id === effectiveMemberId ? pool : m.champPool ?? []).filter((e) => e.role === r)
    if (entries.length === 0) return null
    return countsLabel(tierCounts(entries)) || t('team.pool.board.champions', { count: entries.length })
  }

  const upsert = async (championKey: string, entryRole: string, tier: Tier) => {
    if (!effectiveMemberId) return
    try {
      const updated = await window.api.upsertChampionPool(effectiveMemberId, championKey, entryRole, { tier })
      setPool((prev) => {
        const key = `${championKey}|${entryRole}`
        const idx = prev.findIndex((p) => `${p.championKey}|${p.role}` === key)
        if (idx >= 0) return prev.map((p, i) => (i === idx ? updated : p))
        return [...prev, updated]
      })
      onChange?.()
    } catch (err) {
      toast({ title: t('team.pool.board.updateFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const remove = async (entry: ChampionPoolEntry) => {
    try {
      await window.api.removeChampionPoolEntry(entry.id)
      setPool((prev) => prev.filter((p) => p.id !== entry.id))
      onChange?.()
    } catch (err) {
      toast({ title: t('team.pool.board.removeFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const moveEntry = (entry: ChampionPoolEntry, tier: Tier) => {
    if (entry.tier !== tier) void upsert(entry.championKey, entry.role, tier)
  }
  const dropEntry = (entryId: string, tier: Tier) => {
    setDragId(null)
    const entry = pool.find((p) => p.id === entryId)
    if (entry) moveEntry(entry, tier)
  }

  const handleDedupe = async () => {
    if (dedupeRunning) return
    setDedupeRunning(true)
    try {
      const res = await window.api.dedupeTeamMembers(team.id)
      toast({ title: t('team.pool.dedupeDone', { defaultValue: 'Removed {{count}} duplicate(s)', count: res.removed }) })
      onChange?.()
    } catch (err) {
      console.error('[ChampPoolTab] dedupe failed', err)
      toast({
        title: t('team.pool.dedupeFailed', { defaultValue: 'Could not remove duplicates' }),
        description: (err as Error).message,
        variant: 'destructive',
      })
    } finally {
      setDedupeRunning(false)
    }
  }

  const refreshTargets = (mode: 'member' | 'team'): TeamMember[] =>
    mode === 'team' ? eligibleMembers : selectedMember && hasRiotId(selectedMember) ? [selectedMember] : []

  /** Opens the Quick/Complete scope picker; the fetch starts in runRefresh. */
  const openRefresh = (mode: 'member' | 'team') => {
    if (refreshTargets(mode).length === 0) {
      toast({
        title: t('team.pool.autoFillMissingInfo', { defaultValue: 'IGN, tag and region required' }),
        description: t('team.pool.autoFillMissingInfoDesc', { defaultValue: 'Edit the member in the Roster tab to add their Riot ID first.' }),
        variant: 'destructive',
      })
      return
    }
    setScopeFor(mode)
  }

  const runRefresh = async (scope: FetchScope) => {
    const mode = scopeFor ?? 'member'
    setScopeFor(null)
    const targets = refreshTargets(mode)
    if (targets.length === 0) return
    const skipped = mode === 'team' ? members.filter((m) => !hasRiotId(m)) : []
    await startAutoFillJob({
      label: t('team.pool.autoFillJobLabel', { defaultValue: 'Auto-fill — {{team}}', team: team.name }),
      members: targets,
      scope,
      onDone: ({ upserted, matches, cancelled, failed, rateLimited }) => {
        if (effectiveMemberId) void reloadPool(effectiveMemberId)
        onChange?.()
        if (cancelled) {
          toast({
            title: t('team.pool.autoFillCancelled', { defaultValue: 'Auto-fill cancelled' }),
            description: t('team.pool.autoFillCancelledDesc', { defaultValue: '{{upserted}} champions added before stopping.', upserted }),
          })
          return
        }
        if (mode === 'member' && failed.length === 0) {
          toast({
            title: t('team.pool.board.refreshDone', { name: targets[0].displayName }),
            description: t('team.pool.autoFillAllSummaryShort', { defaultValue: '{{upserted}} champions · {{matches}} games scanned', upserted, matches }),
          })
          return
        }
        if (failed.length === 0 && skipped.length === 0) {
          toast({
            title: t('team.pool.autoFillAllDone', { defaultValue: 'All {{count}} pools auto-filled', count: targets.length }),
            description: t('team.pool.autoFillAllSummaryShort', { defaultValue: '{{upserted}} champions · {{matches}} games scanned', upserted, matches }),
          })
        } else {
          toast({
            title: t('team.pool.autoFillPartial', {
              defaultValue: '{{ok}}/{{total}} pools auto-filled',
              ok: targets.length - failed.length,
              total: mode === 'team' ? members.length : 1,
            }),
            description: [
              rateLimited && riotErrorText(rateLimited, t),
              upserted > 0 && `${upserted} champions`,
              failed.length > 0 && `${failed.length} ✗ ${failed.slice(0, 2).join(', ')}${failed.length > 2 ? '…' : ''}`,
              skipped.length > 0 && t('team.pool.board.skippedNoRiotId', { count: skipped.length }),
            ].filter(Boolean).join(' · '),
            variant: failed.length > 0 ? 'destructive' : 'default',
          })
        }
      },
    })
  }

  const memberName = selectedMember?.displayName ?? ''
  const fetching = !!runningAutoFill
  const laneProps = {
    nameOf,
    latestPlay: summary.latestPlay,
    dragging: dragId != null,
    onDropEntry: dropEntry,
    onMove: moveEntry,
    onRemove: (e: ChampionPoolEntry) => { void remove(e) },
    onDragStart: (id: string) => setDragId(id),
    onDragEnd: () => setDragId(null),
  }

  return (
    <TooltipProvider delayDuration={150}>
      <div className="space-y-3">
        <LaneSlotsRow
          slots={slots}
          selectedLane={lane}
          onSelect={setSelectedLane}
          onChoose={choose}
          iconOf={(o) => { if (o.kind !== 'member') return null; const id = lookForMember(o.member, lookSources)?.iconId; return id ? iconUrl(id) : null }}
          countsOf={(o, l) => (o.kind === 'member' ? countsOf(o.member, l) ?? (o.candidate ? slotCounts(o.candidate, trials, t) : t(o.offRole ? 'team.pool.slots.offRoleEmpty' : 'team.pool.board.notFetched')) : slotCounts(o.candidate, trials, t))}
          roles={{
            addable: (l) => {
              const offered = new Set(slots.find((s) => s.lane === l)?.options.flatMap((o) => (o.kind === 'member' ? [o.member.id] : [])) ?? [])
              return members.filter((m) => laneOf(m.role) && laneOf(m.role) !== l && !offered.has(m.id)).map((m) => ({ id: m.id, name: m.displayName }))
            },
            onAdd: (l, id) => changeHandRoles(id, (cur) => [...cur, l]),
            isManual: (o, l) => o.kind === 'member' && handPoolRoles(o.member).includes(l),
            onRemove: (l, id) => changeHandRoles(id, (cur) => cur.filter((x) => x !== l)),
          }}
          metaOf={(o) => (o.candidate ? trialMeta(o.candidate, t, i18n.language) : null)}
        />
        {trialShown ? (
          <TrialPoolBoard
            key={trialShown.id}
            candidate={trialShown}
            pools={trials}
            nameOf={nameOf}
            starter={trialStarter}
            starterPool={starterPool ? starterPool.filter((e) => e.role === trialShown.role) : null}
            compareOn={compareOn}
            onCompare={setCompareOn}
          />
        ) : (<>
        {selectedMember && <RenamedNote member={selectedMember} onCleared={() => onChange?.()} />}

        <PoolHeader
          title={t('team.pool.board.title', { role: t(`team.pool.board.role.${role}`), name: memberName })}
          summary={summary}
        >
          {duplicateCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={handleDedupe}
              disabled={dedupeRunning}
              className="border-amber-500/50 text-amber-300 hover:bg-amber-500/10"
              title={t('team.pool.dedupeHint', { defaultValue: 'Merge members that share the same Riot ID. The oldest entry is kept, champion pools are merged.' })}
            >
              {dedupeRunning ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Trash2 className="mr-1.5 h-3.5 w-3.5" />}
              {t('team.pool.removeDuplicates', { defaultValue: 'Remove {{count}} duplicate(s)', count: duplicateCount })}
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t('team.pool.board.addChampion')}
          </Button>
          {eligibleMembers.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              className="text-hextech-text hover:text-hextech-text-bright"
              onClick={() => openRefresh('team')}
              disabled={fetching}
              title={t('team.pool.autoFillAllHint', { defaultValue: 'Pulls mastery + full season match history from Riot.' })}
            >
              {t('team.pool.board.refreshTeam', { count: eligibleMembers.length })}
            </Button>
          )}
          <Button size="sm" onClick={() => openRefresh('member')} disabled={fetching}>
            {fetching ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
            {runningAutoFill
              ? t('team.pool.autoFillProgress', {
                  defaultValue: 'Filling {{name}} ({{done}}/{{total}})…',
                  name: runningAutoFill.currentName ?? '…',
                  done: Math.min(runningAutoFill.done + 1, runningAutoFill.total),
                  total: runningAutoFill.total,
                })
              : t('team.pool.board.refresh')}
          </Button>
          {/* Audit 10/12: « Annuler » next to the refresh, not only in the global jobs indicator. */}
          <CancelLoadButton busy={!!runningAutoFill} onCancel={() => { if (runningAutoFill) cancelJob(runningAutoFill.id) }} />
        </PoolHeader>

        {poolLoading && roleEntries.length === 0 ? (
          <Card className="flex items-center justify-center gap-2 p-6 text-sm text-hextech-text-dim">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('common.loading')}
          </Card>
        ) : (
          // Layout audit 02/12: the tiers in 2 columns from 1280 px. 07/12 (user): the games' share as a donut, under Main
          // and Comfort in the left column (it filled an empty area there), instead of a full-width bar above the tiers.
          // The empty side depends on the pool and the width: the donut goes under the shorter column (measured).
          // 10/12 (counter-audit): every block (the 4 tiers, Learning, the donut) goes to the column that makes both
          // columns end at the same height (measured), instead of the donut alone.
          <BalancedColumns
            items={[
              ...OPEN_LANES.map((tier) => ({ key: tier, node: <TierLane tier={tier} entries={groups[tier]} {...laneProps} /> })),
              { key: 'learning', node: <LearningLane entries={groups.learning} open={learningOpen} onOpenChange={setLearningOpen} {...laneProps} /> },
              { key: 'donut', node: <GamesDonut summary={summary} nameOf={nameOf} /> },
            ]}
          />
        )}

        <p className="text-[11px] text-hextech-text-dim">{t('team.pool.board.footnote')}</p>
        </>)}

        <ScopeDialog
          open={scopeFor != null}
          playerCount={scopeFor ? refreshTargets(scopeFor).length : 1}
          actionLabel={t('team.pool.autoFillScopeTitle', { defaultValue: 'How thorough should the auto-fill be?' })}
          onCancel={() => setScopeFor(null)}
          onConfirm={runRefresh}
        />
        <AddChampionDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          memberName={memberName}
          champions={champions}
          loading={champsLoading}
          entryOf={entryOf}
          onPick={(championKey, tier) => { void upsert(championKey, role, tier) }}
          onRemove={(entry) => { void remove(entry) }}
        />
      </div>
    </TooltipProvider>
  )
}

const COLUMN_GAP = 12

/**
 * 07/12: two columns from 1280 px. 10/12 (counter-audit: columns ended ~110 px apart): each block goes left or right
 * so that both columns end at the same height — every split is tried (the first block stays on the left, each column
 * keeps the blocks' order), on the blocks' measured heights. One column below 1280 px, in order.
 */
function BalancedColumns({ items }: { items: { key: string; node: ReactNode }[] }) {
  const refs = useRef<Record<string, HTMLDivElement | null>>({})
  // Bit i set = item i in the right column. Default: alternate after the first.
  const [mask, setMask] = useState(0)
  const keys = items.map((x) => x.key).join('|')
  useLayoutEffect(() => {
    const els = items.map((x) => refs.current[x.key]).filter((el): el is HTMLDivElement => !!el)
    const measure = () => {
      // One column below xl (1280 px): every block on the left, in order.
      if (!window.matchMedia('(min-width: 1280px)').matches) { setMask(0); return }
      const hs = items.map((x) => refs.current[x.key]?.offsetHeight ?? 0)
      const colH = (sel: (i: number) => boolean) => {
        const parts = hs.filter((h, i) => h > 0 && sel(i))
        return parts.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * COLUMN_GAP
      }
      let best = 0
      let bestDiff = Infinity
      // The first block stays on the left: masks over the others only (even masks).
      for (let m = 0; m < 1 << items.length; m += 2) {
        const diff = Math.abs(colH((i) => !(m & (1 << i))) - colH((i) => !!(m & (1 << i))))
        if (diff < bestDiff - 0.5) { best = m; bestDiff = diff }
      }
      setMask((prev) => (prev === best ? prev : best))
    }
    measure()
    const ro = new ResizeObserver(measure)
    els.forEach((el) => ro.observe(el))
    return () => ro.disconnect()
    // A block that changes column is a new element: observe again after each split (`mask`).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run when the set of blocks changes, not their nodes.
  }, [keys, mask])
  const block = (x: { key: string; node: ReactNode }) => (
    <div key={x.key} ref={(el) => { refs.current[x.key] = el }} className="empty:hidden">{x.node}</div>
  )
  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">{items.filter((_, i) => !(mask & (1 << i))).map(block)}</div>
      <div className="flex min-w-0 flex-col gap-3 empty:hidden">{items.filter((_, i) => !!(mask & (1 << i))).map(block)}</div>
    </div>
  )
}
