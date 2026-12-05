/**
 * The card line patterns as files, and the look the user picked for the
 * player cards (kept on this device, shared live by every card on screen).
 */
import { createContext, useContext, useEffect, useState } from 'react'
import { DEFAULT_CARD_LOOK, sanitizeCardLook, type CardBackgroundId, type CardLook, type DefaultFrameId } from '@/lib/cardLookCore'
import { sanitizeFrameChoice, type CardFrameId } from '@/lib/cardFrameCore'
import frameStarter from '@/assets/cards/frames/starter.svg'
import frameSub from '@/assets/cards/frames/sub.svg'
import frameTrial from '@/assets/cards/frames/trial.svg'
import frameNew from '@/assets/cards/frames/new.svg'
import frameCaptain from '@/assets/cards/frames/captain.svg'
import frameReviewStreak from '@/assets/cards/frames/review-streak.svg'
import topo from '@/assets/cards/topo.svg'
import hextech from '@/assets/cards/hextech.svg'
import ripples from '@/assets/cards/ripples.svg'
import currents from '@/assets/cards/currents.svg'
import shards from '@/assets/cards/shards.svg'
import constellation from '@/assets/cards/constellation.svg'
import circuit from '@/assets/cards/circuit.svg'
import river from '@/assets/cards/river.svg'
import junglePaths from '@/assets/cards/jungle-paths.svg'
import pit from '@/assets/cards/pit.svg'
import laneTop from '@/assets/cards/lane-top.svg'
import laneMid from '@/assets/cards/lane-mid.svg'
import laneBot from '@/assets/cards/lane-bot.svg'
import contours from '@/assets/cards/contours.svg'
import strata from '@/assets/cards/strata.svg'
import grid from '@/assets/cards/grid.svg'
import fault from '@/assets/cards/fault.svg'
import waves from '@/assets/cards/waves.svg'
import towers from '@/assets/cards/towers.svg'
import defaultAncien from '@/assets/cards/default-frames/ancien.svg'
import defaultAsiatique from '@/assets/cards/default-frames/asiatique.svg'
import defaultHextech from '@/assets/cards/default-frames/hextech.svg'
export { default as scratchesUrl } from '@/assets/cards/scratches.svg'

export const CARD_PATTERN_URLS: Record<CardBackgroundId, string> = {
  topo, hextech, ripples, currents, shards, constellation, circuit,
  river, 'jungle-paths': junglePaths, pit, 'lane-top': laneTop, 'lane-mid': laneMid, 'lane-bot': laneBot, contours, strata, grid, fault, waves, towers,
}

/** Lot 18: the default frames (viewBox 100 x 175 = the card, stretched to it). */
export const DEFAULT_FRAME_URLS: Record<DefaultFrameId, string> = { ancien: defaultAncien, asiatique: defaultAsiatique, hextech: defaultHextech }

const KEY = 'ascend_card_look'
const EVENT = 'ascend-card-look'

export function loadCardLook(): CardLook {
  try {
    return sanitizeCardLook(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return DEFAULT_CARD_LOOK
  }
}

export function saveCardLook(look: CardLook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(look))
  } catch {
    /* private mode: the look lasts until the app closes */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: look }))
}

/**
 * 05/12: a card drawn with someone else's look (the weekly award card of a teammate, for the Discord bot): the cards
 * inside this provider read it instead of this PC's own look.
 */
export const CardLookOverrideContext = createContext<CardLook | null>(null)

/** The player cards' look; every card follows a change at once. */
export function useCardLook(): [CardLook, (patch: Partial<CardLook>) => void] {
  const override = useContext(CardLookOverrideContext)
  const [stored, setLook] = useState<CardLook>(loadCardLook)
  const look = override ?? stored
  useEffect(() => {
    const on = (e: Event) => setLook(sanitizeCardLook((e as CustomEvent).detail))
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  const update = (patch: Partial<CardLook>) => saveCardLook(sanitizeCardLook({ ...loadCardLook(), ...patch }))
  return [look, update]
}

/** Lot 9 (30/11): the frame masks (white = drawn), filled with a theme token on the card (cardFrameCore.FRAME_TOKEN). */
export const CARD_FRAME_URLS: Record<CardFrameId, string> = {
  starter: frameStarter, sub: frameSub, trial: frameTrial, new: frameNew, captain: frameCaptain, 'review-streak': frameReviewStreak,
}

const FRAME_KEY = 'ascend_card_frame'
const FRAME_EVENT = 'ascend-card-frame'

function loadFrameChoice(): CardFrameId | null {
  try {
    return sanitizeFrameChoice(localStorage.getItem(FRAME_KEY))
  } catch {
    return null
  }
}

/**
 * The frame I picked for my own card among the ones I hold (null: the highest one). Kept on this device for now: the
 * other members see my default frame until the choice is shared through the cloud looks.
 */
export function useCardFrameChoice(): [CardFrameId | null, (id: CardFrameId | null) => void] {
  const [choice, setChoice] = useState<CardFrameId | null>(loadFrameChoice)
  useEffect(() => {
    const on = (e: Event) => setChoice(sanitizeFrameChoice((e as CustomEvent).detail))
    window.addEventListener(FRAME_EVENT, on)
    return () => window.removeEventListener(FRAME_EVENT, on)
  }, [])
  const update = (id: CardFrameId | null) => {
    try {
      if (id) localStorage.setItem(FRAME_KEY, id)
      else localStorage.removeItem(FRAME_KEY)
    } catch {
      /* private mode: the choice lasts until the app closes */
    }
    window.dispatchEvent(new CustomEvent(FRAME_EVENT, { detail: id }))
  }
  return [choice, update]
}
