/**
 * 05/12 (DECISIONS « Annonce hebdo des cadres par le bot Discord »; user, after the first text-only post: « il faut que
 * le bot affiche les cartes des joueurs cités avec les bons cadres »): when the group's last completed week has
 * winners whose card is not stored yet, this Lobby draws them, one after the other, off screen: the frame of the
 * awards each won, with that player's own shared look (their background, liseré…), and sends each to the main
 * process, which renders it as a PNG and stores it for the Discord bot (electron/main/ipc/awardCard.ipc.ts). Any member
 * of the group can draw them, so the cards are there even when a winner never opens the app. Nothing visible; desktop
 * only; one attempt per card and session; a failure leaves the bot's text-only post.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AwardKind } from '@/lib/ipc'
import { AWARD_CARD_SIZE } from '@/lib/awardAnnouncementCore'
import { appStylesheet, posterMarkup } from '@/components/lft/exportPoster'

const tried = new Set<string>()
/** Pictures in CSS backgrounds have no load event: a short settle after the <img>s. */
const SETTLE_MS = 1500

type Card = { puuid: string; kinds: AwardKind[] }

export function AwardCardUploader({ teamId, renderCard }: { teamId: string; renderCard: (puuid: string, kinds: AwardKind[]) => ReactNode }) {
  const [queue, setQueue] = useState<Card[]>([])
  const boxRef = useRef<HTMLDivElement>(null)
  const current = queue[0] ?? null
  const node = current ? renderCard(current.puuid, current.kinds) : null

  useEffect(() => {
    const ask = window.api.teamAwardCardPending
    if (!ask || !window.api.teamAwardCardUpload) return
    let alive = true
    ask(teamId).then((p) => {
      if (!alive || !p) return
      setQueue(p.cards.filter((c) => !tried.has(`${teamId}|${p.weekKey}|${c.puuid}`)).map((c) => {
        tried.add(`${teamId}|${p.weekKey}|${c.puuid}`)
        return c
      }))
    }).catch(() => { /* no card this time */ })
    return () => { alive = false }
  }, [teamId])

  useEffect(() => {
    if (!current) return
    let alive = true
    const next = () => { if (alive) setQueue((q) => q.slice(1)) }
    // A winner no longer on this roster: nothing to draw here.
    if (!node) { next(); return () => { alive = false } }
    void (async () => {
      const box = boxRef.current
      if (!box) { next(); return }
      await Promise.all(Array.from(box.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)))
      await new Promise((r) => setTimeout(r, SETTLE_MS))
      if (!alive || !boxRef.current) return
      try {
        await window.api.teamAwardCardUpload?.({ teamId, puuid: current.puuid, markup: posterMarkup(boxRef.current), css: appStylesheet() })
      } catch { /* the bot posts the text alone */ }
      next()
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per card of the queue
  }, [current?.puuid, teamId])

  if (!current || !node) return null
  return (
    <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0" style={{ width: AWARD_CARD_SIZE.width, height: AWARD_CARD_SIZE.height }}>
      <div ref={boxRef} data-award-card style={{ width: AWARD_CARD_SIZE.width, height: AWARD_CARD_SIZE.height }}>
        {node}
      </div>
    </div>
  )
}
