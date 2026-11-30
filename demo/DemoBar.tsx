/**
 * Site demo label (docs/contracts/site-demo.md): always on screen, outside the app's own layout.
 * Top centre: the strip above the page titles is free on every screen (the sidebar's foot and the toasts are not).
 */
const COPY = {
  fr: { label: 'Démo · données fictives', note: 'Rien n’est envoyé, tout s’efface au rechargement.', leave: 'Quitter la démo' },
  en: { label: 'Demo · sample data', note: 'Nothing is sent, everything resets on reload.', leave: 'Leave the demo' },
}

export function DemoBar({ lang }: { lang: 'fr' | 'en' }) {
  const c = COPY[lang]
  const home = lang === 'en' ? '/en/' : '/'
  return (
    <div
      role="note"
      aria-label={c.label}
      style={{ position: 'fixed', left: '50%', top: 6, transform: 'translateX(-50%)', whiteSpace: 'nowrap', zIndex: 2147483000, display: 'flex', alignItems: 'center', gap: 12, padding: '4px 10px', borderRadius: 6, background: '#281F14', border: '1px solid #655746', color: '#DBD1C5', font: '500 13px/1.3 "Sofia Sans", system-ui, sans-serif' }}
    >
      <strong style={{ color: '#F3DE8C', fontWeight: 700 }}>{c.label}</strong>
      <span style={{ color: '#C0B4A6' }}>{c.note}</span>
      <a href={home} target="_top" style={{ color: '#F3ECE3', textDecoration: 'underline' }}>{c.leave}</a>
    </div>
  )
}
