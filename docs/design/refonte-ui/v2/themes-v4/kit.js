// Lot 17 · Thèmes v4 : palettes de base + thème personnalisé, contrôle APCA. Plain script (browser) or vm (node).
// Exposes globalThis.ThemeKit = { PALETTES, check, derive, fix, encode, decode, apca, oklch }.
(function () {
  // ------------------------------------------------------------ colour maths (same as themes-v3/color.mjs)
  const s2l = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const l2s = (c) => { const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; return Math.round(Math.min(1, Math.max(0, v)) * 255); };
  const rgb = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const hex = (r) => '#' + r.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  function oklch(h) {
    const [r, g, b] = rgb(h).map(s2l);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    let H = Math.atan2(B, A) * 180 / Math.PI; if (H < 0) H += 360; return [L, Math.hypot(A, B), H];
  }
  function fromOklch(L, C, H) {
    L = Math.min(1, Math.max(0, L));
    for (let c = C; c >= 0; c -= 0.004) {
      const a = c * Math.cos(H * Math.PI / 180), b = c * Math.sin(H * Math.PI / 180);
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (v.every((x) => x >= -0.001 && x <= 1.001)) return hex(v.map(l2s));
    }
    return hex([0, 0, 0].map(() => l2s(L)));
  }
  const sY = (h) => { const [r, g, b] = rgb(h).map((c) => Math.pow(c / 255, 2.4)); return 0.2126729 * r + 0.7151522 * g + 0.072175 * b; };
  function apca(fg, bg) {
    let t = sY(fg), b = sY(bg); const bt = 0.022, bc = 1.414;
    t = t > bt ? t : t + Math.pow(bt - t, bc); b = b > bt ? b : b + Math.pow(bt - b, bc);
    if (Math.abs(b - t) < 0.0005) return 0;
    let o; if (b > t) { const x = (Math.pow(b, 0.56) - Math.pow(t, 0.57)) * 1.14; o = x < 0.1 ? 0 : x - 0.027; } else { const x = (Math.pow(b, 0.65) - Math.pow(t, 0.62)) * 1.14; o = x > -0.1 ? 0 : x + 0.027; }
    return Math.abs(o * 100);
  }
  const mix = (a, b, k) => { const A = rgb(a).map(s2l), B = rgb(b).map(s2l); return hex(A.map((v, i) => l2s(v * (1 - k) + B[i] * k))); };
  const dE = (a, b) => { const [L1, C1, H1] = oklch(a), [L2, C2, H2] = oklch(b); return Math.hypot(L1 - L2, C1 * Math.cos(H1 * Math.PI / 180) - C2 * Math.cos(H2 * Math.PI / 180), C1 * Math.sin(H1 * Math.PI / 180) - C2 * Math.sin(H2 * Math.PI / 180)); };

  // ------------------------------------------------------------ thresholds (themes v3, unchanged)
  const TH = { textHi: 90, text: 75, textLow: 60, accent: 60, onAccent: 75, data: 60, ruleStrong: 15, rule: 7 };
  // Walk a colour's lightness away from the background(s) until it reaches Lc `min` on all of them.
  function reach(color, bgs, min) {
    if (bgs.every((b) => apca(color, b) >= min)) return color;
    const [L, C, H] = oklch(color), dark = oklch(bgs[0])[0] < 0.6, d = dark ? 1 : -1;
    for (let k = 1; k <= 100; k++) { const c = fromOklch(L + d * k * 0.01, C, H); if (bgs.every((b) => apca(c, b) >= min)) return c; }
    return dark ? '#FFFFFF' : '#000000';
  }

  // Button fill: the accent, moved away from its ink until the label reaches Lc 75.
  function fillFor(accent) {
    const ink = apca('#000000', accent) >= apca('#FFFFFF', accent) ? '#000000' : '#FFFFFF';
    const [L, C, H] = oklch(accent), d = ink === '#000000' ? 1 : -1; let f = accent;
    for (let k = 0; k <= 60 && apca(ink, f) < TH.onAccent; k++) f = fromOklch(L + d * k * 0.01, C, H);
    return { fill: f, ink };
  }

  // ------------------------------------------------------------ base palettes (published, free to reuse) + 2 of ours
  // [id, name, origin, licence, url, { sidebar, ground, surface, raised, rule, ruleStrong, textHi, text, textLow, accent, fatale, grave, win, blue }]
  const P = [
    ['obsidian', 'Obsidian & Molten Gold', 'Ascend (refonte v2, 06/12)', 'Ascend', '', { sidebar: '#0E1118', ground: '#07080C', surface: '#0E1118', raised: '#161C28', rule: '#1C2333', ruleStrong: '#2C3548', textHi: '#F4F6FA', text: '#B4BCCD', textLow: '#6E7891', accent: '#E5A93C', fatale: '#FF5E5B', grave: '#FF9F43', win: '#2ED573', blue: '#4DA3FF' }],
    ['cendre-or', 'Cendre et or', 'Ascend (Lot 14)', 'Ascend', '', { sidebar: '#120D08', ground: '#0D0A06', surface: '#1C140C', raised: '#2A1D11', rule: '#3D2F1F', ruleStrong: '#6B5330', textHi: '#F5E3BE', text: '#D9CDB8', textLow: '#A8987D', accent: '#D4A24C', fatale: '#F08A7E', grave: '#F0A860', win: '#7FCB8E', blue: '#81BCEF' }],
    ['arene', 'Arène', 'Ascend, inspiré des habillages esport (encre marine, accent turquoise)', 'Ascend', '', { sidebar: '#080C18', ground: '#0B1020', surface: '#131A2E', raised: '#1C2540', rule: '#26304D', ruleStrong: '#3A4670', textHi: '#EEF2FF', text: '#C9D2EE', textLow: '#8E99BF', accent: '#2EE6C5', fatale: '#FF7A8A', grave: '#FFB357', win: '#7DDC6A', blue: '#6AB8FF' }],
    ['mocha', 'Catppuccin Mocha', 'Catppuccin', 'MIT', 'https://github.com/catppuccin/palette', { sidebar: '#11111B', ground: '#1E1E2E', surface: '#313244', raised: '#45475A', rule: '#45475A', ruleStrong: '#585B70', textHi: '#CDD6F4', text: '#BAC2DE', textLow: '#A6ADC8', accent: '#CBA6F7', fatale: '#F38BA8', grave: '#FAB387', win: '#A6E3A1', blue: '#89B4FA' }],
    ['latte', 'Catppuccin Latte', 'Catppuccin', 'MIT', 'https://github.com/catppuccin/palette', { sidebar: '#DCE0E8', ground: '#E6E9EF', surface: '#EFF1F5', raised: '#CCD0DA', rule: '#CCD0DA', ruleStrong: '#BCC0CC', textHi: '#4C4F69', text: '#5C5F77', textLow: '#6C6F85', accent: '#8839EF', fatale: '#D20F39', grave: '#FE640B', win: '#40A02B', blue: '#1E66F5' }],
    ['nord', 'Nord', 'Arctic Ice Studio', 'MIT', 'https://www.nordtheme.com', { sidebar: '#2E3440', ground: '#3B4252', surface: '#434C5E', raised: '#4C566A', rule: '#4C566A', ruleStrong: '#616E88', textHi: '#ECEFF4', text: '#E5E9F0', textLow: '#D8DEE9', accent: '#88C0D0', fatale: '#BF616A', grave: '#D08770', win: '#A3BE8C', blue: '#81A1C1' }],
    ['dracula', 'Dracula', 'Dracula Theme', 'MIT', 'https://draculatheme.com', { sidebar: '#21222C', ground: '#282A36', surface: '#303341', raised: '#44475A', rule: '#44475A', ruleStrong: '#6272A4', textHi: '#F8F8F2', text: '#E2E2DC', textLow: '#6272A4', accent: '#FF79C6', fatale: '#FF5555', grave: '#FFB86C', win: '#50FA7B', blue: '#8BE9FD' }],
    ['gruvbox', 'Gruvbox', 'morhetz/gruvbox', 'MIT', 'https://github.com/morhetz/gruvbox', { sidebar: '#1D2021', ground: '#282828', surface: '#32302F', raised: '#3C3836', rule: '#3C3836', ruleStrong: '#504945', textHi: '#FBF1C7', text: '#EBDBB2', textLow: '#A89984', accent: '#FABD2F', fatale: '#FB4934', grave: '#FE8019', win: '#B8BB26', blue: '#83A598' }],
    ['rosepine', 'Rosé Pine', 'Rosé Pine', 'MIT', 'https://rosepinetheme.com', { sidebar: '#1F1D2E', ground: '#191724', surface: '#1F1D2E', raised: '#26233A', rule: '#26233A', ruleStrong: '#403D52', textHi: '#E0DEF4', text: '#E0DEF4', textLow: '#908CAA', accent: '#EBBCBA', fatale: '#EB6F92', grave: '#F6C177', win: '#9CCFD8', blue: '#C4A7E7' }],
    ['dawn', 'Rosé Pine Dawn', 'Rosé Pine', 'MIT', 'https://rosepinetheme.com', { sidebar: '#F2E9E1', ground: '#FAF4ED', surface: '#FFFAF3', raised: '#F2E9E1', rule: '#DFDAD9', ruleStrong: '#CECACD', textHi: '#575279', text: '#575279', textLow: '#797593', accent: '#D7827E', fatale: '#B4637A', grave: '#EA9D34', win: '#286983', blue: '#907AA9' }],
    ['ayu-light', 'Ayu Light', 'ayu-theme', 'MIT', 'https://github.com/ayu-theme/ayu-colors', { sidebar: '#F3F4F5', ground: '#F8F9FA', surface: '#FFFFFF', raised: '#EDEFF1', rule: '#E7EAED', ruleStrong: '#C9CDD2', textHi: '#2A2F36', text: '#5C6166', textLow: '#787B80', accent: '#FA8D3E', fatale: '#E65050', grave: '#ED9366', win: '#6CBF43', blue: '#399EE6' }],
    ['solar-dark', 'Solarized Dark', 'Ethan Schoonover', 'MIT', 'https://ethanschoonover.com/solarized/', { sidebar: '#00252F', ground: '#002B36', surface: '#073642', raised: '#0A4250', rule: '#0A4250', ruleStrong: '#586E75', textHi: '#EEE8D5', text: '#93A1A1', textLow: '#839496', accent: '#268BD2', fatale: '#DC322F', grave: '#CB4B16', win: '#859900', blue: '#268BD2' }],
    ['solar-light', 'Solarized Light', 'Ethan Schoonover', 'MIT', 'https://ethanschoonover.com/solarized/', { sidebar: '#EEE8D5', ground: '#FDF6E3', surface: '#FFFCF3', raised: '#EEE8D5', rule: '#E4DDC8', ruleStrong: '#93A1A1', textHi: '#073642', text: '#586E75', textLow: '#657B83', accent: '#268BD2', fatale: '#DC322F', grave: '#CB4B16', win: '#859900', blue: '#6C71C4' }],
    ['everforest', 'Everforest', 'sainnhe/everforest', 'MIT', 'https://github.com/sainnhe/everforest', { sidebar: '#232A2E', ground: '#2D353B', surface: '#343F44', raised: '#3D484D', rule: '#3D484D', ruleStrong: '#475258', textHi: '#D3C6AA', text: '#D3C6AA', textLow: '#9DA9A0', accent: '#A7C080', fatale: '#E67E80', grave: '#E69875', win: '#83C092', blue: '#7FBBB3' }],
    ['kanagawa', 'Kanagawa', 'rebelot/kanagawa.nvim', 'MIT', 'https://github.com/rebelot/kanagawa.nvim', { sidebar: '#16161D', ground: '#1F1F28', surface: '#2A2A37', raised: '#363646', rule: '#363646', ruleStrong: '#54546D', textHi: '#DCD7BA', text: '#C8C093', textLow: '#727169', accent: '#E6C384', fatale: '#E46876', grave: '#FFA066', win: '#98BB6C', blue: '#7FB4CA' }],
  ];

  // Every token of a theme from its palette values: fill the derived tokens, bring each text/data colour to its
  // threshold (logged as « ajusté » when the published value was too faint), choose the on-accent ink.
  function complete(v) {
    const t = { ...v }, adj = [];
    const fit = (k, bgs, min) => { const n = reach(t[k], bgs, min); if (n !== t[k]) { adj.push(`${k} ${t[k]} → ${n} (Lc ${apca(t[k], bgs[0]).toFixed(0)} → ≥ ${min})`); t[k] = n; } };
    const dark = oklch(t.ground)[0] < 0.6;
    t.sidebarText = apca(t.text, t.sidebar) >= TH.text ? t.text : reach(t.text, [t.sidebar], TH.text);
    if (t.sidebarText !== t.text) adj.push(`sidebarText ${t.text} → ${t.sidebarText} (texte de la barre adapté à son fond)`);
    fit('textHi', [t.ground, t.surface], TH.textHi); fit('text', [t.ground, t.surface], TH.text); fit('textLow', [t.ground, t.surface], TH.textLow);
    fit('accent', [t.surface, t.ground], TH.accent);
    for (const k of ['fatale', 'grave', 'win', 'blue']) fit(k, [t.surface, t.ground], TH.data);
    { const f = fillFor(t.accent); t.accentFill = f.fill; t.onAccent = f.ink; if (f.fill !== t.accent) adj.push(`accentFill ${t.accent} → ${f.fill} (fond des boutons, pour que leur texte atteigne Lc 75)`); }
    t.sidebarHover = mix(t.sidebar, t.sidebarText, dark ? 0.07 : 0.06);
    t.sidebarActive = mix(t.sidebar, t.accent, dark ? 0.18 : 0.14);
    t.sidebarActiveText = apca(t.accent, t.sidebarActive) >= TH.accent ? t.accent : reach(t.accent, [t.sidebarActive], TH.accent);
    if (apca(t.rule, t.surface) < TH.rule) { const n = reach(t.rule, [t.surface], TH.rule); adj.push(`rule ${t.rule} → ${n}`); t.rule = n; }
    if (apca(t.ruleStrong, t.surface) < TH.ruleStrong) { const n = reach(t.ruleStrong, [t.surface], TH.ruleStrong); adj.push(`ruleStrong ${t.ruleStrong} → ${n}`); t.ruleStrong = n; }
    return { tokens: t, adjusted: adj };
  }

  // The pairs a person reads, with their threshold (used for the palettes report and the editor's live warnings).
  function check(t) {
    const P = [['Titre sur le fond', t.textHi, t.ground, TH.textHi], ['Texte sur le fond', t.text, t.ground, TH.text], ['Texte sur une carte', t.text, t.surface, TH.text], ['Texte secondaire sur une carte', t.textLow, t.surface, TH.textLow], ['Texte de la barre latérale', t.sidebarText, t.sidebar, TH.text], ['Élément actif de la barre', t.sidebarActiveText, t.sidebarActive, TH.accent], ['Accent sur une carte', t.accent, t.surface, TH.accent], ['Texte d’un bouton', t.onAccent, t.accentFill, TH.onAccent], ['Défaite / ?? sur une carte', t.fatale, t.surface, TH.data], ['? sur une carte', t.grave, t.surface, TH.data], ['Victoire sur une carte', t.win, t.surface, TH.data], ['Donnée bleue sur une carte', t.blue, t.surface, TH.data], ['Bordure de carte', t.rule, t.surface, TH.rule]];
    return P.map(([name, fg, bg, min]) => ({ name, fg, bg, min, lc: +apca(fg, bg).toFixed(1), ok: apca(fg, bg) >= min - 0.05 }));
  }

  // Custom theme: 5 colours the player picks (+ borders optional) → every token. The player's own colours are never
  // changed here; only the derived ones are fitted. `check` then reports what is below threshold, and `fix` nudges.
  function derive(inp) {
    const { sidebar, ground, text, surface, accent } = inp; const dark = oklch(ground)[0] < 0.6;
    const [L, C, H] = oklch(text), d = dark ? 1 : -1;
    const t = { sidebar, ground, surface, text, accent };
    t.textHi = reach(fromOklch(L + d * 0.06, C * 0.9, H), [ground, surface], TH.textHi);
    t.textLow = reach(mix(text, surface, 0.32), [ground, surface], TH.textLow);
    t.raised = mix(surface, text, 0.07);
    t.rule = inp.border || reach(mix(surface, text, 0.14), [surface], TH.rule); t.ruleStrong = reach(mix(surface, text, 0.26), [surface], TH.ruleStrong);
    // the sidebar text follows the SIDEBAR's own background, not the app background (bug of 02/12)
    t.sidebarText = apca(text, sidebar) >= TH.text ? text : reach(apca('#FFFFFF', sidebar) > apca('#000000', sidebar) ? '#E8E8E8' : '#1A1A1A', [sidebar], TH.text);
    const cardDark = oklch(surface)[0] < 0.6;
    const hue = (h) => reach(fromOklch(cardDark ? 0.75 : 0.5, 0.14, h), [surface], TH.data);   // data colours live on cards
    t.fatale = hue(25); t.grave = hue(62); t.win = hue(150); t.blue = hue(245);
    { const f = fillFor(accent); t.accentFill = f.fill; t.onAccent = f.ink; }
    t.sidebarHover = mix(sidebar, t.sidebarText, 0.07); t.sidebarActive = mix(sidebar, accent, 0.18);
    t.sidebarActiveText = apca(accent, t.sidebarActive) >= TH.accent ? accent : reach(accent, [t.sidebarActive], TH.accent);
    return t;
  }
  // « Corriger » : move only the colour the player asked about, the smallest step that passes.
  function fix(inp, key) {
    const min = { text: TH.text, accent: TH.accent, border: TH.rule, surface: TH.data }[key];
    if (key === 'surface') {
      // move the card background away from the text until text AND data colours can pass
      const [L, C, H] = oklch(inp.surface), d = oklch(inp.text)[0] > 0.6 ? -1 : 1; let s = inp.surface;
      for (let i = 1; i <= 80; i++) { s = fromOklch(L + d * i * 0.01, C, H); const t = derive({ ...inp, surface: s }); if (apca(inp.text, s) >= TH.text && ['fatale', 'grave', 'win', 'blue'].every((x) => apca(t[x], s) >= TH.data)) break; }
      return { ...inp, surface: s };
    }
    const bgs = { text: [inp.ground, inp.surface], accent: [inp.surface], border: [inp.surface] }[key];
    const n = reach(inp[key], bgs, min);
    if (bgs.every((g) => apca(n, g) >= min)) return { ...inp, [key]: n };
    // the colour alone cannot pass (mid-tone background): fix the card background instead
    return fix({ ...inp, [key]: n }, 'surface');
  }
  // Share code: ASC1- + base64url of the 5 or 6 colours (15-18 bytes) → 26-30 characters.
  const ORDER = ['sidebar', 'ground', 'text', 'surface', 'accent', 'border'];
  function encode(inp) { const bytes = ORDER.filter((k) => inp[k]).flatMap((k) => rgb(inp[k])); const b = typeof btoa === 'function' ? btoa(String.fromCharCode(...bytes)) : Buffer.from(bytes).toString('base64'); return 'ASC1-' + b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function decode(code) { const s = code.trim().replace(/^ASC1-/, '').replace(/-/g, '+').replace(/_/g, '/'); const raw = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'); const by = [...raw].map((c) => c.charCodeAt(0)); const o = {}; ORDER.forEach((k, i) => { if (by.length >= i * 3 + 3) o[k] = hex(by.slice(i * 3, i * 3 + 3)); }); return o; }

  const PALETTES = P.map(([id, name, origin, licence, url, v]) => { const c = complete(v); return { id, name, origin, licence, url, light: oklch(v.ground)[0] >= 0.6, source: v, ...c }; });
  globalThis.ThemeKit = { PALETTES, check, derive, fix, encode, decode, apca, oklch, dE, mix, TH };
})();
