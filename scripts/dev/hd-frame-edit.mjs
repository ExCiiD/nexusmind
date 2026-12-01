import fs from 'fs'
const root = 'D:/DEV/NexusMind/NexusMind/'
function rw(f, fn) { let s = fs.readFileSync(root + f, 'utf8'); const c = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); if (c) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(root + f, s) }
function rep(s, a, b) { if (!s.includes(a)) throw new Error('miss: ' + a.slice(0, 80)); return s.replace(a, b) }

const OPEN = {
  mvp: { l: 0.15, t: 0.1619, r: 0.1417, b: 0.1619 },
  grinder: { l: 0.2167, t: 0.1571, r: 0.2167, b: 0.1667 },
  addicted: { l: 0.1583, t: 0.1286, r: 0.175, b: 0.1905 },
  'mvp-grinder': { l: 0.1667, t: 0.2762, r: 0.1667, b: 0.219 },
  'mvp-addicted': { l: 0.15, t: 0.1619, r: 0.1417, b: 0.1619 },
  'grinder-addicted': { l: 0.2167, t: 0.1571, r: 0.2167, b: 0.1667 },
  triple: { l: 0.1917, t: 0.3143, r: 0.1917, b: 0.219 },
}

rw('src/components/team/AwardFrame.tsx', (s) => {
  const a = s.indexOf('/** `streak`: the longest')
  const b = s.indexOf('export interface FrameReach')
  s = s.slice(0, a) + `/**
 * Lot 15 corr. 8 (02/12): the HD frames (1080 x 1890 in docs/design/refonte-ui/cadres-v3/hd, 720 x 1260 here) are drawn as a
 * 9-slice around their measured opening (FRAME_OPENINGS, from scripts/dev/process-hd-frames.mjs, fractions of the frame box):
 * corners and edges at 70 % of their thickness (never more than the box allows: card + 10 % on the sides and below, a 0.3 card
 * width band above for crowns and wings), edges stretched along their length only, the opening 1 % of the card width (3 px at
 * 300) inside the card edge so the champion fills the card. Everything is in cqw (the card is a container; its height is 1.75
 * times its width), so the frame follows the card at any size. The frame never changes the slot of its card (RosterTab).
 */
export const FRAME_BOX = 0.1
/** The box above the card for crowns and wings, in card widths (the prototype's 90 px at 300). */
export const CROWN_BAND = 0.3
const THICKNESS = 0.7
const INSET = 1 // cqw
const SRC_W = 720
const SRC_H = 1260
// The frame box in cqw: 120 wide, 210 tall; the card sits at (10, 17.5), 100 x 175.
const FRAME_OPENINGS: Record<AwardFrameId, { l: number; t: number; r: number; b: number }> = ${JSON.stringify(OPEN).replace(/"([a-z]+)":/g, '$1:').replace(/"(mvp-grinder|mvp-addicted|grinder-addicted)":/g, "'$1':").replace(/,/g, ', ').replace(/\{/g, '{ ').replace(/\}/g, ' }').replace(/:\{/g, ': {')}

function slice9(frame: AwardFrameId) {
  const o = FRAME_OPENINGS[frame]
  // Border thickness in cqw: the opening's own margin x 0.7, capped by what the box allows around the card.
  const cap = { l: 10 + INSET, r: 10 + INSET, b: 17.5 + INSET, t: 17.5 + INSET + CROWN_BAND * 100 }
  const own = { l: o.l * 120, r: o.r * 120, t: o.t * 210, b: o.b * 210 }
  const dst = { l: Math.min(own.l * THICKNESS, cap.l), r: Math.min(own.r * THICKNESS, cap.r), t: Math.min(own.t * THICKNESS, cap.t), b: Math.min(own.b * THICKNESS, cap.b) }
  return {
    dst,
    src: { l: Math.round(o.l * SRC_W), r: Math.round(o.r * SRC_W), t: Math.round(o.t * SRC_H), b: Math.round(o.b * SRC_H) },
  }
}

export function AwardFrame({ frame, streak = 0 }: { frame: AwardFrameId; streak?: number }) {
  const url = AWARD_FRAME_URLS[frame]
  const { dst, src } = slice9(frame)
  // The 9-slice box, relative to the frame box (which starts 10 / 17.5 cqw before the card).
  const left = 10 + INSET - dst.l
  const top = 17.5 + INSET - dst.t
  const box: React.CSSProperties = {
    position: 'absolute',
    boxSizing: 'border-box',
    left: \`\${left}cqw\`,
    top: \`\${top}cqw\`,
    width: \`\${100 - 2 * INSET + dst.l + dst.r}cqw\`,
    height: \`\${175 - 2 * INSET + dst.t + dst.b}cqw\`,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderWidth: \`\${dst.t}cqw \${dst.r}cqw \${dst.b}cqw \${dst.l}cqw\`,
    borderImageSource: \`url("\${url}")\`,
    borderImageSlice: \`\${src.t} \${src.r} \${src.b} \${src.l}\`,
    borderImageRepeat: 'stretch',
  }
  return (
    <div aria-hidden data-award-frame={frame} data-flame-streak={streak >= 1 ? streak : undefined} className="pointer-events-none absolute inset-[-10%]">
      <div className="absolute inset-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)]">
        <div style={box} className="select-none" />
        {/* The MVP's sweeping light, on every frame that includes the MVP, masked by the same 9-slice. */}
        {frame.startsWith('mvp') || frame === 'triple' ? (
          <div
            className="card-motion animate-[card-sheen_4.8s_ease-in-out_infinite] mix-blend-plus-lighter"
            style={{
              ...box,
              borderImageSource: undefined,
              borderImageSlice: undefined,
              borderImageRepeat: undefined,
              WebkitMaskBoxImage: \`url("\${url}") \${src.t} \${src.r} \${src.b} \${src.l} / \${dst.t}cqw \${dst.r}cqw \${dst.b}cqw \${dst.l}cqw stretch\`,
              backgroundImage: 'linear-gradient(105deg, transparent 38%, rgba(255,246,214,0) 43%, rgba(255,246,214,0.95) 50%, rgba(255,246,214,0) 57%, transparent 62%)',
              backgroundSize: '320% 100%',
              backgroundRepeat: 'no-repeat',
            }}
          />
        ) : null}
      </div>
    </div>
  )
}

` + s.slice(b)
  s = rep(s, "  if (!frame) return { x: 0, top: 0, bottom: 0 }\n  if (streak < 1) return { x: FRAME_BOX, top: FRAME_BOX, bottom: FRAME_BOX }\n  // The streak fire licks the frame's outline (LobbyFlames): its reach past it, at the longest streak.\n  return { x: FRAME_BOX + FLAME_REACH.x, top: FRAME_BOX + FLAME_REACH.top / 1.75, bottom: FRAME_BOX + FLAME_REACH.bottom / 1.75 }",
    "  if (!frame) return { ...SLOT_RESERVE }\n  if (streak < 1) return { ...SLOT_RESERVE }\n  // The streak fire licks the frame's outline (LobbyFlames): its reach past it, at the longest streak.\n  return { x: FRAME_BOX + FLAME_REACH.x, top: Math.max(SLOT_RESERVE.top, FRAME_BOX + FLAME_REACH.top / 1.75), bottom: FRAME_BOX + FLAME_REACH.bottom / 1.75 }")
  s = rep(s, "export interface FrameReach {", "/** What every Lobby slot reserves around its card, framed or not (so all slots are identical): the frame box on the sides and below, the crown band above (in card heights on top and below). */\nexport const SLOT_RESERVE: { x: number; top: number; bottom: number } = { x: FRAME_BOX, top: (FRAME_BOX * 1.75 + CROWN_BAND) / 1.75, bottom: FRAME_BOX }\n\nexport interface FrameReach {")
  s = rep(s, " * the fire past the frame's outline too (FLAME_REACH). No award frame: 0 (the status frames are drawn inside the card). The Lobby\n * gives each card this much room, so two frames never touch (RosterTab).", " * the fire past the frame's outline too (FLAME_REACH). A card without a frame reserves the same (SLOT_RESERVE): the Lobby takes\n * the largest reach of its cards for EVERY slot, so all slots are identical and the gaps equal (RosterTab).")
  return s
})

rw('src/pages/Team/RosterTab.tsx', (s) => {
  s = rep(s, "  const deepest = Math.max(0, ...slots.map((x) => x.reach.bottom))\n", "  const deepest = Math.max(0, ...slots.map((x) => x.reach.bottom))\n  /** One reserve for every slot (framed or not): the largest of the Lobby, so all the slots are the same size and the gaps equal. */\n  const reserve = { x: Math.max(SLOT_RESERVE.x, ...slots.map((x) => x.reach.x)), top: Math.max(SLOT_RESERVE.top, ...slots.map((x) => x.reach.top)) }\n")
  s = rep(s, "          {slots.map(({ key, node, reach }) => (\n            <div\n              key={key}\n", "          {slots.map(({ key, node }) => (\n            <div\n              key={key}\n              data-slot\n")
  s = rep(s, "calc(${(reach.top * 1.75).toFixed(3)} * var(--card-w)) calc(${reach.x.toFixed(3)} * var(--card-w))", "calc(${(reserve.top * 1.75).toFixed(3)} * var(--card-w)) calc(${reserve.x.toFixed(3)} * var(--card-w))")
  s = rep(s, "import { frameReach, type FrameReach } from '@/components/team/AwardFrame'", "import { frameReach, SLOT_RESERVE, type FrameReach } from '@/components/team/AwardFrame'")
  return s
})
