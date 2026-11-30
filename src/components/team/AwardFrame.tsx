/**
 * The award frame of a Lobby player card (DECISIONS 30/11 « Cadres et flamme »): the v1 art is back, gold MVP frame
 * with a light band sweeping it, sapphire Grinder frame, plus the Addicted frame and one special frame per combination
 * (cardAwardCore.awardFrameOf: never two frames stacked). The frame box is the card + 6 % on every side; MVP and
 * Grinder fill it, the user's Addicted and combo art (30/11) sits in it by its body, its crown or wings overflowing
 * (awardFrameGeometry.ts).
 *
 * New art: the PNG on black goes to docs/design/refonte-ui/frames-src/<name>.png, then
 * `node scripts/dev/process-award-frames.mjs <name>` writes the transparent WebP and its geometry.
 */
import mvpFrame from '@/assets/frames/mvp.webp'
import grinderFrame from '@/assets/frames/grinder.webp'
import addictedFrame from '@/assets/frames/addicted.webp'
import mvpGrinderFrame from '@/assets/frames/mvp-grinder.webp'
import mvpAddictedFrame from '@/assets/frames/mvp-addicted.webp'
import grinderAddictedFrame from '@/assets/frames/grinder-addicted.webp'
import tripleFrame from '@/assets/frames/triple.webp'
import type { AwardFrameId } from '@/lib/cardAwardCore'
import { AWARD_FRAME_GEOMETRY } from './awardFrameGeometry'
import { FLAME_REACH } from '@/lib/awardFlame'

export const AWARD_FRAME_URLS: Record<AwardFrameId, string> = {
  mvp: mvpFrame,
  grinder: grinderFrame,
  addicted: addictedFrame,
  'mvp-grinder': mvpGrinderFrame,
  'mvp-addicted': mvpAddictedFrame,
  'grinder-addicted': grinderAddictedFrame,
  triple: tripleFrame,
}

/** `streak`: the longest active award streak; marks the frame for the Lobby's shared fire (LobbyFlames). */
export function AwardFrame({ frame, streak = 0 }: { frame: AwardFrameId; streak?: number }) {
  const url = AWARD_FRAME_URLS[frame]
  const g = AWARD_FRAME_GEOMETRY[frame] ?? { left: 0, top: 0, width: 100, height: 100 }
  return (
    <div aria-hidden data-award-frame={frame} data-flame-streak={streak >= 1 ? streak : undefined} className="pointer-events-none absolute inset-[-6%]">
      <div className="absolute" style={{ left: `${g.left}%`, top: `${g.top}%`, width: `${g.width}%`, height: `${g.height}%` }}>
        <img src={url} alt="" draggable={false} className="absolute inset-0 h-full w-full select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]" />
        {/* The MVP's sweeping light, on every frame that includes the MVP. */}
        {frame.startsWith('mvp') || frame === 'triple' ? (
          <div
            className="card-motion absolute inset-0 animate-[card-sheen_4.8s_ease-in-out_infinite] mix-blend-plus-lighter"
            style={{
              WebkitMaskImage: `url("${url}")`,
              maskImage: `url("${url}")`,
              WebkitMaskSize: '100% 100%',
              maskSize: '100% 100%',
              backgroundImage: 'linear-gradient(105deg, transparent 38%, rgba(255,246,214,0) 43%, rgba(255,246,214,0.95) 50%, rgba(255,246,214,0) 57%, transparent 62%)',
              backgroundSize: '320% 100%',
              backgroundRepeat: 'no-repeat',
            }}
          />
        ) : null}
      </div>
    </div>
  )
}

export interface FrameReach {
  /** Past each side, in card widths. */
  x: number
  /** Above the top / below the bottom, in card heights. */
  top: number
  bottom: number
}

/**
 * How far a card's award frame reaches past the card: the frame box is 6 % outside it, and the frame overflows that box
 * by its geometry (awardFrameGeometry.ts); with a streak, the fire past the frame's outline too (FLAME_REACH). No award frame: 0 (the status frames are drawn inside the card). The Lobby
 * gives each card this much room, so two frames never touch (RosterTab).
 */
export function frameReach(frame: AwardFrameId | null, streak = 0): FrameReach {
  if (!frame) return { x: 0, top: 0, bottom: 0 }
  const g = AWARD_FRAME_GEOMETRY[frame] ?? { left: 0, top: 0, width: 100, height: 100 }
  const o = g.outline ?? { x0: 1, y0: 1, x1: 99, y1: 99 }
  const out = (pct: number) => (Math.max(0, pct) / 100) * 1.12
  const art = {
    x: 0.06 + out(Math.max(-g.left, g.left + g.width - 100)),
    top: 0.06 + out(-g.top),
    bottom: 0.06 + out(g.top + g.height - 100),
  }
  if (streak < 1) return art
  // The streak fire licks the frame's outline (LobbyFlames): its reach past it, at the longest streak.
  const fire = {
    x: 0.06 + out(Math.max(-o.x0, o.x1 - 100)) + FLAME_REACH.x,
    top: 0.06 + out(-o.y0) + FLAME_REACH.top / 1.75,
    bottom: 0.06 + out(o.y1 - 100) + FLAME_REACH.bottom / 1.75,
  }
  return { x: Math.max(art.x, fire.x), top: Math.max(art.top, fire.top), bottom: Math.max(art.bottom, fire.bottom) }
}
