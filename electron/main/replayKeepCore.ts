/**
 * 03/12/2026 · « Garder en vidéo avant la mise à jour » (DECISIONS 03/12, docs/prod/RAPPORT_VERSION_BACK_03-12.md):
 * a replay (.rofl) can only be played by the game version that made it. Before a patch makes them unreadable, the
 * replays of the patch that ends are played in the client (« Lancer le replay », piste 3) and recorded with the
 * existing recorder. Pure part: the candidates, the patch status, and the queue (one replay at a time, resumed after a
 * restart, cancellable). No I/O here (replayKeep.ts).
 */

/** Where a replay comes from: the client's Replays folder (own games, team imports), or an outside series. */
export type KeepSource = 'replays' | 'external'

export interface KeepCandidate {
  /** `match:<matchId>` (Replays folder) or `ext:<externalGameId>` (outside series). */
  key: string
  source: KeepSource
  matchId: string | null
  externalGameId: string | null
  /** The file's base name (no folder). */
  fileName: string
  gameVersion: string
  durationSec: number
  /** A video of this game already exists (recorded live, or kept from its replay). */
  recorded: boolean
}

/** « 16.23 » from « 16.23.735.1234 »; null when unreadable. */
export function patchOf(version: string | null | undefined): string | null {
  const m = /^(\d{1,3})\.(\d{1,3})\./.exec(`${version ?? ''}.`)
  return m ? `${Number(m[1])}.${Number(m[2])}` : null
}

const patchRank = (p: string): number => { const [a, b] = p.split('.').map(Number); return a * 1000 + b }

export interface KeepPatchStatus {
  /** The client's patch (null: client closed, unknown). */
  clientPatch: string | null
  /** The replays still readable today and not yet kept: the client's patch. */
  ending: KeepCandidate[]
  /**
   * Replays of an OLDER patch, not kept: no longer readable by this client (the update already happened). Nothing can
   * play them again; the screen says so plainly.
   */
  lost: KeepCandidate[]
  /** The client is downloading an update right now: the last moment to keep the replays of `clientPatch`. */
  updating: boolean
}

/**
 * What can still be kept. Early warning: only while the client downloads an update (`patching`, read from
 * /lol-replays/v1/configuration); Riot gives no date for the next patch. At the latest, once the client is updated, the
 * older replays are listed as lost.
 */
export function keepPatchStatus(candidates: readonly KeepCandidate[], clientVersion: string | null, patching: boolean): KeepPatchStatus {
  const clientPatch = patchOf(clientVersion)
  const notKept = candidates.filter((c) => !c.recorded && patchOf(c.gameVersion))
  if (!clientPatch) return { clientPatch: null, ending: [], lost: [], updating: false }
  return {
    clientPatch,
    ending: notKept.filter((c) => patchOf(c.gameVersion) === clientPatch),
    lost: notKept.filter((c) => patchRank(patchOf(c.gameVersion)!) < patchRank(clientPatch)),
    updating: patching,
  }
}

// ── The queue ──────────────────────────────────────────────────────────────────────────────────────────────────

export type KeepState = 'pending' | 'running' | 'done' | 'failed' | 'canceled'

export interface KeepItem {
  key: string
  state: KeepState
  attempts: number
  /** The last code (a ReplayWatchCode, or no-start / recorder / timeout / empty-video). */
  lastError: string | null
  addedAt: number
  /** Epoch ms before which a pending item is not tried again (a client busy, in a game…). */
  nextAt: number | null
}

/** After this many failed launches the item is given up (« Réessayer » brings it back). */
export const KEEP_MAX_ATTEMPTS = 3

/** Adds the replays not already queued (a done, failed or canceled one is queued again). */
export function enqueueKeep(queue: readonly KeepItem[], keys: readonly string[], now: number): KeepItem[] {
  const out = [...queue]
  for (const key of new Set(keys)) {
    const i = out.findIndex((q) => q.key === key)
    if (i >= 0 && (out[i].state === 'pending' || out[i].state === 'running')) continue
    const item: KeepItem = { key, state: 'pending', attempts: 0, lastError: null, addedAt: now, nextAt: null }
    if (i >= 0) out[i] = item
    else out.push(item)
  }
  return out
}

/** The next replay to play: one at a time (none while one runs), the oldest added first, only when due. */
export function nextKeep(queue: readonly KeepItem[], now: number): KeepItem | null {
  if (queue.some((q) => q.state === 'running')) return null
  return [...queue].filter((q) => q.state === 'pending' && (q.nextAt === null || q.nextAt <= now)).sort((a, b) => a.addedAt - b.addedAt)[0] ?? null
}

const update = (queue: readonly KeepItem[], key: string, f: (q: KeepItem) => KeepItem): KeepItem[] => queue.map((q) => (q.key === key ? f(q) : q))

export const startKeep = (queue: readonly KeepItem[], key: string): KeepItem[] =>
  update(queue, key, (q) => ({ ...q, state: 'running', attempts: q.attempts + 1, nextAt: null }))
export const finishKeep = (queue: readonly KeepItem[], key: string): KeepItem[] =>
  update(queue, key, (q) => ({ ...q, state: 'done', lastError: null, nextAt: null }))

/**
 * Codes that only mean « not now » (the player is in a game or a queue, the client is closed or busy): the item waits
 * and is tried again, without using an attempt. Anything else uses an attempt, and gives up after KEEP_MAX_ATTEMPTS.
 */
export const KEEP_WAIT_CODES = ['in-game', 'client-closed', 'patching', 'busy'] as const
export const KEEP_WAIT_MS = 60_000

export function failKeep(queue: readonly KeepItem[], key: string, code: string, now: number): KeepItem[] {
  return update(queue, key, (q) => {
    if ((KEEP_WAIT_CODES as readonly string[]).includes(code)) {
      return { ...q, state: 'pending', attempts: Math.max(0, q.attempts - 1), lastError: code, nextAt: now + KEEP_WAIT_MS }
    }
    // A file that is not this game, or of another patch, will not get better by trying again.
    const final = q.attempts >= KEEP_MAX_ATTEMPTS || ['old-patch', 'mismatch', 'bad-file', 'no-file-name'].includes(code)
    return final ? { ...q, state: 'failed', lastError: code, nextAt: null } : { ...q, state: 'pending', lastError: code, nextAt: now + KEEP_WAIT_MS }
  })
}

/** « Annuler »: every waiting replay is dropped from the run (the one running stops at once, see replayKeep.ts). */
export function cancelKeep(queue: readonly KeepItem[]): KeepItem[] {
  return queue.map((q) => (q.state === 'pending' || q.state === 'running' ? { ...q, state: 'canceled', nextAt: null } : q))
}

/** « Pause » (or a stop the player did not ask for): the replay that was playing waits again, from its start, no attempt used. */
export function requeueKeep(queue: readonly KeepItem[], key: string): KeepItem[] {
  return update(queue, key, (q) => (q.state === 'running' ? { ...q, state: 'pending', attempts: Math.max(0, q.attempts - 1), nextAt: null } : q))
}

/**
 * The replays whose .rofl may go to the Recycle Bin: from the client's Replays folder only (an outside series' file
 * belongs to the user, never touched), and kept as a video. `patch`: only those of that patch.
 */
export function trashableOf(candidates: readonly KeepCandidate[], patch: string | null = null): KeepCandidate[] {
  return candidates.filter((c) => c.source === 'replays' && c.recorded && (patch === null || patchOf(c.gameVersion) === patch))
}

/** « Réessayer » on a given-up or canceled replay. */
export function retryKeep(queue: readonly KeepItem[], key: string, now: number): KeepItem[] {
  return update(queue, key, (q) => (q.state === 'failed' || q.state === 'canceled' ? { ...q, state: 'pending', attempts: 0, lastError: null, nextAt: null, addedAt: now } : q))
}

/** A stored queue, read back after a restart: a replay that was running is played again from its start. */
export function parseKeepQueue(raw: unknown): KeepItem[] {
  if (!Array.isArray(raw)) return []
  const out: KeepItem[] = []
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    if (typeof o.key !== 'string' || !/^(match|ext):[\w-]{1,64}$/.test(o.key)) continue
    const state: KeepState = o.state === 'done' || o.state === 'failed' || o.state === 'canceled' ? o.state : 'pending'
    out.push({
      key: o.key, state,
      attempts: typeof o.attempts === 'number' && o.attempts >= 0 ? Math.min(Math.floor(o.attempts), KEEP_MAX_ATTEMPTS) : 0,
      lastError: typeof o.lastError === 'string' ? o.lastError.slice(0, 40) : null,
      addedAt: typeof o.addedAt === 'number' ? o.addedAt : 0,
      nextAt: null,
    })
  }
  return out
}

// ── One replay's recording ─────────────────────────────────────────────────────────────────────────────────────

/** The game time at which the recording stops: the end of the game, plus a few seconds of the end screen. */
export const stopAtSec = (durationSec: number): number => Math.max(1, Math.round(durationSec)) + 4

/**
 * The most the whole replay may take, wall clock (×1 speed, loading, pauses): past it the recording is stopped and the
 * item fails with « timeout », whatever the game time says.
 */
export const maxWallMs = (durationSec: number): number => (Math.max(60, durationSec) * 1.5 + 300) * 1000

/** How long the replay may take to start (client loading the game) before « no-start ». */
export const START_TIMEOUT_MS = 180_000

/** What the runner does on each tick of a running replay. */
export function keepTick(gameTime: number | null, durationSec: number, startedAtMs: number, nowMs: number, canceled: boolean):
  'continue' | 'stop-done' | 'stop-closed' | 'stop-timeout' | 'stop-canceled' {
  if (canceled) return 'stop-canceled'
  if (gameTime === null) return 'stop-closed'
  if (gameTime >= stopAtSec(durationSec)) return 'stop-done'
  if (nowMs - startedAtMs > maxWallMs(durationSec)) return 'stop-timeout'
  return 'continue'
}
