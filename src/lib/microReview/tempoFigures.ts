/**
 * Tempo calculator, the payload of `engine:tempo` (05/12, docs/moteur/RAPPORT_TEMPO_05-12.md) and what the Statistiques
 * tab does with it: the games the player ticked, averaged with the engine's own functions.
 */
import {
  TEMPO_MEASURES, averageActivity, averageMeasure, type ActivityAverage, type DeadStretch, type SpawnRecall, type TempoAverage,
  type TempoGame, type TempoMeasure,
} from './tempoCalculator'

export interface TempoFigureGame {
  matchId: string
  /** Game end (ms since epoch). */
  playedAt: number
  win: boolean
  champion: string
  role: string | null
  queueId: number
  /** The recording of this game, when there is one: « Revoir » opens it at the stretch's timer. */
  recordingId?: string | null
  tempo: TempoGame
}

export interface TempoFigures {
  v: number
  /** Newest first. */
  games: TempoFigureGame[]
  /** Recent games skipped because their timeline is not in the local cache. */
  withoutTimeline: number
}

export interface TempoSelection {
  /** Every measure over the ticked games (null: it applies to none of them). */
  table: Record<TempoMeasure, TempoAverage | null>
  activity: ActivityAverage | null
  games: number
}

/** Every measure, and the activity split, over the ticked games. */
export function tempoSelection(all: readonly TempoFigureGame[], picked: ReadonlySet<string>): TempoSelection {
  const games = all.filter((g) => picked.has(g.matchId)).map((g) => g.tempo)
  const table = Object.fromEntries(TEMPO_MEASURES.map((m) => [m, averageMeasure(games, m)])) as Record<TempoMeasure, TempoAverage | null>
  return { table, activity: averageActivity(games), games: games.length }
}

export interface StretchRow extends DeadStretch { matchId: string; champion: string; playedAt: number; recordingId: string | null }

/** The dead stretches of the ticked games, longest first (the list to review). */
export function deadStretchRows(all: readonly TempoFigureGame[], picked: ReadonlySet<string>, limit = 12): StretchRow[] {
  return all.filter((g) => picked.has(g.matchId))
    .flatMap((g) => g.tempo.activity.stretches.map((s) => ({ ...s, matchId: g.matchId, champion: g.champion, playedAt: g.playedAt, recordingId: g.recordingId ?? null })))
    .sort((a, b) => (b.toSec - b.fromSec) - (a.toSec - a.fromSec))
    .slice(0, limit)
}

export interface RecallRow extends SpawnRecall { matchId: string; champion: string; playedAt: number; recordingId: string | null }

/** The backs started just before a spawn, in the ticked games, newest game first. */
export function spawnRecallRows(all: readonly TempoFigureGame[], picked: ReadonlySet<string>, limit = 12): RecallRow[] {
  return all.filter((g) => picked.has(g.matchId))
    .flatMap((g) => g.tempo.recalls.beforeSpawn.map((r) => ({ ...r, matchId: g.matchId, champion: g.champion, playedAt: g.playedAt, recordingId: g.recordingId ?? null })))
    .slice(0, limit)
}

/** « 4:05 » from seconds (rounded). */
export function mmss(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
