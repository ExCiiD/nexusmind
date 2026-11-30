/**
 * The frames of the Lobby player cards (refonte v2 lot 9, docs/design/refonte-ui/DIRECTION.md, DECISIONS 30/11).
 * Each frame comes from data the app already has; without that data, no frame (no made-up XP):
 *   starter / sub  → the roster lineup;
 *   trial          → the player is in Essais (invited or on trial);
 *   new            → joined the group less than 14 days ago;
 *   captain        → `isCaptain` of the group member (set by the staff);
 *   review-streak  → 3 weeks or more in a row with at least STREAK_MIN_REVIEWS reviews.
 * By default the card wears the highest one in FRAME_ORDER; the player may wear another frame they hold, never one
 * they don't, and an earned frame goes away when the data no longer gives it.
 * Since 30/11 (« Cadres et flamme ») these are secondary marks: a player holding a weekly award wears the award frame
 * (cardAwardCore.awardFrameOf, v1 art), and these frames show only on cards without one.
 * Pure.
 */

export const CARD_FRAMES = ['review-streak', 'captain', 'trial', 'new', 'starter', 'sub'] as const
export type CardFrameId = (typeof CARD_FRAMES)[number]

/**
 * 30/11 (Back): a weekly award kind that has a frame. The Addicted award and the combo frames (weeklyAwardsCore
 * AwardSet.combo) have none yet: they are skipped until their frame is added to CARD_FRAMES.
 */
export function isCardFrameId<T extends string>(k: T): k is T & CardFrameId {
  return (CARD_FRAMES as readonly string[]).includes(k)
}

/** The theme token that fills each frame mask, so the frame follows the 4 themes. */
export const FRAME_TOKEN: Record<CardFrameId, string> = {
  starter: '--text',
  sub: '--text-low',
  trial: '--text-low',
  new: '--text-low',
  captain: '--text-hi',
  'review-streak': '--blue',
}

export const NEW_MEMBER_DAYS = 14
export const REVIEW_STREAK_FRAME_WEEKS = 3

export interface FrameSources {
  lineup?: 'starter' | 'sub' | null
  isCaptain?: boolean
  /** ISO date the player joined the group. */
  joinedAt?: string | null
  /** In Essais, invited or on trial. */
  onTrial?: boolean
  /** Weeks in a row with enough reviews; only known for the viewer's own card. */
  reviewStreakWeeks?: number | null
  now?: number
}

/** The frames a player holds, highest first. */
export function heldFrames(s: FrameSources): CardFrameId[] {
  const now = s.now ?? Date.now()
  const held = new Set<CardFrameId>()
  if ((s.reviewStreakWeeks ?? 0) >= REVIEW_STREAK_FRAME_WEEKS) held.add('review-streak')
  if (s.isCaptain) held.add('captain')
  if (s.onTrial) held.add('trial')
  const joined = s.joinedAt ? Date.parse(s.joinedAt) : NaN
  if (Number.isFinite(joined) && now - joined >= 0 && now - joined < NEW_MEMBER_DAYS * 86_400_000) held.add('new')
  if (s.lineup === 'starter') held.add('starter')
  if (s.lineup === 'sub') held.add('sub')
  return CARD_FRAMES.filter((f) => held.has(f))
}

/** The frame the card wears: the player's choice when they still hold it, else the highest one; null without any. */
export function shownFrame(held: readonly CardFrameId[], choice: CardFrameId | null | undefined): CardFrameId | null {
  if (choice && held.includes(choice)) return choice
  return held[0] ?? null
}

export function sanitizeFrameChoice(raw: unknown): CardFrameId | null {
  return (CARD_FRAMES as readonly unknown[]).includes(raw) ? (raw as CardFrameId) : null
}

/** Proposed tint per rank for the colour filter (no official rank art): the player keeps it or picks another. */
export const RANK_TINTS: Record<string, string> = {
  IRON: '#8A8580',
  BRONZE: '#A8754F',
  SILVER: '#A9B4BE',
  GOLD: '#D4A24C',
  PLATINUM: '#4FA3A0',
  EMERALD: '#3FA672',
  DIAMOND: '#6E8FD6',
  MASTER: '#9B6CC9',
  GRANDMASTER: '#C2564C',
  CHALLENGER: '#E2C277',
}
/** Strength proposed with a rank tint (30 to 45 %). */
export const RANK_TINT_STRENGTH = 38
