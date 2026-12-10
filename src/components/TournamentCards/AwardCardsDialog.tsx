/**
 * The close's last step (07/12/2026): the tournament's managers see the computed MVP (best average MVP score with 60 %
 * of the team's games, the best KDA on a tie) and confirm it or pick another eligible player, or no MVP; then the cards
 * are given (the server draws the staff cards and checks the rest). Once a tournament.
 */
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Tournament } from '@/lib/tournaments'
import type { TournamentCardsProposal } from '@/lib/tournamentCardsData'
import { CARD_AWARDS_A_WEEK, buildAwardPayload, mvpEligible, mvpRanking } from '@/lib/tournamentCardsCore'
import { hasTournamentCardsApi, useTournamentCardsReady } from './TournamentCardsPanel'

/** The app's radio (audit 07/12: the native one drew the browser's blue): a ring, gold and filled when checked. */
const RADIO = 'h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-full border border-rule bg-transparent transition-colors checked:border-[5px] checked:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/60 disabled:cursor-not-allowed disabled:opacity-40'

type State = { kind: 'loading' } | { kind: 'notReady' } | { kind: 'error' } | { kind: 'ready'; p: TournamentCardsProposal }

type Props = { open: boolean; onOpenChange: (o: boolean) => void; tournament: Tournament; onAwarded?: () => void }

/** Nothing until the server has the cards (audit 07/12: before the migration, no button and no dialog). */
export function AwardCardsDialog(props: Props) {
  const ready = useTournamentCardsReady()
  return ready ? <AwardCardsDialogBody {...props} /> : null
}

function AwardCardsDialogBody({ open, onOpenChange, tournament, onAwarded }: Props) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [mvp, setMvp] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    if (!hasTournamentCardsApi()) { setState({ kind: 'notReady' }); return }
    let alive = true
    setState({ kind: 'loading' })
    window.api.tournamentCardsProposal(tournament.id)
      .then((p) => { if (!alive) return; setState(p ? { kind: 'ready', p } : { kind: 'notReady' }); setMvp(p?.autoMvpUserId ?? null) })
      .catch(() => { if (alive) setState({ kind: 'error' }) })
    return () => { alive = false }
  }, [open, tournament.id])

  const give = async () => {
    if (state.kind !== 'ready') return
    setBusy(true)
    try {
      const n = await window.api.tournamentCardsAward(tournament.id, buildAwardPayload(state.p.stats, mvp))
      toast({ title: t('tournamentCards.award.done', { count: n }), variant: 'gold' })
      onAwarded?.()
      onOpenChange(false)
    } catch (err) {
      const msg = (err as Error)?.message ?? ''
      const key = msg.includes('DUPLICATE') ? 'already' : msg.includes('LIMIT') ? 'weekLimit' : msg.includes('INVALID') ? 'noPlay' : 'failed'
      toast({ title: t(`tournamentCards.award.${key}`, { count: CARD_AWARDS_A_WEEK }), variant: 'destructive' })
    } finally { setBusy(false) }
  }

  const num = (v: number | null, d = 1) => (v === null ? '—' : v.toLocaleString(i18n.language, { maximumFractionDigits: d }))
  const rows = state.kind === 'ready'
    ? [...mvpRanking(state.p.stats), ...state.p.stats.filter((s) => !mvpEligible(s)).sort((a, b) => b.gamesPlayed - a.gamesPlayed)]
    : []
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[95vw] max-w-[640px] flex-col gap-3 p-5" data-testid="award-cards">
        <DialogTitle className="font-condensed text-2xl font-extrabold uppercase leading-none text-ink-hi">{t('tournamentCards.award.title')} · {tournament.name}</DialogTitle>
        <DialogDescription className="text-sm text-ink">{t('tournamentCards.award.lead')}</DialogDescription>
        {state.kind === 'loading' && <p className="text-sm text-ink-low">{t('tournamentCards.award.reading')}</p>}
        {state.kind === 'notReady' && <p className="text-sm text-ink-low">{t('tournamentCards.award.notReady')}</p>}
        {state.kind === 'error' && <p className="text-sm text-grave">{t('tournamentCards.award.readFailed')}</p>}
        {state.kind === 'ready' && state.p.awarded && <p className="text-sm text-ink">{t('tournamentCards.award.already')}</p>}
        {state.kind === 'ready' && !state.p.awarded && (
          <>
            {!state.p.autoMvpUserId && <p className="text-sm text-ink-low">{t('tournamentCards.award.noneEligible')}</p>}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-rule">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-raised text-[11px] uppercase tracking-wide text-ink-low">
                  <tr><th className="px-3 py-2 text-left font-semibold">{t('tournamentCards.award.player')}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t('tournamentCards.stat.avgScore')}</th>
                    <th className="px-2 py-2 text-right font-semibold">{t('tournamentCards.stat.mvpGames')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('tournamentCards.stat.kda')}</th></tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {rows.map((s) => {
                    const ok = mvpEligible(s)
                    const id = `mvp-${s.playerKey}`
                    return (
                      <tr key={s.playerKey} className={cn(!ok && 'text-ink-low', mvp === s.userId && 'bg-brand/10')}>
                        <td className="px-3 py-2">
                          <label htmlFor={id} className={cn('flex items-center gap-2', ok ? 'cursor-pointer' : 'cursor-not-allowed')}>
                            <input id={id} type="radio" name="mvp" disabled={!ok || busy} checked={mvp === s.userId} onChange={() => setMvp(s.userId)} className={RADIO} />
                            <span className={cn('truncate font-semibold', ok ? 'text-ink-hi' : '')}>{s.displayName ?? '—'}</span>
                            {s.userId === state.p.autoMvpUserId && <span className="shrink-0 rounded-full bg-brand px-1.5 text-[10px] font-bold text-hextech-black">{t('tournamentCards.award.computed')}</span>}
                            {!ok && <span className="shrink-0 text-[11px]">{s.avgScore === null ? t('tournamentCards.award.noScore') : t('tournamentCards.award.below')}</span>}
                          </label>
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums">{num(s.avgScore)}</td>
                        <td className="px-2 py-2 text-right tabular-nums">{s.gamesPlayed} / {s.gamesTotal}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{num(s.kda, 2)}</td>
                      </tr>
                    )
                  })}
                  <tr className={cn(mvp === null && 'bg-brand/10')}>
                    <td className="px-3 py-2" colSpan={4}>
                      <label htmlFor="mvp-none" className="flex cursor-pointer items-center gap-2">
                        <input id="mvp-none" type="radio" name="mvp" disabled={busy} checked={mvp === null} onChange={() => setMvp(null)} className={RADIO} />
                        <span className="font-semibold text-ink">{t('tournamentCards.award.noMvp')}</span>
                      </label>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-low">{t('tournamentCards.award.staffNote')} {t('tournamentCards.award.guestsNote')}</p>
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>{t('tournamentCards.award.cancel')}</Button>
          {state.kind === 'ready' && !state.p.awarded && (
            <Button size="sm" onClick={() => { void give() }} disabled={busy}>{t('tournamentCards.award.confirm')}</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
