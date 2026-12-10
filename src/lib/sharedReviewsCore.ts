/**
 * Pure helpers of « Envoyer au coach » (10/12/2026, migration 20261210214500_shared_reviews.sql): the YouTube link the
 * player gives, the notes as the coach receives them (the server checks the same limits), the local reference, the
 * error a failed send shows. Tests: tests/unit/sharedReviewsCore.test.ts.
 */
import type { TimelineNote } from '@/components/ReviewForm/TimelineNoteInput'
import type { SharedReviewMeta, SharedReviewNote } from './sharedReviews'
import { parseYouTubeUrl } from './youtubeEmbed'

export const SHARED_NOTES_MAX = 300
export const SHARED_NOTE_MAX = 2000
export const SHARED_ANALYSIS_MAX = 8000
export const SHARED_TITLE_MAX = 200

/** A YouTube link → its 11-character video id and start, null when it is not a YouTube video link. */
export function youtubeVideoOf(url: string | null | undefined): { id: string; start: number | null } | null {
  const v = parseYouTubeUrl(url)
  if (!v || !/^[A-Za-z0-9_-]{11}$/.test(v.id)) return null
  return { id: v.id, start: v.start != null && v.start > 0 && v.start <= 86400 ? Math.floor(v.start) : null }
}

/** « 12:34 » or « 1:02:03 » → seconds; null otherwise. */
export function clockToSec(label: string | null | undefined): number | null {
  const m = /^\s*(?:(\d+):)?(\d{1,3}):(\d{2})\s*$/.exec(label ?? '')
  if (!m) return null
  const s = Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
  return Number(m[3]) < 60 ? s : null
}

/**
 * The notes as the coach receives them, in video order. Their second in the YouTube video:
 *  - the note's own video time when it has one (taken from the player, the recording uploaded is the same file);
 *  - else, for a game's review, its game clock minus the recording's start offset (video = game − offset,
 *    src/lib/eventSync.ts), clamped at 0; for an external review, its clock as is.
 * Empty notes are dropped, texts trimmed and cut at the server's limits.
 */
export function toSharedNotes(notes: readonly TimelineNote[], opts: { gameOffsetSec?: number | null } = {}): SharedReviewNote[] {
  const offset = opts.gameOffsetSec != null && Number.isFinite(opts.gameOffsetSec) && Math.abs(opts.gameOffsetSec) <= 600 ? opts.gameOffsetSec : 0
  const out: SharedReviewNote[] = []
  for (const n of notes) {
    const text = (n.note ?? '').trim().slice(0, SHARED_NOTE_MAX)
    if (!text) continue
    let sec: number | null = null
    if (typeof n.videoTime === 'number' && Number.isFinite(n.videoTime)) sec = n.videoTime
    else {
      const clock = clockToSec(n.time)
      if (clock != null) sec = clock - offset
    }
    const note: SharedReviewNote = { time: (n.time ?? '').slice(0, 12), note: text }
    if (sec != null) note.sec = Math.min(86400, Math.max(0, Math.floor(sec)))
    if (n.kind === 'moment' || n.kind === 'mistake') note.kind = n.kind
    out.push(note)
  }
  return out
    .map((n, i) => ({ n, i }))
    .sort((a, b) => (a.n.sec ?? Infinity) - (b.n.sec ?? Infinity) || a.i - b.i)
    .map((x) => x.n)
    .slice(0, SHARED_NOTES_MAX)
}

/** A local id as the server accepts it (letters, digits, - and _, 64 at most), null when it cannot be one. */
export function localRefOf(id: string | null | undefined): string | null {
  return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null
}

/** The i18n key of a failed send (the server's SQLSTATE travels in the error's message). */
export function shareErrorKey(err: unknown): string {
  const msg = (err as Error)?.message ?? ''
  if (msg.includes('RATE_LIMITED')) return 'shareCoach.errors.rateLimited'
  if (msg.includes('TASK_NOT_OPEN')) return 'shareCoach.errors.taskNotOpen'
  if (msg.includes('INVALID')) return 'shareCoach.errors.invalid'
  if (msg.includes('FORBIDDEN')) return 'shareCoach.errors.forbidden'
  if (msg.includes('NOT_MIGRATED')) return 'shareCoach.errors.unavailable'
  return 'shareCoach.errors.generic'
}

/** Seconds → « 5:12 » / « 1:05:12 ». */
export function secLabel(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`
}

/** The display facts of a review's match data (external review or game), null when there are none. */
export function metaOfMatchData(d: Record<string, unknown> | null | undefined): SharedReviewMeta | null {
  if (!d || typeof d !== 'object') return null
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
  const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 999 ? Math.round(v) : undefined)
  const meta = {
    champion: str(d.champion, 40), opponentChampion: str(d.opponentChampion, 40), role: str(d.role, 20),
    win: typeof d.win === 'boolean' ? d.win : undefined,
    kills: int(d.kills), deaths: int(d.deaths), assists: int(d.assists),
    durationSec: typeof d.duration === 'number' && d.duration > 0 && d.duration <= 86400 ? Math.round(d.duration) : undefined,
    gameEndAt: str(d.gameEndAt, 40),
  }
  const clean = Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined))
  return Object.keys(clean).length > 0 ? clean : null
}

/**
 * Audit v2 (10/12, MINEUR): the « Compléter une tâche » picker offers the tasks a review answers, not every open task:
 * a POV request, or a task whose title asks for a review (review, revue, revoir, analyse, regarde). Final check 10/12:
 * « VOD », « POV » or « replay » alone name a video, not a review (« Uploader les VOD… » is not one).
 */
const REVIEW_WORDS = /(^|[^\p{L}])(reviews?|reviewer|revues?|revoi[rst]|analyse[rsz]?|regarde[rsz]?)(?=$|[^\p{L}])/iu
export function isReviewTask(task: { kind?: string | null; title: string }): boolean {
  if (task.kind === 'review_request') return false
  return task.kind === 'pov_request' || REVIEW_WORDS.test(task.title)
}
