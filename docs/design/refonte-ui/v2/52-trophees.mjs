// v2/52 · Lot 26 · trophées, révision « vibe Lobby » (DECISIONS 04/12 « partie Tournois validée, trophées à refaire »).
// Salle des trophées, inspection 3D, palmarès perso, fenêtre Palmarès : cartes au vocabulaire du Lobby, objets = illustrations des silhouettes voulues (coupe ailée, halo, médailles, bagues ; docs/notes/PROMPTS_MIDJOURNEY_TROPHEES.md).
// node 52-trophees.mjs [regex] → v2/52-trophees-*.png/.html. La vue 4 (dos de carte) est une capture du vrai Lobby : v2/52-trophees-4-capture.mjs.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/52-';
// ---------------------------------------------------------------- kit (copié du Lot 20, v2/46)
const T = { ground: '#0D0A06', panel: 'rgba(28,20,12,.94)', bronze: '#6B5330', line: '#3D2F1F', text: '#D9CDB8', low: '#A8987D', hi: '#F5E3BE', gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', grave: '#F0A860', blue: '#81BCEF', red: '#E0707A', side: '#6C9BD2' };
const ICO = '../../../../src/assets/game-icons/';
const ico = (f, s = 18, t = '') => `<img class="ico" src="${ICO}${f}" width="${s}" height="${s}" alt="${t}" title="${t}">`;
const nf = (v, d = 1) => (typeof v === 'number' ? v.toFixed(d).replace('.', ',') : v);

// ---------------------------------------------------------------- kit (Lot 19)
const card = (title, body, extra = '', cls = '') => `<section class="card ${cls}">${title ? `<header><h3>${title}</h3>${extra}</header>` : ''}${body}</section>`;
const table = (head, rows, narrow = [], cls = '') => { const k = (i) => (narrow.includes(i) ? 'w' : ''); return `<table class="t ${cls}"><thead><tr>${head.map((h, i) => `<th class="${k(i)}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr${r.cls ? ` class="${r.cls}"` : ''}>${r.map((c, i) => `<td class="${k(i)}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`; };
const tabs = (list, on) => `<nav class="tabs">${list.map((t, i) => `<a class="${i === on ? 'on' : ''}">${t}</a>`).join('')}</nav>`;
const chip = (t, on, c) => `<span class="chip${on ? ' on' : ''}"${c ? ` style="color:${c};border-color:${c}"` : ''}>${t}</span>`;
const seg = (list, on) => `<span class="seg">${list.map((t, i) => `<a class="${i === on ? 'on' : ''}">${t}</a>`).join('')}</span>`;
const fitList = (items, more, cls = '') => `<div class="fit ${cls}">${items.map((i) => `<div class="fi">${i}</div>`).join('')}<div class="more" data-t="${more}" style="display:none"></div></div>`;
const kc = (k, cls = '') => `<div class="kc ${cls}" data-k='${JSON.stringify(k).replace(/'/g, '&#39;')}'></div>`;
const delta = (t, good) => `<span class="dl" style="color:${good ? T.win : T.grave}">${t}</span>`;
const spark = (p, good = true, w = 54, h = 16) => { const lo = Math.min(...p), hi = Math.max(...p), r = hi - lo || 1; const pts = p.map((v, i) => `${(i * (w - 4)) / (p.length - 1) + 2},${h - 2 - ((v - lo) / r) * (h - 4)}`).join(' '); const [lx, ly] = pts.split(' ').at(-1).split(','); return `<svg width="${w}" height="${h}" style="display:block"><polyline points="${pts}" fill="none" stroke="${good ? T.goldB : T.grave}" stroke-width="1.4"/><circle cx="${lx}" cy="${ly}" r="2" fill="${good ? T.goldB : T.grave}"/></svg>`; };
const NAV = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby d’équipe', 'Management', 'Coaching', 'Stats collectives', 'Sessions d’équipe', 'Essais']]];
const css = (W) => `*{box-sizing:border-box;margin:0}body{background:${T.ground};color:${T.text};font:13.5px/1.4 "Sofia Sans",system-ui;-webkit-font-smoothing:antialiased;width:${W}px;overflow:hidden}
.app{display:flex;height:100vh}aside{width:216px;flex:none;padding:16px 10px;border-right:1px solid ${T.line};background:rgba(13,10,6,.92)}
.logo{font:800 20px "Big Shoulders Display";color:${T.hi};letter-spacing:.04em;margin:0 10px 12px}.logo b{color:${T.gold}}.ng{font-size:11.5px;color:${T.low};margin:10px 12px 2px}.nv{padding:5px 12px;border-radius:6px}.nv.on{background:linear-gradient(90deg,${T.gold}26,transparent);color:${T.hi};font-weight:600;box-shadow:inset 2px 0 0 ${T.gold}}
main{flex:1;min-width:0;padding:16px 24px;display:flex;flex-direction:column;gap:12px;height:100vh}main>*{flex:none}
.ph{display:flex;align-items:center;gap:14px;min-height:40px}.ph h1{font:800 26px/1 "Big Shoulders Display";letter-spacing:.02em;text-transform:uppercase;color:${T.hi}}.ph .sub{color:${T.low};font-size:13px}.ph .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.tabs{display:flex;gap:4px;border-bottom:1px solid ${T.line};align-items:flex-end}.tabs a{padding:7px 12px;border-bottom:2px solid transparent;white-space:nowrap}.tabs a.on{color:${T.hi};font-weight:600;border-color:${T.gold}}.tabs .r{margin-left:auto;display:flex;gap:8px;padding-bottom:5px}
.chip{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:2px 9px;border:1px solid ${T.line};border-radius:12px;white-space:nowrap}.chip.on{border-color:${T.gold};color:${T.goldB}}
.btn{display:inline-block;font:600 12.5px "Sofia Sans";padding:5px 11px;border-radius:6px;border:1px solid ${T.gold}99;color:${T.goldB};white-space:nowrap}.btn.p{background:linear-gradient(180deg,${T.goldB},${T.gold});color:#1a1006;border:0}.btn.q{border-color:${T.line};color:${T.low}}.btn.s{padding:2px 8px;font-size:12px}
.seg{display:inline-flex;border:1px solid ${T.line};border-radius:6px;overflow:hidden}.seg a{padding:4px 10px;font-size:12.5px;white-space:nowrap}.seg a.on{background:${T.gold}2E;color:${T.goldB};font-weight:600}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.bar .lab{font-size:12px;color:${T.low}}.bar .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.pk{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:2px 8px 2px 5px;border:1px solid ${T.line};border-radius:6px;white-space:nowrap;color:${T.low}}.pk i{width:12px;height:12px;border:1px solid ${T.low};border-radius:3px;display:inline-block;font:700 10px/11px system-ui;text-align:center;font-style:normal}.pk.on{color:${T.hi};border-color:${T.bronze}}.pk.on i{background:${T.gold};border-color:${T.gold};color:#1a1006}.pk small{color:${T.low};font-size:11px}
.g{display:grid;gap:12px;grid-template-columns:repeat(12,minmax(0,1fr));align-items:start}.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s7{grid-column:span 7}.s8{grid-column:span 8}.s9{grid-column:span 9}.s12{grid-column:span 12}
main>.fill{flex:1 1 auto;min-height:0}.g.fill{grid-template-rows:minmax(0,1fr);align-items:stretch}.g.fill.r2{grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
.col{display:flex;flex-direction:column;gap:12px;min-height:0}.col>*{flex:none}.col>.grow,.grow{flex:1 1 auto;min-height:0}
.card{background:${T.panel};border:1px solid ${T.bronze}77;border-radius:8px;padding:12px 14px;min-width:0;display:flex;flex-direction:column}.card>*{flex:none}
.card>.fit,.card>.kcw,.card>.gr{flex:1 1 auto;min-height:0}
.fit{overflow:hidden;display:flex;flex-direction:column}.fit>*{flex:none}.more{color:${T.low};font-size:12px;padding-top:7px}
.kcw{display:flex;flex-direction:column;min-height:0}.kcw>.kc{flex:1 1 auto;height:60px;min-height:44px}
.card header{display:flex;align-items:baseline;gap:10px;margin-bottom:8px;flex-wrap:wrap}.card h3{font:800 13.5px "Big Shoulders Display";letter-spacing:.06em;text-transform:uppercase;color:${T.hi}}.card header .r{margin-left:auto;display:flex;gap:6px;align-items:center}.card header small,.card h3 small{color:${T.low};font:400 12px "Sofia Sans";text-transform:none;letter-spacing:0}
.note{color:${T.low};font-size:12px}
table.t{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.t th{font-size:11.5px;font-weight:600;color:${T.low};padding:4px 8px;border-bottom:1px solid ${T.bronze}88;text-align:left;white-space:nowrap}.t td{padding:4px 8px;border-bottom:1px solid ${T.line};height:30px;white-space:nowrap}.t b{color:${T.hi}}
.t.dense th,.t.dense td{padding:3px 4px;font-size:11.5px;text-align:right}.t.dense th:first-child,.t.dense td:first-child{text-align:left}.t.dense td.hi{background:${T.win}22;color:${T.win};font-weight:600}.t.dense td.lo{background:${T.grave}1C;color:${T.grave}}.t.dense tr.grp th{border:0;text-align:center;color:${T.low};font-weight:500;padding-bottom:0}
.t tr.tot td{border-top:1px solid ${T.bronze};font-weight:700;color:${T.hi}}.t tr.off td{opacity:.45}.t tr.me td{background:${T.gold}14}.t tr.sel td{background:${T.gold}1F}
.row{display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid ${T.line}}.fi:last-of-type .row{border-bottom:0}.row b{color:${T.hi}}.row .d{color:${T.low};font-size:12px;flex:none}
.big{font:800 30px/1 "Big Shoulders Display";color:${T.hi};letter-spacing:.01em;white-space:nowrap}.mid{font:800 22px/1 "Big Shoulders Display";color:${T.hi}}.dl{font-size:12px;font-weight:600}
.kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel}}.kpis>div{padding:9px 14px;border-left:1px solid ${T.line};display:flex;flex-direction:column;gap:3px}.kpis>div:first-child{border:0}.kpis .l{font-size:12px;color:${T.low}}.kpis .v{display:flex;align-items:center;gap:10px}
.band{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel}}.band>div{padding:8px 14px;border-left:1px solid ${T.line}}.band>div:first-child{border:0}.band .l{font-size:12px;color:${T.low}}.band .s{font-size:12px;color:${T.low}}
.tile{display:flex;flex-direction:column;gap:4px}.tile .h{display:flex;align-items:center;gap:8px;font-size:12.5px;color:${T.low}}.tile .h .ico{margin-left:auto}
.ico{display:inline-block;vertical-align:middle}
.res{font:700 11px "Sofia Sans";padding:1px 6px;border-radius:4px}.res.v{background:${T.win}26;color:${T.win}}.res.d{background:${T.grave}26;color:${T.grave}}
.cb{width:14px;height:14px;border:1px solid ${T.low};border-radius:3px;flex:none}.cb.on{background:${T.gold};border-color:${T.gold}}
.ty{font-size:11.5px;color:${T.low};width:52px;flex:none}
.trk{position:relative;flex:1;height:22px;border-radius:4px;background:${T.line}55}.trk .ico{position:absolute;top:2px;transform:translateX(-50%)}.trk .m{position:absolute;top:0;bottom:0;border-left:1px dashed ${T.line}}
.ok{color:${T.win}}.ko{color:${T.grave}}
.cr{display:flex;align-items:center;gap:8px;font-size:12px}.cr .bx{flex:1;height:8px;border-radius:4px;background:${T.line};position:relative}.cr .bx span{position:absolute;top:0;bottom:0;border-radius:4px}
.ghost{opacity:.36}.ex-tag{font-size:11px;color:${T.low};border:1px dashed ${T.low};border-radius:10px;padding:1px 8px}
.link{color:${T.goldB};font-size:12.5px;white-space:nowrap}
.mm{flex:1 1 auto;min-height:120px;border:1px solid ${T.line};border-radius:6px;background:#141008;position:relative;overflow:hidden}
.n{display:none!important}.g1{flex:1 1 0!important;min-height:0}.g2{flex:2 1 0!important;min-height:0}.sec{margin:8px 0 2px;color:${T.goldB};font-weight:600;font-size:12px}.wk{padding:8px 0 3px;color:${T.goldB};font-weight:600;font-size:12px}
.ro{display:none}body.player .co{display:none!important}body.player .ro{display:inline-flex}
.dd{position:relative;display:inline-flex;align-items:center;gap:6px;font-size:12.5px;padding:3px 10px;border:1px solid ${T.bronze};border-radius:6px;color:${T.hi};white-space:nowrap}.dd small{color:${T.low};font-size:11.5px}.dd.off{color:${T.low};border-color:${T.line}}
.menu{position:absolute;top:calc(100% + 5px);left:0;z-index:30;background:#1d150c;border:1px solid ${T.bronze};border-radius:8px;padding:6px;min-width:290px;box-shadow:0 14px 34px #000c;display:flex;flex-direction:column;gap:1px;white-space:nowrap}.menu .mh{font-size:11px;color:${T.goldB};font-weight:600;padding:6px 8px 2px;letter-spacing:.04em}.menu .mi{display:flex;gap:8px;align-items:center;padding:5px 8px;border-radius:5px;color:${T.text}}.menu .mi.on{background:${T.gold}1F}.menu .mi small{margin-left:auto;color:${T.low}}.menu .mf{border-top:1px solid ${T.line};margin-top:4px;padding:7px 8px 3px;display:flex;gap:6px;align-items:center}
.seg a.off{color:${T.line}}
.k9{grid-template-columns:repeat(9,minmax(0,1fr))}.k9>div{padding:7px 10px}.k9 .mid{font-size:20px}.k9 .tg{font-size:11.5px;font-weight:600}
.por{width:26px;height:26px;border-radius:5px;border:1px solid ${T.bronze};flex:none;display:block}
.dlw{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}.dlw>.row{flex:1 1 0;max-height:34px;min-height:20px;padding:0 0!important}.dlw>.row:last-child{border-bottom:0}.dlw>.row>span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.blk{padding:9px 12px}.blk header{margin-bottom:2px}
.scrim{position:fixed;inset:0;background:#0d0a06a8;z-index:40}.drawer{position:fixed;top:0;left:216px;bottom:0;width:560px;z-index:41;background:#1a130b;border-right:1px solid ${T.bronze};box-shadow:20px 0 40px #000b;padding:18px 22px;display:flex;flex-direction:column;gap:12px}.drawer>*{flex:none}.drawer h2{font:800 22px/1.05 "Big Shoulders Display";letter-spacing:.02em;text-transform:uppercase;color:${T.hi}}
.concl{border:1px solid ${T.gold}88;background:${T.gold}12;border-radius:8px;padding:10px 12px}
@media (max-width:1200px){.n{display:inline-flex!important}.w{display:none!important}.cr{min-height:24px!important}.t td{height:26px}.kcw>.kc{min-height:36px}.kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.kpis .w5{display:none}.ph .sub{display:none}.drawer{width:470px}.kpis.k9{grid-template-columns:repeat(9,minmax(0,1fr))}.x3>.s5,.x3>.s3{grid-column:span 4}.dlw>.row{min-height:18px}.blk{padding:7px 10px}.k9>div{padding:6px 8px}.k9 .mid{font-size:18px}}`;
const page = (W, navOn, body, { player = false } = {}) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800&display=swap" rel="stylesheet"><style>${css(W)}</style></head><body class="${player ? 'player' : ''}"><div class="app"><aside><div class="logo"><b>A</b> ASCEND</div>${NAV.map(([g, its]) => `<div class="ng">${g}</div>${its.map((i) => `<div class="nv${i === navOn ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside><main>${body}</main></div><script src="45-fit.js"></script></body></html>`;
// ---------------------------------------------------------------- Lot 26 · trophées, révision « vibe Lobby » (DECISIONS 04/12 « partie Tournois validée, trophées à refaire »)
// Les récompenses sont des cartes du même vocabulaire que les cartes du Lobby (PlayerCard.tsx) : fond violet, motif topo et
// rayures, cadre par défaut « asiatique », écusson en haut, libellé doré cerné, nom vertical à droite, pastilles en bas.
// Les objets sont des illustrations vectorielles des silhouettes voulues (coupe ailée, halo), en attendant Midjourney / Front.
const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const SRC = '../../../../src/assets/cards/';
const LG = 'assets-lot26/logos/';
const METAL = { 1: '#E4C285', 2: '#D6DCE4', 3: '#D9986A', x: '#B8A98C' };
const tierOf = (r) => (r === 1 || r === 2 || r === 3 ? r : 'x');
const PLACE = { 1: '1re place', 2: '2e place', 3: '3e place' };
const seed = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 997; return [(h % 100) / 100, ((h * 7) % 100) / 100]; };
const ini = (n) => n.replace(/[·#\d]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const crest = (t) => t.logo ? `<img class="crest" src="${LG}${t.logo}.svg" alt="">` : `<svg class="crest" viewBox="0 0 40 46"><path d="M20 1 38 7v15c0 11-8 19-18 23C10 41 2 33 2 22V7Z" fill="#1b1026" stroke="${t.c}" stroke-width="1.6"/><path d="M20 5 34 9.6V22c0 8.7-6.2 15.2-14 18.6C12.2 37.2 6 30.7 6 22V9.6Z" fill="none" stroke="${t.c}" stroke-opacity=".4" stroke-width=".8"/><text x="20" y="27" text-anchor="middle" fill="${t.c}" font-family="Big Shoulders Display" font-weight="800" font-size="13">${ini(t.n)}</text></svg>`;
const opOf = (g) => (g ? +(0.3 + (0.7 * g[0]) / g[1]).toFixed(2) : 1);
/** One reward card. t: { n, c, s: 'reg'|'one', r: 1|2|3|'3-4'…, img, meta, logo?, g?: [played, total], team?, ring? } */
const tcard = (t, { hov = false, sel = false } = {}) => {
  const tier = tierOf(t.r), [sx, sy] = seed(t.n), op = opOf(t.g);
  const label = tier === 'x' ? 'Classement' : PLACE[t.r];
  const svgo = objFor(t); const obj = svgo ? `<div class="obj${t.ring ? ' ring' : ''}" style="opacity:${op}">${svgo}</div>` : `<div class="tx" style="opacity:${op}"><span>Top</span><b>${t.r}</b></div>`;
  const sub = t.g && t.g[0] < t.g[1];
  return `<div class="cell"><div class="tc tier-${tier}${hov ? ' hov' : ''}${sel ? ' sel' : ''}" style="--t:${t.c};--m:${METAL[tier]}" title="${t.n} · ${label}">
<div class="g0"></div><div class="g1" style="background-position:${Math.round(sx * 100)}% ${Math.round(sy * 100)}%"></div><div class="g2" style="background-position:${Math.round(sy * 100)}% ${Math.round(sx * 100)}%"></div><div class="g3"></div><div class="g4"></div>
${obj}<div class="fade"></div><img class="tf" src="${SRC}default-frames/asiatique.svg" alt="">
<div class="hd">${crest(t)}<span class="pl">${label}</span><span class="sr">${t.ring ? 'Bague · ' : ''}${t.s === 'reg' ? 'Régulier' : 'One-shot'}</span></div>
<span class="nm${t.n.length > 13 ? ' long' : ''}">${t.n}</span>
<div class="pills"><span class="pill">${t.meta}</span>${t.team ? `<span class="pill">${t.team}</span>` : ''}${t.g ? `<span class="pill${sub ? ' sub' : ''}">${sub ? 'sub · ' : ''}${t.g[0]}/${t.g[1]} games</span>` : ''}</div>
<div class="glare"></div>${hov ? '<span class="ins">⟲ 3D</span>' : ''}</div></div>`;
};

// ---------------------------------------------------------------- objets (DECISIONS 04/12 + docs/notes/PROMPTS_MIDJOURNEY_TROPHEES.md, révision 2)
// Illustrations de maquette, en attendant les images Midjourney de l'utilisateur et les modèles de Front :
// régulier = coupe ailée élancée (anses en lames, pied torsadé) ; one-shot = halo dressé sur un pied torsadé ;
// médailles = blason à petites ailes (régulier) ou halo (one-shot), argent ou bronze, ruban de lumière ;
// bagues = chaton à médaillon, épaules en lames (régulier) ou torsadées avec orbites (one-shot).
// Argent chromé irisé, filigrane, pierres serties et halo à la couleur du tournoi, médaillon vide pour le logo.
let UID = 0;
const METALS = {
  silver: ['#5d6278', '#f1f4ff', '#b9aef0', '#eafcff', '#f4c9ee', '#7e849b'],
  bronze: ['#5a321c', '#ffd9b4', '#d99a6a', '#ffe7c9', '#f0b48a', '#6e4026'],
};
const star = (x, y, r = 6, o = 0.85) => `<path d="M${x} ${y - r}L${x + r * 0.22} ${y - r * 0.22}L${x + r} ${y}L${x + r * 0.22} ${y + r * 0.22}L${x} ${y + r}L${x - r * 0.22} ${y + r * 0.22}L${x - r} ${y}L${x - r * 0.22} ${y - r * 0.22}Z" fill="#fff" opacity="${o}"/>`;
function defs(u, c, metal) {
  const m = METALS[metal];
  return `<defs>
<linearGradient id="m${u}" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" stop-color="${m[0]}"/><stop offset=".28" stop-color="${m[1]}"/><stop offset=".44" stop-color="${m[2]}"/><stop offset=".6" stop-color="${m[3]}"/><stop offset=".74" stop-color="${m[4]}"/><stop offset="1" stop-color="${m[5]}"/></linearGradient>
<linearGradient id="d${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m[3]}"/><stop offset="1" stop-color="${m[0]}"/></linearGradient>
<radialGradient id="g${u}" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${c}"/><stop offset="1" stop-color="#140a24"/></radialGradient>
<radialGradient id="a${u}"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset=".55" stop-color="${c}" stop-opacity=".16"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>
<linearGradient id="r${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="0"/><stop offset=".5" stop-color="${c}" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity=".9"/></linearGradient>
<filter id="f${u}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`;
}
const gem = (u, x, y, r) => `<g filter="url(#f${u})"><polygon points="${x},${y - r} ${x + r * 0.8},${y} ${x},${y + r} ${x - r * 0.8},${y}" fill="url(#g${u})" stroke="#fff" stroke-opacity=".6" stroke-width=".6"/></g>`;
const LINE = '#241a3a';
/** The empty medallion, or the tournament's logo in it. */
function medallion(u, x, y, r, c, logo) {
  const inner = logo
    ? `<clipPath id="k${u}"><circle cx="${x}" cy="${y}" r="${r - 2}"/></clipPath><image href="assets-lot26/logos/${logo}.svg" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" clip-path="url(#k${u})" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="${x}" cy="${y}" r="${r - 2}" fill="#160f28"/><path d="M${x} ${y - r * 0.5} ${x + r * 0.42} ${y - r * 0.3}V${y + r * 0.05}C${x + r * 0.42} ${y + r * 0.32} ${x + r * 0.2} ${y + r * 0.5} ${x} ${y + r * 0.6}C${x - r * 0.2} ${y + r * 0.5} ${x - r * 0.42} ${y + r * 0.32} ${x - r * 0.42} ${y + r * 0.05}V${y - r * 0.3}Z" fill="none" stroke="${c}" stroke-width="${r * 0.09}"/><circle cx="${x}" cy="${y - r * 0.68}" r="${r * 0.18}" fill="none" stroke="${c}" stroke-width="${r * 0.07}"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r + 2.5}" fill="url(#m${u})" stroke="${LINE}" stroke-width=".8"/>${inner}<circle cx="${x}" cy="${y}" r="${r - 2}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="1"/>`;
}
/** Twisted stem: alternating bands from y0 to y1, half-width w0 → w1. */
function twist(u, y0, y1, w0, w1) {
  const n = 7, h = (y1 - y0) / n;
  let s = '';
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h, w = w0 + ((w1 - w0) * i) / n, w2 = w0 + ((w1 - w0) * (i + 1)) / n;
    s += `<polygon points="${100 - w},${y + h * 0.35} ${100 + w},${y} ${100 + w2},${y + h} ${100 - w2},${y + h * 1.35}" fill="${i % 2 ? `url(#d${u})` : `url(#m${u})`}" stroke="${LINE}" stroke-width=".6"/>`;
  }
  return s;
}
function base(u, c) {
  return `<polygon points="80,244 120,244 128,256 72,256" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>
<polygon points="62,256 138,256 146,274 54,274" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>
<polygon points="48,274 152,274 152,290 48,290" fill="#22183a" stroke="url(#m${u})" stroke-width="1.4"/>
<path d="M66 265H134" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>${gem(u, 84, 265, 4)}${gem(u, 100, 265, 5)}${gem(u, 116, 265, 4)}
<path d="M56 282H144" stroke="${c}" stroke-opacity=".7" stroke-width="1.2"/>`;
}
const blade = (u, d) => `<path d="${d}" fill="url(#m${u})" stroke="${LINE}" stroke-width=".8"/>`;
const wingPair = (u, blades, gems = '') => `<g>${blades.map((d) => blade(u, d)).join('')}${gems}</g><g transform="translate(200 0) scale(-1 1)">${blades.map((d) => blade(u, d)).join('')}${gems}</g>`;

function cup(c, logo) {
  const u = ++UID;
  const wings = wingPair(u, ['M70 96C52 72 34 44 20 6C40 30 60 50 80 68Z', 'M68 108C44 96 22 76 4 44C28 64 52 78 76 88Z', 'M70 122C48 120 28 110 10 90C32 102 54 106 76 106Z'],
    `<path d="M66 86C50 66 38 46 28 22" stroke="#fff" stroke-opacity=".45" fill="none" stroke-width="1"/>${gem(u, 40, 40, 4)}${gem(u, 30, 70, 3.5)}${gem(u, 28, 103, 3)}`);
  return `<svg class="objs" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${defs(u, c, 'silver')}
<circle cx="100" cy="118" r="98" fill="url(#a${u})"/>${wings}
<path d="M58 60H142L137 84C132 130 116 152 105 162H95C84 152 68 130 63 84Z" fill="url(#m${u})" stroke="${LINE}" stroke-width=".9"/>
<path d="M70 72C88 86 112 86 130 72M74 126C90 140 110 140 126 126M84 148C94 154 106 154 116 148" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.1"/>
<path d="M78 92C72 110 76 126 86 140M122 92C128 110 124 126 114 140" fill="none" stroke="${c}" stroke-opacity=".85" stroke-width="1.2" filter="url(#f${u})"/>
<polygon points="52,48 148,48 143,61 57,61" fill="url(#d${u})" stroke="${LINE}" stroke-width=".8"/>${[66, 83, 100, 117, 134].map((x) => gem(u, x, 54.5, 3.2)).join('')}
${medallion(u, 100, 104, 17, c, logo)}
<polygon points="93,162 107,162 105,172 95,172" fill="url(#d${u})" stroke="${LINE}" stroke-width=".7"/>
<polygon points="86,172 114,172 118,180 114,188 86,188 82,180" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>${gem(u, 100, 180, 4.5)}
${twist(u, 188, 236, 7, 10)}<polygon points="86,236 114,236 118,244 82,244" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>
${base(u, c)}${star(26, 150, 5)}${star(176, 30, 6)}${star(168, 160, 4, 0.6)}${star(40, 210, 3.5, 0.55)}</svg>`;
}

function halo(c, logo) {
  const u = ++UID;
  const spikes = [-60, -30, 0, 30, 60].map((a) => `<polygon points="-5,-70 5,-70 0,-92" transform="translate(100 104) rotate(${a})" fill="url(#m${u})" stroke="${LINE}" stroke-width=".6"/>`).join('');
  return `<svg class="objs" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${defs(u, c, 'silver')}
<circle cx="100" cy="104" r="100" fill="url(#a${u})"/>${spikes}
<circle cx="100" cy="104" r="54" fill="${c}" fill-opacity=".22"/>
<ellipse cx="100" cy="104" rx="76" ry="22" transform="rotate(32 100 104)" fill="none" stroke="url(#m${u})" stroke-width="5"/>
<ellipse cx="100" cy="104" rx="76" ry="22" transform="rotate(-32 100 104)" fill="none" stroke="url(#m${u})" stroke-width="5"/>
<circle cx="100" cy="104" r="66" fill="none" stroke="${LINE}" stroke-width="13"/><circle cx="100" cy="104" r="66" fill="none" stroke="url(#m${u})" stroke-width="11"/>
<circle cx="100" cy="104" r="66" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 5"/>
<circle cx="100" cy="104" r="56" fill="none" stroke="url(#d${u})" stroke-width="2.5"/>
<circle cx="100" cy="104" r="59" fill="none" stroke="${c}" stroke-opacity=".8" stroke-width="1.2" filter="url(#f${u})"/>
${[[100, 38], [34, 104], [166, 104], [53, 57], [147, 57], [53, 151], [147, 151]].map(([x, y]) => gem(u, x, y, 5)).join('')}
${medallion(u, 100, 104, 22, c, logo)}
<polygon points="90,170 110,170 114,180 86,180" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>${gem(u, 100, 175, 3.5)}
${twist(u, 180, 236, 6, 11)}<polygon points="86,236 114,236 118,244 82,244" fill="url(#m${u})" stroke="${LINE}" stroke-width=".7"/>
${base(u, c)}${star(24, 34, 6)}${star(180, 190, 4.5, 0.7)}${star(30, 196, 3.5, 0.55)}</svg>`;
}

function ribbon(u) {
  return `<polygon points="70,0 90,0 104,112 92,116" fill="url(#r${u})" opacity=".9"/><polygon points="130,0 110,0 96,112 108,116" fill="url(#r${u})" opacity=".75"/><path d="M80 0 98 112M120 0 102 112" stroke="#fff" stroke-opacity=".55" stroke-width="1"/>`;
}
function medalReg(c, logo, metal) {
  const u = ++UID;
  const wings = wingPair(u, ['M62 160C46 146 36 128 30 106C42 122 54 134 68 142Z', 'M62 178C44 172 30 160 20 142C34 154 48 160 64 164Z']);
  return `<svg class="objs" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${defs(u, c, metal)}
<circle cx="100" cy="178" r="88" fill="url(#a${u})"/>${ribbon(u)}${wings}
<path d="M100 118 142 134 138 188C132 210 118 226 100 238 82 226 68 210 62 188L58 134Z" fill="url(#m${u})" stroke="${LINE}" stroke-width=".9"/>
<path d="M100 128 132 140 129 186C124 204 113 217 100 226 87 217 76 204 71 186L68 140Z" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1"/>
<path d="M76 196C86 210 114 210 124 196" fill="none" stroke="${c}" stroke-opacity=".8" stroke-width="1.2" filter="url(#f${u})"/>
${gem(u, 100, 124, 6)}${medallion(u, 100, 172, 22, c, logo)}${star(34, 90, 5)}${star(170, 230, 4, 0.6)}</svg>`;
}
function medalOne(c, logo, metal) {
  const u = ++UID;
  return `<svg class="objs" viewBox="0 0 200 300" xmlns="http://www.w3.org/2000/svg">${defs(u, c, metal)}
<circle cx="100" cy="176" r="88" fill="url(#a${u})"/>${ribbon(u)}
<ellipse cx="100" cy="176" rx="62" ry="18" transform="rotate(30 100 176)" fill="none" stroke="url(#m${u})" stroke-width="4"/><ellipse cx="100" cy="176" rx="62" ry="18" transform="rotate(-30 100 176)" fill="none" stroke="url(#m${u})" stroke-width="4"/>
<circle cx="100" cy="176" r="50" fill="none" stroke="${LINE}" stroke-width="12"/><circle cx="100" cy="176" r="50" fill="none" stroke="url(#m${u})" stroke-width="10"/><circle cx="100" cy="176" r="50" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1" stroke-dasharray="3 5"/>
${[[100, 126], [50, 176], [150, 176], [100, 226]].map(([x, y]) => gem(u, x, y, 4.5)).join('')}${medallion(u, 100, 176, 26, c, logo)}${star(36, 100, 5)}${star(168, 232, 4, 0.6)}</svg>`;
}
function ringObj(c, logo, kind, name) {
  const u = ++UID;
  const band = `<path d="M100 82C140 82 166 106 166 136S140 190 100 190 34 166 34 136 60 82 100 82ZM100 102C70 102 52 118 52 138S70 172 100 172 148 158 148 138 130 102 100 102Z" fill-rule="evenodd" fill="url(#m${u})" stroke="${LINE}" stroke-width=".9"/>`;
  const shoulders = kind === 'reg'
    ? wingPair(u, ['M58 96C42 86 30 70 24 50C38 64 52 74 70 80Z', 'M52 110C34 106 20 96 10 80C26 90 42 94 60 96Z'])
    : `${twist(u, 86, 118, 7, 7).replace(/100 ?-? ?/g, (m) => m)}`;
  const orbits = kind === 'one' ? `<ellipse cx="100" cy="66" rx="62" ry="14" transform="rotate(12 100 66)" fill="none" stroke="url(#m${u})" stroke-width="3.5"/><ellipse cx="100" cy="66" rx="62" ry="14" transform="rotate(-12 100 66)" fill="none" stroke="url(#m${u})" stroke-width="3.5"/>` : '';
  const ringGems = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return gem(u, +(100 + 47 * Math.cos(a)).toFixed(1), +(64 + 27 * Math.sin(a)).toFixed(1), 3.2); }).join('');
  return `<svg class="objs ring" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">${defs(u, c, 'silver')}
<circle cx="100" cy="100" r="96" fill="url(#a${u})"/>${kind === 'reg' ? shoulders : ''}${band}
<rect x="40" y="128" width="18" height="22" rx="2" fill="#1e1632" stroke="url(#m${u})" transform="rotate(-18 49 139)"/><rect x="142" y="128" width="18" height="22" rx="2" fill="#1e1632" stroke="url(#m${u})" transform="rotate(18 151 139)"/>
<text x="100" y="186" text-anchor="middle" font-family="Big Shoulders Display" font-weight="800" font-size="11" letter-spacing="2" fill="#2a2140" opacity=".75">${name}</text>
<path d="M54 66V82C54 98 74 110 100 110S146 98 146 82V66Z" fill="url(#d${u})" stroke="${LINE}" stroke-width=".8"/>
<ellipse cx="100" cy="66" rx="52" ry="30" fill="url(#m${u})" stroke="${LINE}" stroke-width=".9"/>${orbits}${ringGems}
<g transform="translate(100 66) scale(1 .62) translate(-100 -66)">${medallion(u, 100, 66, 30, c, logo)}</g>${star(30, 30, 6)}${star(176, 170, 4.5, 0.6)}</svg>`;
}
/** The object of a reward card. */
const objFor = (t) => {
  if (t.ring) return ringObj(t.c, t.logo, t.s, (t.engrave ?? '').toUpperCase());
  if (t.r === 1) return t.s === 'reg' ? cup(t.c, t.logo) : halo(t.c, t.logo);
  if (t.r === 2 || t.r === 3) return (t.s === 'reg' ? medalReg : medalOne)(t.c, t.logo, t.r === 2 ? 'silver' : 'bronze');
  return null;
};

// ---------------------------------------------------------------- données
const TEAM = [
  { n: 'Ligue Nova · S1', c: '#2bb6a3', s: 'reg', r: 1, img: 'trophee-regulier-ligue-nova-s1', meta: 'été 2026 · sur 10' },
  { n: 'Ascend Cup', c: '#9b6bff', s: 'one', r: 1, img: 'trophee-oneshot-ascend-cup', meta: '15 nov. · sur 16', logo: 'ascend-cup' },
  { n: 'Winter Clash', c: '#d4a24c', s: 'one', r: 1, img: 'trophee-oneshot-winter-clash', meta: '8 févr. · sur 12' },
  { n: 'Div 2', c: '#3d7bf2', s: 'reg', r: 2, img: 'medaille2-regulier-div2', meta: 'printemps · sur 10' },
  { n: 'Rift Masters', c: '#c56bd6', s: 'one', r: 2, img: 'medaille2-oneshot-rift-masters', meta: '18 oct. · sur 24', logo: 'rift-masters' },
  { n: 'Open Tour', c: '#e0503a', s: 'reg', r: 3, img: 'medaille3-regulier-open-tour', meta: 'hiver · sur 12', logo: 'open-tour' },
  { n: 'Clash du dimanche', c: '#e0a03a', s: 'one', r: 3, img: 'medaille3-oneshot-clash', meta: '8 nov. · sur 8' },
  { n: 'Arena Cup', c: '#E0707A', s: 'one', r: '3-4', meta: '27 sept. · sur 32' },
  { n: 'Ligue Nova · S0', c: '#2bb6a3', s: 'reg', r: 4, meta: 'hiver · sur 10' },
  { n: 'Open des Gaules', c: '#7FCB8E', s: 'one', r: '5-6', meta: '6 sept. · sur 16' },
  { n: 'Nova Open #2', c: '#81BCEF', s: 'one', r: '7-8', meta: '12 juil. · sur 32' },
  { n: 'Nova Open #1', c: '#81BCEF', s: 'one', r: '9-12', meta: '3 mai · sur 32' },
];
const KAITO = [
  { n: 'Ligue Nova · S1', c: '#2bb6a3', s: 'reg', r: 1, img: 'bague-regulier-ligue-nova-s1-kaito', ring: 1, engrave: 'Kaito', meta: 'été 2026', g: [14, 14] },
  { n: 'Ascend Cup', c: '#9b6bff', s: 'one', r: 1, img: 'bague-oneshot-ascend-cup-kaito', ring: 1, engrave: 'Kaito', meta: '15 nov.', g: [5, 5], logo: 'ascend-cup' },
  { n: 'Winter Clash', c: '#d4a24c', s: 'one', r: 1, img: 'trophee-oneshot-winter-clash', meta: '8 févr.', g: [2, 5] },
  { n: 'Div 2', c: '#3d7bf2', s: 'reg', r: 2, img: 'medaille2-regulier-div2', meta: 'printemps', g: [6, 6] },
  { n: 'Rift Masters', c: '#c56bd6', s: 'one', r: 2, img: 'medaille2-oneshot-rift-masters', meta: '18 oct.', g: [1, 4], logo: 'rift-masters' },
  { n: 'Open Tour', c: '#e0503a', s: 'reg', r: 3, img: 'medaille3-regulier-open-tour', meta: 'hiver', g: [10, 10], logo: 'open-tour' },
  { n: 'Coupe Hextech', c: '#5fd0c4', s: 'reg', r: 2, img: 'medaille2-regulier-coupe-hextech', meta: '2025', team: 'Nox Ember', g: [9, 9] },
  { n: 'Clash du dimanche', c: '#e0a03a', s: 'one', r: 3, img: 'medaille3-oneshot-clash', meta: '8 nov.', g: [4, 4] },
  { n: 'Arena Cup', c: '#E0707A', s: 'one', r: '3-4', meta: '27 sept.', g: [3, 3] },
  { n: 'Ligue Nova · S0', c: '#2bb6a3', s: 'reg', r: 4, meta: 'hiver', g: [12, 12] },
  { n: 'Open des Gaules', c: '#7FCB8E', s: 'one', r: '5-6', meta: '6 sept.', g: [2, 4] },
  { n: 'Nova Open #2', c: '#81BCEF', s: 'one', r: '7-8', meta: '12 juil.', g: [3, 3] },
];

// ---------------------------------------------------------------- vues
const MINI = { trophee: () => cup('#E4C285'), halo: () => halo('#d4a24c'), medaille: () => medalReg('#3d7bf2', null, 'silver'), bague: () => ringObj('#2bb6a3', null, 'reg', '') };
const mini = (f, o = 1) => `<span class="mini3" style="opacity:${o}">${MINI[f.startsWith('bague') ? 'bague' : f.includes('winter') ? 'halo' : f.startsWith('trophee') ? 'trophee' : 'medaille']()}</span>`;
const LOBBY_H = `<div class="ph"><h1>Legion Esports</h1><span class="sub">Lobby d’équipe</span><span class="r"><span class="dd">Legion Esports <small>· LGN</small> ▾</span></span></div>${tabs(['Roster', 'Salle des trophées'], 1)}`;
const ROOM_BAR = `<div class="bar">${seg(['Tout', 'Trophées', 'Médailles', 'Tops'], 0)}${seg(['Régulier et one-shot', 'Régulier', 'One-shot'], 0)}<span class="r"><span class="cnt3">${mini('trophee-oneshot-ascend-cup')}<b>3</b> trophées</span><span class="cnt3">${mini('medaille2-regulier-div2')}<b>4</b> médailles</span><span class="note w">survol : la carte s’incline · clic : inspection 3D</span></span></div>`;
const ROOM = (hov) => LOBBY_H + ROOM_BAR + `<div class="tgrid room">${TEAM.map((t, i) => tcard(t, { hov: hov && i === 1 })).join('')}</div>`;

const INSPECT = `<div class="scrim2"></div><div class="dlg insp"><div class="ih"><div><h2>Trophée, 1re place · tournoi one-shot · Ascend Cup</h2><span class="note">1re place sur 16 · 15 nov. 2026 · Legion Esports</span></div><span class="x">✕</span></div>
<div class="stage">${halo('#9b6bff', 'ascend-cup')}</div>
<div class="if"><span class="note">← → ↑ ↓ tourner · + − zoomer · 0 remettre</span><span class="r"><span class="ib">↺</span><span class="ib">↻</span><span class="ib">−</span><span class="ib">+</span><span class="btn q">↶ Remettre</span></span></div></div>`;

const SUBLEG = `<div class="subl">${[[1, 'toutes'], [0.83, '3 sur 4'], [0.65, '1 sur 2'], [0.3, 'minimum']].map(([o, l]) => `<span>${mini('medaille2-regulier-div2', o)}<small>${l}</small></span>`).join('')}</div>`;
const PROFILE = `<div class="ph"><h1>Profil</h1><span class="sub">ta carte, tes titres et ton palmarès</span><span class="r"><span class="btn">Modifier</span></span></div>${tabs(['Mon profil', 'Salle des trophées perso'], 1)}
<div class="g fill xp"><div class="s3 col">${card('', `<div class="who"><span class="avk">KA</span><span><b>Kaito</b><span class="note">Kaito#EUW · Mid · Legion Esports</span></span></div>
<div class="pub"><span class="tog"><i class="sw2"></i><b>Rendre mon palmarès public</b></span><span class="note">Fermé : seuls toi et tes groupes le voient.</span></div>
<div class="dlw tall pst">${[['bague-regulier-ligue-nova-s1-kaito', 'Bagues de champion', 2], ['trophee-oneshot-winter-clash', 'Trophées (sub)', 1], ['medaille2-regulier-div2', 'Médailles', 5], [null, 'Tops', 4], [null, 'Tournois joués', 12], [null, 'Joués en sub', 3], [null, 'Games de tournoi', 71], [null, 'Équipes', 2]].map(([f, l, v]) => `<div class="row"><span>${f ? mini(f) : '<i class="mini3"></i>'}${l}</span><b class="r2">${v}</b></div>`).join('')}</div>
<div class="sec">Sub</div><p class="note">Une récompense jouée en sub est plus transparente : 30 % + 70 % × la part des games jouées.</p>${SUBLEG}`, '', 'grow')}</div>
<div class="s9 col"><div class="bar">${seg(['Tout', 'Bagues et trophées', 'Médailles', 'Tops'], 0)}${seg(['Toutes les équipes', 'Legion Esports', 'Nox Ember'], 0)}<span class="r"><span class="btn q s">‹</span><span class="note">1 / 2</span><span class="btn q s">›</span></span></div><div class="tgrid prof">${KAITO.slice(0, 10).map((t, i) => tcard(t, { hov: i === 0 })).join('')}</div></div></div>`;

const PAL = (bg) => `<div class="lobbybg" style="background-image:url('${bg}')"></div><div class="scrim2"></div><div class="dlg pal2"><div class="ih"><span class="avk">KA</span><div><span class="kick">Mid · Legion Esports · visible par ses groupes</span><h2>Palmarès de Kaito</h2></div><span class="r3"><span class="cnt3">${mini('bague-regulier-ligue-nova-s1-kaito')}<b>2</b></span><span class="cnt3">${mini('trophee-oneshot-winter-clash', 0.6)}<b>1</b></span><span class="cnt3">${mini('medaille2-regulier-div2')}<b>5</b></span>${seg(['Tout', 'Bagues et trophées', 'Médailles', 'Tops'], 0)}</span><span class="x">✕</span></div>
<div class="tgrid pal">${KAITO.slice(0, 10).map((t) => tcard(t)).join('')}</div>
<div class="dft"><span class="note">Clic sur une carte : inspection 3D. Transparente : jouée en sub.</span><span class="r"><span class="btn q s">‹</span><span class="note">1 / 2</span><span class="btn q s">›</span><span class="btn q">Fermer</span></span></div></div>`;

const css26 = `
.tgrid{flex:1 1 auto;min-height:0;display:grid;grid-template-rows:repeat(2,minmax(0,1fr));gap:12px}.tgrid.room{grid-template-columns:repeat(6,minmax(0,1fr))}.tgrid.pal{grid-template-columns:repeat(5,minmax(0,1fr))}.tgrid.prof{grid-template-columns:repeat(4,minmax(0,1fr))}.tgrid.prof .cell:nth-child(n+9){display:none}
.cell{container-type:size;display:flex;align-items:center;justify-content:center;min-height:0;min-width:0;perspective:900px}
.tc{position:relative;width:min(100cqw,calc(100cqh / 1.75));aspect-ratio:1/1.75;container-type:inline-size;border-radius:8px;overflow:hidden;background:#120b19;box-shadow:0 10px 30px rgba(0,0,0,.45);--stroke:.55cqw;transition:transform .25s}
.tc>*{position:absolute}.tc.tier-1,.tc.tier-2,.tc.tier-3{box-shadow:0 10px 30px rgba(0,0,0,.45),inset 0 0 0 1.5px color-mix(in srgb,var(--m) 75%,transparent)}.g0,.g1,.g2,.g3,.g4,.fade,.glare,.tf{inset:0}.g0{background:radial-gradient(130% 80% at 50% 0%,#432a5e 0%,#1f1430 48%,#0c0812 100%)}
.g1{inset:-6%;opacity:.14;background-image:url("${SRC}topo.svg");background-size:135% auto}.g2{inset:-6%;opacity:.5;background-image:url("${SRC}scratches.svg");background-size:120% auto}
.g3{background:var(--t);mix-blend-mode:color;opacity:.16}.g4{background:radial-gradient(60% 34% at 46% 58%,color-mix(in srgb,var(--t) 38%,transparent),transparent 70%)}
.obj{left:4cqw;right:12cqw;top:42cqw;height:98cqw;filter:drop-shadow(0 3cqw 3cqw rgba(0,0,0,.6))}.obj.ring{top:56cqw;height:76cqw}.obj .objs{width:100%;height:100%;display:block}
.fade{top:auto;height:38%;background:linear-gradient(to top,rgba(12,8,18,.85),rgba(12,8,18,.35),transparent)}
.tf{width:100%;height:100%}.tier-2 .tf{filter:grayscale(1) brightness(1.45)}.tier-3 .tf{filter:sepia(1) saturate(1.3) hue-rotate(-14deg) brightness(.92)}.tx .tf,.tx~.tf{filter:grayscale(1)}.tx-card .tf{opacity:.5}
.hd{inset:auto 0;top:max(10px,8cqw);display:flex;flex-direction:column;align-items:center}.crest{height:15cqw;width:auto;max-width:44cqw;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6));border-radius:2cqw}
.pl{margin-top:3cqw;font:800 10.5cqw/1 "Big Shoulders Display";text-transform:uppercase;letter-spacing:.06em;color:var(--m);paint-order:stroke fill;-webkit-text-stroke:var(--stroke) #14091d;white-space:nowrap}
.sr{margin-top:2.2cqw;font:600 max(8px,3.6cqw) ui-monospace,Consolas,monospace;letter-spacing:.16em;text-transform:uppercase;color:#E4C285;opacity:.75;white-space:nowrap}
.nm{right:7cqw;bottom:8cqw;writing-mode:vertical-rl;font:800 13cqw/.86 "Big Shoulders Display";text-transform:uppercase;color:#F3DCA4;-webkit-text-stroke:.09em #14091d;paint-order:stroke fill;white-space:nowrap}.nm.long{font-size:10.5cqw}
.pills{left:7cqw;bottom:8cqw;display:flex;flex-direction:column;align-items:flex-start;gap:1.4cqw;max-width:62cqw}.pill{font:700 max(9px,4.3cqw)/1.25 "Sofia Sans";border:1px solid color-mix(in srgb,var(--m) 60%,transparent);background:rgba(20,12,6,.82);color:var(--m);border-radius:1.2cqw;padding:.5cqw 1.8cqw;white-space:nowrap}.pill.sub{border-color:#F0A86099;color:#F0A860}
.tx{left:6cqw;right:12cqw;top:62cqw;display:flex;flex-direction:column;align-items:center;line-height:.85}.tx span{font:800 8cqw "Big Shoulders Display";letter-spacing:.2em;text-transform:uppercase;color:var(--m)}.tx b{font:800 30cqw/.9 "Big Shoulders Display";color:#F3DCA4;-webkit-text-stroke:.05em #14091d;paint-order:stroke fill;white-space:nowrap}
.tx~.tf{filter:grayscale(1) brightness(1.1);opacity:.55}
.glare{opacity:0;background:linear-gradient(115deg,transparent 30%,rgba(255,255,255,.22) 46%,rgba(255,255,255,.05) 54%,transparent 64%);mix-blend-mode:screen}
.tc.hov{transform:rotateY(-10deg) rotateX(5deg) scale(1.04);box-shadow:-12px 22px 40px rgba(0,0,0,.6),0 0 0 1px color-mix(in srgb,var(--t) 60%,transparent),0 0 24px color-mix(in srgb,var(--t) 35%,transparent)}.tc.hov .glare{opacity:1}.tc.hov .obj{transform:translateX(-2cqw) scale(1.04)}.stage .objs{height:100%;width:auto;max-height:560px}
.ins{right:6cqw;top:6cqw;font:700 3.8cqw "Sofia Sans";color:#F3DCA4;background:rgba(0,0,0,.55);border:1px solid #E4C28599;border-radius:4cqw;padding:.8cqw 2.4cqw}
.tc.sel{outline:2px solid ${T.goldB};outline-offset:2px}
.mini3{width:22px;height:26px;display:inline-flex;vertical-align:middle;flex:none}.mini3 .objs{width:100%;height:100%}.cnt3{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:${T.low}}.cnt3 b{color:${T.hi}}
.scrim2{position:fixed;inset:0;background:#0d0a06b8;z-index:40}
.dlg{position:fixed;z-index:41;left:50%;top:50%;transform:translate(-50%,-50%);background:#1a130b;border:1px solid ${T.bronze};border-radius:10px;box-shadow:0 24px 60px #000d;padding:16px 20px;display:flex;flex-direction:column;gap:10px}
.dlg h2{font:800 22px/1.1 "Big Shoulders Display";color:${T.hi}}.ih{display:flex;align-items:flex-start;gap:12px;border-bottom:1px solid ${T.line};padding-bottom:8px}.ih .x{margin-left:auto;color:${T.low};border:1px solid ${T.gold};border-radius:50%;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:11px}.ih .r3{margin-left:auto;display:flex;gap:10px;align-items:center;margin-right:10px}.ih .r3+.x{margin-left:0}
.kick{font:600 10.5px ui-monospace,Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:${T.gold}}
.insp{width:720px;height:min(640px,calc(100vh - 40px))}.stage{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center}.stage img{height:100%;max-height:520px;width:auto;object-fit:contain}
.if{display:flex;align-items:center;gap:10px}.if .r{margin-left:auto;display:flex;gap:8px}.ib{width:38px;height:30px;border:1px solid ${T.bronze};border-radius:6px;display:inline-flex;align-items:center;justify-content:center;color:${T.hi}}
.pal2{width:1080px;height:calc(100vh - 60px)}.pal2 .tgrid{gap:10px}.dft{display:flex;align-items:center;gap:10px;border-top:1px solid ${T.line};padding-top:10px}.dft .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.lobbybg{position:fixed;inset:0;background-size:cover;background-position:top left;z-index:0}
.avk{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;border:2px solid ${T.gold};font:800 15px "Big Shoulders Display";color:${T.hi};background:#1a130b;flex:none}
.who{display:flex;align-items:center;gap:10px;margin-bottom:8px}.who>span:last-child{display:flex;flex-direction:column}.who b{color:${T.hi};font-size:16px}
.pub{display:flex;flex-direction:column;gap:3px;border:1px solid ${T.line};border-radius:7px;padding:7px 9px;margin-bottom:6px}.pub .note{font-size:11.5px}.tog{display:flex;align-items:center;gap:8px;font-size:12.5px}.tog b{color:${T.hi};font-weight:600}.sw2{width:28px;height:16px;border-radius:8px;background:${T.line};position:relative;flex:none}.sw2::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:${T.low}}
.pst{flex:1 1 auto}.pst>.row{max-height:64px!important}.r2{margin-left:auto}.pst .r2{color:${T.hi}}.dlw .row>span:first-child{display:flex;align-items:center;gap:8px}
.subl{display:flex;gap:12px;align-items:flex-end;margin-top:6px}.subl>span{display:flex;flex-direction:column;align-items:center;gap:2px}.subl .mini3{width:26px;height:36px}.subl small{font-size:10.5px;color:${T.low};white-space:nowrap}
@media (max-width:1200px){.tgrid.room{grid-template-columns:repeat(5,minmax(0,1fr))}.tgrid.room .cell:nth-child(n+11){display:none}.tgrid.prof{grid-template-columns:repeat(3,minmax(0,1fr))}.tgrid.prof .cell:nth-child(n+7){display:none}.tgrid{gap:8px}.xp>.s3{grid-column:span 4}.xp>.s9{grid-column:span 8}.xp .bar .r .note{display:none}.xp .bar .seg a{padding:4px 7px}.pal2{width:880px;height:calc(100vh - 30px)}.insp{width:640px}.ih .r3 .seg{display:none}.dlg h2{font-size:19px}.subl{gap:8px}}
@media (min-width:1600px){.tgrid.prof{grid-template-columns:repeat(5,minmax(0,1fr))}.tgrid.prof .cell:nth-child(n+9){display:flex}.pal2{width:1300px}.insp{width:860px;height:min(820px,calc(100vh - 60px))}.stage img{max-height:680px}.mini3{width:26px;height:26px}}`;

const NONE = '__';
const page53 = (W, navOn, body) => page(W, navOn, body).replace('</style>', css26 + '</style>');
const FRAMES = [
  ['trophees-1-salle', ['Lobby d’équipe', ROOM(true)]],
  ['trophees-2-inspection', ['Lobby d’équipe', ROOM(false).replace('<div class="cell"><div class="tc tier-1" style="--t:#9b6bff', '<div class="cell"><div class="tc tier-1 sel" style="--t:#9b6bff') + INSPECT]],
  ['trophees-3-profil', [NONE, PROFILE]],
];
const b = await chromium.launch({ channel: 'msedge' });
const rep = [];
const measure = async (p) => p.evaluate(() => {
  const main = document.querySelector('main'); if (!main) return { gap: 0, over: 0, clip: 0, dOver: 0 };
  const els = [...main.querySelectorAll(':scope>*')].filter((c) => c.offsetParent && !c.matches('.scrim2,.dlg,.lobbybg'));
  const bottom = Math.max(...els.map((c) => c.getBoundingClientRect().bottom));
  const over = Math.max(0, main.scrollHeight - main.clientHeight, ...[...main.querySelectorAll('.card,.tgrid')].filter((c) => c.offsetParent && !c.closest('.dlg')).map((c) => c.scrollHeight - c.clientHeight));
  let dOver = 0; for (const d of document.querySelectorAll('.dlg')) { const r = d.getBoundingClientRect(); dOver = Math.max(dOver, d.scrollHeight - d.clientHeight, r.bottom - innerHeight, -r.top, r.right - innerWidth, -r.left); }
  const clip = [...document.querySelectorAll('.pill,.sr,.bar,.ih')].filter((e) => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => e.className + ':' + e.textContent.slice(0, 20));
  const cards = [...document.querySelectorAll('.tc')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect());
  const slack = cards.length ? Math.round(Math.max(...[...document.querySelectorAll('.cell')].filter((e) => e.offsetParent).map((c, i) => c.getBoundingClientRect().height - (cards[i]?.height ?? 0)))) : 0;
  return { gap: Math.round(innerHeight - bottom), over, dOver: Math.round(dOver), clip, slack, cw: cards[0] ? Math.round(cards[0].width) : 0 };
});
for (const [id, [nav, body]] of FRAMES) for (const W of [1440, 1024, 1920]) {
  if (ONLY && !ONLY.test(id)) continue;
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page53(W, nav, body));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300);
  const m = await measure(p);
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`${id} @${W}×${H}: vide en bas ${m.gap} px · ${m.over > 1 ? 'DÉBORDE ' + m.over : 'sans scroll'}${m.dOver ? ' · FENÊTRE HORS ' + m.dOver : ''} · carte ${m.cw} px, jeu vertical ${m.slack} px${m.clip.length ? ' · coupé : ' + m.clip.join(', ') : ''}`);
}
// Palmarès : la fenêtre par-dessus la VRAIE capture du Lobby (vue 4, dos de Kaito avec « Palmarès »).
if (!ONLY || ONLY.test('trophees-5-palmares')) for (const W of [1440, 1024, 1920]) {
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const suf = W === 1440 ? '' : '-' + W;
  const f = `${OUT}trophees-5-palmares${suf}`;
  const html = page53(W, NONE, PAL(`52-trophees-4-dos-carte${suf}.png`)).replace('<div class="app">', '<div class="app" style="display:none"></div><div class="solo">').replace('</main></div>', '</main></div>');
  writeFileSync(f + '.html', `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800&display=swap" rel="stylesheet"><style>${css(W)}${css26}</style></head><body>${PAL(`52-trophees-4-dos-carte${suf}.png`)}</body></html>`);
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForTimeout(800);
  const m = await measure(p);
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`trophees-5-palmares @${W}×${H}: ${m.dOver ? 'FENÊTRE HORS ' + m.dOver : 'fenêtre dans l’écran'} · carte ${m.cw} px, jeu vertical ${m.slack} px${m.clip.length ? ' · coupé : ' + m.clip.join(', ') : ''}`);
}
await b.close(); console.log(rep.join('\n'));
