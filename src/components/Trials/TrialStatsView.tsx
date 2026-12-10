/**
 * The trial player's stats in the file's « Équipe » tab (design v2/35-fiche-essai-stats.png, DIRECTION « Lot 10 »,
 * DECISIONS 30/11), replacing the one-row team table. Top to bottom:
 *  1. a band of 5 figures (WR, KDA, KP, Dmg/min, VS/min) with the reference and the gap under each;
 *  2. the per-game curve (a metric picker: Dmg/min, KDA, CS/min, VS/min) and the source split;
 *  3. five families of figures, each row: label · value · reference · Tufte gap bar · gap;
 *  4. « Gold rendu en dégâts »: % Gold → % Dmg against the starters, with the diagonal and one sentence;
 *  5. the bar legend, then « Voir les parties » and « Évaluations du staff ».
 * Under 5 games the band stays, greyed, without gaps or curve, with a dashed « à confirmer » box and the sources.
 * Figures and gap rules: src/lib/trialStatsView.ts. Data: trialsTeamStats (docs/contracts/tryouts.md).
 */
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import type { TeamGameSource, TrialReference, TrialTeamStats } from '@/lib/trialTeamStatsCore'
import {
  BAND, CURVE_METRICS, FAMILIES, FIGURES, MIN_GAMES, curvePoints, diagonalSide, gapOf, minutesOf, scatterDomain,
  type FigureDef, type FigureId, type Gap,
} from '@/lib/trialStatsView'

/** The trial player's team stats, cached per file. */
export function useTrialTeamStats(groupId: string, candidateId: string) {
  return useCachedResource<TrialTeamStats>(groupKey(groupId, `trial-team-stats:${candidateId}`), () => window.api.trialsTeamStats(candidateId))
}

const SOURCES: readonly TeamGameSource[] = ['flex', 'scrim', 'tournament']
const SOURCE_FILL: Record<TeamGameSource, string> = { flex: 'var(--text)', scrim: 'var(--text-low)', tournament: 'var(--accent)' }
const TONE_TEXT = { better: 'text-win', worse: 'text-grave', even: 'text-ink-low' } as const
const TONE_FILL = { better: 'var(--win)', worse: 'var(--grave)', even: 'var(--text-low)' } as const

function useFormat() {
  const { i18n } = useTranslation()
  const locale = i18n.language?.startsWith('fr') ? 'fr-FR' : 'en-GB'
  return useMemo(() => {
    const nf = (digits: number) => new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
    const f0 = nf(0), f1 = nf(1), f2 = nf(2)
    const pct = (v: number) => (locale === 'fr-FR' ? `${f0.format(v)} %` : `${f0.format(v)}%`)
    const value = (def: FigureDef, v: number | null) => {
      if (v == null || !Number.isFinite(v)) return '—'
      return def.format === 'pct' ? pct(v) : def.format === 'dec1' ? f1.format(v) : def.format === 'dec2' ? f2.format(v) : f0.format(v)
    }
    const gap = (g: Gap, pts: string, even: string) => {
      if (g.tone === 'even') return even
      const sign = g.delta > 0 ? '+' : '−'
      return g.unit === 'pts' ? `${sign}${f0.format(Math.abs(g.delta))} ${pts}` : `${sign}${pct(Math.abs(g.delta) * 100)}`
    }
    return { value, gap, pct, f1 }
  }, [locale])
}

/** Who the gaps compare with, in words (« l’ADC titulaire », « les ADC du roster sur 30 jours »). */
export function useReferenceWords(ref: TrialReference | null | undefined) {
  const { t } = useTranslation()
  if (!ref || ref.kind === 'none' || !ref.role || !ref.stats) return null
  const who = ref.kind === 'starter' ? t(`tryouts.stats.starterRole.${ref.role}`) : t(`tryouts.stats.rosterRole.${ref.role}`)
  return {
    who,
    header: t('tryouts.stats.refHeader', { who, count: ref.games }),
    legend: ref.kind === 'starter' ? `${who} ${t('tryouts.stats.samePeriod')}` : who,
  }
}

/** Tufte gap bar: the tick is the reference, the bar runs from it to the value, ± 1 = the scale's end. */
function GapBar({ gap }: { gap: Gap | null }) {
  const W = 72, mid = W / 2, half = W / 2 - 2
  const x = mid + (gap?.bar ?? 0) * half
  return (
    <svg viewBox={`0 0 ${W} 12`} width={W} height={12} aria-hidden className="block">
      <line x1={2} x2={W - 2} y1={6} y2={6} stroke="var(--rule)" strokeWidth={1} />
      {gap && Math.abs(x - mid) > 0.5 && <rect x={Math.min(mid, x)} y={3.5} width={Math.abs(x - mid)} height={5} rx={1} fill={TONE_FILL[gap.tone]} />}
      <line x1={mid} x2={mid} y1={1} y2={11} stroke="var(--text-low)" strokeWidth={1.5} />
    </svg>
  )
}

/** `min` / `baseMin`: the average game length of the player's row and of the base's, in minutes. */
function Band({ stats, base, min, baseMin, games, wins, confirmed }: { stats: SynergyPlayerStats; base: SynergyPlayerStats | null; min: number | null; baseMin: number | null; games: number; wins: number; confirmed: boolean }) {
  const { t } = useTranslation()
  const F = useFormat()
  const sub = (id: FigureId): ReactNode => {
    const def = FIGURES[id]
    const g = confirmed && base ? gapOf(def, def.get(stats, min), def.get(base, baseMin)) : null
    const gapText = g && <span className={cn('font-semibold', TONE_TEXT[g.tone])}>{F.gap(g, t('tryouts.stats.pts'), t('tryouts.stats.even'))}</span>
    if (id === 'wr') return <>{t('tryouts.stats.wl', { wins, losses: games - wins })}{gapText && <> · {gapText}</>}</>
    if (id === 'kda') {
      const a = stats.averages
      return <>{`${F.f1.format(a.kills)} / ${F.f1.format(a.deaths)} / ${F.f1.format(a.assists)}`}{gapText && <> · {gapText}</>}</>
    }
    if (!g || !base) return null
    return <>{t('tryouts.stats.ref', { value: F.value(def, def.get(base, baseMin)) })} · {gapText}</>
  }
  // Counter-audit 10/12 (1024: « 61 % » on two lines, the KDA cut): 3 per row until 1280 px, then the 5 side by side.
  return (
    <dl className="grid grid-cols-2 gap-y-3 border-b border-rule pb-3 sm:grid-cols-3 xl:grid-cols-5 xl:divide-x xl:divide-rule">
      {BAND.map((id, i) => (
        <div key={id} className={cn('min-w-0', i > 0 && 'xl:pl-4')}>
          <dt className="text-xs text-ink-low">{t(`tryouts.stats.fig.${id}`)}</dt>
          <dd className={cn('whitespace-nowrap font-display text-[32px] font-bold leading-tight tabular-nums', confirmed ? 'text-ink-hi' : 'text-ink-low')}>{F.value(FIGURES[id], FIGURES[id].get(stats, min))}</dd>
          <dd className="truncate text-xs text-ink-low tabular-nums">{sub(id)}</dd>
        </div>
      ))}
    </dl>
  )
}

function Curve({ data, refStats, refMin }: { data: TrialTeamStats; refStats: SynergyPlayerStats | null; refMin: number | null }) {
  const { t } = useTranslation()
  const F = useFormat()
  const [metric, setMetric] = useState<FigureId>('dmgMin')
  const def = FIGURES[metric]
  const pts = curvePoints(data.perGame, metric)
  const refV = refStats ? def.get(refStats, refMin) : null
  const W = 270, H = 64, padX = 10, top = 8, bottom = 18
  const vals = [...pts.map((p) => p.value), ...(refV != null ? [refV] : [])]
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const span = hi - lo || Math.abs(hi) || 1
  const n = data.perGame.length
  const x = (i: number) => padX + (n <= 1 ? (W - 2 * padX) / 2 : (i * (W - 2 * padX)) / (n - 1))
  const y = (v: number) => top + (1 - (v - lo) / span) * (H - top - bottom)
  const label = t(`tryouts.stats.fig.${metric}`)
  return (
    <section className="min-w-0">
      <h4 className="text-xs font-semibold text-ink">{t('tryouts.stats.curveTitle', { metric: label })}</h4>
      <div role="group" aria-label={t('tryouts.stats.curvePick')} className="mt-1.5 flex flex-wrap gap-1.5">
        {CURVE_METRICS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={m === metric}
            onClick={() => setMetric(m)}
            className={cn('rounded-full border px-2.5 py-0.5 text-xs', m === metric ? 'border-brand text-brand' : 'border-rule text-ink-low hover:text-ink')}
          >
            {t(`tryouts.stats.fig.${m}`)}
          </button>
        ))}
      </div>
      {pts.length > 0 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="mt-2 w-full max-w-[270px] overflow-visible"
          role="img"
          aria-label={t('tryouts.stats.curveAria', { metric: label, count: pts.length, min: F.value(def, Math.min(...pts.map((p) => p.value))), max: F.value(def, Math.max(...pts.map((p) => p.value))) })}
        >
          {refV != null && (
            <>
              <line x1={padX} x2={W - padX} y1={y(refV)} y2={y(refV)} stroke="var(--text-low)" strokeWidth={1} strokeDasharray="2 3" />
              <text x={W - padX} y={y(refV) - 4} textAnchor="end" fontSize={11} fill="var(--text-low)">{t('tryouts.stats.ref', { value: F.value(def, refV) })}</text>
            </>
          )}
          <polyline points={pts.map((p) => `${x(p.i)},${y(p.value)}`).join(' ')} fill="none" stroke="var(--text-low)" strokeWidth={1.25} />
          {pts.map((p) => <circle key={p.i} cx={x(p.i)} cy={y(p.value)} r={3} fill={p.win ? 'var(--win)' : 'var(--fatale)'} />)}
          {data.perGame.map((_, i) => (
            // Every game when they fit, else every other one.
            (n <= 12 || i % 2 === 0) && <text key={i} x={x(i)} y={H - 2} textAnchor="middle" fontSize={11} fill="var(--text-low)">{i + 1}</text>
          ))}
        </svg>
      )}
    </section>
  )
}

function Sources({ data }: { data: TrialTeamStats }) {
  const { t } = useTranslation()
  const F = useFormat()
  const total = SOURCES.reduce((n, s) => n + data.sources[s], 0)
  const missing = SOURCES.filter((s) => data.sources[s] === 0)
  return (
    <section className="min-w-0">
      <h4 className="text-xs font-semibold text-ink">{t('tryouts.stats.sources')}</h4>
      <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {SOURCES.filter((s) => data.sources[s] > 0).map((s) => (
          <span key={s} style={{ width: `${(data.sources[s] / Math.max(1, total)) * 100}%`, background: SOURCE_FILL[s] }} />
        ))}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-low tabular-nums">
        {SOURCES.map((s) => (
          <span key={s}>
            <b className="font-semibold text-ink-hi">{data.sources[s]}</b> {t(`tryouts.stats.source.${s}`, { count: data.sources[s] })}
            {data.sources[s] > 0 && ` · ${F.pct((data.sourceWins[s] / data.sources[s]) * 100)}`}
          </span>
        ))}
      </p>
      {missing.length > 0 && total > 0 && <p className="mt-2 text-xs text-ink-low">{t(`tryouts.stats.missing.${missing[missing.length - 1]}`)}</p>}
    </section>
  )
}

function Family({ family, stats, base, min, baseMin }: { family: (typeof FAMILIES)[number]; stats: SynergyPlayerStats; base: SynergyPlayerStats | null; min: number | null; baseMin: number | null }) {
  const { t } = useTranslation()
  const F = useFormat()
  return (
    <section>
      <h4 className="mb-1 text-xs font-semibold text-ink">{t(`tryouts.stats.family.${family.key}`)}</h4>
      <dl>
        {family.figures.map((id) => {
          const def = FIGURES[id]
          const v = def.get(stats, min)
          const r = base ? def.get(base, baseMin) : null
          const g = base ? gapOf(def, v, r) : null
          return (
            <div key={id} className={cn('grid items-center gap-x-2 border-b border-rule/60 py-1.5 text-sm', base ? 'grid-cols-[minmax(0,1fr)_3.25rem_2.75rem_72px_3.25rem]' : 'grid-cols-[minmax(0,1fr)_auto]')}>
              <dt className="truncate text-ink">{t(`tryouts.stats.fig.${id}`)}</dt>
              <dd className="text-right font-semibold text-ink-hi tabular-nums">{F.value(def, v)}</dd>
              {base && (
                <>
                  <dd className="text-right text-xs text-ink-low tabular-nums">{def.noGap ? '' : F.value(def, r)}</dd>
                  <dd>{!def.noGap && <GapBar gap={g} />}</dd>
                  <dd className={cn('text-right text-xs font-semibold tabular-nums', g ? TONE_TEXT[g.tone] : 'text-ink-low')} title={g?.tone === 'even' ? t('tryouts.stats.evenLabel') : undefined}>
                    {g ? F.gap(g, t('tryouts.stats.pts'), t('tryouts.stats.even')) : ''}
                  </dd>
                </>
              )}
            </div>
          )
        })}
      </dl>
    </section>
  )
}

function Scatter({ data, name, who }: { data: TrialTeamStats; name: string; who: string | null }) {
  const { t } = useTranslation()
  const F = useFormat()
  const me = data.stats!
  const starters = data.starters.filter((s) => s.goldPct != null && s.damagePct != null)
  const [lo, hi] = scatterDomain([{ x: me.shares.goldPct, y: me.shares.damagePct }, ...starters.map((s) => ({ x: s.goldPct, y: s.damagePct }))])
  const S = 200, pad = 28
  const sc = (v: number) => pad + ((v - lo) / (hi - lo)) * (S - 2 * pad)
  const px = (v: number) => sc(v)
  const py = (v: number) => S - sc(v)
  const ticks = [lo, hi].map((v, i) => (i === 0 ? Math.ceil((lo + 1) / 5) * 5 : Math.floor((hi - 1) / 5) * 5)).filter((v, i, a) => a.indexOf(v) === i)
  const side = diagonalSide(me.shares.goldPct, me.shares.damagePct)
  const sameRole = starters.find((s) => s.role === data.reference.role)
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
  // Starter labels right of their dot; one that would sit on an earlier label (or on the player's name) steps down a
  // line. Placed top to bottom.
  const placed: Array<{ x: number; y: number }> = [{ x: px(me.shares.goldPct) - 30, y: py(me.shares.damagePct) - 9 }]
  const labels = [...starters]
    .sort((a, b) => py(a.damagePct!) - py(b.damagePct!))
    .map((s) => {
      const x = px(s.goldPct!) + 6
      let y = py(s.damagePct!) + 4
      while (placed.some((p) => Math.abs(p.y - y) < 12 && Math.abs(p.x - x) < 48)) y += 12
      placed.push({ x, y })
      return { s, x, y }
    })
  // The diagonal's name near its lower-left end, under the line, where the points rarely are.
  const dx = px(lo + (hi - lo) * 0.18)
  const dy = py(lo + (hi - lo) * 0.18) + 12
  return (
    <section className="min-w-0">
      <h4 className="mb-1 text-xs font-semibold text-ink">{t('tryouts.stats.scatter.title')}</h4>
      <div className="flex flex-wrap items-center gap-4">
        <svg viewBox={`0 0 ${S} ${S}`} width={S} height={S} role="img" aria-label={t('tryouts.stats.scatter.aria', { name })} className="shrink-0 overflow-visible">
          <line x1={pad} y1={S - pad} x2={pad} y2={pad - 6} stroke="var(--rule)" />
          <line x1={pad} y1={S - pad} x2={S - pad + 6} y2={S - pad} stroke="var(--rule)" />
          <line x1={px(lo)} y1={py(lo)} x2={px(hi)} y2={py(hi)} stroke="var(--text-low)" strokeDasharray="3 3" />
          <text x={dx} y={dy} fontSize={11} fill="var(--text-low)" transform={`rotate(-45 ${dx} ${dy})`}>{t('tryouts.stats.scatter.diagonal')}</text>
          <text x={pad + 4} y={pad - 10} fontSize={11} fill="var(--text-low)">{t('tryouts.stats.scatter.y')}</text>
          <text x={S - pad + 6} y={S - 6} textAnchor="end" fontSize={11} fill="var(--text-low)">{t('tryouts.stats.scatter.x')}</text>
          {ticks.map((v) => (
            <g key={v}>
              <text x={px(v)} y={S - pad + 14} textAnchor="middle" fontSize={11} fill="var(--text-low)">{v}</text>
              <text x={pad - 5} y={py(v) + 4} textAnchor="end" fontSize={11} fill="var(--text-low)">{v}</text>
            </g>
          ))}
          {labels.map(({ s, x, y }) => (
            <g key={s.id}>
              <circle cx={px(s.goldPct!)} cy={py(s.damagePct!)} r={3} fill="var(--text-low)" />
              <text x={x} y={y} fontSize={11} fill="var(--text-low)">
                {t(`tryouts.stats.roleShort.${s.role}`)}{s === sameRole ? ` ${t('tryouts.stats.starterSuffix')}` : ''}
              </text>
            </g>
          ))}
          <circle cx={px(me.shares.goldPct)} cy={py(me.shares.damagePct)} r={5.5} fill="var(--accent)" stroke="var(--ground)" strokeWidth={1.5} />
          {/* A long Riot ID is cut: the sentence beside the plot has it in full. */}
          <text x={px(me.shares.goldPct)} y={py(me.shares.damagePct) - 9} textAnchor="middle" fontSize={12} fontWeight={700} fill="var(--accent)">{name.length > 14 ? `${name.slice(0, 13)}…` : name}</text>
        </svg>
        <p className="min-w-[10rem] flex-1 text-xs leading-relaxed text-ink">
          {t(`tryouts.stats.scatter.${side}`, { name, gold: F.pct(me.shares.goldPct), dmg: F.pct(me.shares.damagePct) })}
          {sameRole && who && data.reference.kind === 'starter' && (
            <> {t('tryouts.stats.scatter.ref', { who: cap(who), gold: F.pct(sameRole.goldPct!), dmg: F.pct(sameRole.damagePct!) })}</>
          )}
        </p>
      </div>
    </section>
  )
}

export function TrialStatsView({ data, name, evalAvg, gamesOpen, onToggleGames, onShowEvaluations }: {
  data: TrialTeamStats
  /** The player's short name (Riot ID without the tag). */
  name: string
  /** The staff's overall score (/ 5), null when unrated. */
  evalAvg: number | null
  gamesOpen: boolean
  onToggleGames: () => void
  onShowEvaluations: () => void
}) {
  const { t } = useTranslation()
  const F = useFormat()
  const words = useReferenceWords(data.reference)
  const stats = data.stats
  if (!stats) return null
  const confirmed = data.games >= MIN_GAMES
  const base = confirmed && words ? data.reference.stats : null
  const min = minutesOf(data.avgDurationSec)
  const baseMin = minutesOf(data.reference.avgDurationSec)
  const families = (keys: string[]) => FAMILIES.filter((f) => keys.includes(f.key)).map((f) => <Family key={f.key} family={f} stats={stats} base={base} min={min} baseMin={baseMin} />)
  return (
    <div className="space-y-5" data-trial-stats={confirmed ? 'confirmed' : 'early'}>
      <Band stats={stats} base={base} min={min} baseMin={baseMin} games={data.games} wins={stats.wins} confirmed={confirmed} />
      {confirmed ? (
        <>
          <div className="grid gap-6 border-b border-rule pb-4 md:grid-cols-2">
            <Curve data={data} refStats={base} refMin={baseMin} />
            <Sources data={data} />
          </div>
          {!words && <p className="text-xs text-ink-low">{t('tryouts.stats.noRef')}</p>}
          <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
            <div className="space-y-5">{families(['record', 'economy', 'vision'])}</div>
            <div className="space-y-5">
              {families(['combat', 'impact'])}
              <Scatter data={data} name={name} who={words?.who ?? null} />
            </div>
          </div>
          {words && (
            <p className="flex items-start gap-3 text-xs text-ink-low">
              <span className="mt-0.5 shrink-0"><GapBar gap={{ delta: 0.2, unit: 'pct', tone: 'better', bar: 0.6 }} /></span>
              <span>{t('tryouts.stats.legend', { who: words.legend })}</span>
            </p>
          )}
        </>
      ) : (
        <>
          <div className="rounded-lg border border-dashed border-rule-strong p-4 text-sm text-ink">
            <b className="font-semibold text-grave">{t('tryouts.stats.confirmTitle', { count: data.games })}</b>{' '}
            {t('tryouts.stats.confirmBody', { count: MIN_GAMES - data.games })}
          </div>
          <Sources data={data} />
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 text-sm">
        <button type="button" onClick={onToggleGames} aria-expanded={gamesOpen} className="text-brand hover:text-ink-hi">
          {gamesOpen ? t('tryouts.stats.hideGames') : t('tryouts.stats.showGames', { count: data.games })}
        </button>
        <button type="button" onClick={onShowEvaluations} className="text-brand hover:text-ink-hi">
          {evalAvg != null ? t('tryouts.stats.evals', { avg: F.f1.format(evalAvg) }) : t('tryouts.stats.evalsNone')}
        </button>
      </div>
    </div>
  )
}
