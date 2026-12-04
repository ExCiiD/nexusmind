// Lot 26 · Salle des trophées : le carrousel par défaut et 3 autres vues (DECISIONS 04/12 « Salle des trophées : carrousel par défaut »).
// Croquis : docs/notes/lot26-carrousel-croquis.png.
//
// Les cartes sont les VRAIES cartes de l'app : la page réelle du Lobby (harness, #/team-space?view=trophies) est ouverte,
// chaque carte est ouverte dans l'inspection pour cloner son recto et son verso (RewardCard, cadres de rang entiers,
// ratio 4/7 jamais déformé), puis la grille est remplacée par la vue maquettée. L'en-tête, les onglets, la barre de
// filtres et les totaux restent ceux de l'app.
//
// node docs/design/refonte-ui/v2/53-salle-vues.mjs [port=5209]
// Sorties dans v2/ : 53-salle-1-carrousel, -1b-carrousel-verso, -2-podium, -3-vitrine, -4-frise (1440, -1024, -1920).
import { createRequire } from 'node:module';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/';
const PORT = process.argv[2] || 5209;
const SIZES = [[1440, 900], [1024, 768], [1920, 1080]];
const VIEWS = [
  ['1-carrousel', 'carrousel', {}],
  ['1b-carrousel-verso', 'carrousel', { verso: true }],
  ['2-podium', 'podium', {}],
  ['3-vitrine', 'vitrine', {}],
  ['4-frise', 'frise', {}],
];

// ---------- Collecte des vraies cartes (recto, verso, textes) ----------
async function collect(p) {
  const cards = [];
  for (let pg = 0; pg < 3; pg++) {
    const n = await p.locator('[data-reward-card]').count();
    for (let i = 0; i < n; i++) {
      await p.locator('[data-reward-card]').nth(i).click(); await p.waitForTimeout(300);
      const first = cards.length === 0;
      if (first) { // la carte n°1 : survol incliné pour récupérer le vrai reflet (Sheen) et la vraie inclinaison
        const bt = p.locator('[data-testid="reward-inspect"] button[aria-pressed]');
        const b = await bt.boundingBox();
        await p.mouse.move(b.x + b.width * 0.78, b.y + b.height * 0.3); await p.waitForTimeout(250);
      }
      cards.push(await p.evaluate(() => {
        const r = document.querySelector('[data-testid="reward-inspect"]');
        const bt = r.querySelector('button[aria-pressed]');
        const lines = r.querySelector('.space-y-2').innerText.split('\n').map((s) => s.trim()).filter(Boolean);
        const sheen = bt.querySelector(':scope > span[aria-hidden]');
        const front = r.querySelector('[data-face="front"]'), back = r.querySelector('[data-face="back"]');
        const [kind, date] = lines[3].split(' · ');
        return {
          tierLabel: lines[0], place: lines[1], name: lines[2], kind, date, teams: lines[4],
          tier: front.getAttribute('data-reward-tier'), filter: bt.style.filter,
          front: front.outerHTML, back: back.outerHTML, sheen: sheen ? sheen.outerHTML : null, tilt: bt.style.transform,
        };
      }));
      await p.keyboard.press('Escape'); await p.waitForTimeout(200);
      if (first) await p.mouse.move(2, 2);
    }
    const next = p.getByRole('button', { name: /suivant|next/i });
    if ((await next.count()) && (await next.first().isEnabled())) { await next.first().click(); await p.waitForTimeout(400); } else break;
  }
  return cards;
}

// ---------- Rendu d'une vue dans la page réelle (exécuté dans le navigateur) ----------
function render({ view, opt, cards }) {
  const MONTHS = { janvier: 0, février: 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, août: 7, septembre: 8, octobre: 9, novembre: 10, décembre: 11 };
  const MSHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  // Nouveau cadre or (04/12) : sa fenêtre est noire (pas de verre irisé) et plus basse, viewBox 100 × 175 ≈ { x 28.5, y 65, w 42.5, h 76 }.
  // Maquette : on recentre l'emblème, la lueur et les rayons sur cette fenêtre (≈ 59 %) et on retire la découpe du verre.
  cards.forEach((c) => {
    if (c.tier !== 'gold') return;
    c.front = c.front.replace('top-[47%] h-[34cqw] w-[34cqw]" style="', 'h-[34cqw] w-[34cqw]" style="top:59%;')
      .replace('top-[48%] h-[80cqw] w-[80cqw] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[7cqw]" style="', 'h-[80cqw] w-[80cqw] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[7cqw]" style="top:59%;')
      .replace(/(data-rays-at="47" class="absolute inset-x-0" style="top: )-?[\d.]+%/, '$1-1.3%')
      .replace(/(mix-blend-screen" style=")mask-image: url\(&quot;data:[^"]*?&quot;\);[^"]*/, '$1');
  });
  cards.forEach((c, i) => { const [d, m, y] = c.date.split(' '); c.m = MONTHS[m]; c.d = +d; c.y = +y; c.short = `${d} ${MSHORT[c.m]} ${y}`; c.i = i; });
  const METAL = { gold: { hi: '#ffe39a', lo: '#b07a1e', text: '#f4cf6a' }, silver: { hi: '#f4f6fb', lo: '#8e98a8', text: '#dfe5ee' }, bronze: { hi: '#f2b98a', lo: '#8a4f25', text: '#e8a06a' }, plain: { hi: '#8b8698', lo: '#4a4556', text: '#b9b3c6' } };
  const css = (sel, prop) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[prop] : null; };
  const C = {
    ink: css('.text-ink', 'color') || '#b8ab98', hi: css('.text-ink-hi', 'color') || '#f2e9dc', low: css('.text-ink-low', 'color') || '#7d7367',
    rule: css('.border-rule', 'borderTopColor') || 'rgba(255,255,255,.1)', brand: css('.text-brand', 'color') || '#d9a74a',
  };
  const g = document.querySelector('[data-testid="reward-gallery"]');
  const bar = g.children[0];
  // La barre réelle : on garde les filtres et les totaux, on retire le pager (la vue a sa propre navigation) et on ajoute le choix de vue.
  [...bar.querySelectorAll('button[aria-label]')].forEach((b) => { if (/préc|suiv|prev|next/i.test(b.getAttribute('aria-label'))) b.parentElement.style.display = 'none'; });
  bar.querySelector('#vsw')?.remove();
  const ico = {
    carrousel: '<rect x="1" y="4" width="3" height="8" rx=".6"/><rect x="5.5" y="2" width="5" height="12" rx=".8"/><rect x="12" y="4" width="3" height="8" rx=".6"/>',
    podium: '<rect x="5.5" y="3" width="5" height="11" rx=".6"/><rect x="1" y="7" width="4" height="7" rx=".6"/><rect x="11" y="9" width="4" height="5" rx=".6"/>',
    vitrine: '<rect x="1.5" y="1.5" width="13" height="13" rx="1"/><path d="M1.5 9.5h13M4 4v5M8 4v5M12 4v5"/>',
    frise: '<path d="M1 8h14M3 6v4M8 6v4M13 6v4"/><rect x="2" y="1.5" width="2.5" height="3" rx=".4"/><rect x="11.5" y="11.5" width="2.5" height="3" rx=".4"/>',
    grille: '<rect x="1.5" y="1.5" width="5.5" height="5.5" rx=".6"/><rect x="9" y="1.5" width="5.5" height="5.5" rx=".6"/><rect x="1.5" y="9" width="5.5" height="5.5" rx=".6"/><rect x="9" y="9" width="5.5" height="5.5" rx=".6"/>',
  };
  const vlabel = { carrousel: 'Carrousel', podium: 'Podium', vitrine: 'Vitrine', frise: 'Frise', grille: 'Grille' };
  const sw = document.createElement('div');
  sw.id = 'vsw';
  sw.className = 'flex overflow-hidden rounded-md border border-rule';
  sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', 'Vue');
  sw.innerHTML = Object.keys(ico).map((k) => `<button type="button" role="radio" aria-checked="${k === view}" class="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold ${k === view ? 'bg-brand/15 text-brand' : 'text-ink hover:text-ink-hi'}"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">${ico[k]}</svg><span class="vl">${vlabel[k]}</span></button>`).join('');
  bar.insertBefore(sw, bar.firstChild);
  if (innerWidth < 1280) sw.querySelectorAll('.vl').forEach((s, i) => { if (Object.keys(ico)[i] !== view) s.style.display = 'none'; });
  // La grille réelle laisse la place à la vue.
  const grid = g.querySelector(':scope > ul, :scope > p.text-sm');
  if (grid) grid.style.display = 'none';
  g.querySelector('#view')?.remove();
  const V = document.createElement('div');
  V.id = 'view';
  V.style.cssText = 'position:relative;flex:1 1 0;min-height:0;';
  g.insertBefore(V, g.children[1]);
  const W = V.clientWidth, H = V.clientHeight;

  // --- Outils ---
  const card = (c, w, { face = 'front', x = 0, y = 0, z = 1, tf = '', dim = 1, glow = true, extra = '', cls = '' } = {}) =>
    `<div data-m="card" class="${cls}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;z-index:${z};transform:${tf};transform-style:preserve-3d;${glow ? `filter:${c.filter}${dim < 1 ? ` brightness(${dim}) saturate(${0.7 + dim * 0.3})` : ''};` : dim < 1 ? `filter:brightness(${dim});` : ''}">${face === 'front' ? c.front : c.back}${extra}</div>`;
  const reflect = (c, w, x, y, hmax) => `<div data-m="refl" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${hmax}px;overflow:hidden;opacity:.22;pointer-events:none;-webkit-mask-image:linear-gradient(#000,transparent 85%);mask-image:linear-gradient(#000,transparent 85%)"><div style="transform:scaleY(-1);transform-origin:top;margin-top:${(w * 7) / 4}px;width:${w}px">${c.front}</div></div>`;
  const placeTxt = (c, size = 13) => `<span class="font-condensed font-extrabold uppercase" style="color:${METAL[c.tier].text};font-size:${size}px;letter-spacing:.02em">${c.place}</span>`;
  const btn = (inner, label, extra = '') => `<button type="button" aria-label="${label}" class="flex items-center justify-center rounded border border-rule text-ink hover:text-ink-hi" style="height:28px;min-width:28px;padding:0 8px;${extra}">${inner}</button>`;
  const chev = (d) => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d === 'l' ? 'M10 3 5 8l5 5' : 'M6 3l5 5-5 5'}"/></svg>`;
  const kbd = (k) => `<kbd class="font-mono" style="border:1px solid ${C.rule};border-radius:4px;padding:0 4px;font-size:10px;color:${C.ink}">${k}</kbd>`;
  const sectionLabel = (t) => `<p class="font-mono uppercase" style="font-size:10.5px;letter-spacing:.16em;color:${C.low};margin:0">${t}</p>`;
  const rank = cards.slice(); // l'app trie déjà du meilleur au moins bon (sortCards)
  let html = '';

  // ======================= 1. CARROUSEL =======================
  if (view === 'carrousel') {
    const narrow = W < 900;
    const L = narrow ? 84 : W > 1500 ? 320 : 286; // liste complète à côté (rail de vignettes en 1024)
    const S = W - L - 16, CTRL = 40, CAP = 64;
    const t0 = 4;
    let hc = Math.floor((H - CTRL - CAP - t0 - 10) / 1.1);
    let wc = Math.floor(hc * 4 / 7);
    wc = Math.min(wc, Math.floor(S / 2.75)); hc = Math.round(wc * 7 / 4);
    const s2 = 0.7, s4 = 0.5;
    const w2 = Math.round(wc * s2), w4 = Math.round(wc * s4), h2 = Math.round(w2 * 7 / 4), h4 = Math.round(w4 * 7 / 4);
    const cx = S / 2;
    const top = [t0 + 0.1 * hc, t0 + 0.05 * hc, t0 + 0.05 * hc, t0, t0].map(Math.round);
    let d2 = wc / 2 + 14 + (w2 * 0.9) / 2;
    let d4 = d2 + (w2 * 0.9) / 2 + 10 + (w4 * 0.8) / 2;
    const maxd4 = S / 2 - w4 / 2 - 4;
    if (d4 > maxd4) d4 = maxd4; // les 4e et 5e passent en retrait derrière les 2e et 3e plutôt que d'être rognés
    const lay = [
      { k: 0, x: cx - wc / 2, w: wc, z: 5, tf: opt.verso ? 'perspective(1100px) rotateY(-6deg) rotateX(3deg)' : cards[0].tilt, dim: 1 },
      { k: 1, x: cx - d2 - w2 / 2, w: w2, z: 4, tf: 'perspective(900px) rotateY(24deg)', dim: 0.78 },
      { k: 2, x: cx + d2 - w2 / 2, w: w2, z: 4, tf: 'perspective(900px) rotateY(-24deg)', dim: 0.78 },
      { k: 3, x: cx - d4 - w4 / 2, w: w4, z: 3, tf: 'perspective(800px) rotateY(34deg)', dim: 0.62 },
      { k: 4, x: cx + d4 - w4 / 2, w: w4, z: 3, tf: 'perspective(800px) rotateY(-34deg)', dim: 0.62 },
    ];
    const capY = top[0] + hc + 10;
    let st = '';
    lay.forEach((l, j) => {
      const c = rank[l.k];
      const sheen = j === 0 && !opt.verso && c.sheen ? `<div style="position:absolute;inset:0">${c.sheen}</div>` : '';
      st += card(c, l.w, { face: j === 0 && opt.verso ? 'back' : 'front', x: Math.round(l.x), y: top[j], z: l.z, tf: l.tf, dim: l.dim, extra: sheen });
      if (j > 0) {
        const hh = l.w * 7 / 4, ry = top[j] + hh + 4;
        st += reflect(c, l.w, Math.round(l.x), Math.round(ry), Math.max(0, Math.round(capY - ry - 4)));
        st += `<div data-m="lab" style="position:absolute;left:${Math.round(l.x + l.w / 2 - 90)}px;width:180px;top:${capY + 4}px;text-align:center;opacity:${j > 2 ? 0.7 : 0.9};z-index:6">
          <div class="font-mono" style="font-size:10px;letter-spacing:.14em;color:${C.low}">N°${j + 1}</div>
          <div style="line-height:1.15">${placeTxt(c, j > 2 ? 12 : 13)}</div>
          <div class="truncate" style="font-size:11.5px;color:${C.ink}">${c.name}</div></div>`;
      }
    });
    const c0 = rank[0];
    st += `<div data-m="cap" style="position:absolute;left:${Math.round(cx - 170)}px;width:340px;top:${capY}px;text-align:center;z-index:6">
      <div class="font-mono" style="font-size:10.5px;letter-spacing:.16em;color:${METAL[c0.tier].text}">N°1 · ${c0.tierLabel.toUpperCase()}</div>
      <div class="font-condensed font-extrabold uppercase" style="font-size:24px;line-height:1.05;color:${C.hi}">${c0.place} · ${c0.name}</div>
      <div style="font-size:12px;color:${C.ink}">${c0.kind} · ${c0.short} · ${c0.teams}</div></div>`;
    // Navigation : flèches, points, retourner, aide
    const dots = [0, 1, 2, 3, 4].map((i) => `<span style="width:${i === 0 ? 18 : 6}px;height:6px;border-radius:3px;background:${i === 0 ? C.brand : C.rule}"></span>`).join('');
    st += `<div data-m="ctrl" style="position:absolute;left:0;right:0;bottom:0;height:${CTRL}px;display:flex;align-items:center;gap:10px;border-top:1px solid ${C.rule};padding-top:6px">
      ${btn(chev('l'), 'Carte précédente')}${btn(chev('r'), 'Carte suivante')}
      <span class="tabular-nums" style="font-size:12px;color:${C.ink}">1 / 5</span><span style="display:flex;gap:4px">${dots}</span>
      <span style="flex:1"></span>
      ${btn(`<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2v3h3"/></svg><span style="margin-left:6px;font-size:12px;font-weight:600">${opt.verso ? 'Voir le recto' : 'Retourner'}</span>`, 'Retourner la carte', opt.verso ? `color:${C.brand};border-color:${C.brand}` : '')}
      <span style="flex:1"></span>
      <span style="font-size:11px;color:${C.low};display:${narrow ? 'none' : 'flex'};gap:6px;align-items:center">${kbd('←')}${kbd('→')} ou glisser · ${kbd('Espace')} retourne · la souris incline</span></div>`;
    // Liste complète, à côté
    let list = '';
    if (narrow) {
      list = `<div data-m="list" style="position:absolute;right:0;top:0;bottom:0;width:${L}px;border-left:1px solid ${C.rule};padding-left:10px;display:flex;flex-direction:column;gap:6px">
        ${sectionLabel(`Tout · ${cards.length}`)}
        <div style="flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:6px">${cards.map((c, i) => `<div style="display:flex;flex-direction:column;align-items:center;gap:1px;padding:3px 0;border-radius:6px;${i === 0 ? `background:color-mix(in srgb, ${C.brand} 14%, transparent);outline:1px solid color-mix(in srgb, ${C.brand} 50%, transparent)` : ''}"><div style="width:30px">${c.front}</div><span class="font-condensed font-extrabold uppercase" style="font-size:10px;color:${METAL[c.tier].text}">${c.place.replace(' place', '')}</span></div>`).join('')}</div></div>`;
    } else {
      list = `<div data-m="list" style="position:absolute;right:0;top:0;bottom:0;width:${L}px;border-left:1px solid ${C.rule};padding-left:14px;display:flex;flex-direction:column;gap:8px">
        <div style="display:flex;align-items:baseline;justify-content:space-between">${sectionLabel('Toutes les récompenses')}<span class="tabular-nums" style="font-size:12px;color:${C.ink}">${cards.length}</span></div>
        <div style="flex:1;min-height:0;overflow-y:auto;display:flex;flex-direction:column">${cards.map((c, i) => `<div style="display:flex;align-items:center;gap:10px;padding:5px 8px 5px 6px;border-radius:6px;${i === 0 ? `background:color-mix(in srgb, ${C.brand} 12%, transparent);box-shadow:inset 2px 0 0 ${C.brand}` : ''}">
          <div style="width:${W > 1500 ? 34 : 28}px;flex:none">${c.front}</div>
          <div style="min-width:0;flex:1;line-height:1.2"><div>${placeTxt(c, 12.5)}</div><div class="truncate" style="font-size:12.5px;color:${C.hi}">${c.name}</div><div style="font-size:11px;color:${C.low}">${c.kind} · ${c.short}</div></div>
          ${i < 5 ? `<span class="font-mono" style="font-size:10px;color:${i === 0 ? C.brand : C.low}">N°${i + 1}</span>` : ''}</div>`).join('')}</div>
        <button type="button" style="font-size:12px;font-weight:600;color:${C.brand};text-align:left">Ouvrir en grille →</button></div>`;
    }
    html = `<div style="position:absolute;left:0;top:0;width:${S}px;height:${H}px">${st}</div>${list}`;
  }

  // ======================= 2. PODIUM (par place) =======================
  if (view === 'podium') {
    const groups = [['1re place', '1res places'], ['2e place', '2es places'], ['3e place', '3es places']].map(([p, l]) => ({ l, list: cards.filter((c) => c.place === p) }));
    const rest = cards.filter((c) => !['1re place', '2e place', '3e place'].includes(c.place));
    const STRIP = Math.round(Math.max(150, Math.min(220, H * 0.27)));
    const P = H - STRIP - 14;
    const colW = W / 3;
    const steps = [64, 46, 32], scale = [1, 0.9, 0.82];
    const TT = 34; // titre au-dessus de chaque pile
    let h1 = P - steps[0] - TT - 6;
    let w1 = Math.round(h1 * 4 / 7);
    w1 = Math.min(w1, Math.floor(colW / 1.62)); h1 = Math.round(w1 * 7 / 4);
    const order = [1, 0, 2];
    let st = '';
    order.forEach((gi, col) => {
      const gr = groups[gi], w = Math.round(w1 * scale[gi]), h = Math.round(w * 7 / 4);
      const m = METAL[gr.list[0]?.tier || 'plain'];
      const x0 = col * colW, cx = x0 + colW / 2, stepTop = P - steps[gi];
      const y = stepTop - h - 2;
      // la pile en éventail : les autres cartes de la même place, derrière, inclinées depuis le bas
      gr.list.slice(1).reverse().forEach((c, j) => {
        const side = j % 2 === 0 ? 1 : -1;
        st += card(c, w, { x: Math.round(cx - w / 2 + side * w * 0.26), y, z: 1, tf: `rotate(${side * 7}deg)`, dim: 0.62, glow: false, cls: 'fan' }).replace('transform:', 'transform-origin:50% 100%;transform:');
      });
      st += card(gr.list[0], w, { x: Math.round(cx - w / 2), y, z: 3 });
      st += `<div data-m="ttl" style="position:absolute;left:${x0}px;width:${colW}px;top:${y - TT - 2}px;height:${TT}px;text-align:center;line-height:1.1">
        <div class="font-condensed font-extrabold uppercase" style="font-size:20px;color:${m.text}">${gr.l} <span style="color:${C.ink};font-size:15px">· ${gr.list.length}</span></div>
        <div style="font-size:11px;color:${C.low}">la plus récente : ${gr.list[0].name}</div></div>`;
      st += `<div data-m="step" style="position:absolute;left:${x0 + (col === 1 ? 0 : col === 0 ? 8 : 0)}px;width:${colW - 8}px;top:${stepTop}px;height:${steps[gi]}px;border-radius:3px 3px 0 0;border:1px solid color-mix(in srgb, ${m.hi} 35%, transparent);border-bottom:none;background:linear-gradient(180deg, color-mix(in srgb, ${m.lo} 42%, #000) , color-mix(in srgb, ${m.lo} 14%, #000));display:flex;align-items:center;justify-content:center;box-shadow:inset 0 1px 0 color-mix(in srgb, ${m.hi} 55%, transparent)">
        <span class="font-condensed font-extrabold" style="font-size:${Math.round(steps[gi] * 0.72)}px;line-height:1;color:color-mix(in srgb, ${m.hi} 70%, transparent)">${gi + 1}</span></div>`;
    });
    // le reste, en dessous : classements, en colonnes égales avec leur légende
    const n = rest.length, gap = 14, cw = (W - gap * (n - 1)) / n;
    const sw = Math.round(Math.min((STRIP - 26) * 4 / 7, cw * 0.42));
    let strip = `<div data-m="stripttl" style="position:absolute;left:0;right:0;top:${P + 8}px;display:flex;align-items:center;gap:10px">${sectionLabel(`Classements · ${n}`)}<span style="flex:1;height:1px;background:${C.rule}"></span></div>`;
    rest.forEach((c, i) => {
      const x = Math.round(i * (cw + gap));
      strip += card(c, sw, { x, y: P + 26 });
      strip += `<div data-m="lab" style="position:absolute;left:${x + sw + 12}px;width:${Math.round(cw - sw - 14)}px;top:${P + 26 + 6}px;line-height:1.25">
        <div>${placeTxt(c, 16)}</div><div style="font-size:13px;color:${C.hi}">${c.name}</div>
        <div style="font-size:11.5px;color:${C.low}">${c.kind} · ${c.short}</div><div style="font-size:11.5px;color:${C.low}">${c.teams}</div></div>`;
    });
    html = st + strip;
  }

  // ======================= 3. VITRINE (cartes exposées choisies par l'équipe) =======================
  if (view === 'vitrine') {
    const pinned = [0, 3, 1, 6].map((i) => cards[i]); // l'équipe épingle jusqu'à 4 cartes
    const RES = Math.round(Math.max(118, Math.min(170, H * 0.2)));
    const head = 22;
    const caseH = H - RES - head - 10;
    const n = pinned.length;
    const PL = 46; // plaque gravée sous chaque carte
    let hc = caseH - 18 - 14 - PL - 8;
    let wc = Math.round(hc * 4 / 7);
    const slot = (W - 28) / n;
    wc = Math.min(wc, Math.round(slot * 0.76)); hc = Math.round(wc * 7 / 4);
    const shelfY = 18 + hc + 6;
    let st = `<div data-m="case" style="position:absolute;left:0;right:0;top:0;height:${caseH}px;border:1px solid ${C.rule};border-radius:10px;background:linear-gradient(180deg, rgba(255,255,255,.035), rgba(0,0,0,.25));overflow:hidden">`;
    pinned.forEach((c, i) => {
      const cx = 14 + slot * (i + 0.5), x = Math.round(cx - wc / 2);
      // faisceau de spot, du plafond vers la carte (trapèze, pas de courbe)
      st += `<div style="position:absolute;left:${Math.round(cx - slot * 0.46)}px;width:${Math.round(slot * 0.92)}px;top:0;height:${shelfY}px;clip-path:polygon(38% 0,62% 0,100% 100%,0 100%);background:linear-gradient(180deg, color-mix(in srgb, ${c.filter.match(/(#[0-9a-f]{3,8}|rgba?\([^)]*\)|oklch\([^)]*\))/i)?.[0] || '#fff'} 22%, transparent), transparent 85%);opacity:.55"></div>`;
      st += `<div style="position:absolute;left:${Math.round(cx - 9)}px;top:0;width:18px;height:5px;border-radius:0 0 3px 3px;background:${C.rule}"></div>`;
      st += card(c, wc, { x, y: 18, z: 2 });
      st += `<div data-m="plate" style="position:absolute;left:${Math.round(cx - slot * 0.43)}px;width:${Math.round(slot * 0.86)}px;top:${shelfY + 14}px;height:${PL}px;border-radius:4px;border:1px solid color-mix(in srgb, ${METAL[c.tier].hi} 30%, transparent);background:linear-gradient(180deg, color-mix(in srgb, ${METAL[c.tier].lo} 28%, #000), #0006);display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.15">
        ${placeTxt(c, 14)}<span class="truncate" style="max-width:94%;font-size:11.5px;color:${C.hi}">${c.name} · ${MSHORT[c.m]} ${c.y}</span></div>`;
      st += `<button type="button" aria-label="Retirer de la vitrine" style="position:absolute;left:${x + wc - 22}px;top:22px;z-index:4;width:22px;height:22px;border-radius:50%;background:#000a;border:1px solid ${C.rule};color:${C.brand};display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 16 16" width="11" height="11" fill="currentColor"><path d="M10 1.5 14.5 6l-2 .5-2.5 2.5.5 3-1.2 1.2-2.6-2.6L3 14.3l-.8-.8 3.6-3.7L3.2 7.2 4.4 6l3 .5L10 4z"/></svg></button>`;
    });
    st += `<div style="position:absolute;left:10px;right:10px;top:${shelfY}px;height:7px;border-radius:2px;background:linear-gradient(180deg, rgba(255,255,255,.28), rgba(255,255,255,.06));box-shadow:0 6px 14px #000a"></div></div>`;
    // la réserve : toute la collection, on épingle d'ici
    const ry = caseH + 10;
    const n2 = cards.length, tw = Math.round(Math.min((RES - 8) * 4 / 7, (W - 12 * (n2 - 1)) / n2));
    const gap2 = (W - tw * n2) / (n2 - 1);
    let res = `<div data-m="resttl" style="position:absolute;left:0;right:0;top:${ry}px;height:${head}px;display:flex;align-items:center;gap:10px">${sectionLabel(`Réserve · ${n2} cartes`)}<span style="font-size:11.5px;color:${C.low}">L'équipe expose jusqu'à 4 cartes : épingle une carte pour l'exposer.</span><span style="flex:1;height:1px;background:${C.rule}"></span><span style="font-size:11.5px;color:${C.ink}">${n} / 4 exposées</span></div>`;
    cards.forEach((c, i) => {
      const on = pinned.includes(c), x = Math.round(i * (tw + gap2));
      res += card(c, tw, { x, y: ry + head + 6, dim: on ? 1 : 0.85, glow: on });
      if (on) res += `<span style="position:absolute;left:${x + tw / 2 - 8}px;top:${ry + head + 6 + Math.round(tw * 7 / 4) - 10}px;z-index:3;width:16px;height:16px;border-radius:50%;background:${C.brand};color:#000;display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 16 16" width="9" height="9" fill="currentColor"><path d="M10 1.5 14.5 6l-2 .5-2.5 2.5.5 3-1.2 1.2-2.6-2.6L3 14.3l-.8-.8 3.6-3.7L3.2 7.2 4.4 6l3 .5L10 4z"/></svg></span>`;
    });
    html = st + res;
  }

  // ======================= 4. FRISE PAR SAISON =======================
  if (view === 'frise') {
    const Q = [['Hiver', 0], ['Printemps', 3], ['Été', 6], ['Automne', 9]].map(([n, m0]) => ({ n, m0, list: cards.filter((c) => c.m >= m0 && c.m < m0 + 3) }));
    const order = (c) => cards.indexOf(c); // le meilleur de la saison = premier dans l'ordre de l'app
    const AX = 54; // axe des mois
    const colW = W / 4;
    let st = `<div data-m="axis" style="position:absolute;left:0;right:0;top:0;height:${AX}px">
      <div style="position:absolute;left:0;right:0;top:30px;height:2px;background:${C.rule}"></div>`;
    for (let m = 0; m < 12; m++) {
      const x = (m + 0.5) * W / 12;
      st += `<div style="position:absolute;left:${x - 20}px;width:40px;top:${m % 3 === 0 ? 0 : 0}px;text-align:center;font-size:10.5px;color:${C.low}" class="font-mono">${MSHORT[m]}</div><div style="position:absolute;left:${x}px;top:25px;width:1px;height:12px;background:${C.rule}"></div>`;
    }
    cards.forEach((c) => {
      const x = (c.m + (c.d - 0.5) / 31) * W / 12;
      st += `<span title="${c.name}" style="position:absolute;left:${x - 5}px;top:26px;width:10px;height:10px;transform:rotate(45deg);background:${METAL[c.tier].text};box-shadow:0 0 8px ${METAL[c.tier].lo}"></span>`;
    });
    st += `<div style="position:absolute;right:0;top:40px;font-size:11px;color:${C.low}">Saison 2026 · ${cards.length} cartes</div></div>`;
    const HD = 40, LB = 44, OT = Math.round(Math.max(92, Math.min(150, H * 0.18)));
    Q.forEach((q, qi) => {
      const x0 = qi * colW, pad = 12, inner = colW - pad * 2;
      const best = q.list.slice().sort((a, b) => order(a) - order(b))[0];
      const others = q.list.filter((c) => c !== best);
      const top = AX + 6;
      st += `<div data-m="col" style="position:absolute;left:${x0 + 4}px;width:${colW - 8}px;top:${top}px;bottom:0;border:1px solid ${C.rule};border-radius:8px;background:rgba(255,255,255,.015)"></div>`;
      st += `<div data-m="hd" style="position:absolute;left:${x0 + pad + 4}px;width:${inner}px;top:${top + 8}px;display:flex;align-items:baseline;justify-content:space-between">
        <span class="font-condensed font-extrabold uppercase" style="font-size:19px;color:${C.hi}">${q.n}</span><span style="font-size:11.5px;color:${C.low}">${MSHORT[q.m0]}–${MSHORT[q.m0 + 2]} · ${q.list.length} carte${q.list.length > 1 ? 's' : ''}</span></div>`;
      let hh = H - top - HD - LB - (others.length ? OT + 10 : 0) - 14;
      let ww = Math.min(Math.round(hh * 4 / 7), Math.round(inner * 0.8)); hh = Math.round(ww * 7 / 4);
      const by = top + HD;
      st += card(best, ww, { x: Math.round(x0 + colW / 2 - ww / 2), y: by, z: 2 });
      st += `<div data-m="lab" style="position:absolute;left:${x0 + pad}px;width:${inner}px;top:${by + hh + 6}px;text-align:center;line-height:1.2">
        <div>${placeTxt(best, 15)}</div><div class="truncate" style="font-size:12px;color:${C.hi}">${best.name} · ${best.short}</div></div>`;
      if (others.length) {
        const oy = by + hh + LB + 4;
        const n = others.length, g2 = 8;
        const ow = Math.round(Math.min((OT - 16) * 4 / 7, (inner - g2 * (n - 1)) / n));
        const tot = ow * n + g2 * (n - 1), ox = x0 + colW / 2 - tot / 2;
        others.sort((a, b) => a.m - b.m || a.d - b.d).forEach((c, i) => {
          st += card(c, ow, { x: Math.round(ox + i * (ow + g2)), y: oy, dim: 0.9 });
          st += `<div style="position:absolute;left:${Math.round(ox + i * (ow + g2)) - 10}px;width:${ow + 20}px;top:${oy + Math.round(ow * 7 / 4) + 2}px;text-align:center;font-size:10px;line-height:1.1" class="font-condensed font-extrabold uppercase"><span style="color:${METAL[c.tier].text}">${c.place.replace(' place', '')}</span></div>`;
        });
      }
    });
    html = st;
  }

  V.innerHTML = html;
  // Mesures : scroll de page, débordement de la vue, cartes entières (dans la vue et l'écran), plus grand vide vertical.
  const vr = V.getBoundingClientRect();
  const m = document.querySelector('[data-scroll-root]');
  const cardsEl = [...V.querySelectorAll('[data-m="card"]')];
  const clipped = cardsEl.filter((e) => { const r = e.getBoundingClientRect(); return r.left < vr.left - 1 || r.right > vr.right + 1 || r.top < vr.top - 1 || r.bottom > Math.min(vr.bottom, innerHeight) + 1; }).length;
  const ratioBad = cardsEl.filter((e) => { const f = e.firstElementChild; return Math.abs(f.offsetHeight / f.offsetWidth - 1.75) > 0.02; }).length;
  const ys = [...V.querySelectorAll('[data-m]')].map((e) => { const r = e.getBoundingClientRect(); return [r.top - vr.top, r.bottom - vr.top]; }).sort((a, b) => a[0] - b[0]);
  let cur = 0, gap = 0; for (const [a, b] of ys) { gap = Math.max(gap, a - cur); cur = Math.max(cur, b); } gap = Math.max(gap, vr.height - cur);
  return { pageScroll: m ? m.scrollHeight - m.clientHeight : null, view: [Math.round(vr.width), Math.round(vr.height)], cards: cardsEl.length, clipped, ratioBad, bottomGap: Math.round(vr.height - cur), maxVGap: Math.round(gap) };
}

// ---------- Boucle ----------
const b = await chromium.launch({ channel: 'msedge' });
for (const [w, h] of SIZES) {
  const p = await b.newPage({ viewport: { width: w, height: h }, locale: 'fr-FR' });
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 160)));
  // Cadre de la 1re place remplacé par celui choisi par l'utilisateur (04/12) : v2/assets-lot26/cadres/or.webp et or-cut.webp.
  await p.route(/reward-frames\/(cut\/)?or\.webp/, (route) => route.request().url().includes('?') ? route.continue() : route.fulfill({ path: OUT + 'assets-lot26/cadres/' + (route.request().url().includes('/cut/') ? 'or-cut.webp' : 'or.webp'), contentType: 'image/webp' }));
  await p.addInitScript(() => {
    localStorage.setItem('nexusmind_lang', 'fr'); localStorage.setItem('ascend_color_theme', 'cendre-or');
    localStorage.setItem('harness:lot25', '1'); localStorage.setItem('harness:lot26', '1');
    localStorage.removeItem('harness:role'); localStorage.removeItem('harness:uid');
  });
  await p.goto(`http://localhost:${PORT}/#/team-space?view=trophies`);
  await p.waitForTimeout(3500);
  const cards = await collect(p);
  // retour à la page 1 (la collecte a pu passer en page 2)
  const prev = p.getByRole('button', { name: /précédent|prev/i });
  if ((await prev.count()) && (await prev.first().isEnabled())) { await prev.first().click(); await p.waitForTimeout(300); }
  for (const [name, view, opt] of VIEWS) {
    const r = await p.evaluate(render, { view, opt, cards });
    await p.mouse.move(2, 2);
    await p.waitForTimeout(700);
    const file = `53-salle-${name}${w === 1440 ? '' : '-' + w}.png`;
    await p.screenshot({ path: OUT + file });
    console.log(file, JSON.stringify(r));
  }
  await p.close();
}
await b.close();
