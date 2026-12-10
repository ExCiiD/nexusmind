import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChampName } from '@/components/ChampName'
import { cn } from '@/lib/utils'
import { soloqSummary } from '@/lib/trialSoloqCore'
import { tryoutsErrorKey } from '@/lib/tryoutsView'
import type { SoloqGameRow, SoloqGamesResult, TrialCandidate } from '@/lib/trials'
import { nf } from '@/lib/format'
import { useCancellableLoad } from '@/hooks/useCancellableLoad'
import { CancelLoadButton } from '@/components/ui/cancel-load-button'

const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** « SoloQ » tab of a trial file (tryouts-1b): 12 games per page, « Chercher plus de parties », summary over every row shown. */
export function SoloqTab({ candidate, locale, canResolve, onResolved }: {
  candidate: TrialCandidate
  locale: string
  /** Staff can relaunch the lookup of a guest's account. */
  canResolve: boolean
  onResolved: () => void
}) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<SoloqGameRow[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [meta, setMeta] = useState<Pick<SoloqGamesResult, 'unreadable' | 'fetchedAt'> | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'more' | 'error'>('loading')
  const [error, setError] = useState<{ key: string; noAccount: boolean } | null>(null)
  const body = useRef<HTMLTableSectionElement>(null)
  const focusFrom = useRef<number | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  // 10/12 « chargement infini »: cancellable, given up after a stall (useCancellableLoad).
  const fetcher = useCancellableLoad()
  const fetchRun = fetcher.run
  const load = useCallback(async (offset: number, refresh = false) => {
    setState(offset === 0 ? 'loading' : 'more'); setError(null)
    try {
      const r = await fetchRun(() => window.api.trialsSoloqGames(candidate.id, { offset, refresh }))
      if (!alive.current) return
      if (r === undefined) { setState('ready'); return }
      setRows((cur) => (offset === 0 ? r.games : [...cur, ...r.games]))
      setNext(r.hasMore ? r.nextOffset : null)
      setMeta({ unreadable: r.unreadable, fetchedAt: r.fetchedAt })
      setState('ready')
    } catch (err) {
      if (!alive.current) return
      setError({ key: tryoutsErrorKey(err), noAccount: /NO_RIOT_ACCOUNT/.test((err as Error)?.message ?? '') })
      setState('error')
    }
  }, [candidate.id, fetchRun])
  useEffect(() => { setRows([]); setNext(null); void load(0) }, [load])
  // After « Chercher plus », the keyboard lands on the first new row instead of falling back to the page.
  useEffect(() => { if (focusFrom.current != null && state === 'ready') { body.current?.rows[focusFrom.current]?.focus(); focusFrom.current = null } }, [rows.length, state])

  const relaunch = async () => {
    if (!candidate.guestId) return
    setState('loading')
    try { await window.api.guestResolve(candidate.guestId); onResolved() } catch { /* the reload below shows the state */ }
    void load(0)
  }
  const summary = soloqSummary(rows)
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  const ago = meta ? Math.max(0, Math.round((Date.now() - Date.parse(meta.fetchedAt)) / 60000)) : 0

  if (state === 'loading') {
    return <div className="space-y-2" aria-busy aria-label={t('tryouts.soloq.loading')}>{Array.from({ length: 6 }, (_, i) => <div key={i} className="h-6 animate-pulse rounded bg-raised/60" />)}</div>
  }
  if (state === 'error' && rows.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule bg-surface/40 p-4" role="alert">
        <div>
          <p className="text-sm text-ink-hi">{error?.noAccount ? t('tryouts.soloq.noAccount') : t(error?.key ?? 'tryouts.errors.generic')}</p>
          {error?.noAccount && <p className="mt-1 text-xs text-ink-low">{t('tryouts.soloq.noAccountHint')}</p>}
        </div>
        {(error?.noAccount ? canResolve && !!candidate.guestId : true) && (
          <Button variant="outline" size="sm" onClick={() => { void (error?.noAccount ? relaunch() : load(0)) }}>{t('tryouts.relaunch')}</Button>
        )}
      </div>
    )
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-rule bg-surface/40 p-4">
        <p className="text-sm text-ink-hi">{t('tryouts.soloq.noneTitle')}</p>
        <p className="mt-1 text-xs text-ink-low">{t('tryouts.soloq.noneHint')}</p>
      </div>
    )
  }
  const roles = new Map<string, number>()
  for (const r of rows) if (r.role && !r.remake) roles.set(r.role, (roles.get(r.role) ?? 0) + 1)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-display text-2xl font-bold text-ink-hi tabular-nums">{t('tryouts.record', { wins: summary.wins, losses: summary.games - summary.wins })}</span>
        <span className="text-xs text-ink">
          {summary.winRate != null && `${Math.round(summary.winRate * 100)} %`}
          {roles.size > 0 && ` · ${[...roles].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r, n]) => `${t(`tryouts.roles.${r}`)} ${n}`).join(', ')}`}
          {summary.kda != null && ` · ${t('tryouts.soloq.avgKda', { kda: summary.kda })}`}
          {summary.csPerMin != null && ` · ${t('tryouts.soloq.avgCs', { cs: summary.csPerMin })}`}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full max-w-3xl text-xs">
          <caption className="sr-only">{t('tryouts.soloq.caption')}</caption>
          <thead><tr className="text-left text-ink-low">
            <th className="w-8" /><th className="py-1 font-normal">{t('tryouts.soloq.date')}</th><th className="font-normal">{t('tryouts.soloq.champion')}</th><th className="font-normal">{t('tryouts.soloq.role')}</th>
            <th className="font-normal">K/D/A</th><th className="font-normal">CS/min</th><th className="font-normal">{t('tryouts.soloq.duration')}</th>
          </tr></thead>
          <tbody ref={body}>
            {rows.map((r) => (
              <tr key={r.matchId} tabIndex={-1} className={cn('border-t border-rule/50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-link', r.remake && 'opacity-60')}>
                <td className="py-1.5"><span className={cn('flex h-5 w-5 items-center justify-center rounded border tabular-nums text-[10px] font-bold', r.remake ? 'border-rule text-ink-low' : r.win ? 'border-win/60 text-win' : 'border-fatale/60 text-fatale')}>{r.remake ? '—' : r.win ? t('teamSessions.winShort') : t('teamSessions.lossShort')}</span></td>
                <td className="text-ink">{day(r.playedAt)}</td>
                <td className="font-semibold text-ink-hi"><ChampName id={r.champion} /></td>
                <td className="text-ink">{r.role ? t(`tryouts.roles.${r.role}`) : '—'}</td>
                <td className="font-semibold text-ink-hi tabular-nums">{r.kills}/{r.deaths}/{r.assists}</td>
                <td className="tabular-nums text-ink">{nf(r.csPerMin, 1)}</td>
                <td className="tabular-nums text-ink">{fmtDuration(r.durationSec)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {meta && meta.unreadable > 0 && <p className="text-xs text-brand">{t('tryouts.soloq.unreadable', { count: meta.unreadable })}</p>}
      {state === 'error' && <p role="alert" className="text-xs text-fatale">{t(error?.key ?? 'tryouts.errors.generic')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {next != null ? (
          <Button variant="outline" size="sm" aria-disabled={state === 'more'} onClick={() => { if (state === 'more') return; focusFrom.current = rows.length; void load(next) }}>
            {state === 'more' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{state === 'more' ? t('tryouts.soloq.searching') : t('tryouts.soloq.more')}
          </Button>
        ) : <span className="text-xs text-ink-low">{t('tryouts.soloq.nothingMore')}</span>}
        <span className="flex items-center gap-2 text-xs text-ink-low">
          {t('tryouts.soloq.shown', { count: rows.length })}{meta && ` · ${t('tryouts.soloq.updated', { minutes: ago })}`}
          <Button variant="ghost" size="sm" className="h-6 px-1.5" aria-label={t('tryouts.soloq.refresh')} title={t('tryouts.soloq.refresh')} onClick={() => { setRows([]); setNext(null); void load(0, true) }}><RefreshCw className="h-3.5 w-3.5" /></Button>
          <CancelLoadButton compact busy={fetcher.busy} onCancel={fetcher.cancel} />
        </span>
      </div>
    </div>
  )
}
