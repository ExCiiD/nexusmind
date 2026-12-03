/**
 * 02/12 (user report: ExCiiD counted in 3 scrims of 6): which roster player a game participant is, one rule for every
 * source (Riot / flex, LCU-captured customs, .rofl and ReplayBook CSV imports), desktop and web.
 *
 * A member is matched on EVERY account they are known by (main and linked accounts when the caller knows them):
 *  1. a puuid of one of their accounts (never a placeholder: lcu-unknown-<n> / rofl-unknown-<n> stamped on a player the
 *     capturing PC did not know);
 *  2. else a full Riot ID (name#tag) of one of their accounts;
 *  3. else an in-game name (riotIdGameName, the CSV's playerName, summonerName) equal to one of their game names, their
 *     IGN or their display name — only when that name belongs to ONE member (never a guess between two), and not when
 *     both sides carry a tag that differs (« 3XC#EUW » is not « 3XC#AIGRI »: the Riot ID already said no).
 * Before 02/12 the name fallback read `playerName` only (imports), so an LCU game whose puuid was a placeholder matched
 * nobody even with the right Riot ID (« 3XC#AIGRI »).
 */

/** One Riot account of a member. */
export interface MemberAccount { puuid?: string | null; gameName?: string | null; tagLine?: string | null }

/** What the matcher reads of a member (CollectiveMember, the aggregator's members, roster rows). */
export interface MatchableMember {
  puuid?: string | null
  ign?: string | null
  tagLine?: string | null
  displayName?: string | null
  /** Linked accounts (main included or not): every puuid / Riot ID / game name counts. */
  accounts?: readonly MemberAccount[] | null
}

const fold = (s: string | null | undefined) => (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
const idKey = (name: string | null | undefined, tag: string | null | undefined) => {
  const n = fold(name), t = fold(tag)
  return n && t ? `${n}#${t}` : null
}

/** A puuid stamped on a player the capturing PC did not know: identifies nobody. */
export const isPlaceholderPuuid = (puuid: string | null | undefined): boolean =>
  !puuid || /^(lcu|rofl)-unknown-\d+$/i.test(puuid)

/** The participant → member function for one roster. */
export function memberMatcher<M extends MatchableMember>(members: readonly M[]): (p: any) => M | undefined {
  const byPuuid = new Map<string, M | null>() // null = two members claim it (Cyber LA1): nobody
  const byRiotId = new Map<string, M>()
  const byName = new Map<string, M | null>() // null = two members share the name: ambiguous
  /** Names known with a tag only (every account of that name has one): a tagged participant must match the Riot ID. */
  const taggedOnly = new Map<string, boolean>()
  const putName = (n: string | null | undefined, m: M, tag?: string | null) => {
    const k = fold(n)
    if (!k) return
    const prev = byName.get(k)
    byName.set(k, prev === undefined || prev === m ? m : null)
    taggedOnly.set(k, (taggedOnly.get(k) ?? true) && !!fold(tag))
  }
  for (const m of members) {
    const accounts: MemberAccount[] = [{ puuid: m.puuid, gameName: m.ign, tagLine: m.tagLine }, ...(m.accounts ?? [])]
    for (const a of accounts) {
      if (a.puuid && !isPlaceholderPuuid(a.puuid)) {
        const prev = byPuuid.get(a.puuid)
        byPuuid.set(a.puuid, prev === undefined || prev === m ? m : null)
      }
      const k = idKey(a.gameName, a.tagLine)
      if (k) byRiotId.set(k, m)
      putName(a.gameName, m, a.tagLine)
    }
    putName(m.displayName, m, null)
  }
  return (p: any) => {
    if (!p) return undefined
    if (p.puuid && !isPlaceholderPuuid(p.puuid)) {
      const hit = byPuuid.get(p.puuid)
      if (hit) return hit
      if (hit === null) return undefined // claimed by two members: never a guess, not even by name
    }
    const gameName = p.riotIdGameName || p.playerName || p.summonerName || null
    const tag = p.riotIdTagline || p.riotTagLine || null
    const rid = idKey(gameName, tag)
    if (rid && byRiotId.has(rid)) return byRiotId.get(rid)
    for (const n of [p.riotIdGameName, p.playerName, p.summonerName]) {
      const k = fold(n)
      const hit = byName.get(k)
      if (hit && !(fold(tag) && taggedOnly.get(k))) return hit
    }
    return undefined
  }
}
