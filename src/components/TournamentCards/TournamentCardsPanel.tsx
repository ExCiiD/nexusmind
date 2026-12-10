/**
 * Tournament cards in the palmarès (DECISIONS 07/12: only there, never on the Lobby cards): a tab beside the trophies,
 * shown once the server has the cards (the migration applied); pages of cards on two rows with ‹ › arrows, never a
 * scroll (DECISIONS 04/12, like the rewards' Palmarès), sorted mythique → MVP → épique → rare → commune →
 * participants; the focus view drawn in place over the grid (the rest blurred, no second dialog) with the flip; and the
 * reveal of my own new cards (face down, then turned, the seal stamped last; once).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Lock, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { needsReveal, sortTournamentCards, type TournamentCard } from '@/lib/tournamentCardsCore'
import { Segmented } from '@/components/Rewards/RewardGallery'
import { useReducedMotion } from '@/components/Rewards/RewardCard'
import { TournamentCardView, useCardTexts } from './TournamentCard'

export const hasTournamentCardsApi = () => typeof window !== 'undefined' && typeof (window.api as { tournamentCardsOfPlayer?: unknown }).tournamentCardsOfPlayer === 'function'

/** The server has the cards (asked once a run; false while asking, and when the build or the server has not them). */
let readyOnce: Promise<boolean> | null = null
export function useTournamentCardsReady(): boolean {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const api = typeof window !== 'undefined' ? (window.api as { tournamentCardsReady?: () => Promise<boolean> }) : null
    if (!hasTournamentCardsApi() || typeof api?.tournamentCardsReady !== 'function') return
    readyOnce ??= api.tournamentCardsReady().catch(() => { readyOnce = null; return false })
    let alive = true
    void readyOnce.then((v) => { if (alive) setReady(v) })
    return () => { alive = false }
  }, [])
  return ready
}

export type CardsState = TournamentCard[] | null | 'private'

/** A player's cards (the trophy room's rule) or a group's: null while loading, 'private' when FORBIDDEN. */
export function useTournamentCards(scope: { userId: string | null } | { groupId: string | null }): CardsState {
  const [cards, setCards] = useState<CardsState>(null)
  const key = 'userId' in scope ? `u:${scope.userId ?? ''}` : `g:${scope.groupId ?? ''}`
  useEffect(() => {
    const id = key.slice(2)
    if (!id || !hasTournamentCardsApi()) { setCards([]); return }
    let alive = true
    setCards(null)
    const read = key.startsWith('u:') ? window.api.tournamentCardsOfPlayer(id) : window.api.tournamentCardsOfGroup(id)
    read.then((list) => { if (alive) setCards(list) })
      .catch((err: Error) => { if (alive) setCards(err?.message?.includes('FORBIDDEN') ? 'private' : []) })
    return () => { alive = false }
  }, [key])
  return cards
}

/** « Palmarès | Cartes de tournoi · n »: the trophies first; the cards' tab only once the server has them. */
export function PalmaresTabs({ trophies, cards, myUserId, emptyCards, testId, gridClassName, maxCols = 6 }: {
  trophies: ReactNode; cards: CardsState; myUserId: string | null; emptyCards: string; testId?: string
  /** The grid's box when the parent has no height of its own (a dialog). */
  gridClassName?: string
  /** The most cards a row (the Palmarès window: 3, DECISIONS 04/12). */
  maxCols?: number
}) {
  const { t } = useTranslation()
  const ready = useTournamentCardsReady()
  const [tab, setTab] = useState<'trophies' | 'cards'>('trophies')
  if (!ready) return <>{trophies}</>
  const count = Array.isArray(cards) ? cards.length : 0
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid={testId} data-tab={tab}>
      <Segmented value={tab} onChange={setTab} label={t('tournamentCards.section')}
        options={[{ id: 'trophies', label: t('rewards.palmares') }, { id: 'cards', label: `${t('tournamentCards.section')} · ${count}` }]} />
      {tab === 'trophies' ? trophies : <TournamentCardGrid cards={cards} myUserId={myUserId} empty={emptyCards} className={gridClassName} maxCols={maxCols} />}
    </div>
  )
}

/** An element's inner size, kept current. */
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

const GAP = 16
const PAGER = 36
const ROWS = 2
const MAX_CARD_W = 240

/** The page's layout: two rows, as many columns as fit (maxCols at most), every card the same size, nothing cut. */
export function gridLayout(w: number, h: number, maxCols: number): { cols: number; cardW: number } {
  const byHeight = Math.max(60, ((h - PAGER - GAP * (ROWS - 1)) / ROWS) * (4 / 7))
  const cardW = Math.min(MAX_CARD_W, byHeight)
  const cols = Math.max(1, Math.min(maxCols, Math.floor((w + GAP) / (cardW + GAP))))
  return { cols, cardW: Math.min(cardW, (w - GAP * (cols - 1)) / cols) }
}

export function TournamentCardGrid({ cards, myUserId, empty, className, maxCols = 6 }: { cards: CardsState; myUserId: string | null; empty: string; className?: string; maxCols?: number }) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const [ref, box] = useBox<HTMLDivElement>()
  const [open, setOpen] = useState<TournamentCard | null>(null)
  const [revealed, setRevealed] = useState<Record<string, true>>({})
  const [page, setPage] = useState(0)
  const sorted = useMemo(() => (Array.isArray(cards) ? sortTournamentCards(cards) : []), [cards])
  const { cols, cardW } = gridLayout(box.w, box.h, maxCols)
  const perPage = cols * ROWS
  const pages = Math.max(1, Math.ceil(sorted.length / perPage))
  const cur = Math.min(page, pages - 1)
  const shown = sorted.slice(cur * perPage, cur * perPage + perPage)
  const reveal = useCallback((c: TournamentCard) => {
    setRevealed((r) => ({ ...r, [c.id]: true }))
    void window.api.tournamentCardSeen(c.id).catch(() => {})
  }, [])
  const faceDown = (c: TournamentCard) => needsReveal(c, myUserId, reduced) && !revealed[c.id]
  // ← → turn the pages while the focus is in the grid (not in the focus view).
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onKey = (e: KeyboardEvent) => {
      if (open) return
      if (e.key === 'ArrowRight') setPage((p) => Math.min(p + 1, pages - 1))
      if (e.key === 'ArrowLeft') setPage((p) => Math.max(p - 1, 0))
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  }, [ref, open, pages])
  if (cards === 'private') return <p className="flex items-center gap-2 text-sm text-ink"><Lock className="h-4 w-4" aria-hidden />{t('rewards.private')}</p>
  if (cards === null) return <p className="text-sm text-ink-low">{t('tournamentCards.loading')}</p>
  if (sorted.length === 0) return <p className="text-sm text-ink-low">{empty}</p>
  return (
    <div ref={ref} className={cn('relative min-h-0 flex-1', className)} data-testid="tournament-card-grid" data-page={cur} data-cols={cols}>
      {box.w > 0 && (
        <>
          <ul className="grid justify-center" style={{ gridTemplateColumns: `repeat(${cols}, ${cardW}px)`, gap: GAP }} aria-label={t('tournamentCards.section')}>
            {shown.map((c) => {
              const down = faceDown(c)
              return (
                <li key={c.id}>
                  <button type="button" className="block w-full rounded-[6%] outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    onClick={() => (down ? reveal(c) : setOpen(c))}
                    aria-label={down ? t('tournamentCards.reveal') : t('tournamentCards.open', { name: c.tournamentName })}>
                    <TournamentCardView card={c} face={down ? 'back' : 'front'} tilt={!down} stamp={!!revealed[c.id]} />
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="absolute inset-x-0 bottom-0 flex h-7 items-center justify-center gap-3 text-xs text-ink">
            {pages > 1 && (
              <button type="button" disabled={cur === 0} onClick={() => setPage(cur - 1)} aria-label={t('rewards.prev')}
                className="rounded-full border border-rule p-1 text-ink hover:text-ink-hi disabled:opacity-40"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
            )}
            {pages > 1 && <span className="tabular-nums">{t('rewards.page', { n: cur + 1, total: pages })}</span>}
            {shown.some(faceDown) && <span className="font-semibold text-brand">{t('tournamentCards.reveal')}</span>}
            {pages > 1 && (
              <button type="button" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} aria-label={t('rewards.next')}
                className="rounded-full border border-rule p-1 text-ink hover:text-ink-hi disabled:opacity-40"><ChevronRight className="h-4 w-4" aria-hidden /></button>
            )}
          </div>
        </>
      )}
      {open && <CardFocus card={open} box={box} onClose={() => setOpen(null)} />}
    </div>
  )
}

/**
 * The focus view, in place over the grid (the rest blurred): the card as large as the box allows (tilt, holo),
 * « Retourner » turns it (or Space), Escape or ✕ closes. The details sit beside the card when there is room, under it
 * otherwise.
 */
function CardFocus({ card, box, onClose }: { card: TournamentCard; box: { w: number; h: number }; onClose: () => void }) {
  const { t } = useTranslation()
  const tx = useCardTexts(card)
  const [face, setFace] = useState<'front' | 'back'>('front')
  const ref = useRef<HTMLDivElement>(null)
  const flip = () => setFace((f) => (f === 'front' ? 'back' : 'front'))
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
      if (e.key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); setFace((f) => (f === 'front' ? 'back' : 'front')) }
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  }, [onClose])
  const side = box.w >= 560
  const pad = 24
  const cardW = Math.max(120, Math.min(340, ((box.h - pad * 2 - (side ? 0 : 92)) * 4) / 7, side ? box.w - 300 : box.w - pad * 2))
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="false" aria-label={`${tx.kicker} · ${tx.name}`} data-testid="tournament-card-zoom"
      className="absolute inset-0 z-20 flex items-center justify-center gap-6 rounded-lg bg-[rgba(7,8,12,0.78)] outline-none backdrop-blur-sm"
      style={{ padding: pad, flexDirection: side ? 'row' : 'column' }}>
      <button type="button" onClick={onClose} aria-label={t('common.close')}
        className="absolute right-3 top-3 rounded-full border border-rule bg-[rgba(7,8,12,0.8)] p-1 text-ink hover:text-ink-hi"><X className="h-4 w-4" aria-hidden /></button>
      <div style={{ width: cardW }} className="shrink-0">
        <TournamentCardView card={card} face={face} tilt label={`${tx.kicker} · ${tx.name}`} />
      </div>
      {side ? (
        <div className="min-w-0 max-w-[260px] space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-brand">{card.tier === 'staff' ? `${tx.role} · ${tx.badge}` : t(`tournamentCards.tier.${card.tier}`)}</p>
          <p className="font-condensed text-3xl font-extrabold uppercase leading-none text-ink-hi">{tx.name}</p>
          <p className="text-lg font-semibold text-ink-hi">{card.tournamentName}</p>
          <ul className="space-y-1 text-sm text-ink">
            <li>{tx.dates}{tx.place ? ` · ${tx.place}` : ''}</li>
            {card.groupName && <li>{t('rewards.withTeam', { team: card.groupName })}</li>}
            {card.tier === 'staff' && <li>{t('tournamentCards.titleLine', { title: tx.title, n: tx.draw })}</li>}
            {card.tier === 'mvp' && card.edition && <li>{t(`tournamentCards.edition.${card.edition}`)}{card.series >= 2 ? ` · ${t('tournamentCards.series', { count: card.series })}` : ''}</li>}
          </ul>
          <Button size="sm" variant="outline" className="gap-1.5" onClick={flip}><RotateCcw className="h-3.5 w-3.5" aria-hidden />{t('tournamentCards.flip')}</Button>
        </div>
      ) : (
        <div className="flex max-w-full items-center gap-3">
          <p className="min-w-0 truncate text-sm text-ink"><b className="text-ink-hi">{tx.name}</b> · {card.tournamentName}</p>
          <Button size="sm" variant="outline" className="shrink-0 gap-1.5" onClick={flip}><RotateCcw className="h-3.5 w-3.5" aria-hidden />{t('tournamentCards.flip')}</Button>
        </div>
      )}
    </div>
  )
}

/** The cards owned, by tier and rarity (the trophy room's summary column). Nothing while there is none. */
export function CardsBreakdown({ cards }: { cards: CardsState }) {
  const { t } = useTranslation()
  const ready = useTournamentCardsReady()
  if (!ready || !Array.isArray(cards) || cards.length === 0) return null
  const n = (f: (c: TournamentCard) => boolean) => cards.filter(f).length
  const rows: Array<[string, number]> = [
    [t('tournamentCards.tier.mvp'), n((c) => c.tier === 'mvp')],
    [t('tournamentCards.tier.participant'), n((c) => c.tier === 'participant')],
    ...(['mythique', 'epique', 'rare', 'commune'] as const).map((r) => [`${t('tournamentCards.tier.staff')} · ${t(`tournamentCards.rarity.${r}`)}`, n((c) => c.tier === 'staff' && c.rarity === r)] as [string, number]),
  ]
  return (
    <div data-testid="cards-breakdown">
      <p className="text-xs font-semibold uppercase tracking-wide text-brand">{t('tournamentCards.section')}</p>
      <ul className="mt-1.5 grid grid-cols-2 gap-1.5 text-xs">
        {rows.map(([k, v]) => (
          <li key={k} className="flex min-w-0 items-center justify-between gap-1 rounded border border-rule px-2 py-1">
            {/* Audit 10/12 (Divers): with the panel's scrollbar the cell is narrower; the label wraps instead of « Staff · Commu… ». */}<span className="min-w-0 leading-tight text-ink">{k}</span><b className="shrink-0 tabular-nums text-ink-hi">{v}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}
