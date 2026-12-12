/**
 * Export des stats: « Image pour les réseaux » (maquette 3-image-reseaux.png, validée 12/12). The preview on the left
 * with the block picker under it; on the right the format, the content (opponents' names unticked each time, rule 3),
 * « Personnaliser » (the title and which KPIs show: not only a ready-made card, DECISIONS 12/12), the suggested caption
 * and « Copier l'image » / « Enregistrer… ». Everything is drawn here, in the app or the browser.
 */
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { CARD_SIZE, cardSvg, type CardAssets, type CardFormat } from '@/lib/statsExport/card'
import { suggestCaption } from '@/lib/statsExport/caption'
import { exportBaseName } from '@/lib/statsExport/data'
import { publicCard, withKpis } from '@/lib/statsExport/rules'
import type { ExportSource } from '@/lib/statsExport/types'
import { copyImage, copyText, loadBaseAssets, loadChampions, rasterize, saveFile, svgDataUrl } from './exportIo'
import { useSaveToast } from './ExportMenu'

export function ImageDialog({ source, onClose }: { source: ExportSource; onClose: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const saved = useSaveToast()
  const [blockId, setBlockId] = useState(source.cards[0]?.id ?? '')
  const [format, setFormat] = useState<CardFormat>('square')
  // Rule 3: never remembered, unticked each time the dialog opens.
  const [showOpponents, setShowOpponents] = useState(false)
  const [titles, setTitles] = useState<Record<string, string>>({})
  const [keep, setKeep] = useState<Record<string, number[]>>({})
  const [caption, setCaption] = useState(() => suggestCaption(source, t('statsExport.image.closing')))
  const [assets, setAssets] = useState<CardAssets | null>(null)
  const [busy, setBusy] = useState<'copy' | 'save' | null>(null)

  const base = source.cards.find((c) => c.id === blockId) ?? source.cards[0]
  useEffect(() => {
    let alive = true
    const keys = [...new Set(source.cards.flatMap((c) => (c.champions ?? []).map((x) => x.key)))]
    void Promise.all([loadBaseAssets(), loadChampions(keys)]).then(([b, champions]) => { if (alive) setAssets({ ...b, champions }) })
    return () => { alive = false }
  }, [source])

  const card = useMemo(() => {
    if (!base) return null
    const kept = withKpis(base, keep[base.id] ?? null)
    const titled = titles[base.id] != null ? { ...kept, title: titles[base.id] } : kept
    return publicCard(titled, showOpponents, t('statsExport.image.opponent'))
  }, [base, keep, titles, showOpponents, t])
  const labels = useMemo(() => ({ winLoss: t('statsExport.card.winLoss', { count: base?.strip?.length ?? 0 }), best: t('statsExport.card.best'), site: 'asc3nd.app' }), [base, t])
  const svg = useMemo(() => (card && assets ? cardSvg(card, format, assets, labels) : null), [card, assets, format, labels])
  const { w, h } = CARD_SIZE[format]
  const hasOpponents = !!base?.table?.rows.some((r) => r.opponent)

  const png = async () => (svg ? rasterize(svg, w, h) : null)
  const onCopy = async () => {
    setBusy('copy')
    try {
      const blob = await png()
      const ok = blob ? await copyImage(blob) : false
      toast(ok ? { title: t('statsExport.image.copied') } : { title: t('statsExport.image.copyFailed'), variant: 'destructive' })
    } catch { toast({ title: t('statsExport.failed'), variant: 'destructive' }) }
    setBusy(null)
  }
  const onSave = async () => {
    setBusy('save')
    try {
      const blob = await png()
      if (blob) saved(await saveFile('png', exportBaseName(source, base?.label), blob), 'PNG')
    } catch { toast({ title: t('statsExport.failed'), variant: 'destructive' }) }
    setBusy(null)
  }
  const toggleKpi = (i: number) => {
    if (!base?.kpis) return
    const cur = keep[base.id] ?? base.kpis.map((_, k) => k)
    const next = cur.includes(i) ? cur.filter((k) => k !== i) : [...cur, i].sort((a, b) => a - b)
    if (next.length === 0) return
    setKeep({ ...keep, [base.id]: next })
  }

  const label = 'mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-low'
  const seg = (on: boolean) => cn('flex-1 px-2 py-1.5 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-link', on ? 'bg-brand/15 text-brand' : 'text-ink-low hover:text-ink-hi')
  const check = (on: boolean, onChange: () => void, text: string, hint?: string, disabled = false) => (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-[13px] text-ink', disabled && 'cursor-not-allowed opacity-50')}>
      <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" checked={on} disabled={disabled} onChange={onChange} />
      <span>{text}{hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-low">{hint}</span>}</span>
    </label>
  )

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="max-h-[calc(100vh-32px)] max-w-[min(1040px,calc(100vw-32px))] grid-cols-1 gap-0 overflow-y-auto p-0 lg:grid-cols-[minmax(0,1fr)_380px]" data-testid="export-image-dialog">
        <div className="flex min-w-0 flex-col gap-3.5 border-b border-rule p-5 lg:border-b-0 lg:border-r">
          <div className="flex h-[min(400px,46vh)] items-center justify-center rounded border border-rule bg-ground p-2">
            {svg ? <img src={svgDataUrl(svg)} alt={t('statsExport.image.preview')} className="max-h-full max-w-full" />
              : <Loader2 className="h-6 w-6 animate-spin text-ink-low" aria-label={t('statsExport.image.loading')} />}
          </div>
          <p className="text-xs text-ink-low">{t('statsExport.image.hint', { w, h })}</p>
          <div>
            <div className={label}>{t('statsExport.image.block')}</div>
            <div role="radiogroup" aria-label={t('statsExport.image.block')} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {source.cards.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={c.id === base?.id} onClick={() => setBlockId(c.id)}
                  className={cn('truncate rounded border px-2.5 py-1.5 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', c.id === base?.id ? 'border-brand bg-brand/10 text-brand' : 'border-rule text-ink hover:border-rule-strong')}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-4 p-5">
          <div>
            <DialogTitle className="font-display text-xl font-extrabold uppercase tracking-wide text-ink-hi">{t('statsExport.image.title')}</DialogTitle>
            <DialogDescription className="sr-only">{t('statsExport.image.description')}</DialogDescription>
          </div>
          <div>
            <div className={label}>{t('statsExport.image.format')}</div>
            <div role="radiogroup" className="flex overflow-hidden rounded border border-rule-strong">
              <button type="button" role="radio" aria-checked={format === 'square'} className={seg(format === 'square')} onClick={() => setFormat('square')}>{t('statsExport.image.square')}</button>
              <button type="button" role="radio" aria-checked={format === 'landscape'} className={cn(seg(format === 'landscape'), 'border-l border-rule-strong')} onClick={() => setFormat('landscape')}>{t('statsExport.image.landscape')}</button>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <div className={label}>{t('statsExport.image.custom')}</div>
            <input type="text" value={titles[base?.id ?? ''] ?? base?.title ?? ''} maxLength={48} aria-label={t('statsExport.image.cardTitle')}
              onChange={(e) => base && setTitles({ ...titles, [base.id]: e.target.value })}
              className="h-8 rounded border border-rule bg-ground px-2.5 text-[13px] text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
            {!!base?.kpis?.length && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('statsExport.image.kpis')}>
                {base.kpis.map((k, i) => {
                  const on = (keep[base.id] ?? base.kpis!.map((_, x) => x)).includes(i)
                  return <button key={k.label} type="button" aria-pressed={on} onClick={() => toggleKpi(i)} className={cn('rounded border px-2 py-1 text-xs', on ? 'border-brand/70 text-brand' : 'border-rule text-ink-low')}>{k.label}</button>
                })}
              </div>
            )}
            {check(showOpponents, () => setShowOpponents((v) => !v), t('statsExport.image.opponents'), t('statsExport.image.opponentsHint'), !hasOpponents)}
          </div>
          <div>
            <div className={label}>{t('statsExport.image.caption')} <span className="font-medium normal-case tracking-normal">· {t('statsExport.image.captionHint')}</span></div>
            <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={500} aria-label={t('statsExport.image.caption')}
              className="w-full resize-none rounded border border-rule bg-ground px-2.5 py-2 text-[13px] leading-snug text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" />
            <button type="button" className="float-right text-xs font-bold text-brand hover:underline" onClick={async () => toast({ title: (await copyText(caption)) ? t('statsExport.image.textCopied') : t('statsExport.failed') })}>{t('statsExport.image.copyText')}</button>
          </div>
          <div className="mt-auto flex gap-2.5">
            <button type="button" disabled={!svg || busy !== null} onClick={() => void onCopy()} data-testid="export-copy-image"
              className="flex flex-1 items-center justify-center gap-2 rounded-md bg-brand px-3 py-2.5 text-sm font-bold text-brand-on disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {busy === 'copy' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t('statsExport.image.copy')}
            </button>
            <button type="button" disabled={!svg || busy !== null} onClick={() => void onSave()} data-testid="export-save-image"
              className="flex flex-1 items-center justify-center gap-2 rounded-md border border-rule-strong px-3 py-2.5 text-sm font-bold text-ink-hi hover:bg-raised disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
              {busy === 'save' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{t('statsExport.image.save')}
            </button>
          </div>
          <p className="text-center text-[11.5px] text-ink-low">{t('statsExport.image.copyHint')}</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
