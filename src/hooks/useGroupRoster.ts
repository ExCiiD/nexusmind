/**
 * 12/12 (DECISIONS « Un seul roster partout »): the group's roster as every screen shows it (src/lib/rosterCore.ts),
 * and the profile lane it falls back on (rule 2).
 */
import { useCallback, useMemo } from 'react'
import { useUserStore } from '@/store/useUserStore'
import { useRosterEntries } from '@/components/team/PlayerStatusBadge'
import { useTrialPools } from '@/pages/Team/TrialPoolSection'
import { buildRoster, type Roster, type RosterInputs } from '@/lib/rosterCore'
import { normText } from '@/lib/personMatch'
import type { TeamMember } from '@/lib/ipc'

/**
 * The lane on a player's profile. Only this device's own profile is known (its main role); another player's profile
 * lane is not published, so they rely on the lane the staff set.
 */
export function useProfileLaneOf(): NonNullable<RosterInputs['profileLaneOf']> {
  const user = useUserStore((s) => s.user)
  return useCallback((p) => {
    if (!user?.mainRole) return null
    const mine = (user.puuid && p.puuid === user.puuid)
      || (!!p.riotId && normText(p.riotId) === normText(`${user.summonerName}#${user.tagLine}`))
    return mine ? user.mainRole : null
  }, [user?.mainRole, user?.puuid, user?.summonerName, user?.tagLine])
}

/** The roster of a group: its roster entries, the group team's lanes, the trial files the user can read. */
export function useGroupRoster(groupId: string | null | undefined, teamMembers: readonly TeamMember[] | undefined): Roster {
  const entries = useRosterEntries(groupId)
  const trials = useTrialPools(groupId)
  const profileLaneOf = useProfileLaneOf()
  return useMemo(() => buildRoster({ entries, teamMembers: teamMembers ?? [], trials: trials.all, profileLaneOf }), [entries, teamMembers, trials.all, profileLaneOf])
}
