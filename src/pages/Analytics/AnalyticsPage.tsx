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
import { StatsSections, isStatsSection, type StatsSection } from '@/pages/DetailedStats/StatsSections'
import { Skeleton, SkeletonKpiTiles } from '@/components/ui/data-state'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { ANALYTICS_KEY, BADGES_KEY } from '@/lib/pageQueries'
import { ProgressionTabs } from './ProgressionTabs'

const LS_TAB_KEY = 'analytics_tab'
const LS_SECTION_KEY = 'analytics_section'

export function AnalyticsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const user = useUserStore((s) => s.user)
  const progressData = useGameStore((s) => s.progressData)
  const kpiTimeline = useGameStore((s) => s.kpiTimeline)
  const loadStats = useGameStore((s) => s.loadStats)
  const loadProgressData = useGameStore((s) => s.loadProgressData)
  const loadKpiTimeline = useGameStore((s) => s.loadKpiTimeline)
  const loadGameHistory = useGameStore((s) => s.loadGameHistory)

  const [params, setParams] = useSearchParams()
  // F-2: three tabs (Analyse, Progression, Succès). The former « detailed », « history » and « stats » land on them.
  // Lot 16 rév. 2: Analyse has 7 section tabs; the URL carries the section itself (?tab=semaine … ?tab=moyennes), and
  // ?tab=analysis opens the last section seen.
  const TAB_ALIAS: Record<string, string> = { detailed: 'analysis', stats: 'analysis', history: 'progress' }
  const readSection = (): StatsSection => { try { const v = localStorage.getItem(LS_SECTION_KEY); return isStatsSection(v) ? v : 'semaine' } catch { return 'semaine' } }
  const [section, setSectionRaw] = useState<StatsSection>(() => { const raw = params.get('tab'); return isStatsSection(raw) ? raw : readSection() })
  const outerOf = (raw: string) => (isStatsSection(raw) ? 'analysis' : TAB_ALIAS[raw] ?? raw)
  const [activeTab, setActiveTabRaw] = useState<string>(() => outerOf(params.get('tab') ?? localStorage.getItem(LS_TAB_KEY) ?? 'analysis'))
  useEffect(() => {
    const tab = params.get('tab')
    if (!tab) return
    setActiveTabRaw(outerOf(tab))
    if (isStatsSection(tab)) setSectionRaw(tab)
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
        </div>

        <TabsContent value="analysis" className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex">
          {/* Lot 16 rév. 2: 7 section tabs, each on one screen (the Lot 14 blocks from the dashboard included). */}
          {activeTab === 'analysis' && <StatsSections section={section} onSection={setSection} />}
        </TabsContent>

        <TabsContent value="progress" className="mt-0">
          {/* Layout audit 02/12: 3 tabs (Comparer deux bilans · Où j'en suis · Compétences), each on one screen. */}
          {activeTab === 'progress' && <ProgressionTabs progressData={progressData} kpiPoints={kpiPoints} latestDate={latestBilanDate} />}
        </TabsContent>

        <TabsContent value="badges" className="space-y-4">
          <Card>
            <CardHeader><CardTitle>{t('analytics.achievementsTitle')}</CardTitle></CardHeader>
            <CardContent className="space-y-4"><BadgeDisplay unlockedBadgeIds={userBadges} /></CardContent>
          </Card>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">{t('analytics.xp')}</CardTitle></CardHeader>
              <CardContent><XPBar totalXp={user.xp} /></CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">{t('analytics.streak')}</CardTitle></CardHeader>
              <CardContent><StreakCounter days={user.streakDays} /></CardContent>
            </Card>
          </div>
        </TabsContent>

      </Tabs>
    </div>
  )
}
