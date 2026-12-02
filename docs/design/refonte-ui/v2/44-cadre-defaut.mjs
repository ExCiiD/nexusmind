// v2/44 · Lot 18 : cadre par défaut (cartes sans cadre de récompense) : l'ancien restauré + 2 variantes ornées.
// Coordinates: the card is 100 × 175 units (1 unit = 1 cqw). Every ornament stays inside the old band (0 → 6 units from
// the edge): the art and the card keep their size. Writes the 3 SVGs for Front, the page and the PNG.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/44-cadre-defaut';
const SVGDIR = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/cadres-v3/defaut/'; mkdirSync(SVGDIR, { recursive: true });
const W = 100, H = 175, GOLD = '#E4C285';
const box = (i, r, s, o, w = 0.32) => `<rect x="${i}" y="${i}" width="${W - 2 * i}" height="${H - 2 * i}" rx="${r}" fill="none" stroke="${s}" stroke-opacity="${o}" stroke-width="${w}"/>`;
// mirror a corner drawing (made for the top-left corner) to the 4 corners
const corners = (g) => [[1, 1, 0, 0], [-1, 1, W, 0], [1, -1, 0, H], [-1, -1, W, H]].map(([sx, sy, tx, ty]) => `<g transform="translate(${tx} ${ty}) scale(${sx} ${sy})">${g}</g>`).join('');

// 1. The old default frame, exactly as in the code before 30/11 (PlayerCard: inset 3.5cqw border E4C285/55, inset 5.5cqw border E4C285/20).
const ancien = box(3.5, 0.4, GOLD, 0.55) + box(5.5, 0.2, GOLD, 0.2);

// 2. Asian ornaments: the same two lines, a key-fret (回 meander) bracket in each corner, a small ruyi cloud scroll at
//    the top and bottom centre, the inner line in lacquer red. Gold stays thin; nothing goes past 6 units.
const fret = `<path d="M3.5 13 V3.5 H13 M5.5 11 V5.5 H11 M5.5 9 H8.5 V7.5 H7" fill="none" stroke="${GOLD}" stroke-opacity=".85" stroke-width=".45" stroke-linecap="square"/><rect x="2.6" y="2.6" width="1.8" height="1.8" transform="rotate(45 3.5 3.5)" fill="#B3332A"/>`;
const cloud = (y, flip) => `<g transform="translate(50 ${y}) scale(1 ${flip})"><path d="M-9 0 C-9 -2.6 -5.4 -2.6 -5.4 0 C-5.4 -3.6 -0.8 -3.6 -0.8 -0.6 M9 0 C9 -2.6 5.4 -2.6 5.4 0 C5.4 -3.6 0.8 -3.6 0.8 -0.6 M-3.2 0 C-3.2 -1.6 -1.4 -1.6 -1.4 -0.4 M3.2 0 C3.2 -1.6 1.4 -1.6 1.4 -0.4" fill="none" stroke="${GOLD}" stroke-opacity=".8" stroke-width=".42" stroke-linecap="round"/><circle cx="0" cy="-1.6" r=".75" fill="#B3332A"/></g>`;
const asiatique = box(3.5, 0.4, GOLD, 0.55) + box(5.5, 0.2, '#B3332A', 0.55, 0.3) + corners(fret) + cloud(5.6, 1) + cloud(H - 5.6, -1)
  // the lines open around the clouds (a gap in the outer line, as on lacquer boxes)
  .replace('', '');

// 3. Hextech-style ornaments (original): brass line, inner line in blue, chamfered geometric corner with a rivet, a small
//    faceted crystal at the top and bottom centre held by two brass bars, two crystal ticks on each side.
const BRASS = '#C9A45E', CRY = '#6FD3F0';
const corner = `<path d="M3.5 14 V6.5 L6.5 3.5 H14" fill="none" stroke="${BRASS}" stroke-opacity=".9" stroke-width=".5"/><path d="M5.5 10 V7.3 L7.3 5.5 H10" fill="none" stroke="${CRY}" stroke-opacity=".7" stroke-width=".32"/><circle cx="5" cy="5" r=".7" fill="${BRASS}"/>`;
const crystal = (y, flip) => `<g transform="translate(50 ${y}) scale(1 ${flip})"><path d="M-8 0 H-2.6 M2.6 0 H8" stroke="${BRASS}" stroke-width=".55"/><path d="M0 -2.4 L2.1 0 L0 2.4 L-2.1 0 Z" fill="url(#cry)" stroke="${BRASS}" stroke-width=".3"/><path d="M0 -2.4 L0 2.4 M-2.1 0 L2.1 0" stroke="#E8FBFF" stroke-opacity=".55" stroke-width=".18"/></g>`;
const tick = (x, y) => `<path d="M${x} ${y - 1.6} L${x + 0.9} ${y} L${x} ${y + 1.6} L${x - 0.9} ${y} Z" fill="url(#cry)" stroke="${BRASS}" stroke-width=".22"/>`;
const hextech = `<defs><linearGradient id="cry" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D8F6FF"/><stop offset=".5" stop-color="${CRY}"/><stop offset="1" stop-color="#1D5D86"/></linearGradient></defs>`
  + `<path d="M6.5 3.5 H93.5 L96.5 6.5 V168.5 L93.5 171.5 H6.5 L3.5 168.5 V6.5 Z" fill="none" stroke="${BRASS}" stroke-opacity=".6" stroke-width=".32"/>` + box(5.5, 0.2, CRY, 0.28, 0.28)
  + corners(corner) + crystal(4.2, 1) + crystal(H - 4.2, -1) + [58, 117].map((y) => tick(3.5, y) + tick(96.5, y)).join('');

const SVG = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${inner}</svg>`;
const V = { ancien, asiatique, hextech };
for (const [k, v] of Object.entries(V)) writeFileSync(`${SVGDIR}${k}.svg`, SVG(v));

// ------------------------------------------------------------ the Lobby row (cards of the real size, award frames next to them)
const LOAD = (c) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c}_0.jpg`;
const HD = '../cadres-v3/hd/';
const CARDS = [['ancien', 'Ancien (restauré)', 'Nunu', 'Kaito', 'Top'], ['asiatique', 'Ornements asiatiques', 'Ahri', 'Nyra', 'Mid'], ['hextech', 'Ornements hextech', 'Jinx', 'Rook', 'ADC'], ['award:mvp', 'MVP (récompense)', 'Lillia', 'Vexa', 'Jungle'], ['award:grinder', 'Grinder (récompense)', 'Lulu', 'Lumi', 'Support']];
const card = ([k, lab, champ, name, role]) => {
  const award = k.startsWith('award:') ? k.slice(6) : null;
  return `<figure><div class="slot"><div class="card"><img class="art" src="${LOAD(champ)}"><div class="shade"></div><span class="role">${role}</span><span class="name">${name}</span>
  ${award ? '' : `<div class="fr">${SVG(V[k])}</div>`}</div>${award ? `<canvas class="aw" data-src="${HD}${award}.webp"></canvas>` : ''}</div><figcaption>${lab}</figcaption></figure>`;
};
const css = `*{box-sizing:border-box;margin:0}body{font:14px/1.4 "Sofia Sans",system-ui;width:1440px;background:#0b0b0c;color:#ddd}
.row{padding:28px 40px 34px}.row h2{font:800 20px "Big Shoulders Display";letter-spacing:.04em;text-transform:uppercase;margin-bottom:18px}.row p{font-size:13px;opacity:.75;margin:-12px 0 16px}
.cards{display:flex;gap:44px;justify-content:center}
figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:22px}figcaption{font-size:13px;font-weight:600}
.slot{position:relative;width:200px;height:350px}
.card{position:absolute;inset:0;border-radius:8px;overflow:hidden;background:#120b19;container-type:inline-size;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 15%}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(18,11,25,.85))}
.role{position:absolute;top:9cqw;left:0;right:0;text-align:center;font:800 9cqw "Big Shoulders Display";color:#E4C285;letter-spacing:.1em;text-transform:uppercase;-webkit-text-stroke:.06em #14091d;paint-order:stroke fill}
.name{position:absolute;right:7cqw;bottom:8cqw;writing-mode:vertical-rl;font:800 15cqw/0.86 "Big Shoulders Display";text-transform:uppercase;color:#F3DCA4;-webkit-text-stroke:.09em #14091d;paint-order:stroke fill}
.fr{position:absolute;inset:0;pointer-events:none}.fr svg{width:100%;height:100%;display:block}
.aw{position:absolute;left:-20px;top:-75px;width:240px;height:460px;pointer-events:none;filter:drop-shadow(0 4px 10px rgba(0,0,0,.55))}figure{gap:44px}
.zoom{display:flex;gap:28px;justify-content:center;padding:0 40px 34px}.zoom figure{gap:10px}.zoom .slot{width:300px;height:180px;overflow:hidden;border-radius:8px}.zoom .card{height:525px;bottom:auto}`;
const row = (title, sub, bg, fg) => `<section class="row" style="background:${bg};color:${fg}"><h2>${title}</h2><p>${sub}</p><div class="cards">${CARDS.map(card).join('')}</div></section>`;
const zoom = `<section class="row" style="background:#0D0A06;color:#F5E3BE;padding-bottom:6px"><h2>De près : le haut de la carte</h2><p>Mêmes lignes, même largeur de bande (6 % du bord) : l’illustration et la taille de la carte ne bougent pas.</p></section><div class="zoom" style="background:#0D0A06">${CARDS.slice(0, 3).map(([k, lab, champ, name, role]) => `<figure><div class="slot"><div class="card" style="width:300px"><img class="art" src="${LOAD(champ)}"><span class="role">${role}</span><div class="fr">${SVG(V[k])}</div></div></div><figcaption style="color:#F5E3BE">${lab}</figcaption></figure>`).join('')}</div>`;
const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Cadre par défaut · Lot 18</title><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;600;700&family=Big+Shoulders+Display:wght@800&display=swap" rel="stylesheet"><style>${css}</style></head><body>
${row('Lobby · thème Or', 'Trois cartes sans récompense (ancien, asiatique, hextech) à côté de deux cartes à cadre de récompense.', '#0D0A06', '#F5E3BE')}
${row('Lobby · thème Craie', 'Le fond de la carte reste sombre dans tous les thèmes ; seul le fond de page change.', '#F4EFE6', '#2A2118')}
${zoom}<script>
const CW = 200, CH = 350, BW = CW * 1.2, BH = CH * 1.2, FP = 40, FRAME_T = .7, DPR = 2;
function openingOf(img) {
  const w = 120, h = 210, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, open = (i, j) => d[(j * w + i) * 4 + 3] < 60;
  const cx = w >> 1, cy = (h * .48) | 0; let l = cx, r = cx, t = cy, bt = cy;
  while (l > 0 && open(l - 1, cy)) l--; while (r < w - 1 && open(r + 1, cy)) r++;
  while (t > 0 && open(cx, t - 1)) t--; while (bt < h - 1 && open(cx, bt + 1)) bt++;
  for (const i of [l + ((r - l) * .2) | 0, l + ((r - l) * .8) | 0]) { let tt = cy, bb = cy; while (tt > 0 && open(i, tt - 1)) tt--; while (bb < h - 1 && open(i, bb + 1)) bb++; t = Math.max(t, tt); bt = Math.min(bt, bb); }
  for (const j of [t + ((bt - t) * .15) | 0, t + ((bt - t) * .85) | 0]) { let ll = cx, rr = cx; while (ll > 0 && open(ll - 1, j)) ll--; while (rr < w - 1 && open(rr + 1, j)) rr++; l = Math.max(l, ll); r = Math.min(r, rr); }
  return { x: l / w * BW, y: t / h * BH, w: (r - l + 1) / w * BW, h: (bt - t + 1) / h * BH };
}
function drawFrame9(x, img, O) {
  const sx = img.naturalWidth / BW, sy = img.naturalHeight / BH, ox = (BW - CW) / 2, oy = (BH - CH) / 2, ins = 3;
  const src = { l: O.x, t: O.y, r: BW - (O.x + O.w), b: BH - (O.y + O.h) }, room = { l: ox + ins, t: oy + ins + FP, r: ox + ins, b: oy + ins };
  const dst = {}; for (const k of ['l', 't', 'r', 'b']) dst[k] = Math.min(src[k] * FRAME_T, room[k]);
  const X = [0, src.l, src.l + O.w, BW], Y = [0, src.t, src.t + O.h, BH];
  const dX = [ox + ins - dst.l, ox + ins, ox + CW - ins, ox + CW - ins + dst.r], dY = [oy + ins - dst.t, oy + ins, oy + CH - ins, oy + CH - ins + dst.b];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { if (i === 1 && j === 1) continue; const w = X[i + 1] - X[i], h = Y[j + 1] - Y[j], dw = dX[i + 1] - dX[i], dh = dY[j + 1] - dY[j]; if (w > 0 && h > 0 && dw > 0 && dh > 0) x.drawImage(img, X[i] * sx, Y[j] * sy, w * sx, h * sy, dX[i], dY[j], dw + .5, dh + .5); }
}
for (const c of document.querySelectorAll('canvas.aw')) {
  c.width = BW * DPR; c.height = (BH + FP) * DPR; const x = c.getContext('2d'); x.scale(DPR, DPR); x.translate(0, FP);
  const img = new Image(); img.onload = () => { drawFrame9(x, img, openingOf(img)); c.dataset.ok = 1; }; img.src = c.dataset.src;
}
</script></body></html>`;
writeFileSync(OUT + '.html', html);
const b = await chromium.launch({ channel: 'msedge' }); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:5261/docs/design/refonte-ui/v2/44-cadre-defaut.html'); await p.waitForLoadState('networkidle'); await p.waitForFunction(() => [...document.querySelectorAll('canvas.aw')].every((c) => c.dataset.ok)); await p.waitForTimeout(200);
await p.screenshot({ path: OUT + '.png', fullPage: true }); await b.close(); console.log('ok');
