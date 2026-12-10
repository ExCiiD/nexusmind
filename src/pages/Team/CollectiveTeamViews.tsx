/**
 * Stats collectives v2 (10/12, DECISIONS 10/12): the team's own figures, over every game played together (flex before
 * Ascend included: a Riot match and its timeline are enough), after the page's shared filters (teamRecapCore).
 *  - RecapView (« Récap »): the KPI band, winrate per side / source / length, the objectives we take, where we play
 *    the early game (heatmap), our gold against theirs, « Écart de gold »;
 *  - GamesView (« Parties »): the session sheets' team figures over every game, and the interactive frieze (an event
 *    opens the recording at that moment, a game its sheet);
 *  - ObjectiveWinrates: Objectifs › « Winrate et gold » (first drake, soul, herald, grubs; gold after nash / elder / trades).
 * Every chart answers one question; nothing is drawn when the games cannot answer it (no timeline: said, never zero).
 */
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Crown, Loader2, Map as MapIcon, RefreshCw, Swords, Target } from 'lucide-react'
import { GameIcon } from '@/components/GameIcon'
import { HeatmapCarousel } from '@/components/team/HeatmapCarousel'
import { GoldDiffChart, GamesFrieze } from '@/components/analyst/ObjectivesView'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AFTER_MIN, TRADE_SEC,
  teamRecap, timelineOfRecord, type GoldAfter, type RecapObjective, type TakenConceded, type TeamGameRecord, type TeamRecap, type WinSplit,
} from '@/lib/teamRecapCore'
import { youtubeAt } from '@/lib/taskRequestsCore'
import { useToast } from '@/hooks/useToast'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'

const card = 'min-w-0 rounded-lg border border-rule bg-surface px-3.5 py-2.5'
const titleCls = 'font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi'
const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)} %`)
const gold = (v: number | null | undefined) => (v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf(Math.abs(Math.round(v)))}`)
/** The winrate scale's colour (fixed across themes). */
const wrTone = (wr: number | null) => (wr == null ? 'bg-rule-strong' : wr >= 55 ? 'bg-wr-high' : wr >= 50 ? 'bg-wr-mid' : wr >= 45 ? 'bg-wr-low' : 'bg-wr-bad')

function Card({ title, hint, children, className, right, spread = false }: { title: string; hint?: string; children: ReactNode; className?: string; right?: ReactNode; /** Spread the blocks over the card's height (no empty band at the bottom). */ spread?: boolean }) {
  return (
    <section aria-label={title} className={cn(card, 'flex flex-col xl:min-h-0', className)}>
      <div className="flex items-baseline gap-2">
        <h3 className={cn(titleCls, 'shrink-0')}>{title}</h3>
        {hint && <span className="min-w-0 truncate text-[11px] text-ink-low" title={hint}>{hint}</span>}
        {right && <span className="ml-auto shrink-0">{right}</span>}
      </div>
      <div className={cn('mt-2 flex min-h-0 flex-1 flex-col', spread && 'justify-around')}>{children}</div>
    </section>
  )
}

/** A winrate as a bar against the 50 % line, its games count beside. */
function WinBar({ label, s, swatch }: { label: ReactNode; s: WinSplit; swatch?: string }) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-cols-[minmax(64px,auto)_minmax(0,1fr)_auto] items-center gap-2 text-xs" data-winbar>
      <span className="flex items-center gap-1.5 truncate text-ink">{swatch && <span aria-hidden className={cn('h-2.5 w-2.5 shrink-0 rounded-sm', swatch)} />}{label}</span>
      <span className="relative h-3 overflow-hidden rounded-sm bg-raised" role="img" aria-label={`${pct(s.winRate)} · ${t('team.v2.games', { count: s.games })}`}>
        {s.winRate != null && <span className={cn('absolute inset-y-0 left-0', wrTone(s.winRate))} style={{ width: `${s.winRate}%` }} />}
        <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-ink-low/70" />
      </span>
      <span className="whitespace-nowrap text-right tabular-nums"><b className="text-ink-hi">{pct(s.winRate)}</b> <span className="text-ink-low">· {s.games}</span></span>
    </div>
  )
}

// ── Récap ────────────────────────────────────────────────────────────────────────────────────────────────────────

function ObjectiveShares({ recap }: { recap: TeamRecap }) {
  const { t } = useTranslation()
  if (!recap.withTimeline) return <p className="text-xs text-ink-low">{t('team.v2.noTimeline')}</p>
  return (
    <div className="flex flex-col gap-1.5" data-objective-shares>
      {recap.objectives.map((o) => {
        const share = o.share == null ? null : o.share * 100
        const top = recap.mostTaken === o.kind
        return (
          <div key={o.kind} className="grid grid-cols-[18px_6.5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs">
            <GameIcon kind={o.kind} size={18} label="" />
            {/* Audit 10/12: the objective's name beside its icon (icons alone read badly). */}
            <span className="truncate text-ink" title={t(`analyst.objectives.kinds.${o.kind}`)}>{t(`analyst.objectives.kinds.${o.kind}`)}</span>
            {/* Ours from the left, theirs from the right: one bar, the split point is our share. */}
            <span className="relative flex h-3.5 overflow-hidden rounded-sm bg-raised" role="img" aria-label={t('team.v2.objectiveAria', { name: t(`analyst.objectives.kinds.${o.kind}`), share: pct(share) })}>
              {share != null && <><span className="h-full bg-side" style={{ width: `${share}%` }} /><span className="h-full flex-1 bg-series-rose/80" /></>}
              <span aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-ground/70" />
            </span>
            <span className="flex w-[118px] items-center justify-end gap-1 whitespace-nowrap tabular-nums">
              {top && <Crown className="h-3 w-3 text-brand" aria-label={t('team.v2.mostTaken')} />}
              <b className="text-ink-hi">{pct(share)}</b>
              <span className="text-ink-low">{nf(o.oursPerGame, 1)} / {nf(o.theirsPerGame, 1)}</span>
            </span>
          </div>
        )
      })}
      <p className="flex items-center gap-3 pt-1 text-[11px] text-ink-low">
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm bg-side" />{t('team.v2.us')}</span>
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm bg-series-rose/80" />{t('team.v2.them')}</span>
        <span className="ml-auto">{t('team.v2.perGameLegend')}</span>
      </p>
    </div>
  )
}

/** Our mean gold and theirs at 10 / 15 / 20 / 25 min: paired bars and the lead, so where the gap opens reads at once. */
function GoldAtMarks({ ours, theirs }: { ours: Array<number | null>; theirs: Array<number | null> }) {
  const { t } = useTranslation()
  // 5 and 30 min join on tall screens (2xl), where the card has the room.
  const marks = [5, 10, 15, 20, 25, 30].filter((m) => ours[m] != null && theirs[m] != null)
  if (!marks.length) return <p className="text-xs text-ink-low">{t('team.v2.noTimeline')}</p>
  const max = Math.max(...marks.flatMap((m) => [ours[m]!, theirs[m]!]))
  const wide = (m: number) => m === 5 || m === 30
  return (
    <div className="flex flex-1 flex-col justify-around gap-1.5" data-gold-at>
      {marks.map((m) => {
        const lead = ours[m]! - theirs[m]!
        return (
          <div key={m} className={cn('grid-cols-[42px_minmax(0,1fr)_64px] items-center gap-2 text-xs', wide(m) ? 'hidden 2xl:grid' : 'grid')}>
            <span className="tabular-nums text-ink-low">{m} min</span>
            <span className="flex flex-col gap-0.5" role="img" aria-label={t('team.v2.goldCurveAria', { m, ours: nf(Math.round(ours[m]!)), theirs: nf(Math.round(theirs[m]!)) })}>
              <span className="flex items-center gap-1.5"><span className="h-2 rounded-sm bg-side" style={{ width: `${(ours[m]! / max) * 82}%` }} /><span className="tabular-nums text-[10.5px] text-ink">{nf(Math.round(ours[m]!))}</span></span>
              <span className="flex items-center gap-1.5"><span className="h-2 rounded-sm bg-series-rose" style={{ width: `${(theirs[m]! / max) * 82}%` }} /><span className="tabular-nums text-[10.5px] text-ink-low">{nf(Math.round(theirs[m]!))}</span></span>
            </span>
            <span className={cn('text-right font-semibold tabular-nums', lead >= 0 ? 'text-win' : 'text-grave')}>{gold(lead)}</span>
          </div>
        )
      })}
      <p className="flex items-center gap-3 text-[11px] text-ink-low">
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm bg-side" />{t('team.v2.us')}</span>
        <span className="flex items-center gap-1"><span aria-hidden className="h-2 w-3 rounded-sm bg-series-rose" />{t('team.v2.them')}</span>
        <span className="ml-auto">{t('team.v2.leadCol')}</span>
      </p>
    </div>
  )
}

/** Winrate by game length: one column per bucket, its height the winrate, the 50 % line across. */
function DurationColumns({ recap }: { recap: TeamRecap }) {
  const { t } = useTranslation()
  return (
    <div className="grid h-full min-h-[92px] grid-cols-4 items-end gap-2" data-duration>
      {recap.byDuration.map((b) => (
        <div key={b.from} className="flex h-full flex-col items-center gap-1 text-[11px]">
          <span className="tabular-nums text-ink-hi">{pct(b.winRate)}</span>
          <span className="relative w-full flex-1 rounded-sm bg-raised" role="img" aria-label={`${b.to == null ? `≥ ${b.from}` : `${b.from}–${b.to}`} min · ${pct(b.winRate)} · ${t('team.v2.games', { count: b.games })}`}>
            {b.winRate != null && <span className={cn('absolute inset-x-0 bottom-0 rounded-sm', wrTone(b.winRate))} style={{ height: `${b.winRate}%` }} />}
            <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-ink-low/70" />
          </span>
          <span className="whitespace-nowrap tabular-nums text-ink-low">{b.to == null ? `${b.from}+` : `${b.from}–${b.to}`}′ · {b.games}</span>
        </div>
      ))}
    </div>
  )
}

export function RecapView({ recap, kpis, sourceHint }: { recap: TeamRecap; kpis: ReactNode; sourceHint?: ReactNode }) {
  const { t } = useTranslation()
  const sideDiff = recap.bySide.blue.winRate != null && recap.bySide.red.winRate != null ? recap.bySide.blue.winRate - recap.bySide.red.winRate : null
  return (
    <div className="flex min-h-full flex-col gap-3 xl:h-full" data-recap-v2>
      {kpis}
      {sourceHint}
      <div className="grid flex-1 gap-3 md:grid-cols-2 xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] xl:grid-rows-[auto_minmax(0,1fr)]">
        <Card spread title={t('team.v2.sides')} hint={sideDiff == null ? undefined : t(sideDiff >= 0 ? 'team.v2.sideBetterBlue' : 'team.v2.sideBetterRed', { pts: Math.abs(Math.round(sideDiff)) })}>
          <div className="flex flex-col gap-2">
            <WinBar label={t('analyst.common.side.blue')} s={recap.bySide.blue} swatch="bg-side" />
            <WinBar label={t('analyst.common.side.red')} s={recap.bySide.red} swatch="bg-series-rose" />
          </div>
          <h4 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-low">{t('team.v2.bySource')}</h4>
          <div className="mt-1 flex flex-col gap-1.5">
            {(['flex', 'scrim', 'tournament'] as const).filter((s) => recap.bySource[s].games > 0).map((s) => <WinBar key={s} label={t(`team.collective.sources.${s}`)} s={recap.bySource[s]} />)}
          </div>
        </Card>
        <Card spread title={t('team.v2.objectives')} hint={recap.mostTaken ? t('team.v2.mostTakenHint', { name: t(`analyst.objectives.kinds.${recap.mostTaken}`) }) : undefined}>
          <ObjectiveShares recap={recap} />
        </Card>
        <HeatmapCarousel heats={recap.heatsBySide} className="md:col-span-2 xl:col-span-1" />
        <Card title={t('team.v2.byDurationTitle')} hint={t('team.v2.byDuration', { avg: recap.avgDurationSec == null ? '—' : `${Math.round(recap.avgDurationSec / 60)} min` })}>
          <div className="min-h-0 flex-1"><DurationColumns recap={recap} /></div>
        </Card>
        <Card title={t('team.v2.goldCurve')} hint={t('team.v2.goldAtHint')} className="min-h-[200px] xl:min-h-0">
          <GoldAtMarks ours={recap.goldCurve.ours} theirs={recap.goldCurve.theirs} />
        </Card>
        <div className="flex min-h-[200px] min-w-0 flex-col md:col-span-2 xl:col-span-1 xl:min-h-0 [&>section]:flex-1 xl:[&>section]:min-h-0 xl:[&_.relative]:!min-h-[90px]" data-gold-gap>
          <GoldDiffChart curve={recap.goldGap} side="both" fill title={t('team.v2.goldGap')} />
        </div>
      </div>
    </div>
  )
}

/**
 * Audit 10/12 (I-10.7): what a team sees before its first « Actualiser » (or with figures computed before v2): one clear
 * invitation, what the calculation brings and how long it takes, instead of empty cards, « 0 partie » or the old curve.
 */
export function FirstRunInvite({ onRefresh, loading, disabled, stale = false, className }: { onRefresh: () => void; loading: boolean; disabled?: boolean; /** Figures exist, computed before the team stats. */ stale?: boolean; className?: string }) {
  const { t } = useTranslation()
  const items = [
    { icon: <Target className="h-4 w-4" aria-hidden />, key: 'recap' },
    { icon: <Swords className="h-4 w-4" aria-hidden />, key: 'games' },
    { icon: <MapIcon className="h-4 w-4" aria-hidden />, key: 'objectives' },
  ] as const
  return (
    <section className={cn('flex flex-col items-center justify-center gap-4 rounded-lg border border-brand/35 bg-brand/[0.05] px-6 py-8 text-center', className)} data-state={stale ? 'needs-refresh' : 'first-run'} aria-labelledby="first-run-title">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand/15 text-brand" aria-hidden><RefreshCw className="h-5 w-5" /></span>
      <div className="max-w-xl">
        <h3 id="first-run-title" className="font-display text-lg font-bold text-ink-hi">{t(stale ? 'team.v2.firstRun.staleTitle' : 'team.v2.firstRun.title')}</h3>
        <p className="mt-1 text-sm text-ink">{t(stale ? 'team.v2.firstRun.staleBody' : 'team.v2.firstRun.body')}</p>
      </div>
      <ul className="grid w-full max-w-2xl gap-2 text-left sm:grid-cols-3">
        {items.map((x) => (
          <li key={x.key} className="flex items-start gap-2 rounded-md border border-rule bg-surface px-3 py-2">
            <span className="mt-0.5 shrink-0 text-brand">{x.icon}</span>
            <span className="min-w-0"><span className="block text-xs font-semibold text-ink-hi">{t(`team.v2.firstRun.${x.key}.title`)}</span><span className="block text-[11px] leading-snug text-ink-low">{t(`team.v2.firstRun.${x.key}.body`)}</span></span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onRefresh} disabled={loading || disabled}
        className="flex h-9 items-center gap-2 rounded-md bg-brand px-4 text-sm font-semibold text-ground hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link focus-visible:ring-offset-2 disabled:opacity-60">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RefreshCw className="h-4 w-4" aria-hidden />}
        {t('team.v2.firstRun.cta')}
      </button>
      <p className="text-[11px] text-ink-low">{t('team.v2.firstRun.time')}</p>
    </section>
  )
}

// ── Objectifs › Winrate et gold ──────────────────────────────────────────────────────────────────────────────────

/** Taken vs conceded: two bars on one scale, so the gap between them is the objective's weight on the result. */
function TakenVsConceded({ label, icon, s }: { label: string; icon: ReactNode; s: TakenConceded }) {
  const { t } = useTranslation()
  const gap = s.taken.winRate != null && s.conceded.winRate != null ? s.taken.winRate - s.conceded.winRate : null
  return (
    <div className="rounded-md border border-rule/70 px-2.5 py-2" data-taken-conceded>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-hi">{icon}{label}
        {gap != null && <span className={cn('ml-auto tabular-nums', gap >= 0 ? 'text-win' : 'text-grave')}>{gap >= 0 ? '+' : '−'}{Math.abs(Math.round(gap))} pts</span>}
      </div>
      <div className="mt-1.5 flex flex-col gap-1">
        <WinBar label={t('team.v2.taken')} s={s.taken} />
        <WinBar label={t('team.v2.conceded')} s={s.conceded} />
      </div>
    </div>
  )
}

function GoldAfterTile({ label, icon, g, hint }: { label: string; icon: ReactNode; g: GoldAfter; hint: string }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col justify-center rounded-md border border-rule/70 px-2.5 py-2" title={hint} data-gold-after>
      <div className="flex items-center gap-1.5 text-xs text-ink"><span className="flex shrink-0 items-center gap-0.5">{icon}</span><span className="min-w-0">{label}</span></div>
      <p className="mt-1 flex items-baseline gap-1.5 tabular-nums">
        <span className="text-lg font-bold text-ink-hi">{gold(g.gained)}</span><span className="text-xs text-ink-low">{t('team.v2.goldUnit')}</span>
        <span className="ml-auto text-[11px] text-ink-low">{t('team.v2.times', { count: g.count })}</span>
      </p>
      <p className="text-[11px] tabular-nums text-ink-low">{t('team.v2.swing')} <span className={cn(g.swing == null ? '' : g.swing >= 0 ? 'text-win' : 'text-grave')}>{gold(g.swing)}</span></p>
    </div>
  )
}

export function ObjectiveWinrates({ recap }: { recap: TeamRecap }) {
  const { t } = useTranslation()
  if (!recap.withTimeline) return <p className="p-4 text-sm text-ink-low">{t('team.v2.noTimeline')}</p>
  const icon = (k: RecapObjective) => <GameIcon kind={k} size={16} label="" />
  return (
    <div className="grid gap-3 min-[1700px]:h-full min-[1700px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" data-objective-winrates>
      <section aria-label={t('team.v2.wrWhen')} className={cn(card, 'flex flex-col')}>
        <h3 className={titleCls}>{t('team.v2.wrWhen')}</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-2 min-[1700px]:grid-cols-2">
          <TakenVsConceded label={t('team.v2.firstDragon')} icon={icon('dragon')} s={recap.firstDragon} />
          <TakenVsConceded label={t('team.v2.soul')} icon={icon('dragon')} s={recap.soul} />
          <TakenVsConceded label={t('team.v2.herald')} icon={icon('herald')} s={recap.herald} />
          <TakenVsConceded label={t('team.v2.grubs')} icon={icon('grubs')} s={recap.grubs} />
        </div>
        <h4 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-low">{t('team.v2.grubsByCount')}</h4>
        <div className="mt-1 grid h-[92px] grid-cols-4 items-end gap-2 min-[1700px]:h-auto min-[1700px]:min-h-[92px] min-[1700px]:flex-1" data-grubs-count>
          {recap.grubs.byCount.map((b, n) => (
            <div key={n} className="flex h-full flex-col items-center gap-1 text-[11px]">
              <span className="tabular-nums text-ink-hi">{pct(b.winRate)}</span>
              <span className="relative w-full flex-1 rounded-sm bg-raised" role="img" aria-label={t('team.v2.grubsAria', { n, wr: pct(b.winRate), count: b.games })}>
                {b.winRate != null && <span className={cn('absolute inset-x-0 bottom-0 rounded-sm', wrTone(b.winRate))} style={{ height: `${b.winRate}%` }} />}
                <span aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-ink-low/70" />
              </span>
              <span className="whitespace-nowrap tabular-nums text-ink-low">{t('team.v2.grubsN', { count: n })} · {b.games}</span>
            </div>
          ))}
        </div>
        <h4 className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-low">{t('team.v2.firsts')}</h4>
        <div className="mt-1 flex flex-col gap-1.5">
          <WinBar label={t('team.v2.firstBloodUs')} s={recap.firstBlood.taken} />
          <WinBar label={t('team.v2.firstBloodThem')} s={recap.firstBlood.conceded} />
          <WinBar label={t('team.v2.firstTowerUs')} s={recap.firstTower.taken} />
          <WinBar label={t('team.v2.firstTowerThem')} s={recap.firstTower.conceded} />
        </div>
      </section>
      <section aria-label={t('team.v2.goldAfter')} className={cn(card, 'flex flex-col')}>
        <h3 className={titleCls}>{t('team.v2.goldAfter')}</h3>
        <p className="mt-0.5 text-[11px] text-ink-low">{t('team.v2.goldAfterHint', { min: AFTER_MIN })}</p>
        <div className="mt-2 grid grid-cols-2 gap-2 lg:grid-cols-4 min-[1700px]:flex-1 min-[1700px]:grid-cols-1 min-[1700px]:grid-rows-4">
          <GoldAfterTile label={t('team.v2.afterBaron')} icon={icon('baron')} g={recap.afterBaron} hint={t('team.v2.goldAfterHint', { min: AFTER_MIN })} />
          <GoldAfterTile label={t('team.v2.afterElder')} icon={icon('elder')} g={recap.afterElder} hint={t('team.v2.goldAfterHint', { min: AFTER_MIN })} />
          <GoldAfterTile label={t('team.v2.tradeBaronElder')} icon={<>{icon('baron')}<span className="text-ink-low">↔</span>{icon('elder')}</>} g={recap.tradeBaronForElder} hint={t('team.v2.tradeHint', { sec: TRADE_SEC })} />
          <GoldAfterTile label={t('team.v2.tradeElderBaron')} icon={<>{icon('elder')}<span className="text-ink-low">↔</span>{icon('baron')}</>} g={recap.tradeElderForBaron} hint={t('team.v2.tradeHint', { sec: TRADE_SEC })} />
        </div>
      </section>
    </div>
  )
}

// ── Parties: the frieze ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Where an event of a game opens: this PC's recording at that game time, else a teammate's YouTube POV at that time,
 * else the game's sheet. `povOwners` = the group's user ids of the game's roster (for their POV links).
 */
export function useGameLinks(povOwners: (r: TeamGameRecord) => string[], people?: { nameOf: (memberId: string) => string | null; isMe: (memberId: string) => boolean }) {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { t } = useTranslation()
  const [shown, setShown] = useState<TeamGameRecord | null>(null)
  // Audit 10/12 (I-10.8): a game opens ITS sheet. A team session's game: the session page on that game (?match=); any
  // other game (flex outside a session): the game's sheet here, from its record (it opened the personal /stats page).
  const openGame = (r: TeamGameRecord) => {
    if (r.sessionId && r.matchId) navigate(`/team-sessions/${encodeURIComponent(r.sessionId)}?match=${encodeURIComponent(r.matchId)}`)
    else setShown(r)
  }
  const openEvent = async (r: TeamGameRecord, atSec: number) => {
    if (r.matchId) {
      const local = await window.api.findGameByMatch?.(r.matchId).catch(() => null)
      if (local?.recordingId && local.hasVideo) { navigate(`/record/${encodeURIComponent(local.recordingId)}?at=${Math.max(0, Math.round(atSec))}`); return }
      for (const owner of povOwners(r)) {
        const links = await window.api.gameVodLinks?.(owner, [r.matchId]).catch(() => [])
        const video = links?.find((l: { youtubeVideoId?: string | null }) => l.youtubeVideoId)?.youtubeVideoId
        if (video) { window.open(youtubeAt(video, atSec), '_blank', 'noopener'); return }
      }
    }
    toast({ title: t('team.v2.noRecording'), description: t('team.v2.noRecordingBody') })
    openGame(r)
  }
  const sheet = (
    <GameSheetDialog record={shown} onClose={() => setShown(null)} nameOf={people?.nameOf} isMe={people?.isMe}
      onOpenEvent={(atSec) => { if (shown) void openEvent(shown, atSec) }}
      onOpenStats={(matchId) => { setShown(null); navigate(`/stats/${encodeURIComponent(matchId)}`) }} />
  )
  return { openGame, openEvent, sheet }
}

const SHEET_KINDS = ['dragon', 'grubs', 'herald', 'baron', 'elder', 'tower'] as const

/** A game's sheet (a game outside any team session): result, roster, objectives taken / conceded, its frieze, its gold gap. */
function GameSheetDialog({ record: r, onClose, nameOf, isMe, onOpenEvent, onOpenStats }: {
  record: TeamGameRecord | null
  onClose: () => void
  nameOf?: (memberId: string) => string | null
  isMe?: (memberId: string) => boolean
  onOpenEvent: (atSec: number) => void
  onOpenStats: (matchId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const recap = useMemo(() => (r ? teamRecap([r]) : null), [r])
  const timeline = useMemo(() => (r?.hasTimeline ? timelineOfRecord(r) : null), [r])
  if (!r || !recap) return <Dialog open={false} onOpenChange={() => onClose()} />
  const count = (kind: string, ours: boolean) => r.events.filter((e) => e.kind === kind && e.ours === ours).reduce((n, e) => n + (e.kind === 'grubs' ? e.count ?? 1 : 1), 0)
  const when = r.playedAt ? new Date(r.playedAt).toLocaleString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null
  const mine = r.matchId && r.roster.some((p) => isMe?.(p.memberId))
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto" data-game-sheet>
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-baseline gap-x-3">
            <span className={r.win ? 'text-win' : 'text-grave'}>{t(r.win ? 'team.v2.sheet.win' : 'team.v2.sheet.loss')}</span>
            <span className="text-ink-hi">{r.opponentName ? t('team.v2.sheet.vs', { name: r.opponentName }) : t(`team.collective.sources.${r.source}`)}</span>
          </DialogTitle>
          <DialogDescription className="tabular-nums">
            {[when, t(`team.collective.sources.${r.source}`), t(`analyst.common.side.${r.side}`), `${Math.floor(r.durationSec / 60)}:${String(r.durationSec % 60).padStart(2, '0')}`].filter(Boolean).join(' · ')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5" aria-label={t('team.v2.sheet.roster')}>
          {r.roster.map((p) => (
            <span key={p.memberId} className="rounded-md border border-rule bg-surface px-2 py-1 text-xs">
              <span className="font-semibold text-ink-hi">{nameOf?.(p.memberId) ?? '—'}</span>
              {p.role && <span className="ml-1.5 text-ink-low">{t(`team.pool.board.role.${p.role.toUpperCase()}`, { defaultValue: p.role })}</span>}
            </span>
          ))}
        </div>
        {r.hasTimeline ? (
          <>
            <table className="w-full text-xs" aria-label={t('team.v2.sheet.objectives')}>
              <thead><tr className="text-ink-low"><th className="py-1 text-left font-medium">{t('team.v2.sheet.objectives')}</th>{SHEET_KINDS.map((k) => <th key={k} className="py-1 text-center font-medium" title={t(`analyst.objectives.kinds.${k}`)}><span className="inline-flex"><GameIcon kind={k} size={16} label={t(`analyst.objectives.kinds.${k}`)} /></span></th>)}</tr></thead>
              <tbody className="tabular-nums">
                <tr><td className="py-1 text-ink">{t('team.v2.sheet.us')}</td>{SHEET_KINDS.map((k) => <td key={k} className="py-1 text-center font-semibold text-ink-hi">{count(k, true)}</td>)}</tr>
                <tr><td className="py-1 text-ink">{t('team.v2.sheet.them')}</td>{SHEET_KINDS.map((k) => <td key={k} className="py-1 text-center text-ink">{count(k, false)}</td>)}</tr>
              </tbody>
            </table>
            {timeline && <GamesFrieze games={[timeline]} pageSize={1} onOpenEvent={(_, atSec) => onOpenEvent(atSec)} />}
            <div className="min-h-[180px]"><GoldDiffChart curve={recap.goldGap} side="both" title={t('team.v2.goldGap')} /></div>
          </>
        ) : <p className="text-sm text-ink-low">{t('team.v2.noTimeline')}</p>}
        {mine && r.matchId && (
          <div className="flex justify-end">
            <button type="button" onClick={() => onOpenStats(r.matchId!)} className="h-8 rounded-md border border-rule-strong px-3 text-xs font-medium text-ink-hi hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('team.v2.sheet.myStats')}</button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function GamesFriezeV2({ records, povOwners, nameOf, isMe }: { records: TeamGameRecord[]; povOwners: (r: TeamGameRecord) => string[]; nameOf?: (memberId: string) => string | null; isMe?: (memberId: string) => boolean }) {
  const byKey = useMemo(() => new Map(records.map((r) => [r.key, r])), [records])
  const games = useMemo(() => [...records].filter((r) => r.hasTimeline).sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0)).map(timelineOfRecord), [records])
  const { openGame, openEvent, sheet } = useGameLinks(povOwners, nameOf && isMe ? { nameOf, isMe } : undefined)
  return (
    <>
      <GamesFrieze games={games} fit
        onOpenGame={(id) => { const r = byKey.get(id); if (r) openGame(r) }}
        onOpenEvent={(id, atSec) => { const r = byKey.get(id); if (r) void openEvent(r, atSec) }} />
      {sheet}
    </>
  )
}

/** « Parties »: what the games cover (sources, timelines), then the team sheet or the frieze. */
export function GamesCoverage({ records }: { records: TeamGameRecord[] }) {
  const { t } = useTranslation()
  const n = records.length
  const withTl = records.filter((r) => r.hasTimeline).length
  const sessions = new Set(records.map((r) => r.sessionId).filter(Boolean)).size
  const by = (s: TeamGameRecord['source']) => records.filter((r) => r.source === s).length
  return (
    <p className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-low" data-coverage>
      <span>{t('team.v2.coverage', { count: n, flex: by('flex'), scrim: by('scrim'), tournament: by('tournament') })}</span>
      <span>{t('team.v2.coverageTimeline', { n: withTl, sessions })}</span>
      {n > withTl && <span className="text-ink" title={t('team.v2.noTimelineWhy')}>{t('team.v2.coverageMissing', { count: n - withTl })}</span>}
    </p>
  )
}

export type { WinSplit }
