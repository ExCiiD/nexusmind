import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Minus, Plus } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { useToast } from '@/hooks/useToast'
import { collabErrorKey, type Group } from '@/lib/collab'
import type { BestOf } from '@/lib/bracketCore'
import type { TournamentFormat } from '@/lib/tournaments'
import { TOURNAMENT_COLORS } from '@/lib/tournamentView'
import { formatHour } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { BracketOptions, ColorPicker, Segment } from './TournamentIdentity'
import { invalidateTournaments } from './useTournaments'

const pad = (n: number) => String(n).padStart(2, '0')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
const inWeeks = (w: number) => { const d = new Date(Date.now() + w * 7 * 86_400_000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

/** The tournament errors the screens tell apart; anything else as the usual collab error. */
export const tournamentErrorKey = (err: unknown) => {
  const msg = (err as Error)?.message ?? ''
  for (const code of ['DUPLICATE', 'LIMIT', 'INVALID']) if (msg.includes(code)) return `tournament.errors.${code}`
  return collabErrorKey(err)
}

/**
 * Lot 26 · « Nouveau tournoi régulier » (maquette 52-tournoi-2): the name (saved, proposed to the next matches), the
 * colour (and the optional official logo), the dates, the games a week and their format, the bracket after the pools
 * and its options, the reminder's day and hour for the referent manager.
 */
export function RegularTournamentDialog({ open, onOpenChange, group, initialName, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: Group
  initialName?: string
  onCreated: (tournamentId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const [name, setName] = useState('')
  const [saveName, setSaveName] = useState(true)
  const [color, setColor] = useState<string>(TOURNAMENT_COLORS[0])
  const [logoPath, setLogoPath] = useState<string | null>(null)
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(inWeeks(10))
  const [perWeek, setPerWeek] = useState(1)
  const [bo, setBo] = useState<BestOf>('bo3')
  const [format, setFormat] = useState<TournamentFormat>('pools_double')
  const [size, setSize] = useState(8)
  const [reset, setReset] = useState(false)
  const [third, setThird] = useState(false)
  const [weekday, setWeekday] = useState(1)
  const [hour, setHour] = useState(10)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) setName(initialName ?? '') }, [open, initialName])

  const referent = group.members.find((m) => m.userId === group.referentManager)
  const valid = name.trim().length > 0 && !!from && !!to && from <= to
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: String(d), label: new Date(2026, 10, 29 + d).toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '') }))

  const create = async () => {
    if (!valid) return
    setBusy(true)
    try {
      const seriesId = saveName ? await window.api.tournamentSaveSeries(group.id, null, { name: name.trim(), color, logoPath }) : null
      const id = await window.api.tournamentSave(group.id, null, {
        seriesId, name: name.trim(), color, logoPath, kind: 'regular', format, bracketSize: format === 'league' ? null : size,
        grandFinalReset: reset, thirdPlaceMatch: third, startsOn: from, endsOn: to, gamesPerWeek: perWeek, defaultBo: bo,
        reminderWeekday: weekday, reminderHour: hour, status: from <= today() ? 'ongoing' : 'planned',
      })
      invalidateTournaments(group.id)
      toast({ title: t('tournament.regular.created', { name: name.trim() }), variant: 'gold' })
      onCreated(id)
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const label = 'mb-1.5 block text-xs font-semibold text-hextech-text'
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[760px] overflow-y-auto p-5" data-testid="regular-tournament">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">{t('tournament.kind.regular')}</DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t('tournament.regular.title')}</DialogTitle>
        </div>
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          <div className="space-y-3">
            <section>
              <label className={label} htmlFor="reg-name">{t('tournament.regular.name')}</label>
              <input id="reg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off"
                className="h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 px-3 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold" />
              <label className="mt-1.5 flex cursor-pointer items-center gap-2 rounded-md border border-hextech-border-dim px-2 py-1 text-xs">
                <input type="checkbox" checked={saveName} onChange={(e) => setSaveName(e.target.checked)} className="accent-hextech-gold" />
                <b className="text-hextech-text-bright">{t('tournament.regular.saveName')}</b><span className="text-hextech-text-dim">· {t('tournament.regular.saveNameHint')}</span>
              </label>
            </section>
            <section>
              <span className={label}>{t('tournament.identity.color')}</span>
              <ColorPicker name={name} value={color} onChange={setColor} group={group} logoPath={logoPath} onLogo={setLogoPath} />
            </section>
            <section>
              <span className={label}>{t('tournament.regular.duration')}</span>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="mb-1 block text-[11px] text-hextech-text-dim">{t('tournament.regular.from')}</span><DateField value={from} onChange={setFrom} label={t('tournament.regular.from')} /></div>
                <div><span className="mb-1 block text-[11px] text-hextech-text-dim">{t('tournament.regular.to')}</span><DateField value={to} onChange={setTo} label={t('tournament.regular.to')} /></div>
              </div>
              {from && to && from > to && <p role="alert" className="mt-1 text-xs text-hextech-red">{t('tournament.regular.datesInvalid')}</p>}
            </section>
            <section>
              <span className={label}>{t('tournament.regular.perWeek')}</span>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-md border border-hextech-border-dim">
                  <button type="button" onClick={() => setPerWeek((n) => Math.max(1, n - 1))} aria-label={t('tournament.regular.less')} className="px-2 py-1.5 text-hextech-text hover:text-hextech-text-bright"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-6 text-center text-sm font-bold tabular-nums text-hextech-text-bright" aria-live="polite">{perWeek}</span>
                  <button type="button" onClick={() => setPerWeek((n) => Math.min(7, n + 1))} aria-label={t('tournament.regular.more')} className="px-2 py-1.5 text-hextech-text hover:text-hextech-text-bright"><Plus className="h-3.5 w-3.5" /></button>
                </div>
                <Segment value={bo} onChange={setBo} label={t('tournament.fields.format')} options={(['bo1', 'bo3', 'bo5'] as const).map((x) => ({ id: x, label: x.toUpperCase() }))} />
                <span className="text-xs text-hextech-text-dim">{t('tournament.regular.perWeekHint')}</span>
              </div>
            </section>
          </div>
          <div className="space-y-3">
            <section>
              <label className={label} htmlFor="reg-format">{t('tournament.regular.bracket')}</label>
              <div className="flex gap-2">
                <select id="reg-format" value={format} onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                  className="h-9 min-w-0 flex-1 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold">
                  <option value="pools_double">{t('tournament.format.pools_double')}</option>
                  <option value="pools_single">{t('tournament.format.pools_single')}</option>
                  <option value="double_elim">{t('tournament.format.double_elim')}</option>
                  <option value="single_elim">{t('tournament.format.single_elim')}</option>
                  <option value="league">{t('tournament.format.league')}</option>
                </select>
                {format !== 'league' && (
                  <select value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label={t('tournament.regular.size')}
                    className="h-9 w-[110px] rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold">
                    {[4, 8, 16, 32, 64].map((n) => <option key={n} value={n}>{t('tournament.regular.teams', { count: n })}</option>)}
                  </select>
                )}
              </div>
              <p className="mt-1.5 text-xs text-hextech-text-dim">{t(format === 'league' ? 'tournament.regular.leagueHint' : 'tournament.regular.bracketHint')}</p>
            </section>
            {format !== 'league' && <BracketOptions reset={reset} third={third} onReset={setReset} onThird={setThird} />}
            <section>
              <span className={label}>{t('tournament.regular.reminder')}</span>
              <div className="rounded-md border border-hextech-border-dim px-3 py-2 text-xs">
                {referent
                  ? <span className="flex items-center gap-2"><b className="text-hextech-text-bright">{referent.displayName || referent.riotId}</b><span className="rounded-full border border-brand/60 px-1.5 text-[10px] font-semibold text-brand">{t('staffTags.tag.referent')}</span></span>
                  : <span className="text-hextech-text-dim">{t('tournament.regular.noReferent')}</span>}
              </div>
              <p className="mt-2 border-l-2 border-hextech-gold pl-2 text-sm font-semibold text-hextech-text-bright">{t('tournament.reminder.question', { name: name.trim() || '…' })}</p>
              <Segment className="mt-2 w-fit" value={String(weekday)} onChange={(v) => setWeekday(Number(v))} label={t('tournament.regular.reminderDay')} options={weekdays} />
              <div className="mt-2 flex items-center gap-2">
                <label className="text-xs text-hextech-text-dim" htmlFor="reg-hour">{t('tournament.regular.hour')}</label>
                <select id="reg-hour" value={hour} onChange={(e) => setHour(Number(e.target.value))}
                  className="h-8 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold">
                  {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{formatHour(h, clock)}</option>)}
                </select>
              </div>
              <p className="mt-1.5 text-xs text-hextech-text-dim">{t('tournament.regular.reminderHint')}</p>
            </section>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
          <span className="text-xs text-hextech-text-dim">{t('tournament.regular.foot')}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('common.cancel')}</Button>
            <Button onClick={() => { void create() }} disabled={!valid || busy}>{t('tournament.regular.create')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
