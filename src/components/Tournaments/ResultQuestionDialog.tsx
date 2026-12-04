import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import { maxGames, winsNeeded } from '@/lib/bracketCore'
import type { Tournament, TournamentBundle, TournamentMatch } from '@/lib/tournaments'
import { bracketConfig, branches, endLabel, poolRecord, stageLabel, teamById } from '@/lib/tournamentView'
import { formatTime } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { tournamentErrorKey } from './RegularTournamentDialog'
import { invalidateTournaments } from './useTournaments'

/** The scores a BO allows for a win (« 2–0 », « 2–1 »), ours first. */
export function winScores(bo: TournamentMatch['bo']): Array<[number, number]> {
  const need = winsNeeded(bo)
  const out: Array<[number, number]> = []
  for (let lost = 0; lost < need && need + lost <= maxGames(bo); lost++) out.push([need, lost])
  return out
}

/**
 * Lot 26 · « La game de tournoi a-t-elle été gagnée ? » (maquette 52-tournoi-8): asked to the session's responsible when
 * the result cannot be computed from the games (end of session, or 10:00 the next day after 23:00), to the referent
 * manager after 24 h. Oui / Non, the score optional, and what the answer changes in our path.
 */
export function ResultQuestionDialog({ open, onOpenChange, group, bundle, match, endedAt, teamName }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: Group
  bundle: TournamentBundle
  match: TournamentMatch | null
  /** When the session ended (the kicker). */
  endedAt: string | null
  teamName: string
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const [won, setWon] = useState<boolean | null>(null)
  const [score, setScore] = useState<[number, number] | null>(null)
  const [computed, setComputed] = useState(false)
  const [busy, setBusy] = useState(false)
  const tour: Tournament | null = match ? bundle.tournaments.find((x) => x.id === match.tournamentId) ?? null : null

  useEffect(() => {
    if (!open || !match) return
    setWon(null)
    setScore(null)
    setComputed(false)
    // « Recalculer »: the session's custom games may settle it after all.
    let alive = true
    window.api.tournamentComputeResult(match.id).then((r) => {
      if (!alive || (r.state !== 'win' && r.state !== 'loss')) return
      setWon(r.state === 'win')
      setScore(r.state === 'win' ? [r.wins, r.losses] : [r.wins, r.losses])
      setComputed(true)
    }).catch(() => {})
    return () => { alive = false }
  }, [open, match])
  if (!match || !tour) return null

  const cfg = bracketConfig(tour)
  const opp = teamById(bundle.teams, match.opponentTeamId)?.name ?? t('tournament.fields.opponentUnknown')
  const pool = match.stage?.phase === 'pool'
  const scores = winScores(match.bo).map(([a, b]) => (won === false ? [b, a] as [number, number] : [a, b] as [number, number]))
  const br = match.stage && !pool ? branches(tour, match.stage) : null
  const effect = (() => {
    if (won === null) return null
    if (pool) {
      const rec = poolRecord(bundle.matches.filter((m) => m.tournamentId === tour.id))
      const wins = rec.wins + (won ? 1 : 0), total = rec.total
      return t(won ? 'tournament.result.effectPoolWin' : 'tournament.result.effectPoolLoss', { team: teamName, wins: t('tournament.pool.wins', { count: wins }), total })
    }
    const n = won ? br?.win : br?.loss
    if (!n) return null
    return t(won ? 'tournament.result.effectWin' : 'tournament.result.effectLoss', { team: teamName, next: n.kind === 'match' ? stageLabel(cfg, n.stage, t) : endLabel(n, t) })
  })()
  const referent = group.members.find((m) => m.userId === group.referentManager)
  const day = endedAt ? new Date(endedAt) : null
  const kicker = [tour.name, stageLabel(cfg, match.stage, t), match.bo.toUpperCase()].join(' · ')
    + (day ? ` // ${day.toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })}, ${t('tournament.result.endedAt', { time: formatTime(day, clock) })}` : '')

  const answer = async () => {
    if (won === null) return
    setBusy(true)
    try {
      await window.api.tournamentSetResult(match.id, won ? 'win' : 'loss', score?.[0] ?? null, score?.[1] ?? null)
      invalidateTournaments(tour.groupId)
      toast({ title: t('tournament.result.saved'), variant: 'gold' })
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[600px] overflow-y-auto p-5" data-testid="result-question">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">{kicker}</DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t('tournament.result.title')}</DialogTitle>
        </div>
        <p className="text-sm text-hextech-text-bright">{computed ? t('tournament.result.computed') : t('tournament.result.unknown')}</p>
        <div className="grid grid-cols-2 gap-2">
          {([true, false] as const).map((w) => (
            <button key={String(w)} type="button" onClick={() => { setWon(w); setScore(null) }} aria-pressed={won === w}
              className={cn('rounded-lg border p-3 text-left', won === w ? (w ? 'border-hextech-green bg-hextech-green/10' : 'border-hextech-red bg-hextech-red/10') : 'border-hextech-border-dim hover:border-hextech-border')}>
              <p className={cn('text-lg font-semibold', won === w && w ? 'text-hextech-green' : 'text-hextech-text-bright')}>{t(w ? 'tournament.result.yes' : 'tournament.result.no')}</p>
              <p className="text-xs text-hextech-text-dim">{t('tournament.result.against', { name: opp })}</p>
            </button>
          ))}
        </div>
        {won !== null && match.bo !== 'bo1' && (
          <section>
            <p className="mb-1.5 text-xs text-hextech-text">{t('tournament.result.score', { bo: match.bo.toUpperCase() })}</p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="radiogroup" aria-label={t('tournament.result.score', { bo: match.bo.toUpperCase() })}>
                {scores.map(([a, b]) => {
                  const on = score?.[0] === a && score?.[1] === b
                  return (
                    <button key={`${a}-${b}`} type="button" role="radio" aria-checked={on} onClick={() => setScore(on ? null : [a, b])}
                      className={cn('px-3 py-1.5 text-sm font-semibold tabular-nums', on ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>{a}–{b}</button>
                  )
                })}
              </div>
              {pool && <span className="text-xs text-hextech-text-dim">{t('tournament.result.countsPool')}</span>}
            </div>
          </section>
        )}
        {effect && <p className="rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs text-hextech-text-bright">{effect}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
          <span className="text-xs text-hextech-text-dim">{referent ? t('tournament.result.escalate', { name: referent.displayName || referent.riotId }) : t('tournament.result.escalateManagers')}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('tournament.result.dontKnow')}</Button>
            <Button onClick={() => { void answer() }} disabled={won === null || busy}>{t('tournament.result.validate')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
