/**
 * Lot 23 « Garder en vidéo avant la mise à jour » (03/12, maquettes v2/49-video-*): what the screens read from Back's
 * run (src/lib/replayKeep.ts). Pure, tested (tests/unit/replayKeepView.test.ts).
 * The run plays each replay in the League client in real time and records it: the time it takes is the replays' length.
 */
import type { KeepCandidate, ReplayKeepView } from '@/lib/replayKeep'

/** « Replays du client », « Replays extérieurs », « Sessions d'équipe » (a client replay of a match of my groups' team sessions). */
export type KeepSource = 'client' | 'external' | 'team'
export const KEEP_SOURCES: readonly KeepSource[] = ['client', 'external', 'team']

/** What the screen knows of a replay beyond Back's candidate (the game it belongs to). */
export interface KeepLabel {
  title: string | null
  champion: string | null
  /** ISO; the game's end, else unknown. */
  date: string | null
  team: boolean
  /** Where its video is attached: the History, the team session's sheet, the outside series. */
  href: string | null
  /** The video already kept or recorded live, when the screen found it. */
  recordingId: string | null
}

export interface KeepRow extends KeepCandidate {
  kind: KeepSource
  label: KeepLabel | null
}

export const sourceOf = (c: KeepCandidate, label: KeepLabel | null): KeepSource => (c.source === 'external' ? 'external' : label?.team ? 'team' : 'client')

export function rowsOf(list: readonly KeepCandidate[], labels: ReadonlyMap<string, KeepLabel>): KeepRow[] {
  return list.map((c) => { const label = labels.get(c.key) ?? null; return { ...c, kind: sourceOf(c, label), label } })
}

/** The patch a replay belongs to, « 16.23 » (its game version's two first numbers). */
export const patchOf = (gameVersion: string) => gameVersion.split('.').slice(0, 2).join('.')

/** The next patch's name, « 16.24 », when the client's one is known. */
export function nextPatch(patch: string | null): string | null {
  if (!patch) return null
  const [a, b] = patch.split('.').map(Number)
  return Number.isFinite(a) && Number.isFinite(b) ? `${a}.${b + 1}` : null
}

export interface SourceTotal { count: number; seconds: number }
export function totalsBySource(rows: readonly KeepRow[]): Record<KeepSource, SourceTotal> {
  const out: Record<KeepSource, SourceTotal> = { client: { count: 0, seconds: 0 }, external: { count: 0, seconds: 0 }, team: { count: 0, seconds: 0 } }
  for (const r of rows) { out[r.kind].count++; out[r.kind].seconds += r.durationSec }
  return out
}

/**
 * Disk space of the videos (GB per hour of game) by the recording quality of the Settings: 1080p ≈ 0.9 GB for a
 * 30-minute game, the eco preset half of it (recorder.ts QUALITY_HEIGHT notes); the others scaled from it. An estimate.
 */
export const GB_PER_HOUR: Record<string, number> = { '720p': 1.0, '1080p-eco': 0.9, '1080p': 1.8, '1440p': 2.7, source: 2.7 }
export const diskGb = (seconds: number, quality: string | null | undefined) => (seconds / 3600) * (GB_PER_HOUR[quality ?? '1080p'] ?? GB_PER_HOUR['1080p'])

/** Between two replays the client launches and closes the player: about this long each. */
export const SWITCH_SEC = 45
export const runSeconds = (rows: ReadonlyArray<{ durationSec: number }>) => rows.reduce((n, r) => n + r.durationSec + SWITCH_SEC, 0)

export type KeepScreen = 'choose' | 'queue' | 'done' | 'late' | 'nothing'

/**
 * Which screen the page opens on: the run while it goes (or waits), its end once every replay is kept or failed,
 * the choice while replays of the client's patch remain, « Trop tard » for replays of a patch already gone.
 */
export function screenOf(view: ReplayKeepView | null, asked: KeepScreen | null = null): KeepScreen {
  if (!view) return 'nothing'
  const live = view.queue.some((q) => q.state === 'pending' || q.state === 'running')
  if (live) return 'queue'
  if (asked && asked !== 'queue') {
    if (asked === 'late' && view.lost.length) return 'late'
    if (asked === 'choose' && view.ending.length) return 'choose'
    if (asked === 'done' && view.queue.length) return 'done'
  }
  if (view.queue.some((q) => q.state === 'done' || q.state === 'failed')) return 'done'
  if (view.ending.some((c) => !c.recorded)) return 'choose'
  if (view.lost.length) return 'late'
  return 'nothing'
}

/** The run's figures: kept, failed, waiting, the one recording, its rank (« 3 sur 12 »). */
export function runOf(view: ReplayKeepView) {
  const q = view.queue.filter((x) => x.state !== 'canceled')
  const running = q.find((x) => x.state === 'running') ?? null
  const done = q.filter((x) => x.state === 'done')
  const failed = q.filter((x) => x.state === 'failed')
  const pending = q.filter((x) => x.state === 'pending')
  const rank = running ? q.indexOf(running) + 1 : done.length + failed.length + (pending.length ? 1 : 0)
  const left = [...(running ? [running] : []), ...pending].reduce((n, x) => n + (x.candidate?.durationSec ?? 0) + SWITCH_SEC, 0)
  return { items: q, running, done, failed, pending, rank, total: q.length, leftSec: left }
}

/** « 2 h 22 », « 38 min ». */
export function hours(sec: number): string {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`
}
export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
