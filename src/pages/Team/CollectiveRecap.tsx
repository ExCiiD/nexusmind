/**
 * Lot 20 · « Fiches de session » (DIRECTION « Lot 20 » + « Révision 2 », maquettes v2/46-stats-coach-3-fiches,
 * -joueur-2-fiches, -vide-fiches): the recap the user asked for (« pas tout »), no curve (rév. 2):
 *  - 4 cards: value, the gap with the 4 sessions before, what makes it (3 or 4 lines; 3 under 1200 px):
 *    objectives prepared (prio included), fight conversion, isolated deaths, vision;
 *  - the team's Empreinte (10 LOCKED axes): the checked players' mean against the sessions before;
 *  - « Par joueur » on the same figures, lane order; an unchecked player stays, greyed, « hors moyenne ».
 * The full average of the sheets left Stats collectives (DECISIONS 03/12); each session keeps its own sheet.
 */
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PlayerRadar } from '@/components/TeamSession/PlayerRadar'
import type { SessionSheets, SheetPlayerFigures } from '@/lib/collectiveStatsCore'
import type { SynergyPlayerStats } from '@/lib/synergyStats'
import {
  RECAP_KEYS, compareRaw, conversionCard, deathsCard, deltaOf, meanRaw, prepCard, recapValue, sheetOf, strongWeak, visionCard,
} from '@/lib/collectiveRecapCore'
import { nf } from '@/lib/format'
import { cn } from '@/lib/utils'
import { recapLabelKey } from './CollectiveDetail'

const dash = '—'
const pc = (v: number | null | undefined) => (v == null ? dash : `${Math.round(v)} %`)
const d1 = (v: number | null | undefined) => (v == null ? dash : nf(v, 1))

/** The gap with the sessions before: points for a %, one decimal for a rate; green when it is better. */
function Gap({ d, unit, lowerIsBetter = false }: { d: number | null; unit: 'pts' | 'n'; lowerIsBetter?: boolean }) {
  if (d == null) return null
  const r = unit === 'pts' ? Math.round(d) : Math.round(d * 10) / 10
  if (r === 0) return <span className="text-xs text-ink-low">=</span>
  const good = lowerIsBetter ? r < 0 : r > 0
  return <span className={cn('text-xs font-semibold tabular-nums', good ? 'text-win' : 'text-grave')}>{r > 0 ? '+' : '−'}{unit === 'pts' ? `${Math.abs(r)} pts` : nf(Math.abs(r), 1)}</span>
}

function RecapCard({ title, hint, value, gap, vs, sub, lines, ghost }: {
  title: string; hint?: string; value: string; gap: ReactNode; vs: string | null; sub: string
  lines: Array<{ label: string; value: string; warn?: boolean } | null>; ghost?: boolean
}) {
  const shown = lines.filter((l): l is NonNullable<typeof l> => !!l)
  return (
    <section aria-label={title} className={cn('flex min-w-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-2.5', ghost && 'opacity-45')} data-recap-card>
      <h3 className="font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{title}{hint && <span className="ml-2 font-sans text-xs font-normal normal-case tracking-normal text-ink-low">{hint}</span>}</h3>
      <div className="mt-1 flex items-baseline gap-2 whitespace-nowrap" title={vs ?? undefined}>
        <span className="font-display text-[28px] font-bold leading-none tabular-nums text-ink-hi">{value}</span>
        {gap}
        {vs && <span className="ml-auto hidden text-[11px] text-ink-low xl:inline">{vs}</span>}
      </div>
      <p className="mt-1 truncate text-[11px] text-ink-low" title={sub}>{sub}</p>
      <dl className="mt-1.5">
        {shown.map((l, i) => (
          <div key={l.label} className={cn('flex h-[26px] items-center justify-between gap-3 border-t border-rule/60 text-[13px]', i === 3 && 'max-[1199px]:hidden')}>
            <dt className="truncate text-ink">{l.label}</dt>
            <dd className={cn('shrink-0 font-semibold tabular-nums', l.warn ? 'text-brand' : 'text-ink-hi')}>{l.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

export function SheetsRecap({ sheets, previous, radarBefore, rows, counted, nameOf, roleOf, onWiden, onPlan, onOpenSessions, canPlan, allGames = false }: {
  /**
   * v2.0 feedback (11/12): what the team Empreinte compares with, like the solo one (the window before: « Les 30 j
   * d'avant »). Absent: the Empreinte compares with `previous` as the cards do.
   */
  radarBefore?: { sheets: SessionSheets; label: string } | null
  /** v2 (10/12): the figures are over every game played together (Stats collectives › Parties), not only the sessions'. */
  allGames?: boolean
  sheets: SessionSheets | null | undefined
  previous: SessionSheets | null | undefined
  /** Every table row, lane order. */
  rows: SynergyPlayerStats[]
  counted: (p: SynergyPlayerStats) => boolean
  nameOf: (p: SynergyPlayerStats) => string
  roleOf: (p: SynergyPlayerStats) => string
  onWiden?: () => void
  onPlan?: () => void
  onOpenSessions: () => void
  canPlan: boolean
}) {
  const { t } = useTranslation()
  const empty = !sheets || !sheets.team || sheets.team.gamesCounted === 0
  const team = sheets?.team ?? null, before = previous?.team ?? null
  const mine = (s: SessionSheets | null | undefined) => rows.filter(counted).map((r) => sheetOf(s, r)).filter((x): x is SheetPlayerFigures => !!x)
  const nowSheets = mine(sheets), beforeSheets = mine(previous)
  const prep = prepCard(team), prepB = prepCard(before)
  const conv = conversionCard(team), convB = conversionCard(before)
  const deaths = deathsCard(team), deathsB = deathsCard(before)
  const vision = visionCard(nowSheets), visionB = visionCard(beforeSheets)
  const vs = allGames
    ? (previous && previous.games > 0 ? t('team.v2.vsSessions', { count: previous.games }) : t('team.v2.noSessions'))
    : previous && previous.sessions > 0 ? t('team.lot20.recap.vsBefore', { count: previous.sessions }) : t('team.lot20.noBefore')
  const teamRaw = meanRaw(nowSheets.map((s) => s.radarRaw))
  const radarBeforeSheets = radarBefore ? mine(radarBefore.sheets) : beforeSheets
  const teamAxes = compareRaw(teamRaw, meanRaw(radarBeforeSheets.map((s) => s.radarRaw)))
  const radarLabels = radarBefore
    ? { player: t('team.v2.periodNow'), other: radarBefore.label }
    : allGames ? { player: t('team.v2.allGamesShort'), other: t('team.v2.sessionsShort') } : { player: t('team.lot20.recap.now'), other: t('team.lot20.recap.before') }
  const counter = (n: number | null | undefined) => (n == null ? dash : String(n))

  const cards = (
    <>
      <RecapCard title={t('team.lot20.recap.prep')} hint={t('team.lot20.recap.prepHint')} ghost={empty}
        value={pc(prep?.pct)} gap={<Gap d={deltaOf(prep?.pct ?? null, prepB?.pct)} unit="pts" />} vs={empty ? null : vs}
        sub={prep ? t('team.lot20.recap.prepSub', { taken: prep.taken, total: prep.total }) : t('team.lot20.recap.noValue')}
        lines={[
          { label: t('team.lot20.recap.prioSide'), value: pc(prep?.prioSidePct) },
          { label: t('team.lot20.recap.prioMid'), value: pc(prep?.prioMidPct) },
          { label: t('team.lot20.recap.wardsBefore'), value: d1(prep?.wardsBefore) },
          prep?.noPrio ? { label: t('team.lot20.recap.noPrio'), value: t('team.lot20.recap.nOf', { n: prep.noPrio.n, of: prep.noPrio.of }), warn: prep.noPrio.n > 0 } : null,
        ]} />
      <RecapCard title={t('team.lot20.recap.conversion')} ghost={empty}
        value={pc(conv?.pct)} gap={<Gap d={deltaOf(conv?.pct ?? null, convB?.pct)} unit="pts" />} vs={empty ? null : vs}
        sub={conv ? t('team.lot20.recap.conversionSub', { converted: conv.converted, won: conv.fightsWon }) : t('team.lot20.recap.noValue')}
        lines={[
          { label: t('team.lot20.recap.onObjective'), value: counter(conv?.byObjective) },
          { label: t('team.lot20.recap.onCamps'), value: counter(conv?.camps) },
          { label: t('team.lot20.recap.onPlates'), value: counter(conv?.plates) },
        ]} />
      <RecapCard title={t('team.lot20.recap.deaths')} ghost={empty}
        value={d1(deaths?.perGame)} gap={<Gap d={deltaOf(deaths?.perGame ?? null, deathsB?.perGame)} unit="n" lowerIsBetter />} vs={empty ? null : vs}
        sub={deaths ? t('team.lot20.recap.deathsSub', { isolated: deaths.isolated, total: deaths.total, games: team?.gamesWithTimeline ?? 0 }) : t('team.lot20.recap.noValue')}
        lines={[
          { label: t('team.lot20.recap.before14'), value: d1(deaths?.early) },
          { label: t('team.lot20.recap.mid'), value: d1(deaths?.mid) },
          { label: t('team.lot20.recap.late'), value: d1(deaths?.late) },
          deaths?.inFight != null ? { label: t('team.lot20.recap.inFight'), value: d1(deaths.inFight) } : null,
        ]} />
      <RecapCard title={t('team.lot20.recap.vision')} ghost={empty}
        value={pc(vision?.precisePct)} gap={<Gap d={deltaOf(vision?.precisePct ?? null, visionB?.precisePct)} unit="pts" />} vs={empty ? null : vs}
        sub={vision ? t('team.lot20.recap.visionSub') : t('team.lot20.recap.noValue')}
        lines={[
          { label: t('team.lot20.recap.setupPerObjective'), value: d1(vision?.setupPerObjective) },
          { label: t('team.lot20.recap.deepPerGame'), value: d1(vision?.deepPerGame) },
          { label: t('team.lot20.recap.bad'), value: pc(vision?.badPct), warn: (vision?.badPct ?? 0) > 0 },
        ]} />
    </>
  )

  const fp = (v: number | null, k: typeof RECAP_KEYS[number]) => (v == null ? dash : k === 'isolated' || k === 'setup' ? nf(v, 1) : `${Math.round(v)} %`)
  const axisLabel = (k: string) => t(`teamSessions.detail.indiv.axis.${k}`, { defaultValue: k })
  const firstRow = rows.find((r) => sheetOf(sheets, r))
  const firstSheet = firstRow ? sheetOf(sheets, firstRow) : null

  return (
    <div className="flex min-h-full flex-col gap-2.5" data-sheets-recap>
      {empty ? (
        <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-brand/40 bg-brand/[0.06] px-4 py-3" data-state="no-sheets">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink-hi">{allGames ? t('team.v2.sheetEmptyTitle') : t('team.lot20.recap.emptyTitle')}</p>
            <p className="mt-0.5 text-xs text-ink">{allGames ? t('team.v2.sheetEmptyBody') : t('team.lot20.recap.emptyBody')}</p>
          </div>
          {onWiden && <button type="button" onClick={onWiden} className="h-8 rounded-md border border-rule-strong px-3 text-xs font-semibold text-ink-hi hover:bg-raised">{t('team.lot20.recap.widen')}</button>}
          {canPlan && onPlan && <button type="button" onClick={onPlan} className="h-8 rounded-md bg-brand px-3 text-xs font-semibold text-ground hover:brightness-110">{t('team.lot20.recap.plan')}</button>}
        </div>
      ) : (
        <div className="flex shrink-0 flex-wrap items-baseline gap-x-3 text-xs text-ink-low">
          <span>{allGames ? t('team.v2.sheetMeta', { games: team!.gamesCounted, timeline: team!.gamesWithTimeline, sessions: sheets!.sessions }) : t('team.lot20.recap.meta', { sessions: sheets!.sessions, games: team!.gamesCounted, timeline: team!.gamesWithTimeline })}</span>
          <button type="button" onClick={onOpenSessions} className="ml-auto font-semibold text-link hover:underline">{t('team.lot20.recap.openSessions')} ›</button>
        </div>
      )}
      {/* Empty: the ghost fills the page (no hole under it); else the cards keep their height and « Par joueur » takes the rest. */}
      <div className={cn('grid min-h-0 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.95fr)]', empty ? 'flex-1 lg:grid-rows-[minmax(0,1fr)]' : 'shrink-0')}>
        <div className={cn('grid min-w-0 gap-3 sm:grid-cols-2 lg:col-span-2', empty && 'sm:grid-rows-2')}>{cards}</div>
        <section aria-label={t('team.lot20.recap.empreinte')} className={cn('flex min-w-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-2.5', empty && 'opacity-45')}>
          <div className="flex items-center gap-2">
            <h3 className="shrink-0 whitespace-nowrap font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{t('team.lot20.recap.empreinte')}</h3>
            <span className="hidden min-w-0 truncate text-xs text-ink-low xl:inline">{t('team.lot20.recap.empreinteHint', { count: rows.filter(counted).length })}</span>
            {empty && <span className="ml-auto rounded-full border border-dashed border-rule-strong px-2 text-[11px] text-ink-low">{t('team.lot20.recap.example')}</span>}
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center">
            {teamAxes.length >= 3
              ? <PlayerRadar axes={teamAxes} compact labels={radarLabels} />
              : <p className="text-xs text-ink-low">{empty ? t('team.lot20.recap.emptyEmpreinte') : t('team.lot20.recap.noEmpreinte')}</p>}
          </div>
        </section>
      </div>
      {!empty && (
        <section aria-label={t('team.lot20.recap.byPlayer')} className="flex min-h-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-2.5" data-recap-players>
          <h3 className="font-condensed text-[13.5px] font-extrabold uppercase tracking-[0.06em] text-ink-hi">{t('team.lot20.recap.byPlayer')}<span className="ml-2 font-sans text-xs font-normal normal-case tracking-normal text-ink-low">{t('team.lot20.recap.byPlayerHint')}</span></h3>
          <div className="relative mt-1 min-h-0 overflow-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="whitespace-nowrap text-left text-[11px] text-ink-low">
                  <th scope="col" className="py-1 pl-2 font-medium">{t('team.statsTable.player')}</th>
                  {RECAP_KEYS.map((k) => <th key={k} scope="col" className="px-2 py-1 font-medium">{t(recapLabelKey(k, k === 'prio' ? firstSheet : null).replace('team.lot20.recap.', 'team.lot20.recap.col.'))}</th>)}
                  <th scope="col" className="px-2 py-1 font-medium">{t('team.lot20.recap.col.strongWeak')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = sheetOf(sheets, r)
                  const on = counted(r)
                  const sw = strongWeak(s?.radarRaw, teamRaw)
                  return (
                    <tr key={r.memberId} className={cn('h-[30px] border-t border-rule/60', !on && 'text-ink-low')} data-out={on ? undefined : 'true'}>
                      <td className="whitespace-nowrap py-0.5 pl-2">
                        <span className={cn('font-semibold', on ? 'text-ink-hi' : 'text-ink-low')}>{nameOf(r)}</span>
                        <span className="ml-1.5 text-[11px] text-ink-low">{roleOf(r)}{!on && ` · ${t('team.lot20.outOfAverage')}`}</span>
                      </td>
                      {RECAP_KEYS.map((k) => <td key={k} className="px-2 tabular-nums">{s ? fp(recapValue(s, k), k) : dash}</td>)}
                      <td className="whitespace-nowrap px-2 text-xs">{sw ? <>{axisLabel(sw.strong)} <span className="text-win">↑</span> · {axisLabel(sw.weak)} <span className="text-grave">↓</span></> : dash}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
