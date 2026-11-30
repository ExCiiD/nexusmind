import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { MatchHeaderStrip } from './MatchHeaderStrip'
import { TeamSessionStatsTable } from './TeamSessionStatsTable'
import { DuelComparisonTable } from './DuelComparisonTable'
import {
  resolveOurTeamId, buildSideStats, buildHeaderSummary, buildDuelRows, matchParticipantToMember, participantName,
  type RiotIdMember, type RiotMatch,
} from '@/lib/teamSessionStatsCore'
import { guestIdOfKey, guestKey, sideIdentity } from '@/lib/sessionRosterCore'
import { useGuestMarks } from '@/components/team/GuestMark'
import type { Group } from '@/lib/collab'
import type { TeamSessionGame } from '@/lib/teamSessions'

interface Props {
  game: TeamSessionGame
  group: Group
  canManage: boolean
  /** Called once ourTeamId is resolved+cached for the first time, so the
   *  parent re-fetches and the next render skips resolution entirely. */
  onOurTeamIdResolved: () => void
}

/**
 * One reported game's stats (Phase 4, Planning rework): fetches (or reads
 * the cache for) the raw match, resolves which side is "ours" the first
 * time, then renders the header strip + full stats table + duel
 * comparison. Each game card fetches independently on mount — a session
 * typically has a handful of games, not hundreds, and the match is cached
 * server-side after the first fetch either way.
 */
export function TeamSessionGameCard({ game, group, canManage, onOurTeamIdResolved }: Props) {
  const { t } = useTranslation()
  const [match, setMatch] = useState<RiotMatch | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [ourTeamId, setOurTeamId] = useState<100 | 200 | null>(game.ourTeamId)
  const [enemyTeamName, setEnemyTeamName] = useState(game.enemyTeamName)
  // Lot 12 (v2/37 § 4, contract tryouts-guests-everywhere § 8.4): the members, then the guests with the key
  // `guest:<id>` and their verified puuid, so a trial player is recognised by puuid and tagged.
  const guestMarks = useGuestMarks(group.id)
  const players = useMemo<RiotIdMember[]>(() => [
    ...group.members.map((m) => ({ userId: m.userId, riotId: m.riotId ?? null, displayName: m.displayName ?? null, puuid: null, guestId: null })),
    ...guestMarks.guests.filter((g) => !g.mergedUserId).map((g) => ({
      userId: guestKey(g.id), riotId: `${g.gameName}#${g.tagLine}`, displayName: `${g.gameName}#${g.tagLine}`,
      puuid: g.puuid && g.puuidStatus === 'verified' ? g.puuid : null, guestId: g.id,
    })),
  ], [group.members, guestMarks.guests])
  const playersRef = useRef(players)
  playersRef.current = players

  useEffect(() => {
    let cancelled = false
    setError(null)
    window.api.teamSessionFetchMatch(game.id)
      .then(async (raw) => {
        if (cancelled) return
        const m = raw as RiotMatch
        setMatch(m)
        if (!game.ourTeamId) {
          const side = sideIdentity(playersRef.current)
          const resolved = resolveOurTeamId(m.info.participants, side.riotIds, side.puuids)
          if (resolved) {
            setOurTeamId(resolved)
            await window.api.teamSessionSetOurTeamId(game.id, resolved)
            onOurTeamIdResolved()
          }
        }
      })
      .catch((err) => { if (!cancelled) setError((err as Error).message) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-fetch only when the game itself changes, not on every parent re-render
  }, [game.id])

  const saveEnemyName = async (name: string | null) => {
    setEnemyTeamName(name)
    await window.api.teamSessionSetEnemyTeamName(game.id, name)
  }

  if (error) {
    return <Card><CardContent className="p-4 text-sm text-[#E24C3A]">{error}</CardContent></Card>
  }
  if (!match) {
    return (
      <Card>
        <CardContent className="flex items-center gap-2 p-4 text-sm text-hextech-text-dim">
          <Loader2 className="h-4 w-4 animate-spin" />{t('teamSession.loadingGame', { defaultValue: 'Loading game stats…' })}
        </CardContent>
      </Card>
    )
  }
  if (!ourTeamId) {
    return (
      <Card>
        <CardContent className="p-4 text-sm text-hextech-text-dim">
          {t('teamSession.cantIdentifySide', { defaultValue: "Couldn't tell which side is yours for this game — check that the group's Riot IDs are set." })}
        </CardContent>
      </Card>
    )
  }

  const durationSec = match.info.gameDuration
  const participants = match.info.participants
  const ourParticipants = participants.filter((p) => p.teamId === ourTeamId)
  const enemyParticipants = participants.filter((p) => p.teamId !== ourTeamId && (p.teamId === 100 || p.teamId === 200))
  const ourWin = ourParticipants[0]?.win ?? false

  const ourSide = buildSideStats(ourParticipants, durationSec, (p) => {
    const member = matchParticipantToMember(p, players)
    return member
      ? { id: member.userId, displayName: member.displayName || member.riotId || participantName(p) }
      : { id: p.puuid, displayName: participantName(p) }
  })
  const enemySide = buildSideStats(enemyParticipants, durationSec, (p) => ({ id: p.puuid, displayName: participantName(p) }))
  const header = buildHeaderSummary(ourSide, enemySide, durationSec, ourWin)
  const duelRows = buildDuelRows(ourSide, enemySide)

  return (
    <div className="space-y-3">
      <MatchHeaderStrip
        header={header}
        ourTeamName={group.name}
        enemyTeamName={enemyTeamName}
        canEditEnemyName={canManage}
        onSaveEnemyName={saveEnemyName}
      />
      <TeamSessionStatsTable
        ourSide={ourSide}
        enemySide={enemySide}
        ourTeamName={group.name}
        enemyTeamName={enemyTeamName || t('teamSession.enemyDefault', { defaultValue: 'Ennemy' })}
        markOf={(p) => guestMarks.markOf(guestIdOfKey(p.memberId))}
      />
      <DuelComparisonTable rows={duelRows} />
    </div>
  )
}
