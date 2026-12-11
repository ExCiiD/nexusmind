import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Download, FileDown, Upload, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { championDisplayName } from '@/lib/championDisplay'
import type { OrderQuality } from '@/lib/draftOrderCore'
import { gameView, seriesExportOf, fileGamesOf } from '@/lib/draftSeriesCore'
import type { JournalSeries } from '@/lib/draftSeriesCore'
import { seriesCsv, seriesHtml, exportFileName } from '@/lib/draftExportCore'
import { buildDraftFile, draftFileName } from '@/lib/draftFileCore'
import { ChampIcon } from './shared'

const ART = (key: string) => `https://ddragon.leagueoflegends.com/cdn/img/champion/centered/${encodeURIComponent(key)}_0.jpg`
const initials = (n: string) => (n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase()
const LANE_KEYS = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

/** A text file for the browser: a download (the desktop goes through its save dialog instead). */
function downloadText(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** PDF on the web: the printed page of the browser, on a dedicated window that holds the escaped HTML and no script. */
function printHtml(html: string) {
  const w = window.open('', '_blank')
  if (!w) return
  w.document.open(); w.document.write(html); w.document.close()
  w.focus()
  setTimeout(() => { try { w.print() } catch { /* the person prints by hand */ } }, 400)
}

declare const __APP_VERSION__: string | undefined
const appVersion = (): string => (typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '')

/**
 * Drafter lot 10 (spec 6.7): the viewer of a logged series, the simple version (decision 11/12): the result of the draft as it
 * stands at the end of the picks, before the lanes: each team's bans in order, then its picks in pick order. Read-only, no
 * replay, no timer, no help. The exports (PDF, CSV, .ascdraft) sit in the header. `imported` marks a file opened for consulting.
 */
export function DraftViewer({ series, usName, lang, imported, canSave, onSave, onCloseFile, fearless }: {
  series: JournalSeries
  usName: string
  lang: 'fr' | 'en'
  /** an opened file: shows the « Fichier importé » band (consulting, nothing written) */
  imported?: { name: string } | null
  canSave?: boolean
  onSave?: () => void
  onCloseFile?: () => void
  /** known for an opened file; the log itself does not hold it */
  fearless?: 'complet' | 'souple' | 'aucun' | null
}) {
  const { t, i18n } = useTranslation()
  const [gi, setGi] = useState(series.games.length - 1)
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'game' | 'series'>('series')
  const [notes, setNotes] = useState(false)
  const idx = Math.min(gi, series.games.length - 1)
  const entry = series.games[idx]
  const gv = useMemo(() => gameView(entry), [entry])
  const v = gv.view
  const us = usName
  const them = series.opponentName || t('analyst.common.unknownOpponent')
  const blueIsUs = entry.side === 'blue'
  const hasNotes = series.games.some((g) => g.notes)
  const dateText = new Date(entry.playedAt).toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  const names = useMemo(() => {
    const o: Record<string, string> = {}
    for (const g of series.games) for (const c of [...g.ourPicks.map((p) => p.champion), ...g.theirPicks.map((p) => p.champion), ...(g.ourBans ?? []), ...(g.theirBans ?? [])]) o[c] = championDisplayName(c)
    return o
  }, [series])

  const exportOf = (kind: 'pdf' | 'csv' | 'ascdraft') => {
    const sub: JournalSeries = scope === 'game' ? { ...series, games: [entry] } : series
    const base = { lang, usName: us, names, includeNotes: notes, now: Date.now(), format: series.games.length >= 3 ? `bo${series.games.length > 3 ? 5 : 3}` : series.games.length === 1 ? 'bo1' : null, fearless: fearless ?? null }
    void (async () => {
      if (kind === 'csv') {
        const ex = seriesExportOf(sub, base); const csv = seriesCsv(ex)
        if (typeof window.api.draftFileSave === 'function') await window.api.draftFileSave?.('csv', exportFileName(ex, 'csv').replace(/\.csv$/, ''), csv)
        else downloadText(exportFileName(ex, 'csv'), 'text/csv', csv)
      } else if (kind === 'pdf') {
        const ex = seriesExportOf(sub, base); const html = seriesHtml(ex)
        if (typeof window.api.draftFileSavePdf === 'function') await window.api.draftFileSavePdf?.(exportFileName(ex, 'pdf').replace(/\.pdf$/, ''), html, lang)
        else printHtml(html)
      } else {
        const f = await buildDraftFile({ usName: us, opponentName: them, format: base.format as 'bo1' | 'bo3' | 'bo5' | null, fearless: fearless ?? null, games: fileGamesOf(sub), includeNotes: notes, appVersion: appVersion(), now: new Date() })
        const text = JSON.stringify(f, null, 2)
        if (typeof window.api.draftFileSave === 'function') await window.api.draftFileSave?.('ascdraft', draftFileName(f).replace(/\.ascdraft$/, ''), text)
        else downloadText(draftFileName(f), 'application/json', text)
      }
    })()
  }

  const quality: Record<OrderQuality, string> = {
    exact: t('draftJournal.quality.exact'), rebuilt: t('draftJournal.quality.rebuilt'), bansPartial: t('draftJournal.quality.bansPartial'), picksUnknown: t('draftJournal.quality.picksUnknown'),
  }
  const teamPanel = (team: 'us' | 'them') => {
    const isBlue = team === 'us' ? blueIsUs : !blueIsUs
    const accent = isBlue ? 'border-t-[#77B7FE]' : 'border-t-[#FE9790]'
    const color = isBlue ? '#77B7FE' : '#FE9790'
    const name = team === 'us' ? us : them
    const won = entry.win === null ? null : team === 'us' ? entry.win : !entry.win
    // bans in order: phase 1 (3) then phase 2 (2), each with its true place when the order is known
    const banSteps = v.steps.filter((s) => s.kind === 'ban' && s.team === team)
    const picks = v.picks[team]
    const unknownOrder = v.quality === 'picksUnknown'
    return (
      <section aria-label={name} className={cn('flex min-h-0 min-w-0 flex-col gap-2 rounded-md border border-hextech-border-dim border-t-4 bg-hextech-surface/60 p-2.5', accent)}>
        <header className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded border text-sm font-bold" style={{ borderColor: color, color, background: `color-mix(in srgb, ${color} 14%, transparent)` }} aria-hidden>{initials(name)}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-lg font-bold leading-tight text-hextech-text-bright">{name}</div>
            <div className="text-[11px] font-bold uppercase tracking-wide" style={{ color }}>{isBlue ? t('draftJournal.blueSide') : t('draftJournal.redSide')}</div>
          </div>
          <div className="text-right text-[10.5px] font-bold uppercase tracking-wide text-hextech-text-dim">
            {won === null ? <span>{t('draftJournal.resultUnknown')}</span> : won
              ? <span className="flex items-center gap-1 text-[#2ED573]"><Check className="h-5 w-5" aria-hidden />{t('draftJournal.win')}</span>
              : <span className="flex items-center gap-1 text-hextech-text-dim"><X className="h-5 w-5" aria-hidden />{t('draftJournal.loss')}</span>}
          </div>
        </header>
        <div className="flex items-center gap-1.5 rounded border border-hextech-border-dim bg-hextech-black/40 px-2 py-1.5" role="group" aria-label={t('draftJournal.bans')}>
          <span className="w-9 shrink-0 text-[10.5px] font-bold uppercase leading-tight tracking-wide text-hextech-text-dim">{t('draftJournal.bans')}</span>
          {Array.from({ length: 5 }, (_, i) => {
            const s = banSteps[i]
            return (
              <span key={i} className="flex items-center gap-1.5">
                {i === 3 && <span aria-hidden className="mx-0.5 h-6 w-px bg-hextech-border-dim" />}
                {s?.champion ? <ChampIcon championKey={s.champion} size={24} banned /> : <span className="grid h-[24px] w-[24px] place-items-center rounded border border-dashed border-hextech-border-dim text-[10px] text-hextech-text-dim" title={t('draftJournal.noBan')}>{s ? '—' : ''}</span>}
              </span>
            )
          })}
          {v.bansUncertain && <><span className="ml-auto hidden text-[10.5px] text-hextech-text-dim xl:inline">{t('draftJournal.banUncertain')}</span><span className="ml-auto grid h-5 w-5 place-items-center rounded-full border border-hextech-border-dim text-[10px] font-bold text-hextech-text-dim xl:hidden" title={t('draftJournal.banUncertain')} aria-label={t('draftJournal.banUncertain')}>?</span></>}
        </div>
        <ol className="flex min-h-0 flex-1 flex-col gap-1.5" aria-label={t('draftJournal.picks')}>
          {Array.from({ length: 5 }, (_, i) => {
            const c = picks[i]
            const role = !unknownOrder ? null : gv.lanes[team][i] === c ? LANE_KEYS[i] : null
            return (
              <li key={i} className="relative min-h-[34px] flex-1 overflow-hidden rounded border border-hextech-border-dim border-l-4 bg-hextech-black/60" style={{ borderLeftColor: color }}>
                {c && <div aria-hidden className="absolute inset-0 bg-cover" style={{ backgroundImage: `url(${ART(c)})`, backgroundPosition: 'center 22%' }} />}
                <div aria-hidden className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/35 to-transparent" />
                <div className="relative flex h-full items-center gap-3 px-3">
                  <span className="w-14 shrink-0 text-[10.5px] font-bold uppercase tracking-widest text-hextech-text-dim">
                    {unknownOrder ? (role ? t(`draftJournal.lane.${role}`) : `${isBlue ? 'B' : 'R'}${i + 1}`) : `${isBlue ? 'B' : 'R'}${i + 1}`}
                  </span>
                  <span className="truncate font-display text-2xl font-bold uppercase leading-none tracking-wide text-hextech-text-bright">{c ? championDisplayName(c) : '—'}</span>
                </div>
              </li>
            )
          })}
        </ol>
      </section>
    )
  }

  // previous games' picks by lane: « Injouables » from game 2 of a fearless series (known for a file)
  const showUnplayable = fearless && fearless !== 'aucun' && idx > 0
  const unplayable = showUnplayable ? LANE_KEYS.map((l) => series.games.slice(0, idx).flatMap((g) => [...g.ourPicks, ...g.theirPicks].filter((p) => p.role === l).map((p) => p.champion))) : []

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {imported && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-hextech-gold/50 bg-hextech-gold/10 px-3 py-1.5 text-xs text-hextech-text">
          <Upload className="h-3.5 w-3.5 text-hextech-gold" aria-hidden />
          <b className="text-hextech-gold">{t('draftJournal.importedFile')}</b>
          <span className="min-w-0 truncate text-hextech-text-dim">{imported.name} · {t('draftJournal.consultOnly')}</span>
          <span className="ml-auto flex gap-1.5">
            {canSave && <Button size="sm" className="h-7 text-xs" onClick={onSave}>{t('draftJournal.saveInJournal')}</Button>}
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onCloseFile}>{t('draftJournal.closeFile')}</Button>
          </span>
        </div>
      )}
      {!imported && series.kind === 'import' && (
        <div className="inline-flex w-fit items-center gap-1.5 rounded border border-hextech-gold/50 px-2 py-0.5 text-[11px] font-semibold text-hextech-gold"><Upload className="h-3 w-3" aria-hidden />{t('draftJournal.importedBadge')}</div>
      )}
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-hextech-border-dim border-t-4 border-t-hextech-gold bg-hextech-surface/60 px-3 py-2">
        <div className="min-w-[240px] flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 font-display text-xl font-bold uppercase tracking-wide text-hextech-text-bright">
            <span>{us}</span><span className="text-hextech-gold">{series.wins}–{series.losses}</span><span>{them}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-hextech-text-dim">
            <span>{dateText}</span>
            {entry.patch && <span>{t('draftJournal.patch', { patch: entry.patch })}</span>}
            {entry.durationSec ? <span>{Math.round(entry.durationSec / 60)} min</span> : null}
            {series.kind === 'day' && <span className="rounded border border-hextech-border-dim px-1.5 text-[10.5px]">{t('draftJournal.dayBadge')}</span>}
            <span className="rounded border border-hextech-border-dim px-1.5 text-[10.5px]" title={t('draftJournal.qualityLabel')}>{quality[v.quality]}</span>
            {v.events.length > 0 && <span>{t('draftJournal.eventsNote', { count: v.events.length })}</span>}
          </div>
        </div>
        {series.games.length > 1 && (
          <div className="flex gap-1.5" role="tablist" aria-label={t('draftJournal.games')}>
            {series.games.map((g, i) => (
              <button key={g.id} type="button" role="tab" aria-selected={i === idx} onClick={() => setGi(i)}
                className={cn('h-9 rounded border px-3 text-xs font-bold transition-colors', i === idx ? 'border-hextech-gold bg-hextech-gold/15 text-hextech-gold' : 'border-hextech-border-dim text-hextech-text hover:border-hextech-text-dim')}>
                G{g.gameNumber ?? i + 1}<span className={cn('ml-1.5 text-[10.5px] font-semibold', g.win === null ? 'text-hextech-text-dim' : g.win ? 'text-[#2ED573]' : 'text-hextech-text-dim')}>{g.win === null ? '' : g.win ? t('draftJournal.win') : t('draftJournal.loss')}</span>
              </button>
            ))}
          </div>
        )}
        <Button size="sm" className="h-9 gap-1.5" aria-expanded={open} onClick={() => setOpen((o) => !o)}><Download className="h-3.5 w-3.5" aria-hidden />{t('draftJournal.export')}</Button>
      </div>
      {open && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-hextech-border-dim bg-hextech-surface/60 px-3 py-2 text-xs">
          {(['pdf', 'csv', 'ascdraft'] as const).map((k) => (
            <Button key={k} size="sm" variant="outline" className="h-8 gap-1.5 text-xs" onClick={() => exportOf(k)}>
              <FileDown className="h-3.5 w-3.5" aria-hidden />{k === 'ascdraft' ? '.ascdraft' : k.toUpperCase()}
            </Button>
          ))}
          <div role="radiogroup" aria-label={t('draftJournal.scope')} className="ml-1 flex overflow-hidden rounded border border-hextech-border-dim">
            {(['game', 'series'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={cn('px-2.5 py-1 font-semibold', scope === k ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text-dim')}>{t(k === 'game' ? 'draftJournal.thisGame' : 'draftJournal.wholeSeries')}</button>
            ))}
          </div>
          <label className={cn('flex items-center gap-1.5', !hasNotes && 'opacity-50')}>
            <input type="checkbox" checked={notes} disabled={!hasNotes} onChange={(e) => setNotes(e.target.checked)} />{t('draftJournal.includeNotes')}
          </label>
          <span className="text-[11px] text-hextech-text-dim">{t('draftJournal.exportHelp')}</span>
        </div>
      )}
      {showUnplayable && (
        <div className="flex items-center justify-center gap-4 rounded-md border border-hextech-border-dim bg-hextech-surface/60 px-3 py-1.5" aria-label={t('draftJournal.unplayable')}>
          <span className="text-[10.5px] font-bold uppercase tracking-widest text-hextech-text-dim">{t('draftJournal.unplayable')}</span>
          {unplayable.map((list, i) => (
            <span key={LANE_KEYS[i]} className="flex items-center gap-1" title={t(`draftJournal.lane.${LANE_KEYS[i]}`)}>
              <span className="text-[10px] font-bold text-hextech-gold">{t(`draftJournal.laneShort.${LANE_KEYS[i]}`)}</span>
              {list.map((c, j) => <ChampIcon key={c + j} championKey={c} size={22} banned={false} />)}
            </span>
          ))}
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {teamPanel(blueIsUs ? 'us' : 'them')}
        {teamPanel(blueIsUs ? 'them' : 'us')}
      </div>
    </div>
  )
}

