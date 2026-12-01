// Lot 15 · per-frame card backs with distinct patterns (not only colours).
// Each back = the frame's own painted border (src/assets/frames, cadres-v3) over a centre filled with a symmetric motif
// cut from the user's backs (recoloured per frame by dos-par-cadre.mjs): a different crop, scale and symmetry per frame.
// node docs/design/refonte-ui/cadres-v3/dos-motifs.mjs  →  src/assets/cards-backs/dos-<frame>.webp (overwrites the colour-only ones)
import { createRequire } from 'node:module';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const sharp = require('sharp');
const ROOT = 'D:/DEV/NexusMind/NexusMind/';
const BK = ROOT + 'src/assets/cards-backs/', FR = ROOT + 'src/assets/frames/', NW = ROOT + 'docs/design/refonte-ui/cadres-v3/';
const W = 720, H = 1260;

// crop: [left, top, width, height] in the 720 × 1260 recoloured back; sym: 'quad' (4-way mirror), 'tile' (mirrored
// repeat of a tile `n` × `m`), 'bands' (vertical mirror repeated); frame: the border painted on top; inset: centre box.
const SPEC = {
  mvp:               { from: 'mvp',              crop: [120, 170, 240, 290], sym: 'quad',  frame: NW + 'mvp.webp' },
  grinder:           { from: 'grinder',          crop: [40, 60, 320, 420],   sym: 'tile', n: 2, m: 3, frame: NW + 'grinder.webp' },
  addicted:          { from: 'addicted',         crop: [230, 420, 260, 260], sym: 'tile', n: 2, m: 4, frame: FR + 'addicted.webp' },
  'mvp-grinder':     { from: 'mvp-grinder',      crop: [80, 380, 280, 260],  sym: 'quad',  frame: FR + 'mvp-grinder.webp' },
  'mvp-addicted':    { from: 'mvp-addicted',     crop: [60, 820, 300, 280],  sym: 'bands', m: 3, frame: FR + 'mvp-addicted.webp' },
  'grinder-addicted':{ from: 'grinder-addicted', crop: [0, 330, 360, 300],   sym: 'quad',  frame: FR + 'grinder-addicted.webp' },
  triple:            { from: 'triple',           crop: [150, 380, 210, 230], sym: 'tile', n: 2, m: 3, frame: FR + 'triple.webp' },
};
// The source backs are the colour-only versions; keep them as dos-couleur-<frame>.webp before overwriting.
import { existsSync, copyFileSync } from 'node:fs';
for (const k of Object.keys(SPEC)) if (!existsSync(BK + `dos-couleur-${k}.webp`)) copyFileSync(BK + `dos-${k}.webp`, BK + `dos-couleur-${k}.webp`);

async function quadTile(buf, w, h) { // tile of 2w × 2h: original, flopped, flipped, both
  const a = await sharp(buf).resize(w, h).png().toBuffer();
  const b = await sharp(a).flop().png().toBuffer(), c = await sharp(a).flip().png().toBuffer(), d = await sharp(a).flip().flop().png().toBuffer();
  return sharp({ create: { width: w * 2, height: h * 2, channels: 4, background: '#000' } }).composite([{ input: a, left: 0, top: 0 }, { input: b, left: w, top: 0 }, { input: c, left: 0, top: h }, { input: d, left: w, top: h }]).png().toBuffer();
}
const RAD = Math.round(14 / 300 * W * .9);
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="${RAD}" fill="#fff"/></svg>`);
// a soft dark vignette so the motif sits under the border and the centre gem reads
const vig = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs><radialGradient id="g" cx="50%" cy="48%" r="70%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".55"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/></svg>`);

for (const [name, sp] of Object.entries(SPEC)) {
  const src = BK + `dos-couleur-${sp.from}.webp`;
  const [l, t, w, h] = sp.crop;
  const piece = await sharp(src).extract({ left: l, top: t, width: w, height: h }).png().toBuffer();
  let field;
  if (sp.sym === 'quad') {
    // one big 4-way mirrored medallion filling the card
    field = await sharp(await quadTile(piece, W / 2, H / 2)).png().toBuffer();
  } else if (sp.sym === 'tile') {
    const tw = Math.round(W / sp.n), th = Math.round(H / sp.m), t4 = await quadTile(piece, Math.round(tw / 2), Math.round(th / 2));
    const comps = []; for (let j = 0; j < sp.m; j++) for (let i = 0; i < sp.n; i++) comps.push({ input: t4, left: i * tw, top: j * th });
    field = await sharp({ create: { width: tw * sp.n, height: th * sp.m, channels: 4, background: '#000' } }).composite(comps).resize(W, H, { fit: 'fill' }).png().toBuffer();
  } else { // bands: left/right mirror, repeated vertically with a flip every other band
    const bh = Math.round(H / sp.m), half = await sharp(piece).resize(W / 2, bh).png().toBuffer(), fl = await sharp(half).flop().png().toBuffer();
    const band = await sharp({ create: { width: W, height: bh, channels: 4, background: '#000' } }).composite([{ input: half, left: 0, top: 0 }, { input: fl, left: W / 2, top: 0 }]).png().toBuffer();
    const bandF = await sharp(band).flip().png().toBuffer();
    field = await sharp({ create: { width: W, height: bh * sp.m, channels: 4, background: '#000' } }).composite(Array.from({ length: sp.m }, (_, j) => ({ input: j % 2 ? bandF : band, left: 0, top: j * bh }))).resize(W, H, { fit: 'fill' }).png().toBuffer();
  }
  const frame = await sharp(sp.frame).resize(W, H, { fit: 'fill' }).png().toBuffer();
  await sharp(field).composite([{ input: vig }, { input: frame }, { input: mask, blend: 'dest-in' }]).webp({ quality: 84, alphaQuality: 90 }).toFile(BK + `dos-${name}.webp`);
  console.log('dos-' + name + '.webp');
}
