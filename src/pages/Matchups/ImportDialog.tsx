import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileUp, Link2, Loader2, TicketCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { ChoiceRail } from '@/components/ui/game-controls'
import { ChampIcon } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { LANES, type Lane, type MatchupRow, type RunePageRow } from '@/lib/matchupBoardCore'
import { parseCsv, planImport, readImportTable, type ImportedCard, type ImportMode, type ImportTable } from '@/lib/matchupImportCore'
import { VERDICT_VAR } from './verdict'

type Source = 'file' | 'sheet' | 'code'

/**
 * « Importer des fiches » (user 10/12): many cards at once into one board, from
 *   - a CSV / TSV file (Ascend's own export, or the player's spreadsheet saved as CSV — Excel, Google Sheets…),
 *   - a Google Sheet shared by link (« Tous les utilisateurs disposant du lien »), fetched as CSV by the main process,
 *   - a share code another Ascend player gave (their board, rune pages included).
 * Nothing is written before « Importer »: the preview shows each row, recognised or not, and what happens to it.
 */
export function ImportDialog({ open, onOpenChange, champion, lane, rows, champions, nameOf, onDone }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  champion: string
  lane: Lane
  rows: MatchupRow[]
  champions: ReadonlyArray<{ key: string; name: string }>
  nameOf: (k: string) => string
  onDone: (target: { champion: string; lane: Lane }) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [source, setSource] = useState<Source>('file')
  const [link, setLink] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [table, setTable] = useState<ImportTable | null>(null)
  const [fromCode, setFromCode] = useState<{ champion: string; lane: Lane; cards: ImportedCard[]; pages: RunePageRow[]; runeOf: Map<string, string> } | null>(null)
  const [targetLane, setTargetLane] = useState<Lane>(lane)
  const [mode, setMode] = useState<ImportMode>('merge')
  const fileRef = useRef<HTMLInputElement>(null)

  const reset = () => { setTable(null); setFromCode(null); setError(null) }
  const target = fromCode ? { champion: fromCode.champion, lane: fromCode.lane } : { champion, lane: targetLane }
  const cards = useMemo(() => fromCode?.cards ?? table?.cards ?? [], [fromCode, table])
  const plan = useMemo(() => planImport(cards, rows, target.champion, target.lane, mode), [cards, rows, target.champion, target.lane, mode])
  const planOf = new Map(plan.map((p) => [p.opponent, p]))
  const writes = plan.filter((p) => p.action !== 'skip')

  const readText = (text: string) => {
    const tb = readImportTable(parseCsv(text), champions, champion)
    if (!tb) { setError(t('matchups.bulk.noHeader')); setTable(null); return }
    if (tb.cards.length === 0) { setError(t('matchups.bulk.noRows')); setTable(tb); return }
    setError(null); setTable(tb)
  }
  const onFile = async (f: File | undefined) => {
    reset()
    if (!f) return
    if (f.size > 2_000_000) { setError(t('matchups.bulk.tooBig')); return }
    readText(await f.text())
  }
  const loadSheet = async () => {
    reset()
    if (!window.api?.matchupsFetchSheet) return
    setBusy(true)
    const r = await window.api.matchupsFetchSheet(link).catch(() => ({ ok: false as const, reason: 'failed' as const }))
    setBusy(false)
    if (r.ok) readText(r.text)
    else setError(t(`matchups.bulk.sheet.${r.reason}`))
  }
  const loadCode = async () => {
    reset()
    if (!window.api?.matchupsCodeRead) return
    setBusy(true)
    const r = await window.api.matchupsCodeRead(code.trim()).catch(() => ({ ok: false as const, reason: 'failed' as const }))
    setBusy(false)
    if (!r.ok) { setError(t(`matchups.bulk.code.${r.reason}`)); return }
    if (!r.board) { setError(t('matchups.bulk.code.unknown')); return }
    const b = r.board
    setFromCode({
      champion: b.champion, lane: b.lane, pages: b.pages,
      runeOf: new Map(b.cards.filter((c) => c.runePageId).map((c) => [c.opponent, c.runePageId as string])),
      cards: b.cards.map((c) => ({ opponent: c.opponent, rawName: c.opponent, champion: b.champion, lane: b.lane, verdict: c.verdict, content: c.content })),
    })
  }

  const run = async () => {
    if (!window.api?.matchupsSave || writes.length === 0) return
    setBusy(true)
    let done = 0
    // A shared board brings its rune pages: each one used by an imported card is saved once into the player's pages.
    const newPageId = new Map<string, string>()
    try {
      for (const p of writes) {
        let runePageId = p.runePageId
        const srcPage = fromCode?.runeOf.get(p.opponent)
        if (fromCode && srcPage && !runePageId && window.api.runePagesSave) {
          if (!newPageId.has(srcPage)) {
            const page = fromCode.pages.find((x) => x.id === srcPage)
            if (page) {
              const saved = await window.api.runePagesSave({ name: page.name, champion: page.champion, lane: page.lane, primaryStyleId: page.primaryStyleId, subStyleId: page.subStyleId, perkIds: page.perkIds, note: page.note }).catch(() => null)
              if (saved) newPageId.set(srcPage, saved.id)
            }
          }
          runePageId = newPageId.get(srcPage) ?? null
        }
        await window.api.matchupsSave({ champion: target.champion, lane: target.lane, opponent: p.opponent, verdict: p.verdict, runePageId, content: p.content })
        done++
      }
      toast({ title: t('matchups.bulk.done', { count: done }) })
      onDone(target)
      onOpenChange(false)
      reset()
    } catch {
      toast({ title: t('matchups.bulk.failed', { count: done }), variant: 'destructive' })
    } finally { setBusy(false) }
  }

  const fieldLabel = (f: string | null) => (f ? t(`matchups.bulk.field.${f}`) : t('matchups.bulk.field.none'))

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset() }}>
      <DialogContent className="flex max-h-[min(720px,92vh)] max-w-3xl flex-col gap-3 overflow-hidden" data-testid="import-dialog">
        <DialogTitle className="t-section">{t('matchups.bulk.title')}</DialogTitle>
        <DialogDescription className="text-xs text-ink-low">{t('matchups.bulk.hint')}</DialogDescription>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ChoiceRail size="sm" label={t('matchups.bulk.source')} value={source} onChange={(v) => { setSource(v); reset() }}
            options={[{ id: 'file', label: t('matchups.bulk.fromFile') }, { id: 'sheet', label: t('matchups.bulk.fromSheet') }, { id: 'code', label: t('matchups.bulk.fromCode') }]} />
          {!fromCode && (
            <span className="ml-auto flex items-center gap-2 text-xs text-ink-low">
              <ChampIcon championKey={champion} size={22} />{nameOf(champion)}
              <ChoiceRail size="sm" label={t('matchups.lane')} value={targetLane} onChange={setTargetLane} options={LANES.map((l) => ({ id: l, label: t(`matchups.lanes.${l}`) }))} />
            </span>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {source === 'file' && (
            <>
              <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} data-testid="import-file" />
              <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}><FileUp className="mr-1 h-4 w-4" />{t('matchups.bulk.pickFile')}</Button>
              <span className="text-xs text-ink-low">{t('matchups.bulk.fileHint')}</span>
            </>
          )}
          {source === 'sheet' && (
            <>
              <Input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" aria-label={t('matchups.bulk.fromSheet')} className="h-8 min-w-[280px] flex-1 text-sm" />
              <Button size="sm" variant="outline" onClick={() => void loadSheet()} disabled={busy || !link.trim()}><Link2 className="mr-1 h-4 w-4" />{t('matchups.bulk.load')}</Button>
              <span className="w-full text-xs text-ink-low">{t('matchups.bulk.sheetHint')}</span>
            </>
          )}
          {source === 'code' && (
            <>
              <Input value={code} onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 16))} placeholder="ABCD1234efgh5678" aria-label={t('matchups.bulk.fromCode')} className="h-8 w-56 font-mono text-sm tracking-wider" />
              <Button size="sm" variant="outline" onClick={() => void loadCode()} disabled={busy || code.length !== 16}><TicketCheck className="mr-1 h-4 w-4" />{t('matchups.bulk.load')}</Button>
              <span className="text-xs text-ink-low">{t('matchups.bulk.codeHint')}</span>
            </>
          )}
          {busy && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
        </div>
        {error && <p className="shrink-0 rounded-md border border-fatale/40 bg-fatale/10 px-3 py-2 text-sm text-ink-hi" role="alert">{error}</p>}

        {(table || fromCode) && cards.length > 0 && (
          <>
            {table && (
              <div className="flex shrink-0 flex-wrap gap-1" aria-label={t('matchups.bulk.columns')}>
                {table.columns.filter((c) => c.header.trim()).map((c, i) => (
                  <span key={i} className={cn('rounded border px-1.5 py-0.5 text-[11px]', c.field && c.field !== 'ignore' ? 'border-rule text-ink' : 'border-dashed border-rule text-ink-low')}>
                    {c.header.slice(0, 24)} → <b>{fieldLabel(c.field)}</b>
                  </span>
                ))}
              </div>
            )}
            {fromCode && (
              <p className="flex shrink-0 items-center gap-2 text-sm text-ink-hi"><ChampIcon championKey={fromCode.champion} size={24} />{t('matchups.bulk.codeBoard', { name: nameOf(fromCode.champion), lane: t(`matchups.lanes.${fromCode.lane}`), count: fromCode.cards.length })}</p>
            )}
            <ChoiceRail size="sm" className="shrink-0 self-start" label={t('matchups.bulk.mode')} value={mode} onChange={setMode}
              options={(['fill', 'merge', 'replace'] as const).map((id) => ({ id, label: t(`matchups.bulk.modes.${id}`) }))} />
            <ul className="relative grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto pr-1 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]" data-testid="import-preview">
              {cards.map((c, i) => {
                const p = c.opponent ? planOf.get(c.opponent) : undefined
                const action = !c.opponent ? 'unknown' : p?.action ?? 'other'
                return (
                  <li key={i} className={cn('flex min-w-0 items-center gap-2 rounded-md border p-2', action === 'unknown' ? 'border-fatale/50' : 'border-rule')}
                    style={c.verdict ? { boxShadow: `inset 3px 0 0 ${VERDICT_VAR[c.verdict]}` } : undefined}>
                    {c.opponent ? <ChampIcon championKey={c.opponent} size={28} /> : <span className="h-7 w-7 rounded bg-raised" />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-semibold text-ink-hi">{c.opponent ? nameOf(c.opponent) : c.rawName}</span>
                      <span className="truncate text-[11px] text-ink-low">{c.content.recap || c.content.trades || c.content.general || '—'}</span>
                    </span>
                    <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                      action === 'create' ? 'bg-win/20 text-win' : action === 'update' ? 'bg-series-gold/20 text-ink-hi' : action === 'unknown' ? 'bg-fatale/20 text-fatale' : 'bg-rule text-ink-low')}>
                      {t(`matchups.bulk.action.${action}`)}
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <div className="flex shrink-0 items-center gap-2 border-t border-rule pt-3">
          <span className="text-xs text-ink-low">{t('matchups.bulk.legal')}</span>
          <Button variant="ghost" className="ml-auto" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button onClick={() => void run()} disabled={busy || writes.length === 0} data-testid="import-run">
            {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{t('matchups.bulk.run', { count: writes.length })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
