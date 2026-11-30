// Boards (PNG) and animated previews (WebP + GIF) of the 3 manga flame options.
import { createRequire } from 'node:module';
import { cardSvg, TIER_FR } from './card.mjs';
import { STYLES, FRAMES } from './flame.mjs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const sharp = require('sharp');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/';
const o = { ground: '#110c07', textHi: '#f4ecdc', text: '#d8ccb6', textLow: '#a89a85', rule: '#3a2f22' };
const DESC = {
  a: "Contour d’encre épais qui s’affine vers les pointes, trame de points sur le côté ombré, traits d’encre qui suivent la flamme. Le plus « page de manga ».",
  b: "Langues plus nerveuses qui se divisent deux fois, ombre en hachures croisées et aplat noir au pied, plus de fragments. Le plus brut, proche du seinen.",
  c: "Encre la plus épaisse, ombre en aplat de la couleur foncée du palier, grandes langues pleines, plus de traits de vitesse. Le plus lisible en petit, proche d’un anime.",
};
const Z1 = '22 -40 56 56'; // crop on the stage 1 flame
const box = (w, h, svg) => `<div style="width:${w}px;height:${h}px">${svg}</div>`;
const CH = (w) => Math.round(w * 248 / 132); // full asset box ratio
const css = `body{margin:0;background:${o.ground};color:${o.text};font-family:"Segoe UI",system-ui,sans-serif}
.wrap{padding:48px 56px;width:1328px}h1{font:700 40px/1.1 Bahnschrift,"Segoe UI",sans-serif;color:${o.textHi};margin:0 0 8px}
h2{font:700 22px/1.2 Bahnschrift,"Segoe UI",sans-serif;color:${o.textHi};margin:36px 0 4px}p{margin:0;color:${o.textLow};font-size:14px;line-height:1.45;max-width:1100px}
.row{display:flex;gap:16px;margin-top:16px;align-items:flex-end;flex-wrap:wrap}.cell{display:flex;flex-direction:column;gap:6px}.cell span{font-size:12px;color:${o.textLow}}.cell b{font-size:14px;color:${o.textHi}}`;
const page = (body, width = 1440) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body style="width:${width}px">${body}</body></html>`;

function optionBoard(s) {
  const st = STYLES[s];
  return page(`<div class="wrap"><h1>Flamme manga · ${st.name}</h1><p>${DESC[s]}</p>
<p style="margin-top:6px">${FRAMES} images par stade, jouées à 12 images par seconde, en boucle. Palier rouge (série de 5 à 7 semaines) sur le thème Or. Bandes : cœur blanc, puis jaune, puis la couleur du palier à l’extérieur.</p>
<div class="row">
<div class="cell">${box(300, CH(300), cardSvg(s, 1, 0))}<b>Stade 1</b><span>série d’une semaine</span></div>
<div class="cell">${box(300, CH(300), cardSvg(s, 6, 0))}<b>Stade 6</b><span>toute la carte brûle</span></div>
<div class="cell">${box(560, 560, cardSvg(s, 1, 0, 'red', { crop: Z1 }))}<b>Stade 1 de près</b><span>encre, bandes, ombre, fragments et braises</span></div>
</div>
<h2>Stade 1 · les ${FRAMES} images</h2><div class="row" style="gap:6px">${Array.from({ length: FRAMES }, (_, f) => `<div class="cell">${box(127, 127, cardSvg(s, 1, f, 'red', { crop: Z1 }))}<span>${f + 1}</span></div>`).join('')}</div>
<h2>Stade 6 · les ${FRAMES} images</h2><div class="row" style="gap:6px">${Array.from({ length: FRAMES }, (_, f) => `<div class="cell">${box(127, CH(127), cardSvg(s, 6, f))}<span>${f + 1}</span></div>`).join('')}</div>
<h2>Les 6 stades</h2><div class="row" style="gap:10px">${[1, 2, 3, 4, 5, 6].map((g) => `<div class="cell">${box(212, CH(212), cardSvg(s, g, 0))}<span>Stade ${g}</span></div>`).join('')}</div>
<h2>Les 5 paliers (stade 3)</h2><div class="row" style="gap:10px">${['grey', 'white', 'blue', 'red', 'purple'].map((t) => `<div class="cell">${box(256, 256, cardSvg(s, 3, 0, t, { crop: '-6 -42 112 112' }))}<span>${TIER_FR[t]}</span></div>`).join('')}</div>
</div>`);
}

function compareBoard(f = 0, anim = false) {
  return page(`<div class="wrap" style="${anim ? 'padding:28px 32px;width:auto' : ''}">${anim ? '' : `<h1>Flamme manga : 3 options</h1><p>Stade 1 et stade 6 de chaque option, image 1 sur ${FRAMES}. Aperçu animé : flamme-manga-apercu.webp. Détail de chaque option : flamme-manga-a/b/c-*.png.</p>`}
<div style="display:flex;gap:${anim ? 28 : 40}px;margin-top:${anim ? 0 : 24}px">${['a', 'b', 'c'].map((s) => `<div class="cell"><b>${STYLES[s].name}</b><div style="display:flex;gap:8px;align-items:flex-end">${box(anim ? 150 : 200, anim ? 150 : 200, cardSvg(s, 1, f, 'red', { crop: Z1 }))}${box(anim ? 180 : 220, CH(anim ? 180 : 220), cardSvg(s, 6, f))}</div>${anim ? '' : `<span style="max-width:420px">${DESC[s]}</span>`}</div>`).join('')}</div></div>`, anim ? 1200 : 1440);
}

const b = await chromium.launch({ channel: 'msedge' });
const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
const shot = async (html, path) => { await pg.setContent(html); await pg.waitForTimeout(150); return pg.screenshot({ path, fullPage: true }); };
const names = { a: 'a-encre-trame', b: 'b-hachures', c: 'c-cel-anime' };
for (const s of ['a', 'b', 'c']) await shot(optionBoard(s), `${OUT}flamme-manga-${names[s]}.png`);
await shot(compareBoard(0), `${OUT}flamme-manga-comparatif.png`);
// animated preview: 10 frames at 12 fps
await pg.setViewportSize({ width: 1200, height: 500 });
const frames = [];
for (let f = 0; f < FRAMES; f++) frames.push(await shot(compareBoard(f, true)));
const delay = Array(FRAMES).fill(83);
await sharp(frames, { join: { animated: true } }).webp({ loop: 0, delay, quality: 90 }).toFile(`${OUT}flamme-manga-apercu.webp`);
const small = await Promise.all(frames.map((f) => sharp(f).resize({ width: 900 }).png().toBuffer()));
await sharp(small, { join: { animated: true } }).gif({ loop: 0, delay, colours: 128 }).toFile(`${OUT}flamme-manga-apercu.gif`);
await b.close(); console.log('ok');
