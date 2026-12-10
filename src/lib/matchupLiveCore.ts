/**
 * « Fiches matchup » on the second screen (DECISIONS 10/12 « Fiches matchup en partie et en review »): which matchup to
 * show. In champ select the client gives the player's champion and assigned lane, and the enemy picks already shown
 * (no enemy positions in ranked draft); in game, Riot's Live Client Data API gives every champion and, often, its
 * position. Pure: the main process reads (lcuClient / gameDetector.liveClientGet), this decides.
 *
 * Riot's rules (developer.riotgames.com/policies/general, read 10/12): nothing here is unknown to the player (picks
 * and opponents are on their screen), the window only shows the player's own notes, it is a normal window (no overlay
 * on the game) and it makes no decision: when the lane opponent is not certain, the player picks it.
 */
import { getChampionRoles, type Role } from './championRoles'
import type { Lane, MatchupRow, RunePageRow } from './matchupBoardCore'

const ROLE_LANE: Record<Role, Lane> = { TOP: 'top', JUNGLE: 'jgl', MID: 'mid', ADC: 'adc', SUPPORT: 'supp' }
const POSITION_LANE: Record<string, Lane> = { TOP: 'top', JUNGLE: 'jgl', MIDDLE: 'mid', MID: 'mid', BOTTOM: 'adc', BOT: 'adc', ADC: 'adc', UTILITY: 'supp', SUPPORT: 'supp' }
const KEY = /^[A-Za-z][A-Za-z0-9]{1,39}$/

export interface LiveEnemy { key: string; lane: Lane | null }

/**
 * The lane opponent, or null when it is not certain (the window then lets the player pick among `enemies`):
 *   1. the only enemy whose position is this lane (in game);
 *   2. the only enemy the player has a card against for this champion and lane;
 *   3. the only enemy whose first role (championRoles) is this lane.
 */
export function pickLaneOpponent(champion: string, lane: Lane | null, enemies: readonly LiveEnemy[], matchups: readonly MatchupRow[]): string | null {
  if (!lane || enemies.length === 0) return null
  const one = (list: readonly LiveEnemy[]) => (list.length === 1 ? list[0].key : null)
  const byPosition = one(enemies.filter((e) => e.lane === lane))
  if (byPosition) return byPosition
  const carded = new Set(matchups.filter((m) => m.champion === champion && m.lane === lane).map((m) => m.opponent))
  const byCard = one(enemies.filter((e) => carded.has(e.key)))
  if (byCard) return byCard
  return one(enemies.filter((e) => ROLE_LANE[getChampionRoles(e.key)[0]] === lane))
}

/** Riot Live Client Data `allgamedata` → the player's champion and lane, and the enemies. Null when unreadable. */
export function parseLiveGame(raw: unknown): { champion: string; lane: Lane | null; enemies: LiveEnemy[] } | null {
  const d = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const active = d.activePlayer && typeof d.activePlayer === 'object' ? (d.activePlayer as Record<string, unknown>) : {}
  const players = Array.isArray(d.allPlayers) ? (d.allPlayers as Record<string, unknown>[]) : []
  const name = typeof active.riotId === 'string' ? active.riotId : typeof active.summonerName === 'string' ? active.summonerName : ''
  const me = players.find((p) => (p.riotId && p.riotId === name) || (p.summonerName && p.summonerName === name))
  const keyOf = (p: Record<string, unknown>) => {
    // « game_character_displayname_MonkeyKing » → MonkeyKing (the display name is localised).
    const raw = typeof p.rawChampionName === 'string' ? p.rawChampionName.replace(/^game_character_displayname_/, '') : ''
    return KEY.test(raw) ? raw : null
  }
  const laneOf = (p: Record<string, unknown>) => (typeof p.position === 'string' ? POSITION_LANE[p.position.toUpperCase()] ?? null : null)
  const champion = me ? keyOf(me) : null
  if (!me || !champion) return null
  const enemies = players
    .filter((p) => p !== me && typeof p.team === 'string' && p.team !== me.team)
    .map((p) => ({ key: keyOf(p), lane: laneOf(p) }))
    .filter((e): e is LiveEnemy => !!e.key)
    .slice(0, 5)
  return { champion, lane: laneOf(me), enemies }
}

/** What the second-screen window shows. */
export interface LiveSheet {
  phase: 'champselect' | 'ingame' | 'idle'
  champion: string | null
  lane: Lane | null
  /** The opponent shown: the one picked by the player, else the one deduced. */
  opponent: string | null
  /** True when the player chose it in the window. */
  chosen: boolean
  enemies: string[]
  card: MatchupRow | null
  page: RunePageRow | null
}

export function buildLiveSheet(
  phase: LiveSheet['phase'], champion: string | null, lane: Lane | null, enemies: readonly LiveEnemy[],
  chosen: string | null, rows: readonly MatchupRow[], pages: readonly RunePageRow[],
): LiveSheet {
  const keys = enemies.map((e) => e.key)
  const pickedOk = chosen && keys.includes(chosen) ? chosen : null
  const opponent = pickedOk ?? (champion ? pickLaneOpponent(champion, lane, enemies, rows) : null)
  const card = champion && lane && opponent ? rows.find((r) => r.champion === champion && r.lane === lane && r.opponent === opponent) ?? null : null
  const page = card?.runePageId ? pages.find((p) => p.id === card.runePageId) ?? null : null
  return { phase, champion, lane, opponent, chosen: !!pickedOk, enemies: keys, card, page }
}
