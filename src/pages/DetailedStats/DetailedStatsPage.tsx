import { useState } from 'react'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildMatchSource } from '@/lib/statsExport/sources/screens'
import { championDisplayName } from '@/lib/championDisplay'
import { useUserStore } from '@/store/useUserStore'
import { GameIcon, GameIconLabel } from '@/components/GameIcon'
import { ChampName } from '@/components/ChampName'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslation } from 'react-i18next'
import { cn, formatKDA, formatGameTime } from '@/lib/utils'
import { outcomeLong, outcomeOf, outcomeTitle } from '@/lib/gameOutcomeView'
import type { DetailedGameStats } from '@/lib/ipc'
import {
  ArrowLeft, Loader2, Eye, Zap, TrendingUp, TrendingDown, Minus, HelpCircle, User, GitCompare,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from '@/components/ui/tooltip'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { matchDetailKey } from '@/lib/pageQueries'
import { nf, fmtDate, appLocale } from '@/lib/format'
import { PartialBadge, PartialNote } from '@/components/ui/partial-badge'

type StatsTab = 'laning' | 'combat' | 'vision'

export function DetailedStatsPage() {
  const { t, i18n } = useTranslation()
  const user = useUserStore((st) => st.user)
  const { matchId } = useParams<{ matchId: string }>()
  const navigate = useNavigate()
  const [compareOpponent, setCompareOpponent] = useState(false)
  const [params, setParams] = useSearchParams()
  const tab: StatsTab = params.get('tab') === 'combat' || params.get('tab') === 'vision' ? (params.get('tab') as StatsTab) : 'laning'
  const setTab = (v: StatsTab) => setParams((p) => { const n = new URLSearchParams(p); if (v === 'laning') n.delete('tab'); else n.set('tab', v); return n }, { replace: true })
  // Perf gain 3: a match already opened shows at once (its stats never change).
  const query = useCachedQuery<DetailedGameStats | null>(matchId ? matchDetailKey(matchId) : null, () => window.api.getDetailedStats(matchId!), { staleMs: 10 * 60_000 })
  const stats = query.data ?? null
  const loading = query.loading
  const error = query.error ? ((query.error as Error).message ?? 'Failed to fetch stats') : null

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24 gap-3 text-hextech-text-dim animate-fade-in">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t('detailedStats.loading')}
      </div>
    )
  }

  if (error || !stats) {
    return (
      <div className="space-y-4 animate-fade-in">
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('detailedStats.back')}
        </Button>
        <Card>
          <CardContent className="py-16 text-center text-[#E24C3A]">
            {error ?? t('detailedStats.noData')}
          </CardContent>
        </Card>
      </div>
    )
  }

  const m = stats.meta
  // 11/12: a remake (under 5 min) is neither a victory nor a defeat (gameResult.ts).
  const outcome = outcomeOf(m)
  const hasOpponent = stats.opponent !== null
  const tabs: Array<{ id: StatsTab; label: string }> = [
    { id: 'laning', label: t('detailedStats.tabs.laning') },
    { id: 'combat', label: t('detailedStats.tabs.combat') },
    { id: 'vision', label: t('detailedStats.tabs.vision') },
  ]

  // 03/12 (no page scroll at 1024 / 1440 / 1920): one line of header, then three tabs of two cards side by side.
  return (
    <div className="space-y-3 animate-fade-in">
      <div className={cn(
        'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-3 py-2',
        outcome === 'win' ? 'border-hextech-green/30 bg-hextech-green/5' : outcome === 'loss' ? 'border-[#E24C3A]/30 bg-[#E24C3A]/5' : 'border-rule bg-raised/40',
      )}>
        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => navigate(-1)}>
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          {t('detailedStats.back')}
        </Button>
        <Badge variant={outcome === 'win' ? 'success' : outcome === 'loss' ? 'destructive' : 'outline'} className="px-3 py-1 text-sm" title={outcomeTitle(t, outcome)}>
          {outcome === 'win' ? t('detailedStats.victory') : outcome === 'loss' ? t('detailedStats.defeat') : outcomeLong(t, outcome)}
        </Badge>
        <span className="text-lg font-bold text-hextech-text-bright"><ChampName id={m.champion} size={28} /></span>
        {m.opponentChampion && (
          <span className="text-sm text-hextech-text-dim">{t('history.matchup', { champion: m.opponentChampion })}</span>
        )}
        <span className="text-sm text-hextech-text-dim">{m.role}</span>
        {m.partialReplay && <PartialBadge />}
        {m.accountName && (
          <Badge variant="outline" className="gap-1 border-hextech-border-dim text-[10px] text-hextech-text-dim">
            <User className="h-2.5 w-2.5" />
            {m.accountName}
          </Badge>
        )}
        <div className="ml-auto flex items-center gap-4 text-sm text-hextech-text">
          <span className="flex items-center gap-1">
            <GameIcon kind="kills" size={16} label="KDA" />
            {formatKDA(m.kills, m.deaths, m.assists)}
          </span>
          <span>{m.cs} CS</span>
          <span>{formatGameTime(m.duration)}</span>
          <span className="text-hextech-text-dim">
            {fmtDate(m.gameEndAt, { day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        </div>
      </div>

      {m.partialReplay && <PartialNote />}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-hextech-border-dim">
        <div role="tablist" aria-label={t('detailedStats.tabs.label')} className="flex gap-1">
          {tabs.map((x) => (
            <button key={x.id} type="button" role="tab" id={`stats-tab-${x.id}`} aria-selected={tab === x.id} aria-controls="stats-tabpanel" onClick={() => setTab(x.id)}
              className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
                tab === x.id ? 'border-hextech-gold text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
              {x.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 pb-1">
          <DiffLegendBanner compareActive={compareOpponent} opponentChampion={m.opponentChampion} />
          {hasOpponent && (
            <Button
              variant={compareOpponent ? 'default' : 'outline'}
              size="sm"
              className={cn(
                'h-8 gap-2 transition-colors',
                compareOpponent
                  ? 'bg-hextech-gold/20 border-hextech-gold/50 text-hextech-gold hover:bg-hextech-gold/30'
                  : 'border-hextech-border-dim text-hextech-text-dim hover:border-hextech-gold/40 hover:text-hextech-gold',
              )}
              onClick={() => setCompareOpponent((v) => !v)}
            >
              <GitCompare className="h-4 w-4" />
              {t('detailedStats.compare')}
              {compareOpponent && m.opponentChampion && (
                <span className="font-normal opacity-80">(<ChampName id={m.opponentChampion} inline size={16} />)</span>
              )}
            </Button>
          )}
          {/* Export des stats (12/12): this game's measures, the last button of the tab row. */}
          <ExportMenu source={buildMatchSource(stats, user?.summonerName || user?.displayName || '', t, exportLang(i18n.language), championDisplayName)} />
        </div>
      </div>

      <div id="stats-tabpanel" role="tabpanel" aria-labelledby={`stats-tab-${tab}`} className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {tab === 'laning' && <><LaningCard stats={stats} compareOpponent={compareOpponent} /><EconomyCard stats={stats} compareOpponent={compareOpponent} /></>}
        {tab === 'combat' && <><CombatCard stats={stats} compareOpponent={compareOpponent} /><ObjectivesCard stats={stats} compareOpponent={compareOpponent} /></>}
        {tab === 'vision' && <><VisionCard stats={stats} compareOpponent={compareOpponent} /><BehavioralCard stats={stats} compareOpponent={compareOpponent} /></>}
      </div>
    </div>
  )
}

function DiffLegendBanner({ compareActive, opponentChampion }: { compareActive: boolean; opponentChampion: string | null }) {
  const { t } = useTranslation()
  return (
    <TooltipProvider>
      <div className="flex items-center gap-4 flex-wrap">
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center gap-2 text-xs text-hextech-text-dim cursor-help w-fit">
              <HelpCircle className="h-3.5 w-3.5" />
              <span className="flex items-center gap-2">
                <span className="text-hextech-green font-semibold">+</span>
                <span>/</span>
                <span className="text-[#E24C3A] font-semibold">−</span>
                {t('detailedStats.diffLegend.title')}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-xs space-y-1.5 p-3">
            <p className="font-semibold text-xs text-hextech-text-bright">{t('detailedStats.diffLegend.title')}</p>
            <p className="text-xs text-hextech-green">{t('detailedStats.diffLegend.positive')}</p>
            <p className="text-xs text-[#E24C3A]">{t('detailedStats.diffLegend.negative')}</p>
            <p className="text-xs text-hextech-text-dim">{t('detailedStats.diffLegend.note')}</p>
          </TooltipContent>
        </Tooltip>
        {compareActive && opponentChampion && (
          <div className="flex items-center gap-1.5 text-xs text-hextech-gold">
            <GitCompare className="h-3.5 w-3.5" />
            <span>{t('detailedStats.you')}</span>
            <span className="text-hextech-text-dim">vs</span>
            <span><ChampName id={opponentChampion} /></span>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}

/* ─── Helper components ─── */

function DiffIndicator({ value }: { value: number | null }) {
  if (value === null) return <Minus className="h-3 w-3 text-hextech-text-dim" />
  if (value > 0) return <TrendingUp className="h-3 w-3 text-hextech-green" />
  if (value < 0) return <TrendingDown className="h-3 w-3 text-[#E24C3A]" />
  return <Minus className="h-3 w-3 text-hextech-text-dim" />
}

function DiffValue({ value, suffix = '' }: { value: number | null; suffix?: string }) {
  if (value === null) return <span className="text-hextech-text-dim">—</span>
  const color = value > 0 ? 'text-hextech-green' : value < 0 ? 'text-[#E24C3A]' : 'text-hextech-text'
  return <span className={color}>{value > 0 ? '+' : ''}{value}{suffix}</span>
}

function StatRow({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-xs text-hextech-text">{label}</span>
      <div className="flex items-center gap-2 text-sm font-semibold text-hextech-text-bright">
        {value}
        {sub && <span className="text-xs font-normal text-hextech-text-dim">{sub}</span>}
      </div>
    </div>
  )
}

function NullableStatRow({ label, value, suffix = '' }: { label: string; value: number | null; suffix?: string }) {
  return (
    <StatRow
      label={label}
      value={value !== null ? `${value}${suffix}` : <span className="text-hextech-text-dim">—</span>}
    />
  )
}

/** Row that shows player value and optionally opponent value with a diff indicator. */
function CompareRow({
  label,
  playerValue,
  opponentValue,
  showCompare,
  higherIsBetter = true,
  suffix = '',
  digits = 0,
}: {
  label: React.ReactNode
  playerValue: number | null
  opponentValue: number | null | undefined
  showCompare: boolean
  higherIsBetter?: boolean
  suffix?: string
  digits?: number
}) {
  const fmt = (v: number | null) =>
    v === null || v === undefined
      ? '—'
      : digits > 0
        ? `${v.toLocaleString(appLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })}${suffix}`
        : `${nf(Math.round(v))}${suffix}`

  if (!showCompare || opponentValue === null || opponentValue === undefined) {
    return (
      <StatRow
        label={label}
        value={fmt(playerValue)}
      />
    )
  }

  const diff = playerValue !== null ? playerValue - opponentValue : null
  const isAhead = diff !== null && diff !== 0 ? (higherIsBetter ? diff > 0 : diff < 0) : null
  const diffColor = isAhead === true ? 'text-hextech-green' : isAhead === false ? 'text-[#E24C3A]' : 'text-hextech-text-dim'

  return (
    <div className="flex items-center justify-between py-1.5 gap-2">
      <span className="text-xs text-hextech-text shrink-0">{label}</span>
      <div className="flex items-center gap-2 text-sm font-semibold min-w-0">
        <span className="text-hextech-text-bright">{fmt(playerValue)}</span>
        <span className="text-hextech-text-dim text-xs font-normal">vs</span>
        <span className="text-hextech-text-dim">{fmt(opponentValue)}</span>
        {diff !== null && diff !== 0 && (
          <span className={cn('text-xs font-medium', diffColor)}>
            ({diff > 0 ? '+' : ''}{digits > 0 ? diff.toLocaleString(appLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }) : nf(Math.round(diff))}{suffix})
          </span>
        )}
      </div>
    </div>
  )
}

/* ─── Category Cards ─── */

function LaningCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const l = stats.laning
  const opp = stats.opponent
  const show = compareOpponent
  const gameWasShort = stats.meta.duration < 900

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <GameIcon kind="minions" size={16} label="" />
          {t('detailedStats.laning.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        {gameWasShort ? (
          <p className="text-xs text-hextech-text-dim py-3 text-center">{t('detailedStats.laning.shortGame')}</p>
        ) : (
          <>
            <CompareRow label={t('detailedStats.laning.gold15')} playerValue={l.gold15} opponentValue={opp?.gold15 ?? null} showCompare={show} />
            <CompareRow label={t('detailedStats.laning.xp15')} playerValue={l.xp15} opponentValue={opp?.xp15 ?? null} showCompare={show} />
            <CompareRow label={t('detailedStats.laning.cs15')} playerValue={l.cs15} opponentValue={opp?.cs15 ?? null} showCompare={show} />
            <CompareRow label={t('detailedStats.laning.dmg15')} playerValue={l.damage15} opponentValue={opp?.damage15 ?? null} showCompare={show} />
            <CompareRow label={t('detailedStats.laning.xpPerMin15')} playerValue={l.xpPerMin15} opponentValue={opp?.xpPerMin15 ?? null} showCompare={show} digits={1} />
            <CompareRow label={t('detailedStats.laning.dpm15')} playerValue={l.damagePerMin15} opponentValue={opp?.damagePerMin15 ?? null} showCompare={show} digits={1} />
            <CompareRow label={<GameIconLabel kind="tower">{t('detailedStats.laning.turretPlates15')}</GameIconLabel>} playerValue={l.turretPlates15} opponentValue={opp?.turretPlates15 ?? null} showCompare={show} />
          </>
        )}
        {show && opp ? (
          <div className="flex items-center justify-between py-1.5">
            <span className="text-xs text-hextech-text">{t('detailedStats.laning.firstBlood')}</span>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <Badge variant={l.firstBloodParticipation ? 'success' : 'outline'} className="text-[10px] h-5">{l.firstBloodParticipation ? t('detailedStats.yes') : t('detailedStats.no')}</Badge>
              <span className="text-hextech-text-dim">vs</span>
              <Badge variant={opp.firstBloodParticipation ? 'success' : 'outline'} className="text-[10px] h-5 text-hextech-text-dim">{opp.firstBloodParticipation ? t('detailedStats.yes') : t('detailedStats.no')}</Badge>
            </div>
          </div>
        ) : (
          <StatRow label={t('detailedStats.laning.firstBlood')} value={
            l.firstBloodParticipation
              ? <Badge variant="success" className="text-[10px] h-5">{t('detailedStats.yes')}</Badge>
              : <Badge variant="outline" className="text-[10px] h-5 text-hextech-text-dim">{t('detailedStats.no')}</Badge>
          } />
        )}
      </CardContent>
    </Card>
  )
}

function EconomyCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const e = stats.economy
  const opp = stats.opponent
  const show = compareOpponent
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <GameIcon kind="gold" size={16} label="" />
          {t('detailedStats.economy.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        <CompareRow label={t('detailedStats.economy.gpm')} playerValue={e.goldPerMin} opponentValue={opp?.goldPerMin ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.economy.cspm')} playerValue={e.csPerMin !== null ? Number(e.csPerMin) : null} opponentValue={opp?.csPerMin ?? null} showCompare={show} digits={1} />
        <CompareRow label="Total CS" playerValue={e.laneCS + e.jungleCS} opponentValue={opp?.cs ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.economy.xp')} playerValue={e.xp} opponentValue={null} showCompare={false} />
        <CompareRow label={t('detailedStats.economy.xpPerMin')} playerValue={e.xpPerMin} opponentValue={null} showCompare={false} digits={1} />
        <StatRow label={t('detailedStats.economy.teamGold')} value={e.teamGoldPercent != null ? `${e.teamGoldPercent}%` : '—'} />
        {show && opp ? (
          <div className="flex items-center justify-between py-1.5">
            <span className="text-xs text-hextech-text">{t('detailedStats.economy.csSplit')}</span>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <span className="text-hextech-text-bright">{e.laneCS}/{e.jungleCS}</span>
              <span className="text-hextech-text-dim text-xs">vs</span>
              <span className="text-hextech-text-dim">{opp.laneCS}/{opp.jungleCS}</span>
            </div>
          </div>
        ) : (
          <StatRow label={t('detailedStats.economy.csSplit')} value={`${e.laneCS} / ${e.jungleCS}`} sub={t('detailedStats.economy.laneJungle')} />
        )}
        <NullableStatRow label={t('detailedStats.economy.maxCsAdv')} value={e.maxCsAdvantage} />
      </CardContent>
    </Card>
  )
}

function CombatCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const c = stats.combat
  const opp = stats.opponent
  const show = compareOpponent
  const gameDurationMin = stats.meta.duration / 60
  const playerTotalDamage = c.damagePerMin != null ? Math.round(c.damagePerMin * gameDurationMin) : null

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <GameIcon kind="kills" size={16} label="" />
          {t('detailedStats.combat.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        <CompareRow label={t('detailedStats.combat.totalDamage')} playerValue={playerTotalDamage} opponentValue={opp?.totalDamage ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.combat.kp')} playerValue={c.killParticipation} opponentValue={opp?.killParticipation ?? null} showCompare={show} digits={1} suffix="%" />
        <CompareRow label={t('detailedStats.combat.dpm')} playerValue={c.damagePerMin} opponentValue={opp?.damagePerMin ?? null} showCompare={show} />
        <StatRow label={t('detailedStats.combat.teamDmg')} value={c.teamDamagePercent != null ? `${c.teamDamagePercent}%` : '—'} />
        <CompareRow label={t('detailedStats.combat.dmgPerGold')} playerValue={c.damagePerGold} opponentValue={opp?.damagePerGold ?? null} showCompare={show} digits={2} />
        <CompareRow label={t('detailedStats.combat.soloKills')} playerValue={c.soloKills} opponentValue={opp?.soloKills ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.combat.dmgTaken')} playerValue={c.damageTaken} opponentValue={opp?.damageTaken ?? null} showCompare={show} higherIsBetter={false} />
        <CompareRow label={t('detailedStats.combat.dmgMitigated')} playerValue={c.damageMitigated} opponentValue={opp?.damageMitigated ?? null} showCompare={show} />
      </CardContent>
    </Card>
  )
}

function ObjectivesCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const o = stats.objectives
  const opp = stats.opponent
  const show = compareOpponent
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <GameIcon kind="baron" size={16} label="" />
          {t('detailedStats.objectives.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        <CompareRow label={<GameIconLabel kind="dragon">{t('detailedStats.objectives.dmgEpic')}</GameIconLabel>} playerValue={o.damageToEpicMonsters} opponentValue={opp?.epicMonsterDamage ?? null} showCompare={show} />
        <StatRow label={t('detailedStats.objectives.epicDmgPercent')} value={o.teamEpicMonsterDmgPercent != null ? `${o.teamEpicMonsterDmgPercent}%` : '—'} />
        <CompareRow label={<GameIconLabel kind="tower">{t('detailedStats.objectives.dmgBuild')}</GameIconLabel>} playerValue={o.damageToBuildings} opponentValue={opp?.damageToBuildings ?? null} showCompare={show} />
        <CompareRow label={<GameIconLabel kind="tower">{t('detailedStats.objectives.turretPlates')}</GameIconLabel>} playerValue={o.turretPlates} opponentValue={opp?.turretPlates ?? null} showCompare={show} />
        <CompareRow label={<GameIconLabel kind="inhibitor">{t('detailedStats.objectives.inhibitors')}</GameIconLabel>} playerValue={o.inhibitorTakedowns} opponentValue={opp?.inhibitorTakedowns ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.objectives.stolen')} playerValue={o.objectivesStolen} opponentValue={opp?.objectivesStolen ?? null} showCompare={show} />
        {show && opp ? (
          <div className="flex items-center justify-between py-1.5">
            <span className="text-xs text-hextech-text"><GameIconLabel kind="tower">{t('detailedStats.objectives.firstTower')}</GameIconLabel></span>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <Badge variant={o.firstTowerParticipation ? 'success' : 'outline'} className="text-[10px] h-5">{o.firstTowerParticipation ? t('detailedStats.yes') : t('detailedStats.no')}</Badge>
              <span className="text-hextech-text-dim">vs</span>
              <Badge variant={opp.firstTowerParticipation ? 'success' : 'outline'} className="text-[10px] h-5 text-hextech-text-dim">{opp.firstTowerParticipation ? t('detailedStats.yes') : t('detailedStats.no')}</Badge>
            </div>
          </div>
        ) : (
          <StatRow label={<GameIconLabel kind="tower">{t('detailedStats.objectives.firstTower')}</GameIconLabel>} value={
            o.firstTowerParticipation
              ? <Badge variant="success" className="text-[10px] h-5">{t('detailedStats.yes')}</Badge>
              : <Badge variant="outline" className="text-[10px] h-5 text-hextech-text-dim">{t('detailedStats.no')}</Badge>
          } />
        )}
      </CardContent>
    </Card>
  )
}

function VisionCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const v = stats.vision
  const opp = stats.opponent
  const show = compareOpponent
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Eye className="h-4 w-4 text-hextech-teal" />
          {t('detailedStats.vision.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        <CompareRow label={t('detailedStats.vision.vsPerMin')} playerValue={v.visionScorePerMin} opponentValue={opp?.visionScorePerMin ?? null} showCompare={show} digits={2} />
        <CompareRow label={t('detailedStats.vision.controlWards')} playerValue={v.controlWardsPurchased} opponentValue={opp?.controlWardsPurchased ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.vision.wardsPlaced')} playerValue={v.wardsPlaced} opponentValue={opp?.wardsPlaced ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.vision.wardsDestroyed')} playerValue={v.wardsDestroyed} opponentValue={opp?.wardsDestroyed ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.vision.stealthWards')} playerValue={v.stealthWardsPlaced} opponentValue={opp?.stealthWardsPlaced ?? null} showCompare={show} />
        <StatRow
          label={t('detailedStats.vision.vsAdvantage')}
          value={
            v.visionScoreAdvantage !== null
              ? <><DiffIndicator value={v.visionScoreAdvantage} /> <DiffValue value={v.visionScoreAdvantage} /></>
              : <span className="text-hextech-text-dim">—</span>
          }
        />
      </CardContent>
    </Card>
  )
}

function BehavioralCard({ stats, compareOpponent }: { stats: DetailedGameStats; compareOpponent: boolean }) {
  const { t } = useTranslation()
  const b = stats.behavioral
  const opp = stats.opponent
  const show = compareOpponent
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Zap className="h-4 w-4 text-hextech-gold-bright" />
          {t('detailedStats.behavioral.title')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0 divide-y divide-hextech-border-dim/50">
        <CompareRow label={t('detailedStats.behavioral.skillshots')} playerValue={b.skillshotsDodged} opponentValue={opp?.skillshotsDodged ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.behavioral.killsNearTurret')} playerValue={b.killsNearEnemyTurret} opponentValue={opp?.killsNearEnemyTurret ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.behavioral.outnumbered')} playerValue={b.outnumberedKills} opponentValue={opp?.outnumberedKills ?? null} showCompare={show} />
        <CompareRow label={t('detailedStats.behavioral.enemyJungle')} playerValue={b.takedownsInEnemyJungle} opponentValue={opp?.takedownsInEnemyJungle ?? null} showCompare={show} />
      </CardContent>
    </Card>
  )
}
