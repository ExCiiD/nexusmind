import { useEffect, useState } from 'react'
import type { GameIconKind } from '@/lib/gameIconCore'
import { GameIcon } from '@/components/GameIcon'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { cn } from '@/lib/utils'
import { useUserStore } from '@/store/useUserStore'
import { useGameStore } from '@/store/useGameStore'
import {
  Loader2,
  TrendingUp,
  Filter,
} from 'lucide-react'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { invalidateCached } from '@/lib/queryCache'
import { SNAPSHOTS_KEY, fetchSnapshots } from '@/lib/pageQueries'
import { nf, fmtDate } from '@/lib/format'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const NO_ACCOUNTS: any[] = []
const NO_SNAPSHOTS: any[] = []


const ROLE_LABELS: Record<string, string> = {
  TOP: 'Top',
  JUNGLE: 'Jungle',
  MIDDLE: 'Mid',
  BOTTOM: 'ADC',
  UTILITY: 'Support',
}

interface LinkedAccount {
  id: string
  puuid: string
  gameName: string
  tagLine: string
  region: string
  createdAt: string
}

/**
 * Once per visit of Statistiques: computes the missing snapshots (Riot reads) after the page shows, and refreshes the
 * snapshots when it adds one. Returns the short « N snapshots calculés » note for 5 s.
 */
export function useAutoSnapshot(): string | null {
  const { t } = useTranslation()
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    window.api.autoSnapshot().then((snapResult) => {
      if (cancelled || !snapResult || snapResult.created <= 0) return
      setMsg(t('statsAvg.autoSnapshotDone', { count: snapResult.created }))
      setTimeout(() => setMsg(null), 5000)
      invalidateCached(SNAPSHOTS_KEY)
    }).catch(() => {})
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [])
  return msg
}

/** Statistiques › Progression: the snapshots comparison (the Analyse tab is StatsSections since Lot 16 rév. 2). */
export function StatsLandingPage() {
  const { t } = useTranslation()
  const snapshotsQ = useCachedQuery<any[]>(SNAPSHOTS_KEY, fetchSnapshots)
  const snapshots = snapshotsQ.data ?? NO_SNAPSHOTS
  const autoSnapMsg = useAutoSnapshot()

  if (snapshotsQ.loading && !snapshotsQ.error) {
    return (
      <div className="flex items-center justify-center py-24 gap-3 text-hextech-text-dim animate-fade-in">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t('detailedStats.loading')}
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col gap-3 animate-fade-in">
      {autoSnapMsg && (
        <div className="flex shrink-0 items-center gap-2 rounded-lg border border-hextech-cyan/30 bg-hextech-cyan/5 px-4 py-2 text-sm text-hextech-cyan">
          <TrendingUp className="h-4 w-4 shrink-0" />
          {autoSnapMsg}
        </div>
      )}
      <ProgressionTab snapshots={snapshots} />
    </div>
  )
}

/**
 * Statistiques › Analyse › Moyennes (Lot 16 rév. 2, tab 7): the totals on the header line (the former 6-tile row and
 * win-rate donut, removed as blocks), the 7 indicators with their gap plus « plus forte progression » and « à
 * surveiller », then the 6 families in equal cards. The progression curve left as a block (02/12: a curve must prove
 * something; the gaps are written ▲); it stays in Statistiques › Progression.
 */
export function AveragesTab() {
  const { t } = useTranslation()
  const user = useUserStore((s) => s.user)
  const stats = useGameStore((s) => s.stats)
  const mainRole = user?.mainRole ?? null
  // Account filter: null = all accounts, '__main__' = the main one (default), else a linked account.
  const [selectedAccountPuuid, setSelectedAccountPuuid] = useState<string | null | '__main__'>('__main__')
  const resolvedPuuid = selectedAccountPuuid === '__main__' ? (user?.puuid ?? null) : selectedAccountPuuid
  const accountsQ = useCachedQuery<LinkedAccount[]>('accounts:list', () => window.api.listAccounts())
  const snapshotsQ = useCachedQuery<any[]>(SNAPSHOTS_KEY, fetchSnapshots)
  const averagesQ = useCachedQuery<any>(
    user?.puuid || selectedAccountPuuid !== '__main__' ? `games:averages:${resolvedPuuid ?? 'all'}` : null,
    () => window.api.getAccountAverages(resolvedPuuid),
  )
  const linkedAccounts = accountsQ.data ?? NO_ACCOUNTS
  const snapshots = snapshotsQ.data ?? NO_SNAPSHOTS
  const accountLoading = averagesQ.loading
  const latestSnapshot = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null
  const averageSource = averagesQ.data
    ? averagesQ.data
    : !user?.puuid && selectedAccountPuuid === '__main__' && latestSnapshot
      ? { averages: latestSnapshot.stats, gameCount: latestSnapshot.gameCount, firstGameAt: latestSnapshot.firstGameAt, lastGameAt: latestSnapshot.lastGameAt }
      : null
  const averages = averageSource?.averages ?? null
  const meta: { gameCount: number; firstGameAt: string; lastGameAt: string } | null = averageSource
    ? { gameCount: averageSource.gameCount, firstGameAt: averageSource.firstGameAt, lastGameAt: averageSource.lastGameAt }
    : null
  const chip = (on: boolean) => cn('rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors', on ? 'border-[var(--series-gold)] text-ink-hi' : 'border-rule text-ink-low hover:text-ink')
  const moves = highlightMoves(snapshots)
  const d = (path: (s: any) => number | null) => diffFromSnapshots(snapshots, path)

  return (
    <div className="space-y-3">
      {/* One line: period and basis, the totals (former tile row), then the filters that apply here. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-ink-low">
        {meta && <span>{fmtDate(meta.firstGameAt, { day: 'numeric', month: 'short' })} → {fmtDate(meta.lastGameAt, { day: 'numeric', month: 'short' })} · {t('statsAvg.basedOnGames', { count: meta.gameCount })}</span>}
        {stats && stats.totalGames > 0 && (
          <span>· {t('statsAvg.totalsLine', {
            games: stats.totalGames, kda: nf(stats.avgKDA, 2), cs: nf(stats.avgCSPerMin, 1), vision: nf(stats.avgVisionScore, 1),
            objectives: stats.objectiveSuccessRate, sessions: (stats as any).sessionsCompleted ?? 0,
          })}</span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          {mainRole && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rule px-2.5 py-0.5 text-xs font-medium text-ink">
              <Filter className="h-3 w-3" aria-hidden />
              {t('statsAvg.roleOnly', { role: ROLE_LABELS[mainRole] ?? mainRole })}
            </span>
          )}
          {linkedAccounts.length > 0 && (
            <>
              <span className="sr-only">{t('statsAvg.account')}</span>
              <button type="button" onClick={() => setSelectedAccountPuuid('__main__')} className={chip(selectedAccountPuuid === '__main__')}>
                {t('statsAvg.mainAccount', { name: user?.displayName || user?.summonerName || 'Main' })}
              </button>
              {linkedAccounts.map((acc) => (
                <button type="button" key={acc.puuid} onClick={() => setSelectedAccountPuuid(acc.puuid)} className={chip(selectedAccountPuuid === acc.puuid)}>{acc.gameName}</button>
              ))}
              <button type="button" onClick={() => setSelectedAccountPuuid(null)} className={chip(selectedAccountPuuid === null)}>{t('statsAvg.allAccounts')}</button>
            </>
          )}
          {accountLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-low" />}
        </span>
      </div>

      {!averages && !accountLoading && <p className="st-panel px-4 py-10 text-center text-sm text-ink-low">{t('statsAvg.empty')}</p>}
      {accountLoading && !averages && (
        <div className="flex items-center justify-center gap-3 py-16 text-ink-low"><Loader2 className="h-5 w-5 animate-spin" />{t('statsAvg.computing')}</div>
      )}

      {averages && (
        <>
          {/* Contre-audit N8 (10/12): 9 tiles on one row only from 1280 px; at 1024 they read whole on two rows (5 + 4). */}
          <div className="st-panel grid grid-cols-3 divide-rule sm:grid-cols-5 xl:grid-cols-9 xl:divide-x">
            <MiniStat label={t('statsAvg.winRate')} value={`${nf(averages.meta.winRate)} %`} trend={d((s) => s.meta.winRate)} />
            <MiniStat label="KDA" value={`${nf(averages.meta.avgKills, 1)}/${nf(averages.meta.avgDeaths, 1)}/${nf(averages.meta.avgAssists, 1)}`} trend={d(kdaRatio)} />
            <MiniStat label={t('statsAvg.csMin')} value={nf(averages.economy.csPerMin, 1)} trend={d((s) => s.economy.csPerMin)} />
            <MiniStat label={t('statsAvg.gpm')} value={nf(averages.economy.goldPerMin)} trend={d((s) => s.economy.goldPerMin)} />
            <MiniStat label={t('statsAvg.dpm')} value={nf(averages.combat.damagePerMin)} trend={d((s) => s.combat.damagePerMin)} />
            <MiniStat label={t('statsAvg.kp')} value={`${nf(averages.combat.killParticipation)} %`} trend={d((s) => s.combat.killParticipation)} />
            <MiniStat label={t('statsAvg.vsMin')} value={nf(averages.vision.visionScorePerMin, 2)} trend={d((s) => s.vision.visionScorePerMin)} />
            <MoveStat move={moves?.best ?? null} positive />
            <MoveStat move={moves && moves.worst !== moves.best ? moves.worst : null} positive={false} />
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <AvgCard title={t('detailedStats.laning.title')} rows={[
              { label: t('detailedStats.laning.gold15'), value: averages.laning.gold15 },
              { label: t('detailedStats.laning.xp15'), value: averages.laning.xp15 },
              { label: t('detailedStats.laning.xpPerMin15'), value: averages.laning.xpPerMin15 },
              { label: t('detailedStats.laning.cs15'), value: averages.laning.cs15 },
              { label: t('detailedStats.laning.dmg15'), value: averages.laning.damage15 },
              { label: t('detailedStats.laning.dpm15'), value: averages.laning.damagePerMin15 },
              { label: `${t('detailedStats.laning.gold15')} diff`, value: averages.laning.goldDiff15, diff: true },
              { label: `${t('detailedStats.laning.xp15')} diff`, value: averages.laning.xpDiff15, diff: true },
              { label: `${t('detailedStats.laning.cs15')} diff`, value: averages.laning.csDiff15, diff: true },
              { label: `${t('detailedStats.laning.dmg15')} diff`, value: averages.laning.damageDiff15, diff: true },
              { label: t('detailedStats.laning.turretPlates15'), value: averages.laning.turretPlates15, icon: 'tower' },
              { label: t('detailedStats.laning.firstBlood'), value: averages.laning.firstBloodRate != null ? `${averages.laning.firstBloodRate} %` : null },
            ]} />
            <AvgCard title={t('detailedStats.economy.title')} rows={[
              { label: t('detailedStats.economy.xp'), value: averages.economy.xp },
              { label: t('detailedStats.economy.xpPerMin'), value: averages.economy.xpPerMin },
              { label: t('detailedStats.economy.gpm'), value: averages.economy.goldPerMin },
              { label: t('detailedStats.economy.cspm'), value: averages.economy.csPerMin },
              { label: t('detailedStats.economy.teamGold'), value: averages.economy.teamGoldPercent != null ? `${averages.economy.teamGoldPercent} %` : null },
              { label: t('detailedStats.economy.maxCsAdv'), value: averages.economy.maxCsAdvantage },
            ]} />
            <AvgCard title={t('detailedStats.combat.title')} rows={[
              { label: t('detailedStats.combat.kp'), value: averages.combat.killParticipation != null ? `${averages.combat.killParticipation} %` : null },
              { label: t('detailedStats.combat.dpm'), value: averages.combat.damagePerMin },
              { label: t('detailedStats.combat.teamDmg'), value: averages.combat.teamDamagePercent != null ? `${averages.combat.teamDamagePercent} %` : null },
              { label: t('detailedStats.combat.soloKills'), value: averages.combat.soloKills },
              { label: t('detailedStats.combat.dmgTaken'), value: averages.combat.damageTaken },
              { label: t('detailedStats.combat.totalDamage'), value: averages.meta.avgDuration ? Math.round(averages.combat.damagePerMin * (averages.meta.avgDuration / 60)) : null },
            ]} />
            <AvgCard title={t('detailedStats.objectives.title')} rows={[
              { label: t('detailedStats.objectives.dmgEpic'), value: averages.objectives.damageToEpicMonsters },
              { label: t('detailedStats.objectives.epicDmgPercent'), value: averages.objectives.teamEpicMonsterDmgPercent != null ? `${averages.objectives.teamEpicMonsterDmgPercent} %` : null },
              { label: t('detailedStats.objectives.dmgBuild'), value: averages.objectives.damageToBuildings, icon: 'tower' },
              { label: t('detailedStats.objectives.turretPlates'), value: averages.objectives.turretPlates, icon: 'tower' },
              { label: t('detailedStats.objectives.inhibitors'), value: averages.objectives.inhibitorTakedowns, icon: 'inhibitor' },
              { label: t('detailedStats.objectives.stolen'), value: averages.objectives.objectivesStolen },
              { icon: 'tower', label: t('detailedStats.objectives.firstTower'), value: averages.objectives.firstTowerRate != null ? `${averages.objectives.firstTowerRate} %` : null },
            ]} />
            <AvgCard title={t('detailedStats.vision.title')} rows={[
              { label: t('detailedStats.vision.vsPerMin'), value: averages.vision.visionScorePerMin },
              { label: t('detailedStats.vision.controlWards'), value: averages.vision.controlWardsPurchased },
              { label: t('detailedStats.vision.wardsPlaced'), value: averages.vision.wardsPlaced },
              { label: t('detailedStats.vision.wardsDestroyed'), value: averages.vision.wardsDestroyed },
            ]} />
            <AvgCard title={t('detailedStats.behavioral.title')} rows={[
              { label: t('detailedStats.behavioral.skillshots'), value: averages.behavioral.skillshotsDodged },
              { label: t('detailedStats.behavioral.killsNearTurret'), value: averages.behavioral.killsNearEnemyTurret },
              { label: t('detailedStats.behavioral.outnumbered'), value: averages.behavioral.outnumberedKills },
              { label: t('detailedStats.behavioral.enemyJungle'), value: averages.behavioral.takedownsInEnemyJungle },
            ]} />
          </div>
        </>
      )}
    </div>
  )
}

/* ─── Sub-components ─── */

/** Diff between the last two snapshots for any `computeAverages()` path (same basis as the Progression tab). */
function diffFromSnapshots(snapshots: any[], path: (s: any) => number | null): { diff: number; higherIsBetter: boolean } | null {
  if (snapshots.length < 2) return null
  const prev = path(snapshots[snapshots.length - 2].stats)
  const curr = path(snapshots[snapshots.length - 1].stats)
  if (prev == null || curr == null) return null
  return { diff: Number((curr - prev).toFixed(2)), higherIsBetter: true }
}

const kdaRatio = (s: any) => (s.meta.avgDeaths > 0 ? (s.meta.avgKills + s.meta.avgAssists) / s.meta.avgDeaths : s.meta.avgKills + s.meta.avgAssists)

/** The gap written « ▲ +0,42 » (green when better, red when worse). */
function TrendLine({ trend }: { trend: { diff: number; higherIsBetter: boolean } | null | undefined }) {
  if (!trend || trend.diff === 0) return null
  const isPositive = trend.higherIsBetter ? trend.diff > 0 : trend.diff < 0
  return (
    <span className={cn('block text-[11px] font-semibold tabular-nums', isPositive ? 'text-win' : 'text-grave')}>
      {isPositive ? '▲' : '▼'} {trend.diff > 0 ? '+' : ''}{nf(trend.diff)}
    </span>
  )
}

function MiniStat({ label, value, trend }: { label: string; value: any; trend?: { diff: number; higherIsBetter: boolean } | null }) {
  return (
    <div className="min-w-0 px-2.5 py-2">
      <div className="truncate text-[11px] text-ink-low">{label}</div>
      <div className="st-num truncate text-[19px] font-bold leading-tight text-ink-hi">{value ?? '—'}</div>
      <TrendLine trend={trend} />
    </div>
  )
}

type Move = { row: StatRowDef; diff: number; signed: number }

/** Biggest improvement and biggest regression since the previous snapshot, from the Progression tab's STAT_ROWS. */
function highlightMoves(snapshots: any[]): { best: Move; worst: Move } | null {
  if (snapshots.length < 2) return null
  const prevStats = snapshots[snapshots.length - 2].stats
  const currStats = snapshots[snapshots.length - 1].stats
  const moves = STAT_ROWS
    .map((row) => {
      const prev = row.path(prevStats)
      const curr = row.path(currStats)
      if (prev == null || curr == null) return null
      const diff = curr - prev
      return { row, diff, signed: row.higherIsBetter === false ? -diff : diff }
    })
    .filter((m): m is Move => m !== null && m.diff !== 0)
  if (moves.length === 0) return null
  return { best: [...moves].sort((a, b) => b.signed - a.signed)[0], worst: [...moves].sort((a, b) => a.signed - b.signed)[0] }
}

/** « Plus forte progression » / « À surveiller » as the last two tiles of the indicator strip. */
function MoveStat({ move, positive }: { move: Move | null; positive: boolean }) {
  const { t } = useTranslation()
  if (!move) return <div className="hidden xl:block" />
  const fmt = move.row.format ?? ((v: number) => nf(v))
  return (
    <div className="min-w-0 px-2.5 py-2">
      <div className="truncate text-[11px] text-ink-low">{positive ? t('statsAvg.highlights.improved') : t('statsAvg.highlights.regressed')}</div>
      <div className="truncate text-[13px] font-semibold leading-snug text-ink-hi" title={statRowLabel(t, move.row.id)}>{statRowLabel(t, move.row.id)}</div>
      <span className={cn('block text-[11px] font-semibold tabular-nums', positive ? 'text-win' : 'text-grave')}>
        {positive ? '▲' : '▼'} {move.diff > 0 ? '+' : ''}{fmt(Number(move.diff.toFixed(1)))}
      </span>
    </div>
  )
}

/** One family of averages; the measures without data are grouped on one dim line (Lot 16). */
function AvgCard({ title, rows }: { title: string; rows: Array<{ label: string; value: any; diff?: boolean; icon?: GameIconKind }> }) {
  const { t } = useTranslation()
  const shown = rows.filter((r) => r.value !== null && r.value !== undefined)
  const empty = rows.filter((r) => r.value === null || r.value === undefined)
  return (
    <section className="st-panel px-4 py-3" aria-label={title}>
      <h3 className="st-title mb-1.5">{title}</h3>
      <dl className="divide-y divide-rule/60">
        {shown.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3 py-[3px]">
            <dt className="flex min-w-0 items-center gap-1.5 text-[12.5px] text-ink">{row.icon && <GameIcon kind={row.icon} size={14} label="" />}<span className="leading-tight [overflow-wrap:anywhere]">{row.label}</span></dt>
            <dd className={cn('text-[13px] font-semibold tabular-nums',
              row.diff && typeof row.value === 'number' ? (row.value > 0 ? 'text-win' : row.value < 0 ? 'text-grave' : 'text-ink-hi') : 'text-ink-hi')}>
              {row.diff && typeof row.value === 'number' && row.value > 0 ? `+${nf(row.value)}` : typeof row.value === 'number' ? nf(row.value) : row.value}
            </dd>
          </div>
        ))}
        {empty.length > 0 && (
          <div className="flex items-center justify-between gap-3 py-[3px] text-[12px] text-ink-low" title={t('statsAvg.noDataTip')}>
            <span className="min-w-0">{empty.map((r) => r.label).join(', ')}</span><span>—</span>
          </div>
        )}
      </dl>
    </section>
  )
}

/* ─── Progression Tab ─── */

type StatRowId = 'winRate' | 'kills' | 'deaths' | 'assists' | 'xpMin' | 'csMin' | 'goldMin' | 'dmg15' | 'dmgMin15' | 'xpMin15' | 'goldDiff15' | 'xpDiff15' | 'csDiff15' | 'dmgDiff15' | 'plates15' | 'platesTotal' | 'kp' | 'dmgMin' | 'epicDmg' | 'epicDmgPct' | 'buildingDmg' | 'inhibs' | 'teamDmgPct' | 'soloKills' | 'visionMin' | 'controlWards' | 'wardsPlaced' | 'wardsDestroyed' | 'skillshots'

interface StatRowDef {
  /** 03/12: the row's label is translated (statRowLabel), no longer English written in the code. */
  id: StatRowId
  path: (s: any) => number | null
  higherIsBetter?: boolean
  format?: (v: number) => string
  icon?: GameIconKind
}

/** The row's name in the UI language (literal keys: the i18n check reads them). */
function statRowLabel(t: TFunction, id: StatRowId): string {
  switch (id) {
    case 'winRate': return t('statsAvg.rows.winRate')
    case 'kills': return t('statsAvg.rows.kills')
    case 'deaths': return t('statsAvg.rows.deaths')
    case 'assists': return t('statsAvg.rows.assists')
    case 'xpMin': return t('statsAvg.rows.xpMin')
    case 'csMin': return t('statsAvg.rows.csMin')
    case 'goldMin': return t('statsAvg.rows.goldMin')
    case 'dmg15': return t('statsAvg.rows.dmg15')
    case 'dmgMin15': return t('statsAvg.rows.dmgMin15')
    case 'xpMin15': return t('statsAvg.rows.xpMin15')
    case 'goldDiff15': return t('statsAvg.rows.goldDiff15')
    case 'xpDiff15': return t('statsAvg.rows.xpDiff15')
    case 'csDiff15': return t('statsAvg.rows.csDiff15')
    case 'dmgDiff15': return t('statsAvg.rows.dmgDiff15')
    case 'plates15': return t('statsAvg.rows.plates15')
    case 'platesTotal': return t('statsAvg.rows.platesTotal')
    case 'kp': return t('statsAvg.rows.kp')
    case 'dmgMin': return t('statsAvg.rows.dmgMin')
    case 'epicDmg': return t('statsAvg.rows.epicDmg')
    case 'epicDmgPct': return t('statsAvg.rows.epicDmgPct')
    case 'buildingDmg': return t('statsAvg.rows.buildingDmg')
    case 'inhibs': return t('statsAvg.rows.inhibs')
    case 'teamDmgPct': return t('statsAvg.rows.teamDmgPct')
    case 'soloKills': return t('statsAvg.rows.soloKills')
    case 'visionMin': return t('statsAvg.rows.visionMin')
    case 'controlWards': return t('statsAvg.rows.controlWards')
    case 'wardsPlaced': return t('statsAvg.rows.wardsPlaced')
    case 'wardsDestroyed': return t('statsAvg.rows.wardsDestroyed')
    case 'skillshots': return t('statsAvg.rows.skillshots')
  }
}

const STAT_ROWS: StatRowDef[] = [
  { id: 'winRate', path: (s) => s.meta?.winRate, higherIsBetter: true, format: (v) => `${nf(v)}\u00a0%` },
  { id: 'kills', path: (s) => s.meta?.avgKills, higherIsBetter: true },
  { id: 'deaths', path: (s) => s.meta?.avgDeaths, higherIsBetter: false },
  { id: 'assists', path: (s) => s.meta?.avgAssists, higherIsBetter: true },
  { id: 'xpMin', path: (s) => s.economy?.xpPerMin, higherIsBetter: true },
  { id: 'csMin', path: (s) => s.economy?.csPerMin, higherIsBetter: true },
  { id: 'goldMin', path: (s) => s.economy?.goldPerMin, higherIsBetter: true },
  { id: 'dmg15', path: (s) => s.laning?.damage15, higherIsBetter: true },
  { id: 'dmgMin15', path: (s) => s.laning?.damagePerMin15, higherIsBetter: true },
  { id: 'xpMin15', path: (s) => s.laning?.xpPerMin15, higherIsBetter: true },
  { id: 'goldDiff15', path: (s) => s.laning?.goldDiff15, higherIsBetter: true },
  { id: 'xpDiff15', path: (s) => s.laning?.xpDiff15, higherIsBetter: true },
  { id: 'csDiff15', path: (s) => s.laning?.csDiff15, higherIsBetter: true },
  { id: 'dmgDiff15', path: (s) => s.laning?.damageDiff15, higherIsBetter: true },
  { id: 'plates15', path: (s) => s.laning?.turretPlates15, higherIsBetter: true, icon: 'tower' },
  { id: 'platesTotal', path: (s) => s.objectives?.turretPlates, higherIsBetter: true, icon: 'tower' },
  { id: 'kp', path: (s) => s.combat?.killParticipation, higherIsBetter: true, format: (v) => `${nf(v)}\u00a0%` },
  { id: 'dmgMin', path: (s) => s.combat?.damagePerMin, higherIsBetter: true },
  { id: 'epicDmg', path: (s) => s.objectives?.damageToEpicMonsters, higherIsBetter: true },
  { id: 'epicDmgPct', path: (s) => s.objectives?.teamEpicMonsterDmgPercent, higherIsBetter: true, format: (v) => `${nf(v)}\u00a0%` },
  { id: 'buildingDmg', path: (s) => s.objectives?.damageToBuildings, higherIsBetter: true, icon: 'tower' },
  { id: 'inhibs', path: (s) => s.objectives?.inhibitorTakedowns, higherIsBetter: true, icon: 'inhibitor' },
  { id: 'teamDmgPct', path: (s) => s.combat?.teamDamagePercent, higherIsBetter: true, format: (v) => `${nf(v)}\u00a0%` },
  { id: 'soloKills', path: (s) => s.combat?.soloKills, higherIsBetter: true },
  { id: 'visionMin', path: (s) => s.vision?.visionScorePerMin, higherIsBetter: true },
  { id: 'controlWards', path: (s) => s.vision?.controlWardsPurchased, higherIsBetter: true },
  { id: 'wardsPlaced', path: (s) => s.vision?.wardsPlaced, higherIsBetter: true },
  { id: 'wardsDestroyed', path: (s) => s.vision?.wardsDestroyed, higherIsBetter: true },
  { id: 'skillshots', path: (s) => s.behavioral?.skillshotsDodged, higherIsBetter: true },
]

/**
 * Statistiques › Progression › Comparer deux bilans (layout audit 02/12, mock-up 43-progression-1): two snapshot menus
 * (« De … à … »), the measures that have a value in both on 2 columns of 30 px rows, those without data grouped on one
 * line. The « progression au fil du temps » curve left (02/12: a curve must prove something; the move is the column).
 */
function ProgressionTab({ snapshots }: { snapshots: any[] }) {
  const { t } = useTranslation()
  const [baseIdx, setBaseIdx] = useState(snapshots.length >= 2 ? snapshots.length - 2 : 0)
  const [targetIdx, setTargetIdx] = useState(snapshots.length - 1)

  if (snapshots.length < 2) {
    return <p className="rounded-lg border border-rule bg-surface px-4 py-10 text-center text-sm text-ink-low">{t('statsAvg.noProgressionData')}</p>
  }

  const base = snapshots[baseIdx]
  const target = snapshots[targetIdx]
  // Audit v2 (07/12): the bilan's date (its last game, else when it was computed); no « · — » when there is none.
  const dateOf = (s: any): string | null => { const d = s.lastGameAt ?? s.createdAt ?? null; const f = d ? fmtDate(d) : '—'; return f === '—' ? null : f }
  const optionLabel = (s: any, i: number) => {
    const date = dateOf(s)
    const count = typeof s.gameCount === 'number' ? ` (${t('statsAvg.avgOf', { count: s.gameCount })})` : ''
    return `${t('statsAvg.progTable.snapshot', { n: i + 1 })}${date ? ` · ${date}` : ''}${count}`
  }
  const rows = STAT_ROWS.map((row) => ({ row, a: row.path(base.stats), b: row.path(target.stats) }))
  const valued = rows.filter((r) => r.a != null && r.b != null)
  const empty = rows.filter((r) => r.a == null || r.b == null)
  // Audit v2 (07/12): the measures without data are dimmed rows after the valued ones (« regroupées en bas »), and the
  // two tables share one row count whose rows grow to the panel's height: equal tables, no empty band under them.
  const all = [...valued, ...empty]
  const half = Math.ceil(all.length / 2)
  const cell = 'flex min-w-0 items-center border-b border-rule'
  // One grid per table (auto number columns); the rule runs under every cell, so the column gap is padding.
  const num = 'pl-2 xl:pl-6'

  const table = (list: typeof all) => (
    <section className="grid min-h-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] rounded-lg border border-rule bg-surface px-3.5 py-1.5"
      style={{ gridTemplateRows: `30px repeat(${half}, minmax(28px, auto))` }}>
      <span className={cn(cell, 'text-xs font-semibold text-ink-low')}>{t('statsAvg.progTable.stat')}</span>
      <span className={cn(cell, num, 'justify-end text-xs font-semibold text-ink-low')}>{t('statsAvg.progTable.snapshot', { n: baseIdx + 1 })}</span>
      <span className={cn(cell, num, 'justify-end text-xs font-semibold text-ink-low')}>{t('statsAvg.progTable.snapshot', { n: targetIdx + 1 })}</span>
      <span className={cn(cell, num, 'justify-end text-xs font-semibold text-ink-low')}>{t('statsAvg.progTable.diff')}</span>
      {list.map(({ row, a, b }) => {
        const label = statRowLabel(t, row.id)
        if (a == null || b == null) {
          return [
            <span key={row.id} className={cn(cell, 'gap-1.5 text-[12.5px] text-ink-low xl:text-[13px]')}>{row.icon && <GameIcon kind={row.icon} size={14} label="" />}<span className="py-0.5 leading-tight [overflow-wrap:anywhere]">{label}</span></span>,
            <span key={`${row.id}-a`} className={cn(cell, num, 'justify-end text-[13px] text-ink-low')}>—</span>,
            <span key={`${row.id}-b`} className={cn(cell, num, 'justify-end text-[13px] text-ink-low')}>—</span>,
            <span key={`${row.id}-d`} className={cn(cell, num, 'justify-end text-[12px] text-ink-low')}>{t('statsAvg.progTable.noValue')}</span>,
          ]
        }
        const fmt = row.format ?? ((v: number) => nf(v))
        const diff = b - a
        const good = row.higherIsBetter === false ? diff < 0 : diff > 0
        const bad = row.higherIsBetter === false ? diff > 0 : diff < 0
        return [
          <span key={row.id} className={cn(cell, 'gap-1.5 text-[12.5px] text-ink xl:text-[13px]')}>{row.icon && <GameIcon kind={row.icon} size={14} label="" />}<span className="py-0.5 leading-tight [overflow-wrap:anywhere]">{label}</span></span>,
          <span key={`${row.id}-a`} className={cn(cell, num, 'justify-end text-[13px] tabular-nums text-ink-low')}>{fmt(a)}</span>,
          <span key={`${row.id}-b`} className={cn(cell, num, 'justify-end text-[13px] font-semibold tabular-nums text-ink-hi')}>{fmt(b)}</span>,
          <span key={`${row.id}-d`} className={cn(cell, num, 'justify-end whitespace-nowrap text-[13px] font-semibold tabular-nums', good ? 'text-win' : bad ? 'text-fatale' : 'text-ink-low')}>
            {diff === 0 ? nf(0, 1) : `${good ? '▲' : '▼'} ${diff > 0 ? '+' : ''}${nf(diff, 1)}`}
          </span>,
        ]
      })}
    </section>
  )
  const picker = (value: number, onChange: (i: number) => void, label: string) => (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger aria-label={label} className="h-8 w-auto gap-2 rounded-full border-[var(--series-gold)] px-3 text-[12.5px]"><SelectValue /></SelectTrigger>
      <SelectContent>
        {snapshots.map((s, i) => <SelectItem key={s.id ?? `snap-${i}`} value={String(i)}>{optionLabel(s, i)}</SelectItem>)}
      </SelectContent>
    </Select>
  )

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-[13px] text-ink-low">
        <span>{t('statsAvg.progTable.compareFrom')}</span>
        {picker(baseIdx, setBaseIdx, t('statsAvg.progTable.compareFrom'))}
        <span>{t('statsAvg.progTable.compareTo')}</span>
        {picker(targetIdx, setTargetIdx, t('statsAvg.progTable.compareTo'))}
        <span className="ml-auto">{t('statsAvg.progTable.counts', { valued: valued.length, empty: empty.length })}</span>
      </div>
      {/* Contre-audit (10/12): under 1280 px the second table (the long names of the measures without data) gets more room. */}
      <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:grid-cols-2">
        {table(all.slice(0, half))}
        {all.length > half && table(all.slice(half))}
      </div>
    </div>
  )
}
