import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PenLine, ScrollText, X } from 'lucide-react'
import { ChampIcon } from '@/components/analyst/shared'
import { useAllChampions } from '@/hooks/useAllChampions'
import { matchupSheetMissing, type MatchupRow } from '@/lib/matchupBoardCore'
import { MatchupEditor } from './MatchupEditor'
import { useItemName } from './TimingRow'
import { useRuneIndex } from './RuneBits'
import { useMatchupData, useRuneTree } from './useMatchupData'
import { timingWindows, windowReached, type MatchupReviewTimeline, type TimingWindow } from '@/lib/matchupTimingCore'

export type TimingAnswer = 'yes' | 'partly' | 'no'

/**
 * « Fiches matchup » in review (DECISIONS 10/12): the game's lane matchup, the card's strong-timing windows (game
 * seconds, for the player's timeline) and the question when playback reaches one. `gameId` null (orphan recording, a
 * clip): nothing. `feed(gameSec)` is called with the playback time; the question pauses nothing by itself.
 */
export function useMatchupReview(gameId: string | null) {
  const { t } = useTranslation()
  const { champions } = useAllChampions()
  const [ctx, setCtx] = useState<{ timeline: MatchupReviewTimeline; card: MatchupRow | null } | null>(null)
  const [asking, setAsking] = useState<TimingWindow | null>(null)
  const answered = useRef(new Set<number>())
  const prev = useRef<number | null>(null)

  useEffect(() => {
    setCtx(null); setAsking(null); answered.current = new Set(); prev.current = null
    if (!gameId || typeof window.api?.matchupsReviewContext !== 'function') return
    let alive = true
    window.api.matchupsReviewContext(gameId).then((c) => { if (alive) setCtx(c) }).catch(() => {})
    return () => { alive = false }
  }, [gameId])

  const nameOf = useCallback((k: string | null) => (k ? champions.find((c) => c.key === k)?.name ?? k : ''), [champions])
  const windows = useMemo(() => (ctx?.card ? timingWindows(ctx.card.content.timings, { me: ctx.timeline.me, them: ctx.timeline.them }, ctx.timeline.gameEndSec) : []), [ctx])
  const itemName = useItemName()
  const labelOf = useCallback((w: TimingWindow) => (w.kind === 'level' ? t('matchups.review.level', { n: w.level }) : (w.itemId != null && itemName(w.itemId)) || w.label), [t, itemName])
  const barWindows = useMemo(() => windows.map((w) => ({
    startSec: w.startSec, endSec: w.endSec, tone: w.who,
    label: t(`matchups.review.windowLabel.${w.who}`, { what: labelOf(w), name: nameOf(ctx?.timeline.opponent ?? null) }),
  })), [windows, t, labelOf, nameOf, ctx])

  /** The playback time (game seconds): opens the question when it just reached a window. Returns the window opened. */
  const feed = useCallback((gameSec: number): TimingWindow | null => {
    const before = prev.current
    prev.current = gameSec
    if (before == null || asking) return null
    const w = windowReached(before, gameSec, windows, answered.current)
    if (w) setAsking(w)
    return w
  }, [windows, asking])

  /** The note the answer leaves in the review (« Fiche matchup · lvl 4 (mon timing fort) : oui, j'en ai profité »). */
  const answer = useCallback((a: TimingAnswer | null): string | null => {
    const w = asking
    setAsking(null)
    if (!w) return null
    answered.current.add(w.index)
    if (!a) return null
    return t('matchups.review.note', { what: labelOf(w), whose: t(`matchups.review.whose.${w.who}`, { name: nameOf(ctx?.timeline.opponent ?? null) }), answer: t(`matchups.review.answer.${w.who === 'them' ? 'them' : 'me'}.${a}`) })
  }, [asking, t, labelOf, nameOf, ctx])

  /** The card was just written from the review: windows and the offer follow at once. */
  const setCard = useCallback((card: MatchupRow | null) => setCtx((c) => (c ? { ...c, card } : c)), [])
  const missing = !!ctx && matchupSheetMissing(ctx.timeline.lane, ctx.timeline.opponent, ctx.card)

  return { ctx, windows, barWindows, asking, feed, answer, labelOf, nameOf, setCard, missing }
}

/** The question card over the video (inside its frame), with three quick answers and a close. */
export function MatchupTimingPrompt({ window: w, opponent, champion, label, opponentName, onAnswer }: {
  window: TimingWindow
  champion: string
  opponent: string | null
  label: string
  opponentName: string
  onAnswer: (a: TimingAnswer | null) => void
}) {
  const { t } = useTranslation()
  const them = w.who === 'them'
  return (
    <div role="dialog" aria-label={t('matchups.review.title')} data-testid="matchup-timing-prompt"
      className="flex flex-col gap-2 rounded-lg border border-rule-strong bg-surface/95 p-3 text-left shadow-[0_8px_24px_rgb(0_0_0/.45)]">
      <div className="flex items-center gap-2">
        <ScrollText className="h-4 w-4 shrink-0 text-brand" aria-hidden />
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.review.title')}</span>
        <span className="ml-auto flex items-center gap-1">
          <ChampIcon championKey={champion} size={20} />
          {opponent && <><span className="text-[10px] text-ink-low">vs</span><ChampIcon championKey={opponent} size={20} /></>}
        </span>
        <button type="button" onClick={() => onAnswer(null)} aria-label={t('common.close')} className="rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-4 w-4" /></button>
      </div>
      <p className="text-sm font-semibold leading-snug text-ink-hi">
        {them ? t('matchups.review.questionThem', { what: label, name: opponentName }) : t('matchups.review.question', { what: label })}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {(['yes', 'partly', 'no'] as const).map((a) => (
          <button key={a} type="button" onClick={() => onAnswer(a)} data-testid={`timing-answer-${a}`}
            className="rounded-md border border-rule px-2.5 py-1 text-xs font-semibold text-ink-hi hover:border-brand hover:bg-raised">
            {t(`matchups.review.answer.${them ? 'them' : 'me'}.${a}`)}
          </button>
        ))}
      </div>
    </div>
  )
}

const dismissKey = (gameId: string) => `ascend:matchups:fill-later:${gameId}`

/**
 * User 10/12: « tu n'as pas rempli de fiche sur ce matchup, veux-tu la remplir maintenant ? » — shown in the review of a
 * game whose lane matchup has no card (or an empty one). « Remplir maintenant » opens the card's editor right here;
 * « Plus tard » hides the offer for this game. Saving updates the review at once (strong-timing windows included).
 */
export function MatchupFillOffer({ gameId, review }: { gameId: string; review: ReturnType<typeof useMatchupReview> }) {
  const { t } = useTranslation()
  const styles = useRuneTree()
  const index = useRuneIndex(styles)
  const { pages, reload } = useMatchupData()
  const [later, setLater] = useState(() => { try { return localStorage.getItem(dismissKey(gameId)) === '1' } catch { return false } })
  const [editing, setEditing] = useState(false)
  const tl = review.ctx?.timeline
  if (!tl || !tl.lane || !tl.opponent || typeof window.api?.matchupsSave !== 'function') return null
  const lane = tl.lane, opponent = tl.opponent
  const showOffer = review.missing && !later && !review.asking
  const dismiss = () => { setLater(true); try { localStorage.setItem(dismissKey(gameId), '1') } catch { /* this visit only */ } }
  return (
    <>
      {showOffer && (
        <div role="dialog" aria-label={t('matchups.fillOffer.title')} data-testid="matchup-fill-offer"
          className="flex flex-col gap-2 rounded-lg border border-rule-strong bg-surface/95 p-3 text-left shadow-[0_8px_24px_rgb(0_0_0/.45)]">
          <div className="flex items-center gap-2">
            <ScrollText className="h-4 w-4 shrink-0 text-brand" aria-hidden />
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink-low">{t('matchups.fillOffer.title')}</span>
            <span className="ml-auto flex items-center gap-1">
              <ChampIcon championKey={tl.champion} size={20} /><span className="text-[10px] text-ink-low">vs</span><ChampIcon championKey={opponent} size={20} />
            </span>
            <button type="button" onClick={dismiss} aria-label={t('common.close')} className="rounded p-0.5 text-ink-low hover:text-ink-hi"><X className="h-4 w-4" /></button>
          </div>
          <p className="text-sm font-semibold leading-snug text-ink-hi">{t('matchups.fillOffer.question', { champion: review.nameOf(tl.champion), opponent: review.nameOf(opponent) })}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setEditing(true)} data-testid="matchup-fill-now"
              className="flex items-center gap-1.5 rounded-md bg-brand px-2.5 py-1 text-xs font-semibold text-brand-on hover:brightness-110">
              <PenLine className="h-3.5 w-3.5" />{t('matchups.fillOffer.now')}
            </button>
            <button type="button" onClick={dismiss} className="rounded-md border border-rule px-2.5 py-1 text-xs font-semibold text-ink-hi hover:bg-raised">{t('matchups.fillOffer.later')}</button>
          </div>
        </div>
      )}
      {editing && (
        <MatchupEditor open onOpenChange={(v) => { if (!v) setEditing(false) }} champion={tl.champion} lane={lane}
          opponent={opponent} opponentName={review.nameOf(opponent)} row={review.ctx?.card ?? null} pages={pages} styles={styles} index={index}
          onSaved={(r) => review.setCard(r)} onDeleted={() => review.setCard(null)} onPagesChange={() => void reload()} />
      )}
    </>
  )
}
