import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, LayoutDashboard, CalendarDays, HeartPulse, ListTodo, UserPlus, Users, UserRound, Building2 } from 'lucide-react'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { AssignedObjectivesCard } from '@/components/Coaching/AssignedObjectivesCard'
import { MyMicroVerdictsCard } from '@/components/MicroReview/CoachMicroReviews'
import { NotificationPrefsCard } from '@/components/Notifications/NotificationPrefsCard'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection, type SectionTab } from '@/components/team/TeamSection'
import { isLegacyStaff } from '@/lib/permissions'
import { GroupsSection } from '@/pages/Coaching/GroupsSection'
import { StaffDashboardSection } from '@/pages/Coaching/StaffDashboardSection'
import { PlanningSection } from '@/pages/Coaching/PlanningSection'
import { WellbeingSection } from '@/pages/Coaching/WellbeingSection'
import { TeamOpsSection } from '@/pages/Coaching/TeamOpsSection'
import { TryoutsView } from '@/components/Trials/TryoutsView'
import { canReadTryouts } from '@/lib/tryoutsView'
import { MySpaceTab } from './MySpaceTab'
import { OrganisationTab } from './OrganisationTab'
import { ManagementCockpit } from './ManagementCockpit'
import './ManagementPage.css'
import { useSearchParams } from 'react-router-dom'
import { Segmented } from '@/components/analyst/shared'
import { cn } from '@/lib/utils'

type TabId = 'mySpace' | 'organisation' | 'overview' | 'planning' | 'wellbeing' | 'teamOps' | 'trials' | 'groups'

/**
 * Management: running the group day to day — the overview (assigned
 * objectives, verdicts, staff dashboard; the dev plan moved to Coaching on 03/12), the planning (events,
 * presence, team sessions), wellbeing, tasks, trials, and the groups
 * themselves (create, join, roles). One group at a time, the one picked in
 * the section header (shared with Espace d'équipe, Coaching and Stats
 * collectives). Overview and Groups stay reachable without a group.
 */
export function ManagementPage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, myUserId, groups, group, nameOf, reload } = section

  const hasGroup = !!group
  const isStaff = !!group && isLegacyStaff(group.myRole, group.myStaffRoles)
  // § 16 (decision of 20/11): a player without a management or coach role — a captain included — gets one screen,
  // « Mon espace », instead of the tabs. The other sections' tabs by role wait for the audit's choices.
  const mySpaceOnly = !!group && group.myRole === 'player' && (group.myStaffRoles ?? []).length === 0
  // § 18.1: a manager (who does not play) gets « Organisation » first; no Overview, no Wellbeing (closed to them).
  const managerView = !!group && group.myRole === 'manager'
  // The sections take a list of groups (a leftover of their own pickers):
  // they get the active group alone, and the `key` remounts them per group.
  const groupsHere = useMemo(() => (group ? [group] : []), [group])
  const staffHere = useMemo(() => (group && isStaff ? [group] : []), [group, isStaff])

  const tabs = useMemo(() => ([
    { id: 'mySpace' as const, label: t('mySpace.title'), icon: UserRound, show: mySpaceOnly },
    { id: 'organisation' as const, label: t('organisation.title'), icon: Building2, show: managerView },
    { id: 'overview' as const, label: t('coaching.tabs.overview'), icon: LayoutDashboard, show: !managerView },
    { id: 'planning' as const, label: t('coaching.tabs.planning'), icon: CalendarDays, show: hasGroup },
    { id: 'wellbeing' as const, label: t('coaching.tabs.wellbeing'), icon: HeartPulse, show: hasGroup && !managerView },
    { id: 'teamOps' as const, label: t('coaching.tabs.teamOps'), icon: ListTodo, show: hasGroup },
    { id: 'trials' as const, label: t('coaching.tabs.trials'), icon: UserPlus, show: !!group && canReadTryouts(group.myRole, group.myStaffRoles) },
    { id: 'groups' as const, label: t('coaching.tabs.groups'), icon: Users, show: true },
  ] satisfies Array<SectionTab<TabId> & { show: boolean }>).filter((x) => x.show && (!mySpaceOnly || x.id === 'mySpace' || x.id === 'groups')), [t, hasGroup, group, mySpaceOnly, managerView])
  const [tab, setTab] = useTabParam(tabs.map((x) => x.id), mySpaceOnly ? 'mySpace' : managerView ? 'organisation' : 'overview')

  const k = group?.id ?? 'none'
  const [params, setParams] = useSearchParams()
  const ovView: 'team' | 'me' = params.get('ov') === 'me' ? 'me' : 'team'
  const setOvView = (v: 'team' | 'me') => setParams((prev) => { const n = new URLSearchParams(prev); n.set('ov', v); return n }, { replace: true })

  return (
    // 02/12 (user: « plus agréable, plus fancy, que les managers aient envie de l'utiliser »): the Cendre et or panels
    // (ManagementPage.css, scoped to .mg-v), the cockpit of what needs the staff now, the tabs as pills.
    // 03/12 (the page never scrolls): header, cockpit and tabs stay; the tab's content scrolls in its own area.
    <div className="mg-v flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <TeamSectionHeader title={t('management.title')} subtitle={t('management.subtitle')} section={section} />
      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      ) : !available || !myUserId ? (
        <p className="text-sm text-ink-low">{t('coaching.unavailable')}</p>
      ) : (
        <>
          {group && (isStaff || managerView) && (
            <ManagementCockpit group={group} onTab={(x) => setTab(x)} show={{ wellbeing: tabs.some((x) => x.id === 'wellbeing'), trials: tabs.some((x) => x.id === 'trials') }} />
          )}
          {/* 03/12 (no page scroll): the overview's team / me switch sits on the tabs' line. */}
          {(tabs.length > 1 || (tab === 'overview' && isStaff)) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {tabs.length > 1 && <SectionTabs tabs={tabs} active={tab} onChange={setTab} />}
              {tab === 'overview' && isStaff && (
                <div className="ml-auto"><Segmented label={t('mgmt.overviewViews.label')} value={ovView} onChange={setOvView}
                  options={[{ id: 'team', label: t('mgmt.overviewViews.team') }, { id: 'me', label: t('mgmt.overviewViews.me') }]} /></div>
              )}
            </div>
          )}
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {tab === 'organisation' && group && (
              <PanelErrorBoundary key={`organisation-${k}`} label="Organisation">
                <OrganisationTab group={group} nameOf={nameOf} onTab={setTab} />
              </PanelErrorBoundary>
            )}
            {tab === 'mySpace' && group && (
              <PanelErrorBoundary key={`mySpace-${k}`} label="My space">
                <MySpaceTab group={group} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            )}
            {tab === 'overview' && (
              <PanelErrorBoundary key={`overview-${k}`} label="Overview">
                <div className="space-y-3">
                  {!hasGroup && <NoGroupNotice />}
                  {/* Layout audit 02/12: for the staff, two views (the team table · what concerns me as a player), each on a
                      screen; my own cards in 2 balanced columns. */}
                  {isStaff && ovView === 'team' && <StaffDashboardSection key={`staff-first-${k}`} staffGroups={staffHere} />}
                  <div className={cn('gap-3 xl:columns-2 [&>*]:mb-3 [&>*]:break-inside-avoid', isStaff && ovView !== 'me' && 'hidden')}>
                    <AssignedObjectivesCard />
                    <MyMicroVerdictsCard />
                    {/* Lot 19 (03/12): the player's development plan moved to Coaching › Mon plan de développement. */}
                  </div>
                  {!isStaff && <StaffDashboardSection key={`staff-${k}`} staffGroups={staffHere} />}
                </div>
              </PanelErrorBoundary>
            )}
            {tab === 'planning' && (
              <PanelErrorBoundary key={`planning-${k}`} label="Planning">
                <PlanningSection groups={groupsHere} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            )}
            {tab === 'wellbeing' && (
              <PanelErrorBoundary key={`wellbeing-${k}`} label="Wellbeing">
                <WellbeingSection groups={groupsHere} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            )}
            {tab === 'teamOps' && (
              <PanelErrorBoundary key={`teamOps-${k}`} label="Tasks">
                <TeamOpsSection groups={groupsHere} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            )}
            {tab === 'trials' && (
              <PanelErrorBoundary key={`trials-${k}`} label="Trials">
                {group && <TryoutsView group={group} />}
              </PanelErrorBoundary>
            )}
            {tab === 'groups' && (
              <PanelErrorBoundary key="groups" label="Groups">
                <div className="space-y-4">
                  <GroupsSection groups={groups} active={group} myUserId={myUserId} reload={reload} aside={<NotificationPrefsCard />} />
                </div>
              </PanelErrorBoundary>
            )}
          </div>
        </>
      )}
    </div>
  )
}
