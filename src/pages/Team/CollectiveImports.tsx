/**
 * Stats collectives, importing in the page (02/12: the « Imports scrim » / « Imports tournoi » tabs are gone).
 * - « Importer » in the filter bar: CSV or .rofl, several at once. The type comes from the filename as before (scrim /
 *   tournoi in the name, checked by the backend `importCustomGameCsv`); a file the name does not say waits under the
 *   bar for « scrim » or « tournoi ». A game already imported is skipped.
 * - « Parties importées »: a drawer listing the games of both types, newest first: the imported ones and the games
 *   captured by the team sessions (`autoCaptured`, an imported copy of the same game wins). Delete is for the staff
 *   (owner, coach, manager); deleting a captured game also removes it from its session, the dialog says so.
 * On a build without the import (the web), the button is hidden.
 * 03/12: « Lancer le replay » on a .rofl game (desktop only): League's replay player opens on it. Greyed with the reason
 * (client closed, in game, patching, older patch…); when the file is not in the client's replay folder, the player
 * picks it (electron/main/replayWatch.ts).
 */
import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { AlertTriangle, FolderOpen, Loader2, Play, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useToast } from '@/hooks/useToast'
import type { CustomGame, ReplayWatchCode, Team } from '@/lib/ipc'
import { fmtDate } from '@/lib/format'
import { isRoflFileName, roflSlices } from '@/lib/roflSlices'
import { cn } from '@/lib/utils'

type GameType = 'scrim' | 'tournament'

/** Where the page puts the import controls: the right end of its tab row (null = in the filter bar). */
export const ImportSlotContext = createContext<HTMLElement | null>(null)
const canImport = () => typeof window.api.importCustomGameCsv === 'function'
const canDelete = () => typeof window.api.deleteCustomGame === 'function'
const canWatch = () => typeof window.api.replayWatch === 'function' && typeof window.api.replayWatchStatus === 'function'

/** Imported games of both types, newest first; `reload` after an import or a delete. */
export function useImportedGames(teamId: string) {
  const [games, setGames] = useState<CustomGame[] | null>(null)
  const reload = useCallback(async () => {
    try {
      const [s, t] = await Promise.all([window.api.listCustomGames(teamId, 'scrim'), window.api.listCustomGames(teamId, 'tournament')])
      setGames([...s, ...t].sort((a, b) => (b.gameDate ?? b.importedAt).localeCompare(a.gameDate ?? a.importedAt)))
    } catch { setGames([]) }
  }, [teamId])
  useEffect(() => { void reload() }, [reload])
  return { games, reload }
}

/** The « Importer » button and its hidden file input; files the name does not type wait in `pending`. */
export function useImporter(team: Team, onImported: () => void) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [importing, setImporting] = useState(false)
  const [pending, setPending] = useState<File[]>([])
  const input = useRef<HTMLInputElement>(null)

  const importFiles = async (files: File[], forceType?: GameType) => {
    let imported = 0, skipped = 0
    const untyped: File[] = []
    const failed: string[] = []
    for (const file of files) {
      try {
        // A .rofl goes as two bounded slices (src/lib/roflSlices.ts), a CSV as its text.
        const content = isRoflFileName(file.name) ? { rofl: await roflSlices(file) } : { csvContent: await file.text() }
        const res = await window.api.importCustomGameCsv(team.id, { ...content, filename: file.name, ...(forceType ? { forceType } : {}) })
        if ('canceled' in res && res.canceled) continue
        if ('duplicate' in res) { skipped++; continue }
        // The filename says neither scrim nor tournoi: the user picks the type.
        if ('warning' in res) { untyped.push(file); continue }
        imported++
      } catch (err) {
        failed.push(`${file.name}: ${(err as Error).message}`)
      }
    }
    if (imported > 0) toast({ title: t('team.custom.batchImported', { n: imported }) })
    if (skipped > 0) toast({ title: t('team.custom.skippedDuplicates', { n: skipped }) })
    if (failed.length > 0) toast({ title: t('team.custom.someFailed', { n: failed.length }), description: failed.join('\n'), variant: 'destructive' })
    return { imported, untyped }
  }

  const run = async (files: File[], forceType?: GameType) => {
    if (files.length === 0) return
    setImporting(true)
    try {
      const r = await importFiles(files, forceType)
      setPending(forceType ? [] : r.untyped)
      if (r.imported > 0) onImported()
    } finally {
      setImporting(false)
      if (input.current) input.current.value = ''
    }
  }

  const button = canImport() ? (
    <>
      <Button size="sm" variant="outline" onClick={() => input.current?.click()} disabled={importing} title={t('team.collective.imports.hint')}>
        {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin xl:mr-1.5" /> : <Upload className="h-3.5 w-3.5 xl:mr-1.5" />}
        <span className="sr-only xl:not-sr-only">{t('team.collective.imports.button')}</span>
      </Button>
      <input ref={input} type="file" accept=".csv,text/csv,.rofl" multiple className="hidden"
        onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length) void run(files) }} />
    </>
  ) : null

  const banner = pending.length > 0 ? (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-rule-strong bg-surface px-3 py-2 text-xs" data-import-pending>
      <AlertTriangle className="h-4 w-4 shrink-0 text-grave" aria-hidden />
      <span className="min-w-0 flex-1 text-ink">
        <b className="text-ink-hi">{t('team.collective.imports.untyped', { count: pending.length })}</b>{' '}
        <span className="text-ink-low">{pending.map((f) => f.name).join(', ')}</span>
      </span>
      <Button size="sm" variant="outline" disabled={importing} onClick={() => { void run(pending, 'scrim') }}>{t('team.collective.imports.asScrim', { count: pending.length })}</Button>
      <Button size="sm" variant="outline" disabled={importing} onClick={() => { void run(pending, 'tournament') }}>{t('team.collective.imports.asTournament', { count: pending.length })}</Button>
      <Button size="sm" variant="ghost" disabled={importing} onClick={() => setPending([])}>{t('common.cancel')}</Button>
    </div>
  ) : null

  return { button, banner }
}

/** « Parties importées (n) » in the filter bar, opening the drawer. */
export function ImportedGamesButton({ count, onOpen }: { count: number | null; onOpen: () => void }) {
  const { t } = useTranslation()
  return (
    <button type="button" onClick={onOpen} className="flex items-center gap-1.5 rounded-md border border-rule px-2 py-1 text-xs text-ink hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" data-imported-open>
      <FolderOpen className="h-3.5 w-3.5" aria-hidden />
      {/* Under 1280 px the tab row holds 4 tabs: the count alone (the full label in the tooltip). */}
      <span className="hidden xl:inline">{t('team.collective.imports.list', { count: count ?? 0 })}</span>
      <span className="xl:hidden" title={t('team.collective.imports.list', { count: count ?? 0 })}>{count ?? 0}<span className="sr-only"> · {t('team.collective.imports.list', { count: count ?? 0 })}</span></span>
    </button>
  )
}

/** The drawer: every imported game, its type, result, file, length and date; delete where the build allows it. */
export function ImportedGamesDrawer({ open, onOpenChange, games, onDeleted, staff }: { open: boolean; onOpenChange: (o: boolean) => void; games: CustomGame[] | null; onDeleted: () => void; /** Owner, coach or manager: may delete. */ staff: boolean }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const del = async (id: string) => {
    try { await window.api.deleteCustomGame(id); onDeleted() } catch (err) { toast({ title: t('team.custom.deleteFailed'), description: (err as Error).message, variant: 'destructive' }) }
  }
  const deletable = canDelete() && staff
  const confirmGame = games?.find((g) => g.id === confirmId) ?? null

  // « Lancer le replay »: what each .rofl game's button can do, read when the drawer opens and after a launch.
  const [watch, setWatch] = useState<Record<string, ReplayWatchCode>>({})
  const [launching, setLaunching] = useState<string | null>(null)
  const roflIds = (games ?? []).filter((g) => !g.autoCaptured && isRoflFileName(g.sourceFile ?? '')).map((g) => g.id)
  const roflKey = roflIds.join('|')
  const refreshWatch = useCallback(async () => {
    if (!canWatch() || !roflKey) { setWatch({}); return }
    try { setWatch(await window.api.replayWatchStatus!(roflKey.split('|'))) } catch { setWatch({}) }
  }, [roflKey])
  useEffect(() => { if (open) void refreshWatch() }, [open, refreshWatch])
  const launch = async (id: string) => {
    setLaunching(id)
    try {
      const code = await window.api.replayWatch!(id)
      if (code !== 'ok' && code !== 'canceled') toast({ title: t('team.collective.imports.replay.failed'), description: t(`team.collective.imports.replay.why.${code}`), variant: 'destructive' })
    } catch {
      toast({ title: t('team.collective.imports.replay.failed'), description: t('team.collective.imports.replay.why.failed'), variant: 'destructive' })
    } finally {
      setLaunching(null)
      void refreshWatch()
    }
  }
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[440px] flex-col border-l border-rule-strong bg-surface shadow-2xl focus:outline-none" data-imported-drawer>
          <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3">
            <DialogPrimitive.Title className="font-display text-base font-bold text-ink-hi">{t('team.collective.imports.title')}</DialogPrimitive.Title>
            <DialogPrimitive.Close className="rounded text-ink-low hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"><X className="h-4 w-4" /><span className="sr-only">{t('common.close')}</span></DialogPrimitive.Close>
          </div>
          <p className="border-b border-rule px-4 py-2 text-[11px] text-ink-low">{t('team.collective.imports.drawerHint')}{!deletable && <> {t('team.collective.imports.staffOnly')}</>}</p>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {games == null ? <p className="flex items-center gap-2 px-2 py-3 text-xs text-ink-low"><Loader2 className="h-3.5 w-3.5 animate-spin" />{t('common.loading')}</p>
              : games.length === 0 ? <p className="px-2 py-3 text-xs text-ink-low">{t('team.collective.imports.empty')}</p>
              : (
                <ul className="space-y-1">
                  {games.map((g) => (
                    <li key={g.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-raised">
                      <span className="w-14 shrink-0 rounded border border-rule px-1 text-center text-[10px] text-ink">{t(`team.collective.sources.${g.gameType}`)}</span>
                      <span className={cn('w-5 shrink-0 text-center font-bold', g.win === true ? 'text-win' : g.win === false ? 'text-grave' : 'text-ink-low')}>{g.win === true ? 'V' : g.win === false ? 'D' : '?'}</span>
                      <span className="min-w-0 flex-1 truncate text-ink-hi" title={g.sourceFile ?? g.id}>
                        {g.autoCaptured
                          ? <>{t('team.collective.imports.sessionGame')} <span className="ml-1 rounded bg-raised px-1 text-[10px] font-normal text-ink-low">{t('team.collective.imports.captured')}</span></>
                          : g.sourceFile ?? t('team.collective.imports.noFile')}
                      </span>
                      <span className="shrink-0 tabular-nums text-ink-low">{Math.round(g.durationSec / 60)} min</span>
                      <span className="shrink-0 text-ink-low">{fmtDate(g.gameDate ?? g.importedAt)}</span>
                      {watch[g.id] && (() => {
                        const code = watch[g.id]
                        const usable = code === 'ok' || code === 'pick'
                        const label = usable ? t(code === 'ok' ? 'team.collective.imports.replay.watch' : 'team.collective.imports.replay.pick') : t(`team.collective.imports.replay.why.${code}`)
                        return (
                          <button type="button" disabled={!usable || launching != null} onClick={() => void launch(g.id)}
                            className="shrink-0 text-ink-low hover:text-ink-hi disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                            title={label} aria-label={label} data-replay-watch={code}>
                            {launching === g.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                          </button>
                        )
                      })()}
                      {deletable && (
                        <button type="button" onClick={() => setConfirmId(g.id)} className="shrink-0 text-ink-low hover:text-grave focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" title={t('common.delete')} aria-label={t('common.delete')}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
      <ConfirmDialog open={confirmId != null} onOpenChange={(o) => { if (!o) setConfirmId(null) }}
        title={confirmGame?.autoCaptured ? t('team.collective.imports.confirmSession') : t('team.custom.confirmDelete')}
        description={confirmGame?.autoCaptured ? t('team.collective.imports.confirmSessionHint') : undefined}
        onConfirm={() => { if (confirmId) void del(confirmId) }} />
    </DialogPrimitive.Root>
  )
}
