import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FileUp, HelpCircle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { useToast } from '@/hooks/useToast'
import { invalidateCached } from '@/lib/queryCache'
import { isRiotNotFound } from '@/lib/roflImportView'

const QUEUES = ['soloq', 'flex', 'normal', 'aram', 'custom'] as const
type Queue = typeof QUEUES[number]

/**
 * 30/11/2026 (DECISIONS): a game Riot did not return (still `live_…` after the post-game lookup) can be imported from
 * its .rofl replay. The replay has no queue, so the player picks it. « ? » explains the ReplayBook CSV route, as a
 * fallback only. Desktop only (window.api.importRofl).
 */
export function RoflImportCard({ game, onImported }: { game: { id: string; matchId: string; gameEndAt: string | Date }; onImported?: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [queue, setQueue] = useState<Queue>('soloq')
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  if (!window.api.importRofl || !isRiotNotFound(game)) return null

  const run = async (kind: 'rofl' | 'csv' = 'rofl') => {
    const importer = kind === 'csv' ? window.api.importReplaybookCsv : window.api.importRofl
    if (!importer) return
    setBusy(true)
    try {
      const r = await importer(game.id, queue)
      if (r.ok) {
        invalidateCached('games:')
        toast({ title: t('rofl.done.title'), description: t(r.source === 'rofl' ? 'rofl.done.partial' : 'rofl.done.riot'), variant: 'gold' })
        onImported?.()
      } else if (r.reason !== 'canceled') {
        const key = r.reason === 'parse:too-large' ? (kind === 'csv' ? 'tooLargeCsv' : 'tooLarge')
          : r.reason.startsWith('parse:') ? (kind === 'csv' ? 'parseCsv' : 'parse')
          : r.reason === 'renamed' && kind === 'csv' ? 'renamedCsv' : r.reason
        toast({ title: t('rofl.error.title'), description: t(`rofl.error.${key}`, { defaultValue: t('rofl.error.parse') }), variant: 'destructive' })
      }
    } catch {
      toast({ title: t('rofl.error.title'), description: t('rofl.error.parse'), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-md border border-rule bg-ground px-4 py-3 text-[13px] text-ink-hi" data-testid="rofl-import">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('rofl.title')}</p>
          <p className="mt-0.5 text-ink-low">{t('rofl.body')}</p>
        </div>
        <button
          type="button"
          onClick={() => setHelp((h) => !h)}
          aria-expanded={help}
          aria-label={t('rofl.help.toggle')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-low hover:bg-raised hover:text-ink-hi"
        >
          <HelpCircle className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-ink-low">{t('rofl.queue')}</span>
        {QUEUES.map((q) => (
          <Chip key={q} active={queue === q} onClick={() => setQueue(q)} aria-pressed={queue === q}>{t(`rofl.queues.${q}`)}</Chip>
        ))}
        <Button size="sm" className="ml-auto" onClick={() => run('rofl')} disabled={busy} data-testid="rofl-import-button">
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" aria-hidden /> : <FileUp className="mr-1.5 h-3.5 w-3.5" aria-hidden />}
          {t('rofl.button')}
        </Button>
      </div>
      {help && (
        <div className="mt-3 space-y-1.5 border-t border-rule pt-3 text-ink" role="note">
          <p>{t('rofl.help.what')}</p>
          <p>{t('rofl.help.limits')}</p>
          <p className="font-semibold text-ink-hi">{t('rofl.help.csvTitle')}</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>{t('rofl.help.csv1')}</li>
            <li>{t('rofl.help.csv2')}</li>
            <li>{t('rofl.help.csv3')}</li>
          </ol>
          {window.api.importReplaybookCsv && (
            <Button size="sm" variant="outline" onClick={() => run('csv')} disabled={busy} data-testid="rofl-import-csv">
              <FileUp className="mr-1.5 h-3.5 w-3.5" aria-hidden />
              {t('rofl.help.csvButton')}
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
