import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Check, ExternalLink, Pencil, Plus, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/useToast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { Stage, Next } from '@/lib/bracketCore'
import { afterPools } from '@/lib/bracketCore'
import type { MatchResult, Tournament, TournamentBundle, TournamentMatch, TournamentOtherMatch } from '@/lib/tournaments'
import {
  boOf, bracketConfig, branches, bracketMatches, endLabel, finalPlaceLabel, hasPools, isLoss, isQualified, isWin, matchAt, matchDate, opggPlayerUrl, ourMatches,
  poolRecord, poolsOutPlace, prefillNext, safeOpgg, sameStage, stageLabel, teamById,
} from '@/lib/tournamentView'
import { formatTime } from '@/lib/clockFormat'
import { useClockMode } from '@/hooks/useClockFormat'
import { OpponentSelect } from './TournamentFields'
import { TeamBadge, TournamentPill } from './TournamentPill'
import { tournamentErrorKey } from './TournamentSetupDialog'
import { invalidateTournaments, tournamentLogoOf } from './useTournaments'
import { LineArt } from '@/components/art/LineArt'
import { TeamCrest } from '@/components/art/LineArt'
import { TournamentBannerFrame } from '@/components/art/TournamentBannerFrame'
import { AwardCardsDialog } from '@/components/TournamentCards/AwardCardsDialog'
import { ChoiceRail } from '@/components/ui/game-controls'
import { TournamentSelect } from './TournamentSelect'
import { useTournamentCardsReady } from '@/components/TournamentCards/TournamentCardsPanel'

export type TournamentTab = 'pool' | 'path' | 'bracket'

/**
 * Lot 26 · the tournament's window (maquettes 52-tournoi-7, -7b, -9; Révision 2): « Notre parcours » by default — our
 * steps (pool, our bracket matches, the next one, what follows), the next opponent with its 5 players and their OP.GG,
 * « Si victoire » / « Si défaite » pre-filled; « Poule » (our pool matches, « Qualifiée » / « Éliminée »); « Bracket
 * complet » only once the manager filled it (optional, the other teams' matches).
 */
export function TournamentWindow({ open, onOpenChange, group, bundle, tournamentId, initialTab, events, teamName, canManage, onPlan, onShowEvent, onEdit }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: Group
  bundle: TournamentBundle
  tournamentId: string | null
  initialTab?: TournamentTab
  /** Slots of the tournament (start times). */
  events: ReadonlyMap<string, { startsAt: string }>
  teamName: string
  canManage: boolean
  /** « Planifier » a stage: the event pop-up pre-filled. */
  onPlan: (t: Tournament, stage: Stage | null) => void
  onShowEvent: (eventId: string) => void
  /** Tournois v2: « Modifier » the tournament (the setup dialog), for its managers. */
  onEdit?: (tournamentId: string) => void
}) {
  const { t, i18n } = useTranslation()
  const tour = bundle.tournaments.find((x) => x.id === tournamentId) ?? null
  const mine = useMemo(() => (tour ? ourMatches(bundle, tour.id, events) : []), [bundle, tour, events])
  const others = bundle.otherMatches.filter((m) => m.tournamentId === tournamentId)
  const [tab, setTab] = useState<TournamentTab>('path')
  const [showBracket, setShowBracket] = useState(false)
  useEffect(() => {
    if (!open || !tour) return
    setShowBracket(others.length > 0)
    setTab(initialTab ?? (tour.status !== 'finished' && hasPools(tour) && !isQualified(mine) && mine.some((m) => m.stage?.phase === 'pool') ? 'pool' : 'path'))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the tab is picked when the window opens
  }, [open, tournamentId])
  if (!tour) return null
  const tabs: TournamentTab[] = [...(hasPools(tour) ? ['pool' as const] : []), 'path', ...(showBracket ? ['bracket' as const] : [])]
  const kicker = [tour.name, tour.defaultBo.toUpperCase()].join(' · ')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] w-[96vw] max-w-[1180px] overflow-y-auto p-5 [&>button.absolute]:hidden" data-testid="tournament-window">
        <TournamentBannerFrame testId="tournament-window-banner" className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-3">
            <TournamentPill name={tour.name} color={tour.color} logoUrl={tournamentLogoOf(tour.logoPath, group)} size={36} />
            <div>
              <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-hextech-gold">{kicker}</DialogDescription>
              <DialogTitle className="mt-0.5 font-condensed text-3xl font-extrabold uppercase leading-none text-hextech-text-bright">{t(`tournament.window.${tab}`)}</DialogTitle>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex overflow-hidden rounded-md border border-hextech-border-dim" role="tablist" aria-label={t('tournament.window.tabs')}>
              {tabs.map((id) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                  className={cn('px-3 py-1.5 text-xs font-semibold', tab === id ? 'bg-hextech-gold/15 text-hextech-gold' : 'text-hextech-text hover:text-hextech-text-bright')}>
                  {t(`tournament.window.tab.${id}`)}
                </button>
              ))}
            </div>
            {canManage && onEdit && tour.status !== 'finished' && (
              <Button size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => onEdit(tour.id)}><Pencil className="h-3.5 w-3.5" aria-hidden />{t('tournament.setup.edit')}</Button>
            )}
            <button type="button" onClick={() => onOpenChange(false)} aria-label={t('common.close')} className="rounded p-1 text-hextech-text hover:text-hextech-text-bright"><X className="h-4 w-4" /></button>
          </div>
        </TournamentBannerFrame>
        {tab === 'path' && <PathTab group={group} b={bundle} tour={tour} mine={mine} events={events} teamName={teamName} canManage={canManage}
          onPlan={onPlan} onShowEvent={onShowEvent} onBracket={() => { setShowBracket(true); setTab('bracket') }} locale={i18n.language} />}
        {tab === 'pool' && <PoolTab group={group} b={bundle} tour={tour} mine={mine} events={events} canManage={canManage} onDone={(q) => setTab(q ? 'path' : 'pool')} onCancel={() => onOpenChange(false)} />}
        {tab === 'bracket' && <BracketTab group={group} b={bundle} tour={tour} mine={mine} others={others} events={events} teamName={teamName} canManage={canManage} />}
      </DialogContent>
    </Dialog>
  )
}

// ── Notre parcours ────────────────────────────────────────────────────────────────────────────────────────────────

function PathTab({ group: _group, b, tour, mine, events, teamName, canManage, onPlan, onShowEvent, onBracket, locale }: {
  group: Group; b: TournamentBundle; tour: Tournament; mine: TournamentMatch[]; events: ReadonlyMap<string, { startsAt: string }>; teamName: string
  canManage: boolean; onPlan: (t: Tournament, stage: Stage | null) => void; onShowEvent: (id: string) => void; onBracket: () => void; locale: string
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const navigate = useNavigate()
  const clock = useClockMode()
  const cfg = bracketConfig(tour)
  const pool = poolRecord(mine)
  const played = bracketMatches(mine).filter((m) => m.result)
  const upcoming = bracketMatches(mine).filter((m) => !m.result)
  const prefill = prefillNext(tour, mine)
  // The next match: the first bracket match without a result (planned or not); else the pre-filled stage to plan.
  const next = upcoming.find((m) => m.calendarEventId) ?? upcoming[0] ?? null
  const nextStageOf = next?.stage ?? (prefill.stage && prefill.stage.phase !== 'pool' ? prefill.stage : null)
  const br = nextStageOf ? branches(tour, nextStageOf) : null
  const [editing, setEditing] = useState<string | null>(null)
  // 07/12 tournament cards: the manager confirms or changes the MVP right after the close.
  const [awardOpen, setAwardOpen] = useState(false)
  const cardsReady = useTournamentCardsReady()
  const when = (m: TournamentMatch | null) => {
    const at = m ? matchDate(m, events) : null
    return at ? `${new Date(at).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })} · ${formatTime(new Date(at), clock)}` : null
  }
  const opp = teamById(b.teams, next?.opponentTeamId)
  const lastVs = opp ? mine.filter((m) => m.opponentTeamId === opp.id && m.result && m.id !== next?.id).pop() : null

  const saveBranch = async (stage: Stage, opponentTeamId: string | null) => {
    try {
      const existing = matchAt(mine.filter((m) => !m.result), stage)
      await window.api.tournamentSaveMatch(tour.id, existing?.id ?? null, { stage, opponentTeamId, bo: existing?.bo ?? boOf(tour, stage) })
      invalidateTournaments(tour.groupId)
    } catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }
  const setOpponent = async (m: TournamentMatch, opponentTeamId: string | null) => {
    try {
      await window.api.tournamentSaveMatch(tour.id, m.id, { opponentTeamId, stage: m.stage, bo: m.bo, calendarEventId: m.calendarEventId })
      invalidateTournaments(tour.groupId)
    } catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }

  // The steps (maquette 52-7): the pool, our played matches, the next one, what follows, the final.
  type Step = { key: string; title: string; body: React.ReactNode; state: 'done' | 'next' | 'branch' | 'later' }
  const steps: Step[] = []
  if (hasPools(tour)) {
    steps.push({ key: 'pool', state: isQualified(mine) ? 'done' : 'next', title: t('tournament.stage.pool'), body: (
      <>
        <p className={cn('text-sm font-semibold', isQualified(mine) ? 'text-hextech-green' : 'text-hextech-text-bright')}>{isQualified(mine) ? t('tournament.pool.qualified') : t('tournament.pool.ongoing')}</p>
        <p className="text-xs text-hextech-text">{`${t('tournament.pool.wins', { count: pool.wins })} · ${t('tournament.pool.losses', { count: pool.losses })}`}</p>
      </>
    ) })
  }
  for (const m of played) {
    const team = teamById(b.teams, m.opponentTeamId)
    steps.push({ key: m.id, state: 'done', title: stageLabel(cfg, m.stage, t), body: (
      <>
        <p className="flex items-center gap-1.5 text-sm font-semibold text-hextech-text-bright">{team && <TeamBadge name={team.name} />}{team?.name ?? t('tournament.fields.opponentUnknown')}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={cn('rounded px-1.5 font-semibold', isWin(m.result) ? 'bg-hextech-green/20 text-hextech-green' : 'bg-hextech-red/20 text-hextech-red')}>{t(isWin(m.result) ? 'tournament.result.win' : 'tournament.result.loss')}</span>
          {m.ourScore !== null && m.theirScore !== null && <b className="text-hextech-text-bright">{m.ourScore}–{m.theirScore}</b>}
          <span className="text-hextech-text-dim">{when(m)?.split(' · ')[0]}</span>
        </p>
        {canManage && <button type="button" onClick={() => setEditing(m.id)} className="mt-0.5 text-xs font-semibold text-hextech-gold hover:underline">{t('tournament.path.fix')}</button>}
      </>
    ) })
  }
  if (nextStageOf) {
    steps.push({ key: 'next', state: 'next', title: stageLabel(cfg, nextStageOf, t), body: (
      <>
        <span className="w-fit rounded-full bg-hextech-gold px-1.5 text-[10px] font-semibold text-hextech-black">{t('tournament.path.nextMatch')}</span>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-hextech-text-bright">{opp && <TeamBadge name={opp.name} />}{opp?.name ?? t('tournament.fields.opponentUnknown')}</p>
        <p className="text-xs text-hextech-text">{when(next) ?? t('tournament.path.toPlan')} · {(next?.bo ?? boOf(tour, nextStageOf)).toUpperCase()}</p>
      </>
    ) })
  }
  if (br) {
    steps.push({ key: 'branch', state: 'branch', title: t('tournament.path.nextStep'), body: (
      <>
        {br.win && <p className="text-xs"><span className="text-hextech-green">{t('tournament.path.ifWin')}</span> : {nextText(br.win, cfg, t)}</p>}
        {br.loss && <p className="mt-0.5 text-xs"><span className="text-grave">{t('tournament.path.ifLoss')}</span> : {nextText(br.loss, cfg, t)}</p>}
      </>
    ) })
  }
  if (prefill.end) {
    steps.push({ key: 'end', state: 'done', title: t('tournament.path.end'), body: <p className="text-sm font-semibold text-hextech-gold">{endLabel(prefill.end, t)}</p> })
  } else {
    steps.push({ key: 'final', state: 'later', title: cfg.format === 'double' ? t('tournament.stage.grandFinal') : t('tournament.round.final'), body: <p className="text-xs text-hextech-text-dim">{t('tournament.path.tbd')}{cfg.format === 'double' && !tour.grandFinalReset ? ` · ${t('tournament.path.noReset')}` : ''}</p> })
  }

  const finish = async (n: Next) => {
    if (n.kind === 'match') return
    try {
      const [from, to] = n.kind === 'champion' ? [1, 1] : [n.placeFrom, n.placeTo]
      await window.api.tournamentFinish(tour.id, from, to)
      invalidateTournaments(tour.groupId)
      toast({ title: t('tournament.path.finished', { place: endLabel(n, t) }), variant: 'gold' })
      setAwardOpen(true)
    } catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }

  return (
    <div className="space-y-3" data-testid="tournament-path">
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(steps.length, 6)}, minmax(0, 1fr))` }}>
        {steps.slice(-6).map((s, i) => (
          <li key={s.key} className={cn('relative flex min-h-[104px] flex-col rounded-lg border p-2.5',
            s.state === 'done' ? 'border-hextech-green/50' : s.state === 'next' ? 'border-hextech-gold bg-hextech-gold/5 shadow-[0_0_0_1px_var(--brand)]' : s.state === 'branch' ? 'border-dashed border-hextech-gold/60' : 'border-hextech-border-dim')}>
            <div className="mb-1 flex items-start justify-between gap-1">
              <p className="font-condensed text-sm font-extrabold uppercase leading-tight text-hextech-text-bright">{s.title}</p>
              {s.state === 'done' ? <Check className="h-4 w-4 shrink-0 rounded-full border border-hextech-green p-0.5 text-hextech-green" aria-hidden />
                : <span className={cn('flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold', s.state === 'next' ? 'border-hextech-gold bg-hextech-gold text-hextech-black' : 'border-hextech-text-dim text-hextech-text-dim')}>{i + 1}</span>}
            </div>
            {s.body}
          </li>
        ))}
      </ol>
      {editing && <ResultEditor match={mine.find((m) => m.id === editing)!} tour={tour} onClose={() => setEditing(null)} />}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="rounded-lg border border-hextech-border-dim p-3">
          {nextStageOf ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-hextech-text">
                <span className="font-condensed text-sm font-extrabold uppercase text-hextech-text-bright">{t('tournament.path.nextMatch')}</span>
                {when(next) ?? t('tournament.path.toPlan')} · {(next?.bo ?? boOf(tour, nextStageOf)).toUpperCase()} · {stageLabel(cfg, nextStageOf, t)}
              </p>
              {opp ? (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <TeamCrest teamKey={opp.id ?? opp.name} size={48} />
                    <b className="font-condensed text-2xl uppercase text-hextech-text-bright">{opp.name}</b>
                    <span className="text-xs text-hextech-text-dim">{t('tournament.oneshot.visibleAll')}</span>
                    {safeOpgg(opp.opggUrl) && <a href={safeOpgg(opp.opggUrl)!} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline">{t('tournament.oneshot.teamOpgg')}<ExternalLink className="h-3 w-3" aria-hidden /></a>}
                  </div>
                  <ul className="mt-1.5 divide-y divide-hextech-border-dim text-sm">
                    {opp.players.map((p) => (
                      <li key={p.riotId} className="flex items-center gap-3 py-2">
                        <span className="w-16 shrink-0 text-xs text-hextech-text-dim">{t(`team.pool.board.role.${p.role}`, { defaultValue: p.role })}</span>
                        <b className="min-w-0 flex-1 truncate text-hextech-text-bright">{p.riotId}</b>
                        <a href={opggPlayerUrl(p.riotId)} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline">OP.GG<ExternalLink className="h-3 w-3" aria-hidden /></a>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className="mt-3 space-y-1.5">
                  <p className="text-sm text-hextech-text">{t('tournament.path.noOpponent')}</p>
                  {canManage && next && <OpponentSelect b={b} tournamentId={tour.id} value={null} onChange={(id) => { void setOpponent(next, id) }} />}
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-2 text-xs">
                <span className="text-hextech-text-dim">{lastVs ? t('tournament.path.lastVs', { result: t(isWin(lastVs.result) ? 'tournament.result.win' : 'tournament.result.loss'), score: lastVs.ourScore !== null ? `${lastVs.ourScore}–${lastVs.theirScore}` : '' }) : t('tournament.path.lastVsNone')}</span>
                <div className="flex gap-1.5">
                  {next?.calendarEventId
                    ? <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onShowEvent(next.calendarEventId!)}>{t('tournament.path.showPlanning')}</Button>
                    : canManage && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onPlan(tour, nextStageOf)}>{t('tournament.path.plan')}</Button>}
                  <Button size="sm" variant="outline" className="h-7 border-hextech-gold/60 text-xs text-hextech-gold" onClick={() => navigate('/coaching?tab=draft')}>{t('tournament.path.prepareDraft')}</Button>
                </div>
              </div>
            </>
          ) : tour.status === 'finished' && !prefill.end ? (
            <div className="space-y-2" data-testid="tournament-finished">
              <p className="font-condensed text-xl font-extrabold uppercase text-hextech-gold">{finalPlaceLabel(tour, t) ?? t('tournament.end.unknown')}</p>
              <p className="text-xs text-hextech-text-dim">{t('tournament.path.finishedNote')}</p>
              {canManage && cardsReady && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAwardOpen(true)}>{t('tournamentCards.award.button')}</Button>}
              {canManage && <AwardCardsDialog open={awardOpen} onOpenChange={setAwardOpen} tournament={tour} />}
            </div>
          ) : prefill.end ? (
            <div className="space-y-2">
              <p className="font-condensed text-xl font-extrabold uppercase text-hextech-gold">{endLabel(prefill.end, t)}</p>
              {tour.status !== 'finished' && canManage && <Button size="sm" onClick={() => { void finish(prefill.end!) }}>{t('tournament.path.finish')}</Button>}
              {tour.status === 'finished' && <p className="text-xs text-hextech-text-dim">{t('tournament.path.finishedNote')}</p>}
              {tour.status === 'finished' && canManage && cardsReady && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAwardOpen(true)}>{t('tournamentCards.award.button')}</Button>}
              {canManage && <AwardCardsDialog open={awardOpen} onOpenChange={setAwardOpen} tournament={tour} />}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-2 text-center">
              <LineArt id="empty-tournament" size={88} />
              <p className="text-sm text-hextech-text">{hasPools(tour) && !isQualified(mine) ? t('tournament.path.inPools') : t('tournament.path.empty')}</p>
              {canManage && <Button size="sm" onClick={() => onPlan(tour, prefill.stage)}>{t('tournament.path.planFirst')}</Button>}
            </div>
          )}
        </section>

        <div className="space-y-3">
          {br && (['win', 'loss'] as const).map((o) => {
            const n = br[o]
            if (!n) return null
            const branchMatch = n.kind === 'match' ? matchAt(mine.filter((m) => !m.result), n.stage) : null
            return (
              <section key={o} className={cn('rounded-lg border p-3', o === 'win' ? 'border-hextech-green/50' : 'border-hextech-gold/40')}>
                <p className={cn('font-mono text-[11px] font-semibold uppercase tracking-[0.12em]', o === 'win' ? 'text-hextech-green' : 'text-grave')}>{t(o === 'win' ? 'tournament.path.ifWinTitle' : 'tournament.path.ifLossTitle')}</p>
                <p className="mt-1 font-condensed text-xl font-extrabold uppercase leading-tight text-hextech-text-bright">{nextText(n, cfg, t)}</p>
                {n.kind === 'match' && (
                  <>
                    <p className="text-xs text-hextech-text">{when(branchMatch) ?? t('tournament.path.toPlan')} · {(branchMatch?.bo ?? boOf(tour, n.stage)).toUpperCase()}</p>
                    <label className="mt-2 block text-xs text-hextech-text-dim" htmlFor={`branch-${o}`}>{t('tournament.fields.opponent')}</label>
                    <OpponentSelect id={`branch-${o}`} b={b} tournamentId={tour.id} value={branchMatch?.opponentTeamId ?? null} disabled={!canManage}
                      onChange={(id) => { void saveBranch(n.stage, id) }} />
                  </>
                )}
              </section>
            )
          })}
          <section className="rounded-lg border border-dashed border-hextech-gold/50 p-3">
            <p className="text-sm"><b className="text-hextech-text-bright">{t('tournament.path.fullBracket')}</b> <span className="text-xs text-hextech-text-dim">· {t('tournament.path.optional')}</span></p>
            <p className="mt-1 text-xs text-hextech-text">{t('tournament.path.fullBracketHint')}</p>
            <Button size="sm" variant="outline" className="mt-2 h-7 border-hextech-gold/60 text-xs text-hextech-gold" onClick={onBracket}>{t('tournament.path.fillBracket')}</Button>
          </section>
        </div>
      </div>
      <p className="sr-only">{teamName}</p>
    </div>
  )
}

function nextText(n: Next, cfg: ReturnType<typeof bracketConfig>, t: (k: string, o?: Record<string, unknown>) => string): string {
  return n.kind === 'match' ? stageLabel(cfg, n.stage, t) : endLabel(n, t)
}

/** « Corriger » a played match: the result and, optionally, the score. */
function ResultEditor({ match, tour, onClose }: { match: TournamentMatch; tour: Tournament; onClose: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [result, setResult] = useState<MatchResult | null>(match.result)
  const [ours, setOurs] = useState<string>(match.ourScore?.toString() ?? '')
  const [theirs, setTheirs] = useState<string>(match.theirScore?.toString() ?? '')
  const apply = async () => {
    try {
      await window.api.tournamentSetResult(match.id, result, ours === '' ? null : Number(ours), theirs === '' ? null : Number(theirs))
      invalidateTournaments(tour.groupId)
      onClose()
    } catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }
  const num = 'h-8 w-12 rounded-md border border-hextech-border-dim bg-hextech-black/60 text-center text-sm text-hextech-text-bright outline-none focus:border-hextech-gold'
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-hextech-gold/60 bg-hextech-gold/5 p-2 text-xs" data-testid="result-editor">
      <b className="text-hextech-text-bright">{t('tournament.path.fixTitle')}</b>
      <ChoiceRail<MatchResult> size="sm" label={t('tournament.path.fixTitle')} value={(result ?? '') as MatchResult} onChange={setResult}
        options={(['win', 'loss', 'forfeit_win', 'forfeit_loss'] as const).map((r) => ({ id: r, label: t(`tournament.result.${r}`) }))} />
      <input className={num} inputMode="numeric" value={ours} onChange={(e) => setOurs(e.target.value.replace(/\D/g, '').slice(0, 1))} aria-label={t('tournament.result.ours')} />
      <span>–</span>
      <input className={num} inputMode="numeric" value={theirs} onChange={(e) => setTheirs(e.target.value.replace(/\D/g, '').slice(0, 1))} aria-label={t('tournament.result.theirs')} />
      <Button size="sm" className="h-7" onClick={() => { void apply() }}>{t('tournament.path.apply')}</Button>
      <Button size="sm" variant="ghost" className="h-7" onClick={onClose}>{t('common.cancel')}</Button>
    </div>
  )
}

// ── Poule ─────────────────────────────────────────────────────────────────────────────────────────────────────────

function PoolTab({ group, b, tour, mine, events, canManage, onDone, onCancel }: {
  group: Group; b: TournamentBundle; tour: Tournament; mine: TournamentMatch[]; events: ReadonlyMap<string, { startsAt: string }>
  canManage: boolean; onDone: (qualified: boolean) => void; onCancel: () => void
}) {
  const { t, i18n } = useTranslation()
  const { toast } = useToast()
  const pool = mine.filter((m) => m.stage?.phase === 'pool')
  const rec = poolRecord(mine)
  const qualified = isQualified(mine)
  const [choice, setChoice] = useState<'in' | 'out' | null>(qualified ? 'in' : null)
  const [place, setPlace] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [awardOpen, setAwardOpen] = useState(false)
  const cardsReady = useTournamentCardsReady()
  const finished = tour.status === 'finished'
  const cfg = bracketConfig(tour)
  const validate = async () => {
    if (!choice) return
    setBusy(true)
    try {
      if (choice === 'in' && !qualified) {
        const n = afterPools(cfg, true)
        if (n.kind === 'match') await window.api.tournamentSaveMatch(tour.id, null, { stage: n.stage, bo: boOf(tour, n.stage) })
      } else if (choice === 'out') {
        // Audit B1: no place given → closed as « Éliminée en poule » (poolsOutPlace).
        const range = place ? { from: place, to: place } : poolsOutPlace(tour)
        await window.api.tournamentFinish(tour.id, range.from, range.to)
        invalidateTournaments(tour.groupId)
        toast({ title: t('tournament.path.finished', { place: place ? endLabel(place === 1 ? { kind: 'champion' } as Next : { kind: 'out', placeFrom: place, placeTo: place } as Next, t) : t('tournament.end.poolsOut') }), variant: 'gold' })
        if (canManage) setAwardOpen(true)
        return
      }
      invalidateTournaments(tour.groupId)
      onDone(choice === 'in')
    } catch (err) {
      toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' })
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3" data-testid="tournament-pool">
      <div className="grid gap-4 md:grid-cols-2">
        <section>
          <p className="mb-1.5 text-xs text-hextech-text">{t('tournament.pool.ours', { team: group.name })}</p>
          <ul className="space-y-1.5">
            {pool.map((m, i) => {
              const team = teamById(b.teams, m.opponentTeamId)
              const at = matchDate(m, events)
              return (
                <li key={m.id} className="flex items-center gap-3 rounded-md border border-hextech-border-dim px-3 py-2 text-sm">
                  <b className="w-14 shrink-0 text-hextech-text-bright">{t('tournament.organize.gameN', { n: i + 1 })}</b>
                  <span className="w-24 shrink-0 text-xs text-hextech-text-dim">{at ? new Date(at).toLocaleDateString(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }) : '—'}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-hextech-text-bright">{team && <TeamBadge name={team.name} />}{team?.name ?? t('tournament.fields.opponentUnknown')}</span>
                  {m.result && <span className={cn('rounded px-1.5 text-xs font-semibold', isWin(m.result) ? 'bg-hextech-green/20 text-hextech-green' : 'bg-hextech-red/20 text-hextech-red')}>{t(isWin(m.result) ? 'tournament.result.win' : 'tournament.result.loss')}</span>}
                  <b className="w-8 text-right tabular-nums text-hextech-text-bright">{m.ourScore !== null && m.theirScore !== null ? `${m.ourScore}–${m.theirScore}` : ''}</b>
                </li>
              )
            })}
            {pool.length === 0 && <li className="text-xs text-hextech-text-dim">{t('tournament.pool.none')}</li>}
          </ul>
          <div className="mt-2 flex items-center justify-between border-t border-hextech-border-dim pt-2 text-sm">
            <b className="text-hextech-text-bright">{t('tournament.pool.balance')}</b>
            <b className="text-hextech-text-bright">{`${t('tournament.pool.wins', { count: rec.wins })} · ${t('tournament.pool.losses', { count: rec.losses })}`}</b>
          </div>
          <p className="mt-1 text-xs text-hextech-text-dim">{t('tournament.pool.othersHidden')}</p>
        </section>
        <section>
          <p className="mb-1.5 text-xs text-hextech-text">{t('tournament.pool.qualification')}</p>
          <div className="grid grid-cols-2 gap-2">
            {(['in', 'out'] as const).map((c) => (
              <button key={c} type="button" disabled={!canManage || qualified || finished} onClick={() => setChoice(c)} aria-pressed={choice === c}
                className={cn('rounded-lg border p-3 text-left', choice === c ? (c === 'in' ? 'border-hextech-green bg-hextech-green/10' : 'border-hextech-red bg-hextech-red/10') : 'border-hextech-border-dim hover:border-hextech-border')}>
                <p className={cn('font-semibold', choice === c && c === 'in' ? 'text-hextech-green' : 'text-hextech-text-bright')}>{t(c === 'in' ? 'tournament.pool.qualified' : 'tournament.pool.eliminated')}</p>
                <p className="text-xs text-hextech-text-dim">{t(c === 'in' ? 'tournament.pool.forBracket' : 'tournament.pool.inPool')}</p>
              </button>
            ))}
          </div>
          {finished && <p className="mt-3 rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-sm font-semibold text-hextech-gold" data-testid="pool-finished">{finalPlaceLabel(tour, t) ?? t('tournament.end.unknown')}</p>}
          {choice === 'out' && !finished && (
            <>
              <p className="mb-1 mt-3 text-xs text-hextech-text">{t('tournament.pool.finalPlace')}</p>
              <input type="number" min={1} max={128} value={place ?? ''} onChange={(e) => setPlace(e.target.value ? Math.max(1, Math.min(128, Number(e.target.value))) : null)}
                aria-label={t('tournament.pool.finalPlace')} className="h-8 w-24 rounded-md border border-hextech-border-dim bg-hextech-black/60 px-2 text-sm text-hextech-text-bright" />
            </>
          )}
          {choice && <p className="mt-3 rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs text-hextech-text-bright">{t(choice === 'in' ? 'tournament.pool.inNote' : 'tournament.pool.outNote', { stage: stageLabel(cfg, afterPools(cfg, true).kind === 'match' ? (afterPools(cfg, true) as { stage: Stage }).stage : null, t) })}</p>}
        </section>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hextech-border-dim pt-3">
        <span className="text-xs text-hextech-text-dim">{t('tournament.pool.who')}</span>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
          {canManage && !finished && <Button disabled={!choice || busy || (choice === 'in' && qualified)} onClick={() => { void validate() }}>{t(choice === 'out' ? 'tournament.pool.validateOut' : 'tournament.pool.validate')}</Button>}
          {canManage && finished && cardsReady && <Button variant="outline" onClick={() => setAwardOpen(true)}>{t('tournamentCards.award.button')}</Button>}
        </div>
      </div>
      {canManage && <AwardCardsDialog open={awardOpen} onOpenChange={setAwardOpen} tournament={tour} />}
    </div>
  )
}

// ── Bracket complet (facultatif) ──────────────────────────────────────────────────────────────────────────────────

function BracketTab({ group, b, tour, mine, others, events, teamName, canManage }: {
  group: Group; b: TournamentBundle; tour: Tournament; mine: TournamentMatch[]; others: TournamentOtherMatch[]
  events: ReadonlyMap<string, { startsAt: string }>; teamName: string; canManage: boolean
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const cfg = bracketConfig(tour)
  const [fixing, setFixing] = useState(false)
  const [edit, setEdit] = useState<string | null>(null)
  const rounds = Math.round(Math.log2(cfg.size))
  const cols: Array<{ key: string; stage: Stage }> = []
  for (let r = rounds - 1; r >= 0; r--) cols.push({ key: `u${r}`, stage: cfg.format === 'double' ? { phase: 'upper', roundFromEnd: r } : { phase: 'single', roundFromEnd: r } })
  if (cfg.format === 'double') cols.push({ key: 'gf', stage: { phase: 'grand_final', fromLower: false, reset: false } })
  else if (tour.thirdPlaceMatch) cols.push({ key: 'third', stage: { phase: 'third_place' } })
  const lower: Array<{ key: string; stage: Stage }> = []
  if (cfg.format === 'double') for (let r = 2 * (rounds - 1) - 1; r >= 0; r--) lower.push({ key: `l${r}`, stage: { phase: 'lower', roundFromEnd: r } })
  const ours = (s: Stage) => mine.filter((m) => m.stage && (sameStage(m.stage, s) || (s.phase === 'grand_final' && m.stage.phase === 'grand_final')))
  const theirs = (s: Stage) => others.filter((m) => m.stage && (sameStage(m.stage, s) || (s.phase === 'grand_final' && m.stage.phase === 'grand_final')))
  const addOther = async (stage: Stage) => {
    try { await window.api.tournamentSaveOtherMatch(tour.id, null, { stage }); invalidateTournaments(tour.groupId) }
    catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }
  const Column = ({ c }: { c: { key: string; stage: Stage } }) => (
    <div className="min-w-[170px] flex-1 space-y-2">
      <p className="rounded border border-hextech-gold/50 bg-hextech-gold/5 px-2 py-1 font-condensed text-xs font-extrabold uppercase text-hextech-gold">{stageLabel(cfg, c.stage, t)}</p>
      {ours(c.stage).map((m) => {
        const opp = teamById(b.teams, m.opponentTeamId)
        return (
          <Plate key={m.id} gold a={{ name: teamName, score: m.ourScore, win: isWin(m.result) }} b={{ name: opp?.name ?? t('tournament.path.tbd'), score: m.theirScore, win: isLoss(m.result) }}
            note={!m.result ? t('tournament.bracket.ours') : undefined} />
        )
      })}
      {theirs(c.stage).map((m) => edit === m.id
        ? <OtherEditor key={m.id} b={b} tour={tour} match={m} onClose={() => setEdit(null)} />
        : (
          <button key={m.id} type="button" disabled={!fixing} onClick={() => setEdit(m.id)} className={cn('block w-full text-left', fixing && 'rounded-md ring-1 ring-hextech-gold/40 hover:ring-hextech-gold')}>
            <Plate a={{ name: teamById(b.teams, m.teamAId)?.name ?? t('tournament.path.tbd'), score: m.scoreA, win: m.scoreA !== null && m.scoreB !== null && m.scoreA > m.scoreB }}
              b={{ name: teamById(b.teams, m.teamBId)?.name ?? t('tournament.path.tbd'), score: m.scoreB, win: m.scoreA !== null && m.scoreB !== null && m.scoreB > m.scoreA }} />
          </button>
        ))}
      {canManage && fixing && <button type="button" onClick={() => { void addOther(c.stage) }} className="flex items-center gap-0.5 text-xs font-semibold text-hextech-gold hover:underline"><Plus className="h-3 w-3" aria-hidden />{t('tournament.bracket.addMatch')}</button>}
    </div>
  )
  return (
    <div className="space-y-3" data-testid="tournament-bracket">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-hextech-gold/50 bg-hextech-gold/5 px-3 py-2 text-xs text-hextech-text-bright">
        <span>{t('tournament.bracket.banner')}</span>
        {canManage && <Button size="sm" variant="outline" className="h-7 border-hextech-gold/60 text-xs text-hextech-gold" aria-pressed={fixing} onClick={() => setFixing((v) => !v)}>{t(fixing ? 'tournament.bracket.done' : 'tournament.bracket.fix')}</Button>}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">{cols.map((c) => <Column key={c.key} c={c} />)}</div>
      {lower.length > 0 && <div className="flex gap-3 overflow-x-auto pb-1">{lower.map((c) => <Column key={c.key} c={c} />)}</div>}
      <div className="rounded-md border border-hextech-border-dim p-2.5 text-xs text-hextech-text">
        <p className="font-semibold text-hextech-text-bright">{t('tournament.bracket.legend')}</p>
        <p className="mt-1 flex items-center gap-2"><span className="h-0.5 w-5 bg-hextech-gold" aria-hidden />{t('tournament.bracket.legendOurs', { team: teamName })}</p>
        <p className="mt-0.5">{t('tournament.bracket.legendTies')}</p>
      </div>
      <p className="sr-only">{group.name}{events.size}</p>
    </div>
  )
}

function Plate({ a, b, gold, note }: { a: { name: string; score: number | null; win: boolean }; b: { name: string; score: number | null; win: boolean }; gold?: boolean; note?: string }) {
  return (
    <div className={cn('rounded-md border text-xs', gold ? 'border-hextech-gold/70 border-l-[3px] border-l-hextech-gold' : 'border-hextech-border-dim')}>
      {[a, b].map((x, i) => (
        <div key={i} className={cn('flex items-center gap-1.5 px-2 py-1', i === 0 && 'border-b border-hextech-border-dim')}>
          <TeamBadge name={x.name} />
          <span className={cn('min-w-0 flex-1 truncate', x.win ? 'font-bold text-hextech-text-bright' : 'text-hextech-text')}>{x.name}</span>
          {x.score !== null && <b className="tabular-nums text-hextech-text-bright">{x.score}</b>}
        </div>
      ))}
      {note && <p className="px-2 pb-1 text-[10px] text-hextech-gold">{note}</p>}
    </div>
  )
}

function OtherEditor({ b, tour, match, onClose }: { b: TournamentBundle; tour: Tournament; match: TournamentOtherMatch; onClose: () => void }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [a, setA] = useState(match.teamAId)
  const [bb, setB] = useState(match.teamBId)
  const [sa, setSa] = useState(match.scoreA?.toString() ?? '')
  const [sb, setSb] = useState(match.scoreB?.toString() ?? '')
  const teams = b.teams.filter((x) => x.tournamentId === tour.id)
  const apply = async () => {
    try {
      await window.api.tournamentSaveOtherMatch(tour.id, match.id, { stage: match.stage, teamAId: a, teamBId: bb, scoreA: sa === '' ? null : Number(sa), scoreB: sb === '' ? null : Number(sb) })
      invalidateTournaments(tour.groupId)
      onClose()
    } catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }
  const remove = async () => {
    try { await window.api.tournamentDeleteOtherMatch(match.id); invalidateTournaments(tour.groupId); onClose() }
    catch (err) { toast({ title: t(tournamentErrorKey(err)), variant: 'destructive' }) }
  }
  const num = 'h-7 w-9 rounded border border-hextech-border-dim bg-hextech-black/60 text-center text-xs text-hextech-text-bright'
  return (
    <div className="space-y-1 rounded-md border border-hextech-gold p-1.5 text-xs" data-testid="other-editor">
      <p className="font-semibold text-hextech-text-bright">{t('tournament.bracket.fixTitle')}</p>
      {([[a, setA, sa, setSa], [bb, setB, sb, setSb]] as const).map(([v, set, s, setS], i) => (
        <div key={i} className="flex items-center gap-1">
          <TournamentSelect value={v} onChange={set} ariaLabel={t('tournament.bracket.team', { n: i + 1 })} noneLabel={t('tournament.path.tbd')} className="h-7 min-w-0 flex-1"
            options={teams.map((x) => ({ value: x.id, label: x.name }))} />
          <input className={num} inputMode="numeric" value={s} onChange={(e) => setS(e.target.value.replace(/\D/g, '').slice(0, 1))} aria-label={t('tournament.bracket.score', { n: i + 1 })} />
        </div>
      ))}
      <div className="flex items-center justify-between gap-1">
        <button type="button" onClick={() => { void remove() }} className="text-hextech-text-dim hover:text-hextech-red">{t('common.delete')}</button>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onClose}>{t('common.cancel')}</Button>
          <Button size="sm" className="h-6 px-2 text-xs" onClick={() => { void apply() }}>{t('tournament.path.apply')}</Button>
        </div>
      </div>
    </div>
  )
}
