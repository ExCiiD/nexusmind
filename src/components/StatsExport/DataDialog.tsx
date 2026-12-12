/**
 * Export des stats: « Données et graphiques » (DECISIONS 12/12: « les analyste exterieur [doivent pouvoir] extraire les
 * stats et faire leur visuel tout seul, pas un préfait uniquement »). The analyst picks a table (one row per game, per
 * player, per week…), its columns, and takes it as CSV, JSON or a paste into a spreadsheet; each chart of the screen
 * comes alone as SVG (editable in Figma, Illustrator, Canva) or a transparent PNG. Same data as the screen, same rights.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Braces, ClipboardCopy, FileSpreadsheet, Image as ImageIcon, PenTool } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { chartSvg } from '@/lib/statsExport/card'
import { datasetCsv, datasetJson, datasetTsv, exportBaseName, pickColumns } from '@/lib/statsExport/data'
import { printCell } from '@/lib/statsExport/pdf'
import type { ExportSource } from '@/lib/statsExport/types'
import { copyText, loadBaseAssets, rasterize, saveFile } from './exportIo'
import { exportLang, useSaveToast } from './ExportMenu'

const PREVIEW_ROWS = 6

export function DataDialog({ source, onClose }: { source: ExportSource; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const lang = exportLang(i18n.language)
  const { toast } = useToast()
  const saved = useSaveToast()
  // An empty table is not offered (nothing to take); all of them when every one is empty.
  const sets = source.datasets.some((x) => x.rows.length > 0) ? source.datasets.filter((x) => x.rows.length > 0) : source.datasets
  const [setId, setSetId] = useState(sets[0]?.id ?? '')
  const [cols, setCols] = useState<Record<string, string[]>>({})
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const d = sets.find((x) => x.id === setId) ?? sets[0]
  const chosen = useMemo(() => (d ? cols[d.id] ?? d.columns.map((c) => c.key) : []), [d, cols])
  const shown = useMemo(() => (d ? pickColumns(d, chosen) : []), [d, chosen])

  const toggle = (key: string) => {
    if (!d) return
    const next = chosen.includes(key) ? chosen.filter((k) => k !== key) : d.columns.map((c) => c.key).filter((k) => k === key || chosen.includes(k))
    setCols({ ...cols, [d.id]: next })
  }
  const all = (on: boolean) => d && setCols({ ...cols, [d.id]: on ? d.columns.map((c) => c.key) : [d.columns[0].key] })

  const csv = async () => d && saved(await saveFile('csv', exportBaseName(source, d.label), datasetCsv(source, d, lang, chosen)), 'CSV')
  const json = async () => d && saved(await saveFile('json', exportBaseName(source, d.label), datasetJson(source, d, chosen)), 'JSON')
  const tsv = async () => d && toast({ title: (await copyText(datasetTsv(d, lang, chosen))) ? t('statsExport.data.pasted', { count: d.rows.length }) : t('statsExport.failed') })
  const chart = async (id: string, kind: 'svg' | 'png') => {
    const b = source.charts.find((c) => c.id === id)
    if (!b) return
    const fonts = await loadBaseAssets()
    const svg = chartSvg(b, theme, { fontSans: fonts.fontSans, fontCond: fonts.fontCond })
    try {
      saved(await saveFile(kind, exportBaseName(source, b.title), kind === 'svg' ? svg : await rasterize(svg, 1200, 675)), kind.toUpperCase())
    } catch { toast({ title: t('statsExport.failed'), variant: 'destructive' }) }
  }

  const label = 'mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-low'
  const action = 'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-[13px] font-bold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link'

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[calc(100vh-32px)] max-w-[min(1120px,calc(100vw-32px))] grid-cols-1 gap-0 overflow-y-auto p-0 md:grid-cols-[260px_minmax(0,1fr)]" data-testid="export-data-dialog">
        <div className="flex min-w-0 flex-col gap-4 border-b border-rule p-5 md:border-b-0 md:border-r">
          <div>
            <DialogTitle className="font-display text-xl font-extrabold uppercase tracking-wide text-ink-hi">{t('statsExport.data.title')}</DialogTitle>
            <DialogDescription className="mt-1 text-xs leading-snug text-ink-low">{t('statsExport.data.description')}</DialogDescription>
          </div>
          <div>
            <div className={label}>{t('statsExport.data.table')}</div>
            <div role="radiogroup" aria-label={t('statsExport.data.table')} className="flex flex-col gap-1.5">
              {sets.map((x) => (
                <button key={x.id} type="button" role="radio" aria-checked={x.id === d?.id} onClick={() => setSetId(x.id)}
                  className={cn('rounded border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', x.id === d?.id ? 'border-brand bg-brand/10' : 'border-rule hover:border-rule-strong')}>
                  <span className={cn('block text-[13px] font-bold', x.id === d?.id ? 'text-brand' : 'text-ink-hi')}>{x.label}</span>
                  <span className="block text-[11.5px] text-ink-low">{x.grain} · {t('statsExport.data.rows', { count: x.rows.length })}</span>
                </button>
              ))}
            </div>
          </div>
          {source.charts.length > 0 && (
            <div>
              <div className={label}>{t('statsExport.data.charts')}</div>
              <div role="radiogroup" aria-label={t('statsExport.data.theme')} className="mb-2 flex overflow-hidden rounded border border-rule-strong text-xs">
                {(['dark', 'light'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={theme === k} onClick={() => setTheme(k)}
                    className={cn('flex-1 py-1.5 font-semibold', theme === k ? 'bg-brand/15 text-brand' : 'text-ink-low hover:text-ink-hi', k === 'light' && 'border-l border-rule-strong')}>{t(`statsExport.data.${k}`)}</button>
                ))}
              </div>
              <ul className="flex flex-col gap-1">
                {source.charts.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 rounded border border-rule px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink" title={c.title}>{c.title}</span>
                    <button type="button" onClick={() => void chart(c.id, 'svg')} title={t('statsExport.data.svgHint')} className="flex items-center gap-1 text-[11.5px] font-bold text-brand hover:underline"><PenTool className="h-3 w-3" aria-hidden />SVG</button>
                    <button type="button" onClick={() => void chart(c.id, 'png')} title={t('statsExport.data.pngHint')} className="flex items-center gap-1 text-[11.5px] font-bold text-brand hover:underline"><ImageIcon className="h-3 w-3" aria-hidden />PNG</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {d && (
          <div className="flex min-w-0 flex-col gap-4 p-5">
            <div>
              <div className="flex items-baseline justify-between gap-3 pr-8">
                <div className={label}>{t('statsExport.data.columns', { n: chosen.length, total: d.columns.length })}</div>
                <span className="flex gap-3 text-xs font-bold text-brand">
                  <button type="button" onClick={() => all(true)} className="hover:underline">{t('statsExport.data.all')}</button>
                  <button type="button" onClick={() => all(false)} className="hover:underline">{t('statsExport.data.none')}</button>
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('statsExport.data.columnsLabel')}>
                {d.columns.map((c) => {
                  const on = chosen.includes(c.key)
                  return <button key={c.key} type="button" aria-pressed={on} onClick={() => toggle(c.key)} className={cn('rounded border px-2 py-1 text-xs transition-colors', on ? 'border-brand/70 bg-brand/10 text-brand' : 'border-rule text-ink-low hover:text-ink')}>{c.label}</button>
                })}
              </div>
            </div>
            <div className="min-w-0">
              <div className={label}>{t('statsExport.data.preview', { n: Math.min(PREVIEW_ROWS, d.rows.length), total: d.rows.length })}</div>
              <div className="overflow-x-auto rounded border border-rule">
                <table className="w-full text-xs tabular-nums">
                  <thead><tr>{shown.map((c) => <th key={c.key} className="whitespace-nowrap border-b border-rule bg-raised px-2 py-1.5 text-left font-semibold text-ink-low">{c.label}</th>)}</tr></thead>
                  <tbody>
                    {d.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                      <tr key={i} className="border-b border-rule/60 last:border-0">{shown.map((c) => <td key={c.key} className="whitespace-nowrap px-2 py-1.5 text-ink">{printCell(c.kind, r[c.key] ?? null, lang)}</td>)}</tr>
                    ))}
                    {d.rows.length === 0 && <tr><td className="px-2 py-3 text-ink-low" colSpan={Math.max(1, shown.length)}>{t('statsExport.nothing')}</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="mt-auto flex flex-col gap-2">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button type="button" disabled={!d.rows.length} onClick={() => void csv()} data-testid="export-data-csv" className={cn(action, 'bg-brand text-brand-on')}><FileSpreadsheet className="h-4 w-4" aria-hidden />{t('statsExport.data.csv')}</button>
                <button type="button" disabled={!d.rows.length} onClick={() => void json()} className={cn(action, 'border border-rule-strong text-ink-hi hover:bg-raised')}><Braces className="h-4 w-4" aria-hidden />{t('statsExport.data.json')}</button>
                <button type="button" disabled={!d.rows.length} onClick={() => void tsv()} className={cn(action, 'border border-rule-strong text-ink-hi hover:bg-raised')}><ClipboardCopy className="h-4 w-4" aria-hidden />{t('statsExport.data.copy')}</button>
              </div>
              <p className="text-[11.5px] leading-snug text-ink-low">{t('statsExport.data.rules')}</p>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
