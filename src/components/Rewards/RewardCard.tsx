import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import { emblemAlpha, isSub, placeLabel, tierOf, verticalNameSize, type RewardCardData, type RewardTier } from '@/lib/rewardCard'
import { initialsOf } from '@/lib/tournamentView'
import { tournamentLogoOf } from '@/components/Tournaments/useTournaments'
import { mainColorOf } from '@/lib/logoColor'
import { CARD_PATTERN_URLS, DEFAULT_FRAME_URLS } from '@/components/team/cardBackgrounds'
import { BACKGROUND_ART_URLS, REWARD_FRAME_CUT_URLS, REWARD_FRAME_WIN_URLS, REWARD_FRAME_BACK_SHAPE_URLS, REWARD_FRAME_BACK_URLS, TRIM_ART_URLS } from '@/components/team/cardArt'

/**
 * The card is built like the Lobby's, in 3 separate layers (DECISIONS 04/12; docs/notes/PROMPTS_MIDJOURNEY_CARTES_RECOMPENSE.md
 * rév. 1, 4:7 images): 1. a background (a line pattern), 2. a liseré (the thin inner line), 3. a frame by place. The user's
 * Midjourney renders are white on pure black: drop each file in src/assets/rewards/ and import it in the lists below.
 *  - 'luminance': white lines on black — the black goes, the white takes the tournament's colour (the background, the liseré);
 *  - 'alpha': an image with transparency, tinted the same way (the Lobby's SVGs used until then);
 *  - the frame keeps its own colours (gold, silver, bronze, steel): its black goes with a screen blend.
 */
export interface LayerImage { url: string; mode: 'luminance' | 'alpha' }

/** The backgrounds (the user's renders, src/assets/cards/backgrounds); a tournament always gets the same one. */
const BACKGROUND_IMAGES: LayerImage[] = Object.values(BACKGROUND_ART_URLS).map((url) => ({ url, mode: 'luminance' }))
const LOBBY_BACKGROUNDS: LayerImage[] = (['topo', 'hextech', 'waves', 'circuit', 'constellation'] as const).map((id) => ({ url: CARD_PATTERN_URLS[id], mode: 'alpha' }))
/** The liseré of each place, among the user's (src/assets/cards/trims). */
const TRIM_BY_TIER: Record<RewardTier, string> = { gold: 'egyptien-1', silver: 'celeste-1', bronze: 'egyptien-2', plain: 'classique-1' }
const TRIM_IMAGES: Partial<Record<RewardTier, LayerImage>> = Object.fromEntries(Object.entries(TRIM_BY_TIER)
  .filter(([, id]) => TRIM_ART_URLS[id]).map(([tier, id]) => [tier, { url: TRIM_ART_URLS[id], mode: 'luminance' as const }]))
const LOBBY_TRIM: LayerImage = { url: DEFAULT_FRAME_URLS.asiatique, mode: 'alpha' }
/**
 * The layers of every reward card, recto and verso (the user's rule, 04/12), bottom to top:
 *  1. the background, over the whole card, cut to the frame's OUTER contour only (`shape`: reward-frames/cut);
 *  2. the liseré (verso), sized and placed from the frame's window, inside it;
 *  3. the frame of the place, whole and opaque, its central window transparent (`win`: reward-frames/win, cut by
 *     .harness/_frameshapes.mjs; no screen blend, the metal's hollows kept): it hides the background's edges;
 *  4. the logos, the texts (the rays and the glow sit with the background, seen through the window).
 * The verso (« les cadres affinés pour le dos ») wears the thin version of the same frame: its inside cut out at `hole`
 * (viewBox 100 × 175), the liseré along it, 1 % inside (the user, 04/12: it follows the frame's edges). The gold's own verso frame (the user's render, reward-frames/back) is
 * whole; its liseré and texts in `backInner`: the window measured on the render (x 16.5–82.8 %, y 21.8–160 of 175, the
 * corners' ornaments reaching y 28.8 at the top and 149.6 at the bottom); the liseré follows its posts and bars, 1 %
 * OUTSIDE the window (the user, 04/12: « suis vraiment les bords »), the frame drawn over it hiding its edge and corners.
 */
/*
 * One box for every reward card (the user's rule, 04/12): 4:7, the same width and height whatever the place, recto or
 * verso, everywhere. The frames are fitted to it (.harness/_framefit.mjs: each render cropped to its visible bounds and
 * stretched to 800 × 1400), so the frame's edges are the card's edges; the boxes below are in the fitted frames'
 * coordinates (the measures in the comments are on the renders before the fit).
 */
type Box = { x: number; y: number; w: number; h: number; r: number }
interface FrameArt { win: string; shape: string; hole: Box; back: { url: string; shape: string; inner: Box } | null }
const FRAME_ART: Record<RewardTier, { file: string; hole: Box; backInner?: Box }> = {
  // Graphic Design's gold (assets-lot26/cadres, 04/12): the window measured at x 28.2 w 42.6; its top and bottom in the glow.
  gold: { file: 'or', hole: { x: 26.1, y: 63, w: 46.8, h: 81.9, r: 4 }, backInner: { x: 15.8, y: 14.4, w: 69.6, h: 153.5, r: 0 } },
  // The silver's verso: its own window, the user's red trace (04/12): the inner scrolls gone, the outer band and the corner
  // gems kept (back/cut/argent, .harness/_backwindow.mjs). The window spans x 14.5–85.4 %, y 14.5–156.1 of 175 (pointed
  // around the top and bottom ornaments); the liseré 1 % outside it, the frame over it hiding its edge (like the gold).
  silver: { file: 'argent', hole: { x: 13.5, y: 12.3, w: 72.9, h: 148.9, r: 2 }, backInner: { x: 13.5, y: 12.75, w: 73, h: 145.1, r: 0 } },
  // The inner edge measured on the render (x 15.5 %, y 21–157.5 of 175): the whole metal band stays (the user, 04/12).
  bronze: { file: 'bronze', hole: { x: 11.5, y: 12.8, w: 76.9, h: 152, r: 3 } },
  plain: { file: 'acier', hole: { x: 6.9, y: 6.4, w: 86.5, h: 162, r: 1 } },
}
const FRAME_IMAGES: Partial<Record<RewardTier, FrameArt>> = Object.fromEntries(Object.entries(FRAME_ART)
  .filter(([, a]) => REWARD_FRAME_WIN_URLS[a.file] && REWARD_FRAME_CUT_URLS[a.file]).map(([tier, a]) => [tier, { win: REWARD_FRAME_WIN_URLS[a.file], shape: REWARD_FRAME_CUT_URLS[a.file], hole: a.hole, back: !a.backInner ? null
    : REWARD_FRAME_BACK_URLS[a.file] && REWARD_FRAME_BACK_SHAPE_URLS[a.file] ? { url: REWARD_FRAME_BACK_URLS[a.file], shape: REWARD_FRAME_BACK_SHAPE_URLS[a.file], inner: a.backInner }
    : { url: REWARD_FRAME_WIN_URLS[a.file], shape: REWARD_FRAME_CUT_URLS[a.file], inner: a.backInner } }]))
/** The 1st place's background: the rays, their centre on the logo (Chief 04/12). The renders' centre sits at ~52 %. */
/**
 * Where the rays layer sits so that its burst (~52 % of the render's height) falls at `at` % of the card: 116 % of the
 * card's height (the look the user validated), taller only when needed so that the card stays covered.
 */
const raysBox = (at: number) => {
  const height = Math.max(116, at / 0.52, (100 - at) / 0.48)
  return { at: Math.round(at * 10) / 10, top: at - 0.52 * height, height }
}
/** A frame's inside cut out, as a luminance mask (white = drawn), a data: URL (img-src data: in the CSP). */
const holeMask = (h: Box, only = false) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 175' preserveAspectRatio='none'><rect width='100' height='175' fill='${only ? 'black' : 'white'}'/><rect x='${h.x}' y='${h.y}' width='${h.w}' height='${h.h}' rx='${h.r}' fill='${only ? 'white' : 'black'}'/></svg>`)}")`
const boxStyle = (b: Box): CSSProperties => ({ left: `${b.x}%`, top: `${(b.y / 175) * 100}%`, width: `${b.w}%`, height: `${(b.h / 175) * 100}%` })
const maskStyle = (url: string): CSSProperties => ({ WebkitMaskImage: url, maskImage: url, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', maskMode: 'luminance', ['WebkitMaskSourceType' as string]: 'luminance' })

/** The gold recto's emblem, glow and rays' burst: the centre of the frame's window (63 + 81.9 / 2 of 175). */
const GOLD_LOGO_Y = 59.5
/** The emblem's size per place (cqw): the same share of the window as before the frames were fitted to the box. */
const EMBLEM_SIZE: Record<RewardTier, string> = { gold: 'h-[37cqw] w-[37cqw]', silver: 'h-[48cqw] w-[48cqw]', bronze: 'h-[52cqw] w-[52cqw]', plain: 'h-[48.5cqw] w-[48.5cqw]' }

const RAYS = Object.entries(BACKGROUND_ART_URLS).filter(([id]) => id.startsWith('rayons')).map(([, url]) => ({ url, mode: 'luminance' as const }))
/** A face's silhouette (its cut frame's alpha), for what is drawn over it (the hover sheen): null = the whole card. */
export const rewardSilhouette = (data: Pick<RewardCardData, 'placeFrom' | 'placeTo'>, face: 'front' | 'back' = 'front'): string | null => {
  const f = FRAME_IMAGES[tierOf(data.placeFrom, data.placeTo)]
  if (face === 'back' && f?.back) return f.back.shape
  return f?.shape ?? null
}
/** The liseré's box on a thin verso frame: its hole, 1 % inside (of the width, of the height). */
const insetBox = (b: Box): Box => ({ x: b.x + 1, y: b.y + 1.75, w: b.w - 2, h: b.h - 3.5, r: b.r })


/** A stable pick from a name (the same tournament, the same background). */
const pickOf = <X,>(list: X[], key: string): X => list[[...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % list.length]

/** A layer tinted with the tournament's colour: the image as a mask over the colour. */
function TintedLayer({ layer, color, opacity, size = '100% 100%' }: { layer: LayerImage; color: string; opacity: number; size?: string }) {
  const style: CSSProperties = {
    backgroundColor: color, opacity,
    WebkitMaskImage: `url("${layer.url}")`, maskImage: `url("${layer.url}")`,
    WebkitMaskSize: size, maskSize: size, WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat',
    WebkitMaskPosition: 'center', maskPosition: 'center',
    maskMode: layer.mode, ...(layer.mode === 'luminance' ? { WebkitMaskSourceType: 'luminance' } as CSSProperties : {}),
  }
  return <span aria-hidden className="pointer-events-none absolute inset-0" style={style} />
}

/** The metal of each place: the frame's lines, the place label, the medallion's ring. */
export const TIER_METAL: Record<RewardTier, { hi: string; lo: string; text: string }> = {
  gold: { hi: '#ffe39a', lo: '#b07a1e', text: '#f4cf6a' },
  silver: { hi: '#f4f6fb', lo: '#8e98a8', text: '#dfe5ee' },
  bronze: { hi: '#f2b98a', lo: '#8a4f25', text: '#e8a06a' },
  plain: { hi: '#8b8698', lo: '#4a4556', text: '#b9b3c6' },
}

/** Reduced motion: the system's setting or the app's « Mouvement réduit » (data-motion on the root). */
export function useReducedMotion(): boolean {
  const read = () => (typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    || (typeof document !== 'undefined' && document.documentElement.getAttribute('data-motion') === 'reduced')
  const [reduced, setReduced] = useState(read)
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(read())
    mq?.addEventListener?.('change', on)
    return () => mq?.removeEventListener?.('change', on)
  }, [])
  return reduced
}

/** The provisional frame of a place (until its image): a double line, corner ornaments, wings and a crest for the gold. */
function ProvisionalFrame({ tier, uid }: { tier: RewardTier; uid: string }) {
  const m = TIER_METAL[tier]
  const g = `rf-${uid}`
  return (
    <svg aria-hidden viewBox="0 0 200 300" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={m.hi} /><stop offset="0.5" stopColor={m.lo} /><stop offset="1" stopColor={m.hi} />
        </linearGradient>
      </defs>
      <rect x="3" y="3" width="194" height="294" rx="9" fill="none" stroke={`url(#${g})`} strokeWidth={tier === 'plain' ? 1.6 : 3} />
      <rect x="9" y="9" width="182" height="282" rx="6" fill="none" stroke={`url(#${g})`} strokeWidth="0.8" opacity="0.8" />
      {/* Corner ornaments. */}
      {[[9, 9, 1, 1], [191, 9, -1, 1], [9, 291, 1, -1], [191, 291, -1, -1]].map(([x, y, sx, sy], i) => (
        <path key={i} d={`M${x} ${y + sy * 18} L${x} ${y} L${x + sx * 18} ${y} M${x + sx * 4} ${y + sy * 10} L${x + sx * 4} ${y + sy * 4} L${x + sx * 10} ${y + sy * 4}`}
          fill="none" stroke={`url(#${g})`} strokeWidth={tier === 'plain' ? 1 : 1.8} />
      ))}
      {tier !== 'plain' && [[14, 14], [186, 14], [14, 286], [186, 286]].map(([x, y], i) => (
        <rect key={`s${i}`} x={x - 2.2} y={y - 2.2} width="4.4" height="4.4" transform={`rotate(45 ${x} ${y})`} fill={m.hi} />
      ))}
      {tier === 'gold' && (
        <>
          {/* Blade wings at the top corners and a crest. */}
          <path d="M18 34 C34 20 46 16 62 15 C48 22 40 28 34 38 C30 34 24 33 18 34 Z" fill={`url(#${g})`} opacity="0.9" />
          <path d="M182 34 C166 20 154 16 138 15 C152 22 160 28 166 38 C170 34 176 33 182 34 Z" fill={`url(#${g})`} opacity="0.9" />
          <path d="M88 3 L100 -6 L112 3 L106 10 L100 6 L94 10 Z" fill={`url(#${g})`} />
        </>
      )}
      {tier === 'silver' && (
        <>
          <path d="M18 30 C30 22 40 19 52 18 C42 24 36 28 32 34 Z" fill={`url(#${g})`} opacity="0.8" />
          <path d="M182 30 C170 22 160 19 148 18 C158 24 164 28 168 34 Z" fill={`url(#${g})`} opacity="0.8" />
        </>
      )}
      {/* The bottom flourish. */}
      <path d="M84 291 Q100 282 116 291" fill="none" stroke={`url(#${g})`} strokeWidth="1.2" />
    </svg>
  )
}

/** The default emblem (no logo): a hexagonal crest, a laurel and a star in the tournament's colour, its initials. */
export function DefaultEmblem({ name, color }: { name: string; color: string }) {
  return (
    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden>
      <polygon points="50,10 84,30 84,70 50,90 16,70 16,30" fill={`color-mix(in srgb, ${color} 22%, #120b19)`} stroke={color} strokeWidth="3" />
      {[-1, 1].map((s) => [0, 1, 2, 3].map((i) => {
        const a = Math.PI / 2 + s * (0.55 + i * 0.34)
        const x = 50 + Math.cos(a) * 30, y = 52 + Math.sin(a) * 30
        return <ellipse key={`${s}${i}`} cx={x} cy={y} rx="2.6" ry="5.4" fill={color} opacity="0.85" transform={`rotate(${(a * 180) / Math.PI + s * 90} ${x} ${y})`} />
      }))}
      <path d="M50 26 L54 37 L66 37 L56 44 L60 56 L50 49 L40 56 L44 44 L34 37 L46 37 Z" fill={color} />
      <text x="50" y="74" textAnchor="middle" fontSize="12" fontWeight="800" fill={color} fontFamily="var(--font-condensed, sans-serif)">{initialsOf(name)}</text>
    </svg>
  )
}

/** The vertical band where the back's texts sit (% of the card's height), between the liseré's ornaments. */
const BACK_ZONE: Record<RewardTier, { top: number; bottom: number }> = {
  // egyptien-1: the winged sun down to ~28 %, the lotus from ~74 % (Chief, 04/12).
  gold: { top: 29, bottom: 73 },
  silver: { top: 15, bottom: 88 },
  bronze: { top: 15, bottom: 88 },
  plain: { top: 13, bottom: 90 },
}

/** The tournament's emblem: its logo, else the default emblem with its initials. */
/**
 * The tournament logo's main colour (mainColorOf), read once per address: the logo drawn small on a canvas (crossOrigin
 * anonymous, the Supabase bucket allows it; a logo that does not load or cannot be read → null, the frame unchanged).
 */
const logoColors = new Map<string, Promise<string | null>>()
function readLogoColor(url: string): Promise<string | null> {
  let p = logoColors.get(url)
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        try {
          const c = document.createElement('canvas')
          c.width = 48; c.height = 48
          const ctx = c.getContext('2d', { willReadFrequently: true })
          if (!ctx) return resolve(null)
          ctx.drawImage(img, 0, 0, 48, 48)
          resolve(mainColorOf(ctx.getImageData(0, 0, 48, 48).data))
        } catch { resolve(null) }
      }
      img.onerror = () => resolve(null)
      img.src = url
    })
    logoColors.set(url, p)
  }
  return p
}
export function useLogoColor(url: string | null): string | null {
  const [color, setColor] = useState<string | null>(null)
  useEffect(() => {
    setColor(null)
    if (!url) return
    let live = true
    void readLogoColor(url).then((c) => { if (live) setColor(c) })
    return () => { live = false }
  }, [url])
  return color
}

/**
 * The frame in the logo's shade (the user, 04/12): over the frame, inside its own alpha, a 'color' blend (the metal's
 * light and relief kept, its hue and saturation the logo's). In an isolated group: it tints the frame only.
 */
function FrameTint({ src, color }: { src: string; color: string | null }) {
  if (!color) return null
  return <span aria-hidden data-frame-tint={color} className="pointer-events-none absolute inset-0 mix-blend-color"
    style={{ background: color, opacity: 0.62, WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' }} />
}

function Emblem({ data, group }: { data: RewardCardData; group?: Pick<Group, 'logoUrl'> | null }) {
  const logo = tournamentLogoOf(data.logoPath, group)
  const [broken, setBroken] = useState(false)
  return logo && !broken
    ? <img src={logo} alt="" crossOrigin="anonymous" onError={() => setBroken(true)} className="h-full w-full rounded-full object-contain" />
    : <DefaultEmblem name={data.tournamentName} color={data.color} />
}

/**
 * Lot 26 · a reward card, recto and verso (DECISIONS 04/12 « Récompenses = cartes collectibles »; Chief's board
 * v2/lot26-exemples-cartes-v3), built like the Lobby's cards in layers:
 *  - recto: the background (a line pattern in the tournament's colour), the frame of the place, the tournament's emblem
 *    glowing in the centre (fainter for a sub);
 *  - verso: the background, the liseré of the place (in the tournament's colour), then the place, the series, the
 *    tournament, its date and teams, the games played, the team's logo and name, « Ascend · Trophée » — all between the
 *    liseré's ornaments (BACK_ZONE).
 */
export function RewardCard({ data, group, className, uid, face = 'front', teamLogoUrl = null }: {
  data: RewardCardData
  group?: Pick<Group, 'logoUrl'> | null
  className?: string
  uid: string
  face?: 'front' | 'back'
  /** The team's logo on the verso (a team's room: the group's logo). */
  teamLogoUrl?: string | null
}) {
  const { t, i18n } = useTranslation()
  const tier = tierOf(data.placeFrom, data.placeTo)
  const metal = TIER_METAL[tier]
  const date = new Date(`${data.finishedOn}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  const frameImg = FRAME_IMAGES[tier]
  // The frame's shade: the tournament logo's main colour; no logo (or no clear colour) → the frame's own metal.
  const tint = useLogoColor(tournamentLogoOf(data.logoPath, group))
  const [teamLogoBroken, setTeamLogoBroken] = useState(false)
  const zone = BACK_ZONE[tier]
  const team = data.groupName
  const bg = BACKGROUND_IMAGES.length ? pickOf(BACKGROUND_IMAGES, data.tournamentName) : pickOf(LOBBY_BACKGROUNDS, data.tournamentName)
  const silhouette = face === 'back' && frameImg?.back ? frameImg.back.shape : frameImg?.shape ?? null
  const raysOnLogo = tier === 'gold' && RAYS.length > 0
  const innerStyle: CSSProperties = frameImg ? boxStyle(frameImg.back?.inner ?? insetBox(frameImg.hole)) : { inset: 0 }
  // Verso (Chief 04/12): the rays' burst exactly on the team logo's centre, measured in the card (offsets: no transform).
  const rootRef = useRef<HTMLDivElement>(null)
  const logoRef = useRef<HTMLSpanElement>(null)
  const [logoY, setLogoY] = useState<number | null>(null)
  useLayoutEffect(() => {
    const root = rootRef.current
    if (face !== 'back' || !raysOnLogo || !root) return
    const measure = () => {
      const logo = logoRef.current
      if (!logo || !root.offsetHeight) return setLogoY(null)
      let y = logo.offsetHeight / 2
      for (let el: HTMLElement | null = logo; el && el !== root; el = el.offsetParent as HTMLElement | null) y += el.offsetTop
      setLogoY((y / root.offsetHeight) * 100)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(root)
    return () => ro.disconnect()
  }, [face, raysOnLogo, team, data.tournamentName])
  const raysAt = raysOnLogo ? raysBox(face === 'back' && logoY !== null ? logoY : GOLD_LOGO_Y) : null
  return (
    <div ref={rootRef} className={cn('relative aspect-[4/7] w-full [container-type:inline-size]', className)} data-reward-tier={tier} data-face={face}>
      {/* 1. The background (both faces): the gradient, a line pattern in the tournament's colour, the glow, cut to the frame's
          silhouette (the frame is the card's edge; nothing shows around it). */}
      <span data-layer="background" aria-hidden className="absolute inset-0 overflow-hidden"
        style={silhouette ? { WebkitMaskImage: `url("${silhouette}")`, maskImage: `url("${silhouette}")`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' } : undefined}>
        <span className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% 46%, color-mix(in srgb, ${data.color} 20%, #241238) 0%, #1a0e29 55%, #100a17 100%)` }} />
        {raysAt ? (
          // The rays' burst (~52 % of the render) on the logo: the tournament's on the recto, the team's on the verso.
          <span data-rays-at={raysAt.at} className="absolute inset-x-0" style={{ top: `${raysAt.top}%`, height: `${raysAt.height}%` }}>
            <TintedLayer layer={pickOf(RAYS, data.tournamentName)} color={`color-mix(in srgb, ${data.color} 60%, white)`} opacity={face === 'back' ? 0.4 : 0.7} />
          </span>
        ) : (
          <TintedLayer layer={bg} color={`color-mix(in srgb, ${data.color} 70%, white)`} opacity={face === 'back' ? 0.35 : 0.55} size={BACKGROUND_IMAGES.length ? '100% 100%' : '135% auto'} />
        )}
        <span className={cn('absolute left-1/2 h-[80cqw] w-[80cqw] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[7cqw]', face === 'front' && tier === 'gold' ? 'top-[59.5%]' : 'top-[48%]')} style={{ background: data.color, opacity: face === 'back' ? 0.16 : tier === 'plain' ? 0.22 : 0.34 }} />
      </span>

      {face === 'front' ? (
        <>
          {/* 3. The frame of the place, whole and opaque (its window transparent). */}
          {frameImg ? (
            <span data-layer="frame" className="pointer-events-none absolute inset-0 isolate">
              <img src={frameImg.win} alt="" aria-hidden className="absolute inset-0 h-full w-full" />
              <FrameTint src={frameImg.win} color={tint} />
            </span>
          ) : <span data-layer="frame" className="contents"><ProvisionalFrame tier={tier} uid={uid} /></span>}
          {/* 4. The emblem, in the centre of the window. */}
          <div className={cn('absolute left-1/2 -translate-x-1/2 -translate-y-1/2', tier === 'gold' ? 'top-[59.5%]' : 'top-1/2', EMBLEM_SIZE[tier])} style={{ opacity: emblemAlpha(data) }}>
            <div className="h-full w-full rounded-full p-[2cqw] drop-shadow-[0_0_4cqw_var(--emblem-glow)]" style={{ ['--emblem-glow' as string]: data.color }}>
              <Emblem data={data} group={group} />
            </div>
          </div>
        </>
      ) : (
        <>
          {/* 2. The liseré of the place, in the tournament's colour, inside the frame's window. */}
          <div className="absolute" data-layer="trim" style={innerStyle}>
            <TintedLayer layer={TRIM_IMAGES[tier] ?? LOBBY_TRIM} color={`color-mix(in srgb, ${data.color} 35%, ${metal.hi})`} opacity={0.95} />
          </div>
          {/* 3. The frame over it, whole and opaque: the gold's own verso frame, the thin version of the others'. */}
          {frameImg?.back ? (
            <span data-layer="frame" data-back-frame className="pointer-events-none absolute inset-0 isolate">
              <img src={frameImg.back.url} alt="" aria-hidden className="absolute inset-0 h-full w-full" />
              <FrameTint src={frameImg.back.url} color={tint} />
            </span>
          ) : frameImg && (
            <span data-layer="frame" className="pointer-events-none absolute inset-0 isolate" style={maskStyle(holeMask(frameImg.hole))}>
              <img src={frameImg.win} alt="" aria-hidden className="absolute inset-0 h-full w-full" />
              <FrameTint src={frameImg.win} color={tint} />
            </span>
          )}
          {/* 4. The texts, in the liseré's box (its own width for the cqw), between its ornaments. */}
          <div className="absolute [container-type:inline-size]" data-back-inner style={innerStyle}>
          <div className="absolute inset-x-[12cqw] flex flex-col items-center justify-center text-center" data-back-zone
            style={{ top: `${zone.top}%`, bottom: `${100 - zone.bottom}%` }}>
            <p className="keep-caps font-condensed text-[12cqw] font-extrabold uppercase leading-none text-white" style={{ textShadow: '0 0.6cqw 0 rgba(0,0,0,0.6)' }}>{placeLabel(data, t)}</p>
            <p className="mt-[1.4cqw] keep-caps text-[3.2cqw] font-semibold uppercase tracking-[0.35em]" style={{ color: metal.text }}>{t(`tournament.kind.${data.kind}`)}</p>
            <span aria-hidden className="my-[3cqw] h-px w-[46cqw]" style={{ background: `color-mix(in srgb, ${metal.hi} 60%, transparent)` }} />
            <p className="keep-caps font-condensed font-extrabold uppercase leading-tight text-white" style={{ fontSize: `${Math.min(8.5, verticalNameSize(data.tournamentName))}cqw` }}>{data.tournamentName}</p>
            <p className="mt-[1.6cqw] text-[3.6cqw] text-white/75">{date}{data.teams ? ` · ${t('rewards.outOf', { count: data.teams })}` : ''}</p>
            {data.gamesTotal !== null && data.gamesPlayed !== null && (
              <p className="mt-[2.4cqw] text-[3.4cqw] text-white/60">{isSub(data) ? t('rewards.backGamesSub', { played: data.gamesPlayed, total: data.gamesTotal }) : t('rewards.backGames', { played: data.gamesPlayed, total: data.gamesTotal })}</p>
            )}
            {team && (
              <>
                <span ref={logoRef} className="mt-[4cqw] flex h-[15cqw] w-[15cqw] items-center justify-center overflow-hidden rounded-full border-[0.6cqw] bg-black/50" style={{ borderColor: metal.hi }}>
                  {teamLogoUrl && !teamLogoBroken
                    ? <img src={teamLogoUrl} alt="" onError={() => setTeamLogoBroken(true)} className="h-full w-full object-cover" />
                    : <span className="font-condensed text-[6cqw] font-extrabold text-white">{initialsOf(team)}</span>}
                </span>
                <p className="mt-[1.4cqw] keep-caps max-w-full truncate font-condensed text-[5cqw] font-extrabold uppercase text-white">{team}</p>
              </>
            )}
            <p className="mt-[1.8cqw] keep-caps text-[2.8cqw] uppercase tracking-[0.4em]" style={{ color: metal.text }}>{t('rewards.brand')}</p>
          </div>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * The card's hover (maquette: like the Lobby's TiltCard, ±9°): it tilts toward the pointer, a reflection slides and a
 * holographic sheen shows. Reduced motion (the system's or the app's): none of it.
 */
export function TiltReward({ children, onOpen, label, glow, mask = null, zoom = 1.02 }: { children: React.ReactNode; onOpen?: () => void; label: string; glow: string; /** The card's silhouette: the sheen stays inside it. */ mask?: string | null; /** The scale on hover (the Palmarès' small cards grow). */ zoom?: number }) {
  const reduced = useReducedMotion()
  const [p, setP] = useState<{ x: number; y: number } | null>(null)
  const move = (e: PointerEvent<HTMLElement>) => {
    if (reduced) return
    const r = e.currentTarget.getBoundingClientRect()
    setP({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height })
  }
  const style: CSSProperties = p && !reduced
    ? { transform: `perspective(900px) rotateX(${(0.5 - p.y) * 18}deg) rotateY(${(p.x - 0.5) * 18}deg) scale(${zoom})`, filter: `drop-shadow(0 0 14px color-mix(in srgb, ${glow} 55%, transparent))` }
    : {}
  return (
    <button type="button" onClick={onOpen} onPointerMove={move} onPointerLeave={() => setP(null)} aria-label={label} data-reward-card
      className="group relative block w-full rounded-[10px] transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link motion-reduce:transition-none"
      style={style}>
      {children}
      {p && !reduced && <Sheen x={p.x} y={p.y} mask={mask} />}
    </button>
  )
}

/** The reflection and the holographic sheen at the pointer. */
export function Sheen({ x, y, strength = 1, mask = null }: { x: number; y: number; strength?: number; mask?: string | null }) {
  const clip: CSSProperties | undefined = mask ? { WebkitMaskImage: `url("${mask}")`, maskImage: `url("${mask}")`, WebkitMaskSize: '100% 100%', maskSize: '100% 100%' } : undefined
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[10px]" style={clip}>
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[10px] mix-blend-color-dodge"
        style={{ opacity: 0.35 * strength, background: `linear-gradient(${105 + (x - 0.5) * 40}deg, rgba(255,90,200,0.0) ${x * 100 - 40}%, rgba(255,90,200,0.55) ${x * 100 - 20}%, rgba(90,220,255,0.55) ${x * 100}%, rgba(255,240,120,0.5) ${x * 100 + 20}%, rgba(255,255,255,0) ${x * 100 + 40}%)` }} />
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[10px]"
        style={{ opacity: 0.5 * strength, background: `radial-gradient(circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,0.35), transparent 45%)` }} />
    </span>
  )
}

/** Keyboard tilt of the enlarged card: arrows tilt by steps, 0 resets. */
export function keyTilt(e: KeyboardEvent, cur: { x: number; y: number }): { x: number; y: number } | null {
  const step = 0.08
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  if (e.key === 'ArrowLeft') return { ...cur, x: clamp(cur.x - step) }
  if (e.key === 'ArrowRight') return { ...cur, x: clamp(cur.x + step) }
  if (e.key === 'ArrowUp') return { ...cur, y: clamp(cur.y - step) }
  if (e.key === 'ArrowDown') return { ...cur, y: clamp(cur.y + step) }
  if (e.key === '0') return { x: 0.5, y: 0.5 }
  return null
}
