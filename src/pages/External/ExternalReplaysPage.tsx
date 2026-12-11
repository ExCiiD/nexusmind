/**
 * Lot 21 « Replays extérieurs » (Analyse, desktop only; maquettes v2/47-scouting-1-liste, -7-vide): the series of
 * outside games imported from their .rofl (pros, a tournament, the next opponent). Nothing here goes into the player's
 * or the team's stats. Left, the series newest first; right, the chosen one: its score, its games with « ▶ Lancer le
 * replay », the essentials in 4 lines, and Ouvrir la fiche / Export CSV / Export PDF / Supprimer. No curve.
 * Data: externalList / externalGet (src/lib/externalRofl.ts, electron/main/externalRofl.ts).
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Download, Loader2, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { nf } from '@/lib/format'
import { ChampIcon } from '@/components/analyst/shared'
import { GameIcon } from '@/components/GameIcon'
import type { ExternalSeriesView } from '@/lib/externalRofl'
import { EmptyState } from '@/components/ui/data-state'
import { Panel, PageHeader, ReplayButton, ResultChip, extApi, hasExternal, sideTone, useShortDate } from './externalUi'
import { useSeriesList } from './useExternal'
import { bandOf, clockOf, decisive, gameRows, seriesScore, teamTagOf } from './externalView'
import { useExternalImport, useRoflDropZone } from './useExternalImport'

/** `embedded`: inside Revue › Externes (Revue UX 11/12), under the hub title: a smaller header, no top padding. */
export function ExternalReplaysPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation()
  const { list, views, reload } = useSeriesList()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const importer = useExternalImport()
  const shown = useMemo(() => (list ?? []).filter((s) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    const v = views[s.id]
    const tags = v ? gameRows(v).flatMap((r) => [teamTagOf(r.ours), teamTagOf(r.theirs)]).filter(Boolean).join(' ') : ''
    return `${s.name} ${tags}`.toLowerCase().includes(q)
  }), [list, views, query])
  const selected = shown.find((s) => s.id === params.get('s')) ?? shown[0] ?? null
  const totalGames = (list ?? []).reduce((n, s) => n + s.games, 0)
  // Dropping .rofl anywhere on the page starts a new series (Back: externalImportPaths).
  const zone = useRoflDropZone((files) => { void importer.drop(files) }, importer.canDrop)

  if (!hasExternal()) return <EmptyState title={t('external.desktopOnlyTitle')} description={t('external.desktopOnly')} />
  const importBtn = (
    <button type="button" onClick={() => { void importer.start() }} disabled={importer.busy}
      className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90 disabled:opacity-60">
      {importer.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}{t('external.import')}
    </button>
  )

  return (
    <div className={`relative flex w-full flex-col gap-3 lg:h-full ${embedded ? '' : 'py-3'}`} data-testid="external-page" {...zone.props}>
      {zone.over && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center rounded-lg border-2 border-dashed border-brand bg-ground/85" aria-hidden>
          <p className="text-[16px] font-semibold text-ink-hi">{t('external.drop.page')}</p>
        </div>
      )}
      {embedded
        ? <div className="flex shrink-0 items-center gap-3"><p className="min-w-0 flex-1 truncate text-sm text-ink-low">{t('external.subtitle')}</p>{importBtn}</div>
        : <PageHeader title={t('external.title')} subtitle={t('external.subtitle')}>{importBtn}</PageHeader>}
      {list == null ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : list.length === 0 ? (
        <EmptyIntro onImport={() => { void importer.start() }} busy={importer.busy} />
      ) : (
        <>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <label className="flex h-8 w-full max-w-[18rem] items-center gap-2 rounded-md border border-rule-strong px-2.5 text-[13px] focus-within:border-brand/70">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-low" aria-hidden />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('external.search')} aria-label={t('external.search')} className="min-w-0 flex-1 bg-transparent text-ink-hi outline-none placeholder:text-ink-low" />
            </label>
            <span className="ml-auto text-[12px] text-ink-low">{t('external.count', { series: list.length, games: totalGames })}</span>
          </div>
          <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title={t('external.series')} meta={t('external.newestFirst')} testId="external-list" className="min-h-[20rem] lg:min-h-0">
              {shown.length === 0 ? <p className="text-[13px] text-ink-low">{t('external.noMatch')}</p> : (
                <ul className="relative min-h-0 flex-1 overflow-y-auto pr-1">
                  {shown.map((s) => <SeriesRow key={s.id} view={views[s.id] ?? null} name={s.name} createdAt={s.createdAt} games={s.games} on={s.id === selected?.id}
                    onPick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('s', s.id); return n }, { replace: true })} />)}
                </ul>
              )}
            </Panel>
            {selected && views[selected.id] ? <Preview view={views[selected.id]} createdAt={selected.createdAt} onDeleted={() => { void reload() }} />
              : <Panel title=" "><Loader2 className="h-4 w-4 animate-spin text-brand" /></Panel>}
          </div>
        </>
      )}
    </div>
  )
}

function SeriesRow({ view, name, createdAt, games, on, onPick }: { view: ExternalSeriesView | null; name: string; createdAt: string; games: number; on: boolean; onPick: () => void }) {
  const { t } = useTranslation()
  const short = useShortDate()
  const rows = view ? gameRows(view) : []
  const score = seriesScore(rows)
  const us = rows.map((r) => teamTagOf(r.ours)).find(Boolean) ?? t('external.followed')
  const them = rows.map((r) => teamTagOf(r.theirs)).find(Boolean) ?? t('external.opponent')
  return (
    <li className={cn('border-b border-rule/70', on && 'border-l-2 border-l-brand bg-raised/70')}>
      <button type="button" onClick={onPick} aria-pressed={on} className="flex min-h-[3.25rem] w-full items-center gap-3 px-2 text-left [@media(min-height:1000px)]:min-h-16 hover:bg-raised/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        <span className="w-11 shrink-0 text-[12px] text-ink-low">{short(createdAt)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-semibold text-ink-hi" title={name}>{name}</span>
          <span className="block truncate text-[12px] text-ink-low"><b className="font-semibold text-brand">{us}</b> {t('external.followedShort')} {t('external.vs')} {them}</span>
        </span>
        <span className="w-12 shrink-0 text-right font-condensed text-[16px] font-bold tabular-nums text-ink-hi">{score.wins}–{score.losses}</span>
        <span className="hidden w-[4.5rem] shrink-0 text-[12px] text-ink-low min-[1200px]:inline">{t('external.games', { count: games })}</span>
        <span className="hidden w-[5.5rem] shrink-0 text-[12px] text-ink-low sm:inline">{rows[0] ? t('external.patch', { patch: rows[0].patch }) : ''}</span>
      </button>
    </li>
  )
}

function Preview({ view, createdAt, onDeleted }: { view: ExternalSeriesView; createdAt: string; onDeleted: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const short = useShortDate()
  const rows = gameRows(view)
  const score = seriesScore(rows)
  const sheet = view.sheet as { team: import('@/lib/teamCollectiveStatsCore').SessionCollective | null; players: import('@/lib/playerSessionStatsCore').PlayerSessionStats[] }
  const band = bandOf(rows, sheet.team)
  const top = decisive(sheet.players)
  const bySide = sheet.team?.bySide
  const known = rows.filter((r) => r.side != null)
  const avg = known.length ? known.reduce((n, r) => n + r.durationSec, 0) / known.length : null
  const us = rows.map((r) => teamTagOf(r.ours)).find(Boolean) ?? t('external.followed')
  const them = rows.map((r) => teamTagOf(r.theirs)).find(Boolean) ?? t('external.opponent')
  return (
    <Panel title={view.name} meta={`${t('external.importedOn', { date: short(createdAt) })}${rows[0] ? ` · ${t('external.patch', { patch: rows[0].patch })}` : ''} · ${t('external.bo', { n: rows.length })}`} testId="external-preview" className="min-h-[30rem] lg:min-h-0">
      <div className="flex shrink-0 items-center gap-3">
        <span className="truncate font-condensed text-[22px] font-bold uppercase text-brand">{us}</span>
        <span className="font-condensed text-[34px] font-bold leading-9 tabular-nums text-ink-hi">{score.wins} – {score.losses}</span>
        <span className="truncate font-condensed text-[22px] font-bold uppercase text-ink-low">{them}</span>
      </div>
      <p className="mt-2 shrink-0 text-[12px] font-semibold text-brand">{t('external.parts')}</p>
      <ul className="shrink-0">
        {rows.map((r) => (
          <li key={r.id} className="flex h-9 items-center gap-2.5 border-b border-rule/70 text-[13px]">
            <span className="w-7 font-condensed text-[15px] font-bold text-ink-hi">G{r.index}</span>
            <ResultChip win={r.win} />
            <span className={cn('w-12', sideTone(r.side))}>{r.side ? t(`external.side.${r.side}`) : '—'}</span>
            <span className="w-11 tabular-nums text-ink">{clockOf(r.durationSec)}</span>
            <span className="hidden min-w-0 flex-1 gap-0.5 overflow-hidden sm:flex">{r.ours.map((p) => <ChampIcon key={p.championName + p.teamPosition} championKey={p.championName} size={18} />)}</span>
            <ReplayButton gameId={r.id} className="ml-auto" />
          </li>
        ))}
      </ul>
      <p className="mt-2.5 shrink-0 text-[12px] font-semibold text-brand">{t('external.essentials')}</p>
      {/* Audit v2 (07/12): the lines one under the other (no 75-110 px between them); the followed players fill the rest. */}
      <dl className="flex shrink-0 flex-col">
        <Line label={t('external.objectives')}>
          <span className="flex items-center gap-2.5 tabular-nums">
            <span className="inline-flex items-center gap-1"><GameIcon kind="dragon" size={15} />{band.ours.dragons ?? '—'}–{band.theirs.dragons ?? '—'}</span>
            <span className="inline-flex items-center gap-1"><GameIcon kind="baron" size={15} />{band.ours.barons ?? '—'}–{band.theirs.barons ?? '—'}</span>
            <span className="inline-flex items-center gap-1"><GameIcon kind="tower" size={15} />{band.ours.towers ?? '—'}–{band.theirs.towers ?? '—'}</span>
          </span>
        </Line>
        <Line label={t('external.decisive')}>{top ? t('external.decisiveValue', { name: top.displayName, role: t(`team.pool.board.role.${top.role.toUpperCase()}`, { defaultValue: top.role }), kda: nf(top.total.base.averages.kda, 1), dmg: Math.round(top.total.base.shares.damagePct) }) : '—'}</Line>
        <Line label={t('external.bySide')}>
          {bySide ? <span><span className="text-side">{t('external.side.100')} {bySide.blue.wins}–{bySide.blue.games - bySide.blue.wins}</span> · <span className="text-fatale">{t('external.side.200')} {bySide.red.wins}–{bySide.red.games - bySide.red.wins}</span></span> : '—'}
        </Line>
        <Line label={t('external.avgDuration')}>{avg != null ? clockOf(avg) : '—'}</Line>
      </dl>
      <Players players={sheet.players} />
      <SeriesActions seriesId={view.id} onOpen={() => navigate(`/external/${encodeURIComponent(view.id)}`)} onDeleted={onDeleted} />
    </Panel>
  )
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  // The value wraps rather than being cut (« Plus décisif » at 1024, audit v2 07/12).
  return (
    <div className="flex min-h-8 items-center justify-between gap-3 border-b border-rule/70 py-1 text-[13px] [@media(min-height:1000px)]:min-h-12">
      <dt className="shrink-0 text-ink-low">{label}</dt><dd className="min-w-0 text-right font-semibold text-ink-hi">{children}</dd>
    </div>
  )
}

const ROLE_ORDER = ['TOP', 'JUNGLE', 'JGL', 'MID', 'MIDDLE', 'ADC', 'BOT', 'BOTTOM', 'SUPPORT', 'SUP', 'UTILITY']

/** The followed team's players over the series: role, name, KDA and share of the damage (the sheet has the rest). */
function Players({ players }: { players: import('@/lib/playerSessionStatsCore').PlayerSessionStats[] }) {
  const { t } = useTranslation()
  if (players.length === 0) return <div className="min-h-0 flex-1" />
  const sorted = [...players].sort((a, b) => ROLE_ORDER.indexOf(a.role.toUpperCase()) - ROLE_ORDER.indexOf(b.role.toUpperCase()))
  return (
    <div className="hidden min-h-0 flex-1 flex-col [@media(min-height:850px)]:flex" data-testid="external-preview-players">
      <p className="mt-2.5 shrink-0 text-[12px] font-semibold text-brand">{t('external.players')}</p>
      <ul className="relative min-h-0 flex-1 overflow-y-auto">
        {sorted.map((p) => (
          <li key={p.memberId} className="flex min-h-8 items-center gap-3 border-b border-rule/70 text-[13px] [@media(min-height:1000px)]:min-h-12">
            <span className="w-16 shrink-0 text-ink-low">{t(`team.pool.board.role.${p.role.toUpperCase()}`, { defaultValue: p.role })}</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-ink-hi" title={p.displayName}>{p.displayName}</span>
            <span className="shrink-0 tabular-nums text-ink">KDA {nf(p.total.base.averages.kda, 1)}</span>
            <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-right tabular-nums text-ink-low">{t('external.dmgShare', { pct: Math.round(p.total.base.shares.damagePct) })}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Ouvrir la fiche, Export CSV, Export PDF, Supprimer (asked twice). */
export function SeriesActions({ seriesId, onOpen, onDeleted }: { seriesId: string; onOpen?: () => void; onDeleted?: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [confirm, setConfirm] = useState(false)
  const exportAs = async (kind: 'csv') => {
    const call = extApi().externalExportCsv
    if (!call) return
    const r = await call(seriesId).catch(() => 'failed' as const)
    if (r === 'ok') toast({ title: t(`external.exported.${kind}`) })
    else if (r !== 'canceled') toast({ title: t('external.exportFailed'), variant: 'destructive' })
  }
  const remove = async () => {
    try { await extApi().externalDelete?.(seriesId); toast({ title: t('external.deleted') }); onDeleted?.() } catch { toast({ title: t('external.deleteFailed'), variant: 'destructive' }) }
  }
  const btn = 'inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60'
  return (
    <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-2 border-t border-rule pt-2.5">
      {onOpen && <button type="button" onClick={onOpen} className="inline-flex h-8 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90">{t('external.openSheet')}</button>}
      <button type="button" onClick={() => { void exportAs('csv') }} className={btn}>{t('external.exportCsv')}</button>
      <button type="button" onClick={() => navigate(`/external/${encodeURIComponent(seriesId)}/pdf`)} className={btn}>{t('external.exportPdf')}</button>
      {onDeleted && (confirm
        ? <span className="ml-auto flex items-center gap-1.5"><button type="button" onClick={() => { void remove() }} className="inline-flex h-8 items-center rounded-md border border-fatale/60 px-3 text-[13px] text-fatale hover:bg-fatale/10">{t('external.confirmDelete')}</button><button type="button" onClick={() => setConfirm(false)} className={btn}>{t('common.cancel')}</button></span>
        : <button type="button" onClick={() => setConfirm(true)} className={cn(btn, 'ml-auto')}>{t('external.delete')}</button>)}
    </div>
  )
}

/** No series yet (47-scouting-7-vide): what it does, nothing goes into the stats, the 3 steps, what is in the sheet and not, where the replays are. */
function EmptyIntro({ onImport, busy }: { onImport: () => void; busy: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="external-empty">
      <section className="shrink-0 rounded-lg border border-dashed border-brand/60 bg-brand/5 px-4 py-3">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-ink-hi">{t('external.empty.title')}</h2>
            <p className="mt-0.5 text-[13px] leading-5 text-ink">{t('external.empty.body')}</p>
          </div>
          <button type="button" onClick={onImport} disabled={busy} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on disabled:opacity-60"><Download className="h-3.5 w-3.5" aria-hidden />{t('external.import')}</button>
        </div>
        <ol className="mt-3 grid gap-3 md:grid-cols-3">
          {(['1', '2', '3'] as const).map((n) => (
            <li key={n} className="flex gap-3">
              <span className="font-condensed text-[26px] font-bold leading-7 text-brand">{n}</span>
              <span><b className="block text-[13px] text-ink-hi">{t(`external.empty.step${n}`)}</b><span className="text-[12px] text-ink-low">{t(`external.empty.step${n}Hint`)}</span></span>
            </li>
          ))}
        </ol>
        <div className="mt-3 grid gap-3 text-[12px] leading-5 md:grid-cols-2">
          <p><b className="block text-ink-hi">{t('external.empty.inTitle')}</b><span className="text-ink">{t('external.empty.in')}</span></p>
          <p><b className="block text-ink-hi">{t('external.empty.outTitle')}</b><span className="text-ink">{t('external.empty.out')}</span></p>
        </div>
        <p className="mt-2 text-[12px] text-ink-low">{t('external.empty.where')}</p>
      </section>
      <div aria-hidden className="pointer-events-none grid min-h-[12rem] flex-1 gap-3 opacity-40 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-rule bg-surface px-3.5 py-3">
          <div className="flex items-center gap-2"><span className="font-condensed text-[15px] font-bold uppercase text-ink-hi">{t('external.series')}</span><span className="rounded-full border border-dashed border-ink-low px-2 text-[11px] text-ink-low">{t('sessionsPage.example')}</span></div>
          {Array.from({ length: 10 }, (_, i) => <div key={i} className="flex h-[3.25rem] shrink-0 items-center gap-3 border-b border-rule/70"><span className="h-2.5 w-10 rounded bg-raised" /><span className="flex-1 space-y-1.5"><span className="block h-2.5 w-1/2 rounded bg-raised" /><span className="block h-2 w-1/3 rounded bg-raised" /></span><span className="font-condensed font-bold text-ink-hi">{i % 3 ? '2–1' : '3–1'}</span></div>)}
        </div>
        <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-rule bg-surface px-3.5 py-3">
          <span className="h-3 w-48 rounded bg-raised" />
          <span className="mt-3 font-condensed text-[34px] font-bold text-ink-hi">3 – 1</span>
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="flex h-9 shrink-0 items-center gap-3 border-b border-rule/70"><span className="text-ink-hi">G{i + 1}</span><ResultChip win={i !== 1} /><span className="h-2.5 flex-1 rounded bg-raised" /><span className="h-6 w-24 rounded border border-brand/60" /></div>)}
        </div>
      </div>
    </div>
  )
}
