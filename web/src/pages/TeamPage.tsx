import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Users, ListTree, Swords, Target, Loader2 } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { useCollab } from '@/hooks/useCollab'
import { isLegacyStaff } from '@/lib/permissions'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import type { Team } from '@/lib/ipc'
import { RosterTab } from '@/pages/Team/RosterTab'
import { RosterLinkButton } from '@/components/team/RosterLinkButton'
import { ChampPoolTab } from '@/pages/Team/ChampPoolTab'
import { DraftTab } from '@/pages/Team/DraftTab'
import { ScoutingTab } from '@/pages/Team/ScoutingTab'
import { DraftSimSection } from '@/components/analyst/DraftJournalSection'
import { DraftPrepSection } from '@/components/analyst/DraftPrepSection'
import { SectionTabs, useTabParam } from '@/components/team/TeamSection'
import { NextScrimBand, PhoneRoster, useNextScrim } from '@/components/team/NextScrimBand'

/** True below 768 px (the web app's phone layout). */
function useIsPhone(): boolean {
  const query = '(max-width: 767px)'
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches)
  useEffect(() => {
    const m = window.matchMedia?.(query)
    if (!m) return
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return phone
}
import { NoTeamPage } from '@/components/team/NoTeamPage'
import { useSharedDataRefresh } from '@/hooks/useRealtimeRefresh'

type TabId = 'roster' | 'pool' | 'draft' | 'scouting'
const TAB_IDS: readonly TabId[] = ['roster', 'pool', 'draft', 'scouting']

/**
 * Web Team page (E14, docs/PLAN_GESTION_EQUIPE.md): the SAME roster/
 * champion-pool/draft-sim/scouting tabs the desktop app uses, reused
 * unchanged (src/pages/Team/*.tsx) — only the data source differs: the
 * desktop talks to a local SQLite team, this page talks to the signed-in
 * group's shared `team_rosters`/`team_pool_entries`/`team_drafts`/
 * `team_scouting` tables (web/src/api.ts, src/lib/teamCore.ts), live and
 * editable, not the one-shot read-only "Team workspace" snapshot on the
 * Coaching page.
 *
 * One roster per group — a group IS the team here, there's no separate
 * "create a team" step like on desktop. Only groups of kind "team" are
 * offered; "coaching"-kind groups (1:1 relationships) have no roster.
 *
 * Stats/Dashboard/Custom games (desktop-only CSV import, local match
 * history analytics) aren't ported — out of scope for this pass, see
 * docs/PLAN_GESTION_EQUIPE.md §8 E14.
 */
export function TeamPage() {
  const { t } = useTranslation()
  const { loading: collabLoading, groups, myUserId, nameOf } = useCollab()
  const teamGroups = useMemo(() => groups.filter((g) => g.kind === 'team'), [groups])
  const [groupId, setGroupId] = useState<string | null>(null)
  const activeGroup = teamGroups.find((g) => g.id === groupId)
  const [myTeam, setMyTeam] = useState<Team | null>(null)
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useTabParam(TAB_IDS, 'roster')
  const isPhone = useIsPhone()
  const next = useNextScrim(groupId)

  useEffect(() => {
    if (!groupId && teamGroups.length > 0) setGroupId(teamGroups[0].id)
  }, [teamGroups, groupId])

  const load = useCallback(async () => {
    if (!groupId) return
    window.api.teamSetActiveGroup?.(groupId)
    setLoading(true)
    try {
      const teams = await window.api.listTeams({ isOpponent: false })
      setMyTeam(teams[0] ?? null)
    } catch (err) {
      console.error('[web TeamPage] Failed to load team:', err)
      setMyTeam(null)
    } finally {
      setLoading(false)
    }
  }, [groupId])

  useEffect(() => { load() }, [load])
  // 29/11: the shared roster, pools, drafts and scouting another member changed (Realtime), the tab coming back,
  // or 2 min while Realtime is down. Quiet: the tabs stay on screen while the new copy loads.
  const refresh = useCallback(async () => {
    if (!groupId) return
    try { setMyTeam((await window.api.listTeams({ isOpponent: false }))[0] ?? null) } catch { /* keep what is shown */ }
  }, [groupId])
  useSharedDataRefresh(['team', 'members'], refresh, { groupId, enabled: !!groupId })

  if (collabLoading) {
    return <Loader2 className="h-6 w-6 animate-spin text-ink-low" />
  }

  // § 18.2: without any group, « Rejoins une équipe ».
  if (groups.length === 0) return <NoTeamPage />

  if (teamGroups.length === 0) {
    return (
      <div className="space-y-4 animate-fade-in">
        <h1 className="font-display text-2xl font-bold text-ink-hi">{t('web.team.title', { defaultValue: 'Team' })}</h1>
        <Card className="p-6 text-center text-ink-low">
          {t('web.team.noGroup', { defaultValue: 'No team group yet — create or join one from the Coaching page\'s Groups tab.' })}
        </Card>
      </div>
    )
  }

  const TABS: Array<{ id: TabId; label: string; icon: typeof Users }> = [
    { id: 'roster', label: t('team.tabs.roster', { defaultValue: 'Roster' }), icon: Users },
    { id: 'pool', label: t('team.tabs.pool', { defaultValue: 'Champion Pool' }), icon: ListTree },
    { id: 'draft', label: t('team.tabs.draft', { defaultValue: 'Draft Sim' }), icon: Swords },
    { id: 'scouting', label: t('team.tabs.scouting', { defaultValue: 'Scouting' }), icon: Target },
  ]

  return (
    // Refonte v2 (lot 4, A-5 / S-4): the common rule — the title then the group on a phone, tabs that scroll sideways.
    <div className={cn('animate-fade-in', tab === 'roster' && !isPhone ? 'flex min-h-full flex-col gap-4' : 'space-y-4')}>
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h1 className="t-section md:t-page">{activeGroup?.name ?? t('web.team.title', { defaultValue: 'Team' })}</h1>
        {teamGroups.length > 1 && (
          <select
            value={groupId ?? ''}
            onChange={(e) => setGroupId(e.target.value)}
            aria-label={t('coaching.switcher.label')}
            className="h-10 w-full rounded-md border border-field bg-surface px-3 text-sm text-ink-hi md:h-9 md:w-64"
          >
            {teamGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
      </div>

      <SectionTabs tabs={TABS} active={tab} onChange={setTab} />

      <div className={cn(tab === 'roster' && !isPhone && 'flex flex-1 flex-col gap-6')}>
        {tab === 'roster' && (
          <PanelErrorBoundary key="roster" label="Roster">
            {groupId && <NextScrimBand groupId={groupId} next={next} compact={isPhone} canRemind={!!activeGroup && isLegacyStaff(activeGroup.myRole, activeGroup.myStaffRoles)} />}
            {isPhone ? (
              // A phone (v2/8): one player per line with their availability; the cards (edit, lane, champions) fold below.
              <div className="mt-4 space-y-4">
                <PhoneRoster members={myTeam?.members ?? []} next={next} canRemind={!!activeGroup && isLegacyStaff(activeGroup.myRole, activeGroup.myStaffRoles)} />
                <details className="group border-t border-rule pt-3" data-testid="phone-cards">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between text-[15px] font-semibold text-ink-hi">
                    {t('teamV2.cards')}<span aria-hidden className="text-ink-low transition-transform group-open:rotate-90">›</span>
                  </summary>
                  <div className="mt-3">
                    <RosterTab team={myTeam} loading={loading} onChange={load} actions={activeGroup ? <RosterLinkButton group={activeGroup} /> : undefined} />
                  </div>
                </details>
              </div>
            ) : (
              <RosterTab team={myTeam} loading={loading} onChange={load} fill actions={activeGroup ? <RosterLinkButton group={activeGroup} /> : undefined} />
            )}
          </PanelErrorBoundary>
        )}
        {tab === 'pool' && (
          <PanelErrorBoundary key="pool" label="Champion pool">
            <ChampPoolTab team={myTeam} onChange={load} />
          </PanelErrorBoundary>
        )}
        {tab === 'draft' && (
          <PanelErrorBoundary key="draft" label="Draft sim">
            {groupId ? (
              <DraftSimSection groupId={groupId} groupName={activeGroup?.name} withTeam={(render) => render(myTeam)} preparation={(openDraftId, actionsSlot) => (
                <DraftPrepSection groupId={groupId} team={myTeam} actionsSlot={actionsSlot} openPrepId={openDraftId} layout="viewport" />
              )} />
            ) : (
              <DraftTab myTeam={myTeam} groupId={undefined} myUserId={myUserId ?? undefined} nameOf={nameOf} isStaff={false} />
            )}
          </PanelErrorBoundary>
        )}
        {tab === 'scouting' && (
          <PanelErrorBoundary key={`scouting-${groupId ?? 'none'}`} label="Scouting">
            <ScoutingTab groupId={groupId ?? undefined} />
          </PanelErrorBoundary>
        )}
      </div>
    </div>
  )
}
