import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Segmented } from '@/components/analyst/shared'
import { useTranslation } from 'react-i18next'
import { Loader2, Film, FileBarChart, GraduationCap, ListTree, Swords, Target, Users, Link2, Flag, ClipboardCheck } from 'lucide-react'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { GroupTeamGate } from '@/components/team/GroupTeamGate'
import { MyEvalTab } from '@/components/TeamEval/MyEvalTab'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection, type SectionTab } from '@/components/team/TeamSection'
import { effectiveRoles, isLegacyStaff } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { TeamCodexCard } from '@/components/MicroReview/CoachMicroReviews'
import { PlayersSection } from './PlayersSection'
import { VodReviewSection } from './VodReviewSection'
import { SharedReviewsSection } from './SharedReviewsSection'
import { WeeklyReportSection } from './WeeklyReportSection'
import { ChampPoolTab } from '@/pages/Team/ChampPoolTab'
import { ScoutingTab } from '@/pages/Team/ScoutingTab'
import { DraftSimSection } from '@/components/analyst/DraftJournalSection'
import { DraftPrepSection } from '@/components/analyst/DraftPrepSection'
import { PlayerFollowupTab, TeamFollowupSection } from './followup/TeamFollowupSection'
import { coachingDefaultTab } from './coachingDefaultTab'

type TabId = 'myPlan' | 'team' | 'resources' | 'myEval' | 'pool' | 'draft' | 'scouting' | 'players' | 'followup' | 'vod' | 'reports'
/** Lot 19: the tabs that fill the window (no page scroll), the others keep their own height. */
// 03/12: Scouting fills the height too (its synergy area scrolls inside; the page never scrolls).
const FILL_TABS: readonly TabId[] = ['myPlan', 'team', 'resources', 'myEval', 'followup', 'scouting']

/**
 * Coaching: preparing and reviewing play with the group picked in the
 * section header — Champion Pool, Draft Sim and Scouting on the group's team
 * (GroupTeamGate), the players' follow-up, VOD reviews and the weekly report.
 * Running the group (overview, planning, wellbeing, tasks, trials, groups)
 * lives in Management, the roster in Espace d'équipe.
 *
 * The web app has its own Team page for the pool, draft and scouting (its
 * adapter cannot link a local team to a group), so those tabs only show
 * where the platform can (desktop).
 */
export function CoachingPage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, myUserId, group, nameOf } = section

  const hasGroup = !!group
  const isStaff = !!group && isLegacyStaff(group.myRole, group.myStaffRoles)
  // Lot 19: the coach (or the owner) writes the team's follow-up; the other staff read it.
  const isCoach = !!group && effectiveRoles(group.myRole, group.myStaffRoles ?? []).some((r) => r === 'coach' || r === 'owner')
  // Rev. 3 (03/12): the manager reads the team's follow-up too (same sub-tabs, read only), like the analyst.
  const isManager = !!group && effectiveRoles(group.myRole, group.myStaffRoles ?? []).includes('manager')
  const followupViewer = isStaff || isManager
  const playerView = hasGroup && !followupViewer
  const canLinkTeams = typeof window.api.linkTeamToGroup === 'function'
  const groupsHere = useMemo(() => (group ? [group] : []), [group])
  const staffHere = useMemo(() => (group && isStaff ? [group] : []), [group, isStaff])

  const tabs = useMemo(() => ([
    // Lot 19 (maquettes 45-joueur-*): a player's Coaching opens on what the staff prepares — their dev plan (moved from
    // Management on 03/12), the team's follow-up, the shared resources — then the existing tools.
    // Revue UX (DECISIONS 11/12): the player's own dev plan left for Mon plan › « Mon coach » (?tab=myPlan falls back).
    { id: 'team' as const, label: t('followup.player.tabs.team'), icon: Users, show: playerView },
    { id: 'resources' as const, label: t('followup.player.tabs.resources'), icon: Link2, show: playerView },
    // 12/12: the team-play evaluations the staff shows the player (signed « le staff »).
    { id: 'myEval' as const, label: t('teamEval.mine.tab'), icon: ClipboardCheck, show: playerView },
    { id: 'pool' as const, label: t('team.tabs.pool'), icon: ListTree, show: hasGroup && canLinkTeams },
    { id: 'draft' as const, label: t('team.tabs.draft'), icon: Swords, show: hasGroup && canLinkTeams },
    { id: 'scouting' as const, label: t('team.tabs.scouting'), icon: Target, show: hasGroup && canLinkTeams },
    { id: 'players' as const, label: t('coaching.tabs.players'), icon: GraduationCap, show: isStaff },
    { id: 'followup' as const, label: t('followup.tab'), icon: Flag, show: followupViewer },
    { id: 'vod' as const, label: t('coaching.tabs.vod'), icon: Film, show: hasGroup },
    { id: 'reports' as const, label: t('coaching.tabs.reports'), icon: FileBarChart, show: isStaff },
  ] satisfies Array<SectionTab<TabId> & { show: boolean }>).filter((x) => x.show), [t, hasGroup, isStaff, canLinkTeams, playerView, followupViewer])
  // Layout audit 02/12: Review VOD in two views (the sessions, the team's Codex) instead of two stacked cards.
  const [params, setParams] = useSearchParams()
  // 10/12: « Reviews des joueurs », the reviews the players sent from their Partager menu (?shared=<id> opens one).
  const vodParam = params.get('vodView')
  const vodView: 'sessions' | 'codex' | 'shared' = vodParam === 'codex' ? 'codex' : vodParam === 'shared' ? 'shared' : 'sessions'
  const setVodView = (v: 'sessions' | 'codex' | 'shared') => setParams((prev) => { const n = new URLSearchParams(prev); n.set('vodView', v); return n }, { replace: true })
  // 11/12: a coach opens on the weekly report, an analyst on the team's follow-up (coachingDefaultTab.ts).
  const myRoles = group ? effectiveRoles(group.myRole, group.myStaffRoles ?? []) : []
  const tabIds = tabs.map((x) => x.id)
  const [tab, setTab] = useTabParam(tabIds, coachingDefaultTab(myRoles, tabIds, 'reports', 'followup') ?? 'vod')

  const k = group?.id ?? 'none'
  // 10/12: the players' reviews fill the window (video, notes and analysis scroll inside), like the follow-up.
  // Drafter lot 11: Draft Sim › Préparation fills the window too (the champion grid scrolls inside).
  const fill = !!group && (FILL_TABS.includes(tab) || (tab === 'players' && params.get('ptab') === 'eval') || (tab === 'vod' && vodView === 'shared') || (tab === 'draft' && (!params.get('draftView') || params.get('draftView') === 'answers' || params.get('draftView') === 'comps')))
  // 03/12 (the page never scrolls): the other tabs scroll in their own area under the tabs. 07/12: Joueurs too — its
  // « Plan et objectifs » (axis cards, 1:1 timeline, objectives and their composer) is taller than the screen.
  const scrollTab = !!group && !fill

  return (
    <div className={cn('space-y-4 animate-fade-in', (fill || scrollTab) && 'md:flex md:h-full md:flex-col md:gap-4 md:space-y-0')}>
      <TeamSectionHeader title={t('coaching.title')} subtitle={playerView ? t('followup.player.subtitle') : t('coaching.subtitle')} section={section} />
      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin text-hextech-gold" />
      ) : !available || !myUserId ? (
        <p className="text-sm text-hextech-text-dim">{t('coaching.unavailable')}</p>
      ) : !group ? (
        <NoGroupNotice />
      ) : (
        <>
          <SectionTabs tabs={tabs} active={tab} onChange={setTab} />
          <div className={cn(fill && 'flex flex-col md:min-h-0 md:flex-1', scrollTab && 'md:relative md:min-h-0 md:flex-1 md:overflow-y-auto')}>
            {(tab === 'team' || tab === 'resources') && (
              <PanelErrorBoundary key={`${tab}-${k}`} label="Team follow-up">
                <PlayerFollowupTab groupId={group.id} myUserId={myUserId} nameOf={nameOf} view={tab} />
              </PanelErrorBoundary>
            )}
            {tab === 'myEval' && (
              <PanelErrorBoundary key={`myEval-${k}`} label="My evaluation">
                <MyEvalTab groupId={group.id} />
              </PanelErrorBoundary>
            )}
            {tab === 'followup' && (
              <PanelErrorBoundary key={`followup-${k}`} label="Team follow-up">
                <TeamFollowupSection groupId={group.id} myUserId={myUserId} nameOf={nameOf} canEdit={isCoach} />
              </PanelErrorBoundary>
            )}
            {tab === 'pool' && (
              <PanelErrorBoundary key={`pool-${k}`} label="Champion pool">
                <GroupTeamGate group={group}>{(team, reloadTeam) => <ChampPoolTab team={team} onChange={reloadTeam} groupId={group.id} />}</GroupTeamGate>
              </PanelErrorBoundary>
            )}
            {tab === 'draft' && (
              <PanelErrorBoundary key={`draft-${k}`} label="Draft sim">
                <DraftSimSection groupId={group.id} groupName={group.name} withTeam={(render) => <GroupTeamGate group={group}>{(team) => render(team)}</GroupTeamGate>} preparation={(openDraftId, actionsSlot) => (
                  <GroupTeamGate group={group}>{(team) => <DraftPrepSection groupId={group.id} team={team} actionsSlot={actionsSlot} openPrepId={openDraftId} />}</GroupTeamGate>
                )} />
              </PanelErrorBoundary>
            )}
            {tab === 'scouting' && (
              <PanelErrorBoundary key={`scouting-${k}`} label="Scouting">
                <ScoutingTab groupId={group.id} />
              </PanelErrorBoundary>
            )}
            {tab === 'players' && (
              <PanelErrorBoundary key={`players-${k}`} label="Players">
                <PlayersSection staffGroups={staffHere} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            )}
            {tab === 'vod' && (
              <PanelErrorBoundary key={`vod-${k}`} label="VOD review">
                <div className={cn(vodView === 'shared' ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3')}>
                  <Segmented label={t('coachingV2.vodViews.label')} value={vodView} onChange={setVodView}
                    options={[{ id: 'sessions', label: t('coachingV2.vodViews.sessions') }, { id: 'shared', label: t('coachingV2.vodViews.shared') }, { id: 'codex', label: t('coachingV2.vodViews.codex') }]} />
                  {vodView === 'sessions' ? <VodReviewSection groups={groupsHere} myUserId={myUserId} nameOf={nameOf} />
                    : vodView === 'shared' ? <SharedReviewsSection groupId={group.id} myUserId={myUserId} isStaff={isStaff} nameOf={nameOf} />
                    : <TeamCodexCard staffGroups={staffHere} />}
                </div>
              </PanelErrorBoundary>
            )}
            {tab === 'reports' && (
              <PanelErrorBoundary key={`reports-${k}`} label="Weekly report">
                <WeeklyReportSection staffGroups={staffHere} />
              </PanelErrorBoundary>
            )}
          </div>
        </>
      )}
    </div>
  )
}
