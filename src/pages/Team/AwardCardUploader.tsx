/**
 * 05/12 (DECISIONS « Annonce hebdo des cadres par le bot Discord »): when the signed-in player won an award of their
 * group's last completed week, their Lobby draws their own card once, off screen (the frame of that week's awards, the
 * background and liseré they chose: those live on this PC only), and sends it to the main process, which renders it
 * as a PNG and stores it for the Discord bot's announcement (electron/main/ipc/awardCard.ipc.ts). Nothing visible;
 * desktop only; one attempt per week and session; any failure just leaves the bot's text-only post.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AwardKind } from '@/lib/ipc'
import { AWARD_CARD_SIZE } from '@/lib/awardAnnouncementCore'
import { appStylesheet, posterMarkup } from '@/components/lft/exportPoster'

const tried = new Set<string>()
/** Pictures in CSS backgrounds have no load event: a short settle after the <img>s. */
const SETTLE_MS = 1500

export function AwardCardUploader({ teamId, renderCard }: { teamId: string; renderCard: (kinds: AwardKind[]) => ReactNode }) {
  const [pending, setPending] = useState<{ weekKey: string; kinds: AwardKind[] } | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const ask = window.api.teamAwardCardPending
    if (!ask || !window.api.teamAwardCardUpload) return
    let alive = true
    ask(teamId).then((p) => {
      if (alive && p && !tried.has(`${teamId}|${p.weekKey}`)) setPending(p)
    }).catch(() => { /* no card this time */ })
    return () => { alive = false }
  }, [teamId])

  useEffect(() => {
    if (!pending) return
    const key = `${teamId}|${pending.weekKey}`
    tried.add(key)
    let alive = true
    void (async () => {
      const box = boxRef.current
      if (!box) return
      await Promise.all(Array.from(box.querySelectorAll('img')).map((img) => img.decode().catch(() => undefined)))
      await new Promise((r) => setTimeout(r, SETTLE_MS))
      if (!alive || !boxRef.current) return
      try {
        await window.api.teamAwardCardUpload?.({ teamId, markup: posterMarkup(boxRef.current), css: appStylesheet() })
      } catch { /* the bot posts the text alone */ }
      if (alive) setPending(null)
    })()
    return () => { alive = false }
  }, [pending, teamId])

  if (!pending) return null
  return (
    <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0" style={{ width: AWARD_CARD_SIZE.width, height: AWARD_CARD_SIZE.height }}>
      <div ref={boxRef} data-award-card style={{ width: AWARD_CARD_SIZE.width, height: AWARD_CARD_SIZE.height }}>
        {renderCard(pending.kinds)}
      </div>
    </div>
  )
}
