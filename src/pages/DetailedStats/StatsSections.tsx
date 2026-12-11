import { useState, type ReactNode } from 'react'
import { Loader2, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ChampName } from '@/components/ChampName'
import { DataTable, Th, Tr, Td } from '@/components/ui/data-table'
import { EmptyState } from '@/components/ui/data-state'
import { WeeklyCodex } from '@/components/MicroReview/WeeklyCodex'
import { CoachingPatternCard } from '@/components/Coaching/CoachingPatternCard'
import { AssistantBestWorst, AssistantDrivers, AssistantInsightList, AssistantWeeklySummary, useAssistantReport } from '@/components/Assistant/AssistantCard'
import { assistantIntroKey } from '@/components/Assistant/types'
import { useProgress } from '@/hooks/useProgress'
import { useUserStore } from '@/store/useUserStore'
import { championPool, MIN_SAMPLE, type InsightGame } from '@/lib/statsInsights'
import type { ProgressData, ProgressQueue } from '@/lib/playerProgressCore'
import { wrText } from '@/lib/winrate'
import { cn } from '@/lib/utils'
import { laneLabel } from '@/lib/laneLabel'
import { ROLES } from '@/lib/statsNightCore'
import { FramedTabs } from '@/components/ui/framed-tabs'
import { Segmented } from '@/components/analyst/shared'
import { ProgressBlock, ProfileFootprint } from '@/pages/Analytics/AnalyseFromDashboard'
import { DaypartBlock, DurationBlock, IndicatorTable, InsightFilters, InsightsLoading, LeadPanel, TiltBlock, dec, enoughGames, useInsightGames } from './StatsInsightsTab'
import { EngineView, ObjectivesView, PoolView, RolesView, SittingView, SynergyView, TimeView, useEngineFigures, useStatsNight } from './StatsSeason'
import { StatsTimelineFigures } from './StatsTimelineFigures'
import { TempoSection } from './StatsTempo'
import { AveragesTab, useAutoSnapshot } from './StatsLandingPage'
import { StatsRecentGames } from './StatsRecentGames'
import './StatsSections.css'

/**
 * The section tabs of Statistiques › Analyse, in reading order. DECISIONS 11/12 « Statistiques »: 8 → 6, « Tes leviers »
 * merged into « Ce qui te fait gagner » and « Profil » into « Habitudes et matchs ».
 */
export const STATS_SECTIONS = ['semaine', 'gagner', 'champions', 'habitudes', 'tempo', 'moyennes'] as const
export type StatsSection = (typeof STATS_SECTIONS)[number]
export const isStatsSection = (v: string | null | undefined): v is StatsSection => !!v && (STATS_SECTIONS as readonly string[]).includes(v)
/** The former section ids (links, stored tab) and the section that now holds them. */
export const STATS_SECTION_ALIAS: Readonly<Record<string, StatsSection>> = { leviers: 'gagner', profil: 'habitudes' }
/** A section id, a former one mapped to its merged section, or null. */
export const toStatsSection = (v: string | null | undefined): StatsSection | null =>
  isStatsSection(v) ? v : v && Object.hasOwn(STATS_SECTION_ALIAS, v) ? STATS_SECTION_ALIAS[v] : null

/** The tabs whose content the queue / patch filters change (they sit on the right of the tab bar there). */
const FILTERED: ReadonlySet<StatsSection> = new Set<StatsSection>(['gagner', 'champions', 'habitudes'])

/**
 * Statistiques › Analyse, Lot 16 rév. 2: the former long page (≈ 25 stacked blocks) as 7 tabs that each fit one screen
 * at 1440 × 900 and 1024 × 900. A sticky framed tab bar; the tab lives in the URL (?tab=<section>, AnalyticsPage). Every
 * figure of revision 1 stays; the donut, the 6-total row and the progression curve left as blocks (their numbers are
 * on the « Moyennes » header line and in Statistiques › Progression).
 */
export function StatsSections({ section, onSection }: { section: StatsSection; onSection: (s: StatsSection) => void }) {
  const { t } = useTranslation()
  const [queue, setQueue] = useState<ProgressQueue>('both')
  const [patch, setPatch] = useState<string | null>(null)
  const progressQ = useProgress({ queue, patch })
  const progress = progressQ.data ?? null
  const autoSnapMsg = useAutoSnapshot()

  return (
    <div className="st-v flex min-h-0 flex-1 flex-col">
      <div className="st-tabs sticky top-0 z-20 -mx-1 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule px-1 pb-2.5 pt-1">
        {/* DECISIONS 10/12 « Onglets » (audit beta.2 I6): the shared framed tab bar, no more pills; under 1280 px the
            options tighten so the 6 tabs stay on one line at 1024. */}
        <FramedTabs label={t('statsSections.label')} value={section} onChange={onSection} wrap itemClassName="max-xl:px-2 max-xl:text-[12px]"
          items={STATS_SECTIONS.map((s) => ({ id: s, label: t(`statsSections.tab.${s}`), domId: `st-tab-${s}`, controls: 'st-panel' }))} />
        {FILTERED.has(section) && (progress || progressQ.data === null) && (
          <div className="ml-auto"><InsightFilters queue={queue} patch={patch} onQueue={setQueue} onPatch={setPatch} progress={progress} /></div>
        )}
      </div>
      {autoSnapMsg && <p className="mt-2 flex items-center gap-2 text-xs text-ink-low"><TrendingUp className="h-3.5 w-3.5" aria-hidden />{autoSnapMsg}</p>}

      {/* 03/12 (the page never scrolls): the section scrolls in its panel; relative keeps absolute descendants inside. */}
      <div id="st-panel" role="tabpanel" aria-labelledby={`st-tab-${section}`} className="relative min-h-0 flex-1 overflow-y-auto pt-3">
        {section === 'semaine' && <WeekSection />}
        {section === 'gagner' && <WinSection progress={progress} />}
        {section === 'champions' && <ChampionsSection queue={queue} patch={patch} />}
        {section === 'habitudes' && <HabitsSection queue={queue} patch={patch} />}
        {section === 'tempo' && <TempoSection />}
        {section === 'moyennes' && <div className="flex min-h-full flex-col gap-3"><AveragesTab /><StatsRecentGames /></div>}
      </div>
    </div>
  )
}

function Panel({ title, hint, className, children, label }: { title?: ReactNode; hint?: ReactNode; className?: string; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className={cn('st-panel min-w-0 px-4 py-3', className)}>
      {title && (
        <div className="mb-2 flex flex-wrap items-baseline gap-x-2.5">
          <h2 className="st-title">{title}</h2>
          {hint && <span className="text-xs text-ink-low">{hint}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

/** The insight games, with the loading and « not enough games » states every insight tab shares. */
function WithGames({ children }: { children: (games: InsightGame[]) => ReactNode }) {
  const { t } = useTranslation()
  const games = useInsightGames()
  if (games === null) return <InsightsLoading />
  if (!enoughGames(games)) return <EmptyState title={t('statsInsights.notEnough')} />
  return <>{children(games)}</>
}

/* ─── 1. Ta semaine ─── */

function WeekSection() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const a = useAssistantReport('weekly')
  return (
    // Audit v2 (07/12, no empty frame): the two columns as tall as their content (stretched to the taller), the latest
    // games under them take the height left.
    <div className="flex min-h-full flex-col gap-3">
    <div className="grid items-stretch gap-3 md:grid-cols-12">
      <Panel className="space-y-2.5 md:col-span-7 xl:col-span-8" label={t('assistant.title.weekly')}>
        {!a.loaded ? <p className="flex items-center gap-2 text-sm text-ink-low"><Loader2 className="h-4 w-4 animate-spin" />{t('statsInsights.loading')}</p>
          : !a.report ? <p className="text-sm text-ink-low">{t('assistant.empty.weekly')}</p>
            : (
              <>
                <AssistantWeeklySummary a={a} className="st-verdict !text-ink-hi max-xl:!text-[19px] max-xl:!leading-snug [&>span]:font-sans [&>span]:text-sm [&>span]:font-normal" />
                <p className="text-xs text-ink-low max-xl:hidden">{t(assistantIntroKey(a.report.intro.key), a.report.intro.params)}</p>
                <AssistantInsightList a={a} />
              </>
            )}
      </Panel>
      {/* 03/12: 7 / 5 under 1280 px (the right column wraps less; no page scroll at 1024 × 768). */}
      <div className="flex flex-col gap-2 md:col-span-5 xl:col-span-4 xl:gap-3">
        <Panel title={t('statsSections.week.priority')}><WeeklyCodex role={user?.mainRole} /></Panel>
        <ProgressPanel />
        {/* Under 1280 px the card's 24 px padding becomes 16 (no page scroll at 1024 × 768). */}
        <div className="flex flex-1 flex-col empty:hidden max-xl:[&_.p-6]:p-4 max-xl:[&_.pt-0]:pt-0 [&>*]:flex-1"><CoachingPatternCard /></div>
      </div>
    </div>
    <StatsRecentGames />
    </div>
  )
}

/** « Progrès sur ton objectif » in its panel, or nothing when there is no progress to show. */
function ProgressPanel() {
  const { t } = useTranslation()
  return (
    <div className="st-panel px-4 py-3 [&:not(:has(section))]:hidden">
      <ProgressBlock title={<h2 className="st-title mb-1">{t('dashboard.progress.title')}</h2>} />
    </div>
  )
}

/* ─── 2. Ce qui te fait gagner (with the former « Tes leviers », DECISIONS 11/12) ─── */

function WinSection({ progress }: { progress: ProgressData | null }) {
  const { t } = useTranslation()
  const a = useAssistantReport('weekly')
  const none = <p className="text-sm text-ink-low">{t('statsSections.levers.none')}</p>
  return (
    <WithGames>
      {(games) => (
        // 11/12: one grid. From 1280 px: the lead verdict over the indicators on the left; what counts for you, your
        // best vs worst games and the duration split on the right (the two columns end level); the tilt and
        // time-of-day splits side by side under both. Between 768 and 1280 px: lead, indicators and duration full width,
        // the two assistant panels and the tilt | time-of-day pair side by side. No latest games here.
        <div className="grid items-stretch gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Panel className="md:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-start-1"><LeadPanel progress={progress} games={games} /></Panel>
          <Panel className="md:col-span-2 xl:col-span-1 xl:col-start-1 xl:row-span-2 xl:row-start-2"><IndicatorTable progress={progress} games={games} /></Panel>
          <Panel className="xl:col-start-2 xl:row-start-1" title={t('assistant.drivers.title')}>{a.report?.drivers?.drivers.length ? <AssistantDrivers a={a} withTitle={false} /> : a.loaded ? none : null}</Panel>
          <Panel className="xl:col-start-2 xl:row-start-2" title={t('assistant.bestWorst.title')}>{a.report?.bestWorst?.indicators.length ? <AssistantBestWorst a={a} withTitle={false} /> : a.loaded ? none : null}</Panel>
          <Panel className="md:col-span-2 xl:col-span-1 xl:col-start-2 xl:row-start-3"><DurationBlock progress={progress} games={games} /></Panel>
          <Panel className="grid content-start gap-x-8 gap-y-4 md:col-span-2 md:grid-cols-2">
            <TiltBlock progress={progress} games={games} />
            <DaypartBlock games={games} />
          </Panel>
        </div>
      )}
    </WithGames>
  )
}

/* ─── 3. Champions ─── */

type RoleFilter = 'all' | (typeof ROLES)[number]

function ChampionsSection({ queue, patch }: { queue: ProgressQueue; patch: string | null }) {
  const { t } = useTranslation()
  const { night, names, hasGroup } = useStatsNight(queue, patch)
  // DECISIONS 11/12: a role filter on the pool (the « Par rôle » table and the duo stay on every role).
  const [role, setRole] = useState<RoleFilter>('all')
  const rolePool = useStatsNight(queue, patch, role === 'all' ? null : role).night
  const poolNight = role === 'all' ? night : rolePool
  const roleFilter = (
    <Segmented label={t('statsSections.champions.role')} value={role} onChange={setRole}
      options={[{ id: 'all' as RoleFilter, label: t('statsSections.champions.allRoles') }, ...ROLES.map((r) => ({ id: r as RoleFilter, label: laneLabel(r) ?? r }))]} />
  )
  return (
    <WithGames>
      {(games) => {
        const pool = championPool(games)
        const deaths = new Map(pool.map((r) => [r.champion, r.avgDeaths]))
        return (
          // Audit v2 (07/12): rows of balanced panels (the pool; roles | duo). 11/12: no latest games here.
          <div className="flex flex-col gap-3">
            <Panel>
              {night === undefined ? <InsightsLoading />
                : night ? <PoolView night={poolNight ?? null} deaths={deaths} action={roleFilter}
                  emptyText={poolNight === undefined ? t('statsInsights.loading') : t('statsSections.champions.noRoleGames')} />
                  : <InsightPool games={games} />}
            </Panel>
            {/* Contre-audit N6 (10/12): side by side only from 1280 px; at 1024 the two tables stack (they no longer overflow). */}
            <div className="grid items-stretch gap-3 xl:grid-cols-2 xl:[&>p]:col-span-2">
              {night && night.roles.length > 0 && <Panel><RolesView night={night} /></Panel>}
              {night && hasGroup && (night.duo.length > 0 || night.teamPairs.length > 0)
                ? <Panel><SynergyView night={night} names={names} hasGroup={hasGroup} /></Panel>
                : night && <Panel title={t('statsSeason.synergy.title')}><p className="text-sm text-ink-low">{t(hasGroup ? 'statsSections.champions.noDuo' : 'statsSections.champions.noGroup')}</p></Panel>}
              {night && <p className="-mt-1.5 px-1 text-xs text-ink-low">{t('statsSeason.basis', { count: night.games })}</p>}
            </div>
          </div>
        )
      }}
    </WithGames>
  )
}

/** The pool from the 50 latest games, where the season read (Stats nuit) does not exist (web build). */
function InsightPool({ games }: { games: InsightGame[] }) {
  const { t } = useTranslation()
  const pool = championPool(games)
  return (
    <section aria-label={t('statsInsights.pool.title')}>
      <h2 className="t-section mb-2">{t('statsInsights.pool.title')}</h2>
      <DataTable>
        <thead><tr>
          <Th>{t('statsInsights.pool.champion')}</Th>
          <Th align="right">{t('statsInsights.pool.games')}</Th>
          <Th align="right">{t('statsInsights.pool.winrate')}</Th>
          <Th align="right">KDA</Th>
          <Th align="right">CS/min</Th>
          <Th align="right">{t('statsInsights.pool.deaths')}</Th>
        </tr></thead>
        <tbody>
          {pool.slice(0, 12).map((r) => (
            <Tr key={r.champion} className={cn(r.games < MIN_SAMPLE && 'opacity-60')}>
              <Td strong><ChampName id={r.champion} inline /></Td>
              <Td numeric>{r.games}</Td>
              <Td numeric className={wrText(r.winrate, r.games, r.games < MIN_SAMPLE)}>{r.winrate}&nbsp;%</Td>
              <Td numeric strong>{dec(r.kda, 2)}</Td>
              <Td numeric>{dec(r.csPerMin)}</Td>
              <Td numeric>{dec(r.avgDeaths)}</Td>
            </Tr>
          ))}
        </tbody>
      </DataTable>
      <p className="mt-2 text-xs text-ink-low">{t('statsInsights.v2.smallSample', { min: MIN_SAMPLE })}</p>
    </section>
  )
}

/* ─── 4. Habitudes et matchs (with the former « Profil », DECISIONS 11/12) ─── */

function HabitsSection({ queue, patch }: { queue: ProgressQueue; patch: string | null }) {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const { night } = useStatsNight(queue, patch)
  const figures = useEngineFigures(queue)
  return (
    <div className="flex flex-col gap-3">
      {/* 11/12: the Empreinte at a smaller size (its axes, categories and placement unchanged) beside the engine figures. */}
      <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
        {/* The radar takes the height the engine figures leave it, from its minimum (190 px, 240 from 1280 px). */}
        <Panel title={t('dashboard.v3.print.title')} className="flex flex-col"><div className="flex flex-1 flex-col"><ProfileFootprint role={user?.mainRole ?? null} /></div></Panel>
        <Panel>
          {figures === undefined ? <p className="flex items-center gap-2 text-sm text-ink-low"><Loader2 className="h-4 w-4 animate-spin" />{t('statsInsights.loading')}</p>
            : figures ? <EngineView figures={figures} />
              : <p className="text-sm text-ink-low">{t('statsSections.profile.noEngine')}</p>}
        </Panel>
      </div>
      {night === undefined ? <InsightsLoading />
        : night ? (
          <div className="grid items-stretch gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
            <Panel className="[&:not(:has(section))]:hidden"><TimeView night={night} /></Panel>
            <Panel className="[&:not(:has(section))]:hidden"><SittingView night={night} /></Panel>
            <Panel className="[&:not(:has(section))]:hidden"><ObjectivesView night={night} /></Panel>
          </div>
        ) : <p className="text-sm text-ink-low">{t('statsSections.habits.none')}</p>}
      <StatsTimelineFigures />
    </div>
  )
}
