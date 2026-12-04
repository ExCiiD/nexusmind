import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { BestOf, Stage } from '@/lib/bracketCore'
import type { Group } from '@/lib/collab'
import type { Tournament, TournamentBundle, TournamentMatch } from '@/lib/tournaments'
import {
  TOURNAMENT_COLORS, bracketConfig, hasPools, isDouble, isWin, matchAt, ourMatches, prefillNext, roundMenu, stageFromMenu, stageLabel,
} from '@/lib/tournamentView'
import { TeamBadge, TournamentPill } from './TournamentPill'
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
    tournamentId: t.id, typed: t.name, kind: t.kind, bo: t.defaultBo, ...fromStage(next.stage),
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
 * Lot 26 · the « Tournoi » part of the event pop-up: the name (saved names with their state, « Sauvegarder »), régulier
 * / one-shot, the format and the match type pre-filled from our path, the opponent of the tournament's teams, our roster.
 */
export function TournamentFields({ b, group, draft, onChange, onNewRegular, onNewOneshot, onSaveName, roster, canManage }: {
  b: TournamentBundle
  group: Group | null
  draft: TournamentDraft
  onChange: (d: TournamentDraft) => void
  onNewRegular: (name: string) => void
  onNewOneshot: (name: string) => void
  onSaveName: (name: string) => Promise<void>
  /** Our five (lane, name, availability on the slot). */
  roster: Array<{ role: string; name: string | null; available: boolean | null }>
  canManage: boolean
}) {
  const { t, i18n } = useTranslation()
  const label = 'mb-1.5 block font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text'
  const tour = b.tournaments.find((x) => x.id === draft.tournamentId) ?? null
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const menuBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open && !menu) return undefined
    const away = (e: MouseEvent) => {
      if (open && box.current && !box.current.contains(e.target as Node)) setOpen(false)
      if (menu && menuBox.current && !menuBox.current.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open, menu])

  const q = draft.typed.trim().toLowerCase()
  const suggestions = useMemo(() => {
    const live = b.tournaments.filter((x) => x.status !== 'cancelled')
    const rows = live.map((x) => ({ id: x.id, name: x.name, color: x.color, logoPath: x.logoPath, state: `${t(`tournament.kind.${x.kind}`)} · ${t(`tournament.status.${x.status}`)}`, order: x.status === 'finished' ? 1 : 0 }))
    return rows.filter((r) => !q || r.name.toLowerCase().includes(q)).sort((a, c) => a.order - c.order || a.name.localeCompare(c.name)).slice(0, 6)
  }, [b.tournaments, q, t])
  const savedName = !!tour?.seriesId || b.series.some((s) => s.name.toLowerCase() === q && q.length > 0)
  const pick = (id: string) => {
    const x = b.tournaments.find((y) => y.id === id)
    if (!x) return
    onChange(draftFor(b, x, null, new Map()))
    setOpen(false)
  }
  const cfg = tour ? bracketConfig(tour) : null
  const rounds = cfg ? roundMenu(cfg, hasPools(tour!)) : []
  const stage = draftStage(tour, draft)
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  const weekday = (n: number) => new Date(2026, 10, 29 + n).toLocaleDateString(i18n.language, { weekday: 'long' }) // 30/11/2026 = Monday

  return (
    <div className="space-y-3" data-testid="tournament-fields">
      <section ref={box} className="relative">
        <span className={label}>{t('tournament.fields.tournament')}</span>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            {tour && <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"><TournamentPill name={tour.name} color={tour.color} logoUrl={tournamentLogoOf(tour.logoPath, group)} size={18} /></span>}
            <input
              value={draft.typed}
              onChange={(e) => { onChange({ ...emptyDraft(), kind: draft.kind, typed: e.target.value }); setOpen(true) }}
              onFocus={() => setOpen(true)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setOpen(false) } if (e.key === 'Escape') setOpen(false) }}
              placeholder={t('tournament.fields.namePlaceholder')}
              aria-label={t('tournament.fields.tournament')}
              maxLength={80}
              className={cn('h-9 w-full rounded-md border border-hextech-border-dim bg-hextech-black/60 pr-3 text-sm font-medium text-hextech-text-bright outline-none focus:border-hextech-gold', tour ? 'pl-9' : 'pl-3')}
            />
          </div>
          {savedName || tour
            ? <span className="flex shrink-0 items-center gap-1 text-xs text-hextech-green"><Check className="h-3.5 w-3.5" />{t('tournament.fields.saved')}</span>
            : canManage && draft.typed.trim() && (
              <button type="button" onClick={() => { void onSaveName(draft.typed.trim()) }}
                className="h-8 shrink-0 rounded-md border border-hextech-gold/60 px-2.5 text-xs font-semibold text-hextech-gold hover:bg-hextech-gold/10">{t('tournament.fields.save')}</button>
            )}
        </div>
        {open && suggestions.length > 0 && (
          <div role="listbox" aria-label={t('tournament.fields.savedNames')} className="absolute left-0 right-0 top-full z-30 mt-1 rounded-lg border border-hextech-border bg-hextech-dark p-1.5 shadow-xl">
            <p className="px-2 pb-1 pt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-hextech-text">{t('tournament.fields.savedNames')}</p>
            {suggestions.map((s) => (
              <button key={s.id} type="button" role="option" aria-selected={s.id === draft.tournamentId} onClick={() => pick(s.id)}
                className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-hextech-elevated', s.id === draft.tournamentId && 'bg-hextech-elevated')}>
                <TournamentPill name={s.name} color={s.color} logoUrl={tournamentLogoOf(s.logoPath, group)} size={18} />
                <b className="min-w-0 flex-1 truncate text-hextech-text-bright">{s.name}</b>
                <span className="shrink-0 text-[11px] text-hextech-text-dim">{s.state}</span>
              </button>
            ))}
            {draft.typed.trim() && <p className="px-2 pb-1 pt-1.5 text-[11px] text-hextech-text-dim">{t('tournament.fields.keepTyped', { name: draft.typed.trim() })}</p>}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="radiogroup" aria-label={t('tournament.fields.kind')}>
          {(['regular', 'oneshot'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={(tour?.kind ?? draft.kind) === k} disabled={!!tour}
              onClick={() => { onChange({ ...draft, kind: k }); if (!tour && draft.typed.trim() && canManage) (k === 'regular' ? onNewRegular : onNewOneshot)(draft.typed.trim()) }}
              className={cn('px-3 py-1.5 text-xs font-semibold', (tour?.kind ?? draft.kind) === k ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright', tour && 'cursor-default')}>
              {t(`tournament.kind.${k}`)}
            </button>
          ))}
        </div>
        {canManage && (
          <button type="button" onClick={() => onNewRegular(tour ? '' : draft.typed.trim())} className="flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline">
            <Plus className="h-3 w-3" aria-hidden />{t('tournament.fields.newRegular')}
          </button>
        )}
      </div>
      {tour?.kind === 'regular' && (
        <p className="border-l-2 border-hextech-red/70 pl-2 text-xs text-hextech-text">
          {t('tournament.fields.regularLine', { from: day(tour.startsOn), to: day(tour.endsOn), count: tour.gamesPerWeek ?? 1, bo: tour.defaultBo.toUpperCase(), day: tour.reminderWeekday ? weekday(tour.reminderWeekday) : '—' })}
        </p>
      )}
      {!tour && draft.typed.trim() && <p className="text-xs text-hextech-text-dim">{t('tournament.fields.unknownName')}</p>}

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
                          <button key={r.key} type="button" role="option" aria-selected={on} onClick={() => { onChange({ ...draft, roundFromEnd: r.roundFromEnd, prefilled: false }); setMenu(false) }}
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
                    <button key={s} type="button" role="radio" aria-checked={draft.side === s} onClick={() => onChange({ ...draft, side: s, prefilled: false })}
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
  const cur = teams.find((x) => x.id === value) ?? null
  return (
    <div className="relative">
      {cur && <TeamBadge name={cur.name} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2" />}
      <select id={id} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}
        className={cn('h-9 w-full appearance-none rounded-md border border-hextech-border-dim bg-hextech-black/60 pr-8 text-sm text-hextech-text-bright outline-none focus:border-hextech-gold', cur ? 'pl-8' : 'pl-3')}>
        <option value="">{t('tournament.fields.opponentUnknown')}</option>
        {teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-hextech-text-dim" />
    </div>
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
