/**
 * Staff only (Cyber's recommendation on migration 20261203150000, docs/AUDIT_SECURITE.md 03/12): who wrote each game's
 * summary (timeline_summary_by) and what it was read from (minimap or timeline), with « Relire »: this PC reads the
 * game again and writes it with p_force (a player's minimap summary can be corrected). A popover on the collective
 * sheet's heading line (no page height). Hidden while the migration is not applied (the read returns null).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import type { NameOf } from '@/hooks/useCollab'
import type { TeamSummaryAuthor } from '@/lib/analyst'
import { cn } from '@/lib/utils'
import { useGameLabel } from './gameLabel'

type Api = {
  teamSummaryAuthors?: (sessionId: string) => Promise<TeamSummaryAuthor[] | null>
  teamSummaryReread?: (gameId: string) => Promise<{ ok: boolean; unavailable?: string }>
}
const api = () => window.api as unknown as Api

export function SummaryAuthors({ sessionId, games, nameOf, onReread }: {
  sessionId: string
  games: Array<{ gameId: string; index: number }>
  nameOf: NameOf
  /** After a re-read: reload the sheet's figures. */
  onReread: () => void
}) {
  const { t } = useTranslation()
  const gl = useGameLabel()
  const [rows, setRows] = useState<TeamSummaryAuthor[] | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [result, setResult] = useState<Record<string, 'ok' | 'failed'>>({})
  const box = useRef<HTMLDivElement>(null)

  const load = useCallback(() => {
    const read = api().teamSummaryAuthors
    if (!read) { setRows(null); return }
    read(sessionId).then(setRows, () => setRows(null))
  }, [sessionId])
  useEffect(load, [load])
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  if (!rows) return null
  const byGame = new Map(rows.map((r) => [r.gameId, r]))
  const list = games.map((g) => ({ ...g, a: byGame.get(g.gameId) })).filter((g) => g.a)
  if (list.length === 0) return null
  const reread = api().teamSummaryReread
  const fromMinimap = list.filter((g) => g.a!.source === 'minimap').length

  const run = async (gameId: string) => {
    if (!reread) return
    setBusy(gameId)
    const r = await reread(gameId).catch(() => ({ ok: false }))
    setResult((cur) => ({ ...cur, [gameId]: r.ok ? 'ok' : 'failed' }))
    setBusy(null)
    load()
    if (r.ok) onReread()
  }

  return (
    <div ref={box} className="relative inline-block">
      <button type="button" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)} title={t('teamCollective.authors.tip')}
        className="ml-2 inline-flex h-6 items-center rounded border border-hextech-border-dim px-2 font-mono text-[11px] text-hextech-text hover:text-ink-hi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
        {/* Under 1280 px the word alone (the heading line stays one line at 1024). */}
        <span className="xl:hidden">{t('teamCollective.authors.short')}</span><span className="max-xl:hidden">{t('teamCollective.authors.button', { count: fromMinimap })}</span>
      </button>
      {open && (
        <div role="dialog" aria-label={t('teamCollective.authors.title')} className="absolute right-0 top-full z-30 mt-1 w-[min(420px,80vw)] rounded-md border border-rule bg-surface p-3 text-left shadow-lg">
          <p className="mb-2 text-xs font-semibold text-ink-hi">{t('teamCollective.authors.title')}</p>
          <ul className="divide-y divide-rule/60">
            {list.map(({ gameId, index, a }) => (
              <li key={gameId} className="flex min-h-9 items-center gap-2 py-1 text-xs">
                <span className="w-8 shrink-0 font-mono text-hextech-gold">{gl.of(index)}</span>
                <span className="min-w-0 flex-1 truncate text-ink">
                  {a!.by ? t('teamCollective.authors.by', { name: nameOf(a!.by) }) : t('teamCollective.authors.unknown')}
                  {' · '}
                  <span className={cn(a!.source === 'minimap' ? 'text-hextech-gold' : 'text-ink-low')}>{t(`teamCollective.authors.source.${a!.source ?? 'none'}`)}</span>
                  {result[gameId] && <span className={cn('ml-1.5 before:content-["·_"]', result[gameId] === 'ok' ? 'text-hextech-green' : 'text-hextech-red')}>{t(`teamCollective.authors.${result[gameId]}`)}</span>}
                </span>
                {reread && (
                  <button type="button" disabled={busy !== null} onClick={() => { void run(gameId) }} title={t('teamCollective.authors.rereadTip')}
                    className="inline-flex h-6 shrink-0 items-center rounded border border-hextech-border-dim px-2 text-[11px] text-hextech-text enabled:hover:text-ink-hi disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link">
                    {busy === gameId && <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-hidden />}{t('teamCollective.authors.reread')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-ink-low">{t(reread ? 'teamCollective.authors.foot' : 'teamCollective.authors.footWeb')}</p>
        </div>
      )}
    </div>
  )
}
