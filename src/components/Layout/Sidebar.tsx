import { NavLink, useLocation } from 'react-router-dom'
import {
  UserCircle,
  CalendarDays,
  LayoutDashboard,
  Swords,
  TrendingUp,
  LogOut,
  ClipboardList,
  Settings,
  Film,
  FileSearch,
  RefreshCw,
  HelpCircle,
  Users,
  AlertTriangle,
  GraduationCap,
  ListTodo,
  Briefcase,
  Shield,
  History as HistoryIcon,
  ScrollText,
  FlaskConical,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/store/useUserStore'
import { useSessionStore } from '@/store/useSessionStore'
import { getLevelFromXp } from '@/lib/utils'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { laneLabel } from '@/lib/laneLabel'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/hooks/useToast'
import { useTranslation } from 'react-i18next'
import { useVisiblePolling } from '@/hooks/useVisiblePolling'
import i18n from '../../i18n/config'
import { SyncIndicator } from '@/components/Cloud/SyncIndicator'
import { FeedbackButton } from '@/components/Feedback/FeedbackDialog'
import { NotificationBell } from '@/components/Notifications/NotificationBell'
import { AscendMark } from '@/components/Brand/AscendMark'
import { TierAvatar, useProfilePrefs } from '@/components/Profile/ProfileCard'
import { tierForLevel } from '@/lib/profile'
import { useShareProfileLook } from '@/hooks/useShareProfileLook'
import { useSessionNavStore } from '@/store/useSessionNavStore'
import { useTeamSection } from '@/components/team/TeamSection'
import { useCoachAsks } from '@/hooks/useCoachAsks'

export function Sidebar() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const profilePrefs = useProfilePrefs(user?.id)
  useShareProfileLook(profilePrefs)
  const clearUser = useUserStore((s) => s.clearUser)
  const activeSession = useSessionStore((s) => s.activeSession)
  const [isRecording, setIsRecording] = useState(false)
  const [appVersion, setAppVersion] = useState('')

  useEffect(() => {
    window.api.getAppVersion?.().then(setAppVersion).catch(() => {})
  }, [])

  // Recording state: pushed on start / stop; the read is only a safety net (scalability lot 1: every 60 s while the
  // window is shown, refreshed on return, instead of every 10 s whatever the window).
  const readCapture = useCallback(() => { window.api.getCaptureStatus().then((s) => setIsRecording(s.isRecording)).catch(() => {}) }, [])
  useEffect(() => {
    const offStarted = window.api.onRecordingStarted(() => setIsRecording(true))
    const offStopped = window.api.onRecordingStopped(() => setIsRecording(false))
    return () => {
      offStarted()
      offStopped()
    }
  }, [])
  useVisiblePolling(readCapture, 60_000)
  const levelInfo = user ? getLevelFromXp(user.xp) : { level: 1, currentXp: 0, nextLevelXp: 100 }
  // The real LoL rank and role (decision 30/11, mock-up 1); level, XP and streak stay in the data, out of the main UI.
  const ownRank = useCachedQuery<{ rank?: string | null } | null>(user ? `sidebar:rank:${user.id}` : null, () => window.api.lookupRiotAccount?.(user!.summonerName, user!.tagLine, user!.region) ?? Promise.resolve(null)).data
  const rankText = ownRank?.rank ? ownRank.rank.toLowerCase().replace(/^./, (c) => c.toUpperCase()).replace(/ (i{1,3}|iv)$/, (m) => m.toUpperCase()) : null
  const [disconnecting, setDisconnecting] = useState(false)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const { toast } = useToast()

  const handleCheckUpdates = async () => {
    if (checkingUpdate) return
    setCheckingUpdate(true)
    try {
      const result = await window.api.checkForUpdates()
      switch (result.status) {
        case 'available':
          toast({
            title: t('update.availableTitle', 'Update available'),
            description: result.latestVersion
              ? t('update.availableVersion', 'Version {{version}} is downloading…', { version: result.latestVersion })
              : t('update.availableDesc', 'The update is downloading in the background.'),
          })
          break
        case 'up-to-date':
          toast({
            title: t('update.upToDate', 'You are up to date!'),
            description: result.currentVersion ? `v${result.currentVersion}` : undefined,
          })
          break
        case 'unknown':
          toast({
            title: t('update.checkBusy', 'Update check in progress'),
            description: t('update.checkBusyDesc', 'Another check is already running. Please wait a moment and retry.'),
          })
          break
        case 'dev-mode':
          toast({
            title: t('update.devMode', 'Auto-update disabled in development'),
            description: t('update.devModeDesc', 'Build and install the packaged app to test updates.'),
          })
          break
        case 'error':
        default:
          toast({
            title: t('update.checkFailed', 'Could not check for updates'),
            description: result.error,
            variant: 'destructive',
          })
      }
    } catch (err) {
      toast({
        title: t('update.checkFailed', 'Could not check for updates'),
        description: err instanceof Error ? err.message : undefined,
        variant: 'destructive',
      })
    } finally {
      setCheckingUpdate(false)
    }
  }

  // Live badges (cheap local COUNTs), refreshed on every navigation and each minute.
  const location = useLocation()
  const [badges, setBadges] = useState<{ toReview: number; mistakes30d: number }>({ toReview: 0, mistakes30d: 0 })
  useEffect(() => {
    let alive = true
    const load = () => window.api.getNavBadges?.().then((b) => { if (alive) setBadges(b) }).catch(() => {})
    load()
    const id = setInterval(load, 60_000)
    return () => { alive = false; clearInterval(id) }
  }, [location.pathname])

  // Revue UX (11/12): Mon plan's badge counts what the staff asks of me (Mon plan › Mon coach), not the session's objectives.
  const coachAsks = useCoachAsks()

  const path = location.pathname
  // 05/12 (user): « Planning » has its own entry (it replaced « Essais », which stays a tab of Management); since 06/12
  // it is its own page, /planning.
  const endedSessionOpen = useSessionNavStore((s) => s.endedSessionOpen)
  // § 18.2: without a group, the team section is one « Équipe » entry (/team: « Rejoins une équipe »).
  const collab = useTeamSection()
  const mySpaceOnly = !!collab.group && collab.group.myRole === 'player' && (collab.group.myStaffRoles ?? []).length === 0
  const noGroup = collab.available && !collab.loading && collab.groups.length === 0
  // Revue UX (11/12): « Replays extérieurs » (desktop) is Revue › Externes; /external and /external-review light « Revue ».
  // 11/12/2026: « Vue DevAdmin » in Compte, for app admins only.
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    if (!window.api.devAdminGroups) return
    let alive = true
    void window.api.accessIsAdmin().then((v) => { if (alive) setIsAdmin(v === true) }).catch(() => {})
    return () => { alive = false }
  }, [user?.id])
  const navGroups: NavGroup[] = [
    {
      id: 'practice',
      items: [
        { to: '/', icon: LayoutDashboard, label: t('nav.dashboard'), active: path === '/', tour: 'dashboard' },
        { to: '/plan', icon: ListTodo, label: t('nav.plan'), badge: coachAsks.total > 0 ? { text: t('nav.coachBadge', { count: coachAsks.total }), tone: 'dim' } : undefined },
        // 10/12/2026 « Fiches matchup »: the player's boards, one per champion and lane.
        ...(typeof (window.api as { matchupsList?: unknown }).matchupsList === 'function' ? [{ to: '/matchups', icon: ScrollText, label: t('nav.matchups'), active: path.startsWith('/matchups') }] : []),
        { to: '/session', icon: Swords, label: t('nav.session'), dot: activeSession ? 'live' : undefined },
        { to: '/record', icon: Film, label: t('nav.record'), tour: 'record', status: isRecording ? 'rec' : user?.autoRecord ? 'auto' : undefined },
      ],
    },
    {
      id: 'analysis',
      items: [
        { to: '/review', icon: FileSearch, label: t('nav.review'), tour: 'review', active: path.startsWith('/review') || path.startsWith('/external'), badge: badges.toReview > 0 ? { text: t('nav.toReviewBadge', { count: badges.toReview }), tone: 'dim' } : undefined },
        { to: '/history', icon: ClipboardList, label: t('nav.history') },
        // "Statistiques" covers the stats page, per-game stats, lane phase and fundamentals progression.
        { to: '/stats', icon: TrendingUp, label: t('nav.statistics'), tour: 'stats', active: (path.startsWith('/stats') && !path.startsWith('/stats/mistakes')) || path.startsWith('/analytics') || path.startsWith('/lane-phase') },
        { to: '/stats/mistakes', icon: AlertTriangle, label: t('nav.mistakeLab') },
      ],
    },
    {
      id: 'team',
      items: noGroup ? [
        { to: '/team', icon: Users, label: t('nav.joinTeam'), active: path === '/team', tour: 'join-team' },
      ] : [
        // One group drives these four pages (the switcher in each header).
        // Team sessions are launched from the Planning and return there.
        // The Team Lobby first (user request, 21/11/2026).
        { to: '/team-space', icon: Shield, label: t('nav.teamSpace'), tour: 'team-space' },
        // Revue UX (11/12): the Planning comes second, the team page opened most (availability, next scrim, due tasks).
        { to: '/planning', icon: CalendarDays, label: t('nav.planning'), tour: 'planning', active: path.startsWith('/planning') || (path.startsWith('/team-session/') && !endedSessionOpen) },
        // A finished session's page lights « Sessions d'équipe »; a scheduled or live one, the Planning (06/12).
        // Revue UX (11/12): a player (no staff role) only has « Mon espace » there, so the entry says so.
        { to: '/management', icon: Briefcase, label: mySpaceOnly ? t('nav.mySpace') : t('nav.management'), active: path.startsWith('/management'), tour: 'management' },
        { to: '/coaching', icon: GraduationCap, label: t('nav.coaching') },
        { to: '/team', icon: Users, label: t('nav.team', { defaultValue: 'Team' }), active: path === '/team' || path.startsWith('/team-lab'), tour: 'team-stats' },
        // § 15: the history of the group's team sessions, under Stats collectives.
        { to: '/team-sessions', icon: HistoryIcon, label: t('nav.teamSessions'), tour: 'team-sessions', active: path.startsWith('/team-sessions') || (path.startsWith('/team-session/') && endedSessionOpen) },
      ],
    },
    {
      id: 'account',
      items: [
        { to: '/profile', icon: UserCircle, label: t('nav.profile') },
        { to: '/settings', icon: Settings, label: t('nav.settings'), tour: 'settings' },
        { to: '/help', icon: HelpCircle, label: t('nav.help'), tour: 'help' },
        ...(isAdmin ? [{ to: '/devadmin', icon: FlaskConical, label: t('nav.devAdmin') }] : []),
      ],
    },
  ]

  const handleDisconnect = async () => {
    setDisconnecting(true)
    try {
      await window.api.disconnectRiot()
      clearUser()
    } catch {
      toast({ title: t('sidebar.disconnectError'), variant: 'destructive' })
      setDisconnecting(false)
    }
  }

  const accountItems = navGroups.find((g) => g.id === 'account')!.items
  const groupsShown = navGroups.filter((g) => g.id !== 'account')
  return (
    <aside className="app-sidebar flex h-screen w-[232px] shrink-0 flex-col border-r border-divider bg-sidebar">
      <div className="app-drag-region flex h-14 items-center gap-2.5 px-5">
        <AscendMark size={24} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <span className="keep-caps block font-logo text-lg font-bold leading-tight text-ink-hi">Ascend</span>
          {appVersion && <span className="block truncate text-xs leading-tight text-ink-low" title={`v${appVersion}`}>v{appVersion}</span>}
        </div>
        <NotificationBell />
        <button
          onClick={handleCheckUpdates}
          disabled={checkingUpdate}
          title={t('update.checkButton', 'Check for updates')}
          aria-label={t('update.checkButton', 'Check for updates')}
          className="app-no-drag rounded-md p-1.5 text-ink-low transition-colors duration-1 hover:bg-sidebar-hover hover:text-ink-hi disabled:text-field"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', checkingUpdate && 'animate-spin')} />
        </button>
      </div>

      {/* Scrolls on its own: on a short window the link list used to push the whole layout past 100vh. */}
      {/* Revue UX (11/12, no scroll anywhere): from 960 px of height down the entries, titles and rules tighten so the
          18 entries fit at 1024×768 too (src/index.css .nav-section-title / .nav-rule). */}
      <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2 pt-2 [@media(max-height:800px)]:py-1" aria-label={t('nav.label')}>
        {/* Four sections from the top: Entraînement, Analyse, Équipe, then Compte (Paramètres, Aide) pinned last.
            A stylised rule with a gem separates them; it glints once when the pointer enters the section below it. */}
        {[...groupsShown, { id: 'account' as const, items: accountItems.filter((i) => i.to !== '/profile') }].map((group, i) => (
          <section key={group.id} className={cn('nav-section', group.id === 'account' && 'mt-auto pt-2 [@media(max-height:800px)]:pt-0')}>
            {i > 0 && <div className="nav-rule" aria-hidden><span className="nav-rule-gem" /></div>}
            <h2 className="nav-section-title keep-caps font-sans">{t(`nav.groups.${group.id}`)}</h2>
            <ul className="space-y-0.5 [@media(max-height:800px)]:space-y-0">
              {group.items.map((item) => (
                <li key={item.to}><SidebarLink item={item} /></li>
              ))}
            </ul>
          </section>
        ))}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-divider px-2 py-3 [@media(max-height:800px)]:space-y-2 [@media(max-height:800px)]:py-2">
        {user && (
          <div className="space-y-2.5 px-3">
            <SyncIndicator />
            <FeedbackButton />
            <div className="flex items-center justify-between">
              <NavLink to="/profile" title={t('nav.profile')} className="group -m-1 flex min-w-0 items-center gap-2.5 rounded-md p-1 hover:bg-sidebar-hover">
                {profilePrefs && <TierAvatar iconId={profilePrefs.iconId} tier={tierForLevel(levelInfo.level)} size={32} />}
                <div className="min-w-0 truncate">
                  <div className="truncate text-sm font-semibold text-ink-hi">{user.displayName || user.summonerName}</div>
                  <div className="truncate text-xs text-ink-low" title={`${user.summonerName}#${user.tagLine}`}>{[rankText, laneLabel(user.mainRole)?.toLowerCase()].filter(Boolean).join(' · ') || `${user.summonerName}#${user.tagLine}`}</div>
                </div>
              </NavLink>
              <div className="ml-2 flex shrink-0 items-center gap-1">
                <button
                  onClick={() => i18n.changeLanguage(i18n.language.startsWith('fr') ? 'en' : 'fr')}
                  className="rounded-sm border border-divider px-1.5 py-0.5 text-xs font-semibold text-ink-low transition-colors duration-1 hover:bg-sidebar-hover hover:text-ink-hi"
                  title="Switch language / Changer la langue"
                >
                  {i18n.language.startsWith('fr') ? 'EN' : 'FR'}
                </button>
                <button
                  onClick={handleDisconnect}
                  disabled={disconnecting}
                  title={t('sidebar.disconnectTitle')}
                  aria-label={t('sidebar.disconnectTitle')}
                  className="rounded p-1 text-ink-low transition-colors duration-1 hover:bg-sidebar-hover hover:text-fatale disabled:text-field"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}

interface NavItem {
  to: string
  icon: typeof LayoutDashboard
  label: string
  /** Overrides NavLink's own matching (sections spanning several routes). */
  active?: boolean
  badge?: { text: string; tone: 'dim' | 'strong' }
  dot?: 'live'
  status?: 'rec' | 'auto'
  /** 10/12: the guided tour's anchor (src/components/Tour), a stable `data-tour` attribute with no style of its own. */
  tour?: string
}
interface NavGroup { id: 'practice' | 'analysis' | 'team' | 'account'; items: NavItem[] }

/** One entry: text only, the active page is the only accent (accent text on `raised`), badges are plain text (V6). */
function SidebarLink({ item }: { item: NavItem }) {
  const { t } = useTranslation()
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      data-tour={item.tour}
      className={({ isActive }) => {
        const on = item.active ?? isActive
        return cn(
          'relative flex h-9 items-center gap-3 rounded-md px-3 text-sm [@media(min-height:801px)_and_(max-height:960px)]:h-8 [@media(max-height:800px)]:h-[26px] [@media(max-height:800px)]:text-[13px] transition-colors duration-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
          // 10/12 final check (« Coque »: gold text on an opaque gold-brown block on Obsidian): the active tint is
          // the palette's active colour thinned into the sidebar's ground on dark palettes, so its text keeps a strong
          // contrast; light palettes keep their tint (thinned, it would match the hover grey).
          on ? 'bg-[light-dark(var(--sidebar-active),color-mix(in_srgb,var(--sidebar-active)_45%,var(--sidebar-bg)))] font-semibold text-sidebar-active-text before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-brand' : 'font-medium text-ink hover:bg-sidebar-hover hover:text-ink-hi',
        )
      }}
    >
      <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.dot === 'live' && <span className="h-2 w-2 rounded-full bg-win" aria-label={t('nav.sessionLive')} />}
      {item.status === 'rec' && <span className="rec-pulse text-xs font-semibold text-fatale">REC</span>}
      {item.status === 'auto' && <span className="text-xs font-medium text-win" title={t('nav.autoRecordTitle')}>{t('nav.auto')}</span>}
      {item.badge && <span className="text-xs tabular-nums text-link">{item.badge.text}</span>}
    </NavLink>
  )
}
