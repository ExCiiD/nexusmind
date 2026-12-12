import { normalizeRole } from './teamIdentity'
import { isRealPuuid, normName, participantName } from './matchSide'
import type { SynergyPlayerStats } from './synergyStats'

/**
 * Per-game stats & duel comparison (Phase 4, Planning rework —
 * docs/PLAN_GESTION_EQUIPE.md §9). Pure, shared desktop/web — the raw Riot
 * match-v5 payload is fetched and cached by a platform-specific call
 * (`window.api.teamSessionFetchMatch`, since desktop's riotClient.ts and
 * web's riotWeb.ts each have their own fetch plumbing); everything from
 * there on (which side is "ours", per-player stats, duel pairing) is one
 * shared computation so the two platforms can never disagree on the
 * numbers they show.
 */

export interface RiotMatchParticipant {
  puuid: string
  teamId: number
  teamPosition?: string
  individualPosition?: string
  championName?: string
  kills: number
  deaths: number
  assists: number
  win: boolean
  totalMinionsKilled?: number
  neutralMinionsKilled?: number
  totalDamageDealtToChampions?: number
  totalDamageTaken?: number
  timeCCingOthers?: number
  totalTimeCCDealt?: number
  visionScore?: number
  wardsPlaced?: number
  wardsKilled?: number
  detectorWardsPurchased?: number
  visionWardsBoughtInGame?: number
  goldEarned?: number
  champExperience?: number
  riotIdGameName?: string
  riotIdTagline?: string
  summonerName?: string
}

export interface RiotMatch {
  info: {
    gameDuration: number
    participants: RiotMatchParticipant[]
  }
}

// Moved to matchSide.ts (importable by the main process), re-exported for the existing callers.
export { participantName, resolveOurTeamId } from './matchSide'

/**
 * A player of the group for the session sheets. `userId` is the row key: the member's user id, or `guest:<id>` for
 * a guest without an Ascend account (sessionRosterCore.ts, docs/contracts/tryouts-guests-everywhere.md).
 * `puuid`: a verified one only (the server's), matched before the in-game name.
 */
export interface RiotIdMember {
  userId: string; riotId: string | null; displayName: string | null; puuid?: string | null; guestId?: string | null
  /** 02/12: the member's VERIFIED linked accounts (linkedAccountsCore.ts): one player whatever account they play. */
  accounts?: ReadonlyArray<{ puuid?: string | null; gameName?: string | null; tagLine?: string | null }> | null
}

/**
 * Matches one match participant to a player of the group: by verified puuid first. The Riot ID game name
 * (case-insensitive, tag ignored) is only the fallback when the participant's puuid is nobody's (a game stored under
 * an older key, an unverified account), as before. Cyber D2 (30/11): a name both a member and a guest of the group
 * declare is ambiguous and matches nobody, so an unverified guest's games never go to a member who declares the same
 * Riot ID (B1), nor a member's games to the guest.
 */
export function matchParticipantToMember(p: RiotMatchParticipant, members: RiotIdMember[]): RiotIdMember | undefined {
  // Cyber 12/12 (b): a client placeholder (« lcu-unknown-1 ») is nobody's puuid.
  if (isRealPuuid(p.puuid)) {
    const byPuuid = members.filter((m) => (m.puuid && m.puuid === p.puuid) || (m.accounts ?? []).some((a) => a.puuid && a.puuid === p.puuid))
    // Cyber LA1 (02/12): a puuid two different members claim (a main and someone's linked account) matches nobody.
    if (byPuuid.length > 1) return undefined
    if (byPuuid.length === 1) return byPuuid[0]
  }
  // Cyber 12/12: names compared trimmed, lower case and NFC; tags also without any space.
  const nfc = (x: string) => normName(x.normalize('NFC'))
  const tagOf = (x: string) => nfc(x).replace(/\s/g, '')
  const name = nfc(participantName(p))
  // Cyber 12/12 (a): when both the game and the account carry a tag, the tag must match too (a namesake with another
  // tag is someone else). Without a tag on either side, the name alone, as before.
  const tag = tagOf((p as { riotIdTagline?: string }).riotIdTagline ?? '')
  const sameId = (gameName: string, tagLine: string | null | undefined) => nfc(gameName) === name
    && (!tag || !tagLine || tagOf(tagLine) === tag)
  // 02/12: a linked account's game name counts like the main one (only verified accounts are ever attached).
  const byName = members.filter((m) => (m.riotId && sameId(m.riotId.split('#')[0], m.riotId.split('#')[1]))
    || (m.accounts ?? []).some((a) => a.gameName && sameId(a.gameName, a.tagLine)))
  const isGuest = (m: RiotIdMember) => !!m.guestId || (typeof m.userId === 'string' && m.userId.startsWith('guest:'))
  if (byName.some(isGuest) && byName.some((m) => !isGuest(m))) return undefined
  return byName[0]
}



/**
 * One match's participants on one side → the same `SynergyPlayerStats[]`
 * shape team.ipc.ts's multi-match aggregator produces (gamesPlayed is
 * always 1 here), so the shared `StatsTable` component renders a single
 * game identically to a multi-game average. `nameFor` resolves a stable
 * id/label per participant — a roster member for "our" side, the raw
 * in-game name for the enemy side (no roster to match against there).
 */
export function buildSideStats(
  participants: RiotMatchParticipant[],
  durationSec: number,
  nameFor: (p: RiotMatchParticipant) => { id: string; displayName: string; role?: string },
): SynergyPlayerStats[] {
  if (participants.length === 0 || durationSec <= 0) return []
  const durationMin = durationSec / 60
  const totals = {
    dmg: participants.reduce((s, p) => s + (p.totalDamageDealtToChampions ?? 0), 0),
    gold: participants.reduce((s, p) => s + (p.goldEarned ?? 0), 0),
    vision: participants.reduce((s, p) => s + (p.visionScore ?? 0), 0),
    dmgTaken: participants.reduce((s, p) => s + (p.totalDamageTaken ?? 0), 0),
    cc: participants.reduce((s, p) => s + (p.timeCCingOthers ?? p.totalTimeCCDealt ?? 0), 0),
    kills: participants.reduce((s, p) => s + (p.kills ?? 0), 0),
  }

  return participants.map((p): SynergyPlayerStats => {
    const { id, displayName, role } = nameFor(p)
    const cs = (p.totalMinionsKilled ?? 0) + (p.neutralMinionsKilled ?? 0)
    const cc = p.timeCCingOthers ?? p.totalTimeCCDealt ?? 0
    const gold = p.goldEarned ?? 0
    const dmg = p.totalDamageDealtToChampions ?? 0
    const vision = p.visionScore ?? 0
    const dmgTaken = p.totalDamageTaken ?? 0
    const champKey = p.championName ?? 'Unknown'
    return {
      memberId: id,
      displayName,
      role: role ?? normalizeRole(p.teamPosition || p.individualPosition),
      gamesPlayed: 1,
      wins: p.win ? 1 : 0,
      winRate: p.win ? 100 : 0,
      averages: {
        kda: p.deaths > 0 ? (p.kills + p.assists) / p.deaths : p.kills + p.assists,
        kills: p.kills,
        deaths: p.deaths,
        assists: p.assists,
        cs,
        csPerMin: cs / durationMin,
        damage: dmg,
        damagePerMin: dmg / durationMin,
        damageTaken: dmgTaken,
        ccTime: cc,
        visionScore: vision,
        wardsPlaced: p.wardsPlaced ?? 0,
        wardsKilled: p.wardsKilled ?? 0,
        controlWards: p.detectorWardsPurchased ?? p.visionWardsBoughtInGame ?? 0,
        gold,
        goldPerMin: gold / durationMin,
        xpPerMin: (p.champExperience ?? 0) / durationMin,
        damagePerGold: gold > 0 ? dmg / gold : 0,
      },
      shares: {
        damagePct: totals.dmg > 0 ? (dmg / totals.dmg) * 100 : 0,
        goldPct: totals.gold > 0 ? (gold / totals.gold) * 100 : 0,
        visionPct: totals.vision > 0 ? (vision / totals.vision) * 100 : 0,
        damageTakenPct: totals.dmgTaken > 0 ? (dmgTaken / totals.dmgTaken) * 100 : 0,
        ccPct: totals.cc > 0 ? (cc / totals.cc) * 100 : 0,
        kpPct: totals.kills > 0 ? ((p.kills + p.assists) / totals.kills) * 100 : 0,
      },
      byChampion: [{ championKey: champKey, games: 1, wins: p.win ? 1 : 0, winRate: p.win ? 100 : 0 }],
    }
  })
}

export interface MatchHeaderSummary {
  ourWin: boolean
  durationSec: number
  our: { kills: number; deaths: number; assists: number; gold: number; vision: number; damage: number }
  enemy: { kills: number; deaths: number; assists: number; gold: number; vision: number; damage: number }
}

/** KDA/Gold/Vision/duration side-by-side for the match header strip. */
export function buildHeaderSummary(ourSide: SynergyPlayerStats[], enemySide: SynergyPlayerStats[], durationSec: number, ourWin: boolean): MatchHeaderSummary {
  const sum = (side: SynergyPlayerStats[]) => ({
    kills: side.reduce((s, p) => s + p.averages.kills, 0),
    deaths: side.reduce((s, p) => s + p.averages.deaths, 0),
    assists: side.reduce((s, p) => s + p.averages.assists, 0),
    gold: side.reduce((s, p) => s + p.averages.gold, 0),
    vision: side.reduce((s, p) => s + p.averages.visionScore, 0),
    damage: side.reduce((s, p) => s + p.averages.damage, 0),
  })
  return { ourWin, durationSec, our: sum(ourSide), enemy: sum(enemySide) }
}

export interface DuelRow {
  role: string
  our: SynergyPlayerStats | null
  enemy: SynergyPlayerStats | null
}

/** Canonical lane order, same convention as teamIdentity.ts's normalizeRole. */
export const DUEL_ROLE_ORDER = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'] as const

/**
 * Pairs both sides by normalized lane for a table-based duel comparison —
 * not a radar chart (the user's final, authoritative request dropped
 * "graphique" in favor of "un tableau identique"; see the Phase 3-5 plan's
 * Context section for that call).
 */
export function buildDuelRows(ourSide: SynergyPlayerStats[], enemySide: SynergyPlayerStats[]): DuelRow[] {
  return DUEL_ROLE_ORDER.map((role) => ({
    role,
    our: ourSide.find((p) => p.role === role) ?? null,
    enemy: enemySide.find((p) => p.role === role) ?? null,
  }))
}

export interface SessionPerformance {
  gamesCounted: number
  wins: number
  losses: number
  avgDurationSec: number
  our: { kills: number; deaths: number; assists: number; gold: number; vision: number; damage: number }
  enemy: { kills: number; deaths: number; assists: number; gold: number; vision: number; damage: number }
}

/** Minimal shape-check — `game.matchJson` is `unknown` on the wire (jsonb
 *  column), this is the one spot that trusts it's actually a RiotMatch. */
function asRiotMatch(value: unknown): RiotMatch | null {
  const v = value as { info?: { participants?: unknown; gameDuration?: unknown } } | null
  if (v?.info && Array.isArray(v.info.participants) && typeof v.info.gameDuration === 'number') return v as RiotMatch
  return null
}

/**
 * "Session performance" (Phase 5, Planning rework) — sums Phase 4's
 * per-game header summary across every game whose stats have already been
 * loaded at least once (so this never triggers extra Riot fetches itself;
 * it reads the `match_json`/`our_team_id` already cached on each game row).
 * Returns null when no game has been resolved yet.
 */
export function buildSessionPerformance(games: Array<{ matchJson: unknown; ourTeamId: 100 | 200 | null }>): SessionPerformance | null {
  const zero = { kills: 0, deaths: 0, assists: 0, gold: 0, vision: 0, damage: 0 }
  let gamesCounted = 0, wins = 0, losses = 0, totalDurationSec = 0
  const our = { ...zero }
  const enemy = { ...zero }

  for (const g of games) {
    if (!g.ourTeamId) continue
    const match = asRiotMatch(g.matchJson)
    if (!match) continue
    const durationSec = match.info.gameDuration
    const ourParticipants = match.info.participants.filter((p) => p.teamId === g.ourTeamId)
    const enemyParticipants = match.info.participants.filter((p) => p.teamId !== g.ourTeamId && (p.teamId === 100 || p.teamId === 200))
    if (ourParticipants.length === 0) continue

    gamesCounted++
    totalDurationSec += durationSec
    if (ourParticipants[0].win) wins++; else losses++

    for (const p of ourParticipants) {
      our.kills += p.kills; our.deaths += p.deaths; our.assists += p.assists
      our.gold += p.goldEarned ?? 0; our.vision += p.visionScore ?? 0; our.damage += p.totalDamageDealtToChampions ?? 0
    }
    for (const p of enemyParticipants) {
      enemy.kills += p.kills; enemy.deaths += p.deaths; enemy.assists += p.assists
      enemy.gold += p.goldEarned ?? 0; enemy.vision += p.visionScore ?? 0; enemy.damage += p.totalDamageDealtToChampions ?? 0
    }
  }

  if (gamesCounted === 0) return null
  return { gamesCounted, wins, losses, avgDurationSec: totalDurationSec / gamesCounted, our, enemy }
}
