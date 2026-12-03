/**
 * Shared pieces of the minimap ward calibration scripts (03/12, docs/moteur/RAPPORT_03-12_minimap_contexte.md § 3):
 * the recorded Riot games of a COPY of the cache (match-v5 gives the ward truth), the alignment of a read, the truth
 * wards of the recorder's team, and the matching of detected ward events with them. Read-only, no network.
 */
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fitAt, initialMap, type Alignment, type Detection, type PixelMap, type Snapshot } from '../../electron/main/minimap/minimapCore'
import type { WardEvent, WardKind } from './minimapWards'
import { buildLedgerTrack } from '../../src/lib/microReview/ledgerCore'
import { dist } from '../../src/lib/microReview/geometry'

const decode = (s: string) => (s.startsWith('gz1:') ? gunzipSync(Buffer.from(s.slice(4), 'base64')).toString('utf-8') : s)

export interface RecordedGame { matchId: string; file: string; match: any; timeline: any; recorder: number; allies: number[] }

/** The recorded games with a cached Riot timeline (custom games left out: no ward truth), the recorder's team. */
export function recordedGames(dbPath: string, recDir: string, opts: { lcu?: boolean } = {}): RecordedGame[] {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  const rows = db.prepare(`SELECT g.matchId, g.champion, r.filePath FROM Recording r JOIN Game g ON g.id = r.gameId
    WHERE r.filePath IS NOT NULL AND r.videoDeletedAt IS NULL ORDER BY r.createdAt DESC`).all() as Array<{ matchId: string; champion: string; filePath: string }>
  const out: RecordedGame[] = []
  for (const r of rows) {
    const row = db.prepare('SELECT matchJson, timelineJson FROM MatchCache WHERE matchId = ?').get(r.matchId) as { matchJson: string; timelineJson: string | null } | undefined
    if (!row?.timelineJson) continue
    const match = JSON.parse(decode(row.matchJson))
    if (match?.metadata?.dataVersion === 'lcu' && !opts.lcu) continue
    const file = join(recDir, basename(r.filePath.replace(/\\/g, '/')))
    if (!existsSync(file)) continue
    const me = match.info.participants.find((p: any) => p.championName === r.champion)
    if (!me) continue
    const allies = match.info.participants.filter((p: any) => p.teamId === me.teamId).map((p: any) => p.participantId)
    out.push({ matchId: r.matchId, file, match, timeline: JSON.parse(decode(row.timelineJson)), recorder: me.participantId, allies })
  }
  db.close()
  return out
}

/** First guess of the video → game offset from the recorder's file name (UTC stamp) and the game start. */
export function offsetGuessOf(file: string, match: any): number {
  const stamp = basename(file).match(/lol_(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/)
  return stamp ? (Number(match.info.gameStartTimestamp) - Date.parse(`${stamp[1]}T${stamp[2]}:${stamp[3]}:${stamp[4]}Z`)) / 1000 : 60
}

/** Offset and pixel map: fitted on the snapshots when enough champions were read, else the fallback map and the guess. */
export function alignRead(det: Map<number, Detection[]>, size: number, guess: number, timeline: any, fallback: PixelMap | null): { a: Alignment | null; map: PixelMap; offset: number } {
  const snaps: Snapshot[] = []
  timeline.info.frames.forEach((f: any, m: number) => {
    if (m === 0) return
    for (const [k, pf] of Object.entries(f.participantFrames ?? {}) as Array<[string, any]>) if (pf.position) snaps.push({ gameSec: (Number(f.timestamp) || m * 60000) / 1000, pid: Number(pf.participantId ?? k), pos: pf.position })
  })
  let best: Alignment | null = null
  for (let off = Math.round(guess) - 10; off <= Math.round(guess) + 10; off++) { const a = fitAt(det, snaps, off, size); if (a && a.pairs >= 12 && (!best || a.medianErr < best.medianErr)) best = a }
  if (best && best.medianErr <= 600) return { a: best, map: best.map, offset: best.offsetSec }
  return { a: null, map: fallback ?? initialMap(size, 0.04), offset: Math.round(guess) }
}

export const TRUTH_KIND: Record<string, WardKind | null> = { YELLOW_TRINKET: 'stealth', SIGHT_WARD: 'stealth', CONTROL_WARD: 'control', BLUE_TRINKET: 'farsight' }
export interface TruthWard { t: number; creator: number; kind: WardKind; placerAt: { x: number; y: number } | null }

/** The wards the recorder's team put down (match-v5), with the placer's estimated position at that time. */
export function truthWards(g: RecordedGame): TruthWard[] {
  const tr = buildLedgerTrack(g.match, g.timeline)!
  return g.timeline.info.frames.flatMap((f: any) => f.events)
    .filter((e: any) => e.type === 'WARD_PLACED' && g.allies.includes(e.creatorId) && TRUTH_KIND[e.wardType] && e.timestamp / 1000 < Number(g.match.info.gameDuration) - 5)
    .map((e: any) => ({ t: e.timestamp / 1000, creator: e.creatorId, kind: TRUTH_KIND[e.wardType]!, placerAt: tr.posInfoAt(e.creatorId, e.timestamp)?.pos ?? null }))
}

export interface MatchResult { pairs: Array<{ truth: TruthWard; event: WardEvent }>; missed: TruthWard[]; extra: WardEvent[] }

/** Each truth ward to the nearest-in-time unused event in [t − before, t + after], within `radius` of the placer. */
export function matchWards(events: WardEvent[], truth: TruthWard[], o: { before: number; after: number; radius: number }): MatchResult {
  const used = new Set<WardEvent>()
  const pairs: MatchResult['pairs'] = []
  const missed: TruthWard[] = []
  for (const w of [...truth].sort((a, b) => a.t - b.t)) {
    const c = events.filter((v) => !used.has(v) && v.fromSec >= w.t - o.before && v.fromSec <= w.t + o.after && (!w.placerAt || dist(v.pos, w.placerAt) <= o.radius))
      .sort((a, b) => Math.abs(a.fromSec - w.t) - Math.abs(b.fromSec - w.t))[0]
    if (c) { used.add(c); pairs.push({ truth: w, event: c }) } else missed.push(w)
  }
  return { pairs, missed, extra: events.filter((v) => !used.has(v)) }
}

export const pct = (a: number, b: number): string => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a')
export const quantile = (xs: number[], p: number): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10 : NaN }
