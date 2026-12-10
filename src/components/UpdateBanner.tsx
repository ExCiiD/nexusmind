import { useEffect, useState } from 'react'
import { Download, RefreshCw, AlertTriangle, X, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslation } from 'react-i18next'
import { watchFocusedEdits } from '@/lib/unsavedEdits'
import { DockPortal } from '@/components/Layout/NoticeDock'

type UpdateState = 'idle' | 'available' | 'downloading' | 'downloaded' | 'error' | 'updated' | 'restart-offered'

/** How long « Ascend est à jour » stays (it is never a prompt). */
const UPDATED_VISIBLE_MS = 20_000

export function UpdateBanner() {
  const { t } = useTranslation()
  const [state, setState] = useState<UpdateState>('idle')
  const [progress, setProgress] = useState(0)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [dismissed, setDismissed] = useState(false)
  const [updatedVersion, setUpdatedVersion] = useState<string | null>(null)

  // 02/12/2026: after a silent update, a short « Ascend est à jour (vX) » with « Voir les nouveautés »; and the text
  // the user is typing keeps the next silent update waiting (src/lib/unsavedEdits.ts).
  useEffect(() => watchFocusedEdits(), [])
  useEffect(() => {
    let alive = true
    let hide: ReturnType<typeof setTimeout> | undefined
    void window.api.getJustUpdated?.().then((r) => {
      if (!alive || !r?.version) return
      setUpdatedVersion(r.version)
      setState((s) => (s === 'idle' ? 'updated' : s))
      hide = setTimeout(() => setState((s) => (s === 'updated' ? 'idle' : s)), UPDATED_VISIBLE_MS)
    }).catch(() => {})
    return () => { alive = false; if (hide) clearTimeout(hide) }
  }, [])

  useEffect(() => {
    if (!window.api.onUpdateAvailable || !window.api.onUpdateDownloaded) return

    const onAvailable = () => {
      setDismissed(false)
      setState('downloading')
    }
    const onProgress = (percent: number) => {
      setProgress(percent)
      setState('downloading')
    }
    const onDownloaded = () => {
      setDismissed(false)
      setState('downloaded')
    }
    const onError = (message: string) => {
      setErrorMessage(message)
      setState('error')
    }

    const offAvailable = window.api.onUpdateAvailable(onAvailable)
    const offProgress = window.api.onUpdateProgress?.(onProgress)
    const offDownloaded = window.api.onUpdateDownloaded(onDownloaded)
    const offError = window.api.onUpdateError?.(onError)
    // Cyber U2: blocked for a day: « Mise à jour prête — redémarre quand tu veux », shown again even if the ready
    // banner was closed, and closable in turn. Never forced.
    const offOffered = window.api.onUpdateRestartOffered?.(() => {
      setDismissed(false)
      setState('restart-offered')
    })
    return () => { offAvailable(); offProgress?.(); offDownloaded(); offError?.(); offOffered?.() }
  }, [])

  if (state === 'idle' || dismissed) return null

  if (state === 'updated' && updatedVersion) {
    return (
      <DockPortal side="end" role="status" fixedClassName="fixed bottom-4 right-4 z-toast" className="flex items-start gap-3 rounded-lg border border-hextech-green/40 bg-hextech-bg/95 backdrop-blur px-4 py-3 shadow-lg max-w-sm animate-in slide-in-from-bottom-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hextech-green/15">
          <CheckCircle2 className="h-4 w-4 text-hextech-green" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-hextech-text-bright">
            {t('update.updatedTitle', { version: updatedVersion, defaultValue: 'Ascend is up to date ({{version}})' })}
          </p>
          <button
            className="app-no-drag mt-1 text-xs text-hextech-gold hover:underline"
            onClick={() => { void window.api.openReleaseNotes?.(updatedVersion) }}
          >
            {t('update.whatsNew', "See what's new")}
          </button>
        </div>
        <button
          aria-label={t('common.close', 'Close')}
          className="app-no-drag shrink-0 rounded p-1 text-hextech-text-dim hover:text-hextech-text-bright hover:bg-hextech-elevated"
          onClick={() => setDismissed(true)}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </DockPortal>
    )
  }

  const isOffered = state === 'restart-offered'
  const isDownloaded = state === 'downloaded' || isOffered
  const isDownloading = state === 'downloading'
  const isError = state === 'error'

  const borderClass = isError ? 'border-red-500/50' : 'border-hextech-gold/40'
  const iconBgClass = isError
    ? 'bg-red-500/15'
    : isDownloaded
      ? 'bg-hextech-green/15'
      : 'bg-hextech-gold/10'

  return (
    <DockPortal side="end" fixedClassName="fixed bottom-4 right-4 z-toast" className={`flex items-start gap-3 rounded-lg border ${borderClass} bg-hextech-bg/95 backdrop-blur px-4 py-3 shadow-lg max-w-sm animate-in slide-in-from-bottom-2`}>
      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${iconBgClass}`}>
        {isError
          ? <AlertTriangle className="h-4 w-4 text-red-400" />
          : isDownloaded
            ? <RefreshCw className="h-4 w-4 text-hextech-green" />
            : <Download className="h-4 w-4 text-hextech-gold animate-bounce" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-hextech-text-bright">
          {isError
            ? t('update.errorTitle', 'Update failed')
            : isOffered
              ? t('update.offeredTitle', 'Update ready — restart whenever you like')
              : isDownloaded
                ? t('update.readyTitle')
                : t('update.availableTitle')}
        </p>
        {isDownloading ? (
          <div className="mt-1.5 space-y-1">
            <div className="h-1.5 w-full rounded-full bg-hextech-gold/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-hextech-gold transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-hextech-text-dim">{progress}%</p>
          </div>
        ) : isError ? (
          <p className="mt-1 text-xs text-hextech-text-dim break-words">
            {errorMessage || t('update.errorDesc', 'Could not download the update. Please try again later or download manually from GitHub.')}
          </p>
        ) : (
          <p className="text-xs text-hextech-text-dim">
            {isOffered
              ? t('update.offeredDesc', 'Something kept it from installing by itself. Save what you are doing, then restart.')
              : isDownloaded ? t('update.readyDesc') : t('update.availableDesc')}
          </p>
        )}
      </div>
      {isDownloaded && (
        <Button
          size="sm"
          className="h-7 text-xs shrink-0"
          onClick={() => window.api.installUpdate?.()}
        >
          {t('update.restart')}
        </Button>
      )}
      {(isError || isOffered) && (
        <button
          aria-label={isError ? 'Dismiss update error' : t('common.close', 'Close')}
          className="app-no-drag shrink-0 rounded p-1 text-hextech-text-dim hover:text-hextech-text-bright hover:bg-hextech-elevated"
          onClick={() => setDismissed(true)}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </DockPortal>
  )
}
