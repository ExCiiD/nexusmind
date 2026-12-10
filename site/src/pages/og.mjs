/**
 * The link-preview card (1200 × 630), one per language. build.mjs writes it
 * to site/.cache/og-<lang>.html; `npm run site:og` photographs it with the
 * repo's own Electron into site/public/assets/og-<lang>.png.
 *
 * Refonte v2: the Or palette, Big Shoulders for the logo and the headline, Sofia Sans for the rest,
 * 06/12 (second Midjourney batch): the picture is « partage-lien » (a gold-difference curve rising blue then falling red,
 * a gold marker on the turn), site/public/assets/art/og-share.webp; the text keeps to its empty dark left part.
 */
import { tx } from '../lib/html.mjs'
import { brandMark } from '../lib/mark.mjs'

export function ogCard(c, fontsUrl) {
  const L = c.lang
  const art = `${fontsUrl.replace(/\/fonts\/?$/, '')}/art/og-share.webp`
  return `<!doctype html>
<html lang="${L}">
<head>
<meta charset="utf-8">
<style>
@font-face { font-family: 'Big Shoulders Display'; src: url('${fontsUrl}/big-shoulders-display.woff2') format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'Sofia Sans'; src: url('${fontsUrl}/sofia-sans-latin.woff2') format('woff2'); font-weight: 1 1000; }
* { margin: 0; box-sizing: border-box; }
html, body { width: 1200px; height: 630px; overflow: hidden; background: #07080C; color: #F3ECE3; }
body { background: linear-gradient(90deg, rgb(7 8 12 / 0.9) 0%, rgb(7 8 12 / 0.6) 40%, rgb(7 8 12 / 0) 62%), url('${art}') center / cover no-repeat; }
body { position: relative; font-family: 'Sofia Sans', sans-serif; -webkit-font-smoothing: antialiased; }
.top { position: absolute; left: 72px; right: 72px; top: 56px; display: flex; justify-content: space-between; align-items: center; }
.brand { display: flex; align-items: center; gap: 12px; font: 800 40px/1 'Big Shoulders Display', sans-serif; }
.brand-mark { width: 46px; height: 46px; margin-top: -6px; }
.ver { font: 600 20px/1 'Sofia Sans', sans-serif; color: #C0B4A6; }
.copy { position: absolute; left: 72px; top: 140px; width: 640px; }
h1 { font: 800 76px/0.98 'Big Shoulders Display', sans-serif; }
h1 span { display: block; }
p { margin-top: 26px; width: 540px; font-size: 23px; line-height: 1.4; color: #DBD1C5; }
</style>
</head>
<body>
<div class="top"><span class="brand">${brandMark({ trunk: '#F3ECE3', burst: '#F3DE8C' })}Ascend</span><span class="ver">${tx(c.brandNote, L)}</span></div>
<div class="copy"><h1>${c.hero.title.map((s) => `<span>${tx(s, L)}</span>`).join('')}</h1>
<p>${tx(c.meta.ogDescription, L)}</p></div>
</body>
</html>
`
}
