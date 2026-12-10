import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { CalendarDays, Loader2, Trophy } from 'lucide-react'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { NoGroupNotice, SectionTabs, TeamSectionHeader, useTabParam, useTeamSection, type SectionTab } from '@/components/team/TeamSection'
import { PlanningSection } from '@/pages/Coaching/PlanningSection'
import { TournamentsTab } from '@/pages/Management/TournamentsTab'
import '@/pages/Management/ManagementPage.css'

type TabId = 'calendrier' | 'tournois'

/**
 * 06/12 (user: « il faut une page planning à part entière »): the Planning is its own page, no longer a Management tab.
 * Same frame as the other team pages (title, the group on the right), then the week. The calendar itself is unchanged
 * (« garde le calendrier comme il est »). The page never scrolls: the planning scrolls in its own area if it must.
 * Old links to /management?tab=planning land here (ManagementPage forwards them with their parameters).
 * 07/12 (user): Tournois is the page's second tab (`?tab=tournois`), with the same underlined tab bar as Coaching;
 * /management?tab=tournaments lands there.
 */
export function PlanningPage() {
  const { t } = useTranslation()
  const section = useTeamSection()
  const { available, loading, myUserId, group, nameOf } = section
  const groupsHere = useMemo(() => (group ? [group] : []), [group])
  const tabs = useMemo<SectionTab<TabId>[]>(() => [
    { id: 'calendrier', label: t('planningPage.tabs.calendar'), icon: CalendarDays },
    { id: 'tournois', label: t('planningPage.tabs.tournaments'), icon: Trophy },
  ], [t])
  const [tab, setTab] = useTabParam<TabId>(tabs.map((x) => x.id), 'calendrier')

  return (
    <div className="mg-v flex h-full min-h-0 flex-col gap-3 animate-fade-in">
      <TeamSectionHeader title={t('nav.planning')} subtitle={t('planningPage.subtitle')} section={section} />
      {loading ? (
        <Loader2 className="h-6 w-6 animate-spin text-brand" />
      ) : !available || !myUserId ? (
        <p className="text-sm text-ink-low">{t('coaching.unavailable')}</p>
      ) : !group ? (
        <NoGroupNotice />
      ) : (
        <>
          <SectionTabs tabs={tabs} active={tab} onChange={setTab} />
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {tab === 'calendrier' ? (
              <PanelErrorBoundary key={`planning-${group.id}`} label="Planning">
                <PlanningSection groups={groupsHere} myUserId={myUserId} nameOf={nameOf} />
              </PanelErrorBoundary>
            ) : (
              <PanelErrorBoundary key={`tournaments-${group.id}`} label="Tournaments">
                <TournamentsTab group={group} />
              </PanelErrorBoundary>
            )}
          </div>
        </>
      )}
    </div>
  )
}
