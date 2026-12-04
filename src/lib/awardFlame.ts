/**
 * The colour of the streak flame of a Lobby player card (src/components/team/CardFlame.tsx): it climbs with the
 * player's award streak, in weeks won in a row. Its size and spread are the flame stages of cardAwardCore.ts.
 * Pure, so the thresholds are tested.
 */

export type FlameTier = 'grey' | 'white' | 'blue' | 'red' | 'purple'

/** First streak (weeks in a row) of each tier, highest first. */
export const FLAME_TIERS: ReadonlyArray<{ tier: FlameTier; from: number }> = [
  { tier: 'purple', from: 8 },
  { tier: 'red', from: 5 },
  { tier: 'blue', from: 3 },
  { tier: 'white', from: 2 },
  { tier: 'grey', from: 1 },
]

/** The flame's tier for an MVP streak; null under one week (no flame). */
export function flameTier(streak: number): FlameTier | null {
  if (!Number.isFinite(streak)) return null
  return FLAME_TIERS.find((t) => streak >= t.from)?.tier ?? null
}

export interface FlamePalette {
  /** Bottom → top of the flame body. */
  deep: string
  mid: string
  light: string
  /** The soft halo around it. */
  glow: string
  /** Tint of the white-hot core. */
  core: string
}

export const FLAME_PALETTES: Record<FlameTier, FlamePalette> = {
  grey: { deep: '#3f4652', mid: '#8b93a1', light: '#d6dbe3', glow: 'rgba(170,178,192,0.55)', core: '#eef1f5' },
  white: { deep: '#9fb0c8', mid: '#e6ecf5', light: '#ffffff', glow: 'rgba(240,246,255,0.75)', core: '#ffffff' },
  blue: { deep: '#1e40af', mid: '#3b82f6', light: '#bfdbfe', glow: 'rgba(59,130,246,0.75)', core: '#e0f2fe' },
  red: { deep: '#7f1d1d', mid: '#ef4444', light: '#fecaca', glow: 'rgba(239,68,68,0.75)', core: '#fff1e6' },
  purple: { deep: '#581c87', mid: '#a855f7', light: '#f0abfc', glow: 'rgba(192,38,211,0.8)', core: '#fdf4ff' },
}

// ── The « Mix » streak fire (DECISIONS 30/11, DIRECTION « Lot 9 ter, révision 4 »; LobbyFlames.tsx draws it) ──────

/** Per tier, 5 colour stops from the tier's deep tone to a white-hot core, never leaving the tier's hue (RAMP_MIX). */
export const FLAME_RAMPS: Record<FlameTier, readonly [string, string, string, string, string]> = {
  grey: ['#0e0f10', '#3d4148', '#80868f', '#c7ccd3', '#f6f7f9'],
  white: ['#16181e', '#5f687a', '#b9c3d6', '#e9eef8', '#ffffff'],
  blue: ['#020a2a', '#1238b4', '#3d86ff', '#a9d6ff', '#f4fbff'],
  red: ['#240300', '#9a1500', '#f2401a', '#ffae8a', '#fff5ef'],
  purple: ['#16042b', '#5a17a6', '#a74cff', '#e6b6ff', '#fff7ff'],
}

/** Share of the frame's outline the fire covers: the whole loop (> 1) from the first week (the user, 04/12, replacing
 *  the 30/11 rule where it grew from the top with the streak; the tier sets only its colour and heat). 0 without a streak. */
export function flameCoverage(streak: number): number {
  if (!Number.isFinite(streak) || streak < 1) return 0
  return 1.2
}

/** 0 at 1 week → 1 from 12 weeks: the tongues' height and the glow. */
export function flameHeat(streak: number): number {
  if (!Number.isFinite(streak) || streak < 1) return 0
  return Math.min(1, (streak - 1) / 11)
}

/**
 * The team aura (DECISIONS 05/12): one aura for every card of the roster, framed or not, its tier 0..6 from the team's
 * results (teamAuraLevel, next to scrimStreak.ts); 0 = no aura. Tiers 1..6 are the 6 visual stages of the fire, drawn
 * as the streaks they were tuned on (1, 2, 3, 5, 8, 12 weeks: grey, white, blue, red, purple, the hottest purple).
 */
export const AURA_TIER_STREAKS = [0, 1, 2, 3, 5, 8, 12] as const
export function auraStreakOfTier(tier: number): number {
  if (!Number.isFinite(tier) || tier < 1) return 0
  return AURA_TIER_STREAKS[Math.min(6, Math.floor(tier))]
}

/** How far the fire reaches past the frame's outline at the longest streak, in widths of the card it burns around
 *  (the shader works for a 240 px card: 35 px on the sides, 72 px on top, 22 px below, tongues, sway and glow). */
export const FLAME_REACH = { x: 35 / 240, top: 72 / 240, bottom: 22 / 240 } as const
