import React, { lazy, Suspense } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import '@/i18n/config'
import '@/index.css'
import { installWebApi } from './api'
import { CloudGate } from '@/components/Cloud/CloudGate'
import { Toaster } from '@/components/ui/toaster'
import { WebLayout } from './WebLayout'
import { HomePage } from './pages/HomePage'
import { ScrimsRedirect } from './pages/ScrimsRedirect'
import { DownloadLink } from './DownloadButton'
import { installDiagnostics } from '@/lib/diagnostics'
import { applyTheme, getStoredTheme } from '@/lib/theme'
import { applyAppearance, getStoredAppearance, loadCustomBackground } from '@/lib/appearance'

// 07/12 (audit v2, web build): the pages load on demand, so the first paint doesn't wait for one 4 MB bundle.
// WebLayout wraps the page in <Suspense>; the shell stays on screen while a page loads.
const CoachingPage = lazy(() => import('@/pages/Coaching/CoachingPage').then((m) => ({ default: m.CoachingPage })))
const ManagementPage = lazy(() => import('@/pages/Management/ManagementPage').then((m) => ({ default: m.ManagementPage })))
const PlanningPage = lazy(() => import('@/pages/Planning/PlanningPage').then((m) => ({ default: m.PlanningPage })))
const TeamSessionPage = lazy(() => import('@/pages/TeamSession/TeamSessionPage').then((m) => ({ default: m.TeamSessionPage })))
const TeamSessionsPage = lazy(() => import('@/pages/TeamSessions/TeamSessionsPage').then((m) => ({ default: m.TeamSessionsPage })))
const IndividualRedirect = lazy(() => import('@/pages/TeamSessions/TeamSessionsPage').then((m) => ({ default: m.IndividualRedirect })))
const TeamSessionByIdPage = lazy(() => import('@/pages/TeamSessions/TeamSessionByIdPage').then((m) => ({ default: m.TeamSessionByIdPage })))
const SessionsReviewPage = lazy(() => import('@/pages/TeamSessions/SessionsReviewPage').then((m) => ({ default: m.SessionsReviewPage })))
// « Voir le profil » (Coaching › Joueurs, Espace équipe) links to /player/:userId (src/lib/playerProfilePath.ts).
const PlayerProfilePage = lazy(() => import('@/pages/Profile/PlayerProfilePage').then((m) => ({ default: m.PlayerProfilePage })))
const MyReviewsPage = lazy(() => import('./pages/MyReviewsPage').then((m) => ({ default: m.MyReviewsPage })))
const TeamPage = lazy(() => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })))
const TeamStatsPage = lazy(() => import('./pages/TeamStatsPage').then((m) => ({ default: m.TeamStatsPage })))
// Drafter lot 3: the draft room is public (opponent captain and spectators have no account), so it sits outside CloudGate.
// SPEC_DRAFTER 5.10: the entry first shows the waiting room of a link made with its event, then the room.
const DraftRoomPage = lazy(() => import('./draft/Entry').then((m) => ({ default: m.DraftRoomEntry })))
const AccountPage = lazy(() => import('./pages/AccountPage').then((m) => ({ default: m.AccountPage })))

// Must run before any shared component calls window.api.
installWebApi()
// Last client errors, attached to bug reports only if the user agrees.
installDiagnostics()
// Before the first paint, so there's no flash of the default theme.
applyTheme(getStoredTheme(), undefined, false)
applyAppearance(getStoredAppearance(), false)
// The user's own background lives in IndexedDB (async); shows once loaded.
void loadCustomBackground()

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* offline shell is optional */ })
  })
}

/** The public draft room (/draft/<series>) needs no sign-in: the link or the member's own session decides who is who. */
function AppRoutes() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/draft/')) {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/draft/:seriesId" element={<DraftRoomPage />} />
        </Routes>
      </Suspense>
    )
  }
  return (
    <CloudGate loginFooter={<DownloadLink />}>
        <Routes>
          <Route element={<WebLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/reviews" element={<MyReviewsPage />} />
            {/* #49: scrims are planned in the Planning; old links land there. */}
            <Route path="/scrims" element={<ScrimsRedirect />} />
            <Route path="/management" element={<ManagementPage />} />
            <Route path="/planning" element={<PlanningPage />} />
            <Route path="/coaching" element={<CoachingPage />} />
            <Route path="/team-sessions" element={<TeamSessionsPage />} />
            <Route path="/team-sessions/individuel" element={<IndividualRedirect />} />
            <Route path="/team-sessions/individuel/:memberId" element={<IndividualRedirect />} />
            <Route path="/team-sessions/:sessionId" element={<TeamSessionByIdPage />} />
            <Route path="/sessions-review" element={<SessionsReviewPage />} />
            <Route path="/team-session/:calendarEventId" element={<TeamSessionPage />} />
            <Route path="/team" element={<TeamPage />} />
            <Route path="/player/:userId" element={<PlayerProfilePage />} />
            <Route path="/team-stats" element={<TeamStatsPage />} />
            <Route path="/account" element={<AccountPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </CloudGate>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppRoutes />
      <Toaster />
    </BrowserRouter>
  </React.StrictMode>,
)
