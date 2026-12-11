import { Routes, Route, Navigate } from 'react-router-dom'
import { useUserStore } from '@/store/useUserStore'
import { AppLayout } from '@/components/Layout/AppLayout'
import { OnboardingPage } from '@/pages/Onboarding/OnboardingPage'
import { DashboardPage } from '@/pages/Dashboard/DashboardPage'
import { SessionPage } from '@/pages/Session/SessionPage'
import { ReviewHub } from '@/pages/Review/ReviewHub'
import { PanelErrorBoundary } from '@/components/PanelErrorBoundary'
import { GameEndNav } from '@/components/GameEndNav'
import { BracketImportNav } from '@/components/Tournaments/BracketImportNav'
import { PageCacheWarmup } from '@/components/PageCacheWarmup'
import { RealtimeCacheBridge } from '@/components/RealtimeCacheBridge'
import { DevToolbar } from '@/components/Dev/DevToolbar'
import { UpdateBanner } from '@/components/UpdateBanner'
import { Toaster } from '@/components/ui/toaster'
import { StaffXpToasts } from '@/components/xp/StaffXp'
import { LevelUpDialog } from '@/components/art/LevelUpDialog'
import { BackgroundJobsIndicator } from '@/components/BackgroundJobsIndicator'
import { AutoSessionBubble } from '@/components/Session/AutoSessionBubble'
import { AnnouncementBubbleStack } from '@/components/Announcements/AnnouncementBubbleStack'
import { SessionCheckinToast } from '@/components/TeamSession/SessionCheckinToast'
import { WellbeingRecoveryPrompt } from '@/components/Wellbeing/WellbeingRecoveryPrompt'
import { MatchupAutoImportToast } from '@/pages/Matchups/MatchupAutoImportToast'
import { TeamSessionBanner } from '@/components/TeamSession/TeamSessionBanner'
import { EndOfGamePrompt } from '@/components/TeamSession/EndOfGamePrompt'
import { UnplannedTeamPrompt } from '@/components/TeamSession/UnplannedTeamPrompt'
import { Suspense, lazy, useEffect, useRef } from 'react'
import { startCollab, useCollab } from '@/hooks/useCollab'
import { dropCachedData, scopeChanged } from '@/lib/queryCache'

// UI-09 (26/11/2026): the routes outside the start-up path load on first visit (Dashboard, Session, Review and
// Onboarding stay in the main bundle). recharts and the big pages leave the start-up parse.
const ProfilePage = lazy(() => import('@/pages/Profile/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const PlayerProfilePage = lazy(() => import('@/pages/Profile/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage })))
const MyPlanPage = lazy(() => import('@/pages/Plan/MyPlanPage').then((m) => ({ default: m.MyPlanPage })))
const PersonalReviewPage = lazy(() => import('@/pages/Plan/PersonalReviewPage').then((m) => ({ default: m.PersonalReviewPage })))
// 10/12/2026 « Fiches matchup » (desktop: the page says so on the web).
const MatchupsPage = lazy(() => import('@/pages/Matchups/MatchupsPage').then((m) => ({ default: m.MatchupsPage })))
const MatchupSheetPage = lazy(() => import('@/pages/Matchups/MatchupSheetPage').then((m) => ({ default: m.MatchupSheetPage })))
const AnalyticsPage = lazy(() => import('@/pages/Analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })))
const ReassessmentPage = lazy(() => import('@/pages/Assessment/ReassessmentPage').then((m) => ({ default: m.ReassessmentPage })))
const HistoryPage = lazy(() => import('@/pages/History/HistoryPage').then((m) => ({ default: m.HistoryPage })))
const DetailedStatsPage = lazy(() => import('@/pages/DetailedStats/DetailedStatsPage').then((m) => ({ default: m.DetailedStatsPage })))
const LanePhasePage = lazy(() => import('@/pages/Stats/LanePhasePage').then((m) => ({ default: m.LanePhasePage })))
const MistakeStatsPage = lazy(() => import('@/pages/Stats/MistakeStatsPage').then((m) => ({ default: m.MistakeStatsPage })))
const SettingsPage = lazy(() => import('@/pages/Settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const RecordPage = lazy(() => import('@/pages/Record/RecordPage').then((m) => ({ default: m.RecordPage })))
const RecordPlayerPage = lazy(() => import('@/pages/Record/RecordPlayerPage').then((m) => ({ default: m.RecordPlayerPage })))
const ExternalReviewPage = lazy(() => import('@/pages/Review/ExternalReviewPage').then((m) => ({ default: m.ExternalReviewPage })))
const HelpPage = lazy(() => import('@/pages/Help/HelpPage').then((m) => ({ default: m.HelpPage })))
// 11/12/2026: the DevAdmin view (app admins only; the page checks it, the server too).
const DevAdminPage = lazy(() => import('@/pages/DevAdmin/DevAdminPage').then((m) => ({ default: m.DevAdminPage })))
const TeamPage = lazy(() => import('@/pages/Team/TeamPage').then((m) => ({ default: m.TeamPage })))
const CoachingPage = lazy(() => import('@/pages/Coaching/CoachingPage').then((m) => ({ default: m.CoachingPage })))
const ManagementPage = lazy(() => import('@/pages/Management/ManagementPage').then((m) => ({ default: m.ManagementPage })))
const PlanningPage = lazy(() => import('@/pages/Planning/PlanningPage').then((m) => ({ default: m.PlanningPage })))
const TeamSpacePage = lazy(() => import('@/pages/TeamSpace/TeamSpacePage').then((m) => ({ default: m.TeamSpacePage })))
const TeamSessionPage = lazy(() => import('@/pages/TeamSession/TeamSessionPage').then((m) => ({ default: m.TeamSessionPage })))
// Lot 21 « Replays extérieurs » (desktop only: the web build has neither the route nor the menu entry).
// Lot 23 « Garder en vidéo » (off while REPLAY_KEEP_ENABLED is false: the page then says so).
const KeepPage = lazy(() => import('@/pages/Record/keep/KeepPage').then((m) => ({ default: m.KeepPage })))
const ExternalReplaysPage = lazy(() => import('@/pages/External/ExternalReplaysPage').then((m) => ({ default: m.ExternalReplaysPage })))
const ExternalSetup = lazy(() => import('@/pages/External/ExternalSetup').then((m) => ({ default: m.ExternalSetup })))
const ExternalPdf = lazy(() => import('@/pages/External/ExternalPdf').then((m) => ({ default: m.ExternalPdf })))
const ExternalSheet = lazy(() => import('@/pages/External/ExternalSheet').then((m) => ({ default: m.ExternalSheet })))
const TeamSessionsPage = lazy(() => import('@/pages/TeamSessions/TeamSessionsPage').then((m) => ({ default: m.TeamSessionsPage })))
const TeamMistakeLabPage = lazy(() => import('@/pages/TeamLab/TeamMistakeLabPage').then((m) => ({ default: m.TeamMistakeLabPage })))
const IndividualRedirect = lazy(() => import('@/pages/TeamSessions/TeamSessionsPage').then((m) => ({ default: m.IndividualRedirect })))
const SoloSessionSheetPage = lazy(() => import('@/pages/History/SoloSessionSheetPage').then((m) => ({ default: m.SoloSessionSheetPage })))
const PlayerSheetPage = lazy(() => import('@/pages/TeamSessions/PlayerSheetPage').then((m) => ({ default: m.PlayerSheetPage })))
const TrialSheetPage = lazy(() => import('@/pages/Trials/TrialSheetPage').then((m) => ({ default: m.TrialSheetPage })))
const TeamSessionByIdPage = lazy(() => import('@/pages/TeamSessions/TeamSessionByIdPage').then((m) => ({ default: m.TeamSessionByIdPage })))
const SessionsReviewPage = lazy(() => import('@/pages/TeamSessions/SessionsReviewPage').then((m) => ({ default: m.SessionsReviewPage })))

export function App() {
  const user = useUserStore((s) => s.user)
  const userLoading = useUserStore((s) => s.loading)
  const loadUser = useUserStore((s) => s.loadUser)

  useEffect(() => {
    loadUser()
  }, [loadUser])

  // Perf gain 4: the cloud status and my groups are loaded at start, before Management / Lobby / Coaching ask.
  useEffect(() => { startCollab() }, [])

  // Perf gain 3: never another profile's or account's data. The cached pages are emptied when the local profile or
  // the cloud account changes (not on their first value).
  const localId = user?.id ?? null
  const { myUserId: cloudId } = useCollab()
  const scope = useRef<{ local: string | null; cloud: string | null }>({ local: null, cloud: null })
  useEffect(() => {
    const prev = scope.current
    if (scopeChanged(prev.local, localId) || scopeChanged(prev.cloud, cloudId)) dropCachedData()
    scope.current = { local: localId, cloud: cloudId }
  }, [localId, cloudId])

  return (
    <>
      <GameEndNav />
      {/* 06/12: a bracket sent by the browser extension (ascend:// link) opens Management › Tournois. */}
      <BracketImportNav />
      {/* Route only once the stored user is known: routing on the initial
          `null` sent every launch through /onboarding for a moment. */}
      {!userLoading && (
      <Suspense fallback={null}>
      <Routes>
        {!user ? (
          <>
            <Route path="/onboarding/*" element={<OnboardingPage />} />
            <Route path="*" element={<Navigate to="/onboarding" replace />} />
          </>
        ) : (
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/player/:userId" element={<PlayerProfilePage />} />
            <Route path="/plan" element={<MyPlanPage />} />
            <Route path="/plan/bilan" element={<PersonalReviewPage />} />
            <Route path="/plan/bilan/:id" element={<PersonalReviewPage />} />
            <Route path="/matchups" element={<PanelErrorBoundary label="Matchups"><MatchupsPage /></PanelErrorBoundary>} />
            <Route path="/matchups/sheet" element={<PanelErrorBoundary label="Matchup sheet"><MatchupSheetPage /></PanelErrorBoundary>} />
            <Route path="/session" element={<SessionPage />} />
            <Route path="/record" element={<RecordPage />} />
            <Route path="/record/keep" element={<PanelErrorBoundary label="Keep replays"><KeepPage /></PanelErrorBoundary>} />
            <Route path="/record/:recordingId" element={<RecordPlayerPage />} />
            <Route path="/review" element={<ReviewHub />} />
            <Route path="/external-review/:id" element={<ExternalReviewPage />} />
            <Route path="/analytics" element={<Navigate to="/stats?tab=progress" replace />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/history/session/:sessionId/stats" element={<PanelErrorBoundary label="Solo player sheet"><SoloSessionSheetPage /></PanelErrorBoundary>} />
            <Route path="/stats" element={<AnalyticsPage />} />
            <Route path="/stats/:matchId" element={<DetailedStatsPage />} />
            <Route path="/lane-phase/:gameId" element={<LanePhasePage />} />
            <Route path="/stats/mistakes" element={<MistakeStatsPage />} />
            <Route path="/assessment" element={<ReassessmentPage />} />
            <Route path="/team" element={<PanelErrorBoundary label="Team page"><TeamPage /></PanelErrorBoundary>} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/management" element={<PanelErrorBoundary label="Management page"><ManagementPage /></PanelErrorBoundary>} />
            <Route path="/planning" element={<PanelErrorBoundary label="Planning page"><PlanningPage /></PanelErrorBoundary>} />
            <Route path="/team-space" element={<PanelErrorBoundary label="Team Lobby page"><TeamSpacePage /></PanelErrorBoundary>} />
            <Route path="/coaching" element={<PanelErrorBoundary label="Coaching page"><CoachingPage /></PanelErrorBoundary>} />
            <Route path="/team-sessions" element={<PanelErrorBoundary label="Team sessions"><TeamSessionsPage /></PanelErrorBoundary>} />
            <Route path="/team-lab" element={<PanelErrorBoundary label="Team mistake lab"><TeamMistakeLabPage /></PanelErrorBoundary>} />
            <Route path="/external" element={<PanelErrorBoundary label="External replays"><ExternalReplaysPage /></PanelErrorBoundary>} />
            <Route path="/external/import/:seriesId" element={<PanelErrorBoundary label="External replays"><ExternalSetup /></PanelErrorBoundary>} />
            <Route path="/external/:seriesId" element={<PanelErrorBoundary label="External replays"><ExternalSheet /></PanelErrorBoundary>} />
            <Route path="/external/:seriesId/pdf" element={<PanelErrorBoundary label="External replays"><ExternalPdf /></PanelErrorBoundary>} />
            {/* 03/12: the player sheet moved to Stats collectives › Fiche joueur; its old address redirects there. */}
            <Route path="/team-sessions/individuel" element={<IndividualRedirect />} />
            <Route path="/team-sessions/individuel/:memberId" element={<IndividualRedirect />} />
            <Route path="/team-sessions/:sessionId" element={<PanelErrorBoundary label="Team session"><TeamSessionByIdPage /></PanelErrorBoundary>} />
            {/* 10/12: a player's sheet of a session with no slot (unplanned, or slot deleted): it used to fall to the Dashboard. */}
            <Route path="/team-sessions/:sessionId/player/:userId" element={<PanelErrorBoundary label="Player sheet"><PlayerSheetPage /></PanelErrorBoundary>} />
            <Route path="/sessions-review" element={<PanelErrorBoundary label="Sessions review"><SessionsReviewPage /></PanelErrorBoundary>} />
            <Route path="/team-session/:calendarEventId/player/:userId" element={<PanelErrorBoundary label="Player sheet"><PlayerSheetPage /></PanelErrorBoundary>} />
            <Route path="/trial/:groupId/:candidateId" element={<PanelErrorBoundary label="Trial sheet"><TrialSheetPage /></PanelErrorBoundary>} />
            <Route path="/team-session/:calendarEventId" element={<PanelErrorBoundary label="Team session"><TeamSessionPage /></PanelErrorBoundary>} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/devadmin" element={<DevAdminPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}
      </Routes>
      </Suspense>
      )}
      {/* Dev builds only: the `dev:*` handlers it calls exist only unpackaged. */}
      {import.meta.env.DEV && user && <DevToolbar />}
      <UpdateBanner />
      {/* Persistent indicator for long-running team scouts / auto-fills.
          Rendered above the toaster so its pills don't get covered by
          stacked toasts. Hidden when no jobs are active. */}
      {user && <BackgroundJobsIndicator />}
      {user && <PageCacheWarmup />}
      {user && <RealtimeCacheBridge />}
      {user && <AnnouncementBubbleStack />}
      {user && <AutoSessionBubble />}
      {user && <TeamSessionBanner />}
      {user && <EndOfGamePrompt />}
      {user && <UnplannedTeamPrompt />}
      {user && <SessionCheckinToast />}
      {/* 07/12: « Tu vas mieux ? », the day before an event, after a 0 declared in the check-in. */}
      {user && <WellbeingRecoveryPrompt />}
      {user && <MatchupAutoImportToast />}
      {user && <StaffXpToasts />}
      {user && <LevelUpDialog />}
      <Toaster />
    </>
  )
}
