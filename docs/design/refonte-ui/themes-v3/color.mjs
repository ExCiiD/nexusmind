// OKLCH <-> sRGB, APCA (0.0.98G-4g), WCAG 2 ratio
export function srgbToLinear(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
export function linearToSrgb(c) { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); }
export function hexToRgb(h) { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); }
export function rgbToHex(r) { return '#' + r.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(); }
export function hexToOklch(h) {
  const [r, g, b] = hexToRgb(h).map(srgbToLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  const C = Math.hypot(A, B); let H = Math.atan2(B, A) * 180 / Math.PI; if (H < 0) H += 360;
  return [L, C, H];
}
export function oklchToHex(L, C, H) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bb = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  return rgbToHex([r, g, bb].map(linearToSrgb));
}
export function inGamut(L, C, H) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
  return v.every(x => x >= -0.001 && x <= 1.001);
}
function relLum(h) { const [r, g, b] = hexToRgb(h).map(srgbToLinear); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }
export function wcag(fg, bg) { const a = relLum(fg), b = relLum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
// APCA 0.0.98G-4g
function sY(h) { const [r, g, b] = hexToRgb(h).map(c => Math.pow(c / 255, 2.4)); return 0.2126729 * r + 0.7151522 * g + 0.0721750 * b; }
export function apca(fg, bg) {
  let t = sY(fg), b = sY(bg); const bt = 0.022, bc = 1.414;
  t = t > bt ? t : t + Math.pow(bt - t, bc); b = b > bt ? b : b + Math.pow(bt - b, bc);
  if (Math.abs(b - t) < 0.0005) return 0;
  let out;
  if (b > t) { const s = (Math.pow(b, 0.56) - Math.pow(t, 0.57)) * 1.14; out = s < 0.1 ? 0 : s - 0.027; }
  else { const s = (Math.pow(b, 0.65) - Math.pow(t, 0.62)) * 1.14; out = s > -0.1 ? 0 : s + 0.027; }
  return out * 100;
}
export function dE(h1, h2) { // deltaE OK (Euclidean in OKLab)
  const [L1, C1, H1] = hexToOklch(h1), [L2, C2, H2] = hexToOklch(h2);
  const a1 = C1 * Math.cos(H1 * Math.PI / 180), b1 = C1 * Math.sin(H1 * Math.PI / 180);
  const a2 = C2 * Math.cos(H2 * Math.PI / 180), b2 = C2 * Math.sin(H2 * Math.PI / 180);
  return Math.hypot(L1 - L2, a1 - a2, b1 - b2);
}
