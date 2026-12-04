import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import type { Tournament, TournamentBundle, TournamentMatch } from '@/lib/tournaments'
import { bracketConfig, canSetReminder, reminderState, stageLabel, teamById } from '@/lib/tournamentView'
import { formatHour } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { TournamentPill } from './TournamentPill'
import { tournamentErrorKey } from './RegularTournamentDialog'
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
 * Lot 26 · the Planning's tournament column (maquette 52-tournoi-4): this week's reminder of a regular tournament
 * (« Match de Ligue Nova · Div 2 cette semaine ? » — « Oui, le planifier » opens the pop-up pre-filled, « Non » adds
 * nothing), the results to give, and the live tournaments with their reminder's day and hour (P9: the referent
 * manager sets them; « pas de rappel cette semaine » once a match is on the Planning).
 */
export function TournamentPanel({ group, myUserId, bundle, events, canManage, onPlan, onOpen, onAnswer, onNew }: {
  group: Group
  myUserId: string
  bundle: TournamentBundle
  /** The week's slots (start and end). */
  events: ReadonlyMap<string, { startsAt: string; endsAt: string }>
  canManage: boolean
  onPlan: (t: Tournament) => void
  onOpen: (tournamentId: string) => void
  onAnswer: (matchId: string) => void
  onNew: (kind: 'regular' | 'oneshot') => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const [busy, setBusy] = useState<string | null>(null)
  const now = new Date()
  const live = bundle.tournaments.filter((x) => x.status === 'ongoing' || x.status === 'planned')
  const due = canManage ? live.filter((x) => reminderState(x, bundle, events, now) === 'due') : []
  const answers = canManage ? resultsToGive(bundle, events, now.getTime()) : []
  const mayRemind = canSetReminder(group, myUserId)
  const weekday = (n: number) => new Date(2026, 10, 29 + n).toLocaleDateString(i18n.language, { weekday: 'long' })
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })

  const skip = async (x: Tournament) => {
    setBusy(x.id)
    try { await window.api.tournamentSkipWeek(x.id); invalidateTournaments(group.id) }
    catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(null) }
  }
  const setReminder = async (x: Tournament, wd: number, hour: number) => {
    setBusy(x.id)
    try { await window.api.tournamentSetReminder(x.id, wd, hour); invalidateTournaments(group.id) }
    catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
    finally { setBusy(null) }
  }
  if (!live.length && !canManage) return null

  const sel = 'h-7 rounded border border-hextech-border-dim bg-ground px-1.5 text-xs text-ink-hi outline-none focus:border-brand'
  return (
    <div className="space-y-3" data-testid="tournament-panel">
      {due.map((x) => (
        <section key={`due-${x.id}`} className="rounded-xl border border-brand/70 bg-brand/[0.05] p-3">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-brand">{t('tournament.reminder.kicker', { day: weekday(x.reminderWeekday ?? 1), hour: formatHour(x.reminderHour ?? 10, clock) })}</p>
          <div className="mt-1 flex items-start gap-2">
            <TournamentPill name={x.name} color={x.color} logoUrl={tournamentLogoOf(x.logoPath, group)} size={26} />
            <p className="font-condensed text-base font-extrabold leading-tight text-ink-hi">{t('tournament.reminder.question', { name: x.name })}</p>
          </div>
          <div className="mt-2 flex gap-1.5">
            <Button size="sm" className="h-7 text-xs" onClick={() => onPlan(x)}>{t('tournament.reminder.yes')}</Button>
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === x.id} onClick={() => { void skip(x) }}>{t('tournament.reminder.no')}</Button>
          </div>
          <p className="mt-1.5 text-[11px] text-ink-low">{t('tournament.reminder.hint')}</p>
        </section>
      ))}

      {answers.map((m) => {
        const x = bundle.tournaments.find((y) => y.id === m.tournamentId)
        if (!x) return null
        return (
          <section key={`ans-${m.id}`} className="rounded-xl border border-grave/60 p-3">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-grave">{t('tournament.result.toGive')}</p>
            <p className="mt-1 text-sm font-semibold text-ink-hi">{x.name} · {stageLabel(bracketConfig(x), m.stage, t)}</p>
            <p className="text-xs text-ink-low">{t('tournament.result.against', { name: teamById(bundle.teams, m.opponentTeamId)?.name ?? t('tournament.fields.opponentUnknown') })}</p>
            <Button size="sm" className="mt-2 h-7 text-xs" onClick={() => onAnswer(m.id)}>{t('tournament.result.answer')}</Button>
          </section>
        )
      })}

      <section className="panel-surface rounded-xl border border-rule p-3">
        <div className="mb-2 flex items-baseline justify-between gap-2 border-b border-rule pb-2">
          <h3 className="font-condensed text-lg font-extrabold uppercase text-ink-hi">{t('tournament.panel.title')} <span className="font-sans text-xs font-normal normal-case text-ink">{t('tournament.panel.count', { count: live.length })}</span></h3>
        </div>
        <ul className="space-y-2">
          {live.map((x) => {
            const state = reminderState(x, bundle, events, now)
            return (
              <li key={x.id} className="rounded-md border border-rule p-2.5">
                <button type="button" onClick={() => onOpen(x.id)} className="flex w-full items-start gap-2 text-left">
                  <TournamentPill name={x.name} color={x.color} logoUrl={tournamentLogoOf(x.logoPath, group)} size={24} />
                  <span className="min-w-0">
                    <b className="block truncate text-sm text-ink-hi hover:underline">{x.name}</b>
                    <span className="block text-[11px] text-ink-low">
                      {x.kind === 'regular'
                        ? t('tournament.panel.regularLine', { to: day(x.endsOn), count: x.gamesPerWeek ?? 1, bo: x.defaultBo.toUpperCase() })
                        : t('tournament.panel.oneshotLine', { from: day(x.startsOn), to: day(x.endsOn) })}
                    </span>
                  </span>
                </button>
                {x.kind === 'regular' && (
                  state === 'scheduled'
                    ? <p className="mt-1 text-[11px] text-win">{t('tournament.panel.noReminder')}</p>
                    : mayRemind ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-low">
                        {t('tournament.panel.reminder')}
                        <select className={sel} value={x.reminderWeekday ?? 1} disabled={busy === x.id} aria-label={t('tournament.regular.reminderDay')}
                          onChange={(e) => { void setReminder(x, Number(e.target.value), x.reminderHour ?? 10) }}>
                          {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{weekday(d)}</option>)}
                        </select>
                        {t('tournament.panel.at')}
                        <select className={sel} value={x.reminderHour ?? 10} disabled={busy === x.id} aria-label={t('tournament.regular.hour')}
                          onChange={(e) => { void setReminder(x, x.reminderWeekday ?? 1, Number(e.target.value)) }}>
                          {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{formatHour(h, clock)}</option>)}
                        </select>
                      </div>
                    ) : x.reminderWeekday ? <p className="mt-1 text-[11px] text-ink-low">{t('tournament.panel.reminderText', { day: weekday(x.reminderWeekday), hour: formatHour(x.reminderHour ?? 10, clock) })}</p> : null
                )}
              </li>
            )
          })}
          {live.length === 0 && <li className="text-xs text-ink-low">{t('tournament.panel.none')}</li>}
        </ul>
        {canManage && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            <button type="button" onClick={() => onNew('regular')} className="flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline"><Plus className="h-3 w-3" aria-hidden />{t('tournament.fields.newRegular')}</button>
            <button type="button" onClick={() => onNew('oneshot')} className="flex items-center gap-0.5 text-xs font-semibold text-brand hover:underline"><Plus className="h-3 w-3" aria-hidden />{t('tournament.panel.newOneshot')}</button>
          </div>
        )}
        {mayRemind && <p className="mt-2 text-[11px] text-ink-low">{t('tournament.panel.reminderRule')}</p>}
      </section>
    </div>
  )
}
