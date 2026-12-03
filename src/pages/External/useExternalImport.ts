/**
 * Lot 21: « Importer des replays » — step 1 (Fichiers) is the file dialog of externalImport; the series is created there,
 * then step 2 (ordre et équipe suivie) opens on it, with the files refused and their reason. Adding files to a series
 * goes through the same call with its id.
 */
import { useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useToast } from '@/hooks/useToast'
import { MAX_DROPPED_FILES, type ExternalImportResult } from '@/lib/externalRofl'
import { extApi } from './externalUi'

export type Skipped = ExternalImportResult['skipped']

export interface SetupState { skipped?: Skipped; fresh?: boolean }

export function useExternalImport() {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  /** A new series (seriesId null), or more files for one (the step 2 screen then reads it again: `onAdded`). */
  const start = async (seriesId: string | null = null, onAdded?: (r: ExternalImportResult) => void) => {
    const call = extApi().externalImport
    if (!call) return
    setBusy(true)
    try {
      const r = await call(seriesId, null)
      if ('canceled' in r) return
      if (!r.seriesId) {
        toast({ title: t('external.importNone'), description: r.skipped.map((s) => `${s.file} : ${t(`external.reason.${s.reason}`)}`).join(' · '), variant: 'destructive' })
        return
      }
      if (seriesId) onAdded?.(r)
      else navigate(`/external/import/${encodeURIComponent(r.seriesId)}`, { state: { skipped: r.skipped, fresh: true } satisfies SetupState })
    } catch {
      toast({ title: t('external.importFailed'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  /** Drag and drop from the explorer (externalImportPaths): the .rofl paths of the files dropped. */
  const drop = async (files: FileList | File[], seriesId: string | null = null, onAdded?: (r: ExternalImportResult) => void) => {
    const a = extApi()
    if (!a.externalImportPaths || !a.externalPathForFile) return
    const paths = [...files].map((f) => a.externalPathForFile!(f)).filter((p) => !!p && /\.rofl$/i.test(p)).slice(0, MAX_DROPPED_FILES)
    if (paths.length === 0) { toast({ title: t('external.drop.none'), variant: 'destructive' }); return }
    setBusy(true)
    try {
      const r = await a.externalImportPaths(seriesId, paths, null)
      if (!r.seriesId) {
        toast({ title: t('external.importNone'), description: r.skipped.map((s) => `${s.file} : ${t(`external.reason.${s.reason}`)}`).join(' · '), variant: 'destructive' })
        return
      }
      if (seriesId) onAdded?.(r)
      else navigate(`/external/import/${encodeURIComponent(r.seriesId)}`, { state: { skipped: r.skipped, fresh: true } satisfies SetupState })
    } catch {
      toast({ title: t('external.importFailed'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  return { busy, start, drop, canDrop: typeof extApi().externalImportPaths === 'function' && typeof extApi().externalPathForFile === 'function' }
}

/** A drop target for .rofl files: the props of the element, and whether files are over it. */
export function useRoflDropZone(onFiles: (files: FileList) => void, enabled: boolean) {
  const [over, setOver] = useState(false)
  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files')
  return {
    over,
    props: enabled ? {
      onDragOver: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; if (!over) setOver(true) },
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) },
      onDrop: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files) },
    } : {},
  }
}
