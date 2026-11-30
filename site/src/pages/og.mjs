/**
 * The link-preview card (1200 × 630), one per language. build.mjs writes it
 * to site/.cache/og-<lang>.html; `npm run site:og` photographs it with the
 * repo's own Electron into site/public/assets/og-<lang>.png.
 *
 * Refonte v2: the Or palette, Big Shoulders for the logo and the headline, Sofia Sans for the rest,
 * and the one drawing that belongs to the product: a gold curve with its three glyphs.
 */
import { tx } from '../lib/html.mjs'
import { brandMark } from '../lib/mark.mjs'

export function ogCard(c, fontsUrl) {
  const L = c.lang
  return `<!doctype html>
<html lang="${L}">
<head>
<meta charset="utf-8">
<style>
@font-face { font-family: 'Big Shoulders Display'; src: url('${fontsUrl}/big-shoulders-display.woff2') format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'Sofia Sans'; src: url('${fontsUrl}/sofia-sans-latin.woff2') format('woff2'); font-weight: 1 1000; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; overflow: hidden; background: #110C07; color: #F3ECE3; }
body { position: relative; font-family: 'Sofia Sans', sans-serif; -webkit-font-smoothing: antialiased; }
.top { position: absolute; left: 72px; right: 72px; top: 56px; display: flex; justify-content: space-between; align-items: center; }
.brand { display: flex; align-items: center; gap: 12px; font: 800 40px/1 'Big Shoulders Display', sans-serif; }
.brand-mark { width: 46px; height: 46px; margin-top: -6px; }
.ver { font: 600 20px/1 'Sofia Sans', sans-serif; color: #C0B4A6; }
h1 { position: absolute; left: 72px; top: 150px; width: 720px; font: 800 92px/0.98 'Big Shoulders Display', sans-serif; }
h1 span { display: block; }
p { position: absolute; left: 72px; bottom: 60px; width: 640px; font-size: 26px; line-height: 1.4; color: #DBD1C5; }
.curve { position: absolute; right: 72px; top: 170px; width: 300px; height: 300px; }
</style>
</head>
<body>
<div class="top"><span class="brand">${brandMark({ trunk: '#F3ECE3', burst: '#F3DE8C' })}Ascend</span><span class="ver">${tx(c.brandNote, L)}</span></div>
<h1>${c.hero.title.map((s) => `<span>${tx(s, L)}</span>`).join('')}</h1>
<p>${tx(c.meta.ogDescription, L)}</p>
<svg class="curve" viewBox="0 0 300 300" aria-hidden="true">
  <line x1="0" x2="300" y1="110" y2="110" stroke="#655746" stroke-width="2"/>
  <line x1="112" x2="112" y1="40" y2="260" stroke="#392E21" stroke-width="2"/>
  <line x1="178" x2="178" y1="40" y2="260" stroke="#392E21" stroke-width="2"/>
  <line x1="234" x2="234" y1="40" y2="260" stroke="#392E21" stroke-width="2"/>
  <path d="M0 110 L40 96 L80 84 L112 80 L126 128 L160 122 L178 128 L190 190 L220 180 L234 186 L246 214 L300 240" fill="none" stroke="#DBD1C5" stroke-width="4" stroke-linejoin="round"/>
  <text x="112" y="30" fill="#FFB774" font-family="Sofia Sans" font-weight="700" font-size="24" text-anchor="middle">?</text>
  <text x="178" y="30" fill="#FF9587" font-family="Sofia Sans" font-weight="700" font-size="24" text-anchor="middle">??</text>
  <text x="234" y="30" fill="#FFB774" font-family="Sofia Sans" font-weight="700" font-size="24" text-anchor="middle">?</text>
</svg>
</body>
</html>
`
}
