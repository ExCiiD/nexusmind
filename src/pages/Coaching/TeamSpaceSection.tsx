import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/hooks/useToast'
import { GroupTeamGate } from '@/components/team/GroupTeamGate'
import { LftExportButton } from '@/components/lft/LftExportButton'
import { CardLookButton } from '@/components/team/CardLookButton'
import { RosterLinkButton } from '@/components/team/RosterLinkButton'
import { RosterTab } from '@/pages/Team/RosterTab'
import { isLegacyStaff } from '@/lib/permissions'
import type { Group } from '@/lib/collab'
import { LineupPanel } from '@/components/team/LineupPanel'
import { NextScrimBand } from '@/components/team/NextScrimBand'
import { LobbyCardFooter, LobbyCardUnverified, useLobbyForm } from '@/components/team/LobbyForm'
import { statsPlayerKeys } from '@/lib/tryoutsLogic'
import { useCachedResource } from '@/hooks/useCachedResource'
import { groupKey, invalidateGroupTryouts } from '@/lib/groupQueries'
import { canReadTryouts } from '@/lib/tryoutsView'
import type { RosterEntry, TrialCandidate } from '@/lib/trials'
import type { Team, TeamMember } from '@/lib/ipc'
import { useCollab } from '@/hooks/useCollab'
import { useCachedQuery } from '@/hooks/useCachedQuery'
import { useWeeklyAwards } from '@/hooks/useWeeklyAwards'
import { CARD_FRAMES, isCardFrameId, heldFrames, type CardFrameId } from '@/lib/cardFrameCore'
import { canManageRoster } from '@/lib/permissions'
import { PalmaresDialog } from '@/components/Rewards/TrophyRooms'

/**
 * Espace d'équipe: the roster of the selected group. Its players are the
 * group's (each joined with their Riot account; GroupTeamGate keeps the
 * local team in step), so nobody is added or removed here — the staff set
 * each player's lane, edit the cards and fetch champions. Staff edits are
 * published to the group, so other staff devices and the web see the same.
 */
/** `view`: the Lobby tab — « Roster » (the form, the next event, the actions and the cards) or « Subs & essais » (DECISIONS 05/12). */
export function TeamSpaceSection({ group, view = 'roster' }: { group: Group; view?: 'roster' | 'subs' }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  // Lot 26: « Palmarès » on a card's back opens the player's trophy room.
  const [palmares, setPalmares] = useState<{ userId: string; name: string; role: string } | null>(null)
  const publishTimer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(publishTimer.current), [])

  // 29/11 tryouts: the group's roster (members + guests) with starters and subs, and the trials in progress for the staff.
  // 30/11 (docs/contracts/roster.md): ONE list for the Lobby and Management, everyone officially in the group with a role.
  const rosterQ = useCachedResource<RosterEntry[]>(groupKey(group.id, 'roster-all'), () => (window.api.groupRosterList ?? window.api.rosterList)(group.id))
  const canRead = canReadTryouts(group.myRole, group.myStaffRoles)
  const trialsQ = useCachedResource<TrialCandidate[]>(canRead ? groupKey(group.id, 'trials-lobby') : null, () => window.api.trialsList(group.id))
  // v2/27: champions, last 5 results and KDA under each card, and the team's form (lobbyFormGet, contract § 6).
  const form = useLobbyForm(group.id)
  // Lot 9 (30/11): the status frames of each card, read from data that exists (lineup, captain, joinedAt, Essais, and
  // my own review streak, the only one this device knows).
  const { myUserId } = useCollab()
  const streak = useCachedQuery<{ weeks: number } | null>('games:review-streak', async () => (window.api.reviewStreakGet ? await window.api.reviewStreakGet() : null)).data ?? null
  const framesOf = useMemo(() => {
    const roster = rosterQ.data ?? []
    const trials = (trialsQ.data ?? []).filter((c) => c.status === 'invited' || c.status === 'trialing')
    return (m: TeamMember): CardFrameId[] => {
      const keys = statsPlayerKeys(m)
      const entry = roster.find((r) => (r.key && keys.includes(r.key)) || statsPlayerKeys(r).some((k) => keys.includes(k)))
      const gm = entry?.userId ? group.members.find((x) => x.userId === entry.userId) : undefined
      const onTrial = !!entry && trials.some((c) => (entry.userId && c.userId === entry.userId) || (entry.guestId && c.guestId === entry.guestId))
      return heldFrames({
        lineup: entry?.lineup ?? null,
        isCaptain: gm?.isCaptain,
        joinedAt: gm?.joinedAt,
        onTrial,
        reviewStreakWeeks: entry?.userId && entry.userId === myUserId ? streak?.weeks ?? null : null,
      })
    }
  }, [rosterQ.data, trialsQ.data, group.members, myUserId, streak])
  const myMemberOf = (team: Team): TeamMember | undefined => {
    const mine = (rosterQ.data ?? []).find((r) => r.userId && r.userId === myUserId)
    if (!mine) return undefined
    const keys = [mine.key, ...statsPlayerKeys(mine)].filter((k): k is string => !!k)
    return (team.members ?? []).find((m) => statsPlayerKeys(m).some((k) => keys.includes(k)))
  }

  const reloadLineup = () => { invalidateGroupTryouts(group.id); void rosterQ.load(); void trialsQ.load() }

  const publishSoon = (teamId: string) => {
    if (!isLegacyStaff(group.myRole, group.myStaffRoles) || !window.api.teamPublishToGroup) return
    clearTimeout(publishTimer.current)
    publishTimer.current = setTimeout(() => {
      window.api.teamPublishToGroup?.(group.id, teamId).catch((err: Error) => {
        toast({ title: t('team.space.publishFailed'), description: err.message, variant: 'destructive' })
      })
    }, 1500)
  }

  return (
    // Refonte v2 (v2/27): the next match above the cards.
    view === 'subs' ? (
      // « Subs & essais »: the lineup panel over the whole height, scrolling inside only when it is longer.
      <div className="relative min-h-0 flex-1" data-testid="lobby-subs">
        <div className="absolute inset-0 overflow-y-auto pr-1">
          <GroupTeamGate group={group}>
            {(team) => rosterQ.data
              ? <LineupPanel group={group} teamMembers={team.members ?? []} roster={rosterQ.data.filter((r) => r.lineup !== 'starter')} trials={(trialsQ.data ?? []).filter((c) => c.status === 'trialing')} canEdit={canManageRoster(group.myRole, group.myStaffRoles, group.myCoachLevel)} onChanged={reloadLineup} />
              : null}
          </GroupTeamGate>
        </div>
      </div>
    ) : (
    <div className="flex min-h-0 flex-1 flex-col gap-6">
    {form && form.team.lastResults.length > 0 && (
      <p className="-mb-2 text-[13px] font-medium text-ink" data-testid="lobby-team-form">
        {t('teamV2.form.line', { wins: form.team.lastResults.filter((r) => r === 'W').length, count: form.team.lastResults.length })}
      </p>
    )}
    <NextScrimBand groupId={group.id} canRemind={isLegacyStaff(group.myRole, group.myStaffRoles)} />
    <GroupTeamGate group={group}>
      {(team, reload) => (
        <RosterTab
          team={team}
          loading={false}
          groupManaged
          fill
          onChange={() => { void reload(); publishSoon(team.id) }}
          logoUrl={group.logoUrl}
          lineup={rosterQ.data ? { roster: rosterQ.data.filter((r) => r.plays !== false) } : undefined}
          framesOf={framesOf}
          onPalmares={(m) => {
            const keys = statsPlayerKeys(m)
            const entry = (rosterQ.data ?? []).find((r) => (r.key && keys.includes(r.key)) || statsPlayerKeys(r).some((k) => keys.includes(k)))
            if (!entry?.userId) return undefined
            const userId = entry.userId
            return () => setPalmares({ userId, name: m.displayName || entry.riotId || '?', role: m.role })
          }}
          actions={<><LobbyCardLookButton team={team} me={myMemberOf(team)} framesOf={framesOf} /><RosterLinkButton group={group} /><LftExportButton team={team} /></>}
          // v2/27: champions, last 5 results and KDA under each card, once Back serves them (asked by the Chief, 29/11).
          cardFooter={(m) => {
            const keys = statsPlayerKeys(m)
            const p = form?.players.find((x) => keys.includes(x.key))
            if (p) return <LobbyCardFooter player={p} />
            // 03/12/2026: a member the server has not verified gets the reason, not an empty footer.
            const entry = (rosterQ.data ?? []).find((r) => (r.key && keys.includes(r.key)) || statsPlayerKeys(r).some((k) => keys.includes(k)))
            const gm = entry?.userId ? group.members.find((x) => x.userId === entry.userId) : undefined
            if (!entry || entry.kind !== 'member' || !gm || gm.puuid === undefined || gm.puuid) return null
            return <LobbyCardUnverified status={gm.puuidStatus === 'not_found' || gm.puuidStatus === 'conflict' ? gm.puuidStatus : null}
              name={m.displayName || entry.riotId || ''} mine={!!myUserId && entry.userId === myUserId} onVerified={() => { void reload() }} />
          }}
        />
      )}
    </GroupTeamGate>
    <PalmaresDialog open={!!palmares} onOpenChange={(o) => { if (!o) setPalmares(null) }} userId={palmares?.userId ?? null} name={palmares?.name ?? ''}
      subtitle={palmares ? [t(`team.roster.roles.${palmares.role}`, { defaultValue: palmares.role }), group.name].join(' · ') : undefined} />
    </div>
    )
  )
}

/** « Apparence des cartes » with the frames I hold on my card (this week's awards plus my status frames). */
function LobbyCardLookButton({ team, me, framesOf }: { team: Team; me: TeamMember | undefined; framesOf: (m: TeamMember) => CardFrameId[] }) {
  const awards = useWeeklyAwards(team.id)
  // My Solo/Duo tier proposes a tint (lot 9); desktop only, cached 5 min by the main process.
  const rankQ = useCachedQuery<string | null>(me ? `team:${team.id}:my-rank:${me.id}` : null, async () => {
    const all = window.api.teamMemberRanks ? await window.api.teamMemberRanks(team.id) : []
    const r = all.find((x) => x.memberId === me?.id)
    return r?.status === 'ok' ? r.ranks.solo?.tier ?? null : null
  })
  const myFrames = useMemo(() => {
    if (!me) return []
    const held = new Set<CardFrameId>([...(awards?.holders ?? []).filter((h) => h.memberId === me.id).map((h) => h.kind).filter(isCardFrameId), ...framesOf(me)])
    return CARD_FRAMES.filter((f) => held.has(f))
  }, [me, awards, framesOf])
  return <CardLookButton myFrames={myFrames} rankTier={rankQ.data ?? null} />
}
