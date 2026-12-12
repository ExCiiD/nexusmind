import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronLeft, Loader2, Plus, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ExportMenu, exportLang } from '@/components/StatsExport/ExportMenu'
import { buildCompareSource } from '@/lib/statsExport/sources/screens'
import { useTeamSection } from '@/components/team/TeamSection'
import { useMinWidth } from '@/hooks/useMinWidth'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import type { SharedRosterMember } from '@/lib/team'
import type { SoloqGamesResult, TrialCandidate, TrialRole } from '@/lib/trials'
import { roundsAsEvaluations, type EvalRound, type TeamGrid } from '@/lib/teamEval'
import {
  COMPARE_DEFAULT_PERIOD, COMPARE_ROLES, COMPARE_MAX_PLAYERS, COMPARE_MIN_GAMES, COMPARE_MIN_PLAYERS, COMPARE_PERIODS, GRID_GAP_NET, SOLOQ_ROWS, STAT_ROWS,
  compareWindow, defaultSelection, gridColumn, gridRows, gridValue, picksFor, refKey, rowVerdict, statCell,
  type ComparePeriod, type ComparePick, type ComparePlayerRef, type CompareStatRow, type TrialCompareResult,
} from '@/lib/trialCompare'

type SoloqState = { state: 'loading' } | { state: 'ok'; summary: SoloqGamesResult['summary'] } | { state: 'none' }

const num = (v: number, format: CompareStatRow['format'] | 'dec1', lang: string) =>
  format === 'pct' ? `${Math.round(v)} %` : v.toLocaleString(lang, { minimumFractionDigits: format === 'dec2' ? 2 : format === 'dec1' ? 1 : 0, maximumFractionDigits: format === 'dec2' ? 2 : format === 'dec1' ? 1 : 0 })

/**
 * Essais › Comparer (decision 12/12, mock-up docs/notes/essais-comparaison): 2 to 4 players of one lane, trial
 * candidates and the lane's roster (subs, the starter as a reference). Left the staff grid (candidates only: the
 * roster has no evaluation), right the game stats over one window for everyone. Best of a row in gold, « Écart » =
 * highest − lowest, marked when net. Under 1280 px the two sides are tabs. Rules and settings: src/lib/trialCompare.ts.
 */
export function CompareView({ groupId, grid, candidates, roster, from, onBack }: {
  groupId: string
  /** 12/12: the group's team-play grid (useTeamGrid). */
  grid: TeamGrid
  candidates: readonly TrialCandidate[]
  roster: readonly SharedRosterMember[]
  /** The candidate the view was opened from (first column, its lane). */
  from: string | null
  onBack: () => void
}) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const teamGroups = useTeamSection().groups
  const groupNameOf = (id: string) => teamGroups.find((g) => g.id === id)?.name ?? ''
  const wide = useMinWidth(1280)
  const opened = candidates.find((c) => c.id === from) ?? null
  const [role, setRole] = useState<TrialRole>(opened?.role ?? 'TOP')
  const picks = useMemo(() => picksFor(role, candidates, roster), [role, candidates, roster])
  const [selection, setSelection] = useState<ComparePlayerRef[]>(() => defaultSelection(picksFor(opened?.role ?? 'TOP', candidates, roster), from))
  const [period, setPeriod] = useState<ComparePeriod>(COMPARE_DEFAULT_PERIOD)
  const [tab, setTab] = useState<'grid' | 'stats'>('grid')
  const [picker, setPicker] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)

  const changeRole = (r: TrialRole) => { setRole(r); setSelection(defaultSelection(picksFor(r, candidates, roster), null)) }
  const toggle = (ref: ComparePlayerRef) => setSelection((cur) => cur.some((x) => refKey(x) === refKey(ref)) ? cur.filter((x) => refKey(x) !== refKey(ref)) : cur.length >= COMPARE_MAX_PLAYERS ? cur : [...cur, ref])

  useEffect(() => {
    if (!picker) return
    const close = (e: MouseEvent) => { if (!pickerRef.current?.contains(e.target as Node)) setPicker(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicker(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [picker])

  const chosen = selection.map((ref) => picks.find((p) => refKey(p.ref) === refKey(ref))).filter((p): p is ComparePick => !!p)
  const trialOf = (p: ComparePick) => (p.ref.kind === 'trial' ? candidates.find((c) => c.id === (p.ref as { candidateId: string }).candidateId) ?? null : null)
  const windowCands = chosen.map(trialOf).filter((c): c is TrialCandidate => !!c)
  const keys = chosen.map((p) => refKey(p.ref)).join(',')
  const enough = chosen.length >= COMPARE_MIN_PLAYERS

  const q = useCachedResource<TrialCompareResult>(enough ? groupKey(groupId, `trial-compare:${period}:${keys}`) : null, () =>
    window.api.trialsCompare(groupId, chosen.map((p) => p.ref), compareWindow(period, windowCands, Date.now())))
  const statsOf = (p: ComparePick) => q.data?.players.find((x) => x.key === refKey(p.ref)) ?? null

  // SoloQ: the last page of 12 ranked solo games of each player (the same page as the file's SoloQ tab, cached 30 min).
  const [soloq, setSoloq] = useState<Record<string, SoloqState>>({})
  useEffect(() => {
    for (const p of chosen) {
      const k = refKey(p.ref)
      if (soloq[k]) continue
      setSoloq((s) => ({ ...s, [k]: { state: 'loading' } }))
      const page = p.ref.kind === 'trial' ? window.api.trialsSoloqGames(p.ref.candidateId, { offset: 0 }) : window.api.rosterSoloqGames(groupId, p.ref.rosterId, { offset: 0 })
      page.then((r) => setSoloq((s) => ({ ...s, [k]: { state: 'ok', summary: r.summary } })), () => setSoloq((s) => ({ ...s, [k]: { state: 'none' } })))
    }
  }, [keys]) // eslint-disable-line react-hooks/exhaustive-deps

  const window_ = q.data?.window ?? compareWindow(period, windowCands, Date.now())
  const day = (ms: number) => new Date(ms).toLocaleDateString(lang, { day: 'numeric', month: 'short' })
  const windowLabel = `${day(window_.from)} → ${day(window_.to - 1)}`
  const kindLabel = (p: ComparePick) => t(`tryouts.compare.kind.${p.kind}`)

  // The grid: the candidates with at least one grid score; the others are named in one line.
  // 12/12: the roster players' evaluation rounds (Coaching › Joueurs › Évaluation), read by the staff.
  const rosterUsers = chosen.map((p) => p.userId).filter((u): u is string => !!u)
  const evalsQ = useCachedResource<EvalRound[]>(rosterUsers.length ? groupKey(groupId, `player-evals:${[...rosterUsers].sort().join(',')}`) : null,
    () => window.api.playerEvalsList(groupId, rosterUsers).catch(() => [] as EvalRound[]))
  const evalsOf = (p: ComparePick) => (p.userId ? roundsAsEvaluations((evalsQ.data ?? []).filter((r) => r.playerId === p.userId)) : [])
  const gridCols = chosen.map((p) => {
    const c = trialOf(p)
    const col = gridColumn(c ? c.evaluations : evalsOf(p), grid, role)
    return { p, col: col.byCriterion.size > 0 ? col : null }
  })
  const rated = gridCols.filter((x) => x.col)
  const unrated = gridCols.filter((x) => !x.col)
  const rows = gridRows(grid, role)

  // Export des stats (12/12): the stats side by side for everyone; the grid goes to the data and the PDF only (never an
  // image) and, for a roster player, from his VISIBLE rounds only (Essais session's rule).
  const exportSource = useMemo(() => {
    if (!enough || !q.data) return null
    const visibleCol = (p: ComparePick) => {
      const c = trialOf(p)
      const evals = c ? c.evaluations : p.userId ? roundsAsEvaluations((evalsQ.data ?? []).filter((r) => r.playerId === p.userId && r.visible)) : []
      const col = gridColumn(evals, grid, role)
      return col.byCriterion.size > 0 ? col : null
    }
    const cols = chosen.map(visibleCol)
    return buildCompareSource({
      roleLabel: t(`tryouts.roles.${role}`), windowLabel,
      players: chosen.map((p) => ({ name: p.displayName, kind: kindLabel(p) })),
      stats: STAT_ROWS.map((row) => ({ key: row.key, label: t(`tryouts.stats.fig.${row.key}`), format: row.format, values: chosen.map((p) => statCell(row, statsOf(p)).value) })),
      grid: rows.map((r) => ({ label: r.kind === 'overall' ? t('tryouts.compare.overall') : r.label, level: r.kind, values: cols.map((col) => gridValue(col, r)) })),
    }, groupNameOf(groupId), t, exportLang(i18n.language))
  }, [enough, q.data, evalsQ.data, keys, role, windowLabel, grid, t, i18n.language]) // eslint-disable-line react-hooks/exhaustive-deps -- chosen / picks follow `keys` and `role`

  const head = (list: ReadonlyArray<{ p: ComparePick; sub?: string }>) => list.map(({ p, sub }) => (
    <div key={refKey(p.ref)} role="columnheader" className="flex min-w-0 flex-col justify-end border-b border-rule px-2 pb-1.5 pt-1.5">
      <span className={cn('truncate font-bold text-ink-hi', chosen.length >= COMPARE_MAX_PLAYERS ? 'text-[13px]' : 'text-sm')} title={p.displayName}>{p.displayName}</span>
      <span className={cn('truncate text-[11px]', p.ref.kind === 'roster' ? 'text-brand' : 'text-ink-low')}>{sub ?? kindLabel(p)}</span>
    </div>
  ))

  const gapCell = (gap: number | null, net: boolean, text: string, cls?: string) => (
    <div role="cell" className={cn('flex items-center justify-end gap-1.5 border-b border-rule/50 px-2 text-[13px] tabular-nums', net ? 'font-bold text-ink-hi' : 'text-ink-low', cls)}>
      {net && <span aria-hidden className="h-1.5 w-1.5 rounded-[1px] bg-[#F0A35E]" />}{gap == null ? '—' : text}
      {net && <span className="sr-only">{t('tryouts.compare.netGap')}</span>}
    </div>
  )

  const gridTable = rated.length === 0 ? null : (
    <div role="table" aria-label={t('tryouts.compare.gridTitle', { role: t(`tryouts.roles.${role}`) })} className="grid min-h-0 flex-1 overflow-y-auto border-t border-rule"
      style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${rated.length}, minmax(76px, 104px)) 54px`, gridTemplateRows: `minmax(42px,auto) repeat(${rows.length}, minmax(19px, 1fr))` }}>
      <div role="columnheader" className="flex items-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('tryouts.compare.gridUnit')}</div>
      {head(rated.map(({ p, col }) => ({ p, sub: `${kindLabel(p)} · ${t('tryouts.compare.staff', { count: col!.raters })}` })))}
      <div role="columnheader" className="flex items-end justify-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('tryouts.compare.gap')}</div>
      {rows.map((row, i) => {
        const vals = rated.map(({ col }) => gridValue(col, row))
        const { best, gap } = rowVerdict(vals)
        const band = row.kind === 'overall' ? 'bg-[#141824] font-bold text-ink-hi' : row.kind === 'family' ? 'bg-surface font-bold text-ink-hi' : ''
        const label = row.kind === 'overall' ? t('tryouts.compare.overall') : row.kind === 'family' ? row.label : row.label
        return (
          <div key={i} role="row" className="contents">
            <div role="rowheader" title={label} className={cn('flex min-w-0 items-center border-b border-rule/50 px-2 text-[13px]', band, row.kind === 'criterion' ? 'pl-5 text-ink' : '')}><span className="truncate">{label}</span></div>
            {vals.map((v, k) => (
              <div key={k} role="cell" className={cn('flex items-center gap-2 border-b border-rule/50 px-2 text-[13px] tabular-nums', band)}>
                <span className={cn('min-w-[1.75rem]', v != null && v === best ? 'font-bold text-brand' : v == null ? 'text-ink-low' : '')}>{v == null ? '—' : num(v, 'dec1', lang)}</span>
                {v != null && <span aria-hidden className="h-1 w-10 overflow-hidden rounded-sm bg-[#232838]"><span className={cn('block h-full', v === best ? 'bg-[#D7B355]' : 'bg-[#6B7591]')} style={{ width: `${(v / 5) * 100}%` }} /></span>}
                {v === best && v != null && <span className="sr-only">{t('tryouts.compare.best')}</span>}
              </div>
            ))}
            {gapCell(gap, gap != null && gap >= GRID_GAP_NET - 1e-9, gap == null ? '—' : num(gap, 'dec1', lang), band)}
          </div>
        )
      })}
    </div>
  )

  const unratedLine = unrated.length > 0 && (
    <p className="pt-1.5 text-xs text-ink-low" data-testid="compare-unrated">
      {unrated.map(({ p }) => `${p.displayName} (${kindLabel(p).toLowerCase()})`).join(', ')}{' : '}
      {t(unrated.some(({ p }) => p.ref.kind === 'trial') ? 'tryouts.compare.noEvalMixed' : 'tryouts.compare.noEval', { count: unrated.length })}
    </p>
  )

  const statsCols = chosen.map((p) => ({ p, s: statsOf(p) }))
  const statsTable = (
    <div role="table" aria-label={t('tryouts.compare.statsTitle')} className="grid min-h-0 flex-1 overflow-y-auto border-t border-rule"
      style={{ gridTemplateColumns: `minmax(8.5rem,1fr) repeat(${chosen.length}, minmax(64px, 112px)) 68px`, gridTemplateRows: `minmax(42px,auto) repeat(${STAT_ROWS.length + SOLOQ_ROWS.length + 3}, minmax(22px, 1fr))` }}>
      <div role="columnheader" className="flex items-end whitespace-nowrap border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('tryouts.compare.perGame')}</div>
      {head(statsCols.map(({ p }) => ({ p })))}
      <div role="columnheader" className="flex items-end justify-end border-b border-rule px-2 pb-1.5 text-[11px] text-ink-low">{t('tryouts.compare.gap')}</div>
      <div role="row" className="contents"><div role="rowheader" className="col-span-full flex items-center bg-surface px-2 text-xs font-bold text-ink-hi">{t('tryouts.compare.withTeam', { period: windowLabel })}</div></div>
      {STAT_ROWS.map((row) => {
        const cells = statsCols.map(({ s }) => statCell(row, s))
        const { best, gap } = row.plain ? { best: null, gap: null } : rowVerdict(cells.map((c) => (c.counts ? c.value : null)), row.lowerBetter)
        const net = gap != null && row.net != null && gap >= row.net - 1e-9
        return [
          <div key={row.key} role="row" className="contents">
            <div role="rowheader" className="flex items-center whitespace-nowrap border-b border-rule/50 px-2 text-[13px] text-ink">{t(`tryouts.stats.fig.${row.key}`)}</div>
            {cells.map((c, k) => (
              <div key={k} role="cell" className={cn('flex items-center border-b border-rule/50 px-2 text-[13px] tabular-nums', q.data == null ? 'text-ink-low' : c.value != null && c.value === best && c.counts ? 'font-bold text-brand' : !c.counts && row.key !== 'games' ? 'text-[#6B7591]' : '')}>
                {q.data == null ? (k === 0 && q.loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '') : c.value == null ? '—' : num(c.value, row.format, lang)}
              </div>
            ))}
            {gapCell(gap, net, gap == null ? '—' : row.share ? t('tryouts.compare.pts', { n: Math.round(gap) }) : num(gap, row.format === 'pct' ? 'int' : row.format, lang))}
          </div>,
          row.key === 'games' && (
            <div key="sources" role="row" className="contents">
              <div role="rowheader" className="flex items-center whitespace-nowrap border-b border-rule/50 px-2 text-[13px] text-ink">{t('tryouts.compare.sources')}</div>
              {statsCols.map(({ s }, k) => <div key={k} role="cell" className="flex items-center border-b border-rule/50 px-2 text-[13px] tabular-nums">{s ? `${s.sources.flex} · ${s.sources.scrim + s.sources.tournament}` : ''}</div>)}
              {gapCell(null, false, '—')}
            </div>
          ),
        ]
      })}
      <div role="row" className="contents"><div role="rowheader" className="col-span-full flex items-center bg-surface px-2 text-xs font-bold text-ink-hi">{t('tryouts.compare.soloq')}</div></div>
      {SOLOQ_ROWS.map((row) => {
        const vals = chosen.map((p) => { const st = soloq[refKey(p.ref)]; if (st?.state !== 'ok' || st.summary.games === 0) return null; const s = st.summary; return row.key === 'wr' ? (s.winRate == null ? null : s.winRate * 100) : row.key === 'kda' ? s.kda : s.csPerMin })
        const { best, gap } = rowVerdict(vals)
        return (
          <div key={row.key} role="row" className="contents">
            <div role="rowheader" className="flex items-center whitespace-nowrap border-b border-rule/50 px-2 text-[13px] text-ink">{t(`tryouts.stats.fig.${row.key}`)}</div>
            {chosen.map((p, k) => {
              const st = soloq[refKey(p.ref)]
              const v = vals[k]
              return (
                <div key={k} role="cell" title={st?.state === 'none' ? t('tryouts.compare.soloqNone') : undefined} className={cn('flex items-center border-b border-rule/50 px-2 text-[13px] tabular-nums', v != null && v === best ? 'font-bold text-brand' : v == null ? 'text-ink-low' : '')}>
                  {st?.state === 'loading' || !st ? <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-low" /> : v == null ? '—' : num(v, row.format, lang)}
                </div>
              )
            })}
            {gapCell(gap, gap != null && gap >= row.net - 1e-9, gap == null ? '—' : row.share ? t('tryouts.compare.pts', { n: Math.round(gap) }) : num(gap, row.format, lang))}
          </div>
        )
      })}
    </div>
  )

  const legend = (
    <p className="flex flex-wrap gap-x-4 text-[11.5px] leading-relaxed text-ink-low">
      <span><b className="font-bold text-brand">{t('tryouts.compare.legendBestLead')}</b> {t('tryouts.compare.legendBest')}</span>
      {rated.length > 0 && (wide || tab === 'grid') && <span><span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-[1px] bg-[#F0A35E]" /><b className="font-bold text-ink-hi">{t('tryouts.compare.gap')}</b> {t('tryouts.compare.legendGap')}</span>}
      {(wide || tab === 'stats' || rated.length === 0) && <span>{t('tryouts.compare.legendMin', { count: COMPARE_MIN_GAMES })}</span>}
    </p>
  )

  const chip = (p: ComparePick) => (
    <span key={refKey(p.ref)} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-rule px-2 py-1 text-[13px] text-ink-hi">
      {p.displayName}{p.ref.kind === 'roster' && <span className="text-xs text-ink-low">{kindLabel(p).toLowerCase()}</span>}
      <button type="button" aria-label={t('tryouts.compare.remove', { name: p.displayName })} className="text-ink-low hover:text-ink-hi" onClick={() => toggle(p.ref)}><X className="h-3.5 w-3.5" /></button>
    </span>
  )

  const addButton = (
    <div ref={pickerRef} className="relative">
      <button type="button" aria-expanded={picker} aria-haspopup="listbox" onClick={() => setPicker((v) => !v)}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-dashed border-rule px-2 py-1 text-[13px] text-brand hover:border-brand">
        <Plus className="h-3.5 w-3.5" />{t('tryouts.compare.add', { n: chosen.length, max: COMPARE_MAX_PLAYERS })}
      </button>
      {picker && (
        <div role="listbox" aria-multiselectable aria-label={t('tryouts.compare.pickerLabel')} className="absolute right-0 top-full z-30 mt-1.5 w-72 rounded-lg border border-rule bg-[#121620] p-2 text-[13px] shadow-[0_12px_30px_rgba(0,0,0,.55)]">
          {(['trial', 'roster'] as const).map((kind) => {
            const list = picks.filter((p) => p.ref.kind === kind)
            return (
              <div key={kind}>
                <p className="px-2 pb-1 pt-1.5 text-[11px] font-bold uppercase text-ink-low">{t(`tryouts.compare.picker.${kind}`, { role: t(`tryouts.roles.${role}`) })}</p>
                {list.length === 0 && <p className="px-2 py-1 text-xs text-ink-low">{t('tryouts.compare.picker.none')}</p>}
                {list.map((p) => {
                  const on = selection.some((x) => refKey(x) === refKey(p.ref))
                  const full = !on && selection.length >= COMPARE_MAX_PLAYERS
                  return (
                    <button key={refKey(p.ref)} type="button" role="option" aria-selected={on} disabled={full} onClick={() => toggle(p.ref)}
                      className={cn('flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-ink-hi', on && 'bg-[#1B2030]', full ? 'opacity-50' : 'hover:bg-[#1B2030]')}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={cn('inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border', on ? 'border-brand bg-brand text-black' : 'border-rule')}>{on && <Check className="h-3 w-3" />}</span>
                        <span className="truncate">{p.displayName}</span>
                      </span>
                      <span className="shrink-0 text-[11.5px] text-ink-low">{p.kind === 'starter' ? t('tryouts.compare.picker.reference') : kindLabel(p).toLowerCase()}{p.games != null ? ` · ${t('tryouts.list.games', { count: p.games })}` : ''}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
          <p className="mt-1 border-t border-rule px-2 pt-1.5 text-[11.5px] text-ink-low">{t('tryouts.compare.picker.hint', { min: COMPARE_MIN_PLAYERS, max: COMPARE_MAX_PLAYERS })}</p>
        </div>
      )}
    </div>
  )

  const periodSelect = (
    <label className="flex items-center gap-1.5 whitespace-nowrap rounded border border-rule px-2.5 py-1 text-[13px] text-ink">
      <span>{t('tryouts.compare.period')}</span>
      <select value={period} onChange={(e) => setPeriod(e.target.value as ComparePeriod)} className="bg-transparent font-semibold text-ink-hi focus:outline-none" aria-label={t('tryouts.compare.period')}>
        {COMPARE_PERIODS.map((p) => <option key={p} value={p} className="bg-[#121620]">{t(`tryouts.compare.periods.${p}`)}</option>)}
      </select>
    </label>
  )

  const backButton = <button type="button" onClick={onBack} className="inline-flex items-center text-[13px] text-ink-low hover:text-ink-hi"><ChevronLeft className="h-3.5 w-3.5" />{t('tryouts.compare.back')}</button>
  const title = <h2 className="font-display text-2xl font-bold normal-case text-ink-hi">{t('tryouts.compare.title')}</h2>
  const rolePills = (
    <div role="radiogroup" aria-label={t('tryouts.compare.role')} className="flex gap-0.5 rounded-md border border-rule p-[3px] font-display">
      {COMPARE_ROLES.map((r) => (
        <button key={r} type="button" role="radio" aria-checked={r === role} onClick={() => changeRole(r)}
          className={cn('rounded px-2.5 py-1 text-[13px]', r === role ? 'bg-[#1E2330] font-semibold text-ink-hi' : 'text-ink hover:text-ink-hi')}>{t(`tryouts.roles.${r}`)}</button>
      ))}
    </div>
  )

  const gridPanel = (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={t('tryouts.compare.gridTitle', { role: t(`tryouts.roles.${role}`) })}>
      {wide && <div className="flex items-baseline justify-between pb-1.5"><h3 className="font-display text-[13px] font-bold normal-case text-ink-hi">{t('tryouts.compare.gridTitle', { role: t(`tryouts.roles.${role}`) })}</h3><span className="text-xs text-ink-low">{t('tryouts.compare.gridMeta')}</span></div>}
      {gridTable}
      {unratedLine}
    </section>
  )
  const statsPanel = (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={t('tryouts.compare.statsTitle')}>
      {wide && <div className="flex items-baseline justify-between pb-1.5"><h3 className="font-display text-[13px] font-bold normal-case text-ink-hi">{t('tryouts.compare.statsTitle')}</h3><span className="text-xs text-ink-low">{t('tryouts.compare.samePeriod')}</span></div>}
      {q.failed ? <p className="border-t border-rule pt-2 text-sm text-ink-low">{t('tryouts.compare.statsFailed')} <button className="font-semibold text-brand" onClick={() => { void q.load() }}>{t('tryouts.compare.retry')}</button></p> : statsTable}
    </section>
  )

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5" data-testid="trials-compare">
      {wide ? (
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
          {backButton}{title}{rolePills}
          <div className="ml-1.5 flex flex-wrap items-center gap-1.5">{chosen.map(chip)}{chosen.length < COMPARE_MAX_PLAYERS && addButton}</div>
          <div className="ml-auto flex items-center gap-2">{periodSelect}<ExportMenu source={exportSource} /></div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-3.5">
            {backButton}{title}
            <label className="flex items-center gap-1.5 rounded border border-rule px-2.5 py-1 text-[13px] text-ink">
              <span>{t('tryouts.compare.role')}</span>
              <select value={role} onChange={(e) => changeRole(e.target.value as TrialRole)} className="bg-transparent font-semibold text-ink-hi focus:outline-none">
                {COMPARE_ROLES.map((r) => <option key={r} value={r} className="bg-[#121620]">{t(`tryouts.roles.${r}`)}</option>)}
              </select>
            </label>
            <div className="ml-auto flex items-center gap-2">{periodSelect}{chosen.length < COMPARE_MAX_PLAYERS && addButton}<ExportMenu source={exportSource} /></div>
          </div>
          <div className="flex items-end gap-3 border-b border-rule">
            <div role="tablist" className="flex flex-1 gap-4">
              {(rated.length === 0 ? ['stats'] as const : ['grid', 'stats'] as const).map((k) => (
                <button key={k} role="tab" type="button" aria-selected={tab === k || rated.length === 0} onClick={() => setTab(k)}
                  className={cn('pb-2 pt-1 text-sm', tab === k || rated.length === 0 ? '-mb-px border-b-2 border-brand font-semibold text-ink-hi' : 'text-ink-low hover:text-ink')}>
                  {k === 'grid' ? t('tryouts.compare.tabGrid') : t('tryouts.compare.statsTitle')}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-end gap-1.5 pb-1.5">{chosen.map(chip)}</div>
          </div>
        </>
      )}

      {!enough ? (
        <p className="text-sm text-ink-low" data-testid="compare-pick-more">{t('tryouts.compare.pickMore', { min: COMPARE_MIN_PLAYERS, role: t(`tryouts.roles.${role}`) })}</p>
      ) : rated.length === 0 ? (
        // Nobody to compare on the grid (subs, starter, candidates not rated yet): the stats take the whole width.
        <div className="flex min-h-0 flex-1 flex-col">{unratedLine && <div className="pb-1.5">{unratedLine}</div>}{statsPanel}</div>
      ) : wide ? (
        // The stats side keeps room for every player's name (8.5 rem of labels, ~96 px a player, the gap column).
        <div className="grid min-h-0 flex-1 gap-4" style={{ gridTemplateColumns: `minmax(0,1.25fr) minmax(${136 + chosen.length * 96 + 68}px,1fr)` }}>{gridPanel}{statsPanel}</div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">{tab === 'grid' ? gridPanel : statsPanel}</div>
      )}
      {enough && legend}
    </div>
  )
}
