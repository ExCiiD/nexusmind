import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'
import { FolderOpen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/data-state'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/hooks/useToast'
import { useAllChampions } from '@/hooks/useAllChampions'
import type { DraftLogEntry } from '@/lib/analyst'
import { DRAFT_FILE_MAX_BYTES, parseDraftFile, swapPerspective, toJournalRows } from '@/lib/draftFileCore'
import type { DraftFile, DraftFileRefusal } from '@/lib/draftFileCore'
import { fileToEntries, groupSeries, planImport } from '@/lib/draftSeriesCore'
import type { ImportStatus, JournalSeries } from '@/lib/draftSeriesCore'
import { DraftViewer } from './DraftViewer'
import { analystErrorText } from './analystErrors'

const initials = (n: string) => (n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase()

/**
 * Drafter lot 10 (spec 6.7): Journal › Séries. The group's drafts gathered in series (one Drafter series, one imported file, or
 * a « journée » against the same opponent), the viewer of the chosen one, and the opening of a `.ascdraft` file for
 * consulting. Saving the file into the journal is the staff's, through the staff's own rights (draftLogImport).
 */
export function DraftSeriesJournal({ groupId, groupName, entries, canEdit, onImported, leading, trailing }: {
  groupId: string
  groupName: string
  entries: DraftLogEntry[]
  canEdit: boolean
  onImported: () => void
  /** the view switch and the manual add button of the Journal, on the same row as the file button */
  leading?: ReactNode
  trailing?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const { champions } = useAllChampions()
  const fileInput = useRef<HTMLInputElement>(null)
  const [opened, setOpened] = useState<{ file: DraftFile; name: string } | null>(null)
  const [refusal, setRefusal] = useState<DraftFileRefusal | null>(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const lang: 'fr' | 'en' = i18n.language.startsWith('fr') ? 'fr' : 'en'

  const list = useMemo(() => groupSeries(entries), [entries])
  const fileSeries = useMemo<JournalSeries | null>(() => (opened ? groupSeries(fileToEntries(opened.file))[0] ?? null : null), [opened])
  const wanted = params.get('series') ?? (params.get('draft') ? `game:${params.get('draft')}` : null)
  const byEntry = params.get('draft')
  const selected = fileSeries ?? list.find((s) => s.key === wanted || (byEntry && s.games.some((g) => g.id === byEntry))) ?? list[0] ?? null
  const select = (key: string) => setParams((prev) => { const n = new URLSearchParams(prev); n.set('series', key); n.delete('draft'); return n })

  // the Data Dragon table decides which champions exist: a name or a key of the file becomes the app's key
  const resolver = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of champions) { m.set(c.key.toLowerCase(), c.key); m.set(c.name.toLowerCase(), c.key) }
    return (s: string) => m.get(s.toLowerCase()) ?? null
  }, [champions])

  const read = async (text: string, name: string) => {
    if (champions.length < 100) { setRefusal('invalid'); return }
    const r = await parseDraftFile(text, resolver)
    if (!r.ok) { setOpened(null); setRefusal(r.reason); return }
    setRefusal(null); setOpened({ file: r.file, name })
  }
  const openFile = async () => {
    setRefusal(null)
    if (typeof window.api.draftFileOpen === 'function') {
      const r = await window.api.draftFileOpen?.()
      if (!r) return
      if ('error' in r) { setRefusal('tooBig'); return }
      await read(r.text, r.name)
    } else fileInput.current?.click()
  }
  const onPicked = (f: File | undefined) => {
    if (!f) return
    // the size is checked BEFORE the file is read
    if (f.size > DRAFT_FILE_MAX_BYTES) { setOpened(null); setRefusal('tooBig'); return }
    const reader = new FileReader()
    reader.onload = () => { void read(String(reader.result ?? ''), f.name) }
    reader.onerror = () => setRefusal('notJson')
    reader.readAsText(f)
  }

  const dateOf = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const kindText = (s: JournalSeries) => t(`draftJournal.kind.${s.kind}`)

  return (
    <div className="flex min-h-0 flex-col gap-2" style={{ height: 'clamp(440px, calc(100vh - 295px), 880px)' }}>
      <div className="flex flex-wrap items-center gap-2">
        {leading}
        <span className="ml-auto flex items-center gap-2">{trailing}</span>
        <Button size="sm" variant="outline" className="h-8 gap-1.5 border-dashed text-xs" onClick={() => { void openFile() }}><FolderOpen className="h-3.5 w-3.5" aria-hidden />{t('draftJournal.openFile')}</Button>
        <input ref={fileInput} type="file" accept=".ascdraft,application/json" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { onPicked(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      {refusal && <p role="alert" className="rounded-md border border-hextech-red/40 bg-hextech-red/10 px-3 py-1.5 text-xs text-hextech-red">{t(`draftJournal.refusal.${refusal}`)}</p>}
      {list.length === 0 && !fileSeries ? (
        <EmptyState icon={FolderOpen} title={t('draftJournal.emptyTitle')} description={t('draftJournal.emptyDesc')} />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(200px,260px)_minmax(0,1fr)] gap-3">
          <aside aria-label={t('draftJournal.listLabel')} className="flex min-h-0 flex-col gap-1.5 overflow-y-auto rounded-md border border-hextech-border-dim bg-hextech-surface/60 p-2">
            <div className="flex items-baseline gap-2 px-1 pb-1 text-xs font-bold uppercase tracking-wide text-hextech-text-bright">{t('draftJournal.listTitle')}<span className="font-normal text-hextech-text-dim">{list.length}</span></div>
            {list.map((s) => (
              <button key={s.key} type="button" aria-current={!fileSeries && selected?.key === s.key ? 'true' : undefined}
                onClick={() => { setOpened(null); select(s.key) }}
                className={cn('flex items-center gap-2 rounded border p-2 text-left transition-colors', !fileSeries && selected?.key === s.key ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim hover:border-hextech-text-dim')}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded border border-hextech-border-dim text-[11px] font-bold text-hextech-text" aria-hidden>{initials(s.opponentName)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-hextech-text-bright">{s.opponentName || t('analyst.common.unknownOpponent')}</span>
                  <span className="block truncate text-[11px] text-hextech-text-dim">{kindText(s)} · {dateOf(s.playedAt)}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display text-lg font-bold leading-none text-hextech-text-bright">{s.wins}–{s.losses}</span>
                  <span className="mt-1 flex justify-end gap-0.5" aria-hidden>
                    {s.games.map((g) => <i key={g.id} className={cn('h-1.5 w-3', g.win === null ? 'bg-hextech-border-dim' : g.win ? 'bg-[#77B7FE]' : 'bg-[#FE9790]')} />)}
                  </span>
                </span>
              </button>
            ))}
          </aside>
          <div className="min-h-0 min-w-0">
            {selected && (
              <DraftViewer key={selected.key} series={selected} usName={opened ? opened.file.series.us_name : groupName} lang={lang}
                imported={opened ? { name: opened.name } : null} canSave={canEdit} onSave={() => setSaveOpen(true)} onCloseFile={() => setOpened(null)}
                fearless={opened ? opened.file.series.fearless : null} />
            )}
          </div>
        </div>
      )}
      {opened && (
        <SaveImportDialog open={saveOpen} onOpenChange={setSaveOpen} file={opened.file} groupId={groupId} groupName={groupName} existing={entries}
          onDone={(msg) => { setSaveOpen(false); setOpened(null); toast({ title: msg }); onImported() }}
          onError={(err) => toast({ title: t('draftJournal.save.failed'), description: analystErrorText(err, t), variant: 'destructive' })} />
      )}
    </div>
  )
}

/** « Enregistrer dans le journal »: the group (named), which team is ours, which games, the notes, then ONE insert. */
function SaveImportDialog({ open, onOpenChange, file, groupId, groupName, existing, onDone, onError }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  file: DraftFile
  groupId: string
  groupName: string
  existing: DraftLogEntry[]
  onDone: (message: string) => void
  onError: (err: unknown) => void
}) {
  const { t } = useTranslation()
  const [ours, setOurs] = useState<'us' | 'them'>('us')
  const [importNotes, setImportNotes] = useState(false)
  const [busy, setBusy] = useState(false)
  const [ticked, setTicked] = useState<Record<number, boolean>>({})
  const oriented = useMemo(() => (ours === 'us' ? file : swapPerspective(file)), [ours, file])
  const { rows, refused } = useMemo(() => toJournalRows(oriented, { importNotes, now: new Date() }), [oriented, importNotes])
  const plan: ImportStatus[] = useMemo(() => planImport(rows, existing), [rows, existing])
  const hasNotes = file.games.some((g) => g.notes)
  // a game is written when its box is ticked: new games start ticked, a game that only looks known starts unticked, a known one cannot be
  const isOn = (n: number, st: ImportStatus) => (st === 'new' || st === 'looksKnown') && (ticked[n] ?? st === 'new')
  const chosen = rows.map((r, i) => ({ r, status: plan[i] })).filter(({ r, status }) => isOn(r.gameNumber, status))

  const save = async () => {
    setBusy(true)
    try {
      // the same schema runs again on the data in memory just before the write (rule 8): rows come only from toJournalRows
      const r = await window.api.draftLogImport(groupId, chosen.map((c) => c.r))
      onDone(t('draftJournal.save.done', { added: r.added, skipped: rows.length - chosen.length + refused.length }))
    } catch (err) {
      const m = err instanceof Error ? err.message : ''
      onError(m.startsWith('IMPORT_') ? new Error(t(`draftJournal.save.errors.${m}`)) : err)
    } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('draftJournal.save.title')}</DialogTitle>
          <DialogDescription>{t('draftJournal.save.target', { group: groupName, count: file.games.length })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <fieldset className="space-y-1">
            <legend className="text-xs font-semibold text-hextech-text-bright">{t('draftJournal.save.whoIsUs')}</legend>
            {(['us', 'them'] as const).map((k) => (
              <label key={k} className="flex items-center gap-2 text-xs text-hextech-text">
                <input type="radio" name="dj-us" checked={ours === k} onChange={() => setOurs(k)} />{k === 'us' ? file.series.us_name : file.series.opponent_name}
              </label>
            ))}
          </fieldset>
          <ul className="space-y-1" aria-label={t('draftJournal.save.games')}>
            {rows.map((r, i) => {
              const st = plan[i]
              const off = st === 'matchKnown' || st === 'fileKnown'
              const checked = isOn(r.gameNumber, st)
              return (
                <li key={r.gameNumber} className="flex items-center gap-2 rounded border border-hextech-border-dim px-2 py-1 text-xs">
                  <input type="checkbox" disabled={off} checked={checked} aria-label={`G${r.gameNumber}`}
                    onChange={(e) => setTicked((u) => ({ ...u, [r.gameNumber]: e.target.checked }))} />
                  <b className="text-hextech-text-bright">G{r.gameNumber}</b>
                  <span className="text-hextech-text-dim">{r.playedAt.slice(0, 10)}</span>
                  <span className={cn('ml-auto', st === 'new' ? 'text-hextech-text-dim' : 'text-hextech-gold')}>{t(`draftJournal.save.status.${st}`)}</span>
                </li>
              )
            })}
            {refused.map((n) => <li key={`r${n}`} className="rounded border border-hextech-red/40 px-2 py-1 text-xs text-hextech-red">G{n} · {t('draftJournal.save.badDate')}</li>)}
          </ul>
          <label className={cn('flex items-center gap-2 text-xs text-hextech-text', !hasNotes && 'opacity-50')}>
            <input type="checkbox" disabled={!hasNotes} checked={importNotes} onChange={(e) => setImportNotes(e.target.checked)} />{t('draftJournal.save.importNotes')}
          </label>
          <p className="text-[11px] text-hextech-text-dim">{t('draftJournal.save.help')}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>{t('common.cancel')}</Button>
          <Button size="sm" disabled={busy || chosen.length === 0} onClick={() => { void save() }}>{t('draftJournal.save.confirm', { count: chosen.length })}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
