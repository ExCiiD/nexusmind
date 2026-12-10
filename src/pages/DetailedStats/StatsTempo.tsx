import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { ChampName } from '@/components/ChampName'
import { DoneCheck } from '@/components/ui/game-controls'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { cn } from '@/lib/utils'
import { fmtDate } from '@/lib/format'
import { RevoirButton } from '@/pages/TeamSessions/sessions/sessionsUi'
import { deadStretchRows, mmss, spawnRecallRows, tempoSelection, type TempoFigureGame, type TempoFigures } from '@/lib/microReview/tempoFigures'
import {
  MEASURE_KIND, TEMPO_MEASURES, measureOf, type ActivityAverage, type ActivityClass, type MeasureKind, type SilentReason, type TempoAverage,
  type TempoMeasure,
} from '@/lib/microReview/tempoCalculator'

/** The games read (newest first). */
const TEMPO_WINDOW = 20
/** Activity classes in the bar, in reading order, with their theme colour. */
const BAR: ReadonlyArray<{ cls: ActivityClass; color: string }> = [
  { cls: 'resource', color: 'var(--series-teal)' },
  { cls: 'combat', color: 'var(--series-rose)' },
  { cls: 'silent', color: 'var(--series-violet)' },
  { cls: 'idle', color: 'var(--grave)' },
]
const REASONS: readonly SilentReason[] = ['transit', 'flank', 'objective', 'vision', 'reward', 'setup', 'gap']
/** How far each measure can be trusted on the timeline alone (rapport § 7.5). */
const TRUST: Record<TempoMeasure, 'exact' | 'good' | 'estimated'> = {
  downTime: 'exact', deadTempo: 'estimated', forcedResets: 'good', objectivePresence: 'estimated', jungleDiff: 'exact',
  river: 'exact', enemyJungle: 'exact', offLane: 'exact', productiveLate: 'estimated', badRecalls: 'good',
}
const pct = (v: number) => `${Math.round(v * 100)} %`
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`
const show = (kind: MeasureKind, v: number) => (kind === 'diff' ? signed(v) : pct(v))

/**
 * Statistiques › Analyse › Tempo (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md § 7.5): the ten measures the user validated,
 * averaged over the games the player ticks. Desktop only (local match + timeline cache).
 */
export function TempoSection() {
  const { t } = useTranslation()
  const api = window.api as unknown as { tempoFiguresGet?: (q?: { window?: number }) => Promise<TempoFigures> }
  const available = typeof api?.tempoFiguresGet === 'function'
  const q = useCachedQuery<TempoFigures | null>(available ? 'tempo-figures' : null, async () => api.tempoFiguresGet!({ window: TEMPO_WINDOW }), { staleMs: 5 * 60_000 })
  const data = q.data ?? null
  const [measure, setMeasure] = useState<TempoMeasure>('deadTempo')
  const [picked, setPicked] = useState<Set<string> | null>(null)
  useEffect(() => { if (data && picked === null) setPicked(new Set(data.games.map((g) => g.matchId))) }, [data, picked])
  const sel = useMemo(() => (data && picked ? tempoSelection(data.games, picked) : null), [data, picked])

  if (!available) return <p className="text-sm text-ink-low">{t('statsTempo.desktopOnly')}</p>
  if (q.loading && !data) return <p className="flex items-center gap-2 text-sm text-ink-low"><Loader2 className="h-4 w-4 animate-spin" />{t('statsTempo.loading')}</p>
  if (!data || data.games.length === 0) return <p className="text-sm text-ink-low">{t('statsTempo.none', { count: data?.withoutTimeline ?? 0 })}</p>

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p ?? []); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const kind = MEASURE_KIND[measure]
  const avg = sel?.table[measure] ?? null

  return (
    // Contre-audit N10 (10/12): under 1536 px the measures sit over the detail and the games fill the right column. From
    // 1536 px the measures run on two columns across the top, and the detail and the 20 games share the row under them
    // (the games list stood ~200 px short of the window bottom in a full-height card).
    <div className="grid h-full min-h-0 gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)]">
        <section className="st-panel px-4 py-3 md:col-start-1 md:row-start-1 2xl:col-span-2" aria-labelledby="tempo-measure-title">
          <h2 id="tempo-measure-title" className="st-title mb-1.5">{t('statsTempo.title')}</h2>
          <div role="radiogroup" aria-label={t('statsTempo.pick')} className="tempo-table">
            {[0, 1].map((half) => (
              <div key={half} className={cn('tempo-row tempo-head', half === 1 && 'tempo-head-2')} style={{ order: half === 0 ? 0 : Math.ceil(TEMPO_MEASURES.length / 2) + 1 }} aria-hidden>
                <span>{t('statsTempo.col.measure')}</span><span>{t('statsTempo.col.value')}</span><span>{t('statsTempo.col.range')}</span><span>{t('statsTempo.col.trust')}</span><span>{t('statsTempo.col.games')}</span>
              </div>
            ))}
            {TEMPO_MEASURES.map((k, i) => {
              const a = sel?.table[k] ?? null
              const on = measure === k
              const open = a ? a.high - a.low > (MEASURE_KIND[k] === 'diff' ? 0.05 : 0.005) : false
              return (
                <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setMeasure(k)} style={{ order: i < Math.ceil(TEMPO_MEASURES.length / 2) ? i + 1 : i + 2 }} title={`${t(`statsTempo.col.trust`)} : ${t(`statsTempo.trust.${TRUST[k]}`)}`} className={cn('tempo-row', on && 'tempo-on', !a && 'opacity-55')}>
                  <span className="truncate font-medium text-ink-hi">{t(`statsTempo.measure.${k}`)}</span>
                  <span className="st-num font-bold text-ink-hi">{a ? show(MEASURE_KIND[k], a.value) : '—'}</span>
                  <span className="truncate text-ink-low">{a ? (open ? `${show(MEASURE_KIND[k], a.low)} – ${show(MEASURE_KIND[k], a.high)}` : TRUST[k] === 'estimated' ? '—' : t('statsTempo.exact')) : '—'}</span>
                  <span className="text-ink-low">{t(`statsTempo.trust.${TRUST[k]}`)}</span>
                  <span className="text-ink-low">{a ? a.n : 0}</span>
                </button>
              )
            })}
          </div>
        </section>

        <section className="st-panel relative min-h-0 overflow-y-auto px-4 py-3 md:col-start-1 md:row-start-2" aria-labelledby="tempo-detail-title">
          <h2 id="tempo-detail-title" className="st-title mb-1">{t(`statsTempo.measure.${measure}`)}</h2>
          <p className="mb-2 text-xs text-ink-low">{t(`statsTempo.def.${measure}`)}</p>
          {!avg ? <p className="text-sm text-ink-low">{t(sel?.games ? 'statsTempo.notApplicable' : 'statsTempo.pickGames')}</p> : (
            <>
              <p className="mb-2 text-sm text-ink"><Basis measure={measure} avg={avg} /></p>
              {measure === 'deadTempo' && sel?.activity && <Activity act={sel.activity} />}
              {measure === 'deadTempo' && picked && <Stretches games={data.games} picked={picked} />}
              {measure === 'badRecalls' && picked && <Recalls games={data.games} picked={picked} />}
              {measure === 'jungleDiff' && picked && <JungleExtra games={data.games} picked={picked} />}
            </>
          )}
        </section>

      <section className="st-panel flex min-h-0 flex-col px-4 py-3 md:col-start-2 md:row-span-2 md:row-start-1 2xl:row-span-1 2xl:row-start-2" aria-labelledby="tempo-games-title">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="tempo-games-title" className="st-title">{t('statsTempo.games', { picked: sel?.games ?? 0, total: data.games.length })}</h2>
          <span className="ml-auto flex gap-2 text-xs">
            <button type="button" className="text-link hover:underline" onClick={() => setPicked(new Set(data.games.map((g) => g.matchId)))}>{t('statsTempo.all')}</button>
            <button type="button" className="text-link hover:underline" onClick={() => setPicked(new Set())}>{t('statsTempo.noneBtn')}</button>
          </span>
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1 2xl:space-y-0">
          {data.games.map((g) => {
            const v = measureOf(g.tempo, measure)
            const on = picked?.has(g.matchId) ?? false
            return (
              <li key={g.matchId}>
                {/* Contre-audit (10/12): the shared round check instead of a native checkbox; a click on the row toggles it too. */}
                {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the keyboard reaches the check (a button) inside */}
                <div className={cn('flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-rule/40', !on && 'opacity-55')} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) toggle(g.matchId) }}>
                  <DoneCheck checked={on} onCheckedChange={() => toggle(g.matchId)} label={t('statsTempo.pickGame', { date: fmtDate(new Date(g.playedAt), { day: 'numeric', month: 'short' }) })} />
                  <span className={cn('w-3 text-xs font-bold', g.win ? 'text-win' : 'text-grave')}>{g.win ? t('statsTempo.w') : t('statsTempo.l')}</span>
                  <span className="min-w-0 flex-1 truncate"><ChampName id={g.champion} size={18} /></span>
                  <span className="w-12 text-xs text-ink-low">{t(`statsTempo.role.${g.role ?? 'NONE'}`, { defaultValue: g.role ?? '—' })}</span>
                  {g.tempo.positions === 'minimap' && <span className="rounded border border-rule px-1 text-[10px] text-ink-low" title={t('statsTempo.minimapHint')}>{t('statsTempo.minimap')}</span>}
                  <span className="w-12 text-right text-xs text-ink-low">{fmtDate(new Date(g.playedAt), { day: 'numeric', month: 'short' })}</span>
                  <span className="w-12 text-right font-semibold tabular-nums text-ink-hi">{v ? show(kind, v.value) : '—'}</span>
                </div>
              </li>
            )
          })}
        </ul>
        {data.withoutTimeline > 0 && <p className="mt-2 text-xs text-ink-low">{t('statsTempo.withoutTimeline', { count: data.withoutTimeline })}</p>}
      </section>
    </div>
  )
}

/** What the average rests on, in one sentence, by kind of measure. */
function Basis({ measure, avg }: { measure: TempoMeasure; avg: TempoAverage }) {
  const { t } = useTranslation()
  if (avg.kind === 'count') return <>{t('statsTempo.basis.count', { num: Math.round(avg.num), den: Math.round(avg.den), count: avg.n })}</>
  if (avg.kind === 'diff') return <>{t('statsTempo.basis.diff', { count: avg.n })}</>
  if (measure === 'river' || measure === 'enemyJungle' || measure === 'offLane') {
    return <>{t(avg.frameGames === avg.n ? 'statsTempo.basis.frames' : avg.frameGames === 0 ? 'statsTempo.basis.minimap' : 'statsTempo.basis.mixed', { time: mmss(avg.meanSec ?? 0), count: avg.n, frames: avg.frameGames, minimap: avg.n - avg.frameGames })}</>
  }
  return <>{t('statsTempo.basis.time', { time: mmss(avg.meanSec ?? 0), count: avg.n })}</>
}

/** Where the active time goes (dead tempo only): one bar, its legend, and what the silent tempo prepared. */
function Activity({ act }: { act: ActivityAverage }) {
  const { t } = useTranslation()
  return (
    <div className="mb-3">
      <div className="flex h-3 w-full overflow-hidden rounded-sm bg-rule" role="img" aria-label={BAR.map((b) => `${t(`statsTempo.cls.${b.cls}`)} ${mmss(act.seconds[b.cls])}`).join(', ')}>
        {BAR.map((b) => <span key={b.cls} style={{ width: `${act.windowSec > 0 ? (act.seconds[b.cls] / act.windowSec) * 100 : 0}%`, background: b.color }} />)}
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm xl:grid-cols-4">
        {BAR.map((b) => (
          <li key={b.cls} className="flex items-center gap-1.5">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: b.color }} />
            <span className="text-ink-low">{t(`statsTempo.cls.${b.cls}`)}</span>
            <span className="ml-auto font-semibold tabular-nums text-ink-hi">{mmss(act.seconds[b.cls])}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-low">
        {t('statsTempo.silentBy')} {REASONS.filter((r) => act.silentBy[r] >= 1).map((r) => `${t(`statsTempo.reason.${r}`)} ${mmss(act.silentBy[r])}`).join(' · ')}
      </p>
    </div>
  )
}

/** The dead stretches to review, longest first, each opening its recording at the timer. */
function Stretches({ games, picked }: { games: TempoFigureGame[]; picked: Set<string> }) {
  const { t } = useTranslation()
  const rows = deadStretchRows(games, picked)
  if (rows.length === 0) return <p className="text-sm text-ink-low">{t('statsTempo.stretch.none')}</p>
  return (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-low">{t('statsTempo.stretch.title')}</h3>
      <ul className="space-y-1">
        {rows.map((s) => (
          <li key={`${s.matchId}:${s.fromSec}`} className="flex items-center gap-2 text-sm">
            <span className="w-24 shrink-0 tabular-nums text-ink-hi">{mmss(s.fromSec)} – {mmss(s.toSec)}</span>
            <span className="w-10 shrink-0 font-semibold tabular-nums text-ink-hi">{Math.round(s.toSec - s.fromSec)} s</span>
            <span className="min-w-0 flex-1 truncate text-ink-low">
              <ChampName id={s.champion} size={16} inline /> · {s.zone ? t(`statsTempo.zone.${s.zone}`) : t('statsTempo.zone.unknown')}
              {s.nextRewardSec != null && <> · {t('statsTempo.stretch.later', { sec: s.nextRewardSec })}</>}
              {s.uncertain && <> · {t('statsTempo.stretch.uncertain')}</>}
            </span>
            <RevoirButton recordingId={s.recordingId} seekSec={Math.max(0, s.fromSec - 5)} />
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The backs started just before an epic monster spawned. */
function Recalls({ games, picked }: { games: TempoFigureGame[]; picked: Set<string> }) {
  const { t } = useTranslation()
  const rows = spawnRecallRows(games, picked)
  if (rows.length === 0) return <p className="text-sm text-ink-low">{t('statsTempo.recall.none')}</p>
  return (
    <ul className="space-y-1">
      {rows.map((r) => (
        <li key={`${r.matchId}:${r.atSec}`} className="flex items-center gap-2 text-sm">
          <span className="w-12 shrink-0 tabular-nums text-ink-hi">{mmss(r.atSec)}</span>
          <span className="min-w-0 flex-1 truncate text-ink-low">
            <ChampName id={r.champion} size={16} inline /> · {t('statsTempo.recall.line', { objective: t(`statsTempo.objective.${r.objective}`), sec: r.spawnSec - r.atSec, clock: mmss(r.spawnSec) })}
          </span>
          <RevoirButton recordingId={r.recordingId} seekSec={Math.max(0, r.atSec - 5)} />
        </li>
      ))}
    </ul>
  )
}

/** The jungler's other two figures: the gap at 10 min and the enemy camps taken. */
function JungleExtra({ games, picked }: { games: TempoFigureGame[]; picked: Set<string> }) {
  const { t } = useTranslation()
  const jg = games.filter((g) => picked.has(g.matchId) && g.tempo.jungle).map((g) => g.tempo.jungle!)
  const at10 = jg.map((j) => j.csDiff10).filter((v): v is number => v != null)
  if (jg.length === 0) return null
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length
  return (
    <ul className="space-y-0.5 text-sm">
      {at10.length > 0 && <li className="flex justify-between gap-2"><span className="text-ink">{t('statsTempo.jungle.at10')}</span><span className="tabular-nums text-ink-hi">{signed(mean(at10))}</span></li>}
      <li className="flex justify-between gap-2"><span className="text-ink">{t('statsTempo.jungle.camps')}</span><span className="tabular-nums text-ink-hi">{mean(jg.map((j) => j.enemyCamps)).toFixed(1)}</span></li>
    </ul>
  )
}
