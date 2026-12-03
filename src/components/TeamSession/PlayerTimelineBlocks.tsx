import { useEffect, useMemo, useState } from 'react'
import { GameIcon } from '@/components/GameIcon'
import { dragonElementOf, gameIconKindOf } from '@/lib/gameIconCore'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useUrlParam } from '@/hooks/useUrlParam'
import { ChevronDown, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Highlight, HighlightId, LaneSide, LaneSnap, ObjectiveEvent, ObjectiveLine, PlayerEvent, PlayerExtras, SessionExtras } from '@/lib/playerSessionStatsCore'
import { localGameIdOf, localGamesByMatch, needsMatchLookup } from '@/lib/vodResolve'
import { groupEvents, groupKills, mmss, participationPct, seriesRuns, summarizeEvents, vodHref, zonesOf } from '@/lib/playerSheetView'
import { eventPills } from '@/lib/ruleView'
import { RulePills } from './RuleParts'
import { useGameLabel } from './gameLabel'
import { KeyValues, Section, WhyEmpty, num, signed, tone, kfmt, panel, useIndivView, useReason, type IndivCtx } from './PlayerIndivBlocks'
import { nf } from '@/lib/format'
import { usePovReplay } from './sessionPov'

/* ── VOD: « Revoir » ── */

/** Local history (Game.matchId → Game.id), read once and kept for a minute: only needed to find a team game's recording. */
let historyCache: { at: number; map: Promise<Map<string, string>> } | null = null
function localHistoryByMatch(): Promise<Map<string, string>> {
  if (!historyCache || Date.now() - historyCache.at > 60_000) {
    const get = window.api?.getGameHistory
    historyCache = { at: Date.now(), map: (get ? get(5000) : Promise.resolve([])).then((rows) => localGamesByMatch(rows ?? [])).catch(() => new Map<string, string>()) }
  }
  return historyCache.map
}

/**
 * Recording id of each sheet game (local library), null when the game has no recording on this PC: the button then says why.
 * Team games go through their Riot match id (src/lib/vodResolve.ts), solo games are already local games.
 */
export function useRecordings(gameIds: string[], matchIdOf?: Record<string, string>): Record<string, string | null> {
  const key = [...new Set(gameIds)].sort().join('|')
  const [map, setMap] = useState<Record<string, string | null>>({})
  useEffect(() => {
    let alive = true
    const ids = key ? key.split('|') : []
    const get = window.api?.getRecording
    if (!get) { setMap(Object.fromEntries(ids.map((id) => [id, null]))); return }
    void (async () => {
      const byMatch = needsMatchLookup(ids, matchIdOf) ? await localHistoryByMatch() : null
      const rows = await Promise.all(ids.map(async (id) => {
        const local = localGameIdOf(id, matchIdOf, byMatch)
        return [id, local ? (await get(local).catch(() => null))?.id ?? null : null] as const
      }))
      if (alive) setMap(Object.fromEntries(rows))
    })()
    return () => { alive = false }
  }, [key, matchIdOf])
  return map
}

export function ReviewButton({ recordingId, seekSec, clock, game, gameId }: { recordingId: string | null | undefined; seekSec: number; clock: string; game: number; gameId?: string }) {
  const { t } = useTranslation()
  const label = t('playerSheet.reviewAria', { clock, n: game })
  const pov = usePovReplay()
  if (pov && gameId) {
    // Another player's sheet: their POV on YouTube (03/12), never this PC's recording of my own game.
    const found = pov.povOf(gameId)
    if (!found) {
      return <span title={t('pov.noPov')} className="inline-flex cursor-not-allowed"><Button size="sm" variant="outline" disabled aria-label={`${label} — ${t('pov.noPov')}`} className="h-6 px-2 text-[11px]">{t('playerSheet.review')}</Button></span>
    }
    return <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" aria-label={label} onClick={() => pov.play(found, seekSec, `G${game} · ${clock}`)}>{t('playerSheet.review')}</Button>
  }
  if (!recordingId) {
    // A disabled button gets no hover in Chromium: the wrapper carries the tooltip.
    return <span title={t('playerSheet.noVod')} className="inline-flex cursor-not-allowed"><Button size="sm" variant="outline" disabled aria-label={`${label} — ${t('playerSheet.noVod')}`} className="h-6 px-2 text-[11px]">{t('playerSheet.review')}</Button></span>
  }
  return (
    <Button asChild size="sm" variant="outline" className="h-6 px-2 text-[11px]">
      <Link to={vodHref(recordingId, seekSec)} aria-label={label}>{t('playerSheet.review')}</Link>
    </Button>
  )
}

/* ── Deaths and kills of the timeline ── */

function EventRow({ e, kind, recordingId, showGame }: { e: PlayerEvent; kind: 'death' | 'kill'; recordingId: string | null | undefined; showGame: boolean }) {
  const { t } = useTranslation()
  const gl = useGameLabel()
  const who = e.otherChampion
    ? t(kind === 'death' ? 'playerSheet.killedBy' : 'playerSheet.victim', { champion: e.otherChampion })
    : t('playerSheet.executed')
  return (
    <li className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[13px]">
      <span className="w-11 tabular-nums text-ink-low">{e.clock}</span>
      {showGame && <span className="text-xs font-semibold text-hextech-gold">{gl.of(e.gameIndex)}</span>}
      <span className="text-hextech-text">{e.zone ? t(`playerSheet.zone.${e.zone}`) : t('playerSheet.zoneUnknown')}</span>
      <span className="text-hextech-text-dim">{who}{e.assisters > 0 ? ` · ${t('playerSheet.assisters', { count: e.assisters })}` : ''}</span>
      {e.isolated === true && <span className="rounded bg-hextech-red/15 px-1.5 font-mono text-xs font-bold uppercase text-hextech-red">{t('playerSheet.isolatedBadge')}</span>}
      {e.isolated === null && <span className="rounded bg-hextech-elevated px-1.5 font-mono text-xs uppercase text-hextech-text-dim">{t('playerSheet.positionUnknown')}</span>}
      {/* 03/12: a death in a fight or with an ally near (Engine's reason; « seul » is the isolated badge above). */}
      {kind === 'death' && (e.reason === 'fight' || e.reason === 'ally-near') && <span className="rounded bg-hextech-elevated px-1.5 font-mono text-xs uppercase text-hextech-text-dim">{t(`teamCollective.deathReason.${e.reason}`)}</span>}
      <span className="ml-auto"><ReviewButton recordingId={recordingId} seekSec={e.vodSeekSec} clock={e.clock} game={e.gameIndex} gameId={e.gameId} /></span>
    </li>
  )
}

function EventList({ title, events, kind, rec, showGame, note }: { title: string; events: PlayerEvent[]; kind: 'death' | 'kill'; rec: Record<string, string | null>; showGame: boolean; note?: string }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-1">
      {title && (
        <h4 className="flex items-baseline gap-2 text-xs text-ink-low">
          {title}<span className="font-semibold text-ink-hi">{events.length}</span>
        </h4>
      )}
      {events.length === 0
        ? <p className="text-xs text-hextech-text-dim">{t('playerSheet.noneListed')}</p>
        : <ul className="divide-y divide-hextech-border-dim/60" aria-label={title || t('playerSheet.killsIsolatedTitle')}>{events.map((e) => <EventRow key={`${e.gameId}-${e.atSec}`} e={e} kind={kind} recordingId={rec[e.gameId]} showGame={showGame} />)}</ul>}
      {note && <p className="text-[11px] text-hextech-text-dim">{note}</p>}
    </div>
  )
}

/** Deaths before 14:00, isolated deaths after, isolated kills — each with its clock, zone, killer and a « Review » button. */
/** `part` (player sheet, 02/12): the deaths or the isolated kills alone; both without it. */
export function EventsBlock(ctx: IndivCtx & { part?: 'deaths' | 'kills' }) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const deathEvents = (single ? g?.deathEvents : ctx.indiv?.deathEvents) ?? null
  const killEvents = (single ? g?.killEvents : ctx.indiv?.killEvents) ?? null
  const deaths = useMemo(() => groupEvents(deathEvents), [deathEvents])
  const kills = useMemo(() => groupKills(killEvents), [killEvents])
  const rec = useRecordings([...(deathEvents ?? []), ...(killEvents ?? [])].map((e) => e.gameId), ctx.gameMatchIds)
  const summary = single ? summarizeEvents(deathEvents) : tot?.deaths ?? summarizeEvents(deathEvents)
  const zones = zonesOf(summary)
  return (
    <Section title={t(ctx.part === 'kills' ? 'playerSheet.killsIsolatedTitle' : ctx.part === 'deaths' ? 'playerSheet.deathsTitle' : 'playerSheet.eventsTitle')}>
      {!deaths || !kills ? (
        ctx.part === 'kills' ? null : <WhyEmpty text={reason?.text ?? t('playerSheet.noEvents')} />
      ) : (
        <div className="space-y-3">
          {ctx.part !== 'kills' && <EventList title={t('playerSheet.deathsEarlyTitle')} events={deaths.early} kind="death" rec={rec} showGame={!single} />}
          {ctx.part !== 'kills' && <EventList title={t('playerSheet.deathsLateTitle')} events={deaths.isolatedLate} kind="death" rec={rec} showGame={!single}
            note={deaths.unknownLate.length > 0 ? t('playerSheet.unknownLate', { count: deaths.unknownLate.length }) : undefined} />}
          {ctx.part !== 'deaths' && <EventList title={ctx.part === 'kills' ? '' : t('playerSheet.killsIsolatedTitle')} events={kills.isolated} kind="kill" rec={rec} showGame={!single}
            note={kills.unknown.length > 0 ? t('playerSheet.unknownKills', { count: kills.unknown.length }) : undefined} />}
          {ctx.part !== 'kills' && zones.length > 0 && (
            <p className="text-[11px] text-hextech-text-dim">
              <span className="font-semibold uppercase tracking-wider">{t('playerSheet.deathZones')}</span>{' '}
              {zones.map(([z, n]) => `${t(`playerSheet.zone.${z}`)} ×${n}`).join(' · ')}
            </p>
          )}
        </div>
      )}
    </Section>
  )
}

/* ── Gaps against the lane opponent: per-minute curve and @10 / @15 ── */

type DiffKey = 'gold' | 'xp' | 'cs'
const DIFF_KEYS: DiffKey[] = ['gold', 'xp', 'cs']
const W = 640, H = 130, PAD = { l: 44, r: 10, t: 10, b: 22 }

function DiffChart({ values, label, note }: { values: Array<number | null>; label: string; note?: string }) {
  const { t } = useTranslation()
  const runs = seriesRuns(values)
  const known = runs.flat()
  if (known.length === 0) return <p className="text-xs text-hextech-text-dim">{t('playerSheet.diffNoData')}</p>
  const maxAbs = Math.max(...known.map((p) => Math.abs(p.value)), 1)
  const last = Math.max(values.length - 1, 1)
  const x = (m: number) => PAD.l + (m / last) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - (v + maxAbs) / (2 * maxAbs)) * (H - PAD.t - PAD.b)
  const at = (m: number) => (m < values.length ? values[m] : null)
  const summary = t('playerSheet.diffChartAria', { metric: label, count: known.length, min: Math.min(...known.map((p) => p.value)).toFixed(0), max: Math.max(...known.map((p) => p.value)).toFixed(0), at10: num(at(10)), at15: num(at(15)) })
  const ticks = Array.from({ length: Math.floor(last / 5) + 1 }, (_, i) => i * 5)
  return (
    <div className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} tabIndex={0}
        className="max-h-[240px] w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <line x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="rgba(255,255,255,0.35)" />
        <text x={PAD.l - 6} y={y(0)} textAnchor="end" dominantBaseline="middle" className="fill-hextech-text-dim font-mono text-xs">0</text>
        <text x={PAD.l - 6} y={y(maxAbs)} textAnchor="end" dominantBaseline="middle" className="fill-hextech-text-dim font-mono text-xs">+{Math.round(maxAbs)}</text>
        <text x={PAD.l - 6} y={y(-maxAbs)} textAnchor="end" dominantBaseline="middle" className="fill-hextech-text-dim font-mono text-xs">−{Math.round(maxAbs)}</text>
        {[10, 15].filter((m) => m <= last).map((m) => <line key={m} x1={x(m)} x2={x(m)} y1={PAD.t} y2={H - PAD.b} stroke="rgba(212,162,76,0.5)" strokeDasharray="3 3" />)}
        {ticks.map((m) => <text key={m} x={x(m)} y={H - 8} textAnchor="middle" className="fill-hextech-text-dim font-mono text-xs">{m}′</text>)}
        {runs.map((run, i) => run.length === 1
          ? <circle key={i} cx={x(run[0].minute)} cy={y(run[0].value)} r={2.5} fill="#D4A24C" />
          : <polyline key={i} fill="none" stroke="#D4A24C" strokeWidth={2} strokeLinejoin="round" points={run.map((p) => `${x(p.minute).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')} />)}
      </svg>
      <details className="text-xs">
        <summary className="cursor-pointer rounded text-hextech-text-dim hover:text-hextech-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">{t('playerSheet.diffTable')}{note && <span className="float-right text-ink-low">{note}</span>}</summary>
        <div className="mt-2">
          <table className="w-full">
            <thead className="text-xs uppercase tracking-wider text-hextech-text-dim">
              <tr><th scope="col" className="px-2 py-1 text-left font-semibold">{t('playerSheet.minute')}</th><th scope="col" className="px-2 py-1 text-right font-semibold">{label}</th></tr>
            </thead>
            <tbody className="divide-y divide-hextech-border-dim/40">
              {values.map((v, m) => (
                <tr key={m}><th scope="row" className="px-2 py-1 text-left font-mono font-normal text-hextech-text">{m}′</th><td className={cn('px-2 py-1 text-right font-mono tabular-nums', tone(v))}>{signed(v, (n) => String(Math.round(n)))}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

/** The gaps against the lane opponent at 10, at 15 and at the end of the game (the end from the match, no timeline needed). */
function LaneGaps({ at10, at15, end }: { at10: LaneSnap | null; at15: LaneSnap | null; end: { goldDiff: number | null; xpDiff: number | null } | null }) {
  const { t } = useTranslation()
  const rows: Array<{ k: keyof LaneSide; label: string; end: number | null }> = [
    { k: 'gold', label: t('playerSheet.gapGold'), end: end?.goldDiff ?? null },
    { k: 'xp', label: t('playerSheet.gapXp'), end: end?.xpDiff ?? null },
    { k: 'cs', label: t('playerSheet.gapCs'), end: null },
  ]
  const diff = (s: LaneSnap | null, k: keyof LaneSide) => s?.diff?.[k] ?? null
  const cell = (v: number | null, key: string) => <td key={key} className={cn('px-2 text-right tabular-nums', tone(v))}>{signed(v, (n) => String(Math.round(n)))}</td>
  const level = (s: LaneSnap | null) => (s ? `${num(s.player.level)} vs ${s.opponent ? num(s.opponent.level) : '—'}` : '—')
  return (
    <table className="w-full text-[13px] text-ink">
      <thead className="t-colhead">
        <tr className="h-7">
          <th scope="col" className="px-2 text-left font-semibold"><span className="sr-only">{t('playerSheet.metric')}</span></th>
          {(['at10', 'at15', 'atEnd'] as const).map((k) => <th key={k} scope="col" className="px-2 text-right font-semibold">{t(`teamSessions.detail.indiv.${k}`)}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-hextech-border-dim">
        {rows.map((r) => (
          <tr key={r.k} className="h-[30px]"><th scope="row" className="px-2 text-left font-medium">{r.label}</th>{cell(diff(at10, r.k), '10')}{cell(diff(at15, r.k), '15')}{cell(r.end, 'e')}</tr>
        ))}
        <tr className="h-[30px]"><th scope="row" className="px-2 text-left font-medium">{t('playerSheet.level')}</th><td className="px-2 text-right tabular-nums">{level(at10)}</td><td className="px-2 text-right tabular-nums">{level(at15)}</td><td className="px-2 text-right text-ink-low">—</td></tr>
      </tbody>
    </table>
  )
}

export function LaneDiffBlock(ctx: IndivCtx) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  // In the URL (?diff=xp): coming back from the VOD restores it.
  const [key, setKey] = useUrlParam<DiffKey>('diff', 'gold', DIFF_KEYS)
  const series = (single ? g?.diffSeries : tot?.diffSeries) ?? null
  const lane = (single ? g?.laneSummary : tot?.laneSummary) ?? null
  const label = t(`playerSheet.diff.${key}`)
  // The @10 / @15 gaps of the lane report, else the timeline's own (vsOpponent); the end from the match.
  const opp = single ? g?.vsOpponent ?? null : tot
  const snap = (w: 'at10' | 'at15'): LaneSnap | null => lane?.[w] ?? (opp?.[w] && (opp[w].goldDiff != null || opp[w].xpDiff != null)
    ? { player: { cs: null, gold: null, xp: null, level: null }, opponent: null, diff: { cs: null, gold: opp[w].goldDiff, xp: opp[w].xpDiff, level: null } } as unknown as LaneSnap
    : null)
  const at10 = snap('at10'), at15 = snap('at15'), end = opp?.end ?? null
  const hasGaps = !!(at10 || at15 || end?.goldDiff != null || end?.xpDiff != null)
  return (
    <>
    <Section title={t('playerSheet.diffTitle')} detail={t('playerSheet.diffDetail')}
      right={series && (
        <div role="radiogroup" aria-label={t('playerSheet.metric')} className="inline-flex gap-1 rounded-md border border-hextech-border-dim bg-hextech-dark p-0.5">
          {DIFF_KEYS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={k === key} onClick={() => setKey(k)}
              className={cn('rounded px-2 py-0.5 font-mono text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', k === key ? 'bg-hextech-gold text-hextech-black' : 'text-hextech-text hover:bg-hextech-elevated')}>{t(`playerSheet.diff.${k}`)}</button>
          ))}
        </div>
      )}>
      {series ? <DiffChart values={series[key]} label={label} note={hasGaps ? [lane ? t(`playerSheet.laneSource.${lane.source}`) : '', !single ? t('playerSheet.meanNote') : ''].filter(Boolean).join(' · ') : undefined} />
        : <WhyEmpty text={reason?.text ?? t('playerSheet.diffNoSeries')} />}
    </Section>
    <section className={cn(panel, 'space-y-1')} aria-label={t('playerSheet.gapsTitle')}>
      {hasGaps ? <LaneGaps at10={at10} at15={at15} end={end} /> : <WhyEmpty text={series ? t('playerSheet.noLane') : reason?.text ?? t('playerSheet.noLane')} />}
    </section>
    </>
  )
}

/* ── Objectives ── */

function ObjectiveRow({ line, active, onToggle }: { line: ObjectiveLine; active: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const pct = participationPct(line)
  return (
    <tr className={cn('h-[30px]', active && 'bg-hextech-gold/10')}>
      <th scope="row" className="px-1 text-left font-medium">
        <button type="button" onClick={onToggle} aria-pressed={active} title={t(active ? 'playerSheet.objFilterClear' : 'playerSheet.objFilterHint')}
          className={cn('w-full rounded px-1 py-1 text-left hover:text-hextech-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', active && 'text-hextech-gold')}>
          {gameIconKindOf(line.kind) ? <GameIcon kind={gameIconKindOf(line.kind)!} size={18} label={t(`playerSheet.obj.${line.kind}`)} /> : t(`playerSheet.obj.${line.kind}`)}
        </button>
      </th>
      <td className="border-l border-hextech-border-dim px-2 text-right font-mono tabular-nums text-hextech-text-bright">{line.participated}{pct != null && <span className="ml-1 text-hextech-text-dim">({pct} %)</span>}</td>
      <td className="px-2 text-right font-mono tabular-nums">{line.ours - line.participated}</td>
      {line.theirsPresent == null
        ? <td colSpan={2} className="border-l border-hextech-border-dim px-2 text-right font-mono tabular-nums text-hextech-text-dim" title={t('playerSheet.objNoPit')}>{line.theirs}<span className="ml-1 text-xs">· {t('playerSheet.objNoPitShort')}</span></td>
        : (
          <>
            <td className="border-l border-hextech-border-dim px-2 text-right font-mono tabular-nums text-hextech-text-dim">{line.theirsPresent}</td>
            <td className="px-2 text-right font-mono tabular-nums text-hextech-text-dim">{line.theirs - line.theirsPresent}</td>
          </>
        )}
    </tr>
  )
}

const OBJECTIVE_EVENTS_COLLAPSED = 4
const OBJECTIVE_KINDS: ReadonlyArray<ObjectiveLine['kind'] | ''> = ['', 'dragon', 'elder', 'grubs', 'herald', 'baron', 'tower']

export function ObjectivesBlock(ctx: IndivCtx & { part?: 'table' | 'events' }) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const lines = (single ? g?.objectives?.byKind : tot?.objectives) ?? null
  const events = useMemo(() => {
    const games = single ? (g ? [g] : []) : ctx.indiv?.games ?? []
    return games.flatMap((x) => (x.objectives?.events ?? []).map((e) => ({ e, gameId: x.gameId, gameIndex: x.gameIndex })))
  }, [single, g, ctx.indiv])
  const rec = useRecordings(events.map((x) => x.gameId), ctx.gameMatchIds)
  const taken = lines?.some((l) => l.ours + l.theirs > 0)
  // The event list can run to dozens of lines over a session: a few rows by default, a button for the rest.
  const [expanded, setExpanded] = useUrlParam<'0' | '1'>('objAll', '0')
  const showAll = expanded === '1'
  const setShowAll = (f: boolean | ((v: boolean) => boolean)) => setExpanded((typeof f === 'function' ? f(showAll) : f) ? '1' : '0')
  // Clicking a row of the table filters the list to that objective; clicking it again (or the chip's ×) clears it.
  const [kindParam, setKindParam] = useUrlParam<ObjectiveLine['kind'] | ''>('obj', '', OBJECTIVE_KINDS)
  const kindFilter = kindParam === '' ? null : kindParam
  const setKindFilter = (f: ObjectiveLine['kind'] | null | ((k: ObjectiveLine['kind'] | null) => ObjectiveLine['kind'] | null)) => { const v = typeof f === 'function' ? f(kindFilter) : f; setKindParam(v ?? '') }
  const visible = useMemo(() => (kindFilter ? events.filter((x) => x.e.kind === kindFilter) : events), [events, kindFilter])
  const shown = showAll ? visible : visible.slice(0, OBJECTIVE_EVENTS_COLLAPSED)
  const part = ctx.part
  const eventList = (
    <>
            {kindFilter && (
              <button type="button" onClick={() => setKindFilter(null)} aria-label={t('playerSheet.objFilterClear')}
                className="inline-flex items-center gap-1 rounded-full border border-hextech-gold/50 bg-hextech-gold/10 px-2.5 py-0.5 text-[11px] text-hextech-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                {gameIconKindOf(kindFilter) ? <GameIcon kind={gameIconKindOf(kindFilter)!} size={14} label={t(`playerSheet.obj.${kindFilter}`)} /> : t(`playerSheet.obj.${kindFilter}`)} · {visible.length}<X className="h-3 w-3" aria-hidden />
              </button>
            )}
            {kindFilter && visible.length === 0 && <p className="text-xs text-hextech-text-dim">{t('playerSheet.objFilterNone')}</p>}
            {visible.length > 0 && (
              <ul className="divide-y divide-hextech-border-dim/60" aria-label={t('playerSheet.objEvents')}>
                {shown.map(({ e, gameId, gameIndex }) => <ObjectiveEventRow key={`${gameId}-${e.kind}-${e.atSec}`} e={e} role={ctx.role} gameIndex={gameIndex} gameId={gameId} recordingId={rec[gameId]} showGame={!single} />)}
              </ul>
            )}
            {visible.length > OBJECTIVE_EVENTS_COLLAPSED && (
              <Button type="button" size="sm" variant="ghost" className="h-7 gap-1.5 px-2 text-xs" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showAll && 'rotate-180')} aria-hidden />
                {showAll ? t('playerSheet.objShowLess') : t('playerSheet.objShowAll', { count: visible.length })}
              </Button>
            )}
    </>
  )
  if (part === 'events') {
    if (!lines || events.length === 0) return null
    return (
      <Section title={t('playerSheet.objEvents')} detail={String(visible.length)}>
        {eventList}
      </Section>
    )
  }
  return (
    <Section title={t('playerSheet.objectivesTitle')} detail={!single ? t('playerSheet.objDenom', { count: tot?.gamesWithObjectives ?? 0 }) : undefined}>
      {!lines ? <WhyEmpty text={reason?.text ?? t('playerSheet.noObjectives')} />
        : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] text-ink">
                <thead className="t-colhead">
                  <tr>
                    <th scope="col" rowSpan={2} className="px-2 py-1.5 text-left font-semibold">{t('playerSheet.metric')}</th>
                    <th scope="colgroup" colSpan={2} className="border-l border-hextech-border-dim px-2 py-1 text-center font-semibold text-hextech-green">{t('playerSheet.objOursGroup')}</th>
                    <th scope="colgroup" colSpan={2} className="border-l border-hextech-border-dim px-2 py-1 text-center font-semibold text-hextech-red">{t('playerSheet.objTheirsGroup')}</th>
                  </tr>
                  <tr>
                    <th scope="col" className="border-l border-hextech-border-dim px-2 py-1 text-right font-semibold">{t('playerSheet.objWithYou')}</th>
                    <th scope="col" className="px-2 py-1 text-right font-semibold">{t('playerSheet.objWithoutYou')}</th>
                    <th scope="col" className="border-l border-hextech-border-dim px-2 py-1 text-right font-semibold">{t('playerSheet.objYouAround')}</th>
                    <th scope="col" className="px-2 py-1 text-right font-semibold">{t('playerSheet.objYouAbsent')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hextech-border-dim">{lines.filter((l) => l.ours + l.theirs > 0 || kindFilter === l.kind).map((l) => <ObjectiveRow key={l.kind} line={l} active={kindFilter === l.kind} onToggle={() => { setKindFilter((k) => (k === l.kind ? null : l.kind)); setShowAll(false) }} />)}</tbody>
              </table>
            </div>
            {!taken && <p className="text-xs text-hextech-text-dim">{t('playerSheet.objNone')}</p>}
            {/* An objective nobody took is a row of zeros: one line instead (layout audit 02/12). */}
            {taken && lines.some((l) => l.ours + l.theirs === 0) && <p className="flex flex-wrap items-center gap-1.5 text-xs text-ink-low">{t('playerSheet.objNoneTakenLead')}{lines.filter((l) => l.ours + l.theirs === 0).map((l) => gameIconKindOf(l.kind) ? <GameIcon key={l.kind} kind={gameIconKindOf(l.kind)!} size={16} label={t(`playerSheet.obj.${l.kind}`)} /> : <span key={l.kind}>{t(`playerSheet.obj.${l.kind}`)}</span>)}</p>}
            {part !== 'table' && eventList}
          </>
        )}
    </Section>
  )
}

function ObjectiveEventRow({ e, role, gameIndex, gameId, recordingId, showGame }: { e: ObjectiveEvent; role: string; gameIndex: number; gameId?: string; recordingId: string | null | undefined; showGame: boolean }) {
  const { t } = useTranslation()
  const gl = useGameLabel()
  const why = e.reason ? ` (${t(`playerSheet.objReason.${e.reason}`)})` : ''
  const noPit = e.kind === 'tower'
  const who = e.ours
    ? (e.involved ? `${t('playerSheet.objOursWith')}${why}` : t('playerSheet.objOursNotIn'))
    : noPit ? t('playerSheet.objTheirsTook') : e.involved ? `${t('playerSheet.objTheirsAround')}${why}` : t('playerSheet.objTheirsAbsent')
  return (
    <li className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 py-1 text-[13px]">
      <span className="w-11 tabular-nums text-ink-low">{e.clock}</span>
      {showGame && <span className="text-xs font-semibold text-hextech-gold">{gl.of(gameIndex)}</span>}
      {/* 03/12: the objective's icon (the dragon of its element), the name in its tooltip; the lane stays a word. */}
      <span className="inline-flex items-center gap-1.5 text-hextech-text">
        {gameIconKindOf(e.kind)
          ? <GameIcon kind={gameIconKindOf(e.kind)!} element={e.kind === 'dragon' ? dragonElementOf(e.subType) : null} team={e.kind === 'tower' ? (e.ours ? 'enemy' : 'ally') : null} size={18}
              label={[t(`playerSheet.obj.${e.kind}`), e.subType && !dragonElementOf(e.subType) ? e.subType : null].filter(Boolean).join(' · ')} />
          : t(`playerSheet.obj.${e.kind}`)}
        {e.lane ? <span className="text-xs text-ink-low">{e.lane}</span> : null}
      </span>
      <span className={cn(e.ours && e.involved ? 'text-hextech-green' : e.ours ? 'text-hextech-text-dim' : 'text-hextech-red/80')}>{who}</span>
      <span className="ml-auto flex items-center gap-2"><RulePills {...eventPills(e, role)} /><ReviewButton recordingId={recordingId} seekSec={e.vodSeekSec} clock={e.clock} game={gameIndex} gameId={gameId} /></span>
    </li>
  )
}

/* ── Strengths / to work on ── */

const HL_DIGITS: Record<HighlightId, number> = {
  csPerMin: 1, goldPerMin: 0, damagePerMin: 0, xpPerMin: 0, kda: 2, deaths: 1, kpPct: 0, visionScore: 1,
  goldDiff15: 0, csDiff15: 0, deathsBefore14: 0, isolatedDeaths: 0,
}
const HL_SIGNED: ReadonlySet<HighlightId> = new Set<HighlightId>(['goldDiff15', 'csDiff15'])

function highlightText(h: Highlight, t: (k: string, o?: Record<string, unknown>) => string) {
  const d = HL_DIGITS[h.id]
  const value = HL_SIGNED.has(h.id) ? signed(h.value, (n) => nf(n, d)) : `${nf(h.value, d)}${h.id === 'kpPct' ? ' %' : ''}`
  const delta = h.deltaPct == null ? null : `${h.deltaPct > 0 ? '+' : h.deltaPct < 0 ? '−' : '±'}${nf(Math.abs(h.deltaPct), 0)} % ${t(`playerSheet.refSource.${h.referenceSource}`)}`
  return `${t(`playerSheet.highlight.${h.id}`)} ${value}${delta ? ` (${delta})` : ''}`
}

/** « Points forts » and « À travailler » on one line, under the figures (layout audit 02/12). */
export function HighlightsBlock(ctx: IndivCtx) {
  const { t } = useTranslation()
  const { single, g } = useIndivView(ctx)
  const reason = useReason(ctx)
  const hl = (single ? g?.highlights : ctx.indiv?.highlights) ?? null
  const ref = hl && [...hl.strengths, ...hl.weaknesses].some((h) => h.referenceSource === '30d')
  if (!hl) {
    return (
      <section className={cn(panel, 'py-2')} aria-label={t('playerSheet.highlightsTitle')}>
        <WhyEmpty text={reason?.text ?? t('playerSheet.noHighlights')} />
      </section>
    )
  }
  return (
    <div className="grid gap-3 md:grid-cols-2" aria-label={t('playerSheet.highlightsTitle')} role="group" title={t(ref ? 'playerSheet.highlightsNote30d' : 'playerSheet.highlightsNoteLane')}>
      {([['strengths', hl.strengths, true], ['weaknesses', hl.weaknesses, false]] as const).map(([k, list, good]) => (
        <p key={k} className={cn(panel, 'flex min-h-10 items-center gap-3 py-2 text-[13px] text-ink')}>
          <span className={cn('shrink-0 font-semibold', good ? 'text-hextech-green' : 'text-grave')}>{t(`playerSheet.${k}`)}</span>
          {/* Under 1280 px, one line (the full text in the tooltip): the sheet fits 1024 × 768 without scrolling (03/12). */}
          <span className="min-w-0 max-xl:truncate" title={list.length ? list.map((h) => highlightText(h, t)).join(' · ') : undefined}>{list.length === 0 ? <span className="text-ink-low">{t('playerSheet.nothingMarked')}</span> : list.map((h) => highlightText(h, t)).join(' · ')}</span>
        </p>
      ))}
    </div>
  )
}

/* ── Other match figures ── */

type ExtraKey = Exclude<keyof PlayerExtras, 'firstBloodInvolved'> | 'firstBloodShare'

export function ExtrasBlock(ctx: IndivCtx & { note?: string }) {
  const { t } = useTranslation()
  const { single, g, tot } = useIndivView(ctx)
  const reason = useReason(ctx)
  const ex: (PlayerExtras | SessionExtras) | null = (single ? g?.extras : tot?.extras) ?? null
  const get = (k: ExtraKey): number | null => {
    if (!ex) return null
    if (k === 'firstBloodShare') return 'firstBloodShare' in ex ? ex.firstBloodShare : null
    return ex[k]
  }
  const fmtInt = (n: number | null) => (n == null ? null : String(Math.round(n)))
  const items: Array<[ExtraKey, string | null]> = [
    ['soloKills', fmtInt(get('soloKills'))],
    single ? ['firstBloodShare', ex && 'firstBloodInvolved' in ex && ex.firstBloodInvolved != null ? t(ex.firstBloodInvolved ? 'playerSheet.yes' : 'playerSheet.no') : null]
      : ['firstBloodShare', get('firstBloodShare') == null ? null : `${Math.round(get('firstBloodShare')! * 100)} %`],
    ['largestMultiKill', fmtInt(get('largestMultiKill'))], ['doubleKills', fmtInt(get('doubleKills'))], ['tripleKills', fmtInt(get('tripleKills'))],
    ['quadraKills', fmtInt(get('quadraKills'))], ['pentaKills', fmtInt(get('pentaKills'))], ['killingSprees', fmtInt(get('killingSprees'))],
    ['timeDeadSec', get('timeDeadSec') == null ? null : `${mmss(get('timeDeadSec'))}${get('timeDeadPct') == null ? '' : ` (${nf(get('timeDeadPct')!, 0)} %)`}`],
    ['damageToObjectives', get('damageToObjectives') == null ? null : kfmt(get('damageToObjectives'))],
    ['damageToTurrets', get('damageToTurrets') == null ? null : kfmt(get('damageToTurrets'))],
    ['damageMitigated', get('damageMitigated') == null ? null : kfmt(get('damageMitigated'))],
    ['healAndShield', get('healAndShield') == null ? null : kfmt(get('healAndShield'))],
    ['objectivesStolen', fmtInt(get('objectivesStolen'))], ['visionPerMin', get('visionPerMin') == null ? null : nf(get('visionPerMin')!, 2)],
  ]
  const shown = items.filter(([, v]) => v != null) as Array<[ExtraKey, string]>
  // A count at 0 (no triple kill, nothing stolen) says nothing: it goes in « À zéro : … ».
  const ZEROABLE: ReadonlySet<ExtraKey> = new Set<ExtraKey>(['soloKills', 'doubleKills', 'tripleKills', 'quadraKills', 'pentaKills', 'killingSprees', 'objectivesStolen'])
  return (
    <Section title={t('playerSheet.extrasTitle')} detail={!single && shown.length > 0 ? ctx.note ?? t('playerSheet.extrasNote') : undefined}>
      {shown.length === 0
        ? <WhyEmpty text={ex ? t('playerSheet.noExtras') : reason?.text ?? t('playerSheet.noExtras')} />
        : <KeyValues zeroKeys items={shown.map(([k, v]) => ({ key: k, label: t(`playerSheet.extra.${k}`), value: v, zero: ZEROABLE.has(k) && get(k) === 0 }))} />}
    </Section>
  )
}
