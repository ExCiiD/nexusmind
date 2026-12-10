import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, Minus, Plus, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DateField } from '@/components/ui/date-field'
import { Switch } from '@/components/ui/switch'
import { DoneCheck } from '@/components/ui/game-controls'
import { TournamentSelect } from './TournamentSelect'
import { useTournamentsV2 } from './useTournamentsV2'
import { droppedWithoutV2 } from '@/lib/tournamentsCore'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import { collabErrorKey, type Group } from '@/lib/collab'
import { byeCount, bracketSizeFor, type BestOf, type BoByPhase, type BoPhase } from '@/lib/bracketCore'
import type { Tournament, TournamentBundle, TournamentFormat, TournamentKind, TournamentTeamInput } from '@/lib/tournaments'
import { TOURNAMENT_COLORS, hasPools, isDouble, opggPlayerUrl, parseOpggMulti, safeOpgg } from '@/lib/tournamentView'
import { formatHour } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { BracketOptions, ColorPicker, Segment } from './TournamentIdentity'
import { TeamBadge } from './TournamentPill'
import { invalidateTournaments } from './useTournaments'
import { TournamentImportField, importErrorKey, writeImport } from './TournamentImportField'
import { importSourceOf, importedSettings, type ImportedBracket } from '@/lib/bracketImportCore'

const pad = (n: number) => String(n).padStart(2, '0')
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const today = () => dateKey(new Date())
const plusDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return dateKey(d) }

/** The tournament errors the screens tell apart; anything else as the usual collab error. */
export const tournamentErrorKey = (err: unknown) => {
  const msg = (err as Error)?.message ?? ''
  for (const code of ['DUPLICATE', 'LIMIT', 'INVALID']) if (msg.includes(code)) return `tournament.errors.${code}`
  return collabErrorKey(err)
}

type Tab = 'format' | 'games' | 'teams' | 'reminder'
type TeamDraft = TournamentTeamInput & { key: string; region: string; id: string | null }

/** The phases whose format the dialog asks, for that format (the others follow « bracket »). */
export function boPhasesFor(format: TournamentFormat | null, thirdPlace: boolean): BoPhase[] {
  if (!format) return ['pool', 'bracket', 'semi', 'final']
  if (format === 'league') return ['bracket']
  const out: BoPhase[] = []
  if (hasPools({ format })) out.push('pool')
  out.push('bracket', 'semi', 'final')
  if (isDouble({ format })) out.push('grand_final')
  else if (thirdPlace) out.push('third_place')
  return out
}

/**
 * Tournois v2 (05/12, DECISIONS « Tournois v2 »): the one setup dialog of a tournament, new or ongoing (it replaces
 * « Nouveau tournoi régulier » and the one-shot dialog). Required: the name, the dates, régulier / one-shot; the rest is
 * « à compléter plus tard », in tabs: the format and the team count (odd allowed, the bracket and its byes shown), the
 * format of each phase (pools BO1, bracket BO3, final BO5 …) and the games a week, the teams' OP.GG, the reminder of a
 * regular tournament. Saved with only the required fields, it is a draft the staff completes later.
 */
export function TournamentSetupDialog({ open, onOpenChange, group, bundle, tournamentId = null, initialStart, initialImport = null, onSaved }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: Group
  bundle: TournamentBundle | null
  /** Editing that tournament; null: a new one. */
  tournamentId?: string | null
  /** The first day of a new tournament (the Planning's slot day); today when left out. */
  initialStart?: string
  onSaved?: (tournamentId: string, created: boolean) => void
  /** 06/12: a bracket already confirmed (the browser extension's), used as « Utiliser » would. */
  initialImport?: { imp: ImportedBracket; our: string | null } | null
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const clock = useClockMode()
  const editing: Tournament | null = (tournamentId && bundle?.tournaments.find((x) => x.id === tournamentId)) || null
  const [name, setName] = useState('')
  const [saveName, setSaveName] = useState(true)
  const [kind, setKind] = useState<TournamentKind | null>(null)
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())
  const [color, setColor] = useState<string>(TOURNAMENT_COLORS[0])
  const [logoPath, setLogoPath] = useState<string | null>(null)
  const [format, setFormat] = useState<TournamentFormat | null>(null)
  const [teamCount, setTeamCount] = useState<number | null>(null)
  const [bo, setBo] = useState<BoByPhase>({})
  const [third, setThird] = useState(false)
  const [reset, setReset] = useState(false)
  const [perWeek, setPerWeek] = useState<number | null>(null)
  const [remind, setRemind] = useState(false)
  const [weekday, setWeekday] = useState(1)
  const [hour, setHour] = useState(10)
  const [teams, setTeams] = useState<TeamDraft[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [link, setLink] = useState('')
  const [teamName, setTeamName] = useState('')
  const [tab, setTab] = useState<Tab>('format')
  const [busy, setBusy] = useState(false)
  // Phase 2: an import taken with « Utiliser », written when the tournament is saved.
  const [pending, setPending] = useState<{ imp: ImportedBracket; our: string | null } | null>(null)

  useEffect(() => {
    if (!open) return
    setPending(null)
    const x = editing
    const start = initialStart ?? today()
    setName(x?.name ?? '')
    setSaveName(!x)
    setKind(x?.kind ?? null)
    setFrom(x?.startsOn ?? start)
    setTo(x?.endsOn ?? start)
    setColor(x?.color ?? TOURNAMENT_COLORS[0])
    setLogoPath(x?.logoPath ?? null)
    setFormat(x?.format ?? null)
    setTeamCount(x?.teamCount ?? null)
    setBo(x?.boByPhase ?? (x ? { bracket: x.defaultBo } : {}))
    setThird(!!x?.thirdPlaceMatch)
    setReset(!!x?.grandFinalReset)
    setPerWeek(x?.gamesPerWeek ?? null)
    setRemind(!!x?.reminderWeekday)
    setWeekday(x?.reminderWeekday ?? 1)
    setHour(x?.reminderHour ?? 10)
    setTeams(x && bundle ? bundle.teams.filter((k) => k.tournamentId === x.id).map((k) => ({
      key: k.id, id: k.id, name: k.name, opggUrl: k.opggUrl, players: k.players, region: (k.opggUrl && parseOpggMulti(k.opggUrl)?.region) || 'euw',
    })) : [])
    setRemoved([])
    setLink('')
    setTeamName('')
    setTab('format')
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opening the dialog sets it once
  }, [open, tournamentId])

  // A saved name brings its colour and logo (a new tournament only).
  const series = useMemo(() => bundle?.series ?? [], [bundle])
  const matchSeries = !editing ? series.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? null : null
  useEffect(() => {
    if (matchSeries) { setColor(matchSeries.color); setLogoPath(matchSeries.logoPath) }
  }, [matchSeries])

  const serverV2 = useTournamentsV2()
  const datesOk = !!from && !!to && (kind === 'regular' ? from < to : from <= to)
  const valid = name.trim().length > 0 && !!kind && datesOk
  const bracket = !!format && format !== 'league'
  const size = teamCount && bracket ? bracketSizeFor(teamCount) : null
  const byes = size && teamCount ? byeCount({ size: size as never, teamCount }) : 0
  const phases = boPhasesFor(format, third)
  const parsed = link.trim() ? parseOpggMulti(link) : null
  const referent = group.members.find((m) => m.userId === group.referentManager)
  const weekdays = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ id: String(d), label: new Date(2026, 10, 29 + d).toLocaleDateString(i18n.language, { weekday: 'short' }).replace('.', '') }))
  const tabs: Tab[] = ['format', 'games', 'teams', ...(kind === 'regular' ? ['reminder' as const] : [])]
  useEffect(() => { if (tab === 'reminder' && kind !== 'regular') setTab('format') }, [kind, tab])

  const addTeam = () => {
    if (!parsed || !teamName.trim()) return
    setTeams((ts) => [...ts, { key: `n${Date.now()}`, id: null, name: teamName.trim(), opggUrl: safeOpgg(link.trim()), players: parsed.players, region: parsed.region ?? 'euw' }])
    setLink('')
    setTeamName('')
  }
  const dropTeam = (k: TeamDraft) => {
    setTeams((ts) => ts.filter((x) => x.key !== k.key))
    if (k.id) setRemoved((r) => [...r, k.id!])
  }

  /** « Utiliser » an import: its settings fill the dialog (the staff can still change them). */
  const takeImport = (imp: ImportedBracket, our: string | null) => {
    const x = importedSettings(imp)
    if (x.name && (!editing || !name.trim())) setName(x.name)
    if (x.startsOn) setFrom(x.startsOn)
    if (x.endsOn) setTo(x.endsOn)
    // A season over weeks is a regular tournament, a weekend a one-shot.
    if (!kind && x.startsOn && x.endsOn) setKind((Date.parse(x.endsOn) - Date.parse(x.startsOn)) / 86_400_000 > 6 ? 'regular' : 'oneshot')
    setFormat(x.format)
    if (x.teamCount) setTeamCount(x.teamCount)
    if (x.boByPhase) setBo(x.boByPhase)
    setPending({ imp, our })
    toast({ title: t('tournament.import.used', { teams: imp.teams.length, matches: imp.matches.length }) })
  }
  // 06/12: a bracket the browser extension sent, already confirmed by the staff, is taken when the dialog opens.
  useEffect(() => {
    if (open && initialImport) takeImport(initialImport.imp, initialImport.our)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open, initialImport])


  const save = async () => {
    if (!valid || !kind) return
    setBusy(true)
    try {
      let seriesId = editing?.seriesId ?? matchSeries?.id ?? null
      if (!editing && !seriesId && saveName) seriesId = await window.api.tournamentSaveSeries(group.id, null, { name: name.trim(), color, logoPath })
      const map: BoByPhase = {}
      for (const p of phases) if (bo[p]) map[p] = bo[p]
      const status = editing ? (editing.status === 'finished' ? 'ongoing' : editing.status) : from <= today() ? 'ongoing' : 'planned'
      const input = {
        seriesId, name: name.trim(), color, logoPath, kind, format, teamCount: teamCount ?? null, boByPhase: Object.keys(map).length ? map : null,
        importSource: (pending ? importSourceOf(pending.imp, pending.our) : null) ?? editing?.importSource ?? null, grandFinalReset: bracket && isDouble({ format }) ? reset : false,
        thirdPlaceMatch: bracket && !isDouble({ format }) ? third : false, startsOn: from, endsOn: to,
        gamesPerWeek: kind === 'regular' ? perWeek : null, defaultBo: map.bracket ?? editing?.defaultBo ?? 'bo3',
        reminderWeekday: kind === 'regular' && remind ? weekday : null, reminderHour: kind === 'regular' && remind ? hour : null,
        status: status === 'planned' && from <= today() ? 'ongoing' : status,
      } satisfies Parameters<typeof window.api.tournamentSave>[2]
      const id = await window.api.tournamentSave(group.id, editing?.id ?? null, input)
      // Counter-audit N19: said, never dropped silently (the server has no v2 columns yet).
      const dropped = serverV2 ? [] : droppedWithoutV2(input)
      if (dropped.length) toast({ title: t('tournament.setup.notKept', { fields: dropped.map((f) => t(`tournament.setup.notKeptField.${f}`)).join(', ') }) })
      for (const teamId of removed) await window.api.tournamentDeleteTeam(teamId)
      for (const k of teams) if (!k.id) await window.api.tournamentSaveTeam(id, null, { name: k.name, opggUrl: k.opggUrl, players: k.players })
      if (pending) {
        try {
          const res = await writeImport(group, id, pending.imp, pending.our)
          toast({ title: t('tournament.import.written', { teams: res.teams, matches: res.matches }) })
          if (pending.imp.rostersMissing) toast({ title: t('tournament.import.rostersMissing', { count: pending.imp.rostersMissing }) })
          if (res.skipped) toast({ title: t('tournament.import.skipped', { count: res.skipped }) })
        } catch (err) { toast({ title: t(importErrorKey(err)), variant: 'destructive' }) }
      }
      invalidateTournaments(group.id)
      toast({ title: t(editing ? 'tournament.setup.saved' : 'tournament.setup.created', { name: name.trim() }), variant: 'gold' })
      onSaved?.(id, !editing)
      onOpenChange(false)
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally {
      setBusy(false)
    }
  }

  const label = 'mb-1.5 block text-xs font-semibold text-hextech-text'
  const step = (d: number) => setTeamCount((n) => Math.max(2, Math.min(128, (n ?? (d > 0 ? 7 : 9)) + d)))
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o) }}>
      <DialogContent className="max-h-[92vh] w-[95vw] max-w-[860px] overflow-y-auto p-5" data-testid="tournament-setup">
        <div className="border-b border-hextech-border-dim pb-3">
          <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">
            {t(editing ? 'tournament.setup.kickerEdit' : 'tournament.setup.kicker')}
          </DialogDescription>
          <DialogTitle className="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">
            {editing ? editing.name : t('tournament.setup.title')}
          </DialogTitle>
        </div>
        <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
          {/* ── Required ── */}
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-text">{t('tournament.setup.required')}</p>
            <section>
              <label className={label} htmlFor="ts-name">{t('tournament.regular.name')}</label>
              <input id="ts-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" list="ts-series"
                className="h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 px-3 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold" />
              <datalist id="ts-series">{series.map((s) => <option key={s.id} value={s.name} />)}</datalist>
              {!editing && (matchSeries
                ? <p className="mt-1 text-[11px] text-hextech-green">{t('tournament.setup.savedName')}</p>
                : (
                  <div className="mt-1.5 flex items-center gap-2 rounded-md border border-hextech-border-dim px-2 py-1 text-xs">
                    <DoneCheck checked={saveName} onCheckedChange={setSaveName} label={t('tournament.regular.saveName')} />
                    <button type="button" onClick={() => setSaveName(!saveName)} className="text-left"><b className="text-hextech-text-bright">{t('tournament.regular.saveName')}</b><span className="text-hextech-text-dim"> · {t('tournament.regular.saveNameHint')}</span></button>
                  </div>
                ))}
            </section>
            <section>
              <span className={label}>{t('tournament.fields.kind')}</span>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('tournament.fields.kind')}>
                {(['regular', 'oneshot'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
                    className={cn('rounded-md border px-3 py-2 text-left', kind === k ? 'border-hextech-gold bg-hextech-gold/10' : 'border-hextech-border-dim hover:border-hextech-border')}>
                    <b className={cn('block text-sm', kind === k ? 'text-hextech-gold' : 'text-hextech-text-bright')}>{t(`tournament.kind.${k}`)}</b>
                    <span className="text-[11px] leading-4 text-hextech-text-dim">{t(`tournament.setup.kindHint.${k}`)}</span>
                  </button>
                ))}
              </div>
            </section>
            <section>
              <span className={label}>{t('tournament.regular.duration')}</span>
              <div className="grid grid-cols-2 gap-2">
                <div><span className="mb-1 block text-[11px] text-hextech-text-dim">{t('tournament.regular.from')}</span><DateField value={from} onChange={(v) => { setFrom(v); if (to < v) setTo(kind === 'regular' ? plusDays(v, 70) : v) }} label={t('tournament.regular.from')} /></div>
                <div><span className="mb-1 block text-[11px] text-hextech-text-dim">{t('tournament.regular.to')}</span><DateField value={to} onChange={setTo} label={t('tournament.regular.to')} /></div>
              </div>
              {from && to && from > to && <p role="alert" className="mt-1 text-xs text-hextech-red">{t('tournament.regular.datesInvalid')}</p>}
              {from && to && from === to && kind === 'regular' && <p role="alert" className="mt-1 text-xs text-hextech-red">{t('tournament.regular.oneDay')}</p>}
            </section>
            <section>
              <span className={label}>{t('tournament.identity.color')}</span>
              <ColorPicker name={name} value={color} onChange={setColor} group={group} logoPath={logoPath} onLogo={setLogoPath} />
            </section>
          </div>

          {/* ── « À compléter plus tard » ── */}
          <div className="flex min-w-0 flex-col">
            <TournamentImportField group={group} editing={editing} onUse={takeImport} knownTeams={teams.map((k) => k.name)} />
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-text">{t('tournament.setup.later')}</p>
              <span className="rounded-full border border-hextech-border-dim px-2 py-px text-[10px] text-hextech-text-dim">{t('tournament.setup.optional')}</span>
            </div>
            {!serverV2 && <p role="note" className="mb-2 rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-2 py-1.5 text-[11px] text-hextech-text" data-testid="tournament-v2-missing">{t('tournament.setup.serverOld')}</p>}
            <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="tablist" aria-label={t('tournament.setup.later')}>
              {tabs.map((id) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={cn('flex-1 px-2 py-1.5 text-xs font-semibold', tab === id ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>
                  {t(`tournament.setup.tab.${id}`)}{id === 'teams' && teams.length ? ` · ${teams.length}` : ''}
                </button>
              ))}
            </div>
            <div className="mt-3 min-h-[300px] space-y-3" role="tabpanel">
              {tab === 'format' && (
                <>
                  <section>
                    <label className={label} htmlFor="ts-format">{t('tournament.setup.format')}</label>
                    <TournamentSelect<TournamentFormat> id="ts-format" value={format} onChange={setFormat} noneLabel={t('tournament.setup.formatLater')} className="h-9 w-full text-sm"
                      options={(['pools_double', 'pools_single', 'double_elim', 'single_elim', 'league'] as const).map((f) => ({ value: f, label: t(`tournament.format.${f}`) }))} />
                  </section>
                  <section>
                    <label className={label} htmlFor="ts-teams">{t(format && hasPools({ format }) ? 'tournament.setup.teamsQualified' : 'tournament.setup.teams')}</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center rounded-md border border-hextech-border-dim">
                        <button type="button" onClick={() => step(-1)} aria-label={t('tournament.setup.lessTeams')} className="px-2 py-2 text-hextech-text hover:text-hextech-text-bright"><Minus className="h-3.5 w-3.5" /></button>
                        <input id="ts-teams" inputMode="numeric" value={teamCount ?? ''} placeholder="?"
                          onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, ''), 10); setTeamCount(Number.isFinite(n) ? Math.min(128, n) : null) }}
                          onBlur={() => setTeamCount((n) => (n === null ? null : Math.max(2, n)))}
                          className="w-12 bg-transparent text-center text-sm font-bold tabular-nums text-hextech-text-bright outline-none" />
                        <button type="button" onClick={() => step(1)} aria-label={t('tournament.setup.moreTeams')} className="px-2 py-2 text-hextech-text hover:text-hextech-text-bright"><Plus className="h-3.5 w-3.5" /></button>
                      </div>
                      <span className="text-xs text-hextech-text-dim" aria-live="polite">
                        {size ? t('tournament.setup.bracketOf', { size, count: byes }) : format === 'league' ? t('tournament.regular.leagueHint') : t('tournament.setup.teamsHint')}
                      </span>
                    </div>
                  </section>
                  {bracket && (
                    <section>
                      <span className={label}>{t('tournament.options.title')}</span>
                      {isDouble({ format })
                        ? <BracketOptions reset={reset} third={false} onReset={setReset} onThird={() => {}} hideThird />
                        : <BracketOptions reset={false} third={third} onReset={() => {}} onThird={setThird} hideReset />}
                      <p className="mt-1.5 text-xs text-hextech-text-dim">{t(isDouble({ format }) ? 'tournament.regular.bracketHint' : 'tournament.regular.bracketHintSingle')}</p>
                    </section>
                  )}
                </>
              )}
              {tab === 'games' && (
                <>
                  <section>
                    <span className={label}>{t('tournament.setup.boByPhase')}</span>
                    <ul className="divide-y divide-hextech-border-dim rounded-md border border-hextech-border-dim">
                      {phases.map((p) => (
                        <li key={p} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                          <span className="min-w-0 text-xs text-hextech-text-bright">{t(`tournament.setup.phase.${p}`)}</span>
                          <Segment<'' | BestOf> value={bo[p] ?? (p === 'bracket' ? editing?.defaultBo ?? 'bo3' : '')} label={t(`tournament.setup.phase.${p}`)}
                            onChange={(v) => setBo((m) => { const n = { ...m }; if (v) n[p] = v; else delete n[p]; return n })}
                            options={[...(p === 'bracket' ? [] : [{ id: '' as const, label: t('tournament.setup.same') }]), ...(['bo1', 'bo3', 'bo5'] as const).map((x) => ({ id: x, label: x.toUpperCase() }))]} />
                        </li>
                      ))}
                    </ul>
                    <p className="mt-1.5 text-xs text-hextech-text-dim">{t('tournament.setup.boHint')}</p>
                  </section>
                  {kind === 'regular' && (
                    <section>
                      <span className={label}>{t('tournament.regular.perWeek')}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center rounded-md border border-hextech-border-dim">
                          <button type="button" onClick={() => setPerWeek((n) => (n && n > 1 ? n - 1 : null))} aria-label={t('tournament.regular.less')} className="px-2 py-1.5 text-hextech-text hover:text-hextech-text-bright"><Minus className="h-3.5 w-3.5" /></button>
                          <span className="w-6 text-center text-sm font-bold tabular-nums text-hextech-text-bright" aria-live="polite">{perWeek ?? '?'}</span>
                          <button type="button" onClick={() => setPerWeek((n) => Math.min(7, (n ?? 0) + 1))} aria-label={t('tournament.regular.more')} className="px-2 py-1.5 text-hextech-text hover:text-hextech-text-bright"><Plus className="h-3.5 w-3.5" /></button>
                        </div>
                        <span className="text-xs text-hextech-text-dim">{t('tournament.regular.perWeekHint')}</span>
                      </div>
                    </section>
                  )}
                </>
              )}
              {tab === 'teams' && (
                <section>
                  <span className={label}>{t('tournament.setup.teamsOpgg')}</span>
                  {teams.length === 0
                    ? <p className="rounded-md border border-dashed border-hextech-border-dim px-3 py-3 text-center text-xs text-hextech-text-dim">{t('tournament.oneshot.noTeam')}</p>
                    : (
                      <ul className="max-h-[170px] divide-y divide-hextech-border-dim overflow-y-auto rounded-md border border-hextech-border-dim">
                        {teams.map((k) => (
                          <li key={k.key} className="flex items-center gap-2 px-2.5 py-1.5 text-xs">
                            <TeamBadge name={k.name} />
                            <b className="min-w-0 flex-1 truncate text-hextech-text-bright">{k.name}</b>
                            <span className="shrink-0 text-hextech-text-dim">{t('tournament.setup.players', { count: k.players.length })}</span>
                            {k.opggUrl
                              ? <a href={k.opggUrl} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-hextech-gold hover:underline">OP.GG<ExternalLink className="h-3 w-3" aria-hidden /></a>
                              : k.players[0] && <a href={opggPlayerUrl(k.players[0].riotId, k.region)} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-hextech-gold hover:underline">OP.GG<ExternalLink className="h-3 w-3" aria-hidden /></a>}
                            <button type="button" onClick={() => dropTeam(k)} aria-label={t('common.delete')} className="shrink-0 rounded p-0.5 text-hextech-text-dim hover:text-hextech-red"><X className="h-3.5 w-3.5" /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                  <div className="mt-2 space-y-1.5 rounded-md border border-hextech-border-dim p-2">
                    <input value={link} onChange={(e) => setLink(e.target.value)} placeholder={t('tournament.oneshot.linkPlaceholder')} aria-label={t('tournament.oneshot.linkPlaceholder')}
                      className="h-8 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
                    {link.trim() && !parsed && <p className="text-[11px] text-hextech-red">{t('tournament.oneshot.linkInvalid')}</p>}
                    {parsed && <p className="text-[11px] text-hextech-green">{t('tournament.oneshot.linkOk', { count: parsed.players.length })}</p>}
                    <div className="flex gap-1.5">
                      <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder={t('tournament.oneshot.teamName')} aria-label={t('tournament.oneshot.teamName')} maxLength={60}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTeam() } }}
                        className="h-8 min-w-0 flex-1 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-xs text-hextech-text-bright outline-none focus:border-hextech-gold" />
                      <Button size="sm" className="h-8" disabled={!parsed || !teamName.trim()} onClick={addTeam}>{t('tournament.oneshot.add')}</Button>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs text-hextech-text-dim">{t('tournament.oneshot.visibleAll')}</p>
                </section>
              )}
              {tab === 'reminder' && kind === 'regular' && (
                <section>
                  <span className={label}>{t('tournament.regular.reminder')}</span>
                  <div className="rounded-md border border-hextech-border-dim px-3 py-2 text-xs">
                    {referent
                      ? <span className="flex items-center gap-2"><b className="text-hextech-text-bright">{referent.displayName || referent.riotId}</b><span className="rounded-full border border-brand/60 px-1.5 text-[10px] font-semibold text-brand">{t('staffTags.tag.referent')}</span></span>
                      : <span className="text-hextech-text-dim">{t('tournament.regular.noReferent')}</span>}
                  </div>
                  <div className="mt-2 flex items-center gap-2.5 text-xs">
                    <Switch checked={remind} onCheckedChange={setRemind} aria-label={t('tournament.setup.remindOn')} />
                    <b className="text-hextech-text-bright">{t('tournament.setup.remindOn')}</b>
                  </div>
                  {remind && (
                    <>
                      <p className="mt-2 border-l-2 border-hextech-gold pl-2 text-sm font-semibold text-hextech-text-bright">{t('tournament.reminder.question', { name: name.trim() || '…' })}</p>
                      <Segment className="mt-2 w-fit" value={String(weekday)} onChange={(v) => setWeekday(Number(v))} label={t('tournament.regular.reminderDay')} options={weekdays} />
                      <div className="mt-2 flex items-center gap-2">
                        <label className="text-xs text-hextech-text-dim" htmlFor="ts-hour">{t('tournament.regular.hour')}</label>
                        <TournamentSelect id="ts-hour" value={String(hour)} onChange={(v) => setHour(Number(v ?? hour))} className="w-24"
                          options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: formatHour(h, clock) }))} />
                      </div>
                    </>
                  )}
                  <p className="mt-1.5 text-xs text-hextech-text-dim">{t('tournament.regular.reminderHint')}</p>
                </section>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
          <span className="text-xs text-hextech-text-dim">{t(valid ? 'tournament.setup.foot' : 'tournament.setup.footRequired')}</span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>{t('common.cancel')}</Button>
            <Button onClick={() => { void save() }} disabled={!valid || busy}>{t(editing ? 'tournament.setup.save' : 'tournament.regular.create')}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
