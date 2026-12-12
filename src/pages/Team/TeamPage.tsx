import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ClipboardList, LayoutDashboard, Loader2, ShieldAlert, Target, UserRound, Users } from 'lucide-react'
import type { Team } from '@/lib/ipc'
import { GroupTeamGate } from '@/components/team/GroupTeamGate'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection } from '@/components/team/TeamSection'
import { CollectiveStatsTab } from './CollectiveStatsTab'
import { ImportSlotContext } from './CollectiveImports'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { NoTeamPage } from '@/components/team/NoTeamPage'
import { TeamMistakeLabPage } from '@/pages/TeamLab/TeamMistakeLabPage'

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

  // Lot 20 (DIRECTION « Lot 20 » + rév. 2): Stats · Fiches de session · Objectifs, one filter bar for all. 03/12: the
  // player sheet (Sessions d'équipe › Fiche individuelle) joins them as « Fiche joueur », after the team's sheets.
  const tabs = [
    // v2 (10/12): « Récap » keeps the first tab's id (old links open it); « Parties » replaced « Fiches de session ».
    { id: 'dashboard' as const, label: t('team.v2.tabs.recap'), icon: LayoutDashboard },
    { id: 'games' as const, label: t('team.v2.tabs.games'), icon: ClipboardList },
    { id: 'players' as const, label: t('team.v2.tabs.players'), icon: Users },
    { id: 'player' as const, label: t('team.lot20.tabs.player'), icon: UserRound },
    { id: 'objectives' as const, label: t('team.lot20.tabs.objectives'), icon: Target },
    // Revue UX (DECISIONS 11/12): the Team Mistake Lab left the sidebar for this tab (/team-lab redirects here).
    { id: 'errors' as const, label: t('team.v2.tabs.errors'), icon: ShieldAlert },
  ]
  const [tab, setTab] = useTabParam(tabs.map((x) => x.id), 'dashboard')
  const [importSlot, setImportSlot] = useState<HTMLElement | null>(null)

    // § 18.2: without any group, /team is « Rejoins une équipe ».
  if (!loading && available && section.groups.length === 0) return <NoTeamPage />

  const content = (team: Team) => (
    <PanelErrorBoundary key={team.id} label={tab}>
      <CollectiveStatsTab team={team} view={tab === 'games' ? 'games' : tab === 'players' ? 'stats' : tab === 'player' ? 'player' : tab === 'objectives' ? 'objectives' : 'recap'} />
    </PanelErrorBoundary>
  )

  return (
    // Lot 20: the page never scrolls (1024 / 1440 / 1920): a column the window's height, the content scrolls in its panels.
    <ImportSlotContext.Provider value={importSlot}>
    <div className="flex h-full min-h-0 w-full flex-col gap-3 py-4">
      <TeamSectionHeader title={t('team.statsTitle')} subtitle={t('team.statsSubtitle')} section={section} />
      {/* The Stats tab's import controls sit at the right end of this row (ImportSlotContext, 02/12). */}
      {/* 12/12 (export des stats): the controls in the row, not over it, so the tabs scroll before they reach them (1024). */}
      <div className="flex shrink-0 items-end gap-3 border-b border-rule">
        <div className="min-w-0 flex-1 [&_[data-testid=section-tabs]]:border-b-0"><SectionTabs tabs={tabs} active={tab} onChange={setTab} /></div>
        <div ref={setImportSlot} className="flex shrink-0 items-center pb-1.5" />
      </div>

      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" />
      ) : tab === 'errors' ? (
        <div className="min-h-0 flex-1"><TeamMistakeLabPage embedded /></div>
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
