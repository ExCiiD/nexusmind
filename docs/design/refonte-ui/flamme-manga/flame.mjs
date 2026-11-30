// Procedural manga flame for the Lobby card streak (CardFlame). Pure: flameSvg(style, stage, frame, palette) -> SVG markup.
// Coordinates: the frame box of CardFlame (100 x 175; card edges x 5.4 / 94.6, y 9.4 / 165.6). The asset viewBox
// extends it so the fire can rise above the card: VIEW below.
export const VIEW = { x: -16, y: -58, w: 132, h: 248 };
export const FRAMES = 10;
export const INK = '#120a0e';
export const YELLOW = '#FFD23F';

const R = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const f2 = (n) => Math.round(n * 100) / 100;
const TAU = Math.PI * 2;

// Smooth closed path through points; indices in `corners` stay sharp.
function path(pts, corners) {
  const n = pts.length; let d = `M${f2(pts[0][0])} ${f2(pts[0][1])}`;
  const tan = (i) => {
    const p = pts[(i - 1 + n) % n], c = pts[i], q = pts[(i + 1) % n];
    if (corners.has(i)) return [0, 0];
    return [(q[0] - p[0]) / 6, (q[1] - p[1]) / 6];
  };
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], ta = tan(i), tb = tan((i + 1) % n);
    d += `C${f2(a[0] + ta[0])} ${f2(a[1] + ta[1])} ${f2(b[0] - tb[0])} ${f2(b[1] - tb[1])} ${f2(b[0])} ${f2(b[1])}`;
  }
  return d + 'Z';
}

// Spine: heading integrated along the length, so tips can really hook over.
function spine(t) {
  const N = 14, pts = [], hd = [];
  let x = t.x, y = t.y; const ds = t.L / N;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const h = t.dir + t.sway * Math.sin(TAU * 0.8 * s + t.ph) * s + t.curl * Math.pow(s, 2.4);
    pts.push([x, y]); hd.push(h);
    x += Math.cos(h) * ds; y += Math.sin(h) * ds;
  }
  return { pts, hd, N };
}

// Outline of one band: sampled up to `fl` of the spine, width `fw * W` tapering to a point; `grow` inflates it (ink).
function outline(t, sp, fl, fw, grow = 0, side = 0) {
  const n = Math.max(3, Math.round(sp.N * fl)); const L = [], Rt = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n; const [x, y] = sp.pts[i]; const h = sp.hd[i];
    const nx = -Math.sin(h), ny = Math.cos(h);
    let w = fw * t.W * Math.pow(1 - s, 1.35) * (1 + 0.6 * s);
    // a lopsided flank: one side swells, the other is cut in (asymmetry, nothing round)
    const wl = w * (1 + t.asym * Math.sin(Math.PI * s)) + grow * (1 - 0.8 * s);
    const wr = w * (1 - t.asym * 0.6 * Math.sin(Math.PI * s)) + grow * (1 - 0.8 * s);
    if (i < n) { L.push([x + nx * wl, y + ny * wl]); Rt.push([x - nx * wr, y - ny * wr]); }
  }
  // tip: run a little past the last sample, longer for the ink so the point stays sharp
  const h = sp.hd[n], [ex, ey] = sp.pts[n]; const ext = grow * 1.2;
  const tip = [ex + Math.cos(h) * ext, ey + Math.sin(h) * ext];
  const h0 = sp.hd[0];
  const root = [t.x - Math.cos(h0) * (fw * t.W * 0.45 + grow), t.y - Math.sin(h0) * (fw * t.W * 0.45 + grow)];
  if (side === 1) return { pts: [...L, tip, ...[...sp.pts.slice(0, n)].reverse()], corners: new Set([L.length]) };
  if (side === -1) return { pts: [...sp.pts.slice(0, n), tip, ...[...Rt].reverse()], corners: new Set([n]) };
  const pts = [root, ...L, tip, ...[...Rt].reverse()];
  return { pts, corners: new Set([L.length + 1]) };
}

// Two-ended flake for the detached fragments.
function flake(cx, cy, len, wid, ang, bend) {
  const N = 8, L = [], Rr = []; let x = cx - Math.cos(ang) * len / 2, y = cy - Math.sin(ang) * len / 2;
  const spts = [];
  for (let i = 0; i <= N; i++) { const s = i / N; const h = ang + bend * (s - 0.5) * 2; spts.push([x, y, h]); x += Math.cos(h) * len / N; y += Math.sin(h) * len / N; }
  for (let i = 1; i < N; i++) { const s = i / N; const [px, py, h] = spts[i]; const w = wid * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.8)), 0.9); const nx = -Math.sin(h), ny = Math.cos(h); L.push([px + nx * w, py + ny * w]); Rr.push([px - nx * w * 0.55, py - ny * w * 0.55]); }
  const pts = [spts[0], ...L, spts[N], ...Rr.reverse()].map((p) => [p[0], p[1]]);
  return { pts, corners: new Set([0, L.length + 1]) };
}

const UP = -Math.PI / 2, D = Math.PI / 180;

// ---------------------------------------------------------------- layout: where the tongues stand per stage
function layout(stage, st) {
  const rnd = R(1000 + stage);
  const T = []; const big = stage === 6 ? 1.4 : 1;
  const add = (x, y, dirDeg, L, W, o = {}) => T.push({ x, y, dir: dirDeg * D, L: L * big * st.len, W: W * big * st.wid, seed: Math.floor(rnd() * 1e9), main: !!o.main, branch: o.branch ?? (L > 9 ? 1 : 0), z: o.z ?? L });
  const cluster = (x, y, s, lean = 0) => {
    add(x - 3.4 * s, y + 0.5, -90 - 22 + lean, 18 * s, 2.7 * s, { branch: 1 });
    add(x + 3.8 * s, y + 0.5, -90 + 18 + lean, 21 * s, 2.9 * s, { branch: 1 });
    add(x + 0.4 * s, y, -90 + lean, 31 * s, 3.6 * s, { main: true, branch: 2 });
    add(x - 6.5 * s, y + 1, -90 - 42 + lean, 10 * s, 1.9 * s, { branch: 0 });
    add(x + 7 * s, y + 1, -90 + 44 + lean, 9 * s, 1.7 * s, { branch: 0 });
  };
  const edgeTop = (density, Lmin, Lmax) => { for (let x = 8; x <= 92; x += density) add(x + (rnd() - 0.5) * 2, 9.6, -90 + (x - 50) * 0.5 + (rnd() - 0.5) * 24, (Lmin + rnd() * (Lmax - Lmin)) * (rnd() < 0.2 ? 1.7 : 1), 1.1 + rnd() * 0.6, { branch: 0 }); };
  const side = (y0, y1, density, Lmin, Lmax) => {
    for (let y = y0; y <= y1; y += density) for (const sx of [-1, 1]) {
      const k = 1 - (y - y0) / Math.max(1, y1 - y0) * 0.35;
      add(sx < 0 ? 5.4 : 94.6, y + (rnd() - 0.5) * 2, -90 + sx * (22 + rnd() * 14), (Lmin + rnd() * (Lmax - Lmin)) * k * (rnd() < 0.25 ? 1.6 : 1), 1.4 + rnd() * 0.9, { branch: rnd() < 0.4 ? 1 : 0 });
    }
  };
  if (stage === 1) { cluster(50, 9.4, 0.85); return T; }
  if (stage === 2) { cluster(50, 9.4, 1.1); cluster(37, 9.4, 0.55, -8); cluster(63, 9.4, 0.55, 8); return T; }
  edgeTop(4.2, 5, 12);
  add(24, 9.6, -100, 19, 2.8); add(76, 9.6, -80, 19, 2.8); add(11, 10, -112, 15, 2.4); add(89, 10, -68, 15, 2.4);
  cluster(37, 9.4, 0.62, -8); cluster(63, 9.4, 0.62, 8); cluster(50, 9.4, 1.2);
  if (stage === 3) return T;
  side(14, stage === 4 ? 88 : 162, 6, 7, 15);
  if (stage >= 5) {
    for (let x = 9; x <= 91; x += 5) add(x + (rnd() - 0.5) * 2, 166, -90 + (rnd() - 0.5) * 30, (3 + rnd() * 5) * (rnd() < 0.2 ? 1.6 : 1), 1.1 + rnd() * 0.5, { branch: 0, z: 0 });
  }
  if (stage === 6) {
    add(5.4, 165, -118, 24, 3.4, { branch: 2 }); add(94.6, 165, -62, 24, 3.4, { branch: 2 });
    add(5.4, 11, -112, 24, 3.4, { branch: 2 }); add(94.6, 11, -68, 24, 3.4, { branch: 2 });
    add(5.4, 80, -108, 20, 3, { branch: 1 }); add(94.6, 80, -72, 20, 3, { branch: 1 });
    add(5.4, 125, -110, 18, 2.8, { branch: 1 }); add(94.6, 125, -70, 18, 2.8, { branch: 1 });
  }
  return T;
}

// ---------------------------------------------------------------- one frame
export function flameSvg(style, stage, frame, pal, opts = {}) {
  const st = STYLES[style]; const ph = TAU * frame / FRAMES;
  const base = layout(stage, st);
  const tongues = [];
  for (const b of base) {
    const r = R(b.seed); const o1 = r() * TAU, o2 = r() * TAU, o3 = r() * TAU;
    const boil = R(b.seed + frame * 7919);
    const t = {
      ...b,
      L: b.L * (1 + st.pulse * Math.sin(ph + o1) + (boil() - 0.5) * 0.06),
      sway: st.sway * (0.6 + r() * 0.8) * (r() < 0.5 ? -1 : 1),
      ph: ph * (r() < 0.5 ? 1 : -1) + o2,
      curl: st.curl * (0.5 + r() * 0.9) * (r() < 0.5 ? -1 : 1) * (1 + 0.35 * Math.sin(ph + o3)),
      asym: st.asym * (0.5 + r()),
      W: b.W * (1 + (boil() - 0.5) * 0.08),
      shadeSide: r() < 0.5 ? 1 : -1,
    };
    tongues.push(t);
    // splits: children leaving the flank and curling the other way
    for (let k = 0; k < b.branch * st.branches; k++) {
      const sp = spine(t); const at = Math.min(0.78, 0.3 + 0.16 * k + r() * 0.08); const i = Math.round(sp.N * at);
      const [px, py] = sp.pts[i]; const h = sp.hd[i]; const sd = (k % 2 ? -1 : 1) * Math.sign(t.curl || 1);
      const w = t.W * Math.pow(1 - at, 1.15) * (1 + 0.8 * at);
      tongues.push({ ...t, x: px - Math.sin(h) * w * 0.5 * sd, y: py + Math.cos(h) * w * 0.5 * sd, dir: h + sd * (0.5 + r() * 0.3), L: t.L * (0.42 + r() * 0.15) * (1 + 0.15 * Math.sin(ph + o3 + k)), W: w * 0.75, curl: -t.curl * 1.3, sway: t.sway * 0.6, z: t.z - 0.1, child: true, main: false });
    }
  }
  tongues.sort((a, b) => b.z - a.z);
  const sps = tongues.map((t) => spine(t));

  // fragments, embers, speed lines: rising over the loop (position = loop phase, so it wraps seamlessly)
  const rnd = R(500 + stage * 31);
  const tips = tongues.filter((t) => !t.child && t.L > 6);
  const counts = { 1: [3, 4, 3], 2: [5, 6, 4], 3: [9, 10, 6], 4: [13, 14, 8], 5: [17, 18, 10], 6: [26, 30, 16] }[stage];
  const frags = [], embers = [], lines = [];
  for (let i = 0; i < counts[0] * st.frags; i++) {
    const t = tips[Math.floor(rnd() * tips.length)]; const sp = spine({ ...t, L: base.find((b) => b.seed === t.seed)?.L ?? t.L });
    const [tx, ty] = sp.pts[sp.N]; const off = rnd(); const p = (frame / FRAMES + off) % 1; const rise = (10 + rnd() * 12) * (stage === 6 ? 1.3 : 1);
    const s = Math.pow(Math.sin(Math.PI * p), 0.7) * (0.8 + rnd() * 0.8) * st.fragSize;
    const drift = (rnd() - 0.5) * 8;
    if (s < 0.12) { rnd(); rnd(); continue; }
    { const cx = tx + drift * p + Math.sin(p * TAU + off * 9) * 1.5, cy = ty - rise * p - 2, a = UP + (rnd() - 0.5) * 0.9 + Math.sin(p * 5) * 0.3, bd = (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.6); frags.push({ o: flake(cx, cy, 9 * s, 0.8 * s, a, bd * 0.6), i: s > 0.6 ? flake(cx, cy + 0.4, 4.6 * s, 0.32 * s, a, bd * 0.6) : null }); }
  }
  for (let i = 0; i < counts[1] * st.embers; i++) {
    const t = tips[Math.floor(rnd() * tips.length)]; const off = rnd(); const p = (frame / FRAMES + off) % 1;
    const sp = sps[tongues.indexOf(t)]; const [mx, my] = sp.pts[Math.round(sp.N * 0.6)];
    const rise = 14 + rnd() * 16; const x = mx + (rnd() - 0.5) * 10 + Math.sin(p * TAU * 1.5 + off * 7) * 2; const y = my - rise * p;
    const s = (0.5 + rnd() * 0.7) * (1 - p * 0.7);
    embers.push([x, y, s, rnd() * 90]);
  }
  for (let i = 0; i < counts[2] * st.lines; i++) {
    const t = tips[Math.floor(rnd() * tips.length)]; const off = rnd(); const p = (frame / FRAMES + off) % 1;
    const x = t.x + (rnd() - 0.5) * 16; const y0 = t.y - t.L * (0.4 + rnd() * 0.5) - p * 18; const len = (5 + rnd() * 9) * Math.sin(Math.PI * p);
    if (len > 0.8) lines.push([x, y0, len]);
  }

  const outer = pal.outer, core = pal.core;
  const P = (o) => path(o.pts, o.corners);
  const lay = (t, sp) => ({
    ink: P(outline(t, sp, 1, 1, st.ink)),
    out: P(outline(t, sp, 1, 1)),
    shade: P(outline(t, sp, 1, 1, 0, t.shadeSide)),
    mid: t.child && t.W < 1.2 ? null : P(outline(t, sp, st.midL, st.midW)),
    core: t.child || t.L < 14 ? null : P(outline(t, sp, st.coreL, st.coreW)),
  });
  const Ls = tongues.map((t, i) => lay(t, sps[i]));
  const fill = st.shade === 'cel' ? pal.deep : st.shade === 'hatch' ? 'url(#fh)' : 'url(#ft)';
  let body = '';
  const one = (l) => `<path d="${l.out}" fill="${outer}"/>` + `<path d="${l.shade}" fill="${fill}"${st.shade === 'cel' ? '' : ' opacity=".9"'}/>` + (l.mid ? `<path d="${l.mid}" fill="${YELLOW}"/>` : '') + (l.core ? `<path d="${l.core}" fill="${core}"/>` : '');
  if (st.merge) {
    body += `<g fill="${INK}">${Ls.map((l) => `<path d="${l.ink}"/>`).join('')}</g>`;
    body += Ls.map((l) => `<path d="${l.out}" fill="${outer}"/>`).join('');
    body += Ls.map((l) => `<path d="${l.shade}" fill="${fill}"${st.shade === 'cel' ? '' : ' opacity=".9"'}/>`).join('');
    if (st.spot) body += tongues.map((t, i) => (t.child || t.L < 8 ? '' : `<path d="${P(outline(t, sps[i], 0.58, 0.95, 0, t.shadeSide))}" fill="${INK}"/>`)).join('');
    body += Ls.map((l) => (l.mid ? `<path d="${l.mid}" fill="${YELLOW}"/>` : '')).join('');
    body += Ls.map((l) => (l.core ? `<path d="${l.core}" fill="${core}"/>` : '')).join('');
  } else {
    body += Ls.map((l) => `<path d="${l.ink}" fill="${INK}"/>` + one(l)).join('');
  }
  // hand-drawn flow strokes inside the outer band (thin tapered ink slivers)
  if (st.flow) {
    tongues.forEach((t, i) => {
      if (t.child || t.L < 9) return; const sp = sps[i];
      for (const k of [-1, 1]) {
        const a = Math.round(sp.N * 0.12), b = Math.round(sp.N * (0.55 + 0.1 * k));
        const pts = []; const back = [];
        for (let j = a; j <= b; j++) { const s = j / sp.N; const [x, y] = sp.pts[j]; const h = sp.hd[j]; const nx = -Math.sin(h), ny = Math.cos(h); const w = t.W * Math.pow(1 - s, 1.35) * (1 + 0.6 * s) * 0.78 * k; const th = 0.28 * Math.sin(Math.PI * (j - a) / (b - a)); pts.push([x + nx * (w + th), y + ny * (w + th)]); back.push([x + nx * (w - th), y + ny * (w - th)]); }
        body += `<path d="${path([...pts, ...back.reverse()], new Set([0, pts.length]))}" fill="${INK}" opacity=".8"/>`;
      }
    });
  }
  const fr = frags.map(({ o, i }) => `<path d="${P(o)}" fill="${outer}" stroke="${INK}" stroke-width="${st.ink * 0.8}" stroke-linejoin="miter" paint-order="stroke"/>` + (i ? `<path d="${P(i)}" fill="${YELLOW}"/>` : '')).join('');
  const em = embers.map(([x, y, s, r]) => `<path transform="translate(${f2(x)} ${f2(y)}) rotate(${f2(r)}) scale(${f2(s)})" d="M0 -1.6L.45 -.45L1.6 0L.45 .45L0 1.6L-.45 .45L-1.6 0L-.45 -.45Z" fill="${st.emberFill === 'core' ? core : YELLOW}" stroke="${INK}" stroke-width=".35"/>`).join('');
  const ln = lines.map(([x, y, len]) => `<path d="M${f2(x - 0.25)} ${f2(y)}L${f2(x)} ${f2(y - len)}L${f2(x + 0.25)} ${f2(y)}Z" fill="${pal.light}" opacity=".75"/>`).join('');
  const defs = `<defs><pattern id="ft" width="1.3" height="1.3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx=".65" cy=".65" r=".36" fill="${INK}"/></pattern><pattern id="fh" width=".9" height=".9" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 .45H.9M.45 0V.9" stroke="${INK}" stroke-width=".26"/></pattern></defs>`;
  const inner = `${defs}<g class="lines">${ln}</g><g class="fire">${body}</g><g class="frags">${fr}</g><g class="embers">${em}</g>`;
  if (opts.inner) return inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}">${inner}</svg>`;
}

// ---------------------------------------------------------------- the three looks
export const STYLES = {
  a: { name: 'A · Encre et trame', len: 1, wid: 1, sway: 0.7, curl: 1.1, asym: 0.35, pulse: 0.1, branches: 1, ink: 1.15, midL: 0.66, midW: 0.52, coreL: 0.38, coreW: 0.26, merge: true, shade: 'tone', flow: true, frags: 1, fragSize: 1, embers: 1, emberFill: 'yellow', lines: 1 },
  b: { name: 'B · Hachures', len: 1.05, wid: 0.9, sway: 0.9, curl: 1.0, asym: 0.55, pulse: 0.14, branches: 2, ink: 0.8, midL: 0.6, midW: 0.4, coreL: 0.34, coreW: 0.2, merge: true, spot: true, shade: 'hatch', flow: false, frags: 1.5, fragSize: 0.85, embers: 1.2, emberFill: 'core', lines: 0.6 },
  c: { name: 'C · Cel anime', len: 1.1, wid: 1.15, sway: 0.55, curl: 0.9, asym: 0.25, pulse: 0.08, branches: 1, ink: 1.6, midL: 0.7, midW: 0.56, coreL: 0.42, coreW: 0.3, merge: true, shade: 'cel', flow: false, frags: 0.8, fragSize: 1.25, embers: 0.9, emberFill: 'yellow', lines: 1.8 },
};

// Tier colours: the outer band is the tier, the shade (cel) its deep tone.
export function palette(p, tier) {
  return { outer: tier === 'white' ? p.deep : p.mid, deep: tier === 'white' ? '#5d6b82' : p.deep, light: p.light, core: '#FFFFFF', glow: p.glow };
}
