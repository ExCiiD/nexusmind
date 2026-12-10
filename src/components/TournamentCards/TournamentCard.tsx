/**
 * A tournament card (07/12/2026; mock-ups docs/design/carte-mvp/hierarchie.html and assemblage.html): one component for
 * the three tiers, front and back, drawn the same everywhere from what the server stored (combination, seed, edition,
 * rarity…). The palmarès grid shows it small, the zoom view large with the flip; sizes follow the card's width.
 * Effects: holo sheen and glare that follow the tilt, a light sweep, embers, the mythic aurora and halo, the seal stamped
 * last at the reveal. prefers-reduced-motion: none of them move, no tilt (tournamentCard.css and useReducedMotion).
 */
import { useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { cutoutUrl } from '@/lib/cardSkinsCore'
import { placeLabel } from '@/lib/rewardCard'
import {
  CORNER_NATIVE, cardFinish, comboCandidates, staffBackLines, veinPaths, type MvpCombo, type TournamentCard as Card,
} from '@/lib/tournamentCardsCore'
import { useReducedMotion } from '@/components/Rewards/RewardCard'
import { LANE_ICON, PARTICIPANT_ACCENT, STAFF_EMBLEM, STAFF_LOOK, piece } from './pieces'
import './tournamentCard.css'

const bg = (name: string | undefined): CSSProperties | undefined => (name ? { backgroundImage: `url(${name})` } : undefined)

/** The look of a card: its accent and its layers, from the tier, the rarity and the stored combination. */
export function cardLook(c: Card) {
  if (c.tier === 'mvp' && c.combo) return { accent: c.color, combo: c.combo }
  if (c.tier === 'staff' && c.rarity) {
    // The mythic card has every MVP layer: its pieces are drawn from its seed (never stored, never compared).
    return { accent: c.rarity === 'mythique' ? c.color : STAFF_LOOK[c.rarity].accent, combo: c.rarity === 'mythique' ? comboCandidates(c.seed, 1)[0] : null }
  }
  return { accent: PARTICIPANT_ACCENT, combo: null as MvpCombo | null }
}

function dateRange(c: Card, lang: string): string {
  const fmt = (d: string, year: boolean) => new Date(`${d}T12:00:00`).toLocaleDateString(lang, { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })
  if (!c.startsOn || c.startsOn === c.finishedOn) return fmt(c.finishedOn, true)
  return `${fmt(c.startsOn, c.startsOn.slice(0, 4) !== c.finishedOn.slice(0, 4))} → ${fmt(c.finishedOn, true)}`
}

export function useCardTexts(c: Card) {
  const { t, i18n } = useTranslation()
  return useMemo(() => {
    const dates = dateRange(c, i18n.language)
    const place = c.placeFrom ? placeLabel({ placeFrom: c.placeFrom, placeTo: c.placeTo ?? c.placeFrom }, t) : null
    const role = c.staffRole ? t(`tournamentCards.role.${c.staffRole}`) : ''
    const title = c.titleKey ? t(`tournamentCards.titles.${c.titleKey}`) : ''
    const draw = c.drawNo !== null ? String(c.drawNo).padStart(4, '0') : ''
    const kicker = c.tier === 'staff' ? title : t(`tournamentCards.tier.${c.tier}`)
    const serial = c.tier === 'mvp'
      ? `${t('tournamentCards.serialMvp', { n: String(c.serial ?? 1).padStart(3, '0') })} · ${dates}`
      : c.tier === 'staff' ? `${t('tournamentCards.serialStaff', { role })} · ${t('tournamentCards.drawNo', { n: draw })}`
        : `${t('tournamentCards.serialParticipant')} · ${dates}`
    const badge = c.tier === 'mvp' && c.edition && c.edition !== 'standard' ? t(`tournamentCards.edition.${c.edition}`)
      : c.tier === 'staff' && c.rarity ? t(`tournamentCards.rarity.${c.rarity}`) : null
    return { dates, place, role, title, draw, kicker, serial, badge, name: c.displayName ?? '—' }
  }, [c, t, i18n.language])
}

/**
 * The skin, never an empty window: the hosted cut-out of the skin, else Riot's loading art of that skin (the hosted pack
 * has no cut-out for every skin), else the base skin's cut-out, else its loading art. onFail only when all four fail.
 */
function Skin({ champion, skinNum, onFail }: { champion: string; skinNum: number; onFail: () => void }) {
  const sources = useMemo(() => {
    const loading = (n: number) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${champion}_${n}.jpg`
    const list = [{ url: cutoutUrl(champion, skinNum), art: false }, { url: loading(skinNum), art: true }]
    if (skinNum !== 0) list.push({ url: cutoutUrl(champion, 0), art: false }, { url: loading(0), art: true })
    return list
  }, [champion, skinNum])
  const [i, setI] = useState(0)
  const src = sources[i]
  if (!src) return null
  return <img key={src.url} className={src.art ? 'tc-art' : 'tc-skin'} src={src.url} alt="" draggable={false} loading="lazy" data-skin-source={src.art ? 'loading' : 'cutout'}
    onError={() => { if (i + 1 < sources.length) setI(i + 1); else onFail() }} />
}

function Corners({ letter }: { letter: string }) {
  const native = CORNER_NATIVE[letter] === 'tr' ? 'native-tr' : ''
  return <>{(['tl', 'tr', 'bl', 'br'] as const).map((p) => <span key={p} aria-hidden className={cn('tc-corner', p, native)} style={bg(piece(`mvp/coin-${letter}`))} />)}</>
}

/** The procedural veins, on the frame band only (the window and the plate are masked out). */
function Veins({ seed, color, pulse }: { seed: string; color: string; pulse: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const paths = useMemo(() => veinPaths(seed), [seed])
  return (
    <svg aria-hidden className={cn('tc-veins', pulse && 'pulse')} viewBox="0 0 250 437.5" preserveAspectRatio="none" fill="none" strokeLinecap="round">
      <defs>
        <filter id={`b${id}`}><feGaussianBlur stdDeviation="2" /></filter>
        <mask id={`m${id}`}>
          <rect width="250" height="437.5" fill="white" />
          <rect x="22" y="22" width="206" height="323.5" rx="8" fill="black" />
          <rect x="22" y="345" width="206" height="75" rx="8" fill="black" />
        </mask>
      </defs>
      <g mask={`url(#m${id})`}>
        {paths.map((p, i) => (
          <g key={i}>
            <path d={p.d} stroke={color} strokeWidth={p.width * 3.4} opacity={0.35} filter={`url(#b${id})`} />
            <path d={p.d} stroke={color} strokeWidth={p.width} />
          </g>
        ))}
      </g>
    </svg>
  )
}

function Front({ c, reduced, stamp }: { c: Card; reduced: boolean; stamp: boolean }) {
  const tx = useCardTexts(c)
  const { accent, combo } = cardLook(c)
  const finish = useMemo(() => cardFinish(c.seed), [c.seed])
  const [skinFailed, setSkinFailed] = useState(false)
  const mythic = c.tier === 'staff' && c.rarity === 'mythique'
  const epic = c.tier === 'staff' && c.rarity === 'epique'
  const rich = c.tier === 'mvp' || mythic
  const frame = c.tier === 'mvp' && combo ? `mvp/cadre-${combo.cadre}` : c.tier === 'staff' && c.rarity ? STAFF_LOOK[c.rarity].frame : `participant/cadre-${c.frame ?? 1}`
  const fond = c.tier === 'mvp' && combo ? `mvp/fond-${combo.fond}` : mythic ? 'staff/mythique-aurore' : epic ? 'mvp/fond-H' : c.tier === 'participant' ? 'participant/fond' : null
  const trim = rich && combo ? `mvp/lisere-${combo.lisere}` : c.tier === 'staff' && c.rarity === 'rare' ? 'staff/rare-lisere' : null
  const seal = rich && combo ? `mvp/sceau-${combo.sceau}` : epic ? 'staff/epique-sceau' : null
  const showSkin = !!c.champion && !skinFailed
  const emblem = c.tier === 'staff' && c.staffRole && !showSkin ? STAFF_EMBLEM[c.staffRole] : null
  const lane = c.tier === 'participant' ? LANE_ICON[c.stats.role ?? ''] ?? null : null
  const embers = rich || epic
  return (
    <div className={cn('tc-face', c.tier === 'mvp' && c.edition === 'couronnee' && 'tc-crowned')} data-face="front" style={{ '--t': accent } as CSSProperties}>
      <span aria-hidden className="tc-layer" style={bg(piece(frame))} />
      <div className="tc-win">
        {fond && <span aria-hidden className={cn('tc-layer', mythic && !reduced && 'tc-aurora')} style={bg(piece(fond))} />}
        {fond && !mythic && <span aria-hidden className="tc-tint" />}
        {mythic && <span aria-hidden className={cn('tc-halo', !reduced && 'animated')} style={bg(piece('staff/mythique-halo'))} />}
        {embers && <span aria-hidden className={cn('tc-embers', !reduced && 'animated')} style={{ ...bg(piece('mvp/braises')), opacity: epic ? finish.emberOpacity * 0.6 : finish.emberOpacity }} />}
        {showSkin && <Skin champion={c.champion!} skinNum={c.skinNum} onFail={() => setSkinFailed(true)} />}
        {emblem && <span aria-hidden className="tc-emblem" style={bg(piece(emblem))} />}
        {/* A player whose skin cannot be shown: their lane's emblem, large and faint. */}
        {!showSkin && !emblem && lane && <span aria-hidden className="tc-emblem" style={{ ...bg(lane), inset: '28% 28% 34%', opacity: 0.45, mixBlendMode: 'normal' }} />}
        <span aria-hidden className="tc-shade" />
      </div>
      {trim && <span aria-hidden className="tc-trim" style={bg(piece(trim))} />}
      {rich && <Veins seed={c.seed} color={accent} pulse={!reduced} />}
      {rich && combo && <Corners letter={combo.coin} />}
      {rich && combo && <span aria-hidden className="tc-crest" style={bg(piece(`mvp/cimier-${combo.cimier}`))} />}
      <div className="tc-plate">
        {seal ? <span aria-hidden className={cn('tc-seal', stamp && 'stamp')} style={bg(piece(seal))} />
          : lane ? <span aria-hidden className="tc-lane"><img src={lane} alt="" /></span> : null}
        <div className="tc-txt">
          <div className="tc-k">{tx.kicker}</div>
          <div className="tc-n">{tx.name}</div>
          <div className="tc-sub">{c.tournamentName}</div>
          <div className="tc-meta">{[c.tier === 'staff' ? tx.dates : null, tx.place].filter(Boolean).join(' · ') || tx.dates}</div>
        </div>
      </div>
      <div className="tc-serial">{tx.serial}</div>
      {tx.badge && <div className="tc-badge">{tx.badge}</div>}
      {c.tier === 'mvp' && c.series >= 2 && <div className="tc-stars" aria-hidden>{'★'.repeat(Math.min(5, c.series))}</div>}
      {c.tier !== 'participant' && c.rarity !== 'commune' && <span aria-hidden className={cn('tc-sweep', !finish.sweepFromLeft && 'rtl')} />}
      {(rich || c.undefeated) && combo && (
        <span aria-hidden className={cn('tc-foil', !(c.undefeated || mythic) && 'frame-only')}
          style={{ ...bg(piece(`mvp/foil-${combo.foil}`)), '--foil-base': c.undefeated || mythic ? 0.18 : 0.04 } as CSSProperties} />
      )}
      <span aria-hidden className="tc-glare" />
    </div>
  )
}

function Back({ c }: { c: Card }) {
  const { t, i18n } = useTranslation()
  const tx = useCardTexts(c)
  const { accent, combo } = cardLook(c)
  const mythic = c.tier === 'staff' && c.rarity === 'mythique'
  const n = (v: number | null | undefined, digits = 2) => (typeof v === 'number' ? v.toLocaleString(i18n.language, { maximumFractionDigits: digits }) : t('tournamentCards.none'))
  const s = c.stats
  const games = typeof s.gamesPlayed === 'number' ? `${s.gamesPlayed} / ${s.gamesTotal ?? s.gamesPlayed}` : n(s.games, 0)
  const frame = c.tier === 'mvp' || mythic ? 'mvp/verso' : c.tier === 'participant' ? 'participant/verso' : STAFF_LOOK[c.rarity ?? 'commune'].frame
  let stats: Array<[string, string, boolean?]>
  let line: [string, string]
  let mini: React.ReactNode
  if (c.tier === 'mvp') {
    stats = [[t('tournamentCards.stat.avgScore'), n(s.avgScore, 1), true], [t('tournamentCards.stat.mvpGames'), games],
      [t('tournamentCards.stat.kda'), n(s.kda)], [t('tournamentCards.stat.wins'), `${n(s.wins, 0)} / ${n(s.games, 0)}`]]
    const b = s.bestMatch
    line = [t('tournamentCards.stat.bestMatch'), b ? t('tournamentCards.bestMatchLine', { opponent: b.opponent ?? t('tournamentCards.unknownOpponent'), kills: b.kills, deaths: b.deaths, assists: b.assists, champion: b.champion }) : t('tournamentCards.none')]
    mini = <span aria-hidden className="tc-mini" style={bg(piece(`mvp/sceau-${combo?.sceau ?? 'A'}`))} />
  } else if (c.tier === 'participant') {
    stats = [[t('tournamentCards.stat.games'), games, true], [t('tournamentCards.stat.kda'), n(s.kda)],
      [t('tournamentCards.stat.champion'), s.mainChampion ?? t('tournamentCards.none')], [t('tournamentCards.stat.winRate'), typeof s.winRate === 'number' ? `${s.winRate} %` : t('tournamentCards.none')]]
    line = [t('tournamentCards.stat.place'), tx.place ?? t('tournamentCards.none')]
    const lane = LANE_ICON[s.role ?? '']
    mini = lane ? <span aria-hidden className="tc-mini lane"><img src={lane} alt="" /></span> : null
  } else {
    stats = staffBackLines(s.contribution).map(([k, v], i) => [t(`tournamentCards.contribution.${k}`), String(v), i === 0])
    line = [t('tournamentCards.stat.title'), t('tournamentCards.titleLine', { title: tx.title, n: tx.draw })]
    mini = c.rarity === 'epique' ? <span aria-hidden className="tc-mini" style={bg(piece('staff/epique-sceau'))} />
      : mythic && combo ? <span aria-hidden className="tc-mini" style={bg(piece(`mvp/sceau-${combo.sceau}`))} />
        : c.staffRole ? <span aria-hidden className="tc-mini emb" style={bg(piece(STAFF_EMBLEM[c.staffRole]))} /> : null
  }
  const foot = c.tier === 'mvp' ? `${t('tournamentCards.serialMvp', { n: String(c.serial ?? 1).padStart(3, '0') })} · ASCEND`
    : c.tier === 'staff' ? `STAFF · ${t(`tournamentCards.rarity.${c.rarity}`).toUpperCase()} · ${t('tournamentCards.drawNo', { n: tx.draw })}`
      : [t('tournamentCards.serialParticipant'), tx.place?.toUpperCase()].filter(Boolean).join(' · ')
  return (
    <div className="tc-face tc-back-face" data-face="back" style={{ '--t': accent } as CSSProperties}>
      <span aria-hidden className="tc-layer" style={{ ...bg(piece(frame)), filter: c.tier === 'staff' && !mythic ? 'brightness(.8)' : undefined }} />
      {mythic && <span aria-hidden className="tc-layer tc-screen" style={{ ...bg(piece('staff/mythique-aurore')), opacity: 0.35 }} />}
      <span aria-hidden className="tc-panel" />
      {c.tier === 'staff' && c.rarity === 'rare' && <span aria-hidden className="tc-trim" style={bg(piece('staff/rare-lisere'))} />}
      {(c.tier === 'mvp' || mythic) && combo && <Corners letter={combo.coin} />}
      <div className="tc-content">
        {mini}
        <div className="tc-k">{tx.kicker}</div>
        <div className="tc-n">{tx.name}</div>
        <div className="tc-d">{c.tournamentName}<br />{c.tier === 'staff' ? t('tournamentCards.drawnOn', { role: tx.role, date: tx.dates }) : tx.dates}</div>
        <div className="tc-stats">
          {stats.map(([label, value, hl]) => <div key={label} className={cn('tc-st', hl && 'hl')}><small>{label}</small><b>{value}</b></div>)}
        </div>
        <div className="tc-line"><small>{line[0]}</small>{line[1]}</div>
        <div className="tc-foot">{foot}</div>
      </div>
      {mythic && combo && <span aria-hidden className="tc-foil" style={{ ...bg(piece(`mvp/foil-${combo.foil}`)), '--foil-base': 0.15 } as CSSProperties} />}
    </div>
  )
}

/**
 * The card. `face` turns it (3D flip, none with reduced motion); `tilt` follows the pointer (the holo sheen and the
 * glare grow with it); `stamp` plays the seal's stamp (the reveal).
 */
export function TournamentCardView({ card, face = 'front', tilt = false, stamp = false, className, label }: {
  card: Card
  face?: 'front' | 'back'
  tilt?: boolean
  stamp?: boolean
  className?: string
  label?: string
}) {
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!tilt || reduced || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    const s = ref.current.style
    s.setProperty('--ry', `${((x - 0.5) * 16).toFixed(2)}deg`)
    s.setProperty('--rx', `${((0.5 - y) * 16).toFixed(2)}deg`)
    s.setProperty('--mx', String(Math.round(x * 100)))
    s.setProperty('--my', String(Math.round(y * 100)))
    s.setProperty('--tilt', Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2.2).toFixed(2))
  }
  const leave = () => {
    const s = ref.current?.style
    if (!s) return
    for (const k of ['--rx', '--ry', '--tilt']) s.removeProperty(k)
  }
  return (
    <div ref={ref} className={cn('tc', className)} onPointerMove={move} onPointerLeave={leave} role="img" aria-label={label}
      data-tier={card.tier} data-rarity={card.rarity ?? undefined} data-edition={card.edition ?? undefined}
      style={{ '--flip': face === 'back' ? '180deg' : '0deg' } as CSSProperties}>
      <div className="tc-tilt">
        <div className="tc-flip">
          <Front c={card} reduced={reduced} stamp={stamp} />
          <Back c={card} />
        </div>
      </div>
    </div>
  )
}
