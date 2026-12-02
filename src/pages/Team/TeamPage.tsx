import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LayoutDashboard, Loader2, Target } from 'lucide-react'
import type { Team } from '@/lib/ipc'
import { GroupTeamGate } from '@/components/team/GroupTeamGate'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection } from '@/components/team/TeamSection'
import { CollectiveStatsTab } from './CollectiveStatsTab'
import { ImportSlotContext } from './CollectiveImports'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { TeamObjectivesTab } from '@/components/analyst/TeamObjectivesTab'
import { NoTeamPage } from '@/components/team/NoTeamPage'

/**
 * Stats collectives (the Team page until 18 November 2026): the stats of the
 * team of the group picked in the header — the same pick as Coaching &
 * Management, whose Espace d'équipe, Champion Pool, Draft Sim and Scouting
 * tabs took over the roster and the preparation. Dashboard = flex + scrim +
 * tournament together. Lot 13 (v2/38): one page for every source (CollectiveStatsTab, whose source filter replaced
 * the Dashboard and Stats Flex tabs); the Scrim and Tournoi tabs keep the imports and their games.
 * The team is the group's players (GroupTeamGate builds it from the members
 * who joined with their Riot account); without a group there is nothing to
 * show but how to get one.
 */
export function TeamPage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, group } = section
  const groupMode = available && !!group

  const tabs = [
    { id: 'dashboard' as const, label: t('team.tabs.collective'), icon: LayoutDashboard },
    // #40 · 1/3: the group's games, not the local team (no GroupTeamGate needed).
    { id: 'objectives' as const, label: t('team.tabs.objectives'), icon: Target },
  ]
  const [tab, setTab] = useTabParam(tabs.map((x) => x.id), 'dashboard')
  const [importSlot, setImportSlot] = useState<HTMLElement | null>(null)

    // § 18.2: without any group, /team is « Rejoins une équipe ».
  if (!loading && available && section.groups.length === 0) return <NoTeamPage />

  const content = (team: Team) => (
    <PanelErrorBoundary key={`${tab}-${team.id}`} label={tab}>
      {tab === 'dashboard' && <CollectiveStatsTab team={team} />}
    </PanelErrorBoundary>
  )

  return (
    // A column at least the window's height: the Stats tab's lower panel fills what is left (02/12).
    <ImportSlotContext.Provider value={importSlot}>
    <div className="flex min-h-full w-full flex-col gap-4 py-4">
      <TeamSectionHeader title={t('team.statsTitle')} subtitle={t('team.statsSubtitle')} section={section} />
      {/* The Stats tab's import controls sit at the right end of this row (ImportSlotContext, 02/12). */}
      <div className="relative">
        <SectionTabs tabs={tabs} active={tab} onChange={setTab} />
        <div ref={setImportSlot} className="absolute bottom-1.5 right-0 flex items-center" />
      </div>

      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
      ) : groupMode && group && tab === 'objectives' ? (
        <PanelErrorBoundary key={`objectives-${group.id}`} label="objectives"><TeamObjectivesTab groupId={group.id} /></PanelErrorBoundary>
      ) : groupMode && group ? (
        <GroupTeamGate key={group.id} group={group}>{(team) => content(team)}</GroupTeamGate>
      ) : available ? (
        <NoGroupNotice>{t('team.noGroup')}</NoGroupNotice>
      ) : (
        <p className="text-sm text-hextech-text-dim">{t('team.signedOut')}</p>
      )}
    </div>
    </ImportSlotContext.Provider>
  )
}
