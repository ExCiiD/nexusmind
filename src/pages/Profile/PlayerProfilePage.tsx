import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useCollab } from '@/hooks/useCollab'
import { PalmaresDialog } from '@/components/Rewards/TrophyRooms'
import { usePlayerCompetitive } from '@/components/PlayerProfile/usePlayerCompetitive'
import { ProfileStateNote } from '@/components/PlayerProfile/shared'
import { PlayerTournamentsPanel } from '@/components/PlayerProfile/PlayerTournamentsPanel'
import { PlayerScrimsPanel } from '@/components/PlayerProfile/PlayerScrimsPanel'

type Tab = 'tournaments' | 'scrims'

/**
 * A teammate's profile (07/12, DECISIONS 07/12 « Profil joueur »), opened from the Lobby (the card's « Palmarès ») and
 * Coaching › Joueurs: their tournaments and scrims, all teams together, and their palmarès. Who may see it is the
 * server's (get_player_competitive_profile): the player, the members and staff of their groups, everyone signed in
 * when they turned « Profil public » on; otherwise « Profil privé ». My own id goes to my profile.
 */
export function PlayerProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { userId = '' } = useParams()
  const { myUserId } = useCollab()
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') === 'scrims' ? 'scrims' : 'tournaments'
  const setTab = (x: Tab) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', x); return n }, { replace: true })
  const [palmares, setPalmares] = useState(params.get('palmares') === '1')
  const state = usePlayerCompetitive(userId || null)

  if (myUserId && userId === myUserId) return <Navigate to={`/profile?view=${tab}`} replace />
  const player = state.status === 'ready' ? state.profile.player : null
  const name = player?.displayName ?? player?.riotId?.split('#')[0] ?? params.get('name') ?? t('playerProfile.player')

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 animate-fade-in" data-testid="player-profile">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3" data-testid="profile-header">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" />{t('playerProfile.back')}</Button>
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-brand/60 font-condensed font-extrabold text-brand">{name.slice(0, 2).toUpperCase()}</span>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-extrabold leading-tight text-hextech-text-bright">{name}</h1>
            <p className="truncate text-xs text-ink-low">{[player?.riotId, state.status === 'ready' ? t('playerProfile.visibleTo') : null].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        {state.status !== 'private' && <Button variant="outline" className="gap-1.5" onClick={() => setPalmares(true)}><Trophy className="h-4 w-4" />{t('playerProfile.palmares')}</Button>}
      </div>

      <div role="tablist" aria-label={t('playerProfile.tabsLabel')} className={cn('flex gap-1 border-b border-rule', state.status === 'private' && 'invisible')}>
        {(['tournaments', 'scrims'] as const).map((v) => (
          <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={cn('-mb-px h-9 border-b-2 px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link',
              tab === v ? 'border-brand text-ink-hi' : 'border-transparent text-ink-low hover:text-ink-hi')}>
            {t(`rewards.profileTab.${v}`)}
          </button>
        ))}
      </div>

      {state.status !== 'ready' ? <ProfileStateNote state={state} /> : tab === 'tournaments'
        ? <PlayerTournamentsPanel profile={state.profile} self={false} />
        : <PlayerScrimsPanel profile={state.profile} self={false} />}

      <PalmaresDialog open={palmares && state.status !== 'private'} onOpenChange={(o) => { setPalmares(o); if (!o && params.has('palmares')) setParams((p) => { const n = new URLSearchParams(p); n.delete('palmares'); return n }, { replace: true }) }}
        userId={userId || null} name={name} />
    </div>
  )
}

