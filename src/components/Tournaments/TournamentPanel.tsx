import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import type { Tournament, TournamentBundle, TournamentMatch } from '@/lib/tournaments'
import { bracketConfig, isActiveTournament, reminderState, stageLabel, teamById } from '@/lib/tournamentView'
import { TournamentPill } from './TournamentPill'
import { tournamentErrorKey } from './TournamentSetupDialog'
import { invalidateTournaments, tournamentLogoOf } from './useTournaments'

/** The matches whose slot is over and whose result is still unknown (the question of maquette 52-tournoi-8). */
export function resultsToGive(b: TournamentBundle, events: ReadonlyMap<string, { startsAt: string; endsAt: string }>, now: number): TournamentMatch[] {
  return b.matches.filter((m) => {
    if (m.result) return false
    const ev = m.calendarEventId ? events.get(m.calendarEventId) : null
    const end = ev ? Date.parse(ev.endsAt) : m.playedAt ? Date.parse(m.playedAt) + 3 * 3_600_000 : NaN
    return Number.isFinite(end) && end < now
  })
}

/**
 * Refonte Management + Planning (05/12, DECISIONS): what is left of the Planning's tournament column, as a compact
 * banner above the week, shown only when there is something to do — this week's reminder of a regular tournament
 * (« Match de Ligue Nova · Div 2 cette semaine ? » — « Oui, le planifier » opens the pop-up pre-filled, « Non » adds
 * nothing) and the results to give. The tournaments themselves live in Management › Tournois.
 */
export function TournamentBanner({ group, bundle, events, canManage, onPlan, onAnswer }: {
  group: Group
  bundle: TournamentBundle
  /** The week's slots (start and end). */
  events: ReadonlyMap<string, { startsAt: string; endsAt: string }>
  canManage: boolean
  onPlan: (t: Tournament) => void
  onAnswer: (matchId: string) => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const now = new Date()
  const due = canManage ? bundle.tournaments.filter(isActiveTournament).filter((x) => reminderState(x, bundle, events, now) === 'due') : []
  const answers = canManage ? resultsToGive(bundle, events, now.getTime()) : []
  if (!due.length && !answers.length) return null

  const skip = async (x: Tournament) => {
    setBusy(x.id)
    try { await window.api.tournamentSkipWeek(x.id); invalidateTournaments(group.id) }
    catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(null) }
  }
  const row = 'flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border px-3 py-1.5 text-sm'
  return (
    <div className="space-y-1.5" data-testid="tournament-banner">
      {due.map((x) => (
        <div key={`due-${x.id}`} className={`${row} border-brand/60 bg-brand/[0.06]`} title={t('tournament.reminder.hint')}>
          <TournamentPill name={x.name} color={x.color} logoUrl={tournamentLogoOf(x.logoPath, group)} size={20} />
          <b className="min-w-0 truncate font-semibold text-ink-hi">{t('tournament.reminder.question', { name: x.name })}</b>
          <span className="ml-auto flex shrink-0 gap-1.5">
            <Button size="sm" className="h-7 text-xs" onClick={() => onPlan(x)}>{t('tournament.reminder.yes')}</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === x.id} onClick={() => { void skip(x) }}>{t('tournament.reminder.no')}</Button>
          </span>
        </div>
      ))}
      {answers.map((m) => {
        const x = bundle.tournaments.find((y) => y.id === m.tournamentId)
        if (!x) return null
        return (
          <div key={`ans-${m.id}`} className={`${row} border-grave/50`}>
            <AlertTriangle className="h-4 w-4 shrink-0 text-grave" aria-hidden />
            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-grave">{t('tournament.result.toGive')}</span>
            <span className="min-w-0 truncate text-ink-hi">
              {x.name} · {stageLabel(bracketConfig(x), m.stage, t)} · <span className="text-ink-low">{t('tournament.result.against', { name: teamById(bundle.teams, m.opponentTeamId)?.name ?? t('tournament.fields.opponentUnknown') })}</span>
            </span>
            <Button size="sm" className="ml-auto h-7 shrink-0 text-xs" onClick={() => onAnswer(m.id)}>{t('tournament.result.answer')}</Button>
          </div>
        )
      })}
    </div>
  )
}
