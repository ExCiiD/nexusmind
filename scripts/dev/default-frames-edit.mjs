import fs from 'fs'
const root = 'D:/DEV/NexusMind/NexusMind/'
function rw(f, fn) { let s = fs.readFileSync(root + f, 'utf8'); const c = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); if (c) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(root + f, s) }
function rep(s, a, b) { if (!s.includes(a)) throw new Error('miss: ' + a.slice(0, 80)); return s.replace(a, b) }

fs.mkdirSync(root + 'src/assets/cards/default-frames', { recursive: true })
for (const n of ['ancien', 'asiatique', 'hextech']) fs.copyFileSync(root + `docs/design/refonte-ui/cadres-v3/defaut/${n}.svg`, root + `src/assets/cards/default-frames/${n}.svg`)

rw('src/lib/cardLookCore.ts', (s) => {
  s = rep(s, 'export interface CardLook {\n', "/** Lot 18 (02/12): the default frame of a card without an award frame, three thin liserés inside the card. Ancien is the default. */\nexport const DEFAULT_FRAMES = ['ancien', 'asiatique', 'hextech'] as const\nexport type DefaultFrameId = (typeof DEFAULT_FRAMES)[number]\n\nexport interface CardLook {\n  /** The frame of the cards that wear no award frame. */\n  defaultFrame: DefaultFrameId\n")
  s = rep(s, "export const DEFAULT_CARD_LOOK: CardLook = { background: 'topo',", "export const DEFAULT_CARD_LOOK: CardLook = { defaultFrame: 'ancien', background: 'topo',")
  s = rep(s, "  return {\n    background: (CARD_BACKGROUNDS", "  return {\n    defaultFrame: (DEFAULT_FRAMES as readonly unknown[]).includes(r.defaultFrame) ? (r.defaultFrame as DefaultFrameId) : d.defaultFrame,\n    background: (CARD_BACKGROUNDS")
  return s
})

rw('src/components/team/cardBackgrounds.ts', (s) => {
  s = rep(s, "export { default as scratchesUrl }", "import defaultAncien from '@/assets/cards/default-frames/ancien.svg'\nimport defaultAsiatique from '@/assets/cards/default-frames/asiatique.svg'\nimport defaultHextech from '@/assets/cards/default-frames/hextech.svg'\nexport { default as scratchesUrl }")
  s = rep(s, "const KEY = 'ascend_card_look'", "/** Lot 18: the default frames (viewBox 100 x 175 = the card, stretched to it). */\nexport const DEFAULT_FRAME_URLS: Record<DefaultFrameId, string> = { ancien: defaultAncien, asiatique: defaultAsiatique, hextech: defaultHextech }\n\nconst KEY = 'ascend_card_look'")
  return s
})
rw('src/components/team/cardBackgrounds.ts', (s) => {
  const m = s.match(/import \{([^}]*)\} from '@\/lib\/cardLookCore'/)
  if (!m) throw new Error('cardLookCore import')
  return s.replace(m[0], `import {${m[1].trimEnd()}, type DefaultFrameId } from '@/lib/cardLookCore'`)
})

rw('src/components/team/CardFrame.tsx', (s) => {
  s = rep(s, "import { CARD_FRAME_URLS } from './cardBackgrounds'", "import type { DefaultFrameId } from '@/lib/cardLookCore'\nimport { CARD_FRAME_URLS, DEFAULT_FRAME_URLS } from './cardBackgrounds'")
  return s + `
/**
 * Lot 18 (02/12): the default frame of a card without an award frame: thin liserés inside the card (Graphic's SVGs,
 * viewBox 100 x 175 stretched to the card). Never changes the card's size or the art; it reads below the award frames
 * (it is only drawn when there is none) and under the vertical name and the role.
 */
export function DefaultFrame({ frame }: { frame: DefaultFrameId }) {
  return <img aria-hidden alt="" draggable={false} src={DEFAULT_FRAME_URLS[frame]} data-default-frame={frame} className="pointer-events-none absolute inset-0 h-full w-full select-none" />
}
`
})

rw('src/pages/Team/PlayerCard.tsx', (s) => {
  s = rep(s, "function CardFront({ member, role, team, artChampion, artSkin = 0, frame, onFlip }: {", "function CardFront({ member, role, team, artChampion, artSkin = 0, plain, onFlip }: {")
  s = rep(s, "  frame: CardFrameId | null\n  /** Absent: the live preview", "  /** No award frame: the card wears the default frame of the player's choice (Lot 18). */\n  plain: boolean\n  /** Absent: the live preview")
  s = rep(s, "  const roleLabel = t(`team.roster.roles.${role}`, { defaultValue: role })\n  return (\n    <button", "  const roleLabel = t(`team.roster.roles.${role}`, { defaultValue: role })\n  const [look] = useCardLook()\n  return (\n    <button")
  s = rep(s, "      {/* Lot 9: the frame the player wears (none without data behind it). */}\n      {frame && <CardFrame frame={frame} />}", "      {/* Lot 18: the default frame, only on a card without an award frame. */}\n      {plain && <DefaultFrame frame={look.defaultFrame} />}")
  s = rep(s, "  const frame = awardFrame ? null : shownFrame(frames, frameChoice)\n", "")
  s = rep(s, "          frame={frame}\n", "          plain={!awardFrame}\n")
  return s
})
