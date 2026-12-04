/**
 * The status frame of a Lobby player card (refonte v2 lot 9): one of Graphic Design's masks (src/assets/cards/frames),
 * on a layer filled with a theme token, so the frame follows the themes without a file per theme. Since 30/11
 * (« Cadres et flamme ») it shows only on a card without a weekly award; the award frames are AwardFrame's v1 art.
 */
import type { CSSProperties } from 'react'
import { FRAME_TOKEN, type CardFrameId } from '@/lib/cardFrameCore'
import type { DefaultFrameId } from '@/lib/cardLookCore'
import { CARD_FRAME_URLS, DEFAULT_FRAME_URLS } from './cardBackgrounds'
import { TRIM_ART_URLS } from './cardArt'
import type { CardTrimId } from '@/lib/cardLookCore'

/** The new liserés' colour: the light gold of the classic ones (their #E4C285 lines). */
const TRIM_INK = '#F1DDB0'

const mask = (url: string): CSSProperties => ({
  WebkitMaskImage: `url("${url}")`,
  maskImage: `url("${url}")`,
  WebkitMaskSize: '100% 100%',
  maskSize: '100% 100%',
  WebkitMaskRepeat: 'no-repeat',
  maskRepeat: 'no-repeat',
})

export function CardFrame({ frame }: { frame: CardFrameId }) {
  const url = CARD_FRAME_URLS[frame]
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0" data-frame={frame}>
      <div className="absolute inset-0" style={{ ...mask(url), backgroundColor: `var(${FRAME_TOKEN[frame]})` }} />
    </div>
  )
}

/**
 * Lot 18 (02/12): the default frame of a card without an award frame: thin liserés inside the card (Graphic's SVGs,
 * viewBox 100 x 175 stretched to the card). Never changes the card's size or the art; it reads below the award frames
 * (it is only drawn when there is none) and under the vertical name and the role.
 */
export function DefaultFrame({ frame, trim = null }: { frame: DefaultFrameId; /** DECISIONS 04/12: one of the user's liserés (white on black: the black goes). */ trim?: CardTrimId | null }) {
  if (trim && TRIM_ART_URLS[trim]) {
    // The render as a luminance mask over a light gold: its black is transparent on any layer (a blend would not work
    // inside the award frame's own stacking context), its white lines take the liserés' colour.
    const url = `url("${TRIM_ART_URLS[trim]}")`
    return (
      <span aria-hidden data-trim={trim} className="pointer-events-none absolute inset-0 select-none"
        style={{ backgroundColor: TRIM_INK, WebkitMaskImage: url, maskImage: url, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', maskMode: 'luminance', ['WebkitMaskSourceType' as string]: 'luminance' }} />
    )
  }
  return <img aria-hidden alt="" draggable={false} src={DEFAULT_FRAME_URLS[frame]} data-default-frame={frame} className="pointer-events-none absolute inset-0 h-full w-full select-none" />
}
