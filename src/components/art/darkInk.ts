import type { CSSProperties } from 'react'

/**
 * 06/12: the text tokens set to light values, for a block painted over one of the dark pictures (tournament banner,
 * login hero) so a light palette like Latte keeps it readable. The old `--hextech-*` aliases are resolved on :root, so
 * they are set again here.
 */
export const DARK_INK = {
  '--text-hi': '#F4F6FA', '--text': '#D9DEE8', '--text-low': '#AEB6C8', '--rule': '#2A3142', '--rule-strong': '#3A4357',
  '--hextech-text-bright': '#F4F6FA', '--hextech-text': '#D9DEE8', '--hextech-text-dim': '#AEB6C8',
} as CSSProperties
