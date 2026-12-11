import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { SkipLink } from './SkipLink'
import { RecorderStatus } from './RecorderStatus'
import { NoticeDock } from './NoticeDock'
import { GuidedTour } from '@/components/Tour/GuidedTour'
import { DevAdminBanner } from '@/components/DevAdmin/DevAdminBanner'

export function AppLayout() {
  return (
    <div className="ascend-texture-bg flex h-screen overflow-hidden">
      <SkipLink />
      {/* Fixed drag region at the top of the main area (outside the scroll container) */}
      <div className="app-drag-region fixed top-0 right-0 h-9 z-dock" style={{ left: '232px' }} />
      <Sidebar />
      {/* The 36px top band stays put (it sits under the window controls and
          the drag region); only the content below it scrolls, so nothing
          slides underneath the minimize/maximize/close buttons. The recorder's state sits in it. */}
      <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col focus:outline-none">
        <div className="flex h-9 shrink-0 items-center justify-end pr-[150px]"><RecorderStatus /></div>
        {/* 11/12/2026: the DevAdmin view's banner, in the flow (the page below gives it its height). */}
        <DevAdminBanner />
        <div data-scroll-root className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 pb-4">
          <Outlet />
        </div>
        {/* 07/12: notices and toasts sit here, below the page, never over it. */}
        <NoticeDock />
      </main>
      {/* 10/12: the guided tour (first launch, or replayed from Help). */}
      <GuidedTour />
    </div>
  )
}
