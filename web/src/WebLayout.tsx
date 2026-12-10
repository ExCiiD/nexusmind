import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BarChart3, Briefcase, CalendarDays, FileSearch, GraduationCap, History, Home, MoreHorizontal, Swords, UserCircle, X, type LucideIcon } from 'lucide-react'
import { useCollab } from '@/hooks/useCollab'
import { cn } from '@/lib/utils'
import { FeedbackButton } from '@/components/Feedback/FeedbackDialog'
import { NotificationBell } from '@/components/Notifications/NotificationBell'
import { AnnouncementBubbleStack } from '@/components/Announcements/AnnouncementBubbleStack'
import { RealtimeCacheBridge } from '@/components/RealtimeCacheBridge'
import { SessionCheckinToast } from '@/components/TeamSession/SessionCheckinToast'
import { StaffXpToasts } from '@/components/xp/StaffXp'
import { TeamSessionBanner } from '@/components/TeamSession/TeamSessionBanner'
import { BackgroundJobsIndicator } from '@/components/BackgroundJobsIndicator'
import { AscendMark } from '@/components/Brand/AscendMark'
import { SkipLink } from '@/components/Layout/SkipLink'
import { NoticeDock } from '@/components/Layout/NoticeDock'
import { useMinWidth } from '@/hooks/useMinWidth'
import { useLatestRelease } from './useLatestRelease'
import './phoneTargets.css'

interface NavItem { to: string; icon: LucideIcon; key: string; end?: boolean }

/** Refonte v2 lot 6 (v2/29): the sidebar's order. */
const NAV: NavItem[] = [
  { to: '/', icon: Home, key: 'web.nav.home', end: true },
  { to: '/reviews', icon: FileSearch, key: 'web.nav.reviews' },
  { to: '/team', icon: Swords, key: 'web.nav.team' },
  { to: '/team-sessions', icon: History, key: 'web.nav.teamSessions' },
  { to: '/team-stats', icon: BarChart3, key: 'web.nav.teamStats' },
  { to: '/coaching', icon: GraduationCap, key: 'web.nav.coaching' },
  { to: '/management', icon: Briefcase, key: 'web.nav.management' },
  // 06/12: the Planning is its own page (it was a Management tab).
  { to: '/planning', icon: CalendarDays, key: 'web.nav.planning' },
]
const ACCOUNT: NavItem = { to: '/account', icon: UserCircle, key: 'web.nav.account' }
/** Lot 6: the phone's bottom bar keeps 4 entries and « Plus », which opens the others. */
const PHONE_TABS = ['/', '/reviews', '/team', '/coaching']

/** § 18.2: the team entries hidden without a group (/team then shows « Rejoins une équipe »). */
const TEAM_ONLY = new Set(['/management', '/planning', '/coaching', '/team-stats', '/team-sessions', '/sessions-review'])

/**
 * The web app's shell, refonte v2 (lot 6, v2/29-web-coque-accueil.png; lot 4, v2/8 to 11 for the phone):
 * - from 768 px, a 232 px sidebar in text (Accueil, Revues, Équipe, Sessions d'équipe, Stats d'équipe, Coaching,
 *   Management), the bell next to the logo, and at the bottom the sentence on the Windows app with its download link,
 *   then the account;
 * - on a phone, a 56 px top bar (logo, the page's name, the bell) and a bottom tab bar of 40 px targets: Accueil,
 *   Revues, Équipe, Coaching, Plus; « Plus » opens the other entries in a sheet (fixes A-5 / S-4).
 * The textured background is gone.
 */
export function WebLayout() {
  const collab = useCollab()
  const noGroup = collab.available && !collab.loading && collab.groups.length === 0
  const nav = noGroup ? NAV.filter((x) => !TEAM_ONLY.has(x.to)) : NAV
  const { t } = useTranslation()
  const { url } = useLatestRelease()
  const { pathname } = useLocation()
  const [moreOpen, setMoreOpen] = useState(false)
  // 07/12 (audit v2): from 768 px the page fits the window like the desktop (AppLayout): only the main panel scrolls,
  // and notices/toasts sit in the in-flow dock under it instead of covering the content. The phone keeps its scroll.
  const wide = useMinWidth(768)
  useEffect(() => { setMoreOpen(false) }, [pathname])
  useEffect(() => {
    if (!moreOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMoreOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen])

  const all = [...nav, ACCOUNT]
  const current = all.find((x) => (x.end ? pathname === x.to : pathname === x.to || pathname.startsWith(x.to + '/'))) ?? all.find((x) => pathname.startsWith(x.to) && x.to !== '/')
  const phoneTabs = nav.filter((x) => PHONE_TABS.includes(x.to))
  const moreItems = all.filter((x) => !PHONE_TABS.includes(x.to))
  const moreActive = !!current && !PHONE_TABS.includes(current.to)

  return (
    <div className="min-h-screen bg-ground text-ink md:flex md:h-screen md:min-h-0 md:overflow-hidden">
      <SkipLink />
      {/* Sidebar (768 px and up). */}
      <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col border-r border-rule bg-surface md:flex" data-testid="web-sidebar">
        <div className="flex h-14 items-center gap-2.5 px-5">
          <AscendMark size={24} className="shrink-0" aria-hidden />
          <span className="keep-caps flex-1 font-logo text-lg font-bold leading-none text-ink-hi">Ascend</span>
          <NotificationBell />
        </div>
        <nav className="space-y-0.5 px-2" aria-label={t('webV2.navLabel')}>
          {nav.map(({ to, key, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => cn('flex h-9 items-center rounded-md px-3 text-sm transition-colors duration-1',
                isActive ? 'bg-raised font-semibold text-brand' : 'text-ink hover:bg-raised hover:text-ink-hi')}>
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-rule px-5 pb-5 pt-5">
          <p className="text-xs font-medium leading-relaxed text-ink-low">{t('webV2.desktopHint')}</p>
          <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-[13px] font-semibold text-brand underline-offset-4 hover:underline" data-testid="sidebar-download">
            {t('authV2.downloadWindows')}
          </a>
          <div className="mt-4 space-y-1">
            <NavLink to={ACCOUNT.to} className={({ isActive }) => cn('flex h-9 items-center rounded-md px-3 -mx-3 text-sm', isActive ? 'bg-raised font-semibold text-brand' : 'text-ink hover:bg-raised hover:text-ink-hi')}>
              {t(ACCOUNT.key)}
            </NavLink>
            <FeedbackButton />
          </div>
        </div>
      </aside>

      {/* Phone top bar: logo, the page's name, the bell. */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-rule bg-ground/95 px-4 backdrop-blur md:hidden" data-testid="web-topbar">
        <AscendMark size={22} className="shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-base font-semibold text-ink-hi">{current ? t(current.key) : 'Ascend'}</span>
        <NotificationBell />
      </header>

      {/* The progressive scout runs in the store: its pill stays visible on every page (above the mobile tab bar). */}
      <BackgroundJobsIndicator bottomClass="bottom-20 md:bottom-4" />

      <main id="main" tabIndex={-1} className="phone-targets focus:outline-none md:ml-[232px] md:flex md:min-w-0 md:flex-1 md:flex-col">
        <div data-scroll-root={wide ? '' : undefined} className="px-4 pb-32 pt-4 md:relative md:min-h-0 md:flex-1 md:overflow-y-auto md:overflow-x-hidden md:px-8 md:pb-4 md:pt-8">
          <div className="w-full min-w-0 md:h-full">
            <Suspense fallback={null}><Outlet /></Suspense>
          </div>
        </div>
        {wide && <NoticeDock />}
      </main>

      {/* Phone bottom tab bar: 4 entries and « Plus ». */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-rule bg-surface pb-[env(safe-area-inset-bottom)] md:hidden" aria-label={t('webV2.navLabel')} data-testid="web-tabbar">
        {phoneTabs.map(({ to, icon: Icon, key, end }) => (
          <NavLink key={to} to={to} end={end}
            className={({ isActive }) => cn('flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-brand' : 'text-ink-low')}>
            <Icon className="h-5 w-5" aria-hidden />{t(key)}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} aria-controls="web-more"
          className={cn('flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', moreActive || moreOpen ? 'text-brand' : 'text-ink-low')}>
          <MoreHorizontal className="h-5 w-5" aria-hidden />{t('webV2.more')}
        </button>
      </nav>

      {/* « Plus »: the other entries, in a sheet above the tab bar. */}
      {moreOpen && (
        <div className="fixed inset-0 z-30 md:hidden" data-testid="web-more-sheet">
          <button type="button" aria-label={t('webV2.closeMore')} className="absolute inset-0 bg-black/60" onClick={() => setMoreOpen(false)} />
          <div id="web-more" role="dialog" aria-label={t('webV2.more')} className="absolute inset-x-0 bottom-0 rounded-t-xl border-t border-rule bg-surface px-2 pb-[calc(4.5rem+env(safe-area-inset-bottom))] pt-2 shadow-menu">
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-base font-semibold text-ink-hi">{t('webV2.more')}</span>
              <button type="button" onClick={() => setMoreOpen(false)} aria-label={t('webV2.closeMore')} className="flex h-10 w-10 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi"><X className="h-5 w-5" aria-hidden /></button>
            </div>
            <ul>
              {moreItems.map(({ to, icon: Icon, key }) => (
                <li key={to}>
                  <NavLink to={to} className={({ isActive }) => cn('flex min-h-12 items-center gap-3 rounded-md px-3 text-[15px]', isActive ? 'bg-raised font-semibold text-brand' : 'text-ink-hi hover:bg-raised')}>
                    <Icon className="h-5 w-5 text-ink-low" aria-hidden />{t(key)}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="mt-2 border-t border-rule px-3 pt-3">
              <p className="text-xs font-medium text-ink-low">{t('webV2.phoneHint')}</p>
              <div className="mt-2"><FeedbackButton /></div>
            </div>
          </div>
        </div>
      )}
      {/* 29/11: another member's change marks the cached screens stale and reloads the group list (as on the desktop). */}
      <RealtimeCacheBridge />
      <AnnouncementBubbleStack />
      <TeamSessionBanner />
      <SessionCheckinToast />
      {/* 06/12: « +N XP · action » after a write the server paid (web/src/staffXpWeb.ts). */}
      <StaffXpToasts />
    </div>
  )
}
