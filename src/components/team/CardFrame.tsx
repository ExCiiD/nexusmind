/**
 * The status frame of a Lobby player card (refonte v2 lot 9): one of Graphic Design's masks (src/assets/cards/frames),
 * on a layer filled with a theme token, so the frame follows the themes without a file per theme. Since 30/11
 * (« Cadres et flamme ») it shows only on a card without a weekly award; the award frames are AwardFrame's v1 art.
 */
import type { CSSProperties } from 'react'
import { FRAME_TOKEN, type CardFrameId } from '@/lib/cardFrameCore'
import { CARD_FRAME_URLS } from './cardBackgrounds'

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
