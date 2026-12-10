import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Loader2, Pencil, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import type { Stage } from '@/lib/bracketCore'
import { byeCount, rewardOf } from '@/lib/bracketCore'
import type { Tournament, TournamentBundle } from '@/lib/tournaments'
import { boOf, bracketConfig, canManageTournaments, hasPools, isDouble, isLoss, isWin, missingFields, sortTournaments, isPoolsOutUnknown } from '@/lib/tournamentView'
import { useTournaments, tournamentLogoOf } from '@/components/Tournaments/useTournaments'
import { TournamentPill } from '@/components/Tournaments/TournamentPill'
import { TournamentWindow } from '@/components/Tournaments/TournamentWindow'
import { TournamentSetupDialog } from '@/components/Tournaments/TournamentSetupDialog'
import { IncomingBracketBanner } from '@/components/Tournaments/IncomingBracketBanner'
import { useTournamentsV2 } from '@/components/Tournaments/useTournamentsV2'
import type { ImportedBracket } from '@/lib/bracketImportCore'
import { LineArt } from '@/components/art/LineArt'
import { TournamentBannerFrame } from '@/components/art/TournamentBannerFrame'

/**
 * Tournois v2 (05/12, DECISIONS « Tournois v2 »): Management › Tournois. The active tournaments (planned, ongoing),
 * then the past ones; each opens its window (pools, our path, the full bracket); its managers (owner, managers, head
 * coach) edit it with the setup dialog and create a new one there (no match date needed); the members read.
 */
export function TournamentsTab({ group }: { group: Group }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { bundle, loading } = useTournaments(group.id)
  const canManage = canManageTournaments(group)
  const [windowTid, setWindowTid] = useState<string | null>(null)
  const [setup, setSetup] = useState<{ tournamentId: string | null; initialImport?: { imp: ImportedBracket; our: string | null } } | null>(null)
  const [events, setEvents] = useState<Map<string, { startsAt: string; endsAt: string }>>(new Map())
  const { active, past } = useMemo(() => sortTournaments(bundle?.tournaments ?? []), [bundle])

  // The opened tournament's slots (its dates), for « Notre parcours ».
  useEffect(() => {
    const tour = bundle?.tournaments.find((x) => x.id === windowTid)
    if (!tour) return
    let alive = true
    window.api.calendarListEvents(group.id, new Date(`${tour.startsOn}T00:00:00`).toISOString(), new Date(`${tour.endsOn}T23:59:59`).toISOString())
      .then((list) => { if (alive) setEvents(new Map(list.map((e) => [e.id, { startsAt: e.startsAt, endsAt: e.endsAt }]))) })
      .catch(() => {})
    return () => { alive = false }
  }, [windowTid, bundle, group.id])

  // « Planifier » and a slot of the path live in the Planning page (its own page since 06/12).
  const toPlanning = (extra: Record<string, string>) => navigate(`/planning?${new URLSearchParams(extra).toString()}`)
  const onPlan = (tour: Tournament, stage: Stage | null) => { setWindowTid(null); toPlanning({ planTournament: tour.id, ...(stage ? { planStage: JSON.stringify(stage) } : {}) }) }

  if (loading) return <Loader2 className="h-6 w-6 animate-spin text-brand" />
  if (!bundle) return <p className="text-sm text-ink-low">{t('tournament.manage.unavailable')}</p>

  const newButton = canManage && (
    <Button size="sm" className="gap-1" onClick={() => setSetup({ tournamentId: null })} data-testid="tournaments-new">
      <Plus className="h-3.5 w-3.5" aria-hidden />{t('tournament.fields.newTournament')}
    </Button>
  )
  return (
    <div className="space-y-4 pb-2" data-testid="tournaments-tab">
      {/* 06/12: a bracket the browser extension sent, to check and attach to a tournament. */}
      <IncomingBracketBanner group={group} bundle={bundle} canManage={canManage} onNewTournament={(imp, our) => setSetup({ tournamentId: null, initialImport: { imp, our } })} />
      <TournamentBannerFrame testId="tournaments-banner" className="flex min-h-[96px] flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0 max-w-xl">
          <p className="font-condensed text-2xl font-extrabold uppercase leading-none text-ink-hi">{t('tournament.manage.bannerTitle')}</p>
          <p className="mt-1 text-sm text-ink">{t(canManage ? 'tournament.manage.introStaff' : 'tournament.manage.intro')}</p>
        </div>
        {newButton}
      </TournamentBannerFrame>
      {active.length + past.length === 0 ? (
        <div className="mg-tile flex flex-col items-center gap-2 px-4 py-8 text-center">
          <LineArt id="empty-tournament" size={112} className="mb-2" />
          <p className="font-condensed text-xl font-extrabold uppercase text-ink-hi">{t('tournament.manage.emptyTitle')}</p>
          <p className="max-w-md text-sm text-ink-low">{t(canManage ? 'tournament.manage.emptyStaff' : 'tournament.manage.empty')}</p>
        </div>
      ) : (
        <>
          <Section title={t('tournament.manage.active', { count: active.length })} empty={t('tournament.manage.noActive')}>
            {active.map((x) => <TournamentCard key={x.id} b={bundle} tour={x} group={group} canManage={canManage} locale={i18n.language}
              onOpen={() => setWindowTid(x.id)} onEdit={() => setSetup({ tournamentId: x.id })} />)}
          </Section>
          {past.length > 0 && (
            <Section title={t('tournament.manage.past', { count: past.length })}>
              {past.map((x) => <TournamentCard key={x.id} b={bundle} tour={x} group={group} canManage={canManage} locale={i18n.language}
                onOpen={() => setWindowTid(x.id)} onEdit={() => setSetup({ tournamentId: x.id })} />)}
            </Section>
          )}
        </>
      )}
      <TournamentWindow open={!!windowTid} onOpenChange={(o) => { if (!o) setWindowTid(null) }} group={group} bundle={bundle} tournamentId={windowTid}
        events={events} teamName={group.name} canManage={canManage} onPlan={onPlan} onEdit={(id) => setSetup({ tournamentId: id })}
        onShowEvent={(id) => { setWindowTid(null); toPlanning({ event: id }) }} />
      <TournamentSetupDialog open={!!setup} onOpenChange={(o) => { if (!o) setSetup(null) }} group={group} bundle={bundle} tournamentId={setup?.tournamentId ?? null}
        initialImport={setup?.initialImport ?? null} />
    </div>
  )
}

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode[] }) {
  return (
    <section>
      <h3 className="mb-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-hextech-gold">{title}</h3>
      {children.length === 0 && empty
        ? <p className="text-sm text-ink-low">{empty}</p>
        : <ul className="space-y-2">{children}</ul>}
    </section>
  )
}

function TournamentCard({ b, tour, group, canManage, locale, onOpen, onEdit }: {
  b: TournamentBundle; tour: Tournament; group: Group; canManage: boolean; locale: string; onOpen: () => void; onEdit: () => void
}) {
  const { t } = useTranslation()
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: d.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' })
  const mine = b.matches.filter((m) => m.tournamentId === tour.id)
  const wins = mine.filter((m) => isWin(m.result)).length
  const losses = mine.filter((m) => isLoss(m.result)).length
  const teams = b.teams.filter((x) => x.tournamentId === tour.id).length
  const serverV2 = useTournamentsV2()
  const missing = missingFields(tour, serverV2)
  const cfg = bracketConfig(tour)
  const byes = tour.teamCount && tour.format && tour.format !== 'league' ? byeCount(cfg) : 0
  // The formats per phase that differ from the bracket's (« Poules BO1 · Bracket BO3 · Finale BO5 »).
  const boLine = tour.format ? [
    hasPools(tour) ? `${t('tournament.setup.phase.pool')} ${boOf(tour, { phase: 'pool' }).toUpperCase()}` : null,
    `${t('tournament.setup.phase.bracket')} ${boOf(tour, null).toUpperCase()}`,
    tour.format !== 'league' && boOf(tour, { phase: 'single', roundFromEnd: 0 }) !== boOf(tour, null) ? `${t('tournament.setup.phase.final')} ${boOf(tour, { phase: 'single', roundFromEnd: 0 }).toUpperCase()}` : null,
    isDouble(tour) && boOf(tour, { phase: 'grand_final', fromLower: false, reset: false }) !== boOf(tour, { phase: 'single', roundFromEnd: 0 })
      ? `${t('tournament.setup.phase.grand_final')} ${boOf(tour, { phase: 'grand_final', fromLower: false, reset: false }).toUpperCase()}` : null,
  ].filter(Boolean).join(' · ') : null
  const reward = tour.finalPlaceFrom ? rewardOf(tour.finalPlaceFrom, tour.finalPlaceTo ?? tour.finalPlaceFrom) : null
  const teamsLine = [
    tour.teamCount ? t('tournament.manage.teamCount', { count: tour.teamCount }) : null,
    byes > 0 ? t('tournament.manage.byes', { count: byes }) : null,
    teams > 0 ? t('tournament.manage.opgg', { count: teams }) : null,
  ].filter(Boolean).join(' · ') || '—'
  // One row a tournament (no hole in a grid whatever the count): identity · details · actions.
  return (
    <li className="mg-tile grid items-center gap-x-5 gap-y-2 p-3 md:grid-cols-[minmax(11rem,20rem)_minmax(0,1fr)_10.5rem]" data-testid="tournament-card">
      <div className="flex min-w-0 items-center gap-2.5">
        <TournamentPill name={tour.name} color={tour.color} logoUrl={tournamentLogoOf(tour.logoPath, group)} size={34} />
        <div className="min-w-0">
          <p className="flex min-w-0 items-center gap-2">
            <span className="truncate font-condensed text-lg font-extrabold uppercase leading-tight text-ink-hi">{tour.name}</span>
            <span className={cn('shrink-0 rounded-full border px-2 py-px text-[10px] font-semibold',
              tour.status === 'ongoing' ? 'border-hextech-green/60 text-hextech-green' : tour.status === 'planned' ? 'border-hextech-gold/60 text-hextech-gold' : 'border-hextech-border-dim text-ink-low')}>
              {t(`tournament.status.${tour.status}`)}
            </span>
          </p>
          <p className="truncate text-[11px] text-ink-low">{t(`tournament.kind.${tour.kind}`)} · {t('tournament.fields.datesLine', { from: day(tour.startsOn), to: day(tour.endsOn) })}</p>
          {missing.length > 0 && <p className="truncate text-[11px] text-hextech-gold">{t('tournament.missing.line', { fields: missing.map((m) => t(`tournament.missing.${m}`)).join(', ') })}</p>}
        </div>
      </div>
      <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs xl:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
        <dt className="text-ink-low">{t('tournament.setup.tab.format')}</dt>
        <dd className="min-w-0 text-ink-hi xl:truncate">{tour.format ? t(`tournament.format.${tour.format}`) : <span className="text-hextech-gold">{t('tournament.setup.formatLater')}</span>}</dd>
        <dt className="text-ink-low">{t('tournament.manage.teams')}</dt>
        <dd className="min-w-0 text-ink-hi xl:truncate">{teamsLine}</dd>
        <dt className="text-ink-low">{t('tournament.setup.tab.games')}</dt>
        <dd className="min-w-0 text-ink-hi xl:truncate">{boLine ?? '—'}</dd>
        <dt className="text-ink-low">{t('tournament.manage.record')}</dt>
        <dd className="min-w-0 text-ink-hi xl:truncate">
          {mine.length ? t('tournament.manage.recordLine', { wins, losses, count: mine.length }) : t(tour.status === 'finished' ? 'tournament.manage.noMatchTracked' : 'tournament.manage.noMatch')}
          {reward && <b className="ml-1.5 text-hextech-gold">· {isPoolsOutUnknown(tour) ? t('tournament.end.poolsOut') : reward.tier === 'trophy' ? t('tournament.end.champion') : reward.tier === 'medal' ? t('tournament.end.place', { n: tour.finalPlaceFrom }) : t('tournament.manage.top', { label: reward.label })}</b>}
        </dd>
      </dl>
      <div className="flex flex-wrap gap-1.5 md:justify-end">
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onOpen} title={t('tournament.manage.openHint')}>{t('tournament.manage.open')}</Button>
        {canManage && tour.status !== 'finished' && (
          <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={onEdit}><Pencil className="h-3 w-3" aria-hidden />{t(missing.length ? 'tournament.missing.complete' : 'tournament.setup.edit')}</Button>
        )}
      </div>
    </li>
  )
}
