import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { BestOf, Stage } from '@/lib/bracketCore'
import type { Group } from '@/lib/collab'
import type { Tournament, TournamentBundle, TournamentMatch } from '@/lib/tournaments'
import {
  TOURNAMENT_COLORS, boOf, bracketConfig, hasPools, isDouble, isWin, matchAt, missingFields, ourMatches, prefillNext, roundMenu, sortTournaments, stageFromMenu, stageLabel,
} from '@/lib/tournamentView'
import { TeamBadge, TournamentPill } from './TournamentPill'
import { TournamentSelect } from './TournamentSelect'
import { useTournamentsV2 } from './useTournamentsV2'
import { tournamentLogoOf } from './useTournaments'

/** What the « Tournoi » part of the event pop-up holds (maquettes 52-tournoi-1 and -3). */
export interface TournamentDraft {
  /** The tournament picked (null: a name typed, not created yet). */
  tournamentId: string | null
  typed: string
  kind: 'regular' | 'oneshot'
  bo: BestOf
  /** null: the pool; a number: the round from the end (0 = final). */
  roundFromEnd: number | null
  side: 'upper' | 'lower'
  opponentTeamId: string | null
  /** The match row edited (an existing match of that tournament: this slot's, or the stage's planned one). */
  matchId: string | null
  /** Pre-filled from our path (the banner). */
  prefilled: boolean
}

const fromStage = (s: Stage | null): Pick<TournamentDraft, 'roundFromEnd' | 'side'> => {
  if (!s || s.phase === 'pool') return { roundFromEnd: null, side: 'upper' }
  if (s.phase === 'single' || s.phase === 'upper') return { roundFromEnd: s.roundFromEnd, side: 'upper' }
  if (s.phase === 'lower') return { roundFromEnd: s.roundFromEnd, side: 'lower' }
  return { roundFromEnd: 0, side: 'upper' }
}

/** The draft of a tournament: the slot's match when editing, else the next match of our path. */
export function draftFor(b: TournamentBundle, t: Tournament, eventId: string | null, events: ReadonlyMap<string, { startsAt: string }>): TournamentDraft {
  const mine = ourMatches(b, t.id, events)
  const own = eventId ? b.matches.find((m) => m.calendarEventId === eventId) ?? null : null
  if (own) {
    return { tournamentId: t.id, typed: t.name, kind: t.kind, bo: own.bo, ...fromStage(own.stage), opponentTeamId: own.opponentTeamId, matchId: own.id, prefilled: false }
  }
  const next = prefillNext(t, mine)
  const planned = next.stage ? matchAt(mine.filter((m) => !m.calendarEventId && !m.result), next.stage) : null
  return {
    tournamentId: t.id, typed: t.name, kind: t.kind, bo: boOf(t, next.stage), ...fromStage(next.stage),
    opponentTeamId: planned?.opponentTeamId ?? null, matchId: planned?.id ?? null, prefilled: !!next.after || (!!next.stage && next.stage.phase !== 'pool'),
  }
}

export const emptyDraft = (): TournamentDraft => ({ tournamentId: null, typed: '', kind: 'regular', bo: 'bo3', roundFromEnd: null, side: 'upper', opponentTeamId: null, matchId: null, prefilled: false })

export function draftStage(t: Tournament | null, d: TournamentDraft): Stage | null {
  if (!t) return null
  return stageFromMenu(bracketConfig(t), d.roundFromEnd, d.side)
}

/** « Pré-rempli d'après notre parcours : SLAY a gagné son quart du winner bracket le 3 déc., … » */
export function PrefillBanner({ b, t, teamName, events }: { b: TournamentBundle; t: Tournament; teamName: string; events: ReadonlyMap<string, { startsAt: string }> }) {
  const { t: tr, i18n } = useTranslation()
  const mine = ourMatches(b, t.id, events)
  const next = prefillNext(t, mine)
  if (!next.stage || next.stage.phase === 'pool') return null
  const cfg = bracketConfig(t)
  const after = next.after
  const at = after ? (after.calendarEventId && events.get(after.calendarEventId)?.startsAt) || after.playedAt : null
  const day = at ? new Date(at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) : null
  return (
    <p className="rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs leading-5 text-hextech-text-bright" data-testid="tournament-prefill">
      {after
        ? tr(isWin(after.result) ? 'tournament.prefill.won' : 'tournament.prefill.lost', { team: teamName, stage: stageLabel(cfg, after.stage, tr), date: day ?? '', next: stageLabel(cfg, next.stage, tr) })
        : tr('tournament.prefill.first', { next: stageLabel(cfg, next.stage, tr) })}
      {' '}{tr('tournament.prefill.change')}
    </p>
  )
}

/**
 * Lot 26 · the « Tournoi » part of the event pop-up. Tournois v2 (05/12, DECISIONS « Tournois v2 »): no Régulier /
 * One-shot toggle any more — « Match de <tournoi> » for each active tournament (planned or ongoing), and « Nouveau
 * tournoi », which opens the setup dialog (with no active tournament the pop-up opens it straight away). Then the format
 * (from the tournament's format of that phase) and the match type pre-filled from our path, the opponent, our roster.
 */
export function TournamentFields({ b, group, draft, onChange, onNewTournament, onEditTournament, roster, canManage }: {
  b: TournamentBundle
  group: Group | null
  draft: TournamentDraft
  onChange: (d: TournamentDraft) => void
  /** « Nouveau tournoi »: the setup dialog. */
  onNewTournament: () => void
  /** « Compléter »: the setup dialog on that tournament. */
  onEditTournament?: (tournamentId: string) => void
  /** Our five (lane, name, availability on the slot). */
  roster: Array<{ role: string; name: string | null; available: boolean | null }>
  canManage: boolean
}) {
  const { t, i18n } = useTranslation()
  const label = 'mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text'
  const tour = b.tournaments.find((x) => x.id === draft.tournamentId) ?? null
  const [menu, setMenu] = useState(false)
  const menuBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return undefined
    const away = (e: MouseEvent) => { if (menuBox.current && !menuBox.current.contains(e.target as Node)) setMenu(false) }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [menu])

  const active = useMemo(() => sortTournaments(b.tournaments).active, [b.tournaments])
  const pick = (id: string) => {
    const x = b.tournaments.find((y) => y.id === id)
    if (x) onChange(draftFor(b, x, null, new Map()))
  }
  const cfg = tour ? bracketConfig(tour) : null
  const rounds = cfg ? roundMenu(cfg, hasPools(tour!)) : []
  const stage = draftStage(tour, draft)
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  const weekday = (n: number) => new Date(2026, 10, 29 + n).toLocaleDateString(i18n.language, { weekday: 'long' }) // 30/11/2026 = Monday
  const serverV2 = useTournamentsV2()
  const missing = tour ? missingFields(tour, serverV2) : []
  const setRound = (roundFromEnd: number | null, side: 'upper' | 'lower') => {
    if (!tour || !cfg) return
    onChange({ ...draft, roundFromEnd, side, bo: boOf(tour, stageFromMenu(cfg, roundFromEnd, side)), prefilled: false })
  }
  const tourLine = tour ? [
    t('tournament.fields.datesLine', { from: day(tour.startsOn), to: day(tour.endsOn) }),
    tour.kind === 'regular' && tour.gamesPerWeek ? t('tournament.fields.perWeekLine', { count: tour.gamesPerWeek, bo: tour.defaultBo.toUpperCase() }) : null,
    tour.kind === 'regular' && tour.reminderWeekday ? t('tournament.fields.reminderLine', { day: weekday(tour.reminderWeekday) }) : null,
  ].filter(Boolean).join(' · ') : ''

  return (
    <div className="space-y-3" data-testid="tournament-fields">
      <section>
        <span className={label}>{t('tournament.fields.tournament')}</span>
        {tour ? (
          <div className="flex items-center gap-2 rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-2.5 py-2">
            <TournamentPill name={tour.name} color={tour.color} logoUrl={tournamentLogoOf(tour.logoPath, group)} size={22} />
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm text-hextech-text-bright">{t('tournament.fields.matchOf', { name: tour.name })}</b>
              <span className="block truncate text-[11px] text-hextech-text-dim">{t(`tournament.kind.${tour.kind}`)} · {t(`tournament.status.${tour.status}`)} · {tourLine}</span>
            </div>
            {(active.length > 1 || canManage) && (
              <button type="button" onClick={() => onChange(emptyDraft())} className="shrink-0 text-xs font-semibold text-hextech-gold hover:underline">{t('tournament.fields.change')}</button>
            )}
          </div>
        ) : (
          <div className="space-y-1.5" role="listbox" aria-label={t('tournament.fields.tournament')}>
            {active.map((x) => (
              <button key={x.id} type="button" role="option" aria-selected={false} onClick={() => pick(x.id)}
                className="flex w-full items-center gap-2 rounded-md border border-hextech-border-dim px-2.5 py-2 text-left hover:border-hextech-gold/60 hover:bg-hextech-elevated">
                <TournamentPill name={x.name} color={x.color} logoUrl={tournamentLogoOf(x.logoPath, group)} size={20} />
                <b className="min-w-0 flex-1 truncate text-sm text-hextech-text-bright">{t('tournament.fields.matchOf', { name: x.name })}</b>
                {missingFields(x, serverV2).length > 0 && <span className="shrink-0 rounded-full border border-hextech-gold/50 px-1.5 text-[10px] text-hextech-gold">{t('tournament.missing.badge')}</span>}
                <span className="shrink-0 text-[11px] text-hextech-text-dim">{t(`tournament.kind.${x.kind}`)} · {t(`tournament.status.${x.status}`)}</span>
              </button>
            ))}
            {canManage ? (
              <button type="button" onClick={onNewTournament} data-testid="tournament-new"
                className="flex w-full items-center justify-center gap-1 rounded-md border border-dashed border-hextech-gold/60 px-2.5 py-2 text-sm font-semibold text-hextech-gold hover:bg-hextech-gold/10">
                <Plus className="h-3.5 w-3.5" aria-hidden />{t('tournament.fields.newTournament')}
              </button>
            ) : active.length === 0 && <p className="rounded-md border border-hextech-border-dim px-3 py-2 text-xs text-hextech-text-dim">{t('tournament.fields.noActive')}</p>}
          </div>
        )}
        {tour && missing.length > 0 && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-hextech-text-dim">
            {t('tournament.missing.line', { fields: missing.map((m) => t(`tournament.missing.${m}`)).join(', ') })}
            {canManage && onEditTournament && <button type="button" onClick={() => onEditTournament(tour.id)} className="font-semibold text-hextech-gold hover:underline">{t('tournament.missing.complete')}</button>}
          </p>
        )}
      </section>

      {tour && cfg && (
        <>
          <section>
            <span className={label}>{t('tournament.fields.format')} {draft.prefilled && <Prefilled />}</span>
            <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="radiogroup" aria-label={t('tournament.fields.format')}>
              {(['bo1', 'bo3', 'bo5'] as const).map((bo) => (
                <button key={bo} type="button" role="radio" aria-checked={draft.bo === bo} onClick={() => onChange({ ...draft, bo })}
                  className={cn('flex-1 py-1.5 text-xs font-semibold uppercase', draft.bo === bo ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>{bo.toUpperCase()}</button>
              ))}
            </div>
          </section>
          <section>
            <span className={label}>{t('tournament.fields.matchType')} {draft.prefilled && <Prefilled />}</span>
            <div className="flex flex-wrap items-center gap-2">
              <div ref={menuBox} className="relative">
                <button type="button" onClick={() => setMenu((v) => !v)} aria-haspopup="listbox" aria-expanded={menu}
                  className="flex h-8 min-w-[150px] items-center justify-between gap-2 rounded-md border border-hextech-border-dim px-2.5 text-xs font-semibold text-hextech-text-bright hover:border-hextech-border">
                  {draft.roundFromEnd === null ? t('tournament.stage.pool') : t(`tournament.roundMenu.${draft.roundFromEnd}`)}<ChevronDown className="h-3.5 w-3.5" aria-hidden />
                </button>
                {menu && (
                  <div role="listbox" aria-label={t('tournament.fields.matchType')} className="absolute left-0 top-full z-30 mt-1 w-[320px] rounded-lg border border-hextech-border bg-hextech-dark p-1.5 shadow-xl">
                    <p className="px-2 pb-1 pt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text">{t('tournament.fields.matchType')}</p>
                    <div className="grid grid-cols-2 gap-0.5">
                      {rounds.map((r) => {
                        const on = r.roundFromEnd === draft.roundFromEnd
                        return (
                          <button key={r.key} type="button" role="option" aria-selected={on} onClick={() => { setRound(r.roundFromEnd, draft.side); setMenu(false) }}
                            className={cn('rounded-md px-2 py-1.5 text-left text-sm hover:bg-hextech-elevated', on ? 'bg-hextech-elevated text-hextech-text-bright' : 'text-hextech-text')}>
                            {r.roundFromEnd === null ? <>{t('tournament.stage.pool')} <span className="text-[10px] text-hextech-text-dim">{t('tournament.fields.noSide')}</span></> : t(`tournament.roundMenu.${r.roundFromEnd}`)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
              {isDouble(tour) && draft.roundFromEnd !== null && (
                <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="radiogroup" aria-label={t('tournament.fields.side')}>
                  {(['upper', 'lower'] as const).map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={draft.side === s} onClick={() => setRound(draft.roundFromEnd, s)}
                      className={cn('px-3 py-1.5 text-xs font-semibold', draft.side === s ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>
                      {t(`tournament.side.${s}`)}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {stage && <p className="mt-1 text-[11px] text-hextech-text-dim">{stageLabel(cfg, stage, t)}</p>}
          </section>
          <section>
            <label className={label} htmlFor="tournament-opponent">{t('tournament.fields.opponent')}</label>
            <OpponentSelect id="tournament-opponent" b={b} tournamentId={tour.id} value={draft.opponentTeamId} onChange={(id) => onChange({ ...draft, opponentTeamId: id })} />
          </section>
        </>
      )}

      <section>
        <span className={label}>{t('tournament.fields.roster')}</span>
        <div className="grid grid-cols-5 gap-1.5">
          {roster.map((r) => (
            <div key={r.role} className="min-w-0 rounded-md border border-hextech-border-dim px-2 py-1.5">
              <p className="text-[10px] text-hextech-text-dim">{t(`team.pool.board.role.${r.role.toUpperCase()}`, { defaultValue: r.role })}</p>
              <p className="truncate text-xs font-semibold text-hextech-text-bright">{r.name ?? '—'}</p>
              <p className={cn('text-[10px]', r.available === true ? 'text-hextech-green' : r.available === false ? 'text-grave' : 'text-hextech-text-dim')}>
                {r.available === true ? t('planning.popup.oneOnOne.available') : r.available === false ? t('planning.popup.oneOnOne.unavailable') : '—'}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function Prefilled() {
  const { t } = useTranslation()
  return <span className="ml-1 rounded-full border border-hextech-gold/60 px-1.5 py-px font-sans text-[10px] normal-case tracking-normal text-hextech-gold">{t('tournament.fields.prefilled')}</span>
}

/** The opponent, among the tournament's teams (« à indiquer quand tu le connais »). */
export function OpponentSelect({ id, b, tournamentId, value, onChange, disabled }: {
  id?: string
  b: TournamentBundle
  tournamentId: string
  value: string | null
  onChange: (id: string | null) => void
  disabled?: boolean
}) {
  const { t } = useTranslation()
  const teams = b.teams.filter((x) => x.tournamentId === tournamentId)
  return (
    <TournamentSelect id={id} value={value} onChange={onChange} disabled={disabled} noneLabel={t('tournament.fields.opponentUnknown')} className="h-9 w-full text-sm"
      options={teams.map((x) => ({ value: x.id, label: <span className="flex items-center gap-1.5"><TeamBadge name={x.name} />{x.name}</span> }))} />
  )
}

/**
 * Saves the match of a slot: the « Tournoi » event exists (eventId); its tournament_matches row is created or updated
 * with the stage, the opponent and the format. A branch prepared without a slot (opponent picked in « Notre parcours »)
 * is reused.
 */
export async function saveTournamentMatch(t: Tournament, draft: TournamentDraft, eventId: string, existing: TournamentMatch | null): Promise<string> {
  return window.api.tournamentSaveMatch(t.id, existing?.id ?? draft.matchId, {
    calendarEventId: eventId, stage: draftStage(t, draft), opponentTeamId: draft.opponentTeamId, bo: draft.bo,
  })
}

/** A colour for a name typed and saved without its dialog (the first of the 8). */
export const DEFAULT_TOURNAMENT_COLOR = TOURNAMENT_COLORS[0]
