// v2/50 · Lot 24 : cadres MVP / Grinder / Addicted. Comment ils se calculent, et la course de la semaine sur chaque carte,
// même sans cadre (WeeklyAwards.race, src/lib/weeklyAwardsCore.ts). Rien à ajouter côté Back.
// node 50-awards-course.mjs [regex] → v2/50-<vue>[-<largeur>].png/.html + mesures
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/50-';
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
// ---------------------------------------------------------------- Lot 24 : course de la semaine
const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const AW = { mvp: { l: 'MVP', fg: '#F3DCA4', bg: '#2a1a08', bd: '#E4C285' }, grinder: { l: 'Grinder', fg: '#BAE6FD', bg: '#071a33', bd: '#7DD3FC' }, addicted: { l: 'Addicted', fg: '#A7F3D0', bg: '#062419', bd: '#6EE7B7' } };
const bdg = (k) => `<span class="bdg" style="color:${AW[k].fg};background:${AW[k].bg};border-color:${AW[k].bd}aa">${AW[k].l}</span>`;
const LOAD = (c) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c}_0.jpg`;
const HD = '../cadres-v3/hd/';
const pips = (n, of, c) => `<span class="pips">${Array.from({ length: of }, (_, i) => `<i style="${i < n ? `background:${c};border-color:${c}` : ''}"></i>`).join('')}</span>`;

// Semaine du lun. 30/11 au dim. 06/12, on est vendredi 04/12. Les cadres portés = semaine du 23/11 (dernière semaine finie).
// race: [valeur, parties, rang (0 = hors course), statut, ton]
const P = [
  { id: 'kaito', name: 'Kaito', role: 'Top', champ: 'Renekton', me: true, frame: null, badges: [['grinder', 1]],
    mvp: [61.2, 2, 0, 'encore 1 partie d’équipe', 'need'], grinder: [41, 9, 2, 'à 45 LP de Rook', ''], addicted: [22, 11, 2, 'à 9 parties de Rook', ''] },
  { id: 'rook', name: 'Rook', role: 'Jungle', champ: 'Viego', frame: 'grinder-addicted', badges: [['grinder', 3], ['addicted', 2]],
    mvp: [49.7, 5, 3, 'à 8,7 pts de Nyra', ''], grinder: [86, 14, 1, 'en tête · 45 LP d’avance', 'lead'], addicted: [31, 19, 1, 'en tête · 9 d’avance', 'lead'] },
  { id: 'nyra', name: 'Nyra', role: 'Mid', champ: 'Syndra', frame: null, badges: [],
    mvp: [58.4, 5, 1, 'en tête · 4,3 pts d’avance', 'lead'], grinder: [null, 0, 0, 'pas encore de Solo/Duo', 'need'], addicted: [4, 4, 0, 'encore 1 partie', 'need'] },
  { id: 'vexa', name: 'Vexa', role: 'ADC', champ: 'Jinx', frame: 'mvp', streak: 2, badges: [['mvp', 2]],
    mvp: [54.1, 4, 2, 'à 4,3 pts de Nyra', ''], grinder: [12, 6, 3, 'à 74 LP de Rook', ''], addicted: [10, 6, 4, 'à 21 parties de Rook', ''] },
  { id: 'lumi', name: 'Lumi', role: 'Support', champ: 'Lulu', frame: null, badges: [['addicted', 1]],
    mvp: [47.0, 3, 4, 'à 11,4 pts de Nyra', ''], grinder: [-18, 7, 0, 'encore 19 LP pour entrer', 'need'], addicted: [17, 7, 3, 'à 14 parties de Rook', ''] },
];
// Lundi 00:40 : la semaine vient de commencer.
const MON = { kaito: { mvp: [null, 0, 0, 'encore 3 parties d’équipe', 'need'], grinder: [null, 0, 0, 'pas encore de Solo/Duo', 'need'], addicted: [1, 1, 0, 'encore 4 parties', 'need'] },
  rook: { mvp: [null, 0, 0, 'encore 3 parties d’équipe', 'need'], grinder: [null, 0, 0, 'pas encore de Solo/Duo', 'need'], addicted: [null, 0, 0, 'encore 5 parties', 'need'] },
  nyra: { mvp: [null, 0, 0, 'encore 3 parties d’équipe', 'need'], grinder: [null, 0, 0, 'pas encore de Solo/Duo', 'need'], addicted: [null, 0, 0, 'encore 5 parties', 'need'] },
  vexa: { mvp: [null, 0, 0, 'encore 3 parties d’équipe', 'need'], grinder: [14, 1, 1, 'personne d’autre en course', 'lead'], addicted: [1, 1, 0, 'encore 4 parties', 'need'] },
  lumi: { mvp: [null, 0, 0, 'encore 3 parties d’équipe', 'need'], grinder: [null, 0, 0, 'pas encore de Solo/Duo', 'need'], addicted: [null, 0, 0, 'encore 5 parties', 'need'] } };

const ord = (r) => (r === 1 ? 'en tête' : `${r}ᵉ`);
const fmtV = (k, v) => (v == null ? '—' : k === 'mvp' ? `${nf(v)} pts` : k === 'grinder' ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)} LP` : `${v} parties`);
const fmtG = (k, v, g) => (v == null && !g ? '' : k === 'mvp' ? `${g} partie${g > 1 ? 's' : ''} d’équipe` : k === 'grinder' ? `${g} Solo/Duo` : `dont ${g} classée${g > 1 ? 's' : ''}`);
const MIN = { mvp: 3, addicted: 5 };
const raceRow = (k, [v, g, r, st, tone], hover) => {
  const cnt = k === 'addicted' ? (v ?? 0) : g;
  return `<div class="rr${hover ? ' hov' : ''}" data-k="${k}"><div class="l1">${bdg(k)}<span class="rk ${r ? (r === 1 ? 'lead' : '') : 'out'}">${r ? ord(r) : v == null ? '' : 'hors course'}</span></div>
<div class="l2"><b class="v${v == null ? ' nil' : ''}">${fmtV(k, v)}</b><span class="g">${fmtG(k, v, g)}</span></div>
<div class="l3">${MIN[k] ? pips(Math.min(cnt, MIN[k]), MIN[k], tone === 'need' ? T.grave : AW[k].bd) : ''}<span class="${tone}">${st}</span></div></div>`;
};

const cardFront = (p) => `<div class="slot" data-frame="${p.frame || ''}"><div class="pcard"><img class="art" src="${LOAD(p.champ)}"><div class="shade"></div><span class="role">${p.role}</span><span class="name">${p.name}</span>
${p.frame ? '' : '<img class="lis" src="../cadres-v3/defaut/ancien.svg">'}
<div class="badges">${p.badges.map(([k, n]) => `<span class="bdg" style="color:${AW[k].fg};background:${AW[k].bg};border-color:${AW[k].bd}aa">${AW[k].l}${n > 1 ? ' ×' + n : ''}</span>`).join('')}</div></div>
${p.frame ? `<canvas class="aw" data-src="${HD}${p.frame}.webp"></canvas>` : ''}${p.me ? '<span class="me">toi</span>' : ''}</div>`;

const FORME = { kaito: [['Renekton', 'Gnar'], 'VVDVD', '3,1'], rook: [['Viego', 'Lee Sin'], 'VVVDV', '4,2'], nyra: [['Syndra', 'Ahri'], 'DVVDV', '3,8'], vexa: [['Jinx', 'Kai’Sa'], 'VDVVD', '4,6'], lumi: [['Lulu', 'Nautilus'], 'VDDVV', '3,4'] };
const FULL = { kaito: [48, [['Renekton', 14, 8], ['Gnar', 9, 5]], '5,8 / 4,0 / 6,6'], rook: [51, [['Viego', 18, 11], ['LeeSin', 12, 7]], '7,1 / 3,2 / 6,3'], nyra: [46, [['Syndra', 15, 9], ['Ahri', 11, 6]], '6,4 / 3,6 / 7,3'], vexa: [50, [['Jinx', 20, 12], ['Kaisa', 13, 7]], '8,2 / 3,4 / 7,5'], lumi: [49, [['Lulu', 16, 9], ['Nautilus', 13, 7]], '1,2 / 4,3 / 13,5'] };
const CN = { LeeSin: 'Lee Sin', Kaisa: 'Kai’Sa' };
const formeFull = (id) => { const [n, ch, kda3] = FULL[id], [, res, kda] = FORME[id]; return `<div class="fbf"><div class="ph2"><span>Forme</span><span class="fr-note">${n} parties d’équipe</span></div>${ch.map(([c, g, w]) => `<div class="chr"><img src="${LOAD(c)}"><span><b>${CN[c] || c}</b><span class="note">${g} parties · ${Math.round((w / g) * 100)} %</span></span></div>`).join('')}<div class="fl"><span class="vd">${[...res].map((r) => `<i class="${r === 'V' ? 'v' : 'd'}">${r}</i>`).join('')}</span></div><div class="kd"><b>KDA ${kda}</b><span class="note">${kda3}</span></div></div>`; };
const forme = (id) => { const [ch, res, kda] = FORME[id]; return `<div class="fbc"><div class="ph2"><span>Forme</span><span class="fr-note">parties d’équipe</span></div><div class="forme"><span class="fc">${ch.join(' · ')}</span><span class="fl"><span class="vd">${[...res].map((r) => `<i class="${r === 'V' ? 'v' : 'd'}">${r}</i>`).join('')}</span><span class="kda">KDA ${kda}</span></span></div></div>` + formeFull(id); };
const plate = (p, race, hov) => `<div class="plate">${forme(p.id)}<div class="wb"><div class="ph2 wk2"><span>Cette semaine</span>${p.frame ? `<span class="fr-note w">cadre : sem. du 23/11</span>` : ''}</div>${['mvp', 'grinder', 'addicted'].map((k) => raceRow(k, race[k], hov === k)).join('')}</div></div>`;

const HEAD = (mon, fm = false) => `<div class="ph"><h1>Espace d’équipe</h1><span class="sub">SLAY · 5 titulaires</span><span class="r"><span class="btn q">Apparence des cartes</span><span class="btn">Inviter un joueur</span></span></div>
${tabs(['Roster', 'Stats collectives', 'Disponibilités'], 0).replace('</nav>', `<span class="r ftw"><span class="note">Sous les cartes</span>${seg(['Forme', 'Cette semaine'], fm ? 0 : 1)}</span></nav>`)}
<div class="band race"><div><span class="l">Course de la semaine</span><div class="mid">${mon ? 'lun. 30/11 · 00:40' : 'lun. 30/11 → dim. 06/12'}</div><span class="s">${mon ? 'résultat lundi 07/12 00:00' : 'résultat lundi 00:00 · dans 2 j 9 h'}</span><span class="s worn">Cadres portés : semaine du 23/11</span></div>
${['mvp', 'grinder', 'addicted'].map((k) => {
    const lead = mon ? (k === 'grinder' ? ['Vexa', '+14 LP'] : null) : { mvp: ['Nyra', '58,4 pts'], grinder: ['Rook', '+86 LP'], addicted: ['Rook', '31 parties'] }[k];
    const rule = { mvp: 'moyenne des parties d’équipe · 3 min.', grinder: 'LP Solo/Duo depuis lundi · +1 LP min.', addicted: 'parties jouées, toutes files · 5 min.' }[k];
    return `<div class="rh"><span class="l">${bdg(k)}<span class="note">${lead ? 'en tête' : ''}</span><span class="qm" title="Comment ça se calcule">?</span></span><div class="mid">${lead ? `${lead[0]} <small>${lead[1]}</small>` : '<small>personne en course</small>'}</div><span class="s">${rule}</span></div>`;
  }).join('')}</div>`;

const LOBBY = (race, hov) => `<div class="lob">${P.map((p) => `<div class="pc${p.me ? ' mine' : ''}">${cardFront(p)}${plate(p, race(p), hov && hov[0] === p.id ? hov[1] : null)}</div>`).join('')}</div>`;

// infobulle au survol de ta ligne MVP (hors course)
const TIP = `<div class="tip" data-anchor="kaito:mvp"><div class="th">${bdg('mvp')}<b>61,2 pts</b><span class="note">sur 2 parties d’équipe</span></div>
<p><b class="ko">Hors course :</b> il te faut 3 parties d’équipe cette semaine. <b>Encore 1</b> avant dimanche soir.</p>
<p class="note">Partie d’équipe : Solo/Duo ou Flex avec au moins 3 joueurs du roster de ton côté.</p>
<p>Avec ce score, tu passerais <b>en tête</b> (Nyra : 58,4 pts).</p>
<p class="note">Ton score : la moyenne de tes parties d’équipe. Chaque partie vaut de 0 à 100 : 6 stats comparées au lobby, pesées selon ton rôle, +10 en victoire.</p>
<span class="link">Comment ça se calcule ›</span></div>`;

// ---------------------------------------------------------------- panneau « ? »
const RW = { TOP: { kda: 20, kp: 10, damage: 25, gold: 15, cs: 20, vision: 10 }, JUNGLE: { kda: 20, kp: 25, damage: 15, gold: 10, cs: 15, vision: 15 }, MID: { kda: 20, kp: 15, damage: 25, gold: 15, cs: 15, vision: 10 }, ADC: { kda: 20, kp: 10, damage: 30, gold: 15, cs: 20, vision: 5 }, SUPPORT: { kda: 20, kp: 30, damage: 10, gold: 5, cs: 0, vision: 35 } };
const ML = { kda: 'KDA', kp: 'KP', damage: 'Part des dégâts', gold: 'Gold/min', cs: 'CS/min', vision: 'Vision/min' };
const RL = { TOP: 'Top', JUNGLE: 'Jungle', MID: 'Mid', ADC: 'ADC', SUPPORT: 'Support' };
const wt = `<table class="t wt"><thead><tr><th>Stat</th>${Object.keys(RW).map((r) => `<th class="${r === 'TOP' ? 'meh' : ''}">${RL[r]}</th>`).join('')}</tr></thead><tbody>${Object.keys(ML).map((m) => `<tr><td>${ML[m]}</td>${Object.keys(RW).map((r) => { const v = RW[r][m]; return `<td class="${r === 'TOP' ? 'meh' : ''}" style="background:${T.gold}${Math.round(v * 2.2).toString(16).padStart(2, '0')}">${v ? v + ' %' : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;

const WON = { mvp: { vexa: 2, nyra: 1 }, grinder: { rook: 3, kaito: 1 }, addicted: { rook: 2, lumi: 1 } };
const sbar = (k, v, tone) => {
  const c = tone === 'need' ? T.grave : AW[k].bd;
  if (k === 'mvp') return `<div class="rb"><span class="f" style="left:0;width:${v ?? 0}%;background:${c}"></span><span class="tk" style="left:45%"></span></div>`;
  if (k === 'grinder') { const lo = -30, hi = 100, z = (-lo / (hi - lo)) * 100, x = (((v ?? 0) - lo) / (hi - lo)) * 100; return `<div class="rb"><span class="f" style="left:${Math.min(z, x)}%;width:${Math.abs(x - z)}%;background:${c}"></span><span class="tk" style="left:${z}%"></span></div>`; }
  return `<div class="rb"><span class="f" style="left:0;width:${((v ?? 0) / 35) * 100}%;background:${c}"></span><span class="tk" style="left:${(5 / 35) * 100}%"></span></div>`;
};
const LEG = { mvp: 'barre : score sur 100, trait à 45 (moyenne)', grinder: 'barre : LP, trait à 0', addicted: 'barre : parties, trait à 5 (minimum)' };
const standings = (k) => {
  const rows = P.map((p) => ({ p, r: p[k] })).sort((a, b) => (a.r[2] || 9) - (b.r[2] || 9));
  return `<div class="dlw tall">${rows.map(({ p, r: [v, g, r, st, tone] }) => `<div class="row${p.me ? ' meRow' : ''}"><div class="rl"><span class="sr">${r || '—'}</span><b class="sn">${p.name}${p.me ? ' <small>(toi)</small>' : ''}</b><span class="sv"><b>${fmtV(k, v)}</b><span class="note">${fmtG(k, v, g)}</span></span><span class="st ${tone}">${st.replace('en tête · ', '')}</span><span class="won">${WON[k][p.id] ? bdg(k).replace('</span>', ' ×' + WON[k][p.id] + '</span>') : '<span class="note">—</span>'}</span></div>${sbar(k, v, tone)}</div>`).join('')}</div>`;
};

const RULES = {
  mvp: ['Le meilleur des parties d’équipe', [
    'Chaque <b>partie d’équipe</b> te donne un score sur 100 : Solo/Duo ou Flex, avec au moins 3 joueurs du roster de ton côté.',
    '<b>6 stats</b> comparées aux 9 autres joueurs du lobby : KDA, KP, part des dégâts, gold/min, CS/min, vision/min. Chacune compte selon ton rôle (tableau).',
    'Une <b>victoire</b> ajoute 10 pts. Un joueur dans la moyenne de son rôle fait 45, ou 55 s’il gagne.',
    'Ton score de la semaine : la <b>moyenne</b> de tes parties d’équipe, <b>3 minimum</b>. Égalité : celui qui en a joué le plus.',
    '<span class="note">Ne comptent pas : normal draft, ARAM, remakes.</span>']],
  grinder: ['Le plus de LP gagnés en Solo/Duo', [
    'Les <b>LP gagnés en Solo/Duo</b> depuis lundi 00:00. Les pertes comptent aussi.',
    'Ascend lit ton rang au lancement puis toutes les quelques heures. Une division vaut 100 LP, un palier 400 ; dès Master, seuls les LP comptent.',
    'Départ : ta dernière lecture d’avant lundi, si elle a moins de 7 jours ; sinon ta première de la semaine.',
    '<b>+1 LP minimum</b> pour gagner. Égalité : celui qui a joué le plus de parties.',
    '<span class="note">Nouveau split : le compteur repart de ta première lecture après le reset.</span>']],
  addicted: ['Le plus de parties jouées', [
    'Toutes tes <b>parties de la semaine</b>, toutes files : Solo/Duo, Flex, normales, ARAM, Arena…',
    'Les <b>remakes</b> (moins de 5 minutes) ne comptent pas.',
    '<b>5 parties minimum</b> pour gagner.',
    'Égalité : celui qui a le plus de parties classées (Solo/Duo et Flex).']],
};
const EX = {
  mvp: `<div class="sec">Ce qui compte pour chaque rôle <span class="note">· ton rôle : Top</span></div>${wt}`,
  grinder: `<div class="sec">Exemple</div><div class="exm"><div><span class="note">Départ (dim. 22:10)</span><b>Émeraude II · 34 LP</b></div><span class="ar">→</span><div><span class="note">Maintenant</span><b>Émeraude I · 20 LP</b></div><span class="ar">=</span><div><span class="note">Ta semaine</span><b class="gb">+86 LP</b></div></div><p class="note" style="margin-top:6px">66 LP pour finir Émeraude II, puis 20 LP en Émeraude I.</p>`,
  addicted: `<div class="sec">Exemple : Rook cette semaine</div><div class="exm"><div><span class="note">Solo/Duo et Flex</span><b>19</b></div><span class="ar">+</span><div><span class="note">normales, ARAM, Arena</span><b>12</b></div><span class="ar">=</span><div><span class="note">Addicted</span><b class="ab">31 parties</b></div></div><p class="note" style="margin-top:6px">2 remakes cette semaine : pas comptés.</p><div class="files"><span class="note">Comptent</span>${['Solo/Duo', 'Flex', 'Normal draft', 'Normal blind', 'ARAM', 'Arena', 'Swiftplay'].map((q) => chip(q, true)).join('')}<span class="note" style="margin-left:8px">Pas comptés</span>${chip('remakes', false)}</div>`,
};
const DRAWER = (k) => `<div class="scrim"></div><aside class="drawer aw-dr k-${k}"><div class="dh"><h2>Comment se gagnent les cadres</h2><span class="x">✕</span></div>
<p class="note">Chaque lundi 00:00, le premier de chaque course gagne son cadre pour la semaine. Tu peux en porter plusieurs.</p>
${seg(['MVP', 'Grinder', 'Addicted'], ['mvp', 'grinder', 'addicted'].indexOf(k))}
<div class="rule"><h4>${bdg(k)} ${RULES[k][0]}</h4>${RULES[k][1].map((l) => `<p>${l}</p>`).join('')}</div>
${EX[k]}
<div class="sec">Classement du 30/11 au 06/12 <span class="note leg">· ${LEG[k]}</span></div>
<div class="sh"><span class="sr">Rang</span><span class="sn">Joueur</span><span class="sv">Cette semaine</span><span class="st">Où il en est</span><span class="won">Déjà gagné</span></div>${standings(k)}</aside>`;

const css24 = `
.ph h1+.sub{margin-left:0}
.bdg{display:inline-block;border:1px solid;border-radius:3px;padding:1px 6px;font:700 10.5px/1.3 ui-monospace,Consolas,monospace;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
.band.race{grid-template-columns:1.15fr 1fr 1fr 1fr}.band.race .worn{color:${T.goldB}}.band.race>div{padding:7px 14px;display:flex;flex-direction:column;gap:2px;min-width:0}.band.race .l{display:flex;align-items:center;gap:8px;white-space:nowrap}.band.race .mid{font-size:19px;white-space:nowrap}.band.race .mid small{font:500 13px "Sofia Sans";color:${T.low}}
.qm{margin-left:auto;width:18px;height:18px;border-radius:50%;border:1px solid ${T.gold}aa;color:${T.goldB};font:700 11px/16px "Sofia Sans";text-align:center;flex:none}.qm.on{background:${T.gold};color:#1a1006}
.lob{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}
.pc{display:flex;flex-direction:column;align-items:center;min-height:0;min-width:0}
.slot{position:relative;width:var(--cw);height:calc(var(--cw) * 1.75);margin-top:calc(var(--cw) * 1.75 * .12);flex:none}
.pcard{position:absolute;inset:0;border-radius:8px;overflow:hidden;background:#120b19;container-type:inline-size;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 15%}
.shade{position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(18,11,25,.85))}
.role{position:absolute;top:9cqw;left:0;right:0;text-align:center;font:800 9cqw "Big Shoulders Display";color:#E4C285;letter-spacing:.1em;text-transform:uppercase;-webkit-text-stroke:.06em #14091d;paint-order:stroke fill}
.name{position:absolute;right:7cqw;bottom:8cqw;writing-mode:vertical-rl;font:800 15cqw/0.86 "Big Shoulders Display";text-transform:uppercase;color:#F3DCA4;-webkit-text-stroke:.09em #14091d;paint-order:stroke fill}
.lis{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.badges{position:absolute;left:8cqw;bottom:16cqw;display:flex;flex-direction:column;align-items:flex-start;gap:1.5cqw}.badges .bdg{font-size:max(9px,4.4cqw);padding:.6cqw 2cqw}
.aw{position:absolute;pointer-events:none;filter:drop-shadow(0 4px 10px rgba(0,0,0,.55))}
.me{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:11px;color:${T.goldB};border:1px solid ${T.gold}88;border-radius:10px;padding:0 8px;background:${T.ground};z-index:3}
.plate{margin-top:calc(var(--cw) * .175 + 6px);flex:1 1 auto;min-height:0;width:100%;max-width:calc(var(--cw) + 36px);background:${T.panel};border:1px solid ${T.bronze}77;border-radius:8px;padding:6px 10px 4px;display:flex;flex-direction:column}
.pc.mine .plate{border-color:${T.gold}aa}
.wb{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}.fbf{display:none}.ftw{display:none!important}.chr{display:flex;gap:7px;align-items:center}.chr img{width:30px;height:30px;object-fit:cover;object-position:50% 18%;border-radius:5px;border:1px solid ${T.bronze};flex:none}.chr>span{display:flex;flex-direction:column;line-height:1.2;min-width:0}.chr b{color:${T.hi};font-size:12.5px}.kd{display:flex;flex-direction:column;line-height:1.25}.kd b{color:${T.hi};font-size:13px}.forme{display:flex;flex-direction:column;gap:3px;padding:4px 0 6px}.fc{font-size:12.5px;color:${T.hi};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.fl{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.vd{display:inline-flex;gap:3px}.vd i{font:700 10px/14px "Sofia Sans";font-style:normal;width:15px;height:15px;text-align:center;border-radius:3px;border:1px solid}.vd .v{color:${T.win};border-color:${T.win}99}.vd .d{color:${T.red};border-color:${T.red}99}.kda{margin-left:auto;font-size:11.5px;color:${T.low};white-space:nowrap}.ph2{display:flex;align-items:baseline;gap:6px;font:800 11.5px "Big Shoulders Display";letter-spacing:.08em;text-transform:uppercase;color:${T.hi};padding-bottom:3px;border-bottom:1px solid ${T.line}}.fr-note{margin-left:auto;font:400 10.5px "Sofia Sans";letter-spacing:0;text-transform:none;color:${T.low}}
.rr{flex:1 1 0;max-height:78px;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:2px;border-bottom:1px solid ${T.line};padding:2px 4px;margin:0 -4px;border-radius:4px}.rr:last-child{border-bottom:0}
.rr.hov{background:${T.gold}1C;box-shadow:inset 0 0 0 1px ${T.gold}88}
.l1,.l2,.l3{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
.rk{margin-left:auto;font-size:12px;font-weight:600;color:${T.text}}.rk.lead{color:${T.goldB}}.rk.out{color:${T.grave};font-weight:500}
.l2 .v{font:800 17px/1 "Big Shoulders Display";color:${T.hi}}.l2 .v.nil{color:${T.low}}.l2 .g{font-size:11.5px;color:${T.low};overflow:hidden;text-overflow:ellipsis}
.l3{font-size:11.5px;color:${T.low}}.l3>span:last-child{overflow:hidden;text-overflow:ellipsis}.l3 .need{color:${T.grave}}.l3 .lead{color:${T.goldB}}
.pips{display:inline-flex;gap:2px;flex:none}.pips i{width:6px;height:6px;border-radius:50%;border:1px solid ${T.low};display:block}
.tip{position:fixed;z-index:50;width:300px;background:#1d150c;border:1px solid ${T.bronze};border-radius:8px;padding:10px 12px;box-shadow:0 14px 34px #000c;display:flex;flex-direction:column;gap:6px;font-size:12.5px}.tip .th{display:flex;align-items:center;gap:8px}.tip .th b{font:800 18px "Big Shoulders Display";color:${T.hi}}.tip p{line-height:1.35}.tip p b{color:${T.hi}}.tip .ko{color:${T.grave}}
.tip:before{content:"";position:absolute;left:-7px;top:var(--ay,30px);width:12px;height:12px;background:#1d150c;border-left:1px solid ${T.bronze};border-bottom:1px solid ${T.bronze};transform:rotate(45deg)}
.aw-dr{width:600px}.aw-dr .dh{display:flex;align-items:center}.aw-dr .x{margin-left:auto;color:${T.low}}
.rule{border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel};padding:10px 12px;display:flex;flex-direction:column;gap:5px}.rule h4{display:flex;align-items:center;gap:8px;font:800 14px "Big Shoulders Display";letter-spacing:.04em;text-transform:uppercase;color:${T.hi}}.rule p{line-height:1.35}.rule b{color:${T.hi}}
.wt th,.wt td{text-align:center}.wt th:first-child,.wt td:first-child{text-align:left}.wt td{height:25px;color:${T.hi}}.wt .meh{box-shadow:inset 1px 0 0 ${T.gold}, inset -1px 0 0 ${T.gold}}.wt th.meh{color:${T.goldB}}
.files{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:8px}.exm{display:flex;align-items:stretch;gap:10px}.exm>div{flex:1;border:1px solid ${T.line};border-radius:6px;padding:7px 10px;display:flex;flex-direction:column;gap:2px}.exm b{color:${T.hi};font-size:14px}.exm .ar{align-self:center;color:${T.low};font-size:18px}.exm .gb{color:${AW.grinder.fg}}.exm .ab{color:${AW.addicted.fg}}
.aw-dr .dlw{flex:1 1 auto;min-height:0}.aw-dr .dlw.tall>.row{max-height:72px;flex-direction:column;align-items:stretch;justify-content:center;gap:5px}.rl{display:flex;gap:10px;align-items:center}.rb{position:relative;height:6px;border-radius:3px;background:${T.line}88;margin-left:68px}.rb .f{position:absolute;top:0;bottom:0;border-radius:3px;opacity:.85}.rb .tk{position:absolute;top:-3px;bottom:-3px;border-left:1.5px solid ${T.hi}aa}.st{flex:1 1 auto;min-width:120px;text-align:right;line-height:1.2}.won{width:84px;flex:none;text-align:right}.sh{display:flex;gap:10px;font-size:11.5px;color:${T.low};font-weight:600;border-bottom:1px solid ${T.bronze}88;padding-bottom:4px;margin-bottom:-12px}.sh .st{color:${T.low}}.aw-dr .row{gap:10px}.sr{width:58px;flex:none;color:${T.low}}.sn{width:100px;flex:none}.sn small{color:${T.low};font-weight:400}.sv{width:128px;flex:none;display:flex;flex-direction:column;line-height:1.2}.sv .note{font-size:11.5px}.sg{width:130px;flex:none}.st{margin-left:auto;font-size:12px;color:${T.low}}.st.need{color:${T.grave}}.st.lead{color:${T.goldB}}.meRow{background:${T.gold}12}
@media (max-width:1200px){.rr{gap:1px;padding:1px 4px}.fbc{display:none}.ftw{display:inline-flex!important}body.fm .wb{display:none}body.fm .fbf{display:flex;flex:1 1 auto;flex-direction:column;justify-content:space-around;gap:6px}.lob{gap:10px}.l2{flex-wrap:wrap;row-gap:0}.l2 .g{flex-basis:100%}.l3{white-space:normal;align-items:flex-start;line-height:1.2}.l3 .pips{margin-top:3px}.band.race{grid-template-columns:1fr 1fr 1fr 1fr}.band.race>div{padding:6px 10px}.band.race .mid{font-size:16px}.plate{padding:5px 7px 3px}.l2 .v{font-size:15px}.l2 .g,.l3{font-size:10.5px}.rk{font-size:11px}.sr{width:40px!important}.sn{width:78px!important}.sv{width:108px!important}.st{min-width:96px!important}.won{width:74px!important}.won .bdg{font-size:9.5px;padding:1px 4px}.rb{margin-left:50px!important}.aw-dr .rl{gap:8px}.k-mvp .rb{display:none}.k-mvp .leg{display:none}.aw-dr{width:500px;gap:7px;padding:12px 18px}.aw-dr .rule{padding:7px 10px;gap:2px}.aw-dr .rule p{font-size:12.5px;line-height:1.3}.wt td{height:18px;font-size:12px}.wt th{font-size:11px}.wt th{padding:2px 8px}.aw-dr .dlw.tall>.row{gap:3px}.l2 .g,.l3>span:last-child{overflow:visible}.sg{display:none}.sn{width:90px}.tip{width:270px}}
@media (min-width:1600px){.aw-dr{width:660px;font-size:14px}.aw-dr .rule p{font-size:14.5px}.aw-dr .dlw.tall>.row{max-height:96px;gap:9px}.rb{height:9px}.wt td{height:30px}.exm b{font-size:16px}.exm>div{padding:10px 12px}.plate{padding:8px 12px 6px}.l2 .v{font-size:19px}.rr{max-height:84px}}`;

const SIZE = `<script>
(function () {
  const lob = document.querySelector('.lob'); if (!lob) { document.body.dataset.aw = 1; return; }
  const colW = lob.querySelector('.pc').getBoundingClientRect().width, H = lob.getBoundingClientRect().height;
  const plateMin = innerWidth < 1200 ? 214 : innerWidth >= 1600 ? 330 : 252;
  const cw = Math.floor(Math.min(colW - 8, (H - plateMin - 6) / (1.75 * 1.22)));
  lob.style.setProperty('--cw', cw + 'px');
  const FRAME_T = .7, DPR = 2; let pending = 0;
  function openingOf(img, BW, BH) {
    const w = 120, h = 210, c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, open = (i, j) => d[(j * w + i) * 4 + 3] < 60;
    const cx = w >> 1, cy = (h * .48) | 0; let l = cx, r = cx, t = cy, bt = cy;
    while (l > 0 && open(l - 1, cy)) l--; while (r < w - 1 && open(r + 1, cy)) r++;
    while (t > 0 && open(cx, t - 1)) t--; while (bt < h - 1 && open(cx, bt + 1)) bt++;
    for (const i of [l + ((r - l) * .2) | 0, l + ((r - l) * .8) | 0]) { let tt = cy, bb = cy; while (tt > 0 && open(i, tt - 1)) tt--; while (bb < h - 1 && open(i, bb + 1)) bb++; t = Math.max(t, tt); bt = Math.min(bt, bb); }
    for (const j of [t + ((bt - t) * .15) | 0, t + ((bt - t) * .85) | 0]) { let ll = cx, rr = cx; while (ll > 0 && open(ll - 1, j)) ll--; while (rr < w - 1 && open(rr + 1, j)) rr++; l = Math.max(l, ll); r = Math.min(r, rr); }
    return { x: l / w * BW, y: t / h * BH, w: (r - l + 1) / w * BW, h: (bt - t + 1) / h * BH };
  }
  function drawFrame9(x, img, O, CW, CH, BW, BH, FP) {
    const sx = img.naturalWidth / BW, sy = img.naturalHeight / BH, ox = (BW - CW) / 2, oy = (BH - CH) / 2, ins = 3;
    const src = { l: O.x, t: O.y, r: BW - (O.x + O.w), b: BH - (O.y + O.h) }, room = { l: ox + ins, t: oy + ins + FP, r: ox + ins, b: oy + ins };
    const dst = {}; for (const k of ['l', 't', 'r', 'b']) dst[k] = Math.min(src[k] * FRAME_T, room[k]);
    const X = [0, src.l, src.l + O.w, BW], Y = [0, src.t, src.t + O.h, BH];
    const dX = [ox + ins - dst.l, ox + ins, ox + CW - ins, ox + CW - ins + dst.r], dY = [oy + ins - dst.t, oy + ins, oy + CH - ins, oy + CH - ins + dst.b];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { if (i === 1 && j === 1) continue; const w = X[i + 1] - X[i], h = Y[j + 1] - Y[j], dw = dX[i + 1] - dX[i], dh = dY[j + 1] - dY[j]; if (w > 0 && h > 0 && dw > 0 && dh > 0) x.drawImage(img, X[i] * sx, Y[j] * sy, w * sx, h * sy, dX[i], dY[j], dw + .5, dh + .5); }
  }
  for (const c of document.querySelectorAll('canvas.aw')) {
    const CW = cw, CH = cw * 1.75, BW = CW * 1.2, BH = CH * 1.2, FP = CH * 40 / 350;
    Object.assign(c.style, { left: -(BW - CW) / 2 + 'px', top: -((BH - CH) / 2 + FP) + 'px', width: BW + 'px', height: BH + FP + 'px' });
    c.width = BW * DPR; c.height = (BH + FP) * DPR; const x = c.getContext('2d'); x.scale(DPR, DPR); x.translate(0, FP);
    pending++; const img = new Image(); img.onload = () => { drawFrame9(x, img, openingOf(img, BW, BH), CW, CH, BW, BH, FP); if (--pending === 0) document.body.dataset.aw = 1; }; img.src = c.dataset.src;
  }
  if (!pending) document.body.dataset.aw = 1;
  // l'infobulle se place à droite de la ligne survolée, dans la fenêtre
  const tip = document.querySelector('.tip');
  if (tip) { const [id, k] = tip.dataset.anchor.split(':'); const rr = document.querySelectorAll('.pc')[['kaito','rook','nyra','vexa','lumi'].indexOf(id)].querySelector('.rr[data-k="' + k + '"]'); const b = rr.getBoundingClientRect();
    let top = b.top - 30; const h = tip.offsetHeight; if (top + h > innerHeight - 12) top = innerHeight - 12 - h; tip.style.left = (b.right + 12) + 'px'; tip.style.top = top + 'px'; tip.style.setProperty('--ay', (b.top + b.height / 2 - top - 6) + 'px'); }
})();
</script>`;

const page24 = (W, body) => page(W, 'Lobby d’équipe', body).replace('</style>', css24 + '</style>').replace('<script src="45-fit.js">', SIZE + '<script src="45-fit.js">');
const now = (p) => ({ mvp: p.mvp, grinder: p.grinder, addicted: p.addicted });
const FRAMES = [
  ['awards-1-cartes', HEAD(false) + LOBBY(now)],
  ['awards-2-survol', HEAD(false) + LOBBY(now, ['kaito', 'mvp']) + TIP],
  ['awards-3-aide-mvp', HEAD(false).replace('<span class="qm" title="Comment ça se calcule">?</span>', '<span class="qm on">?</span>') + LOBBY(now) + DRAWER('mvp')],
  ['awards-4-aide-grinder', HEAD(false) + LOBBY(now) + DRAWER('grinder')],
  ['awards-5-aide-addicted', HEAD(false) + LOBBY(now) + DRAWER('addicted')],
  ['awards-6-lundi', HEAD(true) + LOBBY((p) => MON[p.id])],
  ['awards-7-forme', HEAD(false, true) + LOBBY(now), { only: 1024, fm: true }],
];

const b = await chromium.launch({ channel: 'msedge', args: ['--allow-file-access-from-files'] });
const rep = [];
for (const [id, body, opt = {}] of FRAMES) for (const W of [1440, 1024, 1920]) {
  if (ONLY && !ONLY.test(id)) continue;
  if (opt.only && opt.only !== W) continue;
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page24(W, body).replace('<body class="', opt.fm ? '<body class="fm ' : '<body class="'));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1' && document.body.dataset.aw === '1', null, { timeout: 15000 }); await p.waitForTimeout(150);
  const m = await p.evaluate(() => {
    const main = document.querySelector('main'), els = [...main.querySelectorAll('.plate,.band')].filter((c) => c.offsetParent);
    const bottom = Math.max(...els.map((c) => c.getBoundingClientRect().bottom));
    const over = Math.max(0, main.scrollHeight - main.clientHeight, ...[...main.querySelectorAll('.plate,.drawer')].map((c) => c.scrollHeight - c.clientHeight));
    const wide = Math.max(0, ...[...document.querySelectorAll('.plate,.band,.drawer,.rr,.tip,.rl')].filter((c) => c.offsetParent).map((c) => c.scrollWidth - c.clientWidth));
    const dr = document.querySelector('.drawer'); let drGap = null; if (dr) { const last = [...dr.querySelectorAll('.dlw>.row')].at(-1); drGap = Math.round(dr.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom - 18); }
    const tip = document.querySelector('.tip'); let tipOut = 0; if (tip) { const r = tip.getBoundingClientRect(); tipOut = Math.max(0, r.right - innerWidth, r.bottom - innerHeight, -r.top); }
    const cw = getComputedStyle(document.querySelector('.lob')).getPropertyValue('--cw');
    const clip = [...document.querySelectorAll('.l2 .g,.l3>span:last-child,.st,.sn,.sv,.sg,.fc,.band.race .s,.band.race .mid,.tip p')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1).length;
    return { gap: Math.round(innerHeight - bottom), over, wide, drGap, tipOut, cw, clip };
  });
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`${id} @${W}×${H}: carte ${m.cw} · vide en bas ${m.gap} px · ${m.over > 1 ? 'DÉBORDE ' + m.over : 'sans scroll'}${m.wide > 1 ? ' · LARGEUR +' + m.wide : ''}${m.drGap != null ? ' · panneau vide ' + m.drGap : ''}${m.tipOut ? ' · INFOBULLE HORS ' + m.tipOut : ''}${m.clip ? ' · TEXTE COUPÉ ×' + m.clip : ''}`);
}
await b.close(); console.log(rep.join('\n'));
