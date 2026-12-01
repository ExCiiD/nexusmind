/**
 * The award frame of a Lobby player card (DECISIONS 30/11 « Cadres et flamme », Lot 14 rev 3): the painted art, gold-topaz MVP
 * frame with a light band sweeping it, silver-sapphire Grinder frame, the Addicted frame (red gems are its mark) and one special
 * frame per combination (cardAwardCore.awardFrameOf: never two frames stacked). Every frame is drawn in the same box, the card
 * + 10 % on every side, the art stretched to fill it.
 *
 * New art: docs/design/refonte-ui/cadres-v3/<name>.webp goes to src/assets/frames/<name>.webp; nothing else to set.
 */
import mvpFrame from '@/assets/frames/mvp.webp'
import grinderFrame from '@/assets/frames/grinder.webp'
import addictedFrame from '@/assets/frames/addicted.webp'
import mvpGrinderFrame from '@/assets/frames/mvp-grinder.webp'
import mvpAddictedFrame from '@/assets/frames/mvp-addicted.webp'
import grinderAddictedFrame from '@/assets/frames/grinder-addicted.webp'
import tripleFrame from '@/assets/frames/triple.webp'
import type { AwardFrameId } from '@/lib/cardAwardCore'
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
/**
 * Lot 14 rev 3 (02/12): every award frame is drawn in the SAME box, the card plus 10 % a side; the art is stretched to fill
 * it (under 7 % distortion between formats), so no frame overflows by its own amount any more (the triple used to reach 14
 * to 20 %). The card keeps a 16 px safe area so crowns and wings never hide the name or the figures.
 */
export const FRAME_BOX = 0.1

export function AwardFrame({ frame, streak = 0 }: { frame: AwardFrameId; streak?: number }) {
  const url = AWARD_FRAME_URLS[frame]
  return (
    <div aria-hidden data-award-frame={frame} data-flame-streak={streak >= 1 ? streak : undefined} className="pointer-events-none absolute inset-[-10%]">
      <div className="absolute inset-0">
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
 * How far a card's award frame reaches past the card: the frame box, 10 % outside it, the same for every frame; with a streak,
 * the fire past the frame's outline too (FLAME_REACH). No award frame: 0 (the status frames are drawn inside the card). The Lobby
 * gives each card this much room, so two frames never touch (RosterTab).
 */
export function frameReach(frame: AwardFrameId | null, streak = 0): FrameReach {
  if (!frame) return { x: 0, top: 0, bottom: 0 }
  if (streak < 1) return { x: FRAME_BOX, top: FRAME_BOX, bottom: FRAME_BOX }
  // The streak fire licks the frame's outline (LobbyFlames): its reach past it, at the longest streak.
  return { x: FRAME_BOX + FLAME_REACH.x, top: FRAME_BOX + FLAME_REACH.top / 1.75, bottom: FRAME_BOX + FLAME_REACH.bottom / 1.75 }
}
