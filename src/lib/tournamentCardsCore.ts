/**
 * Tournament cards (07/12/2026, DECISIONS « Cartes de tournoi : MVP validée, participants, staff aléatoire », specs
 * docs/notes/CARTE_MVP_TOURNOI_06-12.md and docs/notes/CARTES_TOURNOI_2_06-12.md, mock-ups docs/design/carte-mvp/).
 * Pure: no I/O. The server (20261207150000_tournament_cards.sql) is the authority for what can be forged: the staff
 * draw, the MVP's 60 % share, the edition, the series and the combination never given twice. This module mirrors those
 * rules (the tests pin them) and computes what needs the games' bodies: the stats, the per-game MVP score
 * (weeklyAwardsCore.sessionGameScores) and the champion each player played best.
 *
 * Three tiers:
 *  - participant: every player of the team who played the tournament, except the MVP (slate or steel frame, lane emblem);
 *  - mvp: the best average MVP score over the tournament's games, with at least 60 % of the team's games; ties go to the
 *    best KDA. Obsidian frame, one combination of pieces never given twice to the same player, seeded gold veins;
 *  - staff: owner, coach, assistant coach, analyst, manager; one draw at close, never re-rollable (commune 70 %,
 *    rare 24 %, épique 5 %, mythique 1 %), a title drawn from a list for their role.
 */
import { sessionGameScores, type ScoreRole } from './weeklyAwardsCore'

// ── Tiers, pieces ───────────────────────────────────────────────────────────

export type CardTier = 'participant' | 'mvp' | 'staff'
export type StaffRarity = 'commune' | 'rare' | 'epique' | 'mythique'
export type StaffCardRole = 'owner' | 'coach' | 'assistant_coach' | 'analyst' | 'manager'
export type MvpEdition = 'standard' | 'invaincu' | 'couronnee'

export const STAFF_CARD_ROLES: readonly StaffCardRole[] = ['owner', 'coach', 'assistant_coach', 'analyst', 'manager']

/** The pool of pieces (assets/carte-mvp, converted by scripts/build-tournament-card-assets.mjs). */
export const MVP_PIECES = {
  cadre: 'ABCDEFGH',
  lisere: 'ABCDEFGH',
  sceau: 'ABCDEFGH',
  fond: 'ABCDEFGH',
  coin: 'ABCD',
  cimier: 'ABCD',
  foil: 'ABC',
} as const
export type MvpSlot = keyof typeof MVP_PIECES
export const MVP_SLOTS = Object.keys(MVP_PIECES) as MvpSlot[]
export type MvpCombo = Record<MvpSlot, string>

/** Every combination of the pool (8⁴ × 4 × 4 × 3 = 196,608). */
export const MVP_COMBO_COUNT = MVP_SLOTS.reduce((n, s) => n * MVP_PIECES[s].length, 1)

/** A corner piece drawn for the top-right corner (coin C); the others are drawn for the top-left one. */
export const CORNER_NATIVE: Readonly<Record<string, 'tl' | 'tr'>> = { A: 'tl', B: 'tl', C: 'tr', D: 'tl' }

/** « A-B-C-D-A-B-C »: the combination as the server stores and compares it (slot order of MVP_SLOTS). */
export const comboKey = (c: MvpCombo): string => MVP_SLOTS.map((s) => c[s]).join('-')

export function parseCombo(raw: unknown): MvpCombo | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const out = {} as MvpCombo
  for (const s of MVP_SLOTS) {
    const v = r[s]
    if (typeof v !== 'string' || v.length !== 1 || !MVP_PIECES[s].includes(v)) return null
    out[s] = v
  }
  return out
}

// ── Seeds ───────────────────────────────────────────────────────────────────

/** The seed of a card: the tournament and the person (the same everywhere, so the card is redrawn the same). */
export const cardSeed = (tournamentId: string, userId: string): string => `${tournamentId}:${userId}`

/** A deterministic random generator in [0, 1) from a string (cyrb128 hash, sfc32 generator). */
export function seededRandom(seed: string): () => number {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762
  for (let i = 0; i < seed.length; i++) {
    const k = seed.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  let a = (h1 ^ h2 ^ h3 ^ h4) >>> 0, b = (h2 ^ h1) >>> 0, c = (h3 ^ h1) >>> 0, d = (h4 ^ h1) >>> 0
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0
    const t = (a + b) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    d = (d + 1) | 0
    const r = (t + d) | 0
    c = (c + r) | 0
    return (r >>> 0) / 4294967296
  }
}

const pick = (rand: () => number, letters: string) => letters[Math.floor(rand() * letters.length)]

/**
 * Display only: `n` distinct combinations drawn from a seed, for the mythic staff card's MVP layers (never stored,
 * never compared). The MVP's own combination is the server's (comboFromDigest), never the client's (Cyber TC2).
 */
export function comboCandidates(seed: string, n = 16): MvpCombo[] {
  const rand = seededRandom(`combo|${seed}`)
  const out: MvpCombo[] = []
  const seen = new Set<string>()
  const count = Math.min(n, MVP_COMBO_COUNT)
  for (let guard = 0; out.length < count && guard < count * 50; guard++) {
    const c = Object.fromEntries(MVP_SLOTS.map((s) => [s, pick(rand, MVP_PIECES[s])])) as MvpCombo
    const k = comboKey(c)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(c)
  }
  return out
}

/** The first candidate the player has never received (keys from comboKey); null when all were (the server refuses). */
export function firstUnusedCombo(candidates: readonly MvpCombo[], used: Iterable<string>): MvpCombo | null {
  const u = new Set(used)
  return candidates.find((c) => !u.has(comboKey(c))) ?? null
}

// ── The server's seeded choices (mirror private.tournament_card_combo / _frame, Cyber TC2) ──

/** How many candidates the server tries for the MVP, in order k = 0 … 63. */
export const MVP_COMBO_CANDIDATES = 64
/** What the server hashes (md5) for the MVP's k-th candidate and for a participant's frame. */
export const comboDigestInput = (seed: string, k: number): string => `tournament-card:combo:${seed}:${k}`
export const frameDigestInput = (seed: string): string => `tournament-card:frame:${seed}`

/** The combination from an md5 digest (16 bytes): one byte a slot, in MVP_SLOTS' order, modulo the slot's pieces. */
export function comboFromDigest(bytes: ArrayLike<number>): MvpCombo {
  return Object.fromEntries(MVP_SLOTS.map((s, i) => [s, MVP_PIECES[s][bytes[i] % MVP_PIECES[s].length]])) as MvpCombo
}
/** The participant's frame (slate, steel, veined slate) from an md5 digest: the first byte modulo 3, plus 1. */
export const frameFromDigest = (bytes: ArrayLike<number>): 1 | 2 | 3 => ((bytes[0] % 3) + 1) as 1 | 2 | 3

/** The fine settings of a card drawn from its seed: the holo angle, the sweep's direction, the embers' density. */
export interface CardFinish { foilAngle: number; sweepFromLeft: boolean; emberOpacity: number }
export function cardFinish(seed: string): CardFinish {
  const r = seededRandom(`finish|${seed}`)
  return { foilAngle: Math.round(20 + r() * 140), sweepFromLeft: r() < 0.5, emberOpacity: Math.round((0.45 + r() * 0.4) * 100) / 100 }
}

/** One gold vein: an SVG path in a W × H box, and its width. */
export interface Vein { d: string; width: number }

/**
 * The procedural kintsugi veins of an MVP card (CARTE_MVP_TOURNOI « des veines d'or générées par code »): 4 to 6
 * cracks starting from an edge and wandering inward. The component masks out the art window and the plate, so they
 * only show on the frame band. Deterministic: the same seed draws the same veins.
 */
export function veinPaths(seed: string, W = 250, H = 437.5): Vein[] {
  const rand = seededRandom(`veins|${seed}`)
  const out: Vein[] = []
  const r1 = (v: number) => Math.round(v * 10) / 10
  for (let k = 0, n = 4 + Math.floor(rand() * 3); k < n; k++) {
    const side = Math.floor(rand() * 4)
    let x = side === 0 ? rand() * W : side === 1 ? W : side === 2 ? rand() * W : 0
    let y = side === 0 ? 0 : side === 1 ? rand() * H : side === 2 ? H : rand() * H
    let a = Math.atan2(H / 2 - y, W / 2 - x) + (rand() - 0.5) * 1.3
    let d = `M${r1(x)},${r1(y)}`
    for (let i = 0, len = 4 + Math.floor(rand() * 6); i < len; i++) {
      a += (rand() - 0.5) * 0.9
      const st = 7 + rand() * 12
      x = Math.min(W, Math.max(0, x + Math.cos(a) * st))
      y = Math.min(H, Math.max(0, y + Math.sin(a) * st))
      d += ` L${r1(x)},${r1(y)}`
    }
    out.push({ d, width: Math.round((0.9 + rand() * 1.2) * 100) / 100 })
  }
  return out
}

// ── Staff draw (mirrors private.tournament_card_rarity; the roll is random at the award, stored: Cyber TC1) ──

/** At most this many awards a group in 7 rolling days (private.tournament_card_awards_a_week; LIMIT past it). */
export const CARD_AWARDS_A_WEEK = 3

/** Rolls 0 … 9,999: below 7,000 commune (70 %), 9,400 rare (24 %), 9,900 épique (5 %), else mythique (1 %). */
export const STAFF_RARITY_BOUNDS: ReadonlyArray<readonly [StaffRarity, number]> = [
  ['commune', 7000], ['rare', 9400], ['epique', 9900], ['mythique', 10000],
]
export function rarityOfRoll(roll: number): StaffRarity {
  const r = Math.max(0, Math.min(9999, Math.floor(roll)))
  return STAFF_RARITY_BOUNDS.find(([, max]) => r < max)![0]
}

/** Titles a role (i18n tournamentCards.titles.<role>.<0…7>); the server draws `roll % STAFF_TITLE_COUNT`. */
export const STAFF_TITLE_COUNT = 8
export const staffTitleKey = (role: StaffCardRole, index: number): string =>
  `${role}.${((Math.floor(index) % STAFF_TITLE_COUNT) + STAFF_TITLE_COUNT) % STAFF_TITLE_COUNT}`

/**
 * A member's staff role for the card (mirrors private.tournament_staff_role): owner first, then manager, coach (head or
 * assistant by coach_level) and analyst, from the member's role or their staff roles; null for a player.
 */
export function staffRoleOf(m: { role: string; staffRoles?: readonly string[] | null; coachLevel?: string | null }): StaffCardRole | null {
  const roles = new Set([m.role, ...(m.staffRoles ?? [])])
  if (m.role === 'owner') return 'owner'
  if (roles.has('manager')) return 'manager'
  if (roles.has('coach')) return m.coachLevel === 'assistant' ? 'assistant_coach' : 'coach'
  if (roles.has('analyst')) return 'analyst'
  return null
}

/** The staff contribution read from the staff XP ledger (private.tournament_staff_contribution). */
export const STAFF_CONTRIBUTIONS = ['scrims', 'reviews', 'matches', 'results', 'drafts', 'tasks'] as const
export type StaffContribution = (typeof STAFF_CONTRIBUTIONS)[number]

/** The four lines the back shows: the largest counts first (in the list's order on a tie), zeros last. */
export function staffBackLines(c: Partial<Record<StaffContribution, number>> | null | undefined, n = 4): Array<[StaffContribution, number]> {
  return STAFF_CONTRIBUTIONS.map((k, i) => [k, Math.max(0, Math.floor(c?.[k] ?? 0)), i] as const)
    .sort((a, b) => b[1] - a[1] || a[2] - b[2])
    .slice(0, n)
    .map(([k, v]) => [k, v])
}

// ── Edition and series (mirror private.tournament_cards_award) ──────────────

/** couronnée: MVP of the tournament the team won; invaincu: the team lost no match (and played one); else standard. */
export function editionOf(placeFrom: number | null, results: ReadonlyArray<string | null>): MvpEdition {
  if (placeFrom === 1) return 'couronnee'
  return undefeated(results) ? 'invaincu' : 'standard'
}
/** No match lost (forfeits included) and at least one match decided. Gives the prismatic foil. */
export function undefeated(results: ReadonlyArray<string | null>): boolean {
  const decided = results.filter((r): r is string => !!r)
  return decided.length > 0 && decided.every((r) => r === 'win' || r === 'forfeit_win')
}

/** The stars of the series: the MVP titles in a row of this player in the group, this one included (5 shown at most). */
export function seriesStars(mvpUsersNewestFirst: ReadonlyArray<string | null>, userId: string): number {
  let n = 0
  for (const u of mvpUsersNewestFirst) { if (u !== userId) break; n++ }
  return n
}

// ── Stats from the games ────────────────────────────────────────────────────

/** A tournament game: the team session game's stored body (team_session_games.match_json). */
export interface TournamentGameInput {
  matchJson: unknown
  ourTeamId?: 100 | 200 | null
  /** The opponent's name (the tournament match's team), for the best match. */
  opponent?: string | null
  /** ISO date of the match (else the game's start). */
  playedAt?: string | null
}

/** A player of the tournament (tournament_player_records). */
export interface TournamentRosterEntry {
  playerKey: string
  userId: string | null
  puuid: string
  displayName: string | null
  /** The record's counts (the server's: what the 60 % rule reads). */
  gamesPlayed: number
  gamesTotal: number
}

export interface BestMatch {
  opponent: string | null
  champion: string
  kills: number
  deaths: number
  assists: number
  score: number
  playedAt: string | null
}

export interface PlayerTournamentStats {
  playerKey: string
  userId: string | null
  displayName: string | null
  /** The record's games (played / the team's), the counts the server checks. */
  gamesPlayed: number
  gamesTotal: number
  /** Games read from the bodies. */
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  kda: number
  /** 0–100 (%), null without a game. */
  winRate: number | null
  /** The average per-game MVP score (weeklyAwardsCore: percentile against the same result), null when none counted. */
  avgScore: number | null
  scoredGames: number
  /** The champion played most (ties: the best score, then the name). */
  mainChampion: string | null
  /** The champion played best: the best average score (ties: more games, then the name); else the most played. */
  bestChampion: string | null
  /** The lane played most (Riot's position), for the participant's emblem. */
  role: ScoreRole | null
  bestMatch: BestMatch | null
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
const r2 = (v: number) => Math.round(v * 100) / 100
const r1 = (v: number) => Math.round(v * 10) / 10

/** (kills + assists) / deaths, deaths counted as 1 at least; two decimals. */
export const kdaOf = (kills: number, deaths: number, assists: number): number => r2((kills + assists) / Math.max(1, deaths))

const POSITION: Record<string, ScoreRole> = { TOP: 'TOP', JUNGLE: 'JUNGLE', MIDDLE: 'MID', MID: 'MID', BOTTOM: 'ADC', ADC: 'ADC', UTILITY: 'SUPPORT', SUPPORT: 'SUPPORT' }

interface Line { champion: string; kills: number; deaths: number; assists: number; win: boolean; role: ScoreRole | null; score: number | null; matchId: string; playedAt: string | null; opponent: string | null }

/**
 * Every player's stats over the tournament's games. A game counts for a player when they are on the team's side (the
 * side most roster players are on, or ourTeamId); the MVP score is weeklyAwardsCore.sessionGameScores' (a custom game
 * counts only when the team's side is the roster's players alone, 4 at least). Players with no readable game keep
 * zeros (their record's counts stay).
 */
export function buildPlayerStats(games: readonly TournamentGameInput[], roster: readonly TournamentRosterEntry[]): PlayerTournamentStats[] {
  const byPuuid = new Map(roster.map((r) => [r.puuid, r]))
  const lines = new Map<string, Line[]>()
  const scoreRoster = roster.map((r) => ({ puuid: r.puuid, role: null }))
  for (const g of games) {
    const body = g.matchJson as { metadata?: { matchId?: unknown }; info?: any } | null
    const info = body?.info
    if (!info || !Array.isArray(info.participants)) continue
    const mine = info.participants.filter((p: any) => p && typeof p.puuid === 'string' && byPuuid.has(p.puuid))
    if (mine.length === 0) continue
    let side = g.ourTeamId ?? null
    if (side !== 100 && side !== 200) {
      const blue = mine.filter((p: any) => num(p.teamId) === 100).length
      side = blue >= mine.length - blue ? 100 : 200
    }
    const scores = new Map(sessionGameScores({ matchJson: g.matchJson, ourTeamId: side }, scoreRoster).map((s) => [s.puuid, s]))
    const playedAt = g.playedAt ?? (num(info.gameStartTimestamp) ? new Date(num(info.gameStartTimestamp)).toISOString() : null)
    for (const p of mine) {
      if (num(p.teamId) !== side) continue
      const s = scores.get(p.puuid)
      const list = lines.get(p.puuid) ?? []
      list.push({
        champion: typeof p.championName === 'string' && p.championName ? p.championName : String(p.championId ?? ''),
        kills: num(p.kills), deaths: num(p.deaths), assists: num(p.assists), win: p.win === true,
        role: POSITION[String(p.teamPosition || p.individualPosition || '').toUpperCase()] ?? null,
        score: s?.score ?? null, matchId: s?.matchId ?? '', playedAt, opponent: g.opponent ?? null,
      })
      lines.set(p.puuid, list)
    }
  }
  return roster.map((r) => statsOf(r, lines.get(r.puuid) ?? []))
}

function statsOf(r: TournamentRosterEntry, lines: readonly Line[]): PlayerTournamentStats {
  const sum = (f: (l: Line) => number) => lines.reduce((s, l) => s + f(l), 0)
  const kills = sum((l) => l.kills), deaths = sum((l) => l.deaths), assists = sum((l) => l.assists)
  const wins = lines.filter((l) => l.win).length
  const scored = lines.filter((l) => l.score !== null)
  const byChamp = new Map<string, { games: number; scores: number[] }>()
  for (const l of lines) {
    if (!l.champion) continue
    const c = byChamp.get(l.champion) ?? { games: 0, scores: [] }
    c.games++
    if (l.score !== null) c.scores.push(l.score)
    byChamp.set(l.champion, c)
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null)
  const champs = [...byChamp.entries()].map(([name, c]) => ({ name, games: c.games, avg: avg(c.scores) }))
  const main = [...champs].sort((a, b) => b.games - a.games || (b.avg ?? -1) - (a.avg ?? -1) || a.name.localeCompare(b.name))[0]
  const best = champs.some((c) => c.avg !== null)
    ? [...champs].sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1) || b.games - a.games || a.name.localeCompare(b.name))[0]
    : main
  const roles = new Map<ScoreRole, number>()
  for (const l of lines) if (l.role) roles.set(l.role, (roles.get(l.role) ?? 0) + 1)
  const role = [...roles.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null
  const top = [...scored].sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || kdaOf(b.kills, b.deaths, b.assists) - kdaOf(a.kills, a.deaths, a.assists))[0]
  return {
    playerKey: r.playerKey, userId: r.userId, displayName: r.displayName, gamesPlayed: r.gamesPlayed, gamesTotal: r.gamesTotal,
    games: lines.length, wins, kills, deaths, assists, kda: kdaOf(kills, deaths, assists),
    winRate: lines.length ? Math.round((wins / lines.length) * 100) : null,
    avgScore: scored.length ? r1(sum((l) => l.score ?? 0) / scored.length) : null,
    scoredGames: scored.length, mainChampion: main?.name ?? null, bestChampion: best?.name ?? null, role,
    bestMatch: top ? { opponent: top.opponent, champion: top.champion, kills: top.kills, deaths: top.deaths, assists: top.assists, score: top.score ?? 0, playedAt: top.playedAt } : null,
  }
}

// ── MVP ─────────────────────────────────────────────────────────────────────

/** 60 % of the team's tournament games, as the server checks it: played × 10 ≥ total × 6. */
export const MVP_MIN_SHARE_PCT = 60
export const mvpEligible = (s: Pick<PlayerTournamentStats, 'gamesPlayed' | 'gamesTotal' | 'avgScore' | 'userId'>): boolean =>
  !!s.userId && s.avgScore !== null && s.gamesTotal > 0 && s.gamesPlayed * 100 >= s.gamesTotal * MVP_MIN_SHARE_PCT

/** The MVP ranking: eligible players by best average score, then best KDA, then more games, then the key. */
export function mvpRanking(stats: readonly PlayerTournamentStats[]): PlayerTournamentStats[] {
  return stats.filter(mvpEligible).sort((a, b) =>
    (b.avgScore ?? 0) - (a.avgScore ?? 0) || b.kda - a.kda || b.gamesPlayed - a.gamesPlayed || a.playerKey.localeCompare(b.playerKey))
}
/** The computed MVP (the manager confirms or changes it before the cards are given); null when nobody qualifies. */
export const pickMvp = (stats: readonly PlayerTournamentStats[]): PlayerTournamentStats | null => mvpRanking(stats)[0] ?? null

// ── The award (the RPC's payload) ───────────────────────────────────────────

/** What a card keeps of the player's tournament (tournament_cards.stats). */
export interface PlayerCardStats {
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  kda: number
  winRate: number | null
  avgScore: number | null
  mainChampion: string | null
  bestChampion: string | null
  role: ScoreRole | null
  bestMatch: BestMatch | null
}

/** A player's stats; the frame, the MVP's combination and the staff draws are the server's (Cyber TC1 / TC2). */
export interface AwardPlayerInput { userId: string; stats: PlayerCardStats }
export interface AwardPayload {
  /** The MVP the manager kept (null: no MVP), and the one computed (an override shows in the card's history). */
  mvpUserId: string | null
  autoMvpUserId: string | null
  /** The champion the MVP played best. */
  mvpChampion: string | null
  players: AwardPlayerInput[]
}

export const cardStatsOf = (s: PlayerTournamentStats): PlayerCardStats => ({
  games: s.games, wins: s.wins, kills: s.kills, deaths: s.deaths, assists: s.assists, kda: s.kda, winRate: s.winRate,
  avgScore: s.avgScore, mainChampion: s.mainChampion, bestChampion: s.bestChampion, role: s.role, bestMatch: s.bestMatch,
})

/** The award's payload: every member who played (guests have nobody to keep a card), the MVP chosen by the manager. */
export function buildAwardPayload(stats: readonly PlayerTournamentStats[], mvpUserId: string | null): AwardPayload {
  const auto = pickMvp(stats)
  const mvp = mvpUserId ? stats.find((s) => s.userId === mvpUserId) ?? null : null
  return {
    mvpUserId: mvp?.userId ?? null,
    autoMvpUserId: auto?.userId ?? null,
    mvpChampion: mvp?.bestChampion ?? null,
    players: stats.filter((s) => s.userId && s.gamesPlayed > 0).map((s) => ({ userId: s.userId!, stats: cardStatsOf(s) })),
  }
}

// ── A stored card, as the palmarès reads it ─────────────────────────────────

export interface StaffCardStats {
  contribution: Partial<Record<StaffContribution, number>>
}

export interface TournamentCard {
  id: string
  tier: CardTier
  userId: string
  displayName: string | null
  seed: string
  tournamentId: string | null
  tournamentName: string
  color: string
  logoPath: string | null
  groupName: string | null
  startsOn: string | null
  finishedOn: string
  placeFrom: number | null
  placeTo: number | null
  /** MVP only. */
  combo: MvpCombo | null
  edition: MvpEdition | null
  undefeated: boolean
  series: number
  serial: number | null
  /** Participant only: 1 … 3. */
  frame: number | null
  /** Staff only. */
  staffRole: StaffCardRole | null
  rarity: StaffRarity | null
  titleKey: string | null
  drawNo: number | null
  /** The skin shown: the champion and its skin number (0 the base skin); null for a staff member without a favourite. */
  champion: string | null
  skinNum: number
  /** The server adds the record's counts (gamesPlayed / gamesTotal) to a player's stats. */
  stats: Partial<PlayerCardStats> & Partial<StaffCardStats> & { gamesPlayed?: number; gamesTotal?: number }
  seenAt: string | null
  awardedAt: string
}

/** A row of tournament_cards / get_player_tournament_cards, read defensively; null when unreadable. */
export function parseCard(raw: unknown): TournamentCard | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, any>
  const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
  const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : null)
  const tier = r.tier
  if (tier !== 'participant' && tier !== 'mvp' && tier !== 'staff') return null
  if (!str(r.id) || !str(r.user_id) || !str(r.tournament_name) || !str(r.finished_on)) return null
  const color = typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : '#E5A93C'
  const rarity = ['commune', 'rare', 'epique', 'mythique'].includes(r.rarity) ? (r.rarity as StaffRarity) : null
  const role = (STAFF_CARD_ROLES as readonly string[]).includes(r.staff_role) ? (r.staff_role as StaffCardRole) : null
  const edition = ['standard', 'invaincu', 'couronnee'].includes(r.edition) ? (r.edition as MvpEdition) : null
  if (tier === 'staff' && (!rarity || !role)) return null
  const combo = tier === 'mvp' ? parseCombo(r.combo) : null
  if (tier === 'mvp' && !combo) return null
  return {
    id: r.id, tier, userId: r.user_id, displayName: str(r.display_name), seed: str(r.seed) ?? r.id,
    tournamentId: str(r.tournament_id), tournamentName: r.tournament_name, color, logoPath: str(r.logo_path), groupName: str(r.group_name),
    startsOn: str(r.starts_on), finishedOn: r.finished_on, placeFrom: int(r.place_from), placeTo: int(r.place_to),
    combo, edition: tier === 'mvp' ? edition ?? 'standard' : null, undefeated: r.undefeated === true,
    series: Math.max(0, int(r.series) ?? 0), serial: int(r.serial), frame: tier === 'participant' ? Math.min(3, Math.max(1, int(r.frame) ?? 1)) : null,
    staffRole: tier === 'staff' ? role : null, rarity: tier === 'staff' ? rarity : null, titleKey: str(r.title_key),
    drawNo: int(r.draw_no), champion: str(r.champion), skinNum: Math.max(0, int(r.skin_num) ?? 0),
    stats: r.stats && typeof r.stats === 'object' ? r.stats : {}, seenAt: str(r.seen_at), awardedAt: str(r.awarded_at) ?? r.finished_on,
  }
}

/** The palmarès order: staff mythique, MVP, épique, rare, commune, participants; then the newest first. */
export const CARD_RANK: Readonly<Record<string, number>> = { mythique: 0, mvp: 1, epique: 2, rare: 3, commune: 4, participant: 5 }
export const cardRank = (c: Pick<TournamentCard, 'tier' | 'rarity'>): number =>
  CARD_RANK[c.tier === 'staff' ? c.rarity ?? 'commune' : c.tier]
export function sortTournamentCards<T extends Pick<TournamentCard, 'tier' | 'rarity' | 'finishedOn' | 'id'>>(cards: readonly T[]): T[] {
  return [...cards].sort((a, b) => cardRank(a) - cardRank(b) || b.finishedOn.localeCompare(a.finishedOn) || a.id.localeCompare(b.id))
}

/** Shown face down, then turned with the seal stamped last: my own card, never seen yet, and motion allowed. */
export const needsReveal = (c: Pick<TournamentCard, 'userId' | 'seenAt'>, myUserId: string | null, reducedMotion: boolean): boolean =>
  !reducedMotion && !!myUserId && c.userId === myUserId && !c.seenAt
