/**
 * « Fiches matchup » · importing a rune page into the League client (10/12/2026). Pure: reads the LCU's answers, decides
 * which page Ascend may replace. lcuClient.ts sends the requests; matchupRunes.ts runs the champ-select watcher.
 *
 * Riot's position (developer.riotgames.com/policies/general, read 10/12): « Products should not remove game decisions,
 * but may highlight decisions that are important », and an app using the League Client API is registered and tells Riot
 * which endpoints it uses. So: the page imported is always one the player built and saved himself (never a page
 * Ascend picks from statistics), the button is the default, and the automatic import in champ select is an opt-in
 * setting, off by default. Ascend only ever replaces pages it wrote itself (named « Ascend · … »), never the player's.
 */
import { LCU_PAGE_PREFIX, laneFromPosition, type Lane } from '../../src/lib/matchupBoardCore'

export interface ClientRunePage { id: number; name: string; editable: boolean }

/** GET /lol-perks/v1/pages → the custom pages (id, name, editable); anything malformed is dropped. */
export function parseClientPages(raw: unknown): ClientRunePage[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((p) => {
    const x = p && typeof p === 'object' ? (p as Record<string, unknown>) : {}
    if (!Number.isSafeInteger(x.id) || (x.id as number) <= 0 || typeof x.name !== 'string') return []
    return [{ id: x.id as number, name: x.name.slice(0, 64), editable: x.isEditable === true && x.isDeletable !== false }]
  })
}

/** How many custom pages the player owns (GET /lol-perks/v1/inventory ownedPageCount), null when unknown. */
export function parseOwnedPageCount(raw: unknown): number | null {
  const n = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).ownedPageCount : null
  return Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) < 1000 ? (n as number) : null
}

/**
 * Where the imported page goes (Cyber MB2, 10/12): replace the page Ascend itself wrote last — its id, kept by
 * runePageSlot.ts — and only while that page still carries Ascend's name; else a free slot; else nowhere ('no-slot':
 * the player's pages, even one they named « Ascend · … » themselves, are never touched).
 */
export function importPlan(pages: ClientRunePage[], owned: number | null, ownId: number | null): { replaceId: number | null } | 'no-slot' {
  const ours = ownId != null ? pages.find((p) => p.id === ownId && p.editable && p.name.startsWith(LCU_PAGE_PREFIX)) : undefined
  if (ours) return { replaceId: ours.id }
  const editable = pages.filter((p) => p.editable).length
  if (owned == null || editable < owned) return { replaceId: null }
  return 'no-slot'
}

export interface ChampSelectState {
  /** The session's game id (one import per game and champion). */
  gameId: number
  championId: number
  /** The local player's pick is locked (their pick action is completed). */
  locked: boolean
  lane: Lane | null
  /** The enemy champions already shown (ids > 0). */
  enemyIds: number[]
}

/** GET /lol-champ-select/v1/session → what the watcher needs; null when not in a champ select or malformed. */
export function parseChampSelect(raw: unknown): ChampSelectState | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  const cell = s.localPlayerCellId
  if (!Number.isSafeInteger(cell)) return null
  const myTeam = Array.isArray(s.myTeam) ? (s.myTeam as Record<string, unknown>[]) : []
  const me = myTeam.find((m) => m && m.cellId === cell)
  if (!me) return null
  const championId = Number.isSafeInteger(me.championId) ? (me.championId as number) : 0
  // actions: [[{ actorCellId, type: 'pick' | 'ban', completed }]]; no actions (blind pick, practice tool): locked once a champion is set.
  const actions = Array.isArray(s.actions) ? (s.actions as unknown[]).flat() as Record<string, unknown>[] : []
  const myPicks = actions.filter((a) => a && a.actorCellId === cell && a.type === 'pick')
  const locked = championId > 0 && (myPicks.length === 0 ? true : myPicks.some((a) => a.completed === true))
  const theirTeam = Array.isArray(s.theirTeam) ? (s.theirTeam as Record<string, unknown>[]) : []
  const enemyIds = theirTeam.map((m) => (m && Number.isSafeInteger(m.championId) ? (m.championId as number) : 0)).filter((id) => id > 0)
  const gameId = Number.isSafeInteger(s.gameId) ? (s.gameId as number) : 0
  return { gameId, championId, locked, lane: laneFromPosition(me.assignedPosition), enemyIds: [...new Set(enemyIds)].slice(0, 5) }
}

/** The id of the page the client just created (POST /lol-perks/v1/pages answers the page), null when absent. */
export function parseCreatedPageId(raw: unknown): number | null {
  const id = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).id : null
  return Number.isSafeInteger(id) && (id as number) > 0 ? (id as number) : null
}

/** Where the id of Ascend's own page is kept (runePageSlot.ts: a file of this PC, never synced). */
export interface RunePageSlot { get: () => number | null; set: (id: number | null) => void }
