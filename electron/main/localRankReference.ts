import { getPrisma } from './database'
import { readMatch, readTimeline } from './matchStore'
import { gameSamples, ReferenceBuilder, type GameSamples } from '../../src/lib/rankReferenceBuild'
import { currentReference } from '../../src/lib/rankReference'
import type { RankReferenceTable } from '../../src/lib/rankReferenceCore'

/**
 * The rank reference of THIS user (02/12, DECISIONS; docs/moteur/RAPPORT_02-12_wards_crossmap.md § 4): built on their PC
 * from the ranked SoloQ games already in their MatchCache (their own lobbies: the 10 players of each game), current
 * season only, with the same metrics and quantiles as scripts/build-rank-reference.ts. ZERO Riot request.
 *
 * Incremental: each game's samples are computed once and kept in a LOCAL derived table (`RankRefSample`, never synced);
 * a new cached game adds its row, then the quantiles are rebuilt from the rows (milliseconds). The first build reads the
 * whole cache in the background, game after game, without blocking the app. Below MIN_LOCAL_GAMES the frozen table of
 * the app is used, labelled as a sample (« échantillon Ascend »), never as « joueurs de ton niveau ».
 */
export const MIN_LOCAL_GAMES = 100
export const LOCAL_REFERENCE_VERSION = 1

export interface RankReferenceState {
  table: RankReferenceTable | null
  /** 'local': built from the user's lobbies; 'frozen': the app's table (too few games yet, or still building). */
  source: 'local' | 'frozen'
  /** Games of the season in the user's local sample, and the minimum. */
  localGames: number
  minGames: number
  /** The first build is still reading the cache. */
  building: boolean
}

let tableReady = false
async function ensureTable(): Promise<void> {
  if (tableReady) return
  await getPrisma().$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "RankRefSample" ("matchId" TEXT PRIMARY KEY, "v" INTEGER NOT NULL, "season" INTEGER NOT NULL, "samples" TEXT)')
  tableReady = true
}

let built: { table: RankReferenceTable; games: number; season: number; rows: number } | null = null
let running: Promise<void> | null = null

/** Reads the cached games not sampled yet (all of them the first time), then rebuilds the quantiles. */
async function refresh(): Promise<void> {
  await ensureTable()
  const prisma = getPrisma()
  const season = new Date().getUTCFullYear()
  const done = new Set((await prisma.$queryRawUnsafe<Array<{ matchId: string }>>('SELECT matchId FROM "RankRefSample" WHERE v = ?', LOCAL_REFERENCE_VERSION)).map((r) => r.matchId))
  const ids = (await prisma.matchCache.findMany({ select: { matchId: true } })).map((r) => r.matchId).filter((id) => !done.has(id))
  for (const matchId of ids) {
    let samples: GameSamples | null = null
    try {
      const match = await readMatch(prisma, matchId)
      // Only ranked solo games of the season count; the timeline is read for those only (400-700 KB each).
      if (match?.info?.queueId === 420) samples = gameSamples(match, await readTimeline(prisma, matchId), season)
    } catch (err) {
      console.warn('[rank-reference] sample failed for', matchId, (err as Error)?.message ?? err)
    }
    await prisma.$executeRawUnsafe('INSERT OR REPLACE INTO "RankRefSample" (matchId, v, season, samples) VALUES (?, ?, ?, ?)',
      matchId, LOCAL_REFERENCE_VERSION, samples ? season : 0, samples ? JSON.stringify(samples) : null)
    await new Promise((r) => setImmediate(r)) // one game at a time: the app stays responsive
  }
  const rows = await prisma.$queryRawUnsafe<Array<{ samples: string }>>('SELECT samples FROM "RankRefSample" WHERE v = ? AND season = ? AND samples IS NOT NULL', LOCAL_REFERENCE_VERSION, season)
  if (built && built.season === season && built.rows === rows.length) return
  const b = new ReferenceBuilder()
  for (const r of rows) { try { b.addSamples(JSON.parse(r.samples) as GameSamples) } catch { /* a bad row is skipped */ } }
  built = { table: b.build('local', season), games: b.games, season, rows: rows.length }
}

/** Starts (or joins) a refresh; never throws. */
export function refreshLocalReference(): Promise<void> {
  if (!running) running = refresh().catch((err) => console.warn('[rank-reference] refresh failed:', (err as Error)?.message ?? err)).finally(() => { running = null })
  return running
}

/**
 * The reference the screens should use. Answers at once: the local table when it has enough games, else the frozen one;
 * a refresh runs in the background (new cached games are sampled, then the next call sees them).
 */
export function rankReferenceGet(): RankReferenceState {
  void refreshLocalReference()
  const season = new Date().getUTCFullYear()
  const local = built && built.season === season ? built : null
  if (local && local.games >= MIN_LOCAL_GAMES) return { table: local.table, source: 'local', localGames: local.games, minGames: MIN_LOCAL_GAMES, building: !!running && !built }
  return { table: currentReference(), source: 'frozen', localGames: local?.games ?? 0, minGames: MIN_LOCAL_GAMES, building: !!running }
}

/** For the engine's own reads (engineFiguresGet): what is ready now (never waits for the first build). */
export function rankReferenceTable(): RankReferenceTable | null {
  return rankReferenceGet().table
}
