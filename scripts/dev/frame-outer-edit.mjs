import fs from 'fs'
const root = 'D:/DEV/NexusMind/NexusMind/'
function rw(f, fn) { let s = fs.readFileSync(root + f, 'utf8'); const c = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); if (c) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(root + f, s) }
function rep(s, a, b) { if (!s.includes(a)) throw new Error('miss: ' + a.slice(0, 80)); return s.replace(a, b) }

rw('src/components/team/AwardFrame.tsx', (s) => {
  // geometry: the frame's OUTER edge is the card's edge; crowns overflow upward only
  const a = s.indexOf('function slice9(')
  const b = s.indexOf('export function AwardFrame(')
  s = s.slice(0, a) + `function slice9(frame: AwardFrameId) {
  const o = FRAME_OPENINGS[frame]
  // Border thickness in cqw: the opening's own margin x 0.7 (Lot 15 corr. 8).
  const own = { l: o.l * 120, r: o.r * 120, t: o.t * 210, b: o.b * 210 }
  const dst = { l: own.l * THICKNESS, r: own.r * THICKNESS, t: own.t * THICKNESS, b: own.b * THICKNESS }
  // The top border is as thick as the sides inside the card; what is thicker (crown, wings) overflows ABOVE the card.
  const over = Math.max(0, dst.t - dst.l)
  return {
    dst,
    over,
    src: { l: Math.round(o.l * SRC_W), r: Math.round(o.r * SRC_W), t: Math.round(o.t * SRC_H), b: Math.round(o.b * SRC_H) },
  }
}

/**
 * Lot 17 follow-up (02/12): the frame's OUTER edge is the card's edge, so a framed card is exactly as big as a bare one. The art
 * (and the name, the badges) shrink to the frame's opening: this is its inset from the card, in cqw (card = 100 wide, 175 tall).
 */
export function frameArtInset(frame: AwardFrameId): { l: number; r: number; t: number; b: number } {
  const { dst } = slice9(frame)
  return { l: dst.l, r: dst.r, t: dst.l, b: dst.b }
}

/** The fire's outline of a framed card, in % of the frame box (LobbyFlames): the frame's outer edge, the card's edge. */
export function frameOutline(frame: AwardFrameId): { x0: number; y0: number; x1: number; y1: number } {
  const { over } = slice9(frame)
  return { x0: (10 / 120) * 100, x1: (110 / 120) * 100, y0: ((17.5 - over) / 210) * 100, y1: ((17.5 + 175) / 210) * 100 }
}

` + s.slice(b)
  s = rep(s, "  const { dst, src } = slice9(frame)\n  // The 9-slice box, relative to the frame box (which starts 10 / 17.5 cqw before the card).\n  const left = 10 + INSET - dst.l\n  const top = 17.5 + INSET - dst.t\n",
    "  const { dst, src, over } = slice9(frame)\n  const o = frameOutline(frame)\n  // The 9-slice box, relative to the frame box (which starts 10 / 17.5 cqw before the card): outer edge = the card's edge.\n  const left = 10\n  const top = 17.5 - over\n")
  s = rep(s, "    width: `${100 - 2 * INSET + dst.l + dst.r}cqw`,\n    height: `${175 - 2 * INSET + dst.t + dst.b}cqw`,", "    width: '100cqw',\n    height: `${175 + over}cqw`,")
  s = rep(s, 'data-flame-streak={streak >= 1 ? streak : undefined} className', 'data-flame-streak={streak >= 1 ? streak : undefined} data-outline={`${o.x0},${o.y0},${o.x1},${o.y1}`} className')
  s = s.replace('const INSET = 1 // cqw\n', '')
  s = s.replace(/ \* corners and edges at 70 %[\s\S]*?\*\/\nexport const FRAME_BOX/, ` * corners and edges at 70 % of their thickness, edges stretched along their length only. Since 02/12 the OUTER edge of the frame is the
 * card's edge (every card has the same outer size, framed or not); crowns and wings overflow above, into the band every slot
 * reserves; the art shrinks to the opening (frameArtInset). Everything is in cqw (the card is a container; its height is 1.75
 * times its width), so the frame follows the card at any size.
 */
export const FRAME_BOX`)
  return s
})

rw('src/components/team/LobbyFlames.tsx', (s) => {
  s = rep(s, "    const o = DEFAULT_OUTLINE\n", "    const od = el.dataset.outline?.split(',').map(Number)\n    const o = od && od.length === 4 && od.every(Number.isFinite) ? { x0: od[0], y0: od[1], x1: od[2], y1: od[3] } : DEFAULT_OUTLINE\n")
  return s
})

rw('src/pages/Team/PlayerCard.tsx', (s) => {
  s = rep(s, "import { AwardFrame } from '@/components/team/AwardFrame'", "import { AwardFrame, frameArtInset } from '@/components/team/AwardFrame'")
  s = rep(s, "  const flameFallback = useFlameFallback()\n", "  const flameFallback = useFlameFallback()\n  // With an award frame the art shrinks to the frame's opening: the card's outer size is the same as a bare card's.\n  const inset = awardFrame ? frameArtInset(awardFrame) : null\n")
  s = rep(s, "          {awardFrame && <AwardFrame frame={awardFrame} streak={streak} />}\n          <CardName name={member.displayName.trim() || member.ign || '?'} />\n          <AwardBadges holders={holders} totals={totals} />",
    "          {awardFrame && <AwardFrame frame={awardFrame} streak={streak} />}\n          <Inset inset={inset}>\n            <CardName name={member.displayName.trim() || member.ign || '?'} />\n            <AwardBadges holders={holders} totals={totals} />\n          </Inset>")
  s = rep(s, "      front={(\n        <CardFront\n          member={member}\n          role={role}\n          team={team}\n          artChampion={artChampion}\n          artSkin={artSkin}\n          frame={frame}\n          onFlip={preview ? undefined : () => setTurned(true)}\n        />\n      )}",
    "      front={(\n        <Inset inset={inset}>\n          <CardFront\n            member={member}\n            role={role}\n            team={team}\n            artChampion={artChampion}\n            artSkin={artSkin}\n            frame={frame}\n            onFlip={preview ? undefined : () => setTurned(true)}\n          />\n        </Inset>\n      )}")
  s = rep(s, "/**\n * The weekly awards won, bottom left of the front.", "/** The box a framed card's art lives in: the frame's opening (inset in cqw of the card), a size container of its own so the art scales with it. No inset: the content as is. */\nfunction Inset({ inset, children }: { inset: { l: number; r: number; t: number; b: number } | null; children: ReactNode }) {\n  if (!inset) return <>{children}</>\n  return <div className=\"absolute [container-type:inline-size]\" style={{ left: `${inset.l}cqw`, right: `${inset.r}cqw`, top: `${inset.t}cqw`, bottom: `${inset.b}cqw` }}>{children}</div>\n}\n\n/**\n * The weekly awards won, bottom left of the front.")
  return s
})

// slots: the top band for crowns, the same for every card; the sides and below need nothing but the gap now
rw('src/components/team/AwardFrame.tsx', (s) => {
  s = rep(s, "{ x: FRAME_BOX + 0.05, top: (FRAME_BOX * 1.75 + CROWN_BAND) / 1.75, bottom: FRAME_BOX + 0.05 }", "{ x: 0.03, top: CROWN_BAND / 1.75, bottom: 0.03 }")
  return s
})
