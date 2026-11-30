/**
 * The award frame and the streak flame of a Lobby player card (DECISIONS 30/11 « Cadres et flamme »). Pure.
 *
 * Frame: the weekly awards the player holds (MVP, Grinder, Addicted) give ONE frame, never a stack: one award its own
 * frame, two or three awards the special frame of that combination. The art is src/assets/frames/<id>.webp.
 *
 * Flame: lit as soon as the player holds an award, it grows with the streak (same award several weeks in a row; with
 * several awards the longest streak counts), in 6 stages: a small flame at the top middle of the frame, then along the
 * top edge, down the sides, all around, until the whole card burns. Its colour keeps the streak tiers of awardFlame.ts
 * (1 week grey, 2 white, 3 blue, 5 red, 8 purple).
 */

export const CARD_AWARDS = ['mvp', 'grinder', 'addicted'] as const
export type CardAwardKind = (typeof CARD_AWARDS)[number]

export type AwardFrameId = CardAwardKind | 'mvp-grinder' | 'mvp-addicted' | 'grinder-addicted' | 'triple'

export function isCardAward(kind: unknown): kind is CardAwardKind {
  return (CARD_AWARDS as readonly unknown[]).includes(kind)
}

/** The one frame worn for a set of awards; null without any. Unknown kinds are ignored. */
export function awardFrameOf(kinds: Iterable<unknown>): AwardFrameId | null {
  const held = new Set<CardAwardKind>()
  for (const k of kinds) if (isCardAward(k)) held.add(k)
  const ordered = CARD_AWARDS.filter((k) => held.has(k))
  if (ordered.length === 0) return null
  if (ordered.length === 3) return 'triple'
  return ordered.join('-') as AwardFrameId
}

/** First streak (weeks in a row) of each flame stage, stage 1 first. */
export const FLAME_STAGE_FROM = [1, 2, 3, 5, 8, 12] as const
export type FlameStage = 1 | 2 | 3 | 4 | 5 | 6

/** The flame's stage for a streak; null under one week (no flame). */
export function flameStage(streak: number): FlameStage | null {
  if (!Number.isFinite(streak) || streak < 1) return null
  let stage = 0
  for (const from of FLAME_STAGE_FROM) if (streak >= from) stage += 1
  return stage as FlameStage
}

/** The streak that drives the flame: the longest one among the awards held. */
export function awardStreak(holders: ReadonlyArray<{ kind: unknown; streak?: number | null }>): number {
  let best = 0
  for (const h of holders) if (isCardAward(h.kind) && Number.isFinite(h.streak)) best = Math.max(best, h.streak as number)
  return best
}
