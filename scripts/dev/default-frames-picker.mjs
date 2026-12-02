import fs from 'fs'
const root = 'D:/DEV/NexusMind/NexusMind/'
function rw(f, fn) { let s = fs.readFileSync(root + f, 'utf8'); const c = s.includes('\r\n'); s = fn(s.replace(/\r\n/g, '\n')); if (c) s = s.replace(/\n/g, '\r\n'); fs.writeFileSync(root + f, s) }
function rep(s, a, b) { if (!s.includes(a)) throw new Error('miss: ' + a.slice(0, 80)); return s.replace(a, b) }

rw('src/components/team/CardLookButton.tsx', (s) => {
  s = rep(s, "import { CARD_BACKGROUNDS, CARD_LOOK_LIMITS,", "import { CARD_BACKGROUNDS, CARD_LOOK_LIMITS, DEFAULT_FRAMES,")
  s = rep(s, "import { CARD_PATTERN_URLS, scratchesUrl, useCardFrameChoice, useCardLook } from './cardBackgrounds'\nimport { RANK_TINTS, RANK_TINT_STRENGTH, shownFrame, type CardFrameId } from '@/lib/cardFrameCore'\nimport { CardFrame } from './CardFrame'", "import { CARD_PATTERN_URLS, scratchesUrl, useCardLook } from './cardBackgrounds'\nimport { RANK_TINTS, RANK_TINT_STRENGTH, type CardFrameId } from '@/lib/cardFrameCore'\nimport { DefaultFrame } from './CardFrame'")
  s = rep(s, "export function CardLookButton({ myFrames = [], rankTier = null }: { myFrames?: CardFrameId[]; rankTier?: string | null }) {", "export function CardLookButton({ rankTier = null }: { /** Kept for the callers: the status frames are no longer drawn (Lot 18). */ myFrames?: CardFrameId[]; rankTier?: string | null }) {")
  s = rep(s, "  const [frameChoice, setFrameChoice] = useCardFrameChoice()\n  const worn = shownFrame(myFrames, frameChoice)\n", "")
  const a = s.indexOf("          <section>\n            <h4 className=\"mb-1 text-[13px] font-semibold text-ink-hi\">{t('team.cardLook.frame')}</h4>")
  const b = s.indexOf("          <section className=\"space-y-2 rounded-lg border border-hextech-border-dim p-3\">", a)
  if (a < 0 || b < 0) throw new Error('frame section')
  s = s.slice(0, a) + `          <section>
            <h4 className="mb-1 text-[13px] font-semibold text-ink-hi">{t('team.cardLook.defaultFrame.title')}</h4>
            <p className="mb-2 text-xs text-ink-low">{t('team.cardLook.defaultFrame.hint')}</p>
            <div role="radiogroup" aria-label={t('team.cardLook.defaultFrame.title')} className="flex flex-wrap gap-2">
              {DEFAULT_FRAMES.map((id) => (
                <button key={id} type="button" role="radio" aria-checked={look.defaultFrame === id} onClick={() => update({ defaultFrame: id })}
                  className={cn('flex w-[5.5rem] flex-col items-center gap-1 rounded-lg border-2 p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-link', look.defaultFrame === id ? 'border-brand' : 'border-transparent hover:border-rule-strong')}>
                  <span className="relative block aspect-[4/7] w-14 overflow-hidden rounded-[3px] bg-[#120b19]"><DefaultFrame frame={id} /></span>
                  <span className="w-full truncate text-center text-xs text-ink">{t(\`team.cardLook.defaultFrame.\${id}\`)}</span>
                </button>
              ))}
            </div>
          </section>

` + s.slice(b)
  return s
})

const add = {
  'src/i18n/locales/fr.json': { title: 'Cadre par défaut', hint: 'Pour les cartes sans cadre de récompense : un liseré fin, à l’intérieur de la carte.', ancien: 'Ancien liseré', asiatique: 'Asiatique', hextech: 'Hextech' },
  'src/i18n/locales/en.json': { title: 'Default frame', hint: 'For cards without an award frame: a thin line inside the card.', ancien: 'Classic line', asiatique: 'Asian', hextech: 'Hextech' },
}
for (const [f, v] of Object.entries(add)) {
  rw(f, (s) => {
    const i = s.indexOf('"cardLook": {')
    const j = s.indexOf('\n', i)
    const ind = s.slice(j + 1).match(/^ */)[0]
    return s.slice(0, j + 1) + `${ind}"defaultFrame": ${JSON.stringify(v)},\n` + s.slice(j + 1)
  })
}
