/**
 * 03/12/2026 (Chief, Lobby: Njörd's card was empty): the account-v1 path of a Riot ID, for any script (ö, é, ñ, CJK
 * such as « めいい »). The name and the tag are trimmed, put in Unicode NFC (a name typed or pasted as NFD, « o » + a
 * combining diaeresis, is another string for Riot), then percent-encoded as UTF-8. Shared by the desktop and the web;
 * the Edge Functions (verify-member-puuid, resolve-guest-puuid) inline the same two steps. Pure, tested.
 */

/**
 * One part of a Riot ID as it goes in a URL path: trimmed, NFC, percent-encoded. An empty part, « . » or « .. » throws
 * INVALID_RIOT_ID (Cyber RI1: encodeURIComponent keeps the dot, and fetch would resolve « .. » as a path segment).
 */
export function riotIdUrlPart(part: string): string {
  const v = String(part ?? '').trim().normalize('NFC')
  if (v === '' || v === '.' || v === '..') throw new Error('INVALID_RIOT_ID')
  return encodeURIComponent(v)
}

/** `/riot/account/v1/accounts/by-riot-id/{name}/{tag}`. */
export function accountByRiotIdPath(gameName: string, tagLine: string): string {
  return `/riot/account/v1/accounts/by-riot-id/${riotIdUrlPart(gameName)}/${riotIdUrlPart(tagLine)}`
}

/** Two Riot IDs are the same player's when they match after NFC and case folding (Riot ignores case). */
export function sameRiotId(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (s: string | null | undefined) => String(s ?? '').trim().normalize('NFC').toLocaleLowerCase()
  return !!a && !!b && norm(a) === norm(b)
}
