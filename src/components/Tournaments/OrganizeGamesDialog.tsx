import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import type { BestOf, Stage } from '@/lib/bracketCore'
import { firstStage, nextStage, type Next } from '@/lib/bracketCore'
import { DEFAULT_MATCH_MINUTES } from '@/lib/matchEvent'
import { invalidateGroupCalendar } from '@/lib/groupQueries'
import type { Tournament, TournamentTeam } from '@/lib/tournaments'
import { bracketConfig, hasPools, stageLabel } from '@/lib/tournamentView'
import { formatMinutes } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { TimeSelect } from '@/components/Planning/TimeSelect'
import { TeamBadge } from './TournamentPill'
import { tournamentErrorKey } from './RegularTournamentDialog'
import { invalidateTournaments } from './useTournaments'

export interface PlayDay { date: string; startMin: number; endMin: number }

interface Row { key: string; stage: Stage; poolGame: number | null; date: string; startMin: number; opponentTeamId: string | null; bo: BestOf }

/** Our games of a one-shot when it opens: 3 pool games (with pools), then the bracket matches a win leads to. */
export function defaultRows(t: Tournament, days: PlayDay[]): Row[] {
  const cfg = bracketConfig(t)
  const rows: Row[] = []
  const d0 = days[0], d1 = days[days.length - 1] ?? d0
  if (!d0) return rows
  let at = d0.startMin
  if (hasPools(t)) {
    for (let i = 1; i <= 3; i++) { rows.push({ key: `p${i}`, stage: { phase: 'pool' }, poolGame: i, date: d0.date, startMin: at, opponentTeamId: null, bo: 'bo1' }); at += 45 }
    at += 30
  }
  let stage: Stage | null = firstStage(cfg)
  let i = 0
  while (stage && i < 8) {
    const onLast = stage.phase === 'grand_final' || ('roundFromEnd' in stage && stage.roundFromEnd <= 1)
    const day = onLast && days.length > 1 ? d1 : d0
    if (onLast && days.length > 1 && day === d1 && rows.every((r) => r.date !== d1.date)) at = d1.startMin
    const bo: BestOf = 'roundFromEnd' in stage && stage.roundFromEnd === 0 ? 'bo5' : stage.phase === 'grand_final' ? 'bo5' : 'bo3'
    rows.push({ key: `b${i}`, stage, poolGame: null, date: day.date, startMin: Math.min(at, 1380), opponentTeamId: null, bo })
    at += DEFAULT_MATCH_MINUTES[bo] + 30
    const cur: Stage = stage
    let n: Next | null = null
    try { n = nextStage(cfg, cur, 'win') } catch { n = null }
    stage = n?.kind === 'match' ? n.stage : null
    i++
  }
  return rows
}

/**
 * Lot 26 · « Organiser les games » (maquette 52-tournoi-6): our games of a one-shot in a table (match, day, hour,
 * opponent, format). Each becomes a « Tournoi » event of the Planning tied to its match; the bracket opponents fill in
 * with the pool. « Plus tard » keeps one block a day.
 */
export function OrganizeGamesDialog({ open, onOpenChange, groupId, tournament, teams, days, attendeeIds, onSaved }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  groupId: string
  tournament: Tournament | null
  teams: TournamentTeam[]
  days: PlayDay[]
  attendeeIds: string[]
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open && tournament) setRows(defaultRows(tournament, days)) }, [open, tournament, days])
  if (!tournament) return null
  const cfg = bracketConfig(tournament)
  const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const labelOf = (r: Row) => (r.poolGame ? t('tournament.organize.poolGame', { n: r.poolGame }) : stageLabel(cfg, r.stage, t))
  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const blocks = days.map((d) => `${dayLabel(d.date)} ${formatMinutes(d.startMin, clock)} – ${formatMinutes(d.endMin, clock)}`).join(` ${t('planning.popup.oneOnOne.and').trim()} `)

  const save = async () => {
    setBusy(true)
    try {
      for (const r of rows) {
        const [y, m, d] = r.date.split('-').map(Number)
        const start = new Date(y, m - 1, d, 0, r.startMin)
        const end = new Date(start.getTime() + DEFAULT_MATCH_MINUTES[r.bo] * 60_000)
        const eventId = await window.api.calendarCreateEvent(groupId, {
          kind: 'tournament', title: `${tournament.name} · ${labelOf(r)}`, startsAt: start.toISOString(), endsAt: end.toISOString(),
          attendeeScope: 'custom', attendeeUserIds: attendeeIds,
        })
        await window.api.tournamentSaveMatch(tournament.id, null, { calendarEventId: eventId, stage: r.stage, opponentTeamId: r.opponentTeamId, bo: r.bo })
      }
      invalidateGroupCalendar(groupId)
      invalidateTournaments(groupId)
      toast({ title: t('tournament.organize.saved', { count: rows.length }), variant: 'gold' })
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const sel = 'h-8 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold'
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[960px] overflow-y-auto p-5" data-testid="organize-games">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">{tournament.name} // {days.map((d) => dayLabel(d.date)).join(' · ')}</DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t('tournament.organize.title')}</DialogTitle>
        </div>
        {days.length > 0 && <p className="rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs leading-5 text-hextech-text-bright">{t('tournament.organize.banner', { blocks })}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-hextech-text-dim">
                <th className="py-1.5 font-medium">{t('tournament.organize.match')}</th>
                <th className="py-1.5 font-medium">{t('tournament.organize.day')}</th>
                <th className="py-1.5 font-medium">{t('tournament.organize.hour')}</th>
                <th className="py-1.5 font-medium">{t('tournament.organize.against')}</th>
                <th className="py-1.5 font-medium">{t('tournament.fields.format')}</th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-hextech-border-dim border-y border-hextech-border-dim">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-1.5 pr-2 font-semibold text-hextech-text-bright">{labelOf(r)}</td>
                  <td className="py-1.5 pr-2">
                    <select value={r.date} onChange={(e) => update(r.key, { date: e.target.value })} aria-label={t('tournament.organize.day')} className={sel}>
                      {days.map((d) => <option key={d.date} value={d.date}>{dayLabel(d.date)}</option>)}
                    </select>
                  </td>
                  <td className="py-1.5 pr-2"><TimeSelect id={`org-${r.key}`} value={r.startMin} to={1425} onChange={(m) => update(r.key, { startMin: m })} className="w-[92px]" /></td>
                  <td className="py-1.5 pr-2">
                    {r.stage.phase === 'pool' ? (
                      <div className="flex items-center gap-1.5">
                        {r.opponentTeamId && <TeamBadge name={teams.find((x) => x.id === r.opponentTeamId)?.name ?? '?'} />}
                        <select value={r.opponentTeamId ?? ''} onChange={(e) => update(r.key, { opponentTeamId: e.target.value || null })} aria-label={t('tournament.organize.against')} className={sel}>
                          <option value="">{t('tournament.fields.opponentUnknown')}</option>
                          {teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </div>
                    ) : <span className="text-xs text-hextech-text-dim">{t(r.key === 'b0' && hasPools(tournament) ? 'tournament.organize.fromPool' : 'tournament.organize.fromBracket')}</span>}
                  </td>
                  <td className="py-1.5 pr-2">
                    <select value={r.bo} onChange={(e) => update(r.key, { bo: e.target.value as BestOf })} aria-label={t('tournament.fields.format')} className={sel}>
                      {(['bo1', 'bo3', 'bo5'] as const).map((x) => <option key={x} value={x}>{x.toUpperCase()}</option>)}
                    </select>
                  </td>
                  <td className="py-1.5 text-right">
                    <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label={t('tournament.organize.remove', { match: labelOf(r) })}
                      className="rounded p-1 text-hextech-text-dim hover:text-hextech-text-bright"><X className="h-3.5 w-3.5" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => setRows((rs) => [...rs, { key: `x${Date.now()}`, stage: { phase: 'pool' }, poolGame: rs.filter((r) => r.poolGame).length + 1, date: days[0]?.date ?? '', startMin: days[0]?.startMin ?? 20 * 60, opponentTeamId: null, bo: tournament.defaultBo }])}
          className="flex w-fit items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline"><Plus className="h-3 w-3" aria-hidden />{t('tournament.organize.add')}</button>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
          <span className="text-xs text-hextech-text-dim">{t('tournament.organize.foot')}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('tournament.organize.later')}</Button>
            <Button onClick={() => { void save() }} disabled={busy || rows.length === 0 || !days.length}>{t('tournament.organize.save')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
