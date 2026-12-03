/**
 * 02/12/2026 (« il faut pouvoir supprimer les notes et transcriptions »): which note a delete action targets, and the
 * stored review fields once it is removed. Pure: the main process applies the result to the Review row (synced to the
 * cloud copy by the sync outbox triggers, like any review edit).
 */

/** A note of my own review: a timeline note (by its index in the stored list), a KPI note, or the free text. */
export type ReviewNoteTarget =
  | { kind: 'timeline'; index: number }
  | { kind: 'kpi'; id: string }
  | { kind: 'free' }

export interface StoredReviewNotes {
  timelineNotes: string
  kpiNotes: string | null
  freeText: string | null
}

const parse = <T>(raw: string | null | undefined, fallback: T): T => {
  if (!raw) return fallback
  try { return JSON.parse(raw) as T } catch { return fallback }
}

/** The review's note fields without the targeted note; null when the target does not exist (nothing to change). */
export function withoutReviewNote(stored: StoredReviewNotes, target: ReviewNoteTarget): Partial<StoredReviewNotes> | null {
  if (target.kind === 'timeline') {
    const list = parse<unknown[]>(stored.timelineNotes, [])
    if (!Array.isArray(list) || !Number.isInteger(target.index) || target.index < 0 || target.index >= list.length) return null
    return { timelineNotes: JSON.stringify(list.filter((_, i) => i !== target.index)) }
  }
  if (target.kind === 'kpi') {
    const notes = parse<Record<string, string>>(stored.kpiNotes, {})
    if (!notes || typeof notes !== 'object' || !(target.id in notes)) return null
    const rest = Object.fromEntries(Object.entries(notes).filter(([k]) => k !== target.id))
    return { kpiNotes: Object.keys(rest).length ? JSON.stringify(rest) : null }
  }
  if (!stored.freeText?.trim()) return null
  return { freeText: null }
}

/** A recording this PC can transcribe again: a full path (the cloud keeps a file name, resolved when the file is here). */
export function isLocalRecordingPath(p: string | null | undefined): p is string {
  if (!p || /(^|[\\/])\.\.([\\/]|$)/.test(p)) return false
  // A drive path (C:\…) or a POSIX one; never a UNC share (\\server\…).
  return /^[A-Za-z]:[\\/]/.test(p) || /^\/(?!\/)/.test(p)
}
