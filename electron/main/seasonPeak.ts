/**
 * 05/12/2026 · The season peak of the LFT announcement (DECISIONS 05/12): the IO around src/lib/seasonPeakCore.ts.
 *  - The player's own peak: read in the League client (lcuMyRankedStats, the logged-in account only, and only when
 *    its Riot ID is the app's player), kept on this PC (UserPreference, tier and division per queue, this season),
 *    at most once every 10 minutes.
 *  - Shared: sent to the player's groups (submit_season_peak: the server takes the player's verified puuid; only tier
 *    and division go), and the teammates' peaks are read back from group_season_peaks.
 * While migration 20261205120000 is not applied, the shared part answers nothing and is not tried again for an hour;
 * the player's own peak still works.
 */
import { getPrisma } from './database'
import { lcuMyRankedStats } from './lcuClient'
import { getSupabase, getSessionUserId } from './cloud/supabase'
import { isSharedUnavailable } from '../../src/lib/weeklyAwardsSharedCore'
import {
  SEASON_PEAK_KEY,
  mergeStoredSeasonPeak,
  parseLcuRankedStats,
  parseSharedSeasonPeaks,
  parseStoredSeasonPeak,
  seasonOf,
  type StoredSeasonPeak,
} from '../../src/lib/seasonPeakCore'

const READ_EVERY_MS = 10 * 60_000
const UNAVAILABLE_RETRY_MS = 60 * 60_000
let lastReadAt = 0
let reading: Promise<StoredSeasonPeak | null> | null = null
let sharedUnavailableUntil = 0

/** For the tests. */
export function resetSeasonPeakForTests(): void {
  lastReadAt = 0
  reading = null
  sharedUnavailableUntil = 0
}

const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.normalize('NFKC').trim().toLowerCase() === b.normalize('NFKC').trim().toLowerCase()

async function storedOf(userId: string, now: number): Promise<StoredSeasonPeak | null> {
  const row = await getPrisma().userPreference.findUnique({ where: { userId_key: { userId, key: SEASON_PEAK_KEY } }, select: { value: true } })
  return parseStoredSeasonPeak(row?.value, now)
}

/**
 * Sends the peak to the player's groups; never throws. `riotId`: the client account read (Cyber S2: the server keeps
 * it only in the groups where the member's riot_id is that one).
 */
async function publish(peak: StoredSeasonPeak, riotId: string, now: number): Promise<void> {
  if (now < sharedUnavailableUntil) return
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return
  try {
    const { error } = await getSupabase().rpc('submit_season_peak', { p_season: peak.season, p_riot_id: riotId, p_peaks: { solo: peak.solo, flex: peak.flex } })
    if (error) throw error
  } catch (err) {
    if (isSharedUnavailable(err)) sharedUnavailableUntil = now + UNAVAILABLE_RETRY_MS
    else console.warn('[season-peak] publish failed:', (err as { code?: string })?.code ?? 'error')
  }
}

/**
 * The active player's season peak: read again in the client when the last read is over 10 minutes old (and the
 * client's account is the app's player), else the stored one. Null without a peak this season.
 */
export async function mySeasonPeak(now: number = Date.now()): Promise<StoredSeasonPeak | null> {
  const user = await getPrisma().user.findFirst({ where: { isActive: true }, select: { id: true, summonerName: true, tagLine: true } })
  if (!user) return null
  if (now - lastReadAt < READ_EVERY_MS) return reading ?? storedOf(user.id, now)
  lastReadAt = now
  reading = (async () => {
    const prev = await storedOf(user.id, now)
    const lcu = await lcuMyRankedStats().catch(() => null)
    // Another account logged in the client: its peak is not this player's.
    if (!lcu || !sameId(lcu.gameName, user.summonerName) || !sameId(lcu.tagLine, user.tagLine)) return prev
    const read = parseLcuRankedStats(lcu.stats)
    if (!read) return prev
    const next = mergeStoredSeasonPeak(prev, read, now)
    await getPrisma().userPreference.upsert({
      where: { userId_key: { userId: user.id, key: SEASON_PEAK_KEY } },
      create: { userId: user.id, key: SEASON_PEAK_KEY, value: JSON.stringify(next) },
      update: { value: JSON.stringify(next) },
    })
    void publish(next, `${lcu.gameName}#${lcu.tagLine}`, now)
    return next
  })().catch((err) => {
    console.warn('[season-peak] read failed:', (err as { code?: string; name?: string })?.code ?? (err as Error)?.name ?? 'error')
    return null
  })
  try { return await reading } finally { reading = null }
}

/** The teammates' season peaks their apps shared (this season), per puuid; empty when they cannot be read. */
export async function sharedSeasonPeaks(puuids: readonly string[], now: number = Date.now()): Promise<Record<string, StoredSeasonPeak>> {
  const ids = [...new Set(puuids.filter(Boolean))].slice(0, 50)
  if (!ids.length || now < sharedUnavailableUntil) return {}
  const uid = await getSessionUserId().catch(() => null)
  if (!uid) return {}
  const { data, error } = await getSupabase()
    .from('group_season_peaks')
    .select('puuid, season, queue, tier, division, read_at')
    .eq('season', seasonOf(now))
    .in('puuid', ids)
  if (error) {
    if (isSharedUnavailable(error)) sharedUnavailableUntil = now + UNAVAILABLE_RETRY_MS
    else console.warn('[season-peak] shared read failed:', error.code ?? 'error')
    return {}
  }
  return parseSharedSeasonPeaks(data, now)
}
