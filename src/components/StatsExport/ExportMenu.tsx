/**
 * Export des stats (maquette validée 12/12, notes/export-stats/maquette/1-menu-stats-collectives.png): the « Exporter »
 * button, always the last button at the right end of a stats page's tab row, and its menu. One component for every
 * screen: a screen only builds its ExportSource (from the data it already shows) and places <ExportMenu source>.
 *  - Image pour les réseaux… (ImageDialog): a ready card, its KPIs and title editable;
 *  - Données et graphiques… (DataDialog): the raw rows at the grain and columns the analyst picks (CSV, JSON, copy for a
 *    spreadsheet) and each chart alone (SVG, PNG) to make their own visuals (DECISIONS 12/12);
 *  - Bilan PDF: the A4 report; - Tableau CSV: the screen's table in one click.
 */
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Database, Download, FileText, Image as ImageIcon, Loader2, Table2 } from 'lucide-react'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { datasetCsv, exportBaseName } from '@/lib/statsExport/data'
import { reportHtml } from '@/lib/statsExport/pdf'
import type { ExportLang, ExportSource } from '@/lib/statsExport/types'
import { savePdf, saveFile, type SaveResult } from './exportIo'
import { ImageDialog } from './ImageDialog'
import { DataDialog } from './DataDialog'

export const exportLang = (lng: string | undefined): ExportLang => ((lng ?? 'fr').startsWith('en') ? 'en' : 'fr')

export function useSaveToast() {
  const { t } = useTranslation()
  const { toast } = useToast()
  return (r: SaveResult, what: string) => {
    if (r === 'ok') toast({ title: t('statsExport.saved', { what }) })
    else if (r === 'failed') toast({ title: t('statsExport.failed'), variant: 'destructive' })
  }
}

export function ExportMenu({ source, className, compact }: {
  /** null while the screen has nothing to export (the button stays, disabled, with the reason). */
  source: ExportSource | null
  className?: string
  /** Icon only under 1536 px (a crowded tab row: Stats collectives), the label from 2xl. */
  compact?: boolean
}) {
  const { t, i18n } = useTranslation()
  const lang = exportLang(i18n.language)
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'image' | 'data' | null>(null)
  const [busy, setBusy] = useState<'pdf' | 'csv' | null>(null)
  // The menu opens towards the side with room (a button wrapped to the left of its row opens it to the right).
  const [alignLeft, setAlignLeft] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const saved = useSaveToast()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const empty = !source || (source.datasets.every((d) => d.rows.length === 0) && source.kpis.length === 0)
  const first = source?.datasets.find((d) => d.rows.length > 0) ?? null

  const pdf = async () => {
    if (!source) return
    setOpen(false); setBusy('pdf')
    saved(await savePdf(exportBaseName(source), reportHtml(source, lang, { at: Date.now() }), lang), 'PDF')
    setBusy(null)
  }
  const csv = async () => {
    if (!source || !first) return
    setOpen(false); setBusy('csv')
    saved(await saveFile('csv', exportBaseName(source, first.label), datasetCsv(source, first, lang)), 'CSV')
    setBusy(null)
  }

  const item = (icon: JSX.Element, title: string, sub: string, onClick: () => void, disabled = false, testid?: string) => (
    <button type="button" role="menuitem" disabled={disabled} onClick={onClick} data-testid={testid}
      className="flex w-full items-start gap-3 rounded px-3 py-2.5 text-left transition-colors hover:bg-brand/10 focus-visible:bg-brand/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50">
      <span className="mt-0.5 shrink-0 text-brand">{icon}</span>
      <span className="min-w-0"><span className="block text-sm font-bold text-ink-hi">{title}</span><span className="mt-0.5 block text-xs leading-snug text-ink-low">{sub}</span></span>
    </button>
  )

  return (
    <div ref={ref} className={cn('relative shrink-0', className)} data-export-menu>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => { const r = ref.current?.getBoundingClientRect(); setAlignLeft(!!r && r.right < 360); setOpen((o) => !o) }} disabled={!source}
        title={!source ? t('statsExport.nothing') : undefined} data-testid="export-menu"
        className="flex h-7 items-center gap-1.5 rounded-md border border-brand/70 px-2.5 text-xs font-semibold text-brand transition-colors hover:bg-brand/10 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Download className="h-3.5 w-3.5" aria-hidden />}
        <span className={cn(compact && 'sr-only 2xl:not-sr-only')}>{t('statsExport.button')}</span>
        <ChevronDown className="h-3.5 w-3.5" aria-hidden />
      </button>
      {open && source && (
        <div role="menu" aria-label={t('statsExport.button')} className={cn('absolute top-full z-dropdown mt-1.5 w-[340px]', alignLeft ? 'left-0' : 'right-0', ' rounded-md border border-rule-strong bg-raised p-1.5 shadow-xl')}>
          {item(<ImageIcon className="h-[18px] w-[18px]" />, t('statsExport.menu.image'), source.cards.length ? t('statsExport.menu.imageSub') : t('statsExport.menu.imageNone'), () => { setOpen(false); setDialog('image') }, source.cards.length === 0, 'export-image')}
          {item(<Database className="h-[18px] w-[18px]" />, t('statsExport.menu.data'), t('statsExport.menu.dataSub'), () => { setOpen(false); setDialog('data') }, empty, 'export-data')}
          {item(<FileText className="h-[18px] w-[18px]" />, t('statsExport.menu.pdf'), t('statsExport.menu.pdfSub'), () => void pdf(), empty, 'export-pdf')}
          {item(<Table2 className="h-[18px] w-[18px]" />, t('statsExport.menu.csv'), first ? t('statsExport.menu.csvSub', { table: first.label }) : t('statsExport.nothing'), () => void csv(), !first, 'export-csv')}
          <div className="mx-1 my-1.5 border-t border-rule" />
          <p className="px-3 pb-1.5 text-[11.5px] leading-snug text-ink-low">{t('statsExport.menu.local')}</p>
        </div>
      )}
      {source && dialog === 'image' && <ImageDialog source={source} onClose={() => setDialog(null)} />}
      {source && dialog === 'data' && <DataDialog source={source} onClose={() => setDialog(null)} />}
    </div>
  )
}
