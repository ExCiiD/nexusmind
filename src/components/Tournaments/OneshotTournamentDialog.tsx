import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, ExternalLink, Plus, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { TournamentFormat, TournamentTeamInput } from '@/lib/tournaments'
import { TOURNAMENT_COLORS, opggPlayerUrl, parseOpggMulti, safeOpgg } from '@/lib/tournamentView'
import { invalidateGroupCalendar } from '@/lib/groupQueries'
import { localDateKey } from '@/lib/planningView'
import { TimeSelect } from '@/components/Planning/TimeSelect'
import { BracketOptions, ColorPicker, Segment } from './TournamentIdentity'
import { TeamBadge } from './TournamentPill'
import { tournamentErrorKey } from './RegularTournamentDialog'
import { invalidateTournaments } from './useTournaments'
import type { PlayDay } from './OrganizeGamesDialog'

type Draft = TournamentTeamInput & { key: string; region: string }

/**
 * Lot 26 · « Nouveau tournoi » one-shot (maquette 52-tournoi-5): the name, the format (direct elimination, or pool +
 * bracket with its type), the play days (one block or several days), the people concerned; on the right the teams of
 * the tournament in a carousel (each player's role, Riot ID and OP.GG, the team's OP.GG, visible to the whole team),
 * added by pasting an OP.GG multi link; the colour, the optional logo, the bracket options. « Organiser les games plus
 * tard » puts one block a day on the Planning; « Organiser les games » opens the games table.
 */
export function OneshotTournamentDialog({ open, onOpenChange, group, initialName, initialDay, members, starterIds, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: Group
  initialName?: string
  initialDay?: Date
  members: Array<{ userId: string; name: string; tag: string | null }>
  starterIds: string[]
  /** organize: open the games table next. */
  onCreated: (tournamentId: string, days: PlayDay[], attendeeIds: string[], organize: boolean) => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const [name, setName] = useState('')
  const [format, setFormat] = useState<'single' | 'pools'>('pools')
  const [bracketType, setBracketType] = useState<'double' | 'single'>('double')
  const [multiDay, setMultiDay] = useState(true)
  const [days, setDays] = useState<PlayDay[]>([])
  const [people, setPeople] = useState<Set<string>>(new Set())
  const [teams, setTeams] = useState<Draft[]>([])
  const [cur, setCur] = useState(0)
  const [adding, setAdding] = useState(false)
  const [link, setLink] = useState('')
  const [teamName, setTeamName] = useState('')
  const [color, setColor] = useState<string>(TOURNAMENT_COLORS[1])
  const [logoPath, setLogoPath] = useState<string | null>(null)
  const [reset, setReset] = useState(false)
  const [third, setThird] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(initialName ?? '')
    const d0 = initialDay ?? new Date()
    const d1 = new Date(d0.getTime() + 86_400_000)
    setDays([{ date: localDateKey(d0), startMin: 13 * 60, endMin: 20 * 60 }, { date: localDateKey(d1), startMin: 14 * 60, endMin: 19 * 60 }])
    setPeople(new Set([...starterIds, ...members.filter((m) => m.tag === 'coach').map((m) => m.userId)]))
    setTeams([])
    setCur(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opening the dialog sets it once
  }, [open])

  const parsed = useMemo(() => (link.trim() ? parseOpggMulti(link) : null), [link])
  const addTeam = () => {
    if (!parsed || !teamName.trim()) return
    setTeams((ts) => [...ts, { key: `t${Date.now()}`, name: teamName.trim(), opggUrl: safeOpgg(link.trim()), players: parsed.players, region: parsed.region ?? 'euw' }])
    setCur(teams.length)
    setLink('')
    setTeamName('')
    setAdding(false)
  }
  const shown = multiDay ? days : days.slice(0, 1)
  const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const valid = name.trim().length > 0 && shown.length > 0 && shown.every((d) => d.endMin > d.startMin)

  const create = async (organize: boolean) => {
    if (!valid) return
    setBusy(true)
    try {
      const tf: TournamentFormat = format === 'single' ? (bracketType === 'double' ? 'double_elim' : 'single_elim') : (bracketType === 'double' ? 'pools_double' : 'pools_single')
      const size = Math.max(4, 2 ** Math.ceil(Math.log2(Math.max(teams.length + 1, 4))))
      const sorted = [...shown].sort((a, b) => a.date.localeCompare(b.date))
      const seriesId = await window.api.tournamentSaveSeries(group.id, null, { name: name.trim(), color, logoPath })
      const id = await window.api.tournamentSave(group.id, null, {
        seriesId, name: name.trim(), color, logoPath, kind: 'oneshot', format: tf, bracketSize: Math.min(size, 128), grandFinalReset: reset, thirdPlaceMatch: third,
        startsOn: sorted[0].date, endsOn: sorted[sorted.length - 1].date, defaultBo: 'bo3', status: 'planned',
      })
      for (const team of teams) await window.api.tournamentSaveTeam(id, null, { name: team.name, opggUrl: team.opggUrl, players: team.players })
      const ids = [...people]
      if (!organize) {
        // « Organiser les games plus tard »: one « Tournoi » block a day.
        for (const d of sorted) {
          const [y, m, dd] = d.date.split('-').map(Number)
          await window.api.calendarCreateEvent(group.id, {
            kind: 'tournament', title: name.trim(), startsAt: new Date(y, m - 1, dd, 0, d.startMin).toISOString(), endsAt: new Date(y, m - 1, dd, 0, d.endMin).toISOString(),
            attendeeScope: 'custom', attendeeUserIds: ids,
          })
        }
        invalidateGroupCalendar(group.id)
      }
      invalidateTournaments(group.id)
      toast({ title: t('tournament.oneshot.created', { name: name.trim() }), variant: 'gold' })
      onCreated(id, sorted, ids, organize)
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const label = 'mb-1.5 block text-xs font-semibold text-hextech-text'
  const team = teams[cur] ?? null
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[960px] overflow-y-auto p-5" data-testid="oneshot-tournament">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">
            {t('tournament.oneshot.kicker')}{shown.length ? ` // ${shown.map((d) => dayLabel(d.date)).join(' · ')}` : ''}
          </DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t('tournament.oneshot.title')}</DialogTitle>
        </div>
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          <div className="space-y-3">
            <section>
              <label className={label} htmlFor="os-name">{t('tournament.fields.tournament')}</label>
              <input id="os-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off"
                className="h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 px-3 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold" />
              <p className="mt-1 text-[11px] text-hextech-text-dim">{t('tournament.oneshot.savedHint')}</p>
            </section>
            <section>
              <span className={label}>{t('tournament.oneshot.format')}</span>
              <div className="flex flex-wrap items-center gap-2">
                <Segment value={format} onChange={setFormat} label={t('tournament.oneshot.format')}
                  options={[{ id: 'single', label: t('tournament.oneshot.direct') }, { id: 'pools', label: t('tournament.oneshot.pools') }]} />
                <select value={bracketType} onChange={(e) => setBracketType(e.target.value as 'double' | 'single')} aria-label={t('tournament.oneshot.bracketType')}
                  className="h-8 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold">
                  <option value="double">{t('tournament.format.double_elim')}</option>
                  <option value="single">{t('tournament.format.single_elim')}</option>
                </select>
              </div>
            </section>
            <section>
              <span className={label}>{t('tournament.oneshot.hours')}</span>
              <Segment value={multiDay ? 'multi' : 'one'} onChange={(v) => setMultiDay(v === 'multi')} label={t('tournament.oneshot.hours')} className="w-fit"
                options={[{ id: 'one', label: t('tournament.oneshot.oneBlock') }, { id: 'multi', label: t('tournament.oneshot.severalDays') }]} />
              <ul className="mt-2 space-y-1.5">
                {shown.map((d, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <input type="date" value={d.date} onChange={(e) => setDays((ds) => ds.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))}
                      aria-label={t('tournament.organize.day')} className="h-8 w-[150px] rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright [color-scheme:dark]" />
                    <TimeSelect id={`os-s-${i}`} value={d.startMin} to={1425} onChange={(m) => setDays((ds) => ds.map((x, j) => (j === i ? { ...x, startMin: m } : x)))} className="w-[88px]" />
                    <span aria-hidden className="text-hextech-text-dim">→</span>
                    <TimeSelect id={`os-e-${i}`} value={d.endMin} from={15} to={1440} invalid={d.endMin <= d.startMin} onChange={(m) => setDays((ds) => ds.map((x, j) => (j === i ? { ...x, endMin: m } : x)))} className="w-[88px]" />
                    {multiDay && days.length > 1 && (
                      <button type="button" onClick={() => setDays((ds) => ds.filter((_, j) => j !== i))} aria-label={t('tournament.oneshot.removeDay')} className="rounded p-0.5 text-hextech-text-dim hover:text-hextech-text-bright"><X className="h-3.5 w-3.5" /></button>
                    )}
                  </li>
                ))}
              </ul>
              {multiDay && days.length < 5 && (
                <button type="button" className="mt-1.5 flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline"
                  onClick={() => setDays((ds) => { const last = ds[ds.length - 1]; const n = last ? new Date(new Date(`${last.date}T12:00:00`).getTime() + 86_400_000) : new Date(); return [...ds, { date: localDateKey(n), startMin: 14 * 60, endMin: 19 * 60 }] })}>
                  <Plus className="h-3 w-3" aria-hidden />{t('tournament.oneshot.addDay')}
                </button>
              )}
            </section>
            <section>
              <span className={label}>{t('planning.attendees')}</span>
              <div className="flex flex-wrap gap-1.5">
                {members.map((m) => {
                  const on = people.has(m.userId)
                  return (
                    <label key={m.userId} className={cn('flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs', on ? 'border-hextech-gold/60 text-hextech-text-bright' : 'border-hextech-border-dim text-hextech-text')}>
                      <input type="checkbox" checked={on} className="accent-hextech-gold"
                        onChange={() => setPeople((p) => { const n = new Set(p); if (n.has(m.userId)) n.delete(m.userId); else n.add(m.userId); return n })} />
                      {m.name}{m.tag && <span className="text-hextech-text-dim">· {m.tag}</span>}
                    </label>
                  )
                })}
              </div>
            </section>
          </div>

          <div className="space-y-3">
            <section>
              <span className={label}>{t('tournament.oneshot.teams', { count: teams.length })}</span>
              <div className="rounded-lg border border-hextech-border-dim p-2.5" data-testid="team-carousel">
                {team ? (
                  <>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setCur((c) => (c - 1 + teams.length) % teams.length)} aria-label={t('tournament.oneshot.prevTeam')} className="rounded border border-hextech-border-dim p-1 hover:border-hextech-border"><ChevronLeft className="h-3.5 w-3.5" /></button>
                      <TeamBadge name={team.name} />
                      <b className="min-w-0 flex-1 truncate font-condensed text-lg uppercase text-hextech-text-bright">{team.name}</b>
                      <span className="shrink-0 text-xs text-hextech-text-dim">{t('tournament.oneshot.teamOf', { n: cur + 1, total: teams.length })}</span>
                      <button type="button" onClick={() => setCur((c) => (c + 1) % teams.length)} aria-label={t('tournament.oneshot.nextTeam')} className="rounded border border-hextech-border-dim p-1 hover:border-hextech-border"><ChevronRight className="h-3.5 w-3.5" /></button>
                    </div>
                    <ul className="mt-2 divide-y divide-hextech-border-dim text-xs">
                      {team.players.map((p) => (
                        <li key={p.riotId} className="flex items-center gap-2 py-1.5">
                          <span className="w-14 shrink-0 text-hextech-text-dim">{t(`team.pool.board.role.${p.role === 'SUB' ? 'SUB' : p.role}`, { defaultValue: p.role })}</span>
                          <b className="min-w-0 flex-1 truncate text-hextech-text-bright">{p.riotId}</b>
                          <a href={opggPlayerUrl(p.riotId, team.region)} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-hextech-gold hover:underline">OP.GG<ExternalLink className="h-3 w-3" aria-hidden /></a>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-1.5">
                        {team.opggUrl && <a href={team.opggUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-hextech-gold hover:underline">{t('tournament.oneshot.teamOpgg')}<ExternalLink className="h-3 w-3" aria-hidden /></a>}
                        <span className="text-hextech-text-dim">{t('tournament.oneshot.visibleAll')}</span>
                      </span>
                      <button type="button" onClick={() => { setTeams((ts) => ts.filter((_, i) => i !== cur)); setCur(0) }} className="text-hextech-text-dim hover:text-hextech-red">{t('common.delete')}</button>
                    </div>
                  </>
                ) : <p className="py-3 text-center text-xs text-hextech-text-dim">{t('tournament.oneshot.noTeam')}</p>}
              </div>
              {adding ? (
                <div className="mt-2 space-y-1.5 rounded-md border border-hextech-border-dim p-2">
                  <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('tournament.oneshot.linkPlaceholder')} aria-label={t('tournament.oneshot.linkPlaceholder')}
                    className="h-8 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
                  {link.trim() && !parsed && <p className="text-[11px] text-hextech-red">{t('tournament.oneshot.linkInvalid')}</p>}
                  {parsed && <p className="text-[11px] text-hextech-green">{t('tournament.oneshot.linkOk', { count: parsed.players.length })}</p>}
                  <div className="flex gap-1.5">
                    <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder={t('tournament.oneshot.teamName')} aria-label={t('tournament.oneshot.teamName')} maxLength={60}
                      className="h-8 min-w-0 flex-1 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
                    <Button size="sm" className="h-8" disabled={!parsed || !teamName.trim()} onClick={addTeam}>{t('tournament.oneshot.add')}</Button>
                    <Button size="sm" variant="ghost" className="h-8" onClick={() => setAdding(false)}>{t('common.cancel')}</Button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAdding(true)} className="mt-1.5 flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline">
                  <Plus className="h-3 w-3" aria-hidden />{t('tournament.oneshot.addTeam')}
                </button>
              )}
            </section>
            <section>
              <span className={label}>{t('tournament.identity.color')}</span>
              <ColorPicker name={name} value={color} onChange={setColor} group={group} logoPath={logoPath} onLogo={setLogoPath} />
            </section>
            <section>
              <span className={label}>{t('tournament.options.title')}</span>
              <BracketOptions reset={reset} third={third} onReset={setReset} onThird={setThird} />
            </section>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
          <span className="text-xs text-hextech-text-dim">{t('tournament.oneshot.foot')}</span>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('common.cancel')}</Button>
            <Button variant="outline" className="border-hextech-gold/60 text-hextech-gold" onClick={() => { void create(false) }} disabled={!valid || busy}>{t('tournament.oneshot.later')}</Button>
            <Button onClick={() => { void create(true) }} disabled={!valid || busy}>{t('tournament.oneshot.organize')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
