/**
 * Web home v2 (v2/29-web-coque-accueil.png, docs/contracts/refonte-v2-data.md § 7): the team's form and
 * « Erreur d'équipe la plus coûteuse ». Pure: the loading is in teamHomeData.ts, shared by the desktop and the web.
 *
 * The costliest recurring mistake of the team, over its last team games (lobbyFormCore: flex games together):
 *  - ranked by the gold it cost (Engine's cost, the `gold` of each occurrence) as soon as any is known;
 *  - until then, by frequency: games where it happened, then occurrences.
 * Recurring = in 2 team games or more.
 */

export interface TeamMistakeOccurrence {
  matchId: string
  userId: string
  tagSlug: string
  label: string
  /** Engine's gold cost of this occurrence (≥ 0), null when unknown (not synced yet, no timeline, manual mistake). */
  gold: number | null
}

export interface CostliestTeamMistake {
  tagSlug: string
  label: string
  /** Team games where it happened at least once (« 6 fois »)… */
  gamesWith: number
  /** …out of the team games with mistakes readable (« sur 10 parties »). */
  games: number
  occurrences: number
  /** Players of the group who made it. */
  players: number
  /** Mean gold of the occurrences with a known cost (« −740 g en moyenne »), rounded; null when none is known. */
  avgGold: number | null
  /** Sum of the known costs. */
  totalGold: number | null
  /** 'gold' when the ranking used the cost, 'frequency' before Engine's cost reaches this device. */
  rankedBy: 'gold' | 'frequency'
}

export const MIN_RECURRING_GAMES = 2

export function costliestTeamMistake(
  teamMatchIds: readonly string[],
  occurrences: readonly TeamMistakeOccurrence[],
  /** Team games where at least one player's games were readable (with or without mistakes). */
  readableMatchIds: ReadonlySet<string>,
): CostliestTeamMistake | null {
  const team = new Set(teamMatchIds)
  const games = teamMatchIds.filter((id) => readableMatchIds.has(id)).length
  const byTag = new Map<string, { label: string; matches: Set<string>; users: Set<string>; n: number; gold: number[] }>()
  for (const o of occurrences) {
    if (!team.has(o.matchId)) continue
    const t = byTag.get(o.tagSlug) ?? { label: o.label, matches: new Set(), users: new Set(), n: 0, gold: [] }
    t.matches.add(o.matchId)
    t.users.add(o.userId)
    t.n++
    if (typeof o.gold === 'number' && Number.isFinite(o.gold) && o.gold >= 0) t.gold.push(o.gold)
    byTag.set(o.tagSlug, t)
  }
  const rows = [...byTag.entries()]
    .filter(([, t]) => t.matches.size >= MIN_RECURRING_GAMES)
    .map(([tagSlug, t]): CostliestTeamMistake => {
      const total = t.gold.reduce((a, b) => a + b, 0)
      return {
        tagSlug, label: t.label, gamesWith: t.matches.size, games, occurrences: t.n, players: t.users.size,
        avgGold: t.gold.length ? Math.round(total / t.gold.length) : null,
        totalGold: t.gold.length ? total : null,
        rankedBy: 'frequency',
      }
    })
  if (rows.length === 0) return null
  const byGold = rows.some((r) => r.totalGold != null)
  rows.sort((a, b) => (byGold ? (b.totalGold ?? -1) - (a.totalGold ?? -1) : 0)
    || b.gamesWith - a.gamesWith || b.occurrences - a.occurrences || a.label.localeCompare(b.label))
  return { ...rows[0], rankedBy: byGold ? 'gold' : 'frequency' }
}
