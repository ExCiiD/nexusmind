/**
 * Lot 26 · the trophy room (DECISIONS 04/12 « Salle des trophées : vues retenues »; maquettes v2/53-salle-1*, -4-frise):
 *  - Carrousel (default): the 5 best results, n°1 in the centre, n°2 and n°3 at 70 %, n°4 and n°5 at 50 %, higher and
 *    behind; arrows, dots, ← →, drag; the centre card tilts and turns over (« Retourner » or Space); every reward listed
 *    on the right (a rail of thumbnails when narrow).
 *  - Frise: the months of a year, then a column a season, its best card large and the others as thumbnails.
 * The filters (place, series, team) apply to both. Reduced motion: no sliding, no turning over, no tilt.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Group } from '@/lib/collab'
import {
  carouselOffset, carouselStep, filterCards, placeLabel, seasonsOf, sortCards, tierOf, yearsOf,
  type KindFilter, type RewardCardData, type RewardFilter,
} from '@/lib/rewardCard'
import { RewardCard, Sheen, TIER_METAL, rewardSilhouette, useReducedMotion } from './RewardCard'
import { RewardInspect, Segmented } from './RewardGallery'
import { isLightTheme } from '@/lib/backgroundCatalog'

/**
 * Audit v2 (10/12): a place label's color on the page (not on the card art). Dark palettes: the metal's light tone, as
 * before. A light palette (Latte): the metal's deep tone mixed with the palette's ink, so « 2e place » stays readable.
 */
const placeInk = (from: number, to?: number): string => {
  const metal = TIER_METAL[tierOf(from, to)]
  return isLightTheme() ? `color-mix(in srgb, ${metal.lo} 70%, var(--text-hi))` : metal.text
}

type View = 'carousel' | 'timeline'

/** An element's inner size, kept current (the layouts below are computed from it). */
function useBox<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, box] as const
}

const uidOf = (prefix: string, c: RewardCardData) => `${prefix}${c.key.replace(/[^a-z0-9]/gi, '')}`
const shortDate = (c: RewardCardData, lang: string, month: 'short' | 'long' = 'short') =>
  new Date(`${c.finishedOn}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month, year: 'numeric' })

export function TrophyHall({ cards, group, teams, extra, empty }: {
  cards: RewardCardData[]
  group?: Pick<Group, 'logoUrl'> | null
  /** A player's room: the team filter. */
  teams?: string[]
  /** Right of the filters (totals). */
  extra?: React.ReactNode
  empty: string
}) {
  const { t } = useTranslation()
  const [view, setView] = useState<View>('carousel')
  const [f, setF] = useState<RewardFilter>('all')
  const [k, setK] = useState<KindFilter>('all')
  const [team, setTeam] = useState<string | null>(null)
  const [open, setOpen] = useState<RewardCardData | null>(null)
  const shown = useMemo(() => sortCards(filterCards(cards, f, k, team)), [cards, f, k, team])
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="trophy-hall" data-view={view}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={view} onChange={setView} label={t('rewards.view.label')} options={(['carousel', 'timeline'] as const).map((id) => ({ id, label: t(`rewards.view.${id}`) }))} />
        <Segmented value={f} onChange={setF} label={t('rewards.filter.place')} options={(['all', 'first', 'podium', 'tops'] as const).map((id) => ({ id, label: t(`rewards.filter.${id}`) }))} />
        <Segmented value={k} onChange={setK} label={t('rewards.filter.kind')} options={(['all', 'regular', 'oneshot'] as const).map((id) => ({ id, label: id === 'all' ? t('rewards.filter.bothKinds') : t(`tournament.kind.${id}`) }))} />
        {teams && teams.length > 1 && (
          <Segmented value={team ?? ''} onChange={(v) => setTeam(v || null)} label={t('rewards.filter.team')}
            options={[{ id: '', label: t('rewards.filter.allTeams') }, ...teams.map((x) => ({ id: x, label: x }))]} />
        )}
        <div className="ml-auto flex items-center gap-3">{extra}</div>
      </div>
      {shown.length === 0 ? <p className="text-sm text-ink-low">{empty}</p>
        : view === 'carousel'
          ? <Carousel key={`${f}${k}${team}`} cards={shown} group={group} onOpen={setOpen} />
          : <Timeline cards={shown} group={group} onOpen={setOpen} />}
      <p className="text-[11px] text-ink-low">{t('rewards.declared')}</p>
      <RewardInspect data={open} group={group} onClose={() => setOpen(null)} teamLogoUrl={group?.logoUrl ?? null} />
    </div>
  )
}

/* ------------------------------------------------------------------ Carrousel */

const SLOT = {
  0: { s: 1, ry: 0, dim: 1, z: 5 },
  1: { s: 0.7, ry: 24, dim: 0.78, z: 4 },
  2: { s: 0.5, ry: 34, dim: 0.62, z: 3 },
} as const

function Carousel({ cards, group, onOpen }: { cards: RewardCardData[]; group?: Pick<Group, 'logoUrl'> | null; onOpen: (c: RewardCardData) => void }) {
  const { t, i18n } = useTranslation()
  const reduced = useReducedMotion()
  const top = cards.slice(0, 5)
  const n = top.length
  const [center, setCenter] = useState(0)
  const [face, setFace] = useState<'front' | 'back'>('front')
  const [p, setP] = useState<{ x: number; y: number } | null>(null)
  const [rootRef, root] = useBox<HTMLDivElement>()
  const [stageRef, stage] = useBox<HTMLDivElement>()
  const narrow = root.w > 0 && root.w < 900
  const go = (c: number) => { setCenter(c); setFace('front'); setP(null) }
  const step = (dir: -1 | 1) => go(carouselStep(center, dir, n))

  // ← → and Space, while no window is open over the room and no field has the focus.
  const keys = useRef({ step, flip: () => setFace((x) => (x === 'front' ? 'back' : 'front')) })
  keys.current = { step, flip: () => setFace((x) => (x === 'front' ? 'back' : 'front')) }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (document.querySelector('[role="dialog"]') || el?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); keys.current.step(e.key === 'ArrowLeft' ? -1 : 1) }
      else if (e.key === ' ' && !el?.closest('button, a, [role="radio"]')) { e.preventDefault(); keys.current.flip() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [])

  // Drag: a swipe of 40 px or more brings the neighbour on that side.
  const drag = useRef<{ x: number; moved: boolean } | null>(null)
  const onDown = (e: ReactPointerEvent) => { drag.current = { x: e.clientX, moved: false } }
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) >= 40) { d.moved = true; step(dx > 0 ? -1 : 1) }
    setTimeout(() => { drag.current = null }, 0)
  }
  const dragged = () => !!drag.current?.moved

  // The layout (maquette 53-salle-1): the centre card as tall as the stage allows, captions under the cards.
  const CAP = 66
  let hc = Math.max(0, Math.floor((stage.h - CAP - 6) / 1.1))
  let wc = Math.floor((hc * 4) / 7)
  wc = Math.min(wc, Math.floor(stage.w / 2.75))
  hc = Math.round((wc * 7) / 4)
  const cx = stage.w / 2
  const w2 = wc * SLOT[1].s, w4 = wc * SLOT[2].s
  const d2 = wc / 2 + 14 + (w2 * 0.9) / 2
  const d4 = Math.min(d2 + (w2 * 0.9) / 2 + 10 + (w4 * 0.8) / 2, stage.w / 2 - w4 / 2 - 4)
  const topOf = (a: number) => Math.round([0.1, 0.05, 0][a] * hc)
  const dxOf = (o: number) => Math.sign(o) * (Math.abs(o) === 1 ? d2 : Math.abs(o) === 2 ? d4 : 0)
  const capY = topOf(0) + hc + 10
  // Captions never overlap (v2.0 audit, 1024): the centre's is as wide as the space between the near captions; when that
  // is under 200 px the near captions give way, and the far ones show only when they clear the near ones.
  const capLayout = (() => {
    const wNear = Math.min(180, w2 + 40), wFar = Math.min(180, w4 + 30)
    const between = 2 * (d2 - wNear / 2) - 12
    const near = between >= 200
    const far = near && d4 - wFar / 2 >= d2 + wNear / 2 + 8
    return { near, far, centre: Math.max(160, Math.min(360, near ? between : stage.w - 16)) }
  })()
  const transition = reduced ? undefined : 'transform 520ms cubic-bezier(.2,.7,.2,1), filter 520ms ease'
  const c0 = top[center]
  const tilt = p && !reduced ? `perspective(1100px) rotateX(${(0.5 - p.y) * 18}deg) rotateY(${(p.x - 0.5) * 18}deg)` : ''

  return (
    <div ref={rootRef} className="flex min-h-0 flex-1 gap-4" data-testid="trophy-carousel">
      <div className="flex min-w-0 flex-1 flex-col">
        <div ref={stageRef} className="relative min-h-0 flex-1 touch-pan-y select-none overflow-hidden" role="group"
          aria-roledescription={t('rewards.carousel.role')} aria-label={t('rewards.carousel.label')}
          onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => { drag.current = null }}>
          {wc > 0 && top.map((c, rank) => {
            const o = carouselOffset(rank, center, n)
            const a = Math.min(2, Math.abs(o)) as 0 | 1 | 2
            const slot = SLOT[a]
            const isCenter = o === 0
            const style: CSSProperties = {
              width: wc, left: cx - wc / 2, top: 0, zIndex: slot.z, transformOrigin: 'top center', transition,
              transform: `translate3d(${dxOf(o)}px, ${topOf(a)}px, 0) perspective(900px) rotateY(${-Math.sign(o) * slot.ry}deg) scale(${slot.s})`,
              filter: isCenter ? undefined : `brightness(${slot.dim}) saturate(${0.7 + slot.dim * 0.3})`,
            }
            const reflH = isCenter ? 0 : Math.max(0, (capY - (topOf(a) + hc * slot.s) - 4) / slot.s)
            return (
              <div key={c.key} className="absolute" style={style} data-carousel-slot={o}>
                {isCenter ? (
                  <button type="button" data-reward-card aria-pressed={face === 'back'}
                    aria-label={`${t('rewards.carousel.rank', { n: rank + 1 })} · ${placeLabel(c, t)} · ${c.tournamentName}. ${t(face === 'front' ? 'rewards.showBack' : 'rewards.showFront')}`}
                    onClick={() => { if (!dragged()) setFace((x) => (x === 'front' ? 'back' : 'front')) }}
                    onPointerMove={(e) => { if (reduced) return; const r = e.currentTarget.getBoundingClientRect(); setP({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }) }}
                    onPointerLeave={() => setP(null)}
                    className="relative block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                    style={{ transform: tilt || undefined, transition: reduced ? undefined : 'transform 80ms ease-out', filter: `drop-shadow(0 0 22px color-mix(in srgb, ${c.color} 45%, transparent))` }}>
                    <span className="relative block [transform-style:preserve-3d]" style={{ transform: !reduced && face === 'back' ? 'rotateY(180deg)' : undefined, transition: reduced ? undefined : 'transform 450ms cubic-bezier(.2,.7,.2,1)' }}>
                      <span className="block [backface-visibility:hidden]" style={{ visibility: face === 'back' ? 'hidden' : 'visible', transition: reduced ? undefined : 'visibility 0s linear 225ms' }}>
                        <RewardCard data={c} group={group} uid={uidOf('cf', c)} />
                      </span>
                      <span className="absolute inset-0 block [backface-visibility:hidden]" style={{ transform: reduced ? undefined : 'rotateY(180deg)', visibility: face === 'front' ? 'hidden' : 'visible', transition: reduced ? undefined : 'visibility 0s linear 225ms' }}>
                        <RewardCard data={c} group={group} uid={uidOf('cb', c)} face="back" teamLogoUrl={group?.logoUrl ?? null} />
                      </span>
                    </span>
                    {p && !reduced && <Sheen x={p.x} y={p.y} strength={0.8} mask={rewardSilhouette(c, face)} />}
                  </button>
                ) : (
                  <>
                    <button type="button" data-reward-card onClick={() => { if (!dragged()) go(rank) }} className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                      aria-label={t('rewards.carousel.goto', { n: rank + 1, place: placeLabel(c, t), name: c.tournamentName })}>
                      <RewardCard data={c} group={group} uid={uidOf('cs', c)} />
                    </button>
                    {/* Its reflection on the floor. */}
                    <div aria-hidden className="pointer-events-none absolute inset-x-0 top-full mt-1 overflow-hidden opacity-[0.22]"
                      style={{ height: reflH, WebkitMaskImage: 'linear-gradient(#000, transparent 85%)', maskImage: 'linear-gradient(#000, transparent 85%)' }}>
                      <div style={{ transform: 'scaleY(-1)' }}><RewardCard data={c} group={group} uid={uidOf('cr', c)} /></div>
                    </div>
                  </>
                )}
              </div>
            )
          })}
          {/* Captions, by place on the stage. */}
          {wc > 0 && top.map((c, rank) => {
            const o = carouselOffset(rank, center, n)
            if (o === 0) return null
            const far = Math.abs(o) > 1
            const w = Math.min(180, Math.abs(o) === 1 ? w2 + 40 : w4 + 30)
            // v2.0 audit (1024): a side caption is shown only where it clears its neighbours and the centre's.
            if (!far && !capLayout.near) return null
            if (far && !capLayout.far) return null
            return (
              <div key={`cap${c.key}`} className={cn('pointer-events-none absolute z-[6] text-center', far ? 'opacity-70' : 'opacity-90')} style={{ left: cx + dxOf(o) - w / 2, width: w, top: capY + 4 }}>
                <p className="font-mono text-[10px] tracking-[0.14em] text-ink-low">{t('rewards.carousel.rank', { n: rank + 1 })}</p>
                <p className={cn('font-condensed font-extrabold uppercase leading-tight', far ? 'text-xs' : 'text-[13px]')} style={{ color: placeInk(c.placeFrom, c.placeTo) }}>{placeLabel(c, t)}</p>
                <p className="truncate text-[11.5px] text-ink">{c.tournamentName}</p>
              </div>
            )
          })}
          {wc > 0 && c0 && (
            <div className="pointer-events-none absolute z-[6] text-center" style={{ left: cx - capLayout.centre / 2, width: capLayout.centre, top: capY }} aria-live="polite">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.16em]" style={{ color: placeInk(c0.placeFrom, c0.placeTo) }}>{t('rewards.carousel.rank', { n: center + 1 })}</p>
              <p className="truncate font-condensed text-2xl font-extrabold uppercase leading-tight text-ink-hi">{placeLabel(c0, t)} · {c0.tournamentName}</p>
              <p className="text-xs text-ink">{t(`tournament.kind.${c0.kind}`)} · {shortDate(c0, i18n.language)}{c0.teams ? ` · ${t('rewards.outOf', { count: c0.teams })}` : ''}</p>
            </div>
          )}
        </div>
        {/* Navigation. */}
        <div className="flex h-10 shrink-0 items-center gap-2.5 border-t border-rule pt-1.5">
          <button type="button" onClick={() => step(-1)} disabled={n < 2} aria-label={t('rewards.carousel.prev')} className="flex h-7 w-7 items-center justify-center rounded border border-rule text-ink hover:text-ink-hi disabled:opacity-40"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => step(1)} disabled={n < 2} aria-label={t('rewards.carousel.next')} className="flex h-7 w-7 items-center justify-center rounded border border-rule text-ink hover:text-ink-hi disabled:opacity-40"><ChevronRight className="h-3.5 w-3.5" /></button>
          <span className="text-xs tabular-nums text-ink">{center + 1} / {n}</span>
          <span className="flex items-center gap-1">
            {top.map((c, i) => (
              <button key={c.key} type="button" onClick={() => go(i)} aria-label={t('rewards.carousel.goto', { n: i + 1, place: placeLabel(c, t), name: c.tournamentName })} aria-current={i === center}
                className={cn('h-1.5 rounded-full', reduced ? '' : 'transition-all', i === center ? 'w-[18px] bg-brand' : 'w-1.5 bg-rule hover:bg-ink-low')} />
            ))}
          </span>
          <span className="flex-1" />
          <button type="button" onClick={() => setFace((x) => (x === 'front' ? 'back' : 'front'))} aria-pressed={face === 'back'}
            className={cn('flex h-7 items-center gap-1.5 rounded border px-2.5 text-xs font-semibold', face === 'back' ? 'border-brand text-brand' : 'border-rule text-ink hover:text-ink-hi')}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />{t(face === 'front' ? 'rewards.carousel.flip' : 'rewards.carousel.flipBack')}
          </button>
          <span className="flex-1" />
          {!narrow && <span className="text-[11px] text-ink-low">{t(reduced ? 'rewards.carousel.hintStill' : 'rewards.carousel.hint')}</span>}
        </div>
      </div>
      {/* Every reward, beside (a rail of thumbnails when narrow). */}
      <aside className={cn('flex min-h-0 shrink-0 flex-col gap-2 border-l border-rule', narrow ? 'w-[84px] pl-2.5' : root.w > 1500 ? 'w-[320px] pl-3.5' : 'w-[286px] pl-3.5')} aria-label={t('rewards.carousel.all')}>
        {narrow
          ? <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-low">{t('rewards.carousel.allShort', { count: cards.length })}</p>
          : <div className="flex items-baseline justify-between"><p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-low">{t('rewards.carousel.all')}</p><span className="text-xs tabular-nums text-ink">{cards.length}</span></div>}
        <div className="relative min-h-0 flex-1">
        <ul className={cn('absolute inset-0 overflow-y-auto', narrow ? 'space-y-1.5' : '')}>
          {cards.map((c, i) => {
            const active = i < 5 && i === center
            const pick = () => (i < 5 ? go(i) : onOpen(c))
            const label = `${placeLabel(c, t)} · ${c.tournamentName}`
            return (
              <li key={c.key}>
                {narrow ? (
                  <button type="button" onClick={pick} aria-label={label} aria-current={active}
                    className={cn('flex w-full flex-col items-center gap-0.5 rounded-md py-1', active ? 'bg-brand/15 outline outline-1 outline-brand/50' : 'hover:bg-white/5')}>
                    <span className="block w-[30px]"><RewardCard data={c} uid={uidOf('rl', c)} /></span>
                    <span className="font-condensed text-[10px] font-extrabold uppercase" style={{ color: placeInk(c.placeFrom, c.placeTo) }}>{placeLabel(c, t).replace(/ place$| Place$/, '')}</span>
                  </button>
                ) : (
                  <button type="button" onClick={pick} aria-current={active}
                    className={cn('flex w-full items-center gap-2.5 rounded-md py-1.5 pl-1.5 pr-2 text-left', active ? 'bg-brand/[0.12] shadow-[inset_2px_0_0_var(--accent)]' : 'hover:bg-white/5')}>
                    <span className={cn('block shrink-0', root.w > 1500 ? 'w-[34px]' : 'w-[28px]')}><RewardCard data={c} uid={uidOf('rl', c)} /></span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block font-condensed text-[12.5px] font-extrabold uppercase" style={{ color: placeInk(c.placeFrom, c.placeTo) }}>{placeLabel(c, t)}</span>
                      <span className="block truncate text-[12.5px] text-ink-hi">{c.tournamentName}</span>
                      <span className="block text-[11px] text-ink-low">{t(`tournament.kind.${c.kind}`)} · {shortDate(c, i18n.language)}</span>
                    </span>
                    {i < 5 && <span className={cn('font-mono text-[10px]', active ? 'text-brand' : 'text-ink-low')}>{t('rewards.carousel.rank', { n: i + 1 })}</span>}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        </div>
      </aside>
    </div>
  )
}

/* ------------------------------------------------------------------ Frise */

const SEASON_KEYS = ['winter', 'spring', 'summer', 'autumn'] as const

function Timeline({ cards, group, onOpen }: { cards: RewardCardData[]; group?: Pick<Group, 'logoUrl'> | null; onOpen: (c: RewardCardData) => void }) {
  const { t, i18n } = useTranslation()
  const years = useMemo(() => yearsOf(cards), [cards])
  const [yi, setYi] = useState(0)
  useEffect(() => { setYi(0) }, [years.length])
  const year = years[Math.min(yi, years.length - 1)]
  const seasons = useMemo(() => seasonsOf(cards, year), [cards, year])
  const inYear = cards.filter((c) => Number(c.finishedOn.slice(0, 4)) === year)
  const month = (m: number) => new Date(year, m, 1).toLocaleDateString(i18n.language, { month: 'short' })
  const [colsRef, cols] = useBox<HTMLDivElement>()
  // Each column (maquette 53-salle-4): its header, the best card as large as fits, its caption, the thumbnails.
  const colW = cols.w / 4
  const inner = colW - 8 - 24
  // A narrow column (1024, the profile) puts the months under the season's name.
  const stacked = colW < 260
  const HD = stacked ? 50 : 40, LB = 44
  const OT = Math.round(Math.max(92, Math.min(150, cols.h * 0.18)))
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5" data-testid="trophy-timeline">
      {/* The months' axis, a diamond a card. */}
      <div className="relative h-[52px] shrink-0" role="img" aria-label={t('rewards.season.axis', { year, count: inYear.length })}>
        <div className="absolute inset-x-0 top-[30px] h-0.5 bg-rule" />
        {Array.from({ length: 12 }, (_, m) => (
          <div key={m}>
            <span className="absolute w-10 -translate-x-1/2 text-center font-mono text-[10.5px] text-ink-low" style={{ left: `${((m + 0.5) / 12) * 100}%`, top: 0 }}>{month(m)}</span>
            <span className="absolute top-[25px] h-3 w-px bg-rule" style={{ left: `${((m + 0.5) / 12) * 100}%` }} />
          </div>
        ))}
        {inYear.map((c) => {
          const m = Number(c.finishedOn.slice(5, 7)) - 1, d = Number(c.finishedOn.slice(8, 10))
          const metal = TIER_METAL[tierOf(c.placeFrom, c.placeTo)]
          return <span key={c.key} title={`${placeLabel(c, t)} · ${c.tournamentName}`} className="absolute top-[26px] h-2.5 w-2.5 -translate-x-1/2 rotate-45" style={{ left: `${((m + (d - 0.5) / 31) / 12) * 100}%`, background: placeInk(c.placeFrom, c.placeTo), boxShadow: `0 0 8px ${metal.lo}` }} />
        })}
      </div>
      <div className="-mt-1 flex items-center justify-end gap-1.5 text-[11px] text-ink-low">
        {years.length > 1 && <button type="button" onClick={() => setYi((i) => Math.min(years.length - 1, i + 1))} disabled={yi >= years.length - 1} aria-label={t('rewards.season.prevYear')} className="rounded border border-rule p-0.5 disabled:opacity-40"><ChevronLeft className="h-3 w-3" /></button>}
        <span>{t('rewards.season.year', { year, count: inYear.length })}</span>
        {years.length > 1 && <button type="button" onClick={() => setYi((i) => Math.max(0, i - 1))} disabled={yi === 0} aria-label={t('rewards.season.nextYear')} className="rounded border border-rule p-0.5 disabled:opacity-40"><ChevronRight className="h-3 w-3" /></button>}
      </div>
      <div ref={colsRef} className="grid min-h-0 flex-1 grid-cols-4">
        {cols.w > 0 && seasons.map((s) => {
          const others = s.others
          const hh = cols.h - HD - LB - (others.length ? OT + 10 : 0) - 14
          const ww = Math.max(0, Math.min(Math.round((hh * 4) / 7), Math.round(inner * 0.8)))
          const g = 8
          // The thumbnails take what the large card leaves (it may be held by the column's width).
          const room = Math.max(OT, cols.h - HD - LB - Math.round((ww * 7) / 4) - 28)
          const ow = others.length ? Math.floor(Math.min(((room - 16) * 4) / 7, ww * 0.6, (inner - g * (others.length - 1)) / others.length)) : 0
          const count = (s.best ? 1 : 0) + others.length
          return (
            <section key={s.season} className="mx-1 flex min-h-0 flex-col items-center rounded-lg border border-rule bg-white/[0.015] px-3" aria-label={t(`rewards.season.${SEASON_KEYS[s.season]}`)}>
              <div className={cn('flex w-full', stacked ? 'flex-col leading-tight' : 'items-baseline justify-between')} style={{ height: HD, paddingTop: 8 }}>
                <h3 className="font-condensed text-[19px] font-extrabold uppercase text-ink-hi">{t(`rewards.season.${SEASON_KEYS[s.season]}`)}</h3>
                <span className={cn('truncate text-ink-low', stacked ? 'text-[10.5px]' : 'text-[11.5px]')}>{t('rewards.season.range', { from: month(s.firstMonth), to: month(s.firstMonth + 2), count })}</span>
              </div>
              {s.best ? (
                <>
                  <button type="button" data-reward-card onClick={() => onOpen(s.best!)} style={{ width: ww }} className="block shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link"
                    aria-label={t('rewards.open', { place: placeLabel(s.best, t), name: s.best.tournamentName })}>
                    <span className="block" style={{ filter: `drop-shadow(0 0 16px color-mix(in srgb, ${s.best.color} 40%, transparent))` }}><RewardCard data={s.best} group={group} uid={uidOf('tl', s.best)} /></span>
                  </button>
                  <div className="w-full pt-1.5 text-center leading-tight" style={{ height: LB }}>
                    <p className="font-condensed text-[15px] font-extrabold uppercase" style={{ color: placeInk(s.best.placeFrom, s.best.placeTo) }}>{placeLabel(s.best, t)}</p>
                    <p className="truncate text-xs text-ink-hi">{s.best.tournamentName} · {shortDate(s.best, i18n.language)}</p>
                  </div>
                  {others.length > 0 && (
                    <ul className="mt-1 flex justify-center" style={{ gap: g }}>
                      {others.map((c) => (
                        <li key={c.key} style={{ width: ow }}>
                          <button type="button" data-reward-card onClick={() => onOpen(c)} className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link" aria-label={t('rewards.open', { place: placeLabel(c, t), name: c.tournamentName })}>
                            <span className="block brightness-90"><RewardCard data={c} group={group} uid={uidOf('to', c)} /></span>
                            <span className="mt-0.5 block truncate text-center font-condensed text-[10px] font-extrabold uppercase" style={{ color: placeInk(c.placeFrom, c.placeTo) }}>{placeLabel(c, t).replace(/ place$| Place$/, '')}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : <p className="my-auto text-center text-xs text-ink-low">{t('rewards.season.empty')}</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}

