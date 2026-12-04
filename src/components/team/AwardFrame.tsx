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
import type { CSSProperties } from 'react'
import type { AwardFrameId } from '@/lib/cardAwardCore'

export const AWARD_FRAME_URLS: Record<AwardFrameId, string> = {
  mvp: mvpFrame,
  grinder: grinderFrame,
  addicted: addictedFrame,
  'mvp-grinder': mvpGrinderFrame,
  'mvp-addicted': mvpAddictedFrame,
  'grinder-addicted': grinderAddictedFrame,
  triple: tripleFrame,
}

/**
 * Lot 15 corr. 8 (02/12): the HD frames (1080 x 1890 in docs/design/refonte-ui/cadres-v3/hd, 720 x 1260 here) are drawn as a
 * 9-slice around their measured opening (FRAME_OPENINGS, from scripts/dev/process-hd-frames.mjs, fractions of the frame box):
 * corners and edges at 70 % of their thickness, edges stretched along their length only. Since 02/12 the OUTER edge of the frame is the
 * card's edge (every card has the same outer size, framed or not); crowns and wings overflow above, into the band every slot
 * reserves; the art shrinks to the opening (frameArtInset). Everything is in cqw (the card is a container; its height is 1.75
 * times its width), so the frame follows the card at any size.
 */
export const FRAME_BOX = 0.1
/** The box above the card for crowns and wings, in card widths (the prototype's 90 px at 300). */
export const CROWN_BAND = 0.3
// 0.7 x 0.45: the user found the frames too thick and the cards too small (02/12): the art now fills the WHOLE card, under the frame.
const THICKNESS = 0.43
const SRC_W = 720
const SRC_H = 1260
// The frame box in cqw: 120 wide, 210 tall; the card sits at (10, 17.5), 100 x 175.
const FRAME_OPENINGS: Record<AwardFrameId, { l: number; t: number; r: number; b: number }> = { mvp: { l: 0.15, t: 0.1619, r: 0.1417, b: 0.1619 }, grinder: { l: 0.2167, t: 0.1571, r: 0.2167, b: 0.1667 }, addicted: { l: 0.1583, t: 0.1286, r: 0.175, b: 0.1905 }, 'mvp-grinder': { l: 0.1667, t: 0.2762, r: 0.1667, b: 0.219 }, 'mvp-addicted': { l: 0.15, t: 0.1619, r: 0.1417, b: 0.1619 }, 'grinder-addicted': { l: 0.2167, t: 0.1571, r: 0.2167, b: 0.1667 }, triple: { l: 0.1917, t: 0.3143, r: 0.1917, b: 0.219 } }

function slice9(frame: AwardFrameId) {
  const o = FRAME_OPENINGS[frame]
  // Border thickness in cqw: the opening's own margin x 0.7 (Lot 15 corr. 8).
  const own = { l: o.l * 120, r: o.r * 120, t: o.t * 210, b: o.b * 210 }
  const dst = { l: own.l * THICKNESS, r: own.r * THICKNESS, t: own.t * THICKNESS, b: own.b * THICKNESS }
  // The top border is as thick as the sides inside the card; what is thicker (crown, wings) overflows ABOVE the card.
  const over = Math.max(0, dst.t - dst.l)
  return {
    dst,
    over,
    src: { l: Math.round(o.l * SRC_W), r: Math.round(o.r * SRC_W), t: Math.round(o.t * SRC_H), b: Math.round(o.b * SRC_H) },
  }
}

/**
 * Lot 17 follow-up (02/12): the frame's OUTER edge is the card's edge, so a framed card is exactly as big as a bare one. The art
 * (and the name, the badges) shrink to the frame's opening: this is its inset from the card, in cqw (card = 100 wide, 175 tall).
 */
export function frameArtInset(frame: AwardFrameId): { l: number; r: number; t: number; b: number } {
  const { dst } = slice9(frame)
  return { l: dst.l, r: dst.r, t: dst.l, b: dst.b }
}

/**
 * The fire's outline of a framed card, in % of the frame box (LobbyFlames): the CARD's box, whatever the frame (the user,
 * 04/12: the aura always hugs the card's edges; a crown or wings rising above the card used to lift it off the card). The
 * frame, crown and wings included, paints over the fire.
 */
export function frameOutline(frame: AwardFrameId): { x0: number; y0: number; x1: number; y1: number } {
  void frame
  return { x0: (10 / 120) * 100, x1: (110 / 120) * 100, y0: (17.5 / 210) * 100, y1: ((17.5 + 175) / 210) * 100 }
}

/**
 * Lot 22 (03/12): the same 9-slice for a card of any height (the LFT poster's lobby seats): the frame art's slices,
 * the border widths in card widths (1 = the card's width) and how far the crown rises above the card.
 */
export function awardFrameSlices(frame: AwardFrameId): { url: string; slice: string; widths: { t: number; r: number; b: number; l: number }; over: number } {
  const { dst, src, over } = slice9(frame)
  return { url: AWARD_FRAME_URLS[frame], slice: [src.t, src.r, src.b, src.l].join(' '), widths: { t: dst.t / 100, r: dst.r / 100, b: dst.b / 100, l: dst.l / 100 }, over: over / 100 }
}

/** The frames' outer silhouettes (.harness/_awardsilhouettes.mjs): outside transparent, everything inside opaque. */
const SILHOUETTE_URLS = Object.fromEntries(Object.entries(import.meta.glob('../../assets/frames/silhouette/*.webp', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.webp$/, ''), url])) as Partial<Record<AwardFrameId, string>>

/**
 * The card's front face cut to its frame's outer silhouette (the user, 04/12: « LE CADRE DOIT ÊTRE LA BORDURE DE LA
 * CARTE »): some frames' rails curve inward (the triple: 40 px of 720 at mid-height), and the card's body showed beside
 * them. The same 9-slice as the frame, as a mask (its centre filled), raised by the crown's overflow like the frame.
 */
export function frameFaceMask(frame: AwardFrameId): CSSProperties | undefined {
  const url = SILHOUETTE_URLS[frame]
  if (!url) return undefined
  const { dst, src, over } = slice9(frame)
  const v = `url("${url}") ${src.t} ${src.r} ${src.b} ${src.l} fill / ${dst.t}cqw ${dst.r}cqw ${dst.b}cqw ${dst.l}cqw / ${over}cqw 0 0 0 stretch`
  return { WebkitMaskBoxImage: v, maskBorder: v } as CSSProperties
}

export function AwardFrame({ frame, streak = 0 }: { frame: AwardFrameId; streak?: number }) {
  const url = AWARD_FRAME_URLS[frame]
  const { dst, src, over } = slice9(frame)
  const o = frameOutline(frame)
  // The 9-slice box, relative to the frame box (which starts 10 / 17.5 cqw before the card): outer edge = the card's edge.
  const left = 10
  const top = 17.5 - over
  const box: CSSProperties = {
    position: 'absolute',
    boxSizing: 'border-box',
    left: `${left}cqw`,
    top: `${top}cqw`,
    width: '100cqw',
    height: `${175 + over}cqw`,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderWidth: `${dst.t}cqw ${dst.r}cqw ${dst.b}cqw ${dst.l}cqw`,
    borderImageSource: `url("${url}")`,
    borderImageSlice: `${src.t} ${src.r} ${src.b} ${src.l}`,
    borderImageRepeat: 'stretch',
  }
  return (
    <div aria-hidden data-award-frame={frame} data-flame-streak={streak >= 1 ? streak : undefined} data-outline={`${o.x0},${o.y0},${o.x1},${o.y1}`} className="pointer-events-none absolute inset-[-10%]">
      {/* Its shadow only without the fire: on a burning card it would lay a dark band over the aura (the user, 04/12). */}
      <div className={streak >= 1 ? "absolute inset-0" : "absolute inset-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]"}>
        <div style={box} className="select-none" />
        {/* The MVP's sweeping light, on every frame that includes the MVP, masked by the same 9-slice. */}
        {frame.startsWith('mvp') || frame === 'triple' ? (
          <div
            className="card-motion animate-[card-sheen_4.8s_ease-in-out_infinite] mix-blend-plus-lighter"
            style={{
              ...box,
              borderImageSource: undefined,
              borderImageSlice: undefined,
              borderImageRepeat: undefined,
              WebkitMaskBoxImage: `url("${url}") ${src.t} ${src.r} ${src.b} ${src.l} / ${dst.t}cqw ${dst.r}cqw ${dst.b}cqw ${dst.l}cqw stretch`,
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

/** What every Lobby slot reserves around its card, framed or not (so all slots are identical): the frame box on the sides and below, the crown band above (in card heights on top and below). */
export const SLOT_RESERVE: { x: number; top: number; bottom: number } = { x: 0.03, top: CROWN_BAND / 1.75, bottom: 0.03 }

export interface FrameReach {
  /** Past each side, in card widths. */
  x: number
  /** Above the top / below the bottom, in card heights. */
  top: number
  bottom: number
}

/**
 * How far a card's award frame reaches past the card: the frame box, 10 % outside it, the same for every frame; with a streak,
 * the fire past the frame's outline too (FLAME_REACH). A card without a frame reserves the same (SLOT_RESERVE): the Lobby takes
 * the largest reach of its cards for EVERY slot, so all slots are identical and the gaps equal (RosterTab).
 */
export function frameReach(frame: AwardFrameId | null, streak = 0): FrameReach {
  // The same for every card, framed or not, burning or not: a streak's fire may overflow into the gap, behind the frames.
  void frame; void streak
  return { ...SLOT_RESERVE }
}
