// New MVP / Grinder frames from the painted combo art: the red gems (Addicted's mark) are turned into the frame's own
// stone: golden topaz for MVP (from mvp-addicted), sapphire for Grinder (from grinder-addicted).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const sharp = require('sharp');
const SRC = 'D:/DEV/NexusMind/NexusMind/src/assets/frames/';
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/cadres-v3/';
mkdirSync(OUT, { recursive: true });

function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx ? d / mx : 0, mx]; }
function hsv2rgb(h, s, v) { const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c; const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }

async function recolor(src, name, hue, { satMul = 1, valMul = 1, maxRedHue = 22 } = {}) {
  const { data, info } = await sharp(SRC + src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 8) continue;
    const [h, s, v] = rgb2hsv(data[i], data[i + 1], data[i + 2]);
    const red = (h >= 338 || h <= maxRedHue) && s > 0.42 && v > 0.12;
    if (!red) continue;
    // soften the edge of the selection: weight by saturation
    const w = Math.min(1, (s - 0.42) / 0.18);
    const [r, g, b] = hsv2rgb(hue, Math.min(1, s * satMul), Math.min(1, v * valMul));
    data[i] = data[i] * (1 - w) + r * w; data[i + 1] = data[i + 1] * (1 - w) + g * w; data[i + 2] = data[i + 2] * (1 - w) + b * w; n++;
  }
  await sharp(data, { raw: info }).webp({ quality: 92, alphaQuality: 100 }).toFile(OUT + name + '.webp');
  console.log(name, n, 'px recoloured');
}
await recolor('mvp-addicted.webp', 'mvp', 33, { satMul: 0.95, valMul: 1.45 });
await recolor('grinder-addicted.webp', 'grinder', 214, { satMul: 1, valMul: 1.05 });
