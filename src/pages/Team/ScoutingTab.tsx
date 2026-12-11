import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ChoiceRail, ToggleChip } from '@/components/ui/game-controls'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import { Plus, Trash2, RefreshCw, Loader2, UserPlus, Eye, Wand2, BarChart3, Link2, Monitor, FileText } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { opponentKeyOf } from '@/lib/analyst'
import { OpponentDossierPage } from '@/components/analyst/OpponentDossierPage'
import { EmptyState } from '@/components/ui/data-state'
import { cn } from '@/lib/utils'
import { useChampionIconUrl } from '@/hooks/useChampionIconUrl'
import { compareByRole, ROLES, type Role } from '@/lib/championRoles'
import type { Team, TeamMember, ChampionPoolEntry, TeamSynergyStats } from '@/lib/ipc'
import { BulkImportModal } from './BulkImportModal'
import { DashboardLayout } from './DashboardLayout'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { ScopeDialog, type FetchScope } from '@/components/team/ScopeDialog'
import { useBackgroundJobsStore, synergyKey } from '@/store/useBackgroundJobsStore'
import { wrText } from '@/lib/winrate'
import { riotErrorText } from '@/lib/riotErrors'
import { useCollab } from '@/hooks/useCollab'
import { ScoutProgressBanner } from '@/components/team/ScoutProgressBanner'
import { isSessionExpiredMessage, scoutErrorKind, type ScoutLive, type ScoutLiveMember } from '@/store/scoutLive'
import { isWebApp } from '@/lib/isWebApp'
import type { ScoutPoolEntry } from '@/lib/scoutEngine'
import { isLegacyStaff } from '@/lib/permissions'
import { PhoneScoutSummary } from '@/components/team/PhoneScoutSummary'
import type { PublishedDossier } from '@/lib/organisation'
import { nf } from '@/lib/format'
import { LIGHT_SCOUT_DEFAULT } from '@/lib/featureFlags'
import { scoutEstimate } from '@/lib/scoutEstimateCore'
import { compareLightEntries, isLightPool, recencyOf } from '@/lib/lightScoutCore'
import { rankLabel, type PlayerRanks, type Tier } from '@/lib/rankCore'
import { formatEta } from '@/components/team/ScoutProgressBanner'


/** `groupId`: the group picked in the section header — only its opponents
 *  are listed, plus the unassigned ones (local teams created before #7,
 *  `groupId === null`), shown apart with a button to attach them to this
 *  group. The web adapter is group-scoped already: its teams carry no
 *  `groupId` field and are all the group's. */
export function ScoutingTab({ groupId }: { groupId?: string }) {
  const { t } = useTranslation()
  const { groups } = useCollab()
  const groupHere = groups.find((g) => g.id === groupId)
  // The manager keeps the full Scouting (docs/AUDIT_LIAISONS.md, contract #49); only players and captains get the published dossiers.
  const isStaffHere = !groupHere || isLegacyStaff(groupHere.myRole, groupHere.myStaffRoles) || groupHere.myRole === 'manager'
  const [searchParams, setSearchParams] = useSearchParams()
  const { toast } = useToast()
  const [opponents, setOpponents] = useState<Team[]>([])
  const [loading, setLoading] = useState(true)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [pendingDelete, setPendingDelete] = useState<Team | null>(null)
  // Scope dialog state — discriminated by `kind` so a single dialog can
  // back both single-member scouting and team-wide scout-all flows.
  // `null` = closed. The `onConfirm` callback is built when the dialog
  // opens so it captures the right member / team in its closure.
  const [scopeRequest, setScopeRequest] = useState<
    | { kind: 'one'; member: TeamMember }
    | { kind: 'all'; team: Team }
    | null
  >(null)

  // Subscribe to global jobs so the row-level spinner reflects scouts in
  // progress even after the user navigates away and back. `currentName`
  // on a scoutAll job tells us which member is being processed RIGHT NOW.
  const scoutingMemberId = useBackgroundJobsStore(
    (s) => s.jobs.find((j) => j.kind === 'scoutAll' || j.kind === 'scoutOne')?.currentName ?? null,
  )
  // Lookup-by-displayName is fragile if names collide, but scoutingMemberId
  // is purely cosmetic (drives a spinner) and the team UI guarantees
  // unique display names per team. Worst case both rows spin briefly.
  const startScoutOneJob = useBackgroundJobsStore((s) => s.runScoutOne)
  const startScoutAllJob = useBackgroundJobsStore((s) => s.runScoutAll)
  const cancelJob = useBackgroundJobsStore((s) => s.cancelJob)
  const dismissScoutLive = useBackgroundJobsStore((s) => s.dismissScoutLive)
  // Progressive scout of the active team (lives in the store: it keeps going when the tab is left, and shows again on return).
  const liveScout = useBackgroundJobsStore((s) => (activeId ? s.scoutLive[activeId] : undefined))
  const liveJobId = useBackgroundJobsStore((s) => s.jobs.find((j) => j.scoutId && liveScout && j.scoutId === liveScout.scoutId)?.id ?? null)
  const resumeScout = useBackgroundJobsStore((s) => s.resumeScout)

  const load = async () => {
    setLoading(true)
    try {
      const list = await window.api.listTeams(groupId ? { isOpponent: true, groupId, includeUnassigned: true } : { isOpponent: true })
      setOpponents(list)
      if (!activeId && list.length > 0) setActiveId((list.find((o) => o.groupId !== null) ?? list[0]).id)
    } catch (err) {
      console.error('[ScoutingTab] Failed to load:', err)
    } finally {
      setLoading(false)
    }
  }

  // On mount and on a group change (the parent also remounts on group change):
  // load() picks the first opponent when none is active yet.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [groupId])

  const handleCreate = async () => {
    if (!newName.trim()) return
    try {
      const team = await window.api.createTeam({ name: newName.trim(), isOpponent: true, groupId })
      setNewName('')
      setCreating(false)
      setActiveId(team.id)
      await load()
    } catch (err) {
      toast({ title: t('team.scouting.createFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const handleDelete = async (id: string) => {
    try {
      await window.api.deleteTeam(id)
      if (activeId === id) setActiveId(null)
      await load()
    } catch (err) {
      toast({ title: t('team.scouting.deleteFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const activeTeam = opponents.find((o) => o.id === activeId) ?? null
  const groupOpponents = opponents.filter((o) => o.groupId !== null)
  const unassigned = opponents.filter((o) => o.groupId === null)
  const canLink = !!groupId && typeof window.api.linkTeamToGroup === 'function'
  const [linking, setLinking] = useState<string | null>(null)

  const handleLink = async (team: Team) => {
    if (!groupId) return
    setLinking(team.id)
    try {
      await window.api.linkTeamToGroup(team.id, groupId)
      await load()
      // The chip moved from the "unassigned" block to the group's list: keep
      // keyboard focus on it instead of losing it with the removed button.
      setTimeout(() => {
        document.querySelector<HTMLButtonElement>(`[data-opponent-chip="${team.id}"]`)?.focus()
      }, 0)
    } catch (err) {
      toast({ title: t('team.scouting.linkFailed'), description: (err as Error).message, variant: 'destructive' })
    } finally {
      setLinking(null)
    }
  }

  const teamChip = (team: Team) => (
    <div
      key={team.id}
      className={cn(
        'rounded-md text-sm font-medium transition-colors group flex items-center',
        team.id === activeId
          ? 'bg-hextech-red/20 text-hextech-red border border-hextech-red/40'
          : 'bg-white/5 text-hextech-text hover:bg-white/10',
      )}
    >
      <button
        type="button"
        data-opponent-chip={team.id}
        onClick={() => setActiveId(team.id)}
        aria-pressed={team.id === activeId}
        className="flex items-center gap-1 pl-3 pr-1 py-1 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Eye className="h-3 w-3" aria-hidden />
        {team.name}
      </button>
      <button
        type="button"
        onClick={() => setPendingDelete(team)}
        aria-label={t('team.scouting.deleteTeamAria', { name: team.name })}
        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity hover:text-hextech-red pr-2 py-1 rounded-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        <Trash2 className="h-3 w-3" aria-hidden />
      </button>
    </div>
  )

  /** Opens the scope picker for a single member's scout. The actual API
   *  call runs in `runScoutOne` once the user picks Quick vs Complete. */
  const handleScout = (memberId: string) => {
    const team = opponents.find((o) => o.id === activeId)
    const member = team?.members?.find((m) => m.id === memberId)
    if (!member) return
    if (!member.ign || !member.tagLine || !member.region) {
      toast({
        title: t('team.scouting.noRiotId', { defaultValue: 'Missing Riot ID' }),
        description: t('team.scouting.noRiotIdDesc', { defaultValue: 'Add IGN, tag, and region before scouting.' }),
        variant: 'destructive',
      })
      return
    }
    // 12/12 (docs/DECISIONS.md): light scout by default, no dialog (a few requests, a few seconds).
    if (LIGHT_SCOUT_DEFAULT) { void runScoutOne(member, 'light'); return }
    setScopeRequest({ kind: 'one', member })
  }

  const runScoutOne = async (member: TeamMember, scope: FetchScope) => {
    await startScoutOneJob({
      label: t('team.scouting.scoutOneJobLabel', {
        defaultValue: 'Scout — {{name}}',
        name: member.displayName,
      }),
      member,
      teamId: activeId ?? undefined,
      scope,
      onDone: ({ upserted, cancelled, rateLimited, failed, errorMessage }) => {
        if (cancelled) { load(); return }
        if (rateLimited || failed) {
          // Never the raw message: the translated text of its class (the banner shows the same).
          const e = scoutErrorKind(errorMessage)
          toast({
            title: t('team.scouting.scoutFailed', { defaultValue: 'Scouting failed' }),
            description: rateLimited ? riotErrorText(rateLimited, t) : t(`team.scouting.live.err.${e.kind === 'rateLimited' && isWebApp() ? 'rateLimitedWeb' : e.kind}`, { bad: e.bad ?? 0, of: e.of ?? 0 }),
            variant: 'destructive',
          })
          load()
          return
        }
        toast({
          title: t('team.scouting.done', { defaultValue: 'Scouting complete' }),
          description: t('team.scouting.scoutOneDoneDesc', { count: upserted }),
        })
        load()
      },
    })
  }

  /** Opens the scope picker for the whole team's scout. */
  const handleScoutAll = (team: Team) => {
    const eligible = (team.members ?? []).filter((m) => m.ign && m.tagLine && m.region)
    if (eligible.length === 0) {
      toast({
        title: t('team.scouting.noEligible', { defaultValue: 'No scoutable members' }),
        description: t('team.scouting.noEligibleDesc', {
          defaultValue: 'Each member needs IGN, tag line, and region before they can be scouted.',
        }),
        variant: 'destructive',
      })
      return
    }
    if (LIGHT_SCOUT_DEFAULT) { void runScoutAll(team, 'light'); return }
    setScopeRequest({ kind: 'all', team })
  }

  /** « Full scouting » (12/12): the whole season game by game, its estimated time shown in the scope dialog. */
  const handleFullScout = (team: Team) => {
    if ((team.members ?? []).some((m) => m.ign && m.tagLine && m.region)) setScopeRequest({ kind: 'all', team })
    else handleScoutAll(team)
  }

  const runScoutAll = async (team: Team, scope: FetchScope) => {
    const eligible = (team.members ?? []).filter((m) => m.ign && m.tagLine && m.region)
    const skipped = (team.members ?? []).length - eligible.length
    await startScoutAllJob({
      label: t('team.scouting.scoutAllJobLabel', {
        defaultValue: 'Scout — {{team}}',
        team: team.name,
      }),
      members: eligible,
      teamId: team.id,
      scope,
      onDone: ({ ok, upserted, cancelled, failed, rateLimited }) => {
        if (cancelled) {
          toast({
            title: t('team.scouting.scoutCancelled', { defaultValue: 'Scout cancelled' }),
            description: t('team.scouting.scoutCancelledDesc', {
              defaultValue: '{{ok}} member(s) scouted before stopping · {{upserted}} entries.',
              ok,
              upserted,
            }),
          })
          load()
          return
        }
        load()
        if (failed.length === 0) {
          toast({
            title: t('team.scouting.allDone', { defaultValue: 'Scouted all {{count}} members', count: ok }),
            description: t('team.scouting.allDoneDesc', {
              defaultValue: '{{champions}} champion entries · {{skipped}} skipped (missing Riot ID)',
              champions: upserted,
              skipped,
            }),
          })
        } else {
          toast({
            title: t('team.scouting.partial', { defaultValue: '{{ok}}/{{total}} scouted', ok, total: eligible.length }),
            description: rateLimited ? riotErrorText(rateLimited, t) : t('team.scouting.partialDesc', {
              defaultValue: 'Failed: {{names}}',
              names: failed.join(', '),
            }),
            variant: 'destructive',
          })
        }
      },
    })
  }

  // #40 · 3/3: « Dossier » opens a full-width page over the scouting screen, its key kept in the URL.
  const dossierKey = searchParams.get('dossier')
  const setDossier = (key: string | null) => setSearchParams((prev) => {
    const next = new URLSearchParams(prev)
    if (key) next.set('dossier', key); else next.delete('dossier')
    return next
  })
  if (groupId && dossierKey) {
    const name = groupOpponents.find((x) => opponentKeyOf(x.name) === dossierKey)?.name ?? dossierKey
    return <OpponentDossierPage key={dossierKey} groupId={groupId} opponentKey={dossierKey} opponentName={name} onBack={() => setDossier(null)} />
  }

  // § 18.4: a member who is not staff (player, captain) sees the published dossiers only, read only.
  if (groupId && !isStaffHere) {
    return <PublishedDossiers groupId={groupId} onOpen={setDossier} />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Opponent team selector + create */}
      <Card className="p-3 flex items-center gap-2 flex-wrap">
        <span className="text-xs uppercase tracking-wider text-hextech-text-dim font-semibold">{t('team.scouting.opponentsLabel')}</span>
        {groupOpponents.length === 0 && !loading && (
          <span className="text-sm text-hextech-text-dim italic">
            {t('team.scouting.empty', { defaultValue: 'No opponent teams scouted yet.' })}
          </span>
        )}
        {groupOpponents.map(teamChip)}
        {creating ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreate()
                else if (e.key === 'Escape') { setCreating(false); setNewName('') }
              }}
              placeholder={t('team.scouting.newTeamPlaceholder')}
              aria-label={t('team.scouting.newTeamPlaceholder')}
              className="bg-hextech-dark border border-hextech-border rounded px-2 py-1 text-sm"
            />
            <Button size="sm" onClick={handleCreate}>{t('team.scouting.add')}</Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
            <Plus className="h-3 w-3 mr-1" />
            {t('team.scouting.newOpponent')}
          </Button>
        )}
      </Card>

      {unassigned.length > 0 && (
        <Card className="p-3 space-y-2 border-dashed" aria-labelledby="scouting-unassigned-title">
          <div>
            <h3 id="scouting-unassigned-title" className="font-mono text-xs uppercase tracking-wider text-hextech-text-dim">
              {t('team.scouting.unassignedTitle', { count: unassigned.length })}
            </h3>
            <p className="text-xs text-hextech-text-dim">{t('team.scouting.unassignedHint')}</p>
          </div>
          <ul className="flex flex-wrap gap-2">
            {unassigned.map((team) => (
              <li key={team.id} className="flex items-center gap-1">
                {teamChip(team)}
                {canLink && <Button
                  size="sm"
                  variant="outline"
                  disabled={linking !== null}
                  onClick={() => handleLink(team)}
                  aria-label={t('team.scouting.linkAria', { name: team.name })}
                >
                  {linking === team.id
                    ? <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden />
                    : <Link2 className="h-3 w-3 mr-1" aria-hidden />}
                  {t('team.scouting.link')}
                </Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ConfirmDialog
        open={pendingDelete != null}
        onOpenChange={(open) => { if (!open) setPendingDelete(null) }}
        title={t('team.scouting.deleteTeamTitle', { name: pendingDelete?.name ?? '' })}
        description={t('team.scouting.deleteTeamDesc')}
        onConfirm={() => { if (pendingDelete) void handleDelete(pendingDelete.id) }}
      />

      {/* Refonte v2 lot 4 (v2/11): on a phone, the summary first; the full scouting stays under it. */}
      {activeTeam && <PhoneScoutSummary team={activeTeam} className="md:hidden" />}
      {activeTeam ? (
        <OpponentDetail
          team={activeTeam}
          onChange={load}
          scoutingMemberName={scoutingMemberId}
          onScout={handleScout}
          onScoutAll={() => handleScoutAll(activeTeam)}
          onFullScout={LIGHT_SCOUT_DEFAULT ? () => handleFullScout(activeTeam) : undefined}
          live={liveScout}
          onCancelLive={() => { if (liveJobId) cancelJob(liveJobId) }}
          onDismissLive={() => dismissScoutLive(activeTeam.id)}
          onResumeLive={() => { void resumeScout(activeTeam.id, load) }}
          onOpenDossier={groupId ? () => setDossier(opponentKeyOf(activeTeam.name)) : undefined}
        />
      ) : (
        <Card className="p-6 text-center text-hextech-text-dim">
          {t('team.scouting.selectPrompt', { defaultValue: 'Select or create an opponent team to start scouting.' })}
        </Card>
      )}

      {scopeRequest && (
        <ScopeDialog
          open
          playerCount={
            scopeRequest.kind === 'one'
              ? 1
              : (scopeRequest.team.members ?? []).filter((m) => m.ign && m.tagLine && m.region).length
          }
          unresolvedCount={
            scopeRequest.kind === 'one'
              ? (scopeRequest.member.puuid ? 0 : 1)
              : (scopeRequest.team.members ?? []).filter((m) => m.ign && m.tagLine && m.region && !m.puuid).length
          }
          actionLabel={
            scopeRequest.kind === 'one'
              ? t('team.scouting.scopeTitleOne', {
                  defaultValue: 'Scout {{name}} — how thorough?',
                  name: scopeRequest.member.displayName,
                })
              : LIGHT_SCOUT_DEFAULT ? t('team.scouting.light.fullTitle') : t('team.scouting.scopeTitleAll', {
                  defaultValue: 'Scout all opponents — how thorough?',
                })
          }
          onCancel={() => setScopeRequest(null)}
          onConfirm={(scope) => {
            const req = scopeRequest
            setScopeRequest(null)
            if (req.kind === 'one') runScoutOne(req.member, scope)
            else runScoutAll(req.team, scope)
          }}
        />
      )}
    </div>
  )
}

function OpponentDetail({ team, onChange, scoutingMemberName, onScout, onScoutAll, onFullScout, onOpenDossier, live, onCancelLive, onDismissLive, onResumeLive }: {
  team: Team
  /** Progressive scout of this team (running or just finished), if any. */
  live?: ScoutLive
  onCancelLive: () => void
  onDismissLive: () => void
  onResumeLive?: () => void
  onChange: () => void
  /** Display name of the member currently being scouted by ANY active
   *  background job. Used for row-level spinner. Null when nothing is
   *  running. */
  scoutingMemberName: string | null
  onScout: (memberId: string) => void
  onScoutAll: () => void
  /** 12/12: the full scouting (whole season), shown while the light scout is the default. */
  onFullScout?: () => void
  /** #40: opens the opponent's dossier (group scouting only). */
  onOpenDossier?: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [addingMember, setAddingMember] = useState(false)
  const [bulkImportOpen, setBulkImportOpen] = useState(false)
  const [autoScoutAfterImport, setAutoScoutAfterImport] = useState(true)
  const [pendingRemove, setPendingRemove] = useState<TeamMember | null>(null)
  // Audit 10/12: « Annuler » next to the scout buttons, not only in the global jobs indicator.
  const scoutJobId = useBackgroundJobsStore((s) => s.jobs.find((j) => j.kind === 'scoutAll' || j.kind === 'scoutOne')?.id ?? null)
  const cancelJob = useBackgroundJobsStore((s) => s.cancelJob)
  const [form, setForm] = useState({
    displayName: '', ign: '', tagLine: '', region: 'EUW1', role: 'TOP' as Role,
  })

  const handleAdd = async () => {
    if (!form.displayName.trim()) return
    try {
      await window.api.addTeamMember(team.id, {
        displayName: form.displayName.trim(),
        ign: form.ign.trim() || undefined,
        tagLine: form.tagLine.trim() || undefined,
        region: form.region,
        role: form.role,
      })
      setAddingMember(false)
      setForm({ displayName: '', ign: '', tagLine: '', region: 'EUW1', role: 'TOP' })
      onChange()
    } catch (err) {
      toast({ title: t('team.scouting.addMemberFailed'), description: riotErrorText(err, t), variant: 'destructive' })
    }
  }

  const handleRemove = async (memberId: string) => {
    try {
      await window.api.removeTeamMember(memberId)
      onChange()
    } catch (err) {
      toast({ title: t('team.scouting.removeMemberFailed'), description: (err as Error).message, variant: 'destructive' })
    }
  }

  const members = team.members ?? []
  // 12/12: members whose shown pool comes from masteries only (light scout): the mention under the cards says so.
  const [lightMembers, setLightMembers] = useState<ReadonlySet<string>>(() => new Set())
  const reportLight = useMemo(() => (memberId: string, light: boolean) => setLightMembers((prev) => {
    if (prev.has(memberId) === light) return prev
    const next = new Set(prev)
    if (light) next.add(memberId); else next.delete(memberId)
    return next
  }), [])
  const scoutable = members.filter((m) => m.ign && m.tagLine && m.region)
  const fullEta = scoutEstimate('complete', Math.max(1, scoutable.length), { unresolved: scoutable.filter((m) => !m.puuid).length })
  const showLightMention = members.some((m) => lightMembers.has(m.id))
  const byRole = ROLES.map((role) => ({
    role,
    member: members.find((m) => m.role === role),
  }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Card className="shrink-0 p-4">
        {/* 07/12 audit: the actions wrap (right-aligned) when the card is narrow; « Scout tous » stuck out of it at 1024. */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="min-w-0 text-lg font-bold text-hextech-text-bright">{team.name}</h3>
          {addingMember ? (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
              <input
                placeholder={t('team.scouting.form.displayName')}
                aria-label={t('team.scouting.form.displayName')}
                value={form.displayName}
                onChange={(e) => setForm((f) => ({ ...f, displayName: e.target.value }))}
                className="bg-hextech-dark border border-hextech-border rounded px-2 py-1 text-xs w-24"
              />
              <input
                placeholder="IGN"
                aria-label="IGN"
                value={form.ign}
                onChange={(e) => setForm((f) => ({ ...f, ign: e.target.value }))}
                className="bg-hextech-dark border border-hextech-border rounded px-2 py-1 text-xs w-24"
              />
              <input
                placeholder={t('team.scouting.form.tag')}
                aria-label={t('team.scouting.form.tag')}
                value={form.tagLine}
                onChange={(e) => setForm((f) => ({ ...f, tagLine: e.target.value }))}
                className="bg-hextech-dark border border-hextech-border rounded px-2 py-1 text-xs w-16"
              />
              <Select value={form.region} onValueChange={(v) => setForm((f) => ({ ...f, region: v }))}>
                <SelectTrigger aria-label={t('team.scouting.form.region')} className="h-7 w-[84px] px-2 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {REGIONS.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={form.role} onValueChange={(v) => setForm((f) => ({ ...f, role: v as Role }))}>
                <SelectTrigger aria-label={t('team.scouting.form.role')} className="h-7 w-[104px] px-2 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="sm" onClick={handleAdd}>{t('team.scouting.save')}</Button>
              <Button size="sm" variant="outline" onClick={() => setAddingMember(false)}>{t('common.cancel')}</Button>
            </div>
          ) : (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
              <ToggleChip pressed={autoScoutAfterImport} onPressedChange={setAutoScoutAfterImport}>
                {t('team.scouting.autoScout', { defaultValue: 'Auto-scout on import' })}
              </ToggleChip>
              <Button size="sm" variant="outline" onClick={() => setBulkImportOpen(true)}>
                <Wand2 className="h-3 w-3 mr-1" />
                {t('team.roster.bulkImport', { defaultValue: 'Import from multi-link' })}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAddingMember(true)}>
                <UserPlus className="h-3 w-3 mr-1" aria-hidden />{t('team.scouting.addMember')}
              </Button>
              {onOpenDossier && (
                <Button size="sm" variant="outline" onClick={onOpenDossier}>
                  <FileText className="h-3 w-3 mr-1" aria-hidden />{t('analyst.dossier.open')}
                </Button>
              )}
              <Button
                size="sm"
                variant="default"
                onClick={onScoutAll}
                disabled={!!scoutingMemberName || members.length === 0}
                title={onFullScout ? t('team.scouting.light.scoutAllHint') : t('team.scouting.scoutAllHint', {
                  defaultValue: 'Re-fetch the full season match history (up to 500 games) for every opponent in parallel. ~15s on first scout, near-instant after.',
                })}
              >
                {scoutingMemberName
                  ? <Loader2 className="h-3 w-3 mr-1 animate-spin" aria-hidden />
                  : <RefreshCw className="h-3 w-3 mr-1" />}
                {scoutingMemberName
                  ? t('team.scouting.scoutingMember', { defaultValue: 'Scouting…' })
                  : onFullScout ? t('team.scouting.light.scoutAll', { count: members.length }) : t('team.scouting.scoutAll', { defaultValue: 'Scout all ({{count}})', count: members.length })}
              </Button>
              {onFullScout && (
                <Button size="sm" variant="outline" onClick={onFullScout} disabled={!!scoutingMemberName || scoutable.length === 0} title={t('team.scouting.light.fullHint')}>
                  {t('team.scouting.light.full', { time: formatEta(fullEta.ms, t) })}
                </Button>
              )}
              <CancelLoadButton busy={!!scoutJobId} onCancel={() => { if (scoutJobId) cancelJob(scoutJobId) }} />
            </div>
          )}
        </div>

        {live && (
          <div className="mb-3">
            <ScoutProgressBanner live={live} onCancel={onCancelLive} onDismiss={onDismissLive} onRetry={onResumeLive} />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          {byRole.map(({ role, member }) => (
            <div key={role} className="border border-hextech-border rounded p-2 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-hextech-text-dim">{role}</span>
                {member && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onScout(member.id)}
                      disabled={!!scoutingMemberName}
                      title={onFullScout ? t('team.scouting.light.scoutOneHint') : t('team.scouting.scoutOneHint')}
                      aria-label={t('team.scouting.scoutOneAria', { name: member.displayName })}
                      className="text-hextech-gold hover:text-hextech-gold-bright disabled:opacity-30"
                    >
                      {(scoutingMemberName === member.displayName || live?.members[member.id]?.status === 'running') ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <RefreshCw className="h-3 w-3" aria-hidden />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingRemove(member)}
                      aria-label={t('team.scouting.removeMemberAria', { name: member.displayName })}
                      className="text-hextech-text-dim hover:text-hextech-red"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
              {member ? (
                <>
                  <p className="text-xs font-semibold text-hextech-text-bright truncate">{member.displayName}</p>
                  {member.ign && (
                    <p className="text-xs text-hextech-text-dim truncate">
                      {member.ign}{member.tagLine ? `#${member.tagLine}` : ''}
                    </p>
                  )}
                  <MemberPoolPreview member={member} live={live?.members[member.id]} liveLight={live?.scope === 'light'} version={live?.finishedAt ?? 0} onLight={reportLight} />
                </>
              ) : (
                <p className="text-xs text-hextech-text-dim italic text-center py-3">{t('team.scouting.emptySlot')}</p>
              )}
            </div>
          ))}
        </div>
        {showLightMention && (
          <p className="mt-2 text-xs text-hextech-text-dim" data-light-scout-mention>{t('team.scouting.light.mention')}</p>
        )}
      </Card>

      <ConfirmDialog
        open={pendingRemove != null}
        onOpenChange={(open) => { if (!open) setPendingRemove(null) }}
        title={t('team.scouting.removeMemberTitle', { name: pendingRemove?.displayName ?? '' })}
        confirmLabel={t('team.scouting.removeMemberConfirm')}
        onConfirm={() => { if (pendingRemove) void handleRemove(pendingRemove.id) }}
      />

      {/* The synergy fetch runs in the desktop app (Riot match history per player); the web adapter has no such call. */}
      {/* 03/12 (the page never scrolls): the synergy (table, shares, KP) scrolls in its own area under the roster. */}
      {typeof window.api.computeTeamSynergyStats === 'function' ? (
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          <PanelErrorBoundary label="Opponent synergy">
            <OpponentSynergyPanel team={team} />
          </PanelErrorBoundary>
        </div>
      ) : (
        <EmptyState
          icon={Monitor}
          title={t('team.scouting.synergy.desktopOnlyTitle')}
          description={t('team.scouting.synergy.desktopOnlyDesc')}
        />
      )}

      <BulkImportModal
        open={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        defaultRegion="EUW1"
        title={t('team.scouting.importTitle', { defaultValue: 'Import opponents from multi-link' })}
        description={t('team.scouting.importDesc', {
          defaultValue: 'Paste an op.gg / blitz.gg multisearch URL — each player will be added to this opponent team and (optionally) auto-scouted.',
        })}
        onImport={async (p) => {
          const member = await window.api.addTeamMember(team.id, {
            displayName: p.gameName,
            ign: p.gameName,
            tagLine: p.tagLine || undefined,
            region: p.region,
            role: p.role,
          })
          // Auto-scout right after add (opponents are scouted by default —
          // that's the whole point of bulk-importing them).
          if (autoScoutAfterImport && p.tagLine) {
            try {
              await window.api.scoutMember(member.id, 100, LIGHT_SCOUT_DEFAULT ? { light: true } : undefined)
            } catch (err) {
              // Don't fail the import on a scout error — the member is added
              // and the user can retry the scout manually.
              console.warn('[ScoutingTab] Auto-scout failed for', p.gameName, err)
            }
          }
          onChange()
        }}
      />
    </div>
  )
}

/** The progressive scout's pool, in the shape of the stored one (playRate = games), so one aggregation serves both. */
function livePoolAsEntries(member: TeamMember, pool: ScoutPoolEntry[]): ChampionPoolEntry[] {
  return pool.map((e) => ({
    id: `live-${e.championKey}-${e.role}`, memberId: member.id, championKey: e.championKey, role: e.role, tier: e.tier,
    playRate: e.games, winRate: e.winRate, masteryPoints: e.masteryPoints, lastPlayedAt: e.lastPlayedAt != null ? new Date(e.lastPlayedAt) : null, updatedAt: '',
  }))
}

/** 142 300 → « 142k » (mastery points shown on a mastery-only champion, which has no game yet). */
function shortPoints(n: number): string {
  return n >= 1_000_000 ? `${nf((n / 1_000_000), 1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n)
}

/** 12/12: ranks and probable role read by the last light scout of a member, kept on this device (no table holds them). */
interface ScoutRankMemo { ranks: PlayerRanks | null; probableRole: string | null }
const rankMemoKey = (memberId: string) => `ascend:scoutRank:${memberId}`
function readRankMemo(memberId: string): ScoutRankMemo | null {
  try { const raw = localStorage.getItem(rankMemoKey(memberId)); return raw ? (JSON.parse(raw) as ScoutRankMemo) : null } catch { return null }
}

function MemberPoolPreview({ member, live, liveLight = false, version = 0, onLight }: {
  member: TeamMember
  live?: ScoutLiveMember
  /** The live scout is a light one (its pool is final, not a provisional mastery step). */
  liveLight?: boolean
  version?: number
  onLight?: (memberId: string, light: boolean) => void
}) {
  const { t } = useTranslation()
  const [pool, setPool] = useState<ChampionPoolEntry[]>([])
  const [rankMemo, setRankMemo] = useState<ScoutRankMemo | null>(() => readRankMemo(member.id))
  useEffect(() => { setRankMemo(readRankMemo(member.id)) }, [member.id])
  useEffect(() => {
    if (!live || live.ranks === undefined) return
    const memo: ScoutRankMemo = { ranks: live.ranks ?? null, probableRole: live.probableRole ?? null }
    setRankMemo(memo)
    try { localStorage.setItem(rankMemoKey(member.id), JSON.stringify(memo)) } catch { /* quota */ }
  }, [live, member.id])
  const liveActive = !!live && live.poolSource !== 'none' && (live.status === 'mastery' || live.status === 'running' || live.status === 'done')

  // `version` changes when a scout finishes: the pools written at member-done are read again.
  useEffect(() => {
    let cancelled = false
    window.api.listChampionPool(member.id)
      .then((res) => { if (!cancelled) setPool(res) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [member.id, version])

  // IMPORTANT: this useMemo MUST run on every render, even when pool is
  // empty — otherwise we hit React error #310 ("Rendered more hooks than
  // during the previous render") because the early return below would
  // skip the hook on first render, then trigger it after pool loads.
  // Aggregate by championKey across ALL roles so the displayed game count
  // matches op.gg ("Aatrox 84 games") instead of just the assigned-role
  // subset ("Aatrox TOP 19 games").
  const shown = useMemo(() => (liveActive && live ? livePoolAsEntries(member, live.pool) : pool), [liveActive, live, member, pool])
  // A full scout's first (mastery) step looks the same but is provisional: only a light scout's pool, or a stored one, counts.
  const light = isLightPool(shown) && (!liveActive || liveLight || live?.status === 'done')
  useEffect(() => { onLight?.(member.id, light) }, [onLight, member.id, light])
  const aggregated = useMemo(() => {
    const byChamp = new Map<string, { championKey: string; games: number; wins: number; primaryRole: string; primaryGames: number; mastery: number; tier: string; lastPlayedAt: number | null }>()
    for (const e of shown) {
      const games = e.playRate ?? 0
      const wins = e.winRate != null ? Math.round((e.winRate / 100) * games) : 0
      const cur = byChamp.get(e.championKey)
      const lastPlayedAt = e.lastPlayedAt ? new Date(e.lastPlayedAt).getTime() : null
      if (cur) {
        cur.games += games
        cur.wins += wins
        cur.mastery = Math.max(cur.mastery, e.masteryPoints ?? 0)
        cur.lastPlayedAt = Math.max(cur.lastPlayedAt ?? 0, lastPlayedAt ?? 0) || null
        if (games > cur.primaryGames) {
          cur.primaryGames = games
          cur.primaryRole = e.role
        }
      } else {
        byChamp.set(e.championKey, {
          championKey: e.championKey,
          games,
          wins,
          primaryRole: e.role,
          primaryGames: games,
          mastery: e.masteryPoints ?? 0,
          tier: e.tier,
          lastPlayedAt,
        })
      }
    }
    return Array.from(byChamp.values())
      .sort((a, b) => light
        ? compareLightEntries({ tier: a.tier, lastPlayedAt: a.lastPlayedAt, masteryPoints: a.mastery }, { tier: b.tier, lastPlayedAt: b.lastPlayedAt, masteryPoints: b.mastery })
        : b.games - a.games || b.mastery - a.mastery)
      .slice(0, 5)
  }, [shown, light])
  const now = Date.now()
  const rank = rankMemo?.ranks?.solo ?? rankMemo?.ranks?.flex ?? null
  const otherRole = rankMemo?.probableRole && rankMemo.probableRole !== member.role ? rankMemo.probableRole : null

  const status = live && live.status !== 'waiting' ? live : null
  const pct = live && live.total > 0 ? Math.min(100, Math.round((live.processed / live.total) * 100)) : 0
  const provisional = !!live && (live.status === 'mastery' || live.status === 'running')

  return (
    <div className="space-y-0.5 mt-1">
      {rankMemo && (
        <p className="break-words text-xs text-hextech-text-dim" data-scout-rank>
          {rank ? rankLabel(rank, { tierName: (tier: Tier) => t(`team.lft.tiers.${tier}`), lp: true }) : t('team.scouting.light.unranked')}
          {otherRole && <span className="text-hextech-gold/80"> · {t('team.scouting.light.probableRole', { role: otherRole })}</span>}
        </p>
      )}
      {shown.length === 0 ? (
        live?.status === 'waiting' || live?.status === 'mastery' || live?.status === 'running'
          ? <p className="text-xs text-hextech-text-dim italic mt-1">{t('team.scouting.live.memberWaiting')}</p>
          : <p className="text-xs text-hextech-text-dim italic mt-1">{t('team.scouting.noPoolData')}</p>
      ) : (
        <>
          <p className="text-xs uppercase tracking-wider text-hextech-text-dim">
            {t('team.scouting.topN', { n: aggregated.length })}
            {provisional && !liveLight && <span className="ml-1 normal-case italic text-hextech-gold/80" title={t('team.scouting.live.provisionalHint')}>· {live?.poolSource === 'mastery' ? t('team.scouting.live.byMastery') : t('team.scouting.live.partial')}</span>}
          </p>
          <div className="flex flex-wrap gap-1">
            {aggregated.map((e) => (
              <TinyChampIcon
                key={e.championKey}
                championKey={e.championKey}
                count={e.games}
                label={e.games === 0 && e.mastery > 0 ? shortPoints(e.mastery) : undefined}
                wins={e.wins}
                role={e.primaryRole}
                lightTitle={light ? [
                  e.championKey,
                  e.mastery > 0 ? t('team.scouting.light.points', { points: shortPoints(e.mastery) }) : null,
                  e.lastPlayedAt ? t(`team.scouting.light.recency.${recencyOf(e.lastPlayedAt, now) === 'unknown' ? 'older' : recencyOf(e.lastPlayedAt, now)}`) : null,
                ].filter(Boolean).join(' · ') : undefined}
              />
            ))}
          </div>
        </>
      )}
      {status && (
        <div className="space-y-0.5" data-scout-member-status={status.status}>
          {status.status === 'running' && (
            <>
              <div className="h-1 bg-black/40 rounded overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('team.scouting.live.memberBarAria', { name: member.displayName })}>
                <div className="h-full bg-hextech-gold transition-all duration-300" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-xs text-hextech-text-dim font-mono">{t('team.scouting.live.memberGames', { done: status.processed, total: status.total })}</p>
            </>
          )}
          {status.status === 'mastery' && <p className="text-xs text-hextech-text-dim italic">{t('team.scouting.live.memberListing')}</p>}
          {status.status === 'done' && (status.totalMatches ?? 0) === 0 && !liveLight && (
            <p className="text-xs text-hextech-text-dim italic">{t('team.scouting.live.memberNoGames')}</p>
          )}
          {status.status === 'done' && (status.totalMatches ?? 0) > 0 && (
            <p className="text-xs text-emerald-400">
              {t('team.scouting.live.memberDone', { count: status.totalMatches ?? status.total })}
              {status.unreadable > 0 && <span className="text-amber-300"> · {t('team.scouting.live.memberUnreadable', { count: status.unreadable })}</span>}
            </p>
          )}
          {status.status === 'cancelled' && <p className="text-xs text-amber-300">{t('team.scouting.live.memberCancelled')}</p>}
          {status.status === 'error' && (
            <p className="text-xs text-hextech-red">
              {status.errorCode === 'RIOT_RATE_LIMITED' ? t('team.scouting.live.memberRateLimited') : isSessionExpiredMessage(status.errorMessage) ? t('team.scouting.live.memberSession') : t('team.scouting.live.memberFailed')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * Synergy-stats panel for an opponent team — mirrors the StatsFlexTab from
 * the active-team view, but applied to opponents.
 *
 * Aggregates flex queue games where ≥minTogether opponent members played
 * on the same side (`team:compute-synergy-stats` works on any team ID, no
 * dedicated opponent handler needed). Real synergy data — no approximation
 * disclaimer required. The per-champion winrates the user actually scouts
 * still come from each member's individual season pool (`scoutMember` +
 * MemberPoolPreview above), which keeps the cheap-to-compute SoloQ-only
 * data for that.
 *
 * Cached per (team, minTogether) like StatsFlexTab so toggling the filter
 * doesn't re-hit Riot.
 */
function OpponentSynergyPanel({ team }: { team: Team }) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [cachedStats, setStats] = useState<TeamSynergyStats | null>(null)
  const [minTogether, setMinTogether] = useState(3)
  // The computation lives in the store (it keeps running and its result is kept when this tab is left).
  const live = useBackgroundJobsStore((st) => st.synergyLive[synergyKey(team.id, minTogether)])
  const runSynergy = useBackgroundJobsStore((st) => st.runSynergy)
  const synergyJobId = useBackgroundJobsStore((st) => st.jobs.find((j) => j.kind === 'synergy' && j.scoutId === synergyKey(team.id, minTogether))?.id ?? null)
  const cancelJob = useBackgroundJobsStore((st) => st.cancelJob)
  const loading = live?.status === 'running'
  const stats = live?.status === 'done' && live.result ? live.result : cachedStats

  const cacheKey = `nexusmind:opponentSynergy:${team.id}`
  const loadCachedFor = (n: number): TeamSynergyStats | null => {
    try {
      const raw = localStorage.getItem(cacheKey)
      if (!raw) return null
      const map = JSON.parse(raw) as Record<string, TeamSynergyStats>
      return map[String(n)] ?? null
    } catch { return null }
  }
  const saveCachedFor = (n: number, s: TeamSynergyStats) => {
    try {
      const raw = localStorage.getItem(cacheKey)
      const map = raw ? (JSON.parse(raw) as Record<string, TeamSynergyStats>) : {}
      map[String(n)] = s
      localStorage.setItem(cacheKey, JSON.stringify(map))
    } catch { /* quota */ }
  }

  // Hydrate from cache on team change OR when the user toggles minTogether.
  // Showing stale data immediately + a "refresh to update" hint is better
  // UX than a blank screen during the long Riot fetch.
  useEffect(() => {
    const cached = loadCachedFor(minTogether)
    setStats(cached)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team.id, minTogether])

  const handleRefresh = () => {
    void runSynergy({
      teamId: team.id, minTogether, label: t('team.scouting.synergy.jobLabel', { team: team.name }),
      onDone: ({ result: res, error, cancelled }) => {
        if (cancelled) return
        if (error || !res) {
          toast({ title: t('team.scouting.synergy.failed', { defaultValue: 'Opponent synergy failed' }), description: riotErrorText(error, t), variant: 'destructive' })
          return
        }
        saveCachedFor(minTogether, res)
        if (res.matchCount === 0) {
          toast({
            title: t('team.scouting.synergy.noGames', { defaultValue: 'No synergy games found' }),
            description: t('team.scouting.synergy.noGamesDesc', { defaultValue: 'No recent flex games where ≥{{n}} of these opponents played together.', n: minTogether }),
          })
        } else {
          toast({
            title: t('team.scouting.synergy.done', { defaultValue: 'Opponent synergy ready' }),
            description: t('team.scouting.synergy.doneDesc', { defaultValue: '{{matches}} flex games · {{members}} players with data', matches: res.matchCount, members: res.membersWithGames }),
          })
        }
      },
    })
  }

  const sortedPlayers = useMemo(() => stats ? [...stats.players].sort(compareByRole) : [], [stats])
  const membersWithIds = (team.members ?? []).filter((m) => m.ign && m.tagLine && m.region).length

  return (
    <div className="space-y-3">
      <Card className="p-3 flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-hextech-gold" />
          <span className="text-sm text-hextech-text">
            {t('team.scouting.synergy.title', {
              defaultValue: 'Opponent synergy — flex games where ≥{{n}} of them played together',
              n: minTogether,
            })}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <span className="flex items-center gap-1.5 text-xs text-hextech-text-dim">
            <span aria-hidden>{t('team.scouting.synergy.minTogether', { defaultValue: 'Min together:' })}</span>
            <ChoiceRail size="sm" label={t('team.scouting.synergy.minTogether', { defaultValue: 'Min together:' })} disabled={loading}
              value={String(minTogether) as '2' | '3' | '4' | '5'} onChange={(v) => setMinTogether(Number(v))}
              options={(['2', '3', '4', '5'] as const).map((n) => ({ id: n, label: n }))} />
          </span>

          {stats && (
            <span className="text-xs text-hextech-text-dim italic">
              {t('team.scouting.synergy.lastUpdate', { defaultValue: 'Updated' })}: {new Date(stats.fetchedAt).toLocaleTimeString(i18n.language)}
            </span>
          )}
          <Button
            size="sm"
            onClick={handleRefresh}
            disabled={loading || membersWithIds < minTogether}
            title={membersWithIds < minTogether
              ? `Need ${minTogether} members with Riot IDs (have ${membersWithIds})`
              : undefined}
          >
            {loading
              ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" aria-hidden />
              : <RefreshCw className="h-3.5 w-3.5 mr-1.5" />}
            {loading
              ? t('team.scouting.synergy.computing', { defaultValue: 'Computing…' })
              : stats
                ? t('team.scouting.synergy.refresh', { defaultValue: 'Refresh' })
                : t('team.scouting.synergy.compute', { defaultValue: 'Compute synergy' })}
          </Button>
          <CancelLoadButton busy={loading && !!synergyJobId} onCancel={() => { if (synergyJobId) cancelJob(synergyJobId) }} />
        </div>
      </Card>

      {!stats && !loading && (
        <Card className="p-6 text-center text-hextech-text-dim">
          <BarChart3 className="h-8 w-8 mx-auto opacity-40" />
          <p className="mt-3 text-sm">
            {t('team.scouting.synergy.emptyHint', {
              defaultValue: 'Click "Compute synergy" to find flex games where these opponents have queued together.',
            })}
          </p>
          <p className="mt-1 text-xs text-hextech-text-dim/70">
            {t('team.scouting.synergy.cacheHint', {
              defaultValue: 'First run can be slow; results are cached locally for next time.',
            })}
          </p>
        </Card>
      )}

      {loading && !stats && (
        <Card className="p-6 text-center text-hextech-text-dim">
          <Loader2 className="h-8 w-8 mx-auto animate-spin text-hextech-gold" aria-hidden />
          <p className="mt-3 text-sm">
            {t('team.scouting.synergy.computingDesc', {
              defaultValue: 'Fetching flex games for every opponent — usually ~10s.',
            })}
          </p>
        </Card>
      )}

      {stats && stats.matchCount > 0 && (
        <DashboardLayout
          players={sortedPlayers}
          matchCount={stats.matchCount}
          basedOnLabel={t('team.scouting.synergy.basedOn', {
            defaultValue: 'Real flex stats from {{n}} games where ≥{{min}} opponents played together',
            n: stats.matchCount,
            min: minTogether,
          })}
        />
      )}

      {stats && stats.matchCount === 0 && (
        <Card className="p-6 text-center text-hextech-text-dim">
          {t('team.scouting.synergy.noGamesDesc', {
            defaultValue: 'No recent flex games where ≥{{n}} of these opponents played together.',
            n: minTogether,
          })}
        </Card>
      )}
    </div>
  )
}

const REGIONS: ReadonlyArray<readonly [string, string]> = [
  ['EUW1', 'EUW'], ['EUN1', 'EUNE'], ['NA1', 'NA'], ['KR', 'KR'], ['BR1', 'BR'], ['LA1', 'LAN'], ['LA2', 'LAS'], ['OC1', 'OCE'], ['TR1', 'TR'], ['RU', 'RU'], ['JP1', 'JP'],
]

function TinyChampIcon({ championKey, count, wins, role, label, lightTitle }: {
  championKey: string
  count: number
  /** Light scout (12/12): the tooltip (points, recency) replaces « 0 games ». */
  lightTitle?: string
  /** Replaces the count badge (mastery points when no game is known yet). */
  label?: string
  wins?: number
  role?: string
}) {
  const iconUrl = useChampionIconUrl(championKey)
  const wr = wins != null && count > 0 ? Math.round((wins / count) * 100) : null
  const wrColor = wr == null ? '' : wrText(wr, count)
  return (
    // 07/12 audit: the win rate and the games sit under the portrait (as pips on it they covered the champion).
    <div
      className="flex w-9 flex-col items-center gap-0.5"
      title={lightTitle ?? `${championKey} — ${count} games${wr != null ? ` (${wr}% WR)` : ''}${role ? ` · ${role}` : ''}`}
    >
      {iconUrl ? <img src={iconUrl} alt={championKey} className="h-8 w-8 rounded" /> : <span className="h-8 w-8 rounded bg-raised" aria-hidden />}
      {/* Counter-audit 10/12 (« 57% 11254% 46 »: side by side they overflowed the 36 px column): one figure per line. */}
      <span className="flex flex-col items-center gap-px whitespace-nowrap font-mono text-[10px] leading-none tabular-nums">
        {wr != null && <span className={cn('font-bold', wrColor)}>{wr}%</span>}
        <span className="text-ink-low">{label ?? count}</span>
      </span>
    </div>
  )
}

/**
 * § 18.4: the opponent dossiers the staff published (§ 12), newest first (opponentDossierListPublished) — name / tag,
 * « Publié le 19 nov. par Coach Sora », the record against us. A click opens the dossier, read only
 * (OpponentDossierPage, no refresh).
 */
function PublishedDossiers({ groupId, onOpen }: { groupId: string; onOpen: (key: string) => void }) {
  const { t, i18n } = useTranslation()
  const { nameOf } = useCollab()
  const [list, setList] = useState<PublishedDossier[] | null>(null)
  useEffect(() => {
    let alive = true
    setList(null)
    window.api.opponentDossierListPublished(groupId)
      .then((l) => { if (alive) setList(l) })
      .catch(() => { if (alive) setList([]) })
    return () => { alive = false }
  }, [groupId])

  if (!list) return <div className="h-24 animate-pulse rounded-lg bg-hextech-elevated/60" aria-busy />
  if (list.length === 0) return <EmptyState icon={FileText} title={t('scoutingPlayer.empty')} />
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {list.map((d) => (
        <button key={d.opponentKey} type="button" onClick={() => onOpen(d.opponentKey)}
          className="space-y-1 rounded-lg border border-hextech-border-dim bg-hextech-dark/50 p-4 text-left transition-colors hover:border-hextech-border hover:bg-hextech-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
          <p className="flex items-center gap-2">
            {d.tag && <span className="rounded bg-hextech-gold/15 px-1.5 py-0.5 font-mono text-xs font-bold text-hextech-gold">{d.tag}</span>}
            <span className="truncate text-sm font-semibold text-hextech-text-bright">{d.name}</span>
          </p>
          <p className="text-xs text-hextech-text-dim">
            {t('scoutingPlayer.published', {
              date: new Date(d.publishedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }),
              name: d.publishedByName ?? (d.publishedBy ? nameOf(d.publishedBy) : '—'),
            })}
          </p>
          {(d.record.wins + d.record.losses) > 0 && (
            <p className="font-mono text-xs text-hextech-text">{t('scoutingPlayer.record', { wins: d.record.wins, losses: d.record.losses })}</p>
          )}
        </button>
      ))}
    </div>
  )
}
