/**
 * « Compte trouvé » card of the onboarding (window.api.lookupRiotAccount, RiotAccountPreview in src/lib/ipc.ts),
 * docs/contracts/refonte-v2-data.md. Pure: the desktop (electron/main/refonteData.ts) and the web
 * (web/src/refonteDataWeb.ts) load the Riot data through the proxy and build the preview here.
 */
import { parseLeagueEntries } from './rankCore'

/** Recent ranked solo games read for the roles (current season only). */
export const PREVIEW_ROLE_GAMES = 10
/** A preview stays this long (the onboarding asks again on every keystroke pause and server change). */
export const PREVIEW_TTL_MS = 10 * 60_000
/** A Riot ID that does not exist is remembered a shorter time: the player may be creating it. */
export const PREVIEW_MISSING_TTL_MS = 60_000

/** What the onboarding shows of a Riot ID before connecting it (see lookupRiotAccount). */
export interface RiotAccountPreview {
  gameName: string
  tagLine: string
  profileIconId?: number | null
  /** e.g. "EMERALD II", null when unranked. */
  rank?: string | null
  /** Lanes from the recent ranked games, most played first: TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY. */
  roles?: string[]
  /** Ranked games this season, null when unknown. */
  rankedGames?: number | null
}

const LANES = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'] as const

/** Lanes of the player in those games, most played first (ties: Riot's lane order). */
export function rolesOf(matches: readonly unknown[], puuid: string): string[] {
  const count = new Map<string, number>()
  for (const m of matches) {
    const p = (m as any)?.info?.participants?.find((x: any) => x?.puuid === puuid)
    const lane = p?.teamPosition
    if (LANES.includes(lane)) count.set(lane, (count.get(lane) ?? 0) + 1)
  }
  return [...count.entries()]
    .sort(([a, na], [b, nb]) => nb - na || LANES.indexOf(a as never) - LANES.indexOf(b as never))
    .map(([lane]) => lane)
}

export function buildAccountPreview(input: {
  account: { puuid: string; gameName: string; tagLine: string }
  profileIconId: number | null
  leagueEntries: unknown
  matches: readonly unknown[]
}): RiotAccountPreview {
  const solo = parseLeagueEntries(input.leagueEntries).solo
  return {
    gameName: input.account.gameName,
    tagLine: input.account.tagLine,
    profileIconId: input.profileIconId,
    rank: solo ? [solo.tier, solo.division].filter(Boolean).join(' ') : null,
    roles: rolesOf(input.matches, input.account.puuid),
    // Ranked solo games of the season: Riot's win and loss counters reset with the season.
    rankedGames: solo ? solo.wins + solo.losses : null,
  }
}

/** No such Riot ID: account-v1 answers 404 for an unknown one, 400 for a malformed one. */
export const isNotFound = (e: unknown): boolean => {
  const err = e as { status?: number; message?: string; name?: string } | null
  return err?.status === 404 || err?.status === 400 || err?.name === 'RiotNotFoundError'
    || /\b(404|400)\b|not.?found/i.test(String(err?.message ?? ''))
}

/**
 * Cache and dedup of the previews, by Riot ID (case and spaces ignored) and server. A lookup in flight is shared,
 * a failure is not kept.
 */
export function createPreviewCache(now: () => number = Date.now) {
  const entries = new Map<string, { at: number; ttl: number; value: Promise<RiotAccountPreview | null> }>()
  const keyOf = (gameName: string, tagLine: string, region: string) =>
    `${gameName.trim().toLowerCase().replace(/\s+/g, '')}#${tagLine.trim().toLowerCase()}@${region.trim().toUpperCase()}`
  return {
    get(gameName: string, tagLine: string, region: string, load: () => Promise<RiotAccountPreview | null>): Promise<RiotAccountPreview | null> {
      const key = keyOf(gameName, tagLine, region)
      const hit = entries.get(key)
      if (hit && now() - hit.at < hit.ttl) return hit.value
      const value = load()
      const entry = { at: now(), ttl: PREVIEW_TTL_MS, value }
      entries.set(key, entry)
      value.then((v) => { if (v === null) entry.ttl = PREVIEW_MISSING_TTL_MS }, () => { if (entries.get(key) === entry) entries.delete(key) })
      if (entries.size > 200) entries.delete(entries.keys().next().value as string)
      return value
    },
    clear: () => entries.clear(),
  }
}
