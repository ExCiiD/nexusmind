// Ascend themes v3: one derivation from (background, primary, secondary) to every token.
// The predefined themes are inputs to this same function, so Front codes one algorithm.
import { hexToOklch, oklchToHex, inGamut, apca, dE } from './color.mjs';

export const THRESH = { textHi: 90, textHiRaised: 80, text: 75, textLow: 60, accent: 60, data: 60, field: 30, ruleStrong: 15, rule: 7, onAccent: 75 };
// Data hues are fixed in every theme (severity + result + side). Lightness and chroma follow the background.
export const DATA_HUES = { fatale: 28, grave: 62, win: 150, blue: 245, behind: 45 };
const DATA_L_DARK = { fatale: 0.79, grave: 0.835, win: 0.80, blue: 0.775, behind: 0.74 };
const DATA_CHROMA = { fatale: 0.14, grave: 0.12, win: 0.14, blue: 0.095, behind: 0.07 };

const lc = (fg, bg) => Math.abs(apca(fg, bg));
const clip = (L, C, H) => { L = Math.min(1, Math.max(0, L)); while (C > 0 && !inGamut(L, C, H)) C -= 0.002; return oklchToHex(L, Math.max(0, C), H); };
const minLc = (hex, bgs) => Math.min(...bgs.map(b => lc(hex, b)));

// Walk L from `from` toward the text pole (dir +1 = lighter, -1 = darker) until `hex` reaches `need` on every bg.
function findL(from, C, H, dir, bgs, need, step = 0.0025) {
  for (let L = from; dir > 0 ? L <= 1.0001 : L >= -0.0001; L += dir * step) { const h = clip(L, C, H); if (minLc(h, bgs) >= need) return { hex: h, ok: true }; }
  return { hex: clip(dir > 0 ? 1 : 0, 0, H), ok: false };
}
const mixLab = (a, b, t) => { // OKLab mix, returns hex
  const A = hexToOklch(a), B = hexToOklch(b);
  const la = [A[0], A[1] * Math.cos(A[2] * Math.PI / 180), A[1] * Math.sin(A[2] * Math.PI / 180)];
  const lb = [B[0], B[1] * Math.cos(B[2] * Math.PI / 180), B[1] * Math.sin(B[2] * Math.PI / 180)];
  const m = la.map((v, i) => v + (lb[i] - v) * t); const C = Math.hypot(m[1], m[2]); let H = Math.atan2(m[2], m[1]) * 180 / Math.PI; if (H < 0) H += 360;
  return clip(m[0], C, H);
};
const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };

/**
 * derive({ bg, primary, secondary }) → { tokens, polarity, warnings, adjusted }
 * Every step is deterministic; see DIRECTION.md « Thèmes v3 » for the prose version.
 */
export function derive({ bg, primary, secondary }) {
  const warnings = []; const adjusted = [];
  let [L0, C0, H0] = hexToOklch(bg);
  if (C0 < 0.004) H0 = 0; // neutral background: no hue to carry
  // 1. Polarity: the text pole that contrasts more with the background.
  let dark = lc('#FFFFFF', bg) >= lc('#000000', bg);
  const d = dark ? 1 : -1;
  // 2. Mid-tone guard: if even pure white/black cannot reach text Lc 75 + a margin, push the bg away from the middle.
  let ground = bg;
  while (lc(dark ? '#FFFFFF' : '#000000', ground) < 96 && (dark ? L0 > 0 : L0 < 1)) { L0 -= d * 0.01; ground = clip(L0, C0, H0); }
  if (ground !== bg) { adjusted.push(`fond ${dark ? 'assombri' : 'éclairci'} de ${bg} à ${ground} pour garder le texte lisible`); }
  // Saturated backgrounds: surfaces keep the hue but cap chroma so text and data stay readable.
  const Cs = Math.min(C0, 0.09);
  // 3. Surfaces step toward the text pole (dark) or away (light: surfaces are lighter cards on a tinted page).
  // near black, OKLCH steps are invisible in sRGB: dark surfaces have a floor
  const surf = (dl, dc = 1, floor = 0) => clip(Math.max(L0 + d * dl, floor), Cs * dc, H0);
  // Light: on a tinted page the cards are lighter; on a near-white page they step slightly darker instead.
  const lightUp = L0 <= 0.955;
  const surface = dark ? surf(0.040, 1.25, 0.18) : lightUp ? clip(Math.min(1, L0 + 0.035), Cs * 0.6, H0) : clip(L0 - 0.025, Cs * 0.8 + 0.004, H0);
  const raised = dark ? surf(0.085, 1.4, 0.23) : lightUp ? clip(Math.min(1, L0 + 0.06), Cs * 0.4, H0) : clip(L0 - 0.05, Cs * 0.9 + 0.006, H0);
  // 4. Sidebar takes the theme: secondary hue, light chroma; hover and active from it.
  const [Ls, Csec, Hs] = hexToOklch(secondary);
  // the sidebar keeps the background hue, a little more saturated, so it reads as part of the theme
  const sbC = C0 < 0.004 ? 0 : Math.min(0.07, Cs * 1.3 + 0.006);
  const sidebar = clip(dark ? Math.max(L0 + 0.028, 0.12) : L0 + 0.02, sbC, H0);
  const sidebarHover = clip(hexToOklch(sidebar)[0] + d * (dark ? 0.045 : 0.03), sbC, H0);
  const bgs = [ground, surface, raised, sidebar, sidebarHover];
  // 5. Text levels: smallest step from the bg that reaches each APCA level on every surface.
  const tC = C0 < 0.004 ? 0 : Math.min(0.02, Cs * 0.5 + 0.004);
  // textHi: Lc 90 on page, surface and sidebar; Lc 80 on raised and sidebar hover. Keep the one nearer the pole.
  const hiA = findL(L0, tC * 0.6, H0, d, [ground, surface, sidebar], THRESH.textHi), hiB = findL(L0, tC * 0.6, H0, d, [raised, sidebarHover], THRESH.textHiRaised);
  const hiBase = (hexToOklch(hiA.hex)[0] - hexToOklch(hiB.hex)[0]) * d >= 0 ? hiA.hex : hiB.hex;
  // headings sit 0.03 L beyond the minimum, for a crisp top level
  const textHi = { ok: hiA.ok && hiB.ok, hex: clip(hexToOklch(hiBase)[0] + d * 0.03, tC * 0.6, H0) };
  const text = findL(L0, tC, H0, d, bgs, THRESH.text);
  const textLow = findL(L0, tC * 1.2, H0, d, bgs, THRESH.textLow);
  const field = findL(L0, tC * 1.5, H0, d, [ground, surface, raised], THRESH.field);
  const ruleStrong = findL(L0, tC * 1.6, H0, d, [ground, surface, raised], THRESH.ruleStrong);
  const rule = findL(L0, tC * 1.6, H0, d, [surface, raised], THRESH.rule);
  if (!textHi.ok) warnings.push('texte principal sous Lc 90 sur ce fond');
  // 6. Accent and secondary: keep hue and chroma, move L toward the text pole only as far as Lc 60 needs.
  const tune = (hex, name) => {
    const [L, C, H] = hexToOklch(hex);
    let r = minLc(hex, [ground, surface, raised, sidebar]) >= THRESH.accent ? { hex, ok: true } : findL(L, C, H, d, [ground, surface, raised, sidebar], THRESH.accent);
    if (r.hex !== hex) adjusted.push(`${name} ${hex} → ${r.hex} (Lc 60 sur les surfaces)`);
    return r.hex;
  };
  const accent = tune(primary, 'primaire');
  const second = tune(secondary, 'secondaire');
  // 7. Text on filled accent: the darker or lighter ink that reads best; must reach Lc 75.
  const inks = [clip(0.16, Math.min(0.03, Cs), H0), '#FFFFFF', '#000000'];
  const onOf = c => inks.reduce((best, k) => lc(k, c) > lc(best, c) ? k : best, inks[0]);
  let accentF = accent;
  { let [L, C, H] = hexToOklch(accentF); while (lc(onOf(accentF), accentF) < THRESH.onAccent && L > 0 && L < 1) { L += d * 0.005; accentF = clip(L, C, H); } }
  if (accentF !== accent) adjusted.push(`primaire ${accent} → ${accentF} (texte du bouton Lc 75)`);
  const onAccent = onOf(accentF);
  if (lc(onAccent, accentF) < THRESH.onAccent) warnings.push(`texte sur bouton primaire Lc ${lc(onAccent, accentF).toFixed(0)} < 75`);
  // 8. Sidebar active: 16 % accent over the sidebar, label in accent if it reads, else textHi.
  const sidebarActive = mixLab(sidebar, accentF, dark ? 0.16 : 0.12);
  const sidebarActiveText = lc(accentF, sidebarActive) >= THRESH.accent ? accentF : textHi.hex;
  // 9. Data colours: fixed hues; L from the polarity start, walked until Lc 60 on the surfaces.
  const data = {};
  for (const [k, H] of Object.entries(DATA_HUES)) {
    const start = dark ? DATA_L_DARK[k] : 0.62;
    data[k] = findL(start, DATA_CHROMA[k], H, d, [ground, surface, raised], THRESH.data).hex;
  }
  // 10. Warnings: accent or secondary too close to a severity / result colour; background on a severity hue.
  for (const [nm, c, strict] of [['primaire', accentF, true], ['secondaire', second, false]]) {
    const [, Cc, Hc] = hexToOklch(c);
    for (const k of ['fatale', 'grave', 'win']) {
      const [, Ck, Hk] = hexToOklch(data[k]);
      if ((Cc > 0.05 && hueGap(Hc, Hk) < 22) || dE(c, data[k]) < (strict ? 0.09 : 0.06)) warnings.push(`couleur ${nm} proche de « ${k} » (écart de teinte ${hueGap(Hc, Hk).toFixed(0)}°, ΔE ${dE(c, data[k]).toFixed(3)}) : les glyphes restent, la couleur perd son sens`);
    }
  }
  if (C0 > 0.06) for (const k of ['fatale', 'grave', 'win']) if (hueGap(H0, DATA_HUES[k]) < 25) warnings.push(`fond dans la teinte de « ${k} » : la couleur ${k} se lit mal, seuls les glyphes la distinguent`);
  const tokens = {
    ground, surface, raised, sidebar, sidebarHover, sidebarActive, sidebarActiveText,
    rule: rule.hex, ruleStrong: ruleStrong.hex, field: field.hex,
    textLow: textLow.hex, text: text.hex, textHi: textHi.hex,
    accent: accentF, onAccent, secondary: second, ...data,
  };
  return { tokens, polarity: dark ? 'sombre' : 'clair', warnings, adjusted };
}

// Contrast report for one token set.
export function check(t) {
  const rows = []; let fails = 0;
  const req = [['textHi', ['ground', 'surface', 'sidebar'], THRESH.textHi], ['textHi', ['raised'], THRESH.textHiRaised], ['text', ['ground', 'surface', 'raised', 'sidebar'], THRESH.text], ['textLow', ['ground', 'surface', 'raised', 'sidebar'], THRESH.textLow],
    ['accent', ['ground', 'surface', 'raised', 'sidebar'], THRESH.accent], ['secondary', ['ground', 'surface', 'raised'], THRESH.accent], ['sidebarActiveText', ['sidebarActive'], THRESH.accent],
    ['fatale', ['surface', 'raised'], THRESH.data], ['grave', ['surface', 'raised'], THRESH.data], ['win', ['surface', 'raised'], THRESH.data], ['blue', ['surface', 'raised'], THRESH.data],
    ['field', ['surface'], THRESH.field], ['ruleStrong', ['surface'], THRESH.ruleStrong]];
  for (const [fg, bgs, min] of req) for (const b of bgs) { const v = lc(t[fg], t[b]); const ok = v >= min - 0.05; if (!ok) fails++; rows.push(`${(fg + ' / ' + b).padEnd(32)} Lc ${v.toFixed(1).padStart(5)}  ${ok ? 'ok' : 'SOUS ' + min}`); }
  for (const [fg, b] of [['onAccent', 'accent']]) { const v = lc(t[fg], t[b]); const ok = v >= THRESH.onAccent; if (!ok) fails++; rows.push(`${(fg + ' / ' + b).padEnd(32)} Lc ${v.toFixed(1).padStart(5)}  ${ok ? 'ok' : 'SOUS 75'}`); }
  const sep = ['fatale', 'grave', 'win', 'blue'].map(k => `${k} ΔE ${dE(t.accent, t[k]).toFixed(3)}`).join(' · ');
  rows.push('accent vs données : ' + sep);
  return { rows, fails };
}
