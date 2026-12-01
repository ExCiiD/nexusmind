// Lot 15 · one card back per frame, rebuilt from the user's two backs (src/assets/cards-backs/*.png, left untouched).
// Gold ornate back → MVP family + triple; steel crystal back → Grinder family + Addicted. Each variant recolours the
// gems, crystals, ground (and the metal for Addicted) to the frame's own stones:
//   MVP topaz/amber · Grinder sapphire · Addicted ruby + bronze · combos mix them · triple keeps the original.
// node docs/design/refonte-ui/cadres-v3/dos-par-cadre.mjs   →   src/assets/cards-backs/dos-<frame>.webp
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const sharp = require('sharp');
const DIR = 'D:/DEV/NexusMind/NexusMind/src/assets/cards-backs/';
const W = 720, H = 1260;

const rgb2hsv = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; };
const hsv2rgb = (h, s, v) => { h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c; const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; };
const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));

// Bands. Each rule: test(h, s, v) → weight 0..1, then map(h, s, v) → [h, s, v].
const BLUE = (h, s) => (h >= 168 && h <= 248 ? 1 : 0) * ramp(s, .36, .5);          // vivid blue gems / crystals
const ROSE = (h, s) => (h >= 312 || h < 8 ? 1 : 0) * ramp(s, .3, .44);             // pink & red gems / crystals
const TEAL = (h, s) => (h >= 150 && h <= 248 ? 1 : 0) * ramp(s, .1, .16) * (1 - ramp(s, .36, .5)); // gold back's blue-green ground
const GREY = (h, s) => 1 - ramp(s, .14, .22);                                        // steel
const ROSE_ALL = (h, s) => (h >= 296 || h < 12 ? 1 : 0) * ramp(s, .1, .22);         // red crystals incl. pale highlights
const BLUE_ALL = (h, s) => (h >= 165 && h <= 252 ? 1 : 0) * ramp(s, .1, .22);        // blue crystals incl. pale highlights
const GOLD = (h, s) => (h >= 14 && h <= 66 ? 1 : 0) * ramp(s, .28, .4);             // gold metal

const V = {
  triple: { src: 'or', rules: [] },
  'grinder-addicted': { src: 'acier', rules: [] },
  mvp: { src: 'or', rules: [
    [BLUE, (h, s, v) => [38, Math.min(1, s * 1.05), Math.min(1, v * 1.12)]],
    [ROSE, (h, s, v) => [28, Math.min(1, s * 1.05), Math.min(1, v * 1.2)]],
    [TEAL, (h, s, v) => [30, s * .95, v * .78]] ] },
  'mvp-grinder': { src: 'or', rules: [
    [ROSE, (h, s, v) => [212, s, Math.min(1, v * 1.05)]],
    [GOLD, (h, s, v) => [h, s * .38, Math.min(1, v * 1.06)]] ] },  // half the gold turns to silver, like the frame
  'mvp-addicted': { src: 'or', rules: [
    [BLUE, (h, s, v) => [354, Math.min(1, s * 1.1), v * .95]],
    [ROSE, (h, s, v) => [352, Math.min(1, s * 1.1), v]],
    [TEAL, (h, s, v) => [350, Math.min(1, s * 1.1), v * .66]] ] },
  grinder: { src: 'acier', rules: [
    [ROSE_ALL, (h, s, v) => [212, s, Math.min(1, v * 1.04)]] ] },
  addicted: { src: 'acier', rules: [
    [BLUE_ALL, (h, s, v) => [356, Math.min(1, s * 1.08), v * .92]],
    [GREY, (h, s, v) => [24, Math.min(.5, s + .3), v * .92]] ] },
};

const files = readdirSync(DIR).filter((f) => f.endsWith('.png'));
const SRC = { or: files.find((f) => f.includes('legendary')), acier: files.find((f) => !f.includes('legendary')) };
const base = {};
for (const [k, f] of Object.entries(SRC)) base[k] = await sharp(DIR + f).trim({ background: '#000', threshold: 40 }).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
const R = Math.round(14 / 300 * W * .9);
const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="${R}" fill="#fff"/></svg>`);

for (const [name, v] of Object.entries(V)) {
  const d = Buffer.from(base[v.src]);
  if (v.rules.length) for (let i = 0; i < d.length; i += 4) {
    const [h, s, val] = rgb2hsv(d[i], d[i + 1], d[i + 2]);
    let r = d[i], g = d[i + 1], b = d[i + 2];
    for (const [test, map] of v.rules) {
      const w = test(h, s, val); if (w <= 0) continue;
      const [nr, ng, nb] = hsv2rgb(...map(h, s, val));
      r = r * (1 - w) + nr * w; g = g * (1 - w) + ng * w; b = b * (1 - w) + nb * w;
      break;
    }
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
  await sharp(d, { raw: { width: W, height: H, channels: 4 } }).composite([{ input: mask, blend: 'dest-in' }]).webp({ quality: 84, alphaQuality: 90 }).toFile(DIR + `dos-${name}.webp`);
  console.log('dos-' + name + '.webp');
}
