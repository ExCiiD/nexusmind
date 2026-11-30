import { useTranslation } from 'react-i18next'
import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLatestRelease } from './useLatestRelease'

/** Download link to the newest Ascend for Windows installer. */
export function DownloadButton({ className, compact }: { className?: string; compact?: boolean }) {
  const { t } = useTranslation()
  const { url, version } = useLatestRelease()
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md bg-hextech-gold/90 px-3 py-2 text-sm font-medium text-hextech-black hover:bg-hextech-gold',
        className,
      )}
    >
      <Download className="h-4 w-4" />
      {compact ? t('web.download.short') : t('web.download.full')}
      {version && !compact && <span className="text-xs opacity-70">v{version}</span>}
    </a>
  )
}

/** The sign-in screen's secondary link (refonte v2 lot 3, web review S-3): « Pas encore l'app ? Télécharger pour Windows », no version number (A-26). */
export function DownloadLink() {
  const { t } = useTranslation()
  const { url } = useLatestRelease()
  return (
    <>
    {/* A phone (lot 6, v2/30): what the web app does there, and no download — the app is for the PC. */}
    <div className="space-y-3 text-sm md:hidden" data-testid="login-phone-hint">
      <p className="font-medium text-ink-hi">{t('webV2.login.phoneDoes')}</p>
      <p className="text-ink">{t('webV2.login.recordOnPc')}</p>
      <p className="text-brand">{t('webV2.login.openOnPc')}</p>
    </div>
    <p className="hidden flex-wrap items-baseline gap-x-3 text-sm text-ink md:flex">
      <span>{t('authV2.noAppYet')}</span>
      <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline-offset-4 hover:underline" data-testid="download-link">
        {t('authV2.downloadWindows')}
      </a>
    </p>
    </>
  )
}
