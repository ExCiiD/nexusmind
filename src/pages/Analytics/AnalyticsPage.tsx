import { useEffect, useState, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { useGameStore } from '@/store/useGameStore'
import { useUserStore } from '@/store/useUserStore'
import { BadgeDisplay } from '@/components/Gamification/BadgeDisplay'
import { XPBar } from '@/components/Gamification/XPBar'
import { StreakCounter } from '@/components/Gamification/StreakCounter'
import { ClipboardList } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { StatsSections, toStatsSection, type StatsSection } from '@/pages/DetailedStats/StatsSections'
import { Skeleton, SkeletonKpiTiles } from '@/components/ui/data-state'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { ANALYTICS_KEY, BADGES_KEY } from '@/lib/pageQueries'
import { ProgressionTabs } from './ProgressionTabs'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildPersonalSource } from '@/lib/statsExport/sources/personal'
import { championDisplayName } from '@/lib/championDisplay'
import { roleWord } from '@/lib/statsExport/fmt'
import { useInsightGames } from '@/pages/DetailedStats/StatsInsightsTab'

const LS_TAB_KEY = 'analytics_tab'
const LS_SECTION_KEY = 'analytics_section'

export function AnalyticsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const user = useUserStore((s) => s.user)
  // Export des stats (12/12): the player's own history, the one the Analyse sections read (nobody else's).
  const insightGames = useInsightGames()
  const exportSource = useMemo(() => (insightGames && insightGames.length
    ? buildPersonalSource({ games: insightGames, name: user?.summonerName || user?.displayName || '', role: user?.mainRole ? roleWord(user.mainRole) : null, champName: championDisplayName }, t, exportLang(i18n.language))
    : null), [insightGames, user?.summonerName, user?.displayName, user?.mainRole, t, i18n.language])
  const progressData = useGameStore((s) => s.progressData)
  const kpiTimeline = useGameStore((s) => s.kpiTimeline)
  const loadStats = useGameStore((s) => s.loadStats)
  const loadProgressData = useGameStore((s) => s.loadProgressData)
  const loadKpiTimeline = useGameStore((s) => s.loadKpiTimeline)
  const loadGameHistory = useGameStore((s) => s.loadGameHistory)

  const [params, setParams] = useSearchParams()
  // F-2: three tabs (Analyse, Progression, Succès). The former « detailed », « history » and « stats » land on them.
  // Lot 16 rév. 2: Analyse has section tabs (6 since DECISIONS 11/12); the URL carries the section itself (?tab=semaine …
  // ?tab=moyennes), and ?tab=analysis opens the last section seen. The merged ids (?tab=leviers, ?tab=profil) open the
  // section that holds them and the URL is rewritten to it.
  const TAB_ALIAS: Record<string, string> = { detailed: 'analysis', stats: 'analysis', history: 'progress' }
  const readSection = (): StatsSection => { try { const v = localStorage.getItem(LS_SECTION_KEY); return toStatsSection(v) ?? 'semaine' } catch { return 'semaine' } }
  const [section, setSectionRaw] = useState<StatsSection>(() => toStatsSection(params.get('tab')) ?? readSection())
  // Audit v2 (07/12): an unknown ?tab= (or a stale stored tab) falls back to Analyse instead of an empty page.
  const OUTER_TABS = ['analysis', 'progress', 'badges']
  const outerOf = (raw: string) => { const v = toStatsSection(raw) ? 'analysis' : TAB_ALIAS[raw] ?? raw; return OUTER_TABS.includes(v) ? v : 'analysis' }
  const [activeTab, setActiveTabRaw] = useState<string>(() => outerOf(params.get('tab') ?? localStorage.getItem(LS_TAB_KEY) ?? 'analysis'))
  useEffect(() => {
    const tab = params.get('tab')
    if (!tab) return
    setActiveTabRaw(outerOf(tab))
    const s = toStatsSection(tab)
    if (s) setSectionRaw(s)
    if (s && s !== tab) setParams({ tab: s }, { replace: true })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps
  const setActiveTab = (tab: string) => {
    setActiveTabRaw(tab)
    localStorage.setItem(LS_TAB_KEY, tab)
    setParams({ tab: tab === 'analysis' ? section : tab }, { replace: true })
  }
  const setSection = (s: StatsSection) => {
    setSectionRaw(s)
    try { localStorage.setItem(LS_SECTION_KEY, s) } catch { /* the URL keeps it */ }
    setParams({ tab: s }, { replace: true })
  }

  // Perf gain 3: the tabs' data lives in the game store; the cache entry only says when it was last loaded, so
  // coming back within 30 s costs nothing, and a game's end (GameEndNav invalidates `games:`) reloads it.
  const loaded = useCachedQuery(ANALYTICS_KEY, async () => {
    await Promise.all([loadStats(), loadProgressData(), loadKpiTimeline(), loadGameHistory(20)])
    return true
  })
  const dataLoaded = loaded.data !== undefined || !!loaded.error
  const badges = useCachedQuery(BADGES_KEY, () => window.api.getBadges())
  const userBadges: string[] = badges.data ?? []

  // KPI timeline mapped to the same shape as progressData points
  const kpiPoints = useMemo(
    () => kpiTimeline.map((p) => ({ date: p.date, fundamentalId: p.objectiveId, score: p.avgScore })),
    [kpiTimeline],
  )

  if (!user) return null

  if (!dataLoaded) {
    return (
      <div className="space-y-4 py-2">
        <SkeletonKpiTiles />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  // No assessment yet: the fundamentals tabs have no data, but the detailed
  // game stats (Riot data) don't need one — show those, plus an invitation.
  if (progressData.length === 0) {
    return (
      <div className="space-y-3 animate-fade-in">
        <h1 className="st-h1" title={t('analytics.subtitle')}>{t('analytics.title')}</h1>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hextech-gold/30 bg-hextech-gold/[0.06] px-4 py-3">
          <div className="flex items-start gap-3">
            <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-hextech-gold" />
            <div>
              <p className="text-sm font-semibold text-hextech-text-bright">{t('analytics.gate.title')}</p>
              <p className="text-xs text-hextech-text">{t('analytics.gate.desc')}</p>
            </div>
          </div>
          <Button size="sm" onClick={() => navigate('/assessment')} className="gap-2">
            <ClipboardList className="h-4 w-4" />{t('analytics.gate.cta')}
          </Button>
        </div>
        <StatsSections section={section} onSection={setSection} />
      </div>
    )
  }

  const latestBilanDate = [...new Set(progressData.map((d) => d.date))].sort().pop() ?? null

  return (
    // 03/12 (the page never scrolls): the analysis sections scroll in their panel under the tabs.
    <div className="flex h-full min-h-0 flex-col animate-fade-in">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex min-h-0 flex-1 flex-col">
        {/* Lot 16 rév. 2: the header on one line, the title and the three tabs (the subtitle is the title's tooltip). */}
        <div className="flex flex-wrap items-center gap-x-7 gap-y-2 pb-2">
          <h1 className="st-h1" title={t('analytics.subtitle')}>{t('analytics.title')}</h1>
          <TabsList>
            <TabsTrigger value="analysis">{t('analytics.tabs.analysis')}</TabsTrigger>
            <TabsTrigger value="progress">{t('analytics.tabs.progress')}</TabsTrigger>
            <TabsTrigger value="badges">{t('analytics.tabs.achievements')}</TabsTrigger>
          </TabsList>
          {/* Export des stats: the last button at the right end of the tab row, as on every stats page. */}
          <ExportMenu source={exportSource} className="ml-auto" />
        </div>

        <TabsContent value="analysis" className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex">
          {/* Lot 16 rév. 2: 7 section tabs, each on one screen (the Lot 14 blocks from the dashboard included). */}
          {activeTab === 'analysis' && <StatsSections section={section} onSection={setSection} />}
        </TabsContent>

        <TabsContent value="progress" className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex">
          {/* Layout audit 02/12: 3 tabs (Comparer deux bilans · Où j'en suis · Compétences), each on one screen. */}
          {activeTab === 'progress' && <ProgressionTabs progressData={progressData} kpiPoints={kpiPoints} latestDate={latestBilanDate} />}
        </TabsContent>

        {/* Audit v2 (07/12, no empty frame): experience and streak on one row sized to their content, the medallion wall
            (each medallion with what it rewards) takes the height left; no orphan medallion. */}
        <TabsContent value="badges" className="mt-0 min-h-0 flex-1 flex-col gap-4 overflow-y-auto data-[state=active]:flex">
          <div className="grid shrink-0 gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-base">{t('analytics.xp')}</CardTitle></CardHeader>
              <CardContent className="p-4 pt-0"><XPBar totalXp={user.xp} /></CardContent>
            </Card>
            <Card>
              <CardHeader className="p-4 pb-2"><CardTitle className="text-base">{t('analytics.streak')}</CardTitle></CardHeader>
              <CardContent className="p-4 pt-0"><StreakCounter days={user.streakDays} /></CardContent>
            </Card>
          </div>
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardHeader className="shrink-0 p-4 pb-2"><CardTitle>{t('analytics.achievementsTitle')}</CardTitle></CardHeader>
            <CardContent className="min-h-0 flex-1 p-4 pt-0"><BadgeDisplay unlockedBadgeIds={userBadges} fill /></CardContent>
          </Card>
        </TabsContent>

      </Tabs>
    </div>
  )
}
