/**
 * Lot 21 « Replays extérieurs »: shared pieces — the page header, the panel, « ▶ Replay » (externalWatch: the original
 * file when it is still identical, else the file dialog; the reason in a toast when it cannot start) and the API access.
 */
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/useToast'
import type { ExternalRoflApi } from '@/lib/externalRofl'
import type { ReplayWatchCode } from '@/lib/ipc'

export const extApi = (): ExternalRoflApi => (typeof window !== 'undefined' ? (window.api as unknown as ExternalRoflApi) : {})
/** Desktop only: the web build has none of these (its menu has no entry). */
export const hasExternal = () => typeof extApi().externalList === 'function'

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-10 shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
      <h1 className="t-section shrink-0 uppercase md:t-page">{title}</h1>
      {subtitle && <p className="hidden min-w-0 flex-1 truncate text-sm text-ink-low min-[1200px]:block" title={subtitle}>{subtitle}</p>}
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Panel({ title, meta, action, className, bodyClassName, children, testId }: {
  title: ReactNode; meta?: ReactNode; action?: ReactNode; className?: string; bodyClassName?: string; children: ReactNode; testId?: string
}) {
  return (
    <section data-testid={testId} className={cn('flex min-h-0 min-w-0 flex-col rounded-lg border border-rule bg-surface px-3.5 py-3', className)}>
      <header className="flex min-h-7 min-w-0 shrink-0 items-center gap-x-2">
        <h2 className="shrink-0 font-condensed text-[15px] font-bold uppercase leading-5 text-ink-hi">{title}</h2>
        {meta && <span className="min-w-0 truncate text-[12px] text-ink-low" title={typeof meta === 'string' ? meta : undefined}>{meta}</span>}
        {action && <div className="ml-auto flex shrink-0 items-center gap-1.5">{action}</div>}
      </header>
      <div className={cn('mt-2 flex min-h-0 flex-1 flex-col', bodyClassName)}>{children}</div>
    </section>
  )
}

/** « ▶ Lancer le replay » / « ▶ Replay ». */
/** `short`: « ▶ Replay », the icon alone under 1200 px (the sheet's score pills). */
export function ReplayButton({ gameId, short, className }: { gameId: string; short?: boolean; className?: string }) {
  // Shown when the preload exposes the launch (src/lib/featureFlags.ts: shipped, or ASCEND_FEATURES on this PC).
  if (typeof extApi().externalWatch !== 'function') return null
  return <ReplayButtonOn gameId={gameId} short={short} className={className} />
}

function ReplayButtonOn({ gameId, short, className }: { gameId: string; short?: boolean; className?: string }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    const watch = extApi().externalWatch
    if (!watch) return
    setBusy(true)
    try {
      const code: ReplayWatchCode = await watch(gameId)
      if (code !== 'ok' && code !== 'canceled' && code !== 'pick') {
        toast({ title: t('team.collective.imports.replay.failed'), description: t(`team.collective.imports.replay.why.${code}`), variant: 'destructive' })
      }
    } catch {
      toast({ title: t('team.collective.imports.replay.failed'), description: t('team.collective.imports.replay.why.failed'), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  return (
    <button type="button" onClick={() => { void run() }} disabled={busy} title={t('external.replayHint')} aria-label={short ? t('external.launchReplay') : undefined}
      className={cn('inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-brand/70 px-2 text-[12px] font-semibold text-brand hover:bg-brand/10 disabled:opacity-60', className)}>
      {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : <Play className="h-3 w-3 fill-current" aria-hidden />}{short ? <span className="hidden min-[1200px]:inline">{t('external.replay')}</span> : t('external.launchReplay')}
    </button>
  )
}

/** V / D of a game, from the followed team's side. */
export function ResultChip({ win }: { win: boolean | null }) {
  const { t } = useTranslation()
  return (
    <span className={cn('flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded text-[10px] font-bold',
      win === true ? 'bg-win/20 text-win' : win === false ? 'bg-fatale/20 text-fatale' : 'bg-raised text-ink-low')}>
      {win === true ? t('teamSessions.winShort') : win === false ? t('teamSessions.lossShort') : '?'}
    </span>
  )
}

export const sideTone = (side: 100 | 200 | null) => (side === 100 ? 'text-side' : side === 200 ? 'text-fatale' : 'text-ink-low')

export function useShortDate() {
  const { i18n } = useTranslation()
  return (iso: string | number) => new Date(iso).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit' })
}
