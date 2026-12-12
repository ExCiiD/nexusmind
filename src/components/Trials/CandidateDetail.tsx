import { useEffect, useRef, useState } from 'react'
import { TrialSessionsTab } from './TrialSessionsTab'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Segmented } from '@/components/analyst/shared'
import { useToast } from '@/hooks/useToast'
import { ToastAction } from '@/components/ui/toast'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import { summarizeTrial, type TeamGrid } from '@/lib/teamEval'
import { isFlex, periodFigures, tryoutsErrorKey } from '@/lib/tryoutsView'
import { SoloqTab } from './SoloqTab'
import { RiotIdField, riotFieldShown } from './RiotIdField'
import { TrialStatsView, useReferenceWords, useTrialTeamStats } from './TrialStatsView'
import { MIN_GAMES } from '@/lib/trialStatsView'
import { ChampName } from '@/components/ChampName'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey } from '@/lib/groupQueries'
import { Link } from 'react-router-dom'
import { individualHref } from '@/pages/TeamSessions/sessionLinks'
import { teammateNames } from '@/lib/tryoutsView'
import type { Lineup, TrialCandidate, TrialStatus } from '@/lib/trials'

const TEAM_PAGE = 5
const fmt = (n: number | null) => (n == null ? '—' : n.toFixed(1).replace('.', ','))

/** The candidate's file (tryouts-1 / 1b / 3): status, period, Équipe / SoloQ tabs, evaluation summary, notes. */
export function CandidateDetail({ candidate: c, group, canWrite, locale, notice, starterOfRole, grid, onChanged, onEvaluate, onEdit, onRemoved, onRejected }: {
  candidate: TrialCandidate
  group: Group
  canWrite: boolean
  locale: string
  /** A banner from the last action (guest added…). */
  notice?: { title: string; body?: string; tone: 'ok' | 'warn' } | null
  /** « ADC titulaire aujourd'hui : Rook » */
  starterOfRole: string | null
  /** 12/12: the group's team-play grid (useTeamGrid). */
  grid: TeamGrid
  onChanged: () => void
  onEvaluate: () => void
  onEdit: () => void
  onRemoved: () => void
  /** The file was just refused: the page opens the « Refusé » group so the line stays visible. */
  onRejected: () => void
}) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const [tab, setTab] = useState<'team' | 'soloq' | 'sessions'>('team')
  const [showAllGames, setShowAllGames] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [laterFor, setLaterFor] = useState<string | null>(null)
  const guest = c.guest
  const rosterQ = useCachedResource(c.guestId ? groupKey(group.id, 'roster') : null, () => window.api.rosterList(group.id))
  const titleRef = useRef<HTMLHeadingElement>(null)
  // Lot 10 (30/11): the player's stats with the team, compared with the role's starter (TrialStatsView).
  const statsQ = useTrialTeamStats(group.id, c.id)
  const teamStats = statsQ.data && statsQ.data.games > 0 && statsQ.data.stats ? statsQ.data : null
  // Audit 10/12 (I-10.14): while the stats load, keep the tiles' place instead of flashing the bare game list.
  const statsPending = statsQ.data === undefined && !statsQ.failed && !!c.guestId
  const refWords = useReferenceWords(teamStats?.reference)
  // Audit 10/12 (I-10.14): on a tall wide screen the games list is open from the start, filling the panel.
  const [gamesOpen, setGamesOpen] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 1536px) and (min-height: 960px)').matches)
  const evalRef = useRef<HTMLDivElement>(null)
  // After « Ajouter », the keyboard lands on the new file's title.
  useEffect(() => { if (notice) titleRef.current?.focus() }, [notice])
  const fig = periodFigures(c)
  const sum = summarizeTrial(c.evaluations, grid, c.role)
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' }) : '…')
  const mergeUser = guest?.mergeCandidateUserId ? group.members.find((m) => m.userId === guest.mergeCandidateUserId) : null
  const mergedUser = guest?.mergedUserId ? group.members.find((m) => m.userId === guest.mergedUserId) : null
  const region = guest ? guest.platform.replace(/\d+$/, '') : null
  /** The key of the candidate's player sheet: the merged account, the candidate's own account, or the guest. */
  const sheetId = guest?.mergedUserId ?? c.userId ?? (c.guestId ? `guest:${c.guestId}` : null)
  const accountState = !guest ? t('tryouts.detail.noRiot') : guest.puuidStatus === 'verified' ? t('tryouts.detail.found') : guest.puuidStatus === 'not_found' ? t('tryouts.detail.notFound') : t('tryouts.detail.toCheck')

  // The games found with the team: shown alone without team stats, behind « Voir les parties » with them.
  const gameList = (
      <div className="space-y-2">
        <div className="flex items-baseline gap-4">
          <span className="font-display text-2xl font-bold text-ink-hi tabular-nums">{t('tryouts.record', { wins: fig.wins, losses: fig.losses })}</span>
          <span className="text-xs text-ink">{fig.winRate != null && `${Math.round(fig.winRate * 100)} % · `}{t('tryouts.team.counts', { games: fig.games.length, flex: fig.games.filter(isFlex).length, scrims: fig.games.filter((g) => !isFlex(g)).length })}</span>
        </div>
        <ul>
          {(showAllGames ? fig.games : fig.games.slice(0, TEAM_PAGE)).map((g) => (
            <li key={g.matchId} className="flex items-center gap-4 border-t border-rule/50 py-1.5 text-xs">
              <span className={cn('flex h-5 w-5 items-center justify-center rounded border tabular-nums text-[10px] font-bold', g.win === true ? 'border-win/60 text-win' : g.win === false ? 'border-fatale/60 text-fatale' : 'border-rule text-ink-low')}>{g.win === true ? t('teamSessions.winShort') : g.win === false ? t('teamSessions.lossShort') : '?'}</span>
              <span className="w-14 text-ink">{day(g.playedAt)}</span>
              <span className="w-12 text-ink">{isFlex(g) ? 'Flex' : 'Scrim'}</span>
              <span className="w-24 truncate font-semibold text-ink-hi">{g.champion ? <ChampName id={g.champion} /> : '—'}</span>
              <span className="w-16 tabular-nums text-ink-hi">{g.kills != null && g.deaths != null && g.assists != null ? `${g.kills}/${g.deaths}/${g.assists}` : '—'}</span>
              <span className="min-w-0 truncate text-ink-low">{(() => { const n = teammateNames(g, rosterQ.data ?? []); return n.length ? t('tryouts.team.withNames', { names: n.join(', ') }) : t('tryouts.team.withGroup', { count: g.teammates }) })()}</span>
            </li>
          ))}
        </ul>
        {fig.games.length > TEAM_PAGE && <button className="text-xs text-brand hover:text-ink-hi" onClick={() => setShowAllGames((v) => !v)}>{showAllGames ? t('tryouts.team.less') : t('tryouts.team.more', { count: fig.games.length - TEAM_PAGE })}</button>}
      </div>
  )

  const run = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name)
    try { await fn(); onChanged() } catch (err) { toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' }) } finally { setBusy(null) }
  }
  const setStatus = (s: TrialStatus) => {
    const before = c.status
    return run('status', async () => {
      await window.api.trialsSetStatus(c.id, s)
      if (s === 'rejected') {
        onRejected()
        toast({
          title: t('tryouts.rejected.toast', { name: guest ? `${guest.gameName}#${guest.tagLine}` : c.displayName }), duration: 8000,
          action: <ToastAction altText={t('tryouts.rejected.undo')} onClick={() => { void window.api.trialsSetStatus(c.id, before).then(onChanged).catch((err) => toast({ title: t(tryoutsErrorKey(err)), variant: 'destructive' })) }}>{t('tryouts.rejected.undo')}</ToastAction>,
        })
      }
    })
  }
  const lineup = (l: Lineup) => run('lineup', () => window.api.rosterSetLineup(group.id, { guestId: c.guestId! }, l))
  const showKeep = c.status === 'kept' && !!c.guestId && !!guest && !guest.lineup && !guest.mergedUserId && laterFor !== c.id

  return (
    <div className="space-y-3">
      {/* Layout audit 02/12: « Modifier la fiche » and « Retirer » in the header (they sat under the fold at the bottom). */}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <div>
        <h2 ref={titleRef} tabIndex={-1} className="font-display text-2xl font-bold normal-case text-ink-hi focus:outline-none">{guest ? `${guest.gameName}#${guest.tagLine}` : c.displayName}</h2>
        <p className="mt-1 text-xs text-ink-low">{guest ? t('tryouts.detail.guestLine', { region, state: accountState }) : t('tryouts.detail.nameOnly')}</p>
      </div>
      <div className="flex items-center gap-4 text-sm">
        {/* 05/12 (user): the player's sheet of team sessions (Stats collectives › Fiche joueur), the merged account's or the guest's. */}
        {/* Audit v2 (10/12): the candidate's own account counts too; with no account at all, say there is no sheet. */}
        {sheetId
          ? <Link to={individualHref(sheetId)} className="font-semibold text-link hover:underline" data-testid="trial-player-sheet">{t('tryouts.detail.playerSheet')}</Link>
          : <span className="text-xs text-ink-low" data-testid="trial-no-sheet">{t('tryouts.detail.noPlayerSheet')}</span>}
        {canWrite && (
          <>
            <button className="font-semibold text-ink-hi hover:text-brand" onClick={onEdit}>{t('tryouts.edit.action')}</button>
            <button className="text-fatale hover:underline" onClick={() => setConfirmRemove(true)}>{t('tryouts.remove.action')}</button>
          </>
        )}
      </div>
      </div>

      {/* Lot 12 § 1: a file created with a name only gets a Riot ID here (v2/37). */}
      <RiotIdField groupId={group.id} candidate={c} canWrite={canWrite} onChanged={onChanged} />

      {notice && (
        <div role="status" className={cn('rounded-lg border bg-surface/40 p-3', notice.tone === 'ok' ? 'border-rule' : 'border-brand/50')}>
          <p className="text-sm font-semibold text-ink-hi">{notice.title}</p>
          {notice.body && <p className="mt-1 text-xs text-ink">{notice.body}</p>}
        </div>
      )}

      {!canWrite && <p className="rounded-lg border border-rule bg-surface/40 p-3 text-xs text-ink-low">{t('tryouts.readOnly')}</p>}

      {guest && !guest.puuid && guest.puuidStatus !== 'not_found' && !(canWrite && riotFieldShown(c)) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand/40 bg-surface/40 p-3">
          <div><p className="text-sm text-ink-hi">{t('tryouts.states.pendingTitle')} <span className="ml-1 rounded border border-brand/60 px-1.5 py-0.5 text-[10px] text-brand">{t('tryouts.states.toCheck')}</span></p>
            <p className="mt-1 text-xs text-ink-low">{t('tryouts.states.pendingHint')}</p></div>
          {canWrite && <Button variant="outline" size="sm" disabled={busy === 'resolve'} onClick={() => { void run('resolve', () => window.api.guestResolve(guest.id)) }}>{busy === 'resolve' && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{t('tryouts.relaunch')}</Button>}
        </div>
      )}

      {guest && mergeUser && !guest.mergedUserId && (
        <div className="rounded-lg border border-brand/40 bg-surface/40 p-3">
          <p className="text-sm font-semibold text-ink-hi">{t('tryouts.merge.title', { member: mergeUser.displayName ?? mergeUser.riotId ?? '—', guest: `${guest.gameName}#${guest.tagLine}` })}</p>
          <p className="mt-1 text-xs text-ink">{t('tryouts.merge.warning')}</p>
          <div className="mt-2 flex items-center gap-3">
            {canWrite && <Button variant="outline" size="sm" disabled={busy === 'merge'} onClick={() => { void run('merge', () => window.api.guestConfirmMerge(guest.id, mergeUser.userId)) }}>{t('tryouts.merge.confirm')}</Button>}
            <span className="text-xs text-ink-low">{t('tryouts.merge.meanwhile')}</span>
          </div>
        </div>
      )}
      {guest && mergedUser && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rule bg-surface/40 p-3">
          <p className="text-xs text-ink">{t('tryouts.merge.merged', { member: mergedUser.displayName ?? mergedUser.riotId ?? '—' })}</p>
          {canWrite && <Button variant="outline" size="sm" disabled={busy === 'undo'} onClick={() => { void run('undo', () => window.api.guestUndoMerge(guest.id)) }}>{t('tryouts.merge.undo')}</Button>}
        </div>
      )}

      {showKeep && (
        <div className="rounded-lg border border-rule bg-surface/40 p-3">
          <p className="text-sm font-semibold text-ink-hi">{t('tryouts.keep.title', { name: guest ? `${guest.gameName}#${guest.tagLine}` : c.displayName })}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {canWrite && <><Button size="sm" disabled={busy === 'lineup'} onClick={() => { void lineup('starter') }}>{t('tryouts.lineup.starter')}</Button>
              <Button size="sm" variant="outline" disabled={busy === 'lineup'} onClick={() => { void lineup('sub') }}>{t('tryouts.lineup.sub')}</Button>
              <Button size="sm" variant="ghost" onClick={() => setLaterFor(c.id)}>{t('tryouts.keep.later')}</Button></>}
            {starterOfRole && <span className="text-xs text-ink-low">{t('tryouts.keep.currentStarter', { role: t(`tryouts.roles.${c.role}`), name: starterOfRole })}</span>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {canWrite ? (
          <Segmented label={t('tryouts.statusLabel')} value={c.status} onChange={(s) => { void setStatus(s) }}
            options={(['invited', 'trialing', 'kept', 'rejected'] as const).map((s) => ({ id: s, label: t(`tryouts.status.${s}`) }))} />
        ) : <span className="rounded border border-rule px-2 py-1 text-xs text-ink">{t(`tryouts.status.${c.status}`)}</span>}
        <div className="text-xs text-ink-low">{t('tryouts.role')}<div className="text-sm font-semibold text-ink-hi">{t(`tryouts.roles.${c.role}`)}</div></div>
        <div className="text-xs text-ink-low">{t('tryouts.period')}<div className="text-sm text-ink-hi">{c.periodStart || c.periodEnd ? `${day(c.periodStart)} → ${day(c.periodEnd)}` : '—'}</div></div>
      </div>

      <div className="border-t border-rule pt-3">
        <div className="flex items-center justify-between gap-4">
          <div role="tablist" aria-label={t('tryouts.games')} className="flex shrink-0 gap-4">
            {(['team', 'soloq', 'sessions'] as const).map((id) => (
              <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
                className={cn('whitespace-nowrap border-b-2 pb-1 text-sm font-medium', tab === id ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink')}>
                {id === 'team' ? t('tryouts.tabs.team') : id === 'soloq' ? t('tryouts.tabs.soloq') : t('tryouts.tabs.sessions')}
              </button>
            ))}
          </div>
          <span className="min-w-0 text-right text-xs text-ink-low">{tab === 'sessions' ? t('tryouts.tabs.sessionsHint') : tab === 'team' ? `${t('tryouts.tabs.teamHint')}${teamStats && teamStats.games >= MIN_GAMES && refWords ? ` · ${refWords.header}` : ''}` : t('tryouts.tabs.soloqHint', { region: region ?? '' })}</span>
        </div>
        <div className="space-y-3 pt-3">
          {tab === 'sessions' ? <TrialSessionsTab key={c.id} groupId={group.id} candidate={c} /> : tab === 'soloq' ? <SoloqTab key={c.id} candidate={c} locale={locale} canResolve={canWrite} onResolved={onChanged} /> : statsPending ? (
            <div aria-busy="true" className="grid grid-cols-3 gap-3 xl:grid-cols-5" data-testid="trial-stats-pending">
              {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[76px] animate-pulse rounded-md bg-surface/60" />)}
            </div>
          ) : teamStats ? (
            <>
              <TrialStatsView
                data={teamStats}
                name={guest?.gameName ?? c.displayName}
                evalAvg={sum.rated > 0 ? sum.overall : null}
                gamesOpen={gamesOpen}
                onToggleGames={() => setGamesOpen((v) => !v)}
                onShowEvaluations={() => evalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              />
              {gamesOpen && fig.games.length > 0 && gameList}
            </>
          ) : !c.guestId ? (
            <p className="text-sm text-ink-low">{t('tryouts.team.nameOnly')}</p>
          ) : fig.games.length === 0 ? (
            <div className="rounded-lg border border-rule bg-surface/40 p-4">
              <p className="text-sm font-semibold text-ink-hi">{t('tryouts.team.noneTitle')}</p>
              <p className="mt-1 text-xs text-ink-low">{t('tryouts.team.noneHint')}</p>
            </div>
          ) : gameList}
        </div>
      </div>

      <div ref={evalRef} className="scroll-mt-4 space-y-2 border-t border-rule pt-3">
        <div className="flex items-baseline justify-between text-xs text-ink-low">
          <span>{t('tryouts.eval.title', { role: t(`tryouts.roles.${c.role}`) })}</span>
          <span>{t('tryouts.eval.count', { count: c.evaluations.length })}</span>
        </div>
        {sum.rated === 0 && sum.free.length === 0 ? <p className="text-sm text-ink-low">{t('tryouts.eval.none')}</p> : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {sum.families.map((f) => (
              <div key={f.key}><div className="truncate text-xs text-ink" title={f.label}>{f.label}</div><div className="font-display text-2xl font-bold text-ink-hi tabular-nums">{fmt(f.value)}<span className="ml-1 text-xs font-normal text-ink-low">/ 5</span></div></div>
            ))}
            <div><div className="text-xs text-ink">{t('tryouts.eval.overall')}</div><div className="font-display text-2xl font-bold text-brand tabular-nums">{fmt(sum.overall)}<span className="ml-1 text-xs font-normal text-ink-low">/ 5</span></div></div>
          </div>
        )}
        {sum.weakest && <p className="text-xs text-ink-low">{t('tryouts.eval.weakest', { criterion: sum.weakest.label, score: fmt(sum.weakest.score) })}</p>}
        {sum.free.length > 0 && <p className="text-xs text-ink-low">{sum.free.map((e) => `${e.criterion} ${e.score}/5`).join(' · ')}</p>}
        {canWrite && <div className="text-right"><button className="text-xs font-semibold text-brand hover:text-ink-hi" onClick={onEvaluate}>{sum.rated > 0 ? t('tryouts.eval.seeGrid') : t('tryouts.eval.start')}</button></div>}
      </div>

      {c.notes && <div className="border-t border-rule pt-3"><div className="text-xs text-ink-low">{t('tryouts.notes')}</div><p className="mt-1 whitespace-pre-wrap text-sm text-ink-hi">{c.notes}</p></div>}

      <ConfirmDialog open={confirmRemove} onOpenChange={setConfirmRemove} title={t('tryouts.remove.title', { name: c.displayName })} description={t('tryouts.remove.desc')} confirmLabel={t('tryouts.remove.confirm')}
        onConfirm={() => { void run('remove', async () => { await window.api.trialsDelete(c.id); if (c.guestId) await window.api.guestRemove(c.guestId).catch(() => undefined); onRemoved() }) }} />
    </div>
  )
}
