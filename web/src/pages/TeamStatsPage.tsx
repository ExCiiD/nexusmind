import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LayoutDashboard, Loader2, Target, UserRound } from 'lucide-react'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection } from '@/components/team/TeamSection'
import { ErrorState } from '@/components/ui/data-state'
import { CollectiveStatsTab } from '@/pages/Team/CollectiveStatsTab'
import { ImportSlotContext } from '@/pages/Team/CollectiveImports'
import { TeamObjectivesTab } from '@/components/analyst/TeamObjectivesTab'
import type { Team } from '@/lib/ipc'

/**
 * Stats collectives on the web (#41b; Lot 13: one page for every source, CollectiveStatsTab): the desktop's tabs (src/pages/Team/TeamPage.tsx), fed by the web
 * adapters (computeCombinedStats, computeTeamSynergyStats, computeCustomStats, listCustomGames in web/src/api.ts,
 * same Core as the desktop). The web team is the group's published roster (listTeams), so no local team to build
 * (no GroupTeamGate). Scrim and Tournament are read only: the staff imports the games from the desktop.
 */
export function TeamStatsPage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, group } = section
  const [team, setTeam] = useState<Team | null>(null)
  const [teamState, setTeamState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  const tabs = [
    { id: 'dashboard' as const, label: t('team.tabs.collective'), icon: LayoutDashboard },
    // 03/12: the player sheet (it was Sessions d'équipe › Fiche individuelle), as on the desktop.
    { id: 'player' as const, label: t('team.lot20.tabs.player'), icon: UserRound },
    { id: 'objectives' as const, label: t('team.tabs.objectives'), icon: Target },
  ]
  const [tab, setTab] = useTabParam(tabs.map((x) => x.id), 'dashboard')
  const [importSlot, setImportSlot] = useState<HTMLElement | null>(null)

    // The web adapter scopes team calls to the active group.
  const groupId = group?.id ?? null
  useEffect(() => {
    if (!groupId) { setTeam(null); return }
    let alive = true
    setTeamState('loading')
    window.api.teamSetActiveGroup?.(groupId)
    window.api.listTeams({ isOpponent: false })
      .then((teams) => { if (alive) { setTeam(teams[0] ?? null); setTeamState('ready') } })
      .catch(() => { if (alive) setTeamState('error') })
    return () => { alive = false }
  }, [groupId, attempt])

  return (
    // From 768 px, a column of the main panel's height (WebLayout, 07/12): the lower panel of the Stats tab fills what
    // is left (02/12).
    <ImportSlotContext.Provider value={importSlot}>
    {/* Contre-audit (10/12): the column is the panel's height (not at least it), as on the desktop: the lower panel scrolls inside instead of the page (154 px at 1024); under 1280 px that panel may go down to 118 px (header and first rows, its scrollbar shows the rest). */}
    <div className="flex w-full flex-col gap-4 md:h-full md:min-h-0 max-xl:[&_[data-lower-panel]]:min-h-[118px]">
      <TeamSectionHeader title={t('team.statsTitle')} subtitle={t('team.statsSubtitle')} section={section} />
      {/* The Stats tab's import controls sit at the right end of this row (ImportSlotContext, 02/12). */}
      {/* 12/12 (export des stats): the controls in the row, not over it, so the tabs scroll before they reach them (1024). */}
      <div className="flex items-end gap-3 border-b border-rule">
        <div className="min-w-0 flex-1 [&_[data-testid=section-tabs]]:border-b-0"><SectionTabs tabs={tabs} active={tab} onChange={setTab} /></div>
        <div ref={setImportSlot} className="flex shrink-0 items-center pb-1.5" />
      </div>

      {loading || (group && teamState === 'loading') ? (
        <Loader2 className="h-5 w-5 animate-spin text-hextech-gold" aria-label={t('common.loading')} />
      ) : !available ? (
        <p className="text-sm text-hextech-text-dim">{t('team.signedOut')}</p>
      ) : !group ? (
        <NoGroupNotice>{t('team.noGroup')}</NoGroupNotice>
      ) : tab === 'objectives' ? (
        // #40 · 1/3: the group's games (analystWeb.ts), not the roster.
        <TeamObjectivesTab key={group.id} groupId={group.id} />
      ) : teamState === 'error' || !team ? (
        <ErrorState title={t('web.teamStats.loadFailed')} cause={t('web.teamStats.loadFailedCause')} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <>
          {tab === 'dashboard' && <CollectiveStatsTab key={team.id} team={team} />}
          {tab === 'player' && <CollectiveStatsTab key={team.id} team={team} view="player" />}
        </>
      )}
    </div>
    </ImportSlotContext.Provider>
  )
}
