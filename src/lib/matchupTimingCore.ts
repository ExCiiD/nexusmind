/**
 * « Fiches matchup » in review (DECISIONS 10/12 « Fiches matchup en partie et en review »): the strong timings of the
 * matchup's card become windows of the game, coloured on the replay player's timeline, and a question when playback
 * reaches one (« Sur ta fiche matchup, tu as défini le lvl 4 comme timing fort : en as-tu profité ? »).
 *
 * Windows, in game seconds, from the match timeline (Riot match-v5: LEVEL_UP and ITEM_PURCHASED events):
 *   - a level timing starts when its owner reaches that level; it ends when they reach `endLevel` when set, else the
 *     next level (« du niveau défini jusqu'au niveau +1 »);
 *   - an item timing starts at the owner's first purchase of that item; it ends at `endLevel` when set and later, else
 *     at the owner's next level-up;
 *   - a level never reached gives no window; an end never reached closes at the game's end.
 * « Les deux » (both) reads the player's own levels. Kind 'other' has no window.
 *
 * Pure: no React, no Electron. The main process reads the timeline (readMatchupReviewTimeline), the renderer computes.
 */
import { MAX_LEVEL, type Lane, type MatchupTiming, type TimingWho } from './matchupBoardCore'

/** One side's progression: the game second of each level-up (level 2 first, ascending), and item purchases. */
export interface SideProgress {
  levelUps: number[]
  items: Array<{ itemId: number; sec: number }>
}

export interface TimingWindow {
  /** Index of the timing in the card's list (the prompt's id, with the card). */
  index: number
  who: TimingWho
  kind: 'level' | 'item'
  /** The level the window starts at (level timings) or the owner's level at the purchase (item timings). */
  level: number
  itemId: number | null
  label: string
  startSec: number
  endSec: number
}

/** The game second its owner reached `level` (level 1 at 0), or null when never reached. */
export function levelTime(levelUps: readonly number[], level: number): number | null {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL) return null
  if (level === 1) return 0
  const sorted = [...levelUps].filter((s) => Number.isFinite(s) && s >= 0).sort((a, b) => a - b)
  return sorted[level - 2] ?? null
}

/** The owner's level at a given second (1 + level-ups at or before it, capped at 18). */
export function levelAt(levelUps: readonly number[], sec: number): number {
  return Math.min(MAX_LEVEL, 1 + levelUps.filter((s) => s <= sec).length)
}

/**
 * The windows of a card's strong timings, in game seconds, by start. `gameEndSec` closes a window whose end is never
 * reached. A window shorter than 1 s is dropped (two level-ups on the same tick).
 */
export function timingWindows(
  timings: readonly MatchupTiming[],
  sides: { me: SideProgress; them: SideProgress | null },
  gameEndSec: number,
): TimingWindow[] {
  const out: TimingWindow[] = []
  timings.forEach((t, index) => {
    if (t.kind === 'other') return
    const side = t.who === 'them' ? sides.them : sides.me
    if (!side) return
    let start: number | null = null
    let level = 0
    if (t.kind === 'level') {
      if (t.level == null) return
      start = levelTime(side.levelUps, t.level)
      level = t.level
    } else {
      if (t.itemId == null) return
      const buys = side.items.filter((i) => i.itemId === t.itemId).map((i) => i.sec).sort((a, b) => a - b)
      start = buys[0] ?? null
      if (start != null) level = levelAt(side.levelUps, start)
    }
    if (start == null || start >= gameEndSec) return
    const fromEnd = t.endLevel != null && t.endLevel > level ? levelTime(side.levelUps, t.endLevel) : null
    const next = t.endLevel != null && t.endLevel > level ? null : levelTime(side.levelUps, level + 1)
    let end = fromEnd ?? next ?? gameEndSec
    if (end <= start) end = levelTime(side.levelUps, level + 1) ?? gameEndSec
    end = Math.min(end, gameEndSec)
    if (end - start < 1) return
    out.push({ index, who: t.who, kind: t.kind, level, itemId: t.kind === 'item' ? t.itemId : null, label: t.at, startSec: start, endSec: end })
  })
  return out.sort((a, b) => a.startSec - b.startSec || a.index - b.index)
}

/**
 * Playback moved from `prevSec` to `nowSec` (game seconds): the window whose start it just passed, when the move looks
 * like playing (forward, at most `maxStepSec`), not yet answered. A seek or a jump back prompts nothing.
 */
export function windowReached(
  prevSec: number, nowSec: number, windows: readonly TimingWindow[], answered: ReadonlySet<number>, maxStepSec = 3,
): TimingWindow | null {
  const step = nowSec - prevSec
  if (!(step > 0) || step > maxStepSec) return null
  return windows.find((w) => !answered.has(w.index) && prevSec < w.startSec && nowSec >= w.startSec) ?? null
}

/** The window under the playhead (the strip's highlight). */
export const windowAt = (sec: number, windows: readonly TimingWindow[]): TimingWindow | null =>
  windows.find((w) => sec >= w.startSec && sec < w.endSec) ?? null

// ── Reading the match (main process) ─────────────────────────────────────────────────────────────────────────────

export interface MatchupReviewTimeline {
  champion: string
  lane: Lane | null
  opponent: string | null
  me: SideProgress
  them: SideProgress | null
  gameEndSec: number
}

const POSITION_LANE: Record<string, Lane> = { TOP: 'top', JUNGLE: 'jgl', MIDDLE: 'mid', BOTTOM: 'adc', UTILITY: 'supp' }
const KEY = /^[A-Za-z][A-Za-z0-9]{1,39}$/

/**
 * Riot match-v5 match + timeline → the player's champion, lane, lane opponent (same teamPosition on the other team) and
 * both sides' level-ups and purchases. `puuids`: the player's own accounts. Null when the player is not in the match.
 */
export function readMatchupReviewTimeline(match: unknown, timeline: unknown, puuids: readonly string[]): MatchupReviewTimeline | null {
  const info = (match as { info?: Record<string, unknown> } | null)?.info
  const parts = Array.isArray(info?.participants) ? (info!.participants as Record<string, unknown>[]) : []
  const mine = parts.find((p) => typeof p.puuid === 'string' && puuids.includes(p.puuid))
  if (!mine || typeof mine.championName !== 'string' || !KEY.test(mine.championName)) return null
  const pos = typeof mine.teamPosition === 'string' ? mine.teamPosition : ''
  const opp = pos ? parts.find((p) => p.teamId !== mine.teamId && p.teamPosition === pos) : undefined
  const pidOf = (p: Record<string, unknown> | undefined) => (p && Number.isInteger(p.participantId) ? (p.participantId as number) : null)
  const myPid = pidOf(mine), oppPid = pidOf(opp)
  const frames = Array.isArray((timeline as { info?: { frames?: unknown[] } } | null)?.info?.frames)
    ? ((timeline as { info: { frames: Array<{ events?: unknown[] }> } }).info.frames) : []
  const side = (): SideProgress => ({ levelUps: [], items: [] })
  const me = side(), them = side()
  let lastSec = 0
  for (const f of frames) {
    for (const raw of Array.isArray(f.events) ? f.events : []) {
      const ev = raw as Record<string, unknown>
      if (typeof ev.timestamp !== 'number') continue
      const sec = ev.timestamp / 1000
      lastSec = Math.max(lastSec, sec)
      const target = ev.participantId === myPid ? me : oppPid != null && ev.participantId === oppPid ? them : null
      if (!target) continue
      if (ev.type === 'LEVEL_UP') target.levelUps.push(sec)
      else if (ev.type === 'ITEM_PURCHASED' && Number.isInteger(ev.itemId)) target.items.push({ itemId: ev.itemId as number, sec })
    }
  }
  me.levelUps.sort((a, b) => a - b); them.levelUps.sort((a, b) => a - b)
  const duration = typeof info?.gameDuration === 'number' && info.gameDuration > 0 ? info.gameDuration : lastSec
  return {
    champion: mine.championName,
    lane: POSITION_LANE[pos] ?? null,
    opponent: opp && typeof opp.championName === 'string' && KEY.test(opp.championName) ? opp.championName : null,
    me,
    them: oppPid != null ? them : null,
    gameEndSec: duration,
  }
}
