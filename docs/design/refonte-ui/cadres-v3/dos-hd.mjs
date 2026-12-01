// Lot 15 · HD pipeline after the user's Upscayl pass (assets/hd-fait/).
// 1. lengthen each HD back to the 4:7 card (same hybrid method as dos-gemini.mjs: global ×1.2 + two wide bands, gem and
//    corners undistorted), in the frame box: assets/hd-fait/dos-4-7/dos-<frame>.png (1800 × 3150) + app/prototype webp
//    src/assets/cards-backs/dos-<frame>.webp (720 × 1260);
// 2. build the 9 Gemini start/end pairs on the same 9:16 canvas, card at the same size and place:
//    assets/hd-fait/paires/<n>_<A>__<B>/{1-depart,2-arrivee}.png
// node docs/design/refonte-ui/cadres-v3/dos-hd.mjs
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const sharp = require('sharp');
const A = 'D:/DEV/NexusMind/NexusMind/assets/hd-fait/', APP = 'D:/DEV/NexusMind/NexusMind/src/assets/cards-backs/';
const BOX_W = 1800, BOX_H = 3150, BODY_W = 1500, BODY_H = 2625, BODY_X = 150, BODY_Y = 262; // card + 10 % per side
const find = (dir, name) => readdirSync(A + dir).find((f) => f.startsWith(name + '_upscayl'));
// same crop / body rects as dos-gemini.mjs (sheet pixels)
const CARDS = {
  'grinder-addicted': [0, 340, 0, 398, 10, 327, 17, 372], mvp: [346, 688, 0, 384, 358, 676, 12, 379],
  'mvp-addicted': [694, 1036, 0, 390, 706, 1023, 12, 379], 'mvp-grinder': [1040, 1376, 0, 384, 1051, 1365, 25, 374],
  triple: [0, 340, 398, 768, 10, 327, 424, 756], addicted: [346, 688, 384, 768, 358, 676, 389, 760],
  grinder: [694, 1036, 390, 768, 706, 1023, 401, 755], 'extra-amethyste': [1040, 1376, 384, 768, 1051, 1365, 393, 760],
};
const empty = (w, h) => sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } });
mkdirSync(A + 'dos-4-7', { recursive: true });

for (const [name, [cx0, cx1, cy0, cy1, bx0, bx1, by0, by1]] of Object.entries(CARDS)) {
  const file = A + 'dos/' + find('dos', 'dos-' + name);
  const meta = await sharp(file).metadata();
  const s0 = meta.width / (cx1 - cx0);                       // HD pixels per sheet pixel
  const k = BODY_W / ((bx1 - bx0 + 1) * s0), G = 1.2;        // to body width, then ×1.2 vertically
  const W = Math.round(meta.width * k), H = Math.round(meta.height * k * G);
  const up = await sharp(file).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  const top = Math.round((by0 - cy0) * s0 * k * G), bh = Math.round((by1 - by0 + 1) * s0 * k * G), left = Math.round((bx0 - cx0) * s0 * k);
  const extra = BODY_H - bh, half = Math.floor(extra / 2);
  const a1 = top + Math.round(bh * .15), a2 = top + Math.round(bh * .37), b1 = top + Math.round(bh * .63), b2 = top + Math.round(bh * .85);
  const cut = (y, h) => sharp(up).extract({ left: 0, top: y, width: W, height: h }).png().toBuffer();
  const st = async (y, h, outH) => sharp(await cut(y, h)).resize(W, outH, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
  const parts = [[await cut(0, a1), a1], [await st(a1, a2 - a1, a2 - a1 + half), a2 - a1 + half], [await cut(a2, b1 - a2), b1 - a2], [await st(b1, b2 - b1, b2 - b1 + extra - half), b2 - b1 + extra - half], [await cut(b2, H - b2), H - b2]];
  let y = 0; const comps = parts.map(([input, h]) => { const c = { input, left: 0, top: y }; y += h; return c; });
  const tall = await empty(W, y).composite(comps).png().toBuffer();
  const ox = BODY_X - left, oy = BODY_Y - top, sx = Math.max(0, -ox), sy = Math.max(0, -oy);
  const dw = Math.min(W - sx, BOX_W - Math.max(0, ox)), dh = Math.min(y - sy, BOX_H - Math.max(0, oy));
  const box = await empty(BOX_W, BOX_H).composite([{ input: await sharp(tall).extract({ left: sx, top: sy, width: dw, height: dh }).png().toBuffer(), left: Math.max(0, ox), top: Math.max(0, oy) }]).png().toBuffer();
  await sharp(box).png({ compressionLevel: 9 }).toFile(A + `dos-4-7/dos-${name}.png`);
  await sharp(box).resize(720, 1260).webp({ quality: 88, alphaQuality: 95 }).toFile(APP + `dos-${name}.webp`);
  console.log('dos', name, meta.width + 'x' + meta.height, '→', BOX_W + 'x' + BOX_H);
}

// frames: every frame fills the same box (Lot 14 rev. 3)
const frameBox = async (name) => sharp(A + 'cadres/' + find('cadres', 'cadre-' + name)).resize(BOX_W, BOX_H, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();

// pairs on a 9:16 canvas (Gemini video), dark ground, card box 1700 px tall, centred
const CW = 1080, CH = 1920, PH = 1700, PW = Math.round(PH * BOX_W / BOX_H), PX = Math.round((CW - PW) / 2), PY = Math.round((CH - PH) / 2);
const PAIRS = [['mvp', 'mvp-grinder'], ['mvp', 'mvp-addicted'], ['grinder', 'mvp-grinder'], ['grinder', 'grinder-addicted'], ['addicted', 'mvp-addicted'], ['addicted', 'grinder-addicted'], ['mvp-grinder', 'triple'], ['mvp-addicted', 'triple'], ['grinder-addicted', 'triple']];
const ground = () => sharp({ create: { width: CW, height: CH, channels: 3, background: '#0D0A06' } });
for (const [i, [a, b]] of PAIRS.entries()) {
  const dir = A + `paires/${i + 1}_${a}__${b}/`; mkdirSync(dir, { recursive: true });
  const fa = await sharp(await frameBox(a)).resize(PW, PH).png().toBuffer();
  // back B: its card body lands exactly on frame A's outer edge, so the card keeps its size through the video
  const f = PW / BODY_W, bw = Math.round(BOX_W * f), bh = Math.round(BOX_H * f), bx = Math.round(PX - BODY_X * f), by = Math.round(PY - BODY_Y * f);
  const big = await sharp(A + `dos-4-7/dos-${b}.png`).resize(bw, bh).png().toBuffer();
  const vx = Math.max(0, -bx), vy = Math.max(0, -by), vw = Math.min(bw - vx, CW - Math.max(0, bx)), vh = Math.min(bh - vy, CH - Math.max(0, by));
  const db = await sharp(big).extract({ left: vx, top: vy, width: vw, height: vh }).png().toBuffer();
  await ground().composite([{ input: fa, left: PX, top: PY }]).png().toFile(dir + '1-depart.png');
  await ground().composite([{ input: db, left: Math.max(0, bx), top: Math.max(0, by) }]).png().toFile(dir + '2-arrivee.png');
  console.log('paire', i + 1, a, '→', b);
}
