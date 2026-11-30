import { useEffect, useState } from 'react'

/**
 * Site demo (docs/contracts/site-demo.md § 3): the record player plays a dark 35 KB clip, not a game. A label over
 * the video says so. It follows the <video> box from outside the app's tree (fixed, no pointer events), so the
 * player's own DOM is untouched.
 */
const COPY = { fr: 'Vidéo non incluse dans la démo', en: 'Video not included in the demo' }

export function VideoNotice({ lang }: { lang: 'fr' | 'en' }) {
  const [box, setBox] = useState<DOMRect | null>(null)
  useEffect(() => {
    const tick = () => {
      const v = document.querySelector('video')
      const r = v?.getBoundingClientRect()
      setBox((prev) => (r && r.width > 80 && r.height > 60 ? (prev && prev.x === r.x && prev.y === r.y && prev.width === r.width && prev.height === r.height ? prev : r) : null))
    }
    tick()
    const id = window.setInterval(tick, 400)
    window.addEventListener('resize', tick)
    return () => { window.clearInterval(id); window.removeEventListener('resize', tick) }
  }, [])
  if (!box) return null
  return (
    <div
      aria-hidden
      style={{ position: 'fixed', left: box.x, top: box.y, width: box.width, height: box.height, display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', zIndex: 40 }}
    >
      <span style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #655746', background: '#1C150C', color: '#C0B4A6', font: '500 14px/1.3 "Sofia Sans", system-ui, sans-serif' }}>{COPY[lang]}</span>
    </div>
  )
}
