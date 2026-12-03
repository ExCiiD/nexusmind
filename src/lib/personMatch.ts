/**
 * One person, several records (beta.35 bug, 02/12: « des doublons apparaissent »): a trial player is both a team
 * roster line (the pool) and a trial candidate (the trial dates and games); a guest is a roster entry and a stats row.
 * Two records are the same person when they share, in this order: the guest id, the puuid, or the Riot ID, read
 * case- and accent-insensitive, a bare name matching a full Riot ID of the same name (« Gridouu » = « Gridouu#BAKA »).
 */

export interface PersonKeys {
  guestId?: string | null
  puuid?: string | null
  /** « Name#TAG », or a bare name. */
  riotId?: string | null
  /** The shown name, used like a bare Riot ID when there is no Riot ID. */
  name?: string | null
}

/** Lower case, no accents, no spaces around. */
export const normText = (s: string | null | undefined): string => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** The name and tag of a Riot ID or a bare name (tag null). */
export function splitRiotId(id: string | null | undefined): { name: string; tag: string | null } | null {
  const s = normText(id)
  if (!s) return null
  const i = s.lastIndexOf('#')
  return i < 0 ? { name: s, tag: null } : { name: s.slice(0, i).trim(), tag: s.slice(i + 1).trim() || null }
}

/** The Riot ID a record carries: its Riot ID, else its name. */
const idOf = (k: PersonKeys) => splitRiotId(k.riotId) ?? splitRiotId(k.name)

export function samePerson(a: PersonKeys, b: PersonKeys): boolean {
  if (a.guestId && b.guestId) return a.guestId === b.guestId
  if (a.puuid && b.puuid) return a.puuid === b.puuid
  const x = idOf(a), y = idOf(b)
  if (!x || !y || x.name !== y.name) return false
  // Two full Riot IDs must agree on the tag; a bare name matches any tag of that name.
  return x.tag == null || y.tag == null || x.tag === y.tag
}

/** The fullest label: a « Name#TAG » over a bare name. */
export function fullerRiotId(...ids: Array<string | null | undefined>): string | null {
  const full = ids.find((s) => s && s.includes('#'))
  return full ?? ids.find((s) => !!s) ?? null
}
