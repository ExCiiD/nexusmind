import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Lock, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/hooks/useToast'
import type { Group } from '@/lib/collab'
import { cardOfTournament, cardOfTrophy, totalsOf, type RewardCardData } from '@/lib/rewardCard'
import { useTournaments, hasTournamentsApi } from '@/components/Tournaments/useTournaments'
import { RewardGallery } from './RewardGallery'
import { TrophyHall } from './TrophyHall'
import { CardsBreakdown, PalmaresTabs, useTournamentCards } from '@/components/TournamentCards/TournamentCardsPanel'

/** The trophy-room calls exist in this build (Back's contract). */
const hasTrophiesApi = () => typeof (window.api as { trophiesOf?: unknown }).trophiesOf === 'function'

/** A player's cards (trophiesOf): null while loading, 'private' when FORBIDDEN. */
function usePlayerCards(userId: string | null): RewardCardData[] | null | 'private' {
  const [cards, setCards] = useState<RewardCardData[] | null | 'private'>(null)
  useEffect(() => {
    if (!userId || !hasTrophiesApi()) { setCards([]); return }
    let alive = true
    setCards(null)
    window.api.trophiesOf(userId)
      .then((list) => { if (alive) setCards(list.map(cardOfTrophy)) })
      .catch((err: Error) => { if (alive) setCards(err?.message?.includes('FORBIDDEN') ? 'private' : []) })
    return () => { alive = false }
  }, [userId])
  return cards
}

/**
 * Lot 26 · Lobby › Salle des trophées: the team's cards, from its finished tournaments, in the two views kept on 04/12
 * (Carrousel by default, Frise; maquettes v2/53-salle-*), with the filters and the totals.
 */
export function TeamTrophyRoom({ group }: { group: Group }) {
  const { t } = useTranslation()
  const { bundle, loading } = useTournaments(group.id)
  const cards = useMemo(() => (bundle?.tournaments ?? []).map((x) => cardOfTournament(x, group.name)).filter((c): c is RewardCardData => !!c), [bundle, group.name])
  const tot = totalsOf(cards)
  const tournamentCards = useTournamentCards({ groupId: group.id })
  if (!hasTournamentsApi() || (!loading && !bundle)) return <p className="text-sm text-ink-low">{t('rewards.notReady')}</p>
  return (
    <PalmaresTabs cards={tournamentCards} myUserId={null} emptyCards={t('tournamentCards.empty')} trophies={
      <TrophyHall cards={cards} group={group} empty={t('rewards.emptyTeam')}
        extra={<span className="text-xs text-ink">{t('rewards.totalsTeam', { first: tot.first, podium: tot.second + tot.third, tops: tot.tops })}</span>} />
    } />
  )
}

/**
 * Lot 26 · Profil › Salle des trophées perso (maquette v2/52-trophees-3): the summary (« Rendre mon palmarès public »,
 * the totals, the subs' legend) and the player's cards, in the room's two views (Carrousel, Frise).
 */
export function ProfileTrophyRoom({ myUserId, name, riotId }: { myUserId: string | null; name: string; riotId: string }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const cards = usePlayerCards(myUserId)
  const tournamentCards = useTournamentCards({ userId: myUserId })
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!hasTrophiesApi()) return
    window.api.trophiesGetPublic().then(setIsPublic).catch(() => {})
  }, [])
  const toggle = async (v: boolean) => {
    setBusy(true)
    try {
      const next = await window.api.trophiesSetPublic(v)
      setIsPublic(next)
      // v2.0 audit (07/12): the change is confirmed.
      toast({ title: t(next ? 'playerProfile.public.onToast' : 'playerProfile.public.offToast') })
    }
    catch { toast({ title: t('rewards.publicFailed'), variant: 'destructive' }) }
    finally { setBusy(false) }
  }
  const list = Array.isArray(cards) ? cards : []
  const tot = totalsOf(list)
  const teams = [...new Set(list.map((c) => c.groupName).filter((x): x is string => !!x))]
  const rows: Array<[string, number]> = [
    ['first', tot.first], ['second', tot.second], ['third', tot.third], ['tops', tot.tops],
    ['tournaments', tot.tournaments], ['asSub', tot.asSub], ['games', tot.games], ['teams', tot.teams],
  ]
  return (
    <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[280px_minmax(0,1fr)]" data-testid="profile-trophies">
      <aside className="panel-surface flex max-h-full min-h-0 flex-col gap-3 self-start overflow-y-auto rounded-xl border border-rule p-4">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full border border-brand/60 font-condensed font-extrabold text-brand">{name.slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0"><p className="truncate font-semibold text-ink-hi">{name}</p><p className="truncate text-xs text-ink-low">{riotId}</p></div>
        </div>
        <div className="rounded-md border border-rule p-2.5">
          <div className="flex items-center gap-2.5">
            <Switch checked={isPublic} disabled={busy || !hasTrophiesApi()} onCheckedChange={(v) => { void toggle(v) }} aria-label={t('rewards.public')} />
            <b className="text-sm text-ink-hi">{t('rewards.public')}</b>
          </div>
          {/* Cyber (a): what becomes visible to every signed-in user. */}
          <p className="mt-1.5 text-[11px] leading-4 text-ink-low">{isPublic ? t('rewards.publicOn') : t('rewards.publicOff')}</p>
        </div>
        <ul className="divide-y divide-rule text-sm">
          {rows.map(([k, v]) => <li key={k} className="flex items-center justify-between py-1.5"><span className="text-ink">{t(`rewards.totals.${k}`)}</span><b className="tabular-nums text-ink-hi">{v}</b></li>)}
        </ul>
        {/* Counter-audit 10/12 (the panel ended ~230 px before the carousel): each team's results, real data the room
            already has (the team filter), on a window tall enough for it (from 1000 px). */}
        {teams.length > 0 && (
          <div className="hidden [@media(min-height:1000px)]:block">
            <h3 className="mb-1 text-xs font-semibold text-brand">{t('rewards.byTeam')}</h3>
            <ul className="divide-y divide-rule">
              {teams.map((team) => {
                const x = totalsOf(list.filter((c) => c.groupName === team))
                return (
                  <li key={team} className="py-1.5">
                    <p className="truncate text-sm font-semibold text-ink-hi">{team}</p>
                    <p className="text-xs tabular-nums text-ink-low">{t('rewards.teamLine', { first: x.first, second: x.second, third: x.third, count: x.tournaments })}</p>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        <CardsBreakdown cards={tournamentCards} />
        <div className="text-[11px] leading-4 text-ink-low">
          <p className="font-semibold text-ink">{t('rewards.subTitle')}</p>
          <p>{t('rewards.subLegend')}</p>
        </div>
      </aside>
      {cards === null ? <p className="text-sm text-ink-low">{t('rewards.loading')}</p> : (
        <PalmaresTabs cards={tournamentCards} myUserId={myUserId} emptyCards={t('tournamentCards.empty')}
          trophies={<TrophyHall cards={list} teams={teams} empty={t('rewards.emptyPlayer')} />} />
      )}
    </div>
  )
}

/**
 * Lot 26 · « Palmarès » of a player (maquette v2/52-trophees-5), opened from the back of their Lobby card: all their cards
 * in a window: a grid only (DECISIONS 04/12), 3 × 2 small cards a page. Private (FORBIDDEN): « palmarès privé ».
 */
export function PalmaresDialog({ open, onOpenChange, userId, name, subtitle }: { open: boolean; onOpenChange: (o: boolean) => void; userId: string | null; name: string; subtitle?: string }) {
  const { t } = useTranslation()
  const cards = usePlayerCards(open ? userId : null)
  const tournamentCards = useTournamentCards({ userId: open ? userId : null })
  const list = Array.isArray(cards) ? cards : []
  const tot = totalsOf(list)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[94vh] w-auto min-w-[640px] max-w-[96vw] flex-col gap-3 overflow-hidden p-5 [&>button.absolute]:hidden" data-testid="palmares">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex h-10 w-10 items-center justify-center rounded-full border border-brand/60 font-condensed font-extrabold text-brand">{name.slice(0, 2).toUpperCase()}</span>
            <div>
              <DialogDescription className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand">{[subtitle, t('rewards.visibleGroups')].filter(Boolean).join(' · ')}</DialogDescription>
              <DialogTitle className="font-condensed text-2xl font-extrabold leading-none text-ink-hi">{t('rewards.palmaresOf', { name })}</DialogTitle>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {Array.isArray(cards) && <span className="text-xs text-ink">{t('rewards.totalsTeam', { first: tot.first, podium: tot.second + tot.third, tops: tot.tops })}</span>}
            <button type="button" onClick={() => onOpenChange(false)} aria-label={t('common.close')} className="rounded-full border border-rule p-1 text-ink hover:text-ink-hi"><X className="h-4 w-4" /></button>
          </div>
        </div>
        {cards === 'private' ? (
          <p className="flex items-center gap-2 text-sm text-ink"><Lock className="h-4 w-4" aria-hidden />{t('rewards.private')}</p>
        ) : cards === null ? <p className="text-sm text-ink-low">{t('rewards.loading')}</p> : (
          <PalmaresTabs cards={tournamentCards} myUserId={null} emptyCards={t('tournamentCards.empty')} gridClassName="h-[min(60vh,560px)] flex-none" maxCols={3}
            trophies={<RewardGallery cards={list} empty={t('rewards.emptyPlayerOther', { name })} />} />
        )}
      </DialogContent>
    </Dialog>
  )
}
