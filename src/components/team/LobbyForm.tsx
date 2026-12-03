import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { LobbyForm, LobbyPlayerForm, Result } from '@/lib/lobbyFormCore'
import { championLabel } from '@/lib/statsInsights'
import { cn } from '@/lib/utils'

/** The group's team form (docs/contracts/refonte-v2-data.md § 6), null while loading or when it can't be read. */
export function useLobbyForm(groupId: string | null | undefined): LobbyForm | null {
  const [form, setForm] = useState<LobbyForm | null>(null)
  useEffect(() => {
    setForm(null)
    const get = window.api.lobbyFormGet
    if (!groupId || typeof get !== 'function') return
    let alive = true
    get(groupId).then((f) => { if (alive) setForm(f) }).catch(() => { if (alive) setForm(null) })
    return () => { alive = false }
  }, [groupId])
  return form
}

/**
 * 03/12/2026 (Chief, Njörd's empty card): a member whose Riot ID the server has not verified has no champions, form or
 * KDA (the Lobby follows verified puuids only). Their card says why instead of staying empty; on my own card,
 * « Vérifier » asks the server to check now.
 */
export function LobbyCardUnverified({ status, name, mine, onVerified }: {
  status: 'not_found' | 'conflict' | null | undefined
  name: string
  mine: boolean
  onVerified?: () => void
}) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const verify = window.api.collabVerifyMyPuuid
  const text = status === 'not_found' ? t('teamV2.form.notFound') : status === 'conflict' ? t('teamV2.form.conflict')
    : mine ? t('teamV2.form.unverified') : t('teamV2.form.unverifiedOther', { name })
  const run = async () => {
    if (!verify) return
    setBusy(true)
    setFailed(false)
    const res = await verify().catch(() => null)
    setBusy(false)
    if (!res) setFailed(true)
    else onVerified?.()
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5 px-0.5 text-xs text-ink-low" data-testid="lobby-card-unverified">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
      <span>{failed ? t('teamV2.form.verifyFailed') : text}</span>
      {mine && verify && status !== 'conflict' && (
        <button type="button" disabled={busy} onClick={() => { void run() }} className="inline-flex items-center gap-1 font-medium text-brand underline-offset-2 hover:underline disabled:opacity-60">
          {busy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
          {t(busy ? 'teamV2.form.verifying' : 'teamV2.form.verify')}
        </button>
      )}
    </p>
  )
}

/** Results as small boxed letters, newest first: V / D in French, W / L in English; the word for screen readers. */
export function ResultPills({ results, className }: { results: Result[]; className?: string }) {
  const { t } = useTranslation()
  return (
    <span role="img" className={cn('inline-flex gap-1', className)} aria-label={results.map((r) => t(r === 'W' ? 'teamV2.form.win' : 'teamV2.form.loss')).join(', ')}>
      {results.map((r, i) => (
        <span key={i} aria-hidden className={cn('flex h-4 w-4 items-center justify-center rounded-[3px] border text-[10px] font-bold leading-none',
          r === 'W' ? 'border-win/60 text-win' : 'border-fatale/60 text-fatale')}>
          {t(r === 'W' ? 'teamV2.form.w' : 'teamV2.form.l')}
        </span>
      ))}
    </span>
  )
}

/**
 * Under a starter's card in the Lobby (refonte v2, v2/27-lobby-desktop.png): their two most played champions in the
 * team's games, the last 5 results and the KDA. Nothing for a player without a team game yet.
 */
export function LobbyCardFooter({ player }: { player: LobbyPlayerForm }) {
  const { t, i18n } = useTranslation()
  if (player.games === 0) return null
  return (
    <div className="space-y-1.5 px-0.5" data-testid="lobby-card-footer">
      <p className="truncate text-[13px] text-ink-hi">{player.champions.slice(0, 2).map((c) => championLabel(c.champion)).join(' · ') || '—'}</p>
      <div className="flex items-center justify-between gap-2">
        <ResultPills results={player.lastResults.slice(0, 5)} />
        {player.kda != null && (
          <span className="text-xs font-medium tabular-nums text-ink-low">KDA {player.kda.toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>
        )}
      </div>
      <span className="sr-only">{t('teamV2.form.games', { count: player.games })}</span>
    </div>
  )
}
