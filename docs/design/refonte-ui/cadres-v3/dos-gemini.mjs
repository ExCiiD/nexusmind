// Lot 15 · the user's 8 Gemini card backs (one 1376 × 768 sheet) → HD per-frame backs for the reveal.
// Each card is cut out, its white background removed (flood fill from the edges), upscaled (Lanczos 3 + light
// sharpening) and lengthened from ≈ 0.9 to the app's 4:7 card by extending two neutral bands above and below the
// central gem (corners, border ends and the gem stay undistorted). Output: 720 × 1260 (the frame box: card + 10 % per
// side), body 600 × 1050 centred, ornaments that overflow the card (wings, crown) kept in the margin.
// node docs/design/refonte-ui/cadres-v3/dos-gemini.mjs <sheet> [stretch|mirror]
import { createRequire } from 'node:module';
import { copyFileSync, mkdirSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const sharp = require('sharp');
const SHEET = process.argv[2], MODE = process.argv[3] || 'mirror';
const OUT = 'D:/DEV/NexusMind/NexusMind/src/assets/cards-backs/';
mkdirSync(OUT + 'gemini', { recursive: true });
copyFileSync(SHEET, OUT + 'gemini/planche-gemini-8-dos.webp'); // keep the user's original sheet

// [name, crop x0, x1, y0, y1, body x0, x1, y0, y1] in sheet pixels (measured on the sheet's non-white runs)
const CARDS = [
  ['grinder-addicted', 0, 340, 0, 398, 10, 327, 17, 372],
  ['mvp',              346, 688, 0, 384, 358, 676, 12, 379],
  ['mvp-addicted',     694, 1036, 0, 390, 706, 1023, 12, 379],
  ['mvp-grinder',      1040, 1376, 0, 384, 1051, 1365, 25, 374],
  ['triple',           0, 340, 398, 768, 10, 327, 424, 756],
  ['addicted',         346, 688, 384, 768, 358, 676, 389, 760],
  ['grinder',          694, 1036, 390, 768, 706, 1023, 401, 755],
  ['extra-amethyste',  1040, 1376, 384, 768, 1051, 1365, 393, 760],
];
const BOX_W = 720, BOX_H = 1260, BODY_W = 600, BODY_H = 1050;

async function cutout(x0, x1, y0, y1) {
  const w = x1 - x0, h = y1 - y0;
  const { data } = await sharp(SHEET).extract({ left: x0, top: y0, width: w, height: h }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const white = (i) => data[i] > 226 && data[i + 1] > 226 && data[i + 2] > 226;
  const seen = new Uint8Array(w * h), q = [];
  for (let x = 0; x < w; x++) q.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) q.push(y * w, y * w + w - 1);
  while (q.length) { const p = q.pop(); if (seen[p]) continue; seen[p] = 1; if (!white(p * 4)) continue; data[p * 4 + 3] = 0; const x = p % w, y = (p / w) | 0; if (x > 0) q.push(p - 1); if (x < w - 1) q.push(p + 1); if (y > 0) q.push(p - w); if (y < h - 1) q.push(p + w); }
  // soften the cut: half-transparent for near-white edge pixels next to cleared ones
  for (let p = 0; p < w * h; p++) if (data[p * 4 + 3] && data[p * 4] > 205 && data[p * 4 + 1] > 205 && data[p * 4 + 2] > 205) { const x = p % w; if ((x > 0 && !data[(p - 1) * 4 + 3]) || (x < w - 1 && !data[(p + 1) * 4 + 3]) || (p >= w && !data[(p - w) * 4 + 3]) || (p < w * (h - 1) && !data[(p + w) * 4 + 3])) data[p * 4 + 3] = 110; }
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

async function band(buf, w, y, h, outH) { // a horizontal band of the image, lengthened to outH
  const piece = await sharp(buf).extract({ left: 0, top: y, width: w, height: h }).png().toBuffer();
  if (MODE !== 'mirror') return sharp(piece).resize(w, outH, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  const flip = await sharp(piece).flip().png().toBuffer(), comps = [];
  for (let k = 0, yy = 0; yy < outH; k++, yy += h) comps.push({ input: k % 2 ? flip : piece, left: 0, top: yy });
  return sharp({ create: { width: w, height: outH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps.map((c) => ({ ...c, input: c.input }))).png().toBuffer().then((b) => sharp(b).extract({ left: 0, top: 0, width: w, height: outH }).png().toBuffer());
}

if (MODE === 'export') {
  const D = 'D:/DEV/NexusMind/NexusMind/assets/hd-a-faire/dos/'; mkdirSync(D, { recursive: true });
  for (const [name, cx0, cx1, cy0, cy1] of CARDS) { await sharp(await cutout(cx0, cx1, cy0, cy1)).png().toFile(D + `dos-${name}.png`); console.log('export', name); }
  process.exit(0);
}
for (const [name, cx0, cx1, cy0, cy1, bx0, bx1, by0, by1] of CARDS) {
  const raw = await cutout(cx0, cx1, cy0, cy1);
  const k = BODY_W / (bx1 - bx0 + 1), G = MODE === 'hybrid' ? 1.2 : 1;
  const W = Math.round((cx1 - cx0) * k), H = Math.round((cy1 - cy0) * k * G);
  const up = await sharp(raw).resize(W, H, { kernel: 'lanczos3', fit: 'fill' }).sharpen({ sigma: .9, m1: .6, m2: 2.2 }).png().toBuffer();
  // body in upscaled pixels
  const top = Math.round((by0 - cy0) * k * G), bh = Math.round((by1 - by0 + 1) * k * G), left = Math.round((bx0 - cx0) * k);
  const extra = BODY_H - bh, half = Math.floor(extra / 2);
  // cut points: neutral bands at 30-35 % and 65-70 % of the body
  const [p1, p2, p3, p4] = MODE === 'hybrid' ? [.15, .37, .63, .85] : [.30, .35, .65, .70];
  const a1 = top + Math.round(bh * p1), a2 = top + Math.round(bh * p2), b1 = top + Math.round(bh * p3), b2 = top + Math.round(bh * p4);
  const parts = [
    await sharp(up).extract({ left: 0, top: 0, width: W, height: a1 }).png().toBuffer(),
    await band(up, W, a1, a2 - a1, a2 - a1 + half),
    await sharp(up).extract({ left: 0, top: a2, width: W, height: b1 - a2 }).png().toBuffer(),
    await band(up, W, b1, b2 - b1, b2 - b1 + (extra - half)),
    await sharp(up).extract({ left: 0, top: b2, width: W, height: H - b2 }).png().toBuffer(),
  ];
  const heights = [a1, a2 - a1 + half, b1 - a2, b2 - b1 + extra - half, H - b2];
  let y = 0; const comps = parts.map((input, i) => { const c = { input, left: 0, top: y }; y += heights[i]; return c; });
  const tall = await sharp({ create: { width: W, height: y, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(comps).png().toBuffer();
  // place: body at (60, 105) in the 720 × 1260 frame box
  const ox = 60 - left, oy = 105 - top;
  const sx = Math.max(0, -ox), sy = Math.max(0, -oy), dw = Math.min(W - sx, BOX_W - Math.max(0, ox)), dh = Math.min(y - sy, BOX_H - Math.max(0, oy));
  const clip = await sharp(tall).extract({ left: sx, top: sy, width: dw, height: dh }).png().toBuffer();
  await sharp({ create: { width: BOX_W, height: BOX_H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: clip, left: Math.max(0, ox), top: Math.max(0, oy) }]).webp({ quality: 88, alphaQuality: 95 }).toFile(OUT + `dos-${name}${MODE === 'mirror' ? '-miroir' : MODE === 'stretch' ? '-etire' : ''}.webp`);
  console.log(name, 'x' + k.toFixed(2), 'body', bh, '→', BODY_H);
}
