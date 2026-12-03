/**
 * Lot 21 « Importer des replays », step 2 of 3 (maquettes v2/47-scouting-2-import-ordre, -3-import-erreurs): the games of
 * the new series, in the proposed order (file date, then game number), dragged to reorder (Alt + ↑ / ↓ on the handle
 * too); the files refused with their reason; the followed team picked in G1 (its blue or red side), then where it was
 * recognised in the other games (« Changer », or Bleu / Rouge when it was not); the series' name and « Créer la fiche »,
 * greyed while a game is to check. « Annuler » deletes a series this import created. The .rofl are never copied.
 */
import { useMemo, useState, type DragEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Check, GripVertical, Loader2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import { ChampIcon } from '@/components/analyst/shared'
import type { ExternalPlayer } from '@/lib/externalRofl'
import { Panel, PageHeader, extApi, sideTone, useShortDate } from './externalUi'
import { useSeries } from './useExternal'
import { useExternalImport, useRoflDropZone, type SetupState, type Skipped } from './useExternalImport'
import { byRole, clockOf, gameRows, recognised, riotKeyOf, sideKeys, type GameRow, type Side } from './externalView'

export function ExternalSetup() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const { seriesId = '' } = useParams<{ seriesId: string }>()
  const location = useLocation()
  const initial = (location.state ?? {}) as SetupState
  const [skipped, setSkipped] = useState<Skipped>(initial.skipped ?? [])
  const { view, loading, reload } = useSeries(seriesId)
  const importer = useExternalImport()
  const rows = useMemo(() => (view ? gameRows(view) : []), [view])
  const [name, setName] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const added = (r: { skipped: Skipped }) => { setSkipped((l) => [...l, ...r.skipped]); void reload() }
  const zone = useRoflDropZone((files) => { void importer.drop(files, seriesId, added) }, importer.canDrop)

  const act = async (fn: () => Promise<unknown> | undefined) => {
    setSaving(true)
    try { await fn(); await reload() } catch { toast({ title: t('external.saveFailed'), variant: 'destructive' }) } finally { setSaving(false) }
  }
  const reorder = (from: number, to: number) => {
    if (from === to || !view) return
    const ids = rows.map((r) => r.id)
    const [moved] = ids.splice(from, 1)
    ids.splice(to, 0, moved)
    void act(() => extApi().externalReorder?.(seriesId, ids))
  }
  const g1 = rows[0] ?? null
  const followedSide: Side | null = g1 ? (g1.side ?? recognised(g1.blue.concat(g1.red), view?.followedRiotIds ?? []).side) : null
  const toCheck = rows.filter((r) => r.side == null).length
  const minutes = rows.reduce((n, r) => n + r.durationSec / 60, 0)
  const seriesName = name ?? view?.name ?? ''
  const cancel = async () => {
    if (initial.fresh) await extApi().externalDelete?.(seriesId).catch(() => undefined)
    navigate('/external')
  }
  const create = async () => {
    const n = seriesName.trim()
    if (n && n !== view?.name) await extApi().externalRename?.(seriesId, n.slice(0, 80)).catch(() => undefined)
    navigate(`/external/${encodeURIComponent(seriesId)}`, { replace: true })
  }

  return (
    <div className="flex w-full max-w-[1600px] flex-col gap-3 py-3 lg:h-full" data-testid="external-setup">
      <PageHeader title={t('external.setup.title')} subtitle={t('external.setup.subtitle')}>
        <button type="button" onClick={() => { void cancel() }} className="inline-flex h-8 items-center rounded-md border border-rule-strong px-3 text-[13px] text-ink-hi hover:border-brand/60">{t('common.cancel')}</button>
      </PageHeader>
      <ol className="flex shrink-0 flex-wrap items-center gap-2 text-[13px]" aria-label={t('external.setup.steps')}>
        <li className="flex items-center gap-1.5 text-ink"><span className="flex h-5 w-5 items-center justify-center rounded-full border border-win text-win"><Check className="h-3 w-3" aria-hidden /></span>{t('external.setup.step1')}</li>
        <li aria-hidden className="text-ink-low">—</li>
        <li className="flex items-center gap-1.5 font-semibold text-ink-hi" aria-current="step"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] text-brand-on">2</span>{t('external.setup.step2')}</li>
        <li aria-hidden className="text-ink-low">—</li>
        <li className="flex items-center gap-1.5 text-ink-low"><span className="flex h-5 w-5 items-center justify-center rounded-full border border-rule-strong text-[11px]">3</span>{t('external.setup.step3')}</li>
      </ol>
      {loading && !view ? <Loader2 className="h-5 w-5 animate-spin text-brand" /> : !view ? <p className="text-sm text-ink-low">{t('external.notFound')}</p> : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title={t('external.setup.games')} meta={t('external.setup.gamesMeta', { count: rows.length + skipped.length, kept: rows.length })} testId="setup-games" className="min-h-[28rem] lg:min-h-0">
            <p className="shrink-0 text-[12px] text-ink-low">{t('external.setup.order')}</p>
            <ul className="mt-1.5 shrink-0 space-y-1.5" onDragLeave={() => undefined}>
              {rows.map((r, i) => (
                <GameLine key={r.id} row={r} position={i} drag={drag} busy={saving}
                  onDragStart={() => setDrag({ from: i, over: i })} onDragOver={(e) => { e.preventDefault(); if (drag && drag.over !== i) setDrag({ ...drag, over: i }) }}
                  onDrop={() => { if (drag) reorder(drag.from, i); setDrag(null) }} onDragEnd={() => setDrag(null)}
                  onKey={(d) => { const to = Math.max(0, Math.min(rows.length - 1, i + d)); reorder(i, to) }}
                  onRemove={() => { void act(() => extApi().externalDeleteGame?.(r.id)) }} />
              ))}
              {skipped.map((s) => (
                <li key={s.file} className="flex min-h-[3.25rem] items-center gap-3 rounded-md border border-fatale/40 bg-fatale/5 px-3 text-[13px]" data-skipped>
                  <span className="w-6 text-center text-ink-low">—</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{s.file}</span>
                  <span className="shrink-0 text-[12px] text-fatale">{t('external.refused', { reason: t(`external.reason.${s.reason}`) })}</span>
                  <button type="button" onClick={() => setSkipped((l) => l.filter((x) => x.file !== s.file))} aria-label={t('external.setup.dismiss', { file: s.file })} className="text-ink-low hover:text-ink-hi"><X className="h-3.5 w-3.5" aria-hidden /></button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => { void importer.start(seriesId, added) }} disabled={importer.busy || rows.length >= 7} {...zone.props}
              className={cn('mt-2 flex min-h-[6rem] flex-1 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-center hover:border-brand/60 disabled:opacity-60', zone.over ? 'border-brand bg-brand/10' : 'border-rule-strong')} data-testid="setup-add">
              <span className="text-[14px] font-semibold text-ink-hi">{rows.length >= 7 ? t('external.setup.full') : importer.canDrop ? t('external.setup.drop') : t('external.setup.add')}</span>
              <span className="text-[12px] text-ink-low">{t('external.setup.rules')}</span>
              {rows.length < 7 && <span className="mt-1 rounded border border-rule-strong px-2 py-0.5 text-[12px] text-ink">{t('external.setup.browse')}</span>}
            </button>
          </Panel>

          <Panel title={t('external.setup.followed')} meta={t('external.setup.followedMeta')} testId="setup-followed" className="min-h-[28rem] lg:min-h-0">
            <p className="shrink-0 text-[12px] leading-5 text-ink-low">{t('external.setup.followedHint')}</p>
            {g1 && (
              <div className="mt-2 grid shrink-0 gap-2 sm:grid-cols-2">
                {([100, 200] as const).map((side) => (
                  <SideCard key={side} side={side} players={side === 100 ? g1.blue : g1.red} on={followedSide === side} disabled={saving}
                    onPick={() => { void act(() => extApi().externalSetFollowed?.(seriesId, sideKeys(side === 100 ? g1.blue : g1.red, side))) }} />
                ))}
              </div>
            )}
            {rows.length > 1 && (
              <>
                <p className="mt-2.5 shrink-0 text-[12px] font-semibold text-brand">{t('external.setup.recognised')}</p>
                <ul className="shrink-0">
                  {rows.slice(1).map((r) => {
                    const rec = recognised(r.blue.concat(r.red), view.followedRiotIds)
                    return (
                      <li key={r.id} className="flex min-h-8 items-center gap-3 border-b border-rule/70 text-[13px]">
                        <span className="w-7 font-condensed text-[15px] font-bold text-ink-hi">G{r.index}</span>
                        {r.side != null ? (
                          <>
                            <span className={sideTone(r.side)}>{t('external.setup.sideOf', { side: t(`external.side.lower${r.side}`) })}</span>
                            <span className="text-[12px] text-ink-low">{t('external.setup.found', { found: rec.found })}</span>
                            <button type="button" disabled={saving} onClick={() => { void act(() => extApi().externalSetSide?.(r.id, r.side === 100 ? 200 : 100)) }} className="ml-auto text-[12px] font-semibold text-ink-hi hover:text-brand">{t('external.setup.change')}</button>
                          </>
                        ) : (
                          <>
                            <span className="min-w-0 flex-1 truncate text-grave">{t('external.setup.notFound', { found: rec.found })}</span>
                            <span className="ml-auto flex shrink-0 overflow-hidden rounded-md border border-rule-strong">
                              {([100, 200] as const).map((s) => <button key={s} type="button" disabled={saving} onClick={() => { void act(() => extApi().externalSetSide?.(r.id, s)) }} className={cn('h-7 px-2.5 text-[12px] font-semibold hover:bg-raised', sideTone(s))}>{t(`external.side.${s}`)}</button>)}
                            </span>
                          </>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
            <label className="mt-3 shrink-0 text-[12px] font-semibold text-brand" htmlFor="ext-name">{t('external.setup.name')}</label>
            <input id="ext-name" value={seriesName} maxLength={80} onChange={(e) => setName(e.target.value)}
              className="mt-1 h-9 shrink-0 rounded-md border border-rule-strong bg-ground px-3 text-[14px] text-ink-hi outline-none focus:border-brand/70" />
            <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-2">
              <span className={cn('text-[12px]', toCheck || skipped.length ? 'text-grave' : 'text-ink-low')}>
                {toCheck || skipped.length
                  ? [skipped.length ? t('external.setup.refusedCount', { count: skipped.length }) : null, toCheck ? t('external.setup.toCheck', { count: toCheck }) : null].filter(Boolean).join(' · ')
                  : t('external.setup.total', { count: rows.length, time: `${Math.floor(minutes / 60)} h ${String(Math.round(minutes % 60)).padStart(2, '0')}` })}
              </span>
              <button type="button" onClick={() => { void create() }} disabled={toCheck > 0 || rows.length === 0 || saving} title={toCheck > 0 ? t('external.setup.createBlocked') : undefined}
                className="ml-auto inline-flex h-8 items-center rounded-md bg-brand px-3 text-[13px] font-semibold text-brand-on hover:bg-brand/90 disabled:opacity-50">{t('external.setup.create')}</button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  )
}

function GameLine({ row, position, drag, busy, onDragStart, onDragOver, onDrop, onDragEnd, onKey, onRemove }: {
  row: GameRow; position: number; drag: { from: number; over: number } | null; busy: boolean
  onDragStart: () => void; onDragOver: (e: DragEvent) => void; onDrop: () => void; onDragEnd: () => void; onKey: (d: -1 | 1) => void; onRemove: () => void
}) {
  const { t } = useTranslation()
  const short = useShortDate()
  const lifted = drag?.from === position
  const target = drag && drag.over === position && drag.from !== position
  const key = (e: KeyboardEvent) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); onKey(e.key === 'ArrowUp' ? -1 : 1) } }
  const icons = (ps: ExternalPlayer[], side: Side) => (
    <span className={cn('flex gap-0.5 border-b-2 pb-0.5', side === 100 ? 'border-side' : 'border-fatale')}>{byRole(ps).map((p) => <ChampIcon key={p.championName + p.teamPosition} championKey={p.championName} size={18} />)}</span>
  )
  return (
    <li draggable={!busy} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd} data-game-line={row.id}
      className={cn('flex min-h-[3.25rem] items-center gap-3 rounded-md border bg-surface px-2.5 text-[13px] transition-shadow',
        lifted ? 'border-brand shadow-xl' : target ? 'border-dashed border-brand/70' : 'border-rule-strong')}>
      <button type="button" onKeyDown={key} aria-label={t('external.setup.move', { n: row.index })} title={t('external.setup.moveHint')} className="cursor-grab text-ink-low hover:text-ink-hi">
        <GripVertical className="h-4 w-4" aria-hidden />
      </button>
      <span className="w-7 font-condensed text-[17px] font-bold text-ink-hi">G{row.index}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-ink-hi">{row.matchId ?? t('external.setup.noMatchId')}</span>
        <span className="block truncate text-[12px] text-ink-low">{t('external.patch', { patch: row.patch })} · {clockOf(row.durationSec)}{row.fileDate ? ` · ${t('external.setup.fileOf', { date: short(row.fileDate) })}` : ''}</span>
      </span>
      <span className="hidden items-center gap-1.5 min-[1200px]:flex">{icons(row.blue, 100)}<span className="text-[11px] text-ink-low">{t('external.vs')}</span>{icons(row.red, 200)}</span>
      <span className={cn('shrink-0 text-[12px] font-semibold', row.side == null ? 'text-grave' : 'text-win')}>{row.side == null ? t('external.setup.check') : t('external.setup.read')}</span>
      <button type="button" onClick={onRemove} disabled={busy} aria-label={t('external.setup.remove', { n: row.index })} className="text-ink-low hover:text-fatale"><X className="h-3.5 w-3.5" aria-hidden /></button>
    </li>
  )
}

function SideCard({ side, players, on, disabled, onPick }: { side: Side; players: ExternalPlayer[]; on: boolean; disabled: boolean; onPick: () => void }) {
  const { t } = useTranslation()
  return (
    <button type="button" onClick={onPick} disabled={disabled} aria-pressed={on}
      className={cn('rounded-lg border px-2.5 py-2 text-left transition-colors', on ? 'border-brand bg-brand/10' : 'border-rule-strong hover:border-brand/60')}>
      <span className="flex items-center justify-between text-[13px] font-semibold"><span className={sideTone(side)}>{t(`external.sideOf.${side}`)}</span>{on && <span className="text-[12px] text-ink">✓ {t('external.setup.followedOn')}</span>}</span>
      <ul className="mt-1">
        {byRole(players).map((p) => (
          <li key={(riotKeyOf(p) ?? p.championName) + p.teamPosition} className="flex h-7 items-center gap-2 border-b border-rule/60 text-[12px] last:border-b-0">
            <ChampIcon championKey={p.championName} size={18} />
            <span className="min-w-0 flex-1 truncate"><b className="font-semibold text-ink-hi">{p.riotIdGameName ?? '—'}</b><span className="text-ink-low">#{p.riotIdTagline ?? ''}</span></span>
            <span className="shrink-0 text-ink-low">{t(`external.role.${p.teamPosition || 'NONE'}`, { defaultValue: p.teamPosition })}</span>
          </li>
        ))}
      </ul>
    </button>
  )
}
