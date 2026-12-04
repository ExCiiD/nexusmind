import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { NoGroupNotice, TeamSectionHeader, useTeamSection } from '@/components/team/TeamSection'
import { TeamSpaceSection } from '@/pages/Coaching/TeamSpaceSection'
import { useSearchParams } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { TeamTrophyRoom } from '@/components/Rewards/TrophyRooms'

/**
 * Espace d'équipe: the roster of the group picked in the section header —
 * its players and their cards, built from the members who joined with their
 * Riot account (GroupTeamGate). The Champion Pool, Draft Sim and Scouting of
 * Coaching and the Stats collectives all work on this same team.
 */
type LobbyView = 'roster' | 'subs' | 'trophies'

export function TeamSpacePage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, myUserId, group } = section
  // Lot 26: « Roster · Subs & essais · Salle des trophées » (the wanted exception to « Le Lobby ne change pas »; the
  // cards are unchanged). DECISIONS 05/12: the subs and trials have their own tab, the Roster keeps the 5 cards.
  const [params, setParams] = useSearchParams()
  const view: LobbyView = params.get('view') === 'trophies' ? 'trophies' : params.get('view') === 'subs' ? 'subs' : 'roster'
  const setView = (v: LobbyView) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'roster') n.delete('view'); else n.set('view', v); return n }, { replace: true })

  return (
    // The page is the visible height, never more (DECISIONS 05/12: no page scroll at 1024, 1440, 1920): the roster's
    // subs and trials scroll inside their own panel (RosterTab `fill`).
    <div className="flex h-full min-h-0 flex-col gap-4 animate-fade-in">
      {/* Refonte v2 (v2/27): the team's name as the title, « Lobby d'équipe » under it; the group picker stays apart. */}
      <TeamSectionHeader title={group?.name ?? t('teamSpace.title')} subtitle={group ? `${t('teamSpace.title')} · ${t('teamSpace.subtitle')}` : t('teamSpace.subtitle')} section={section} />
      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin text-ink-low" />
      ) : !available || !myUserId ? (
        <p className="text-sm text-ink">{t('coaching.unavailable')}</p>
      ) : !group ? (
        <NoGroupNotice />
      ) : (
        <>
          <div role="tablist" aria-label={t('rewards.lobbyTabs')} className="-mt-1 flex gap-1 border-b border-rule">
            {(['roster', 'subs', 'trophies'] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)}
                className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                  view === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
                {t(`rewards.lobbyTab.${v}`)}
              </button>
            ))}
          </div>
          {view === 'trophies' ? (
            <PanelErrorBoundary key={`trophies-${group.id}`} label="Trophy room"><TeamTrophyRoom group={group} /></PanelErrorBoundary>
          ) : (
            <PanelErrorBoundary key={`workspace-${group.id}`} label="Team Lobby">
              <TeamSpaceSection group={group} view={view} />
            </PanelErrorBoundary>
          )}
        </>
      )}
    </div>
  )
}
