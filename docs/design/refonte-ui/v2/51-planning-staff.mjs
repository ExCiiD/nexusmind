// v2/51 · Lot 25 : Planning, types et rôles du staff (DECISIONS 04/12 « Planning, types et rôles du staff »).
// Formulaire d'événement (Scrim, Coaching 1:1, Entretien 1:1), format d'heure, tags de staff, demandes d'événement, Mes dispos.
// node 51-planning-staff.mjs [regex] → v2/51-<vue>[-<largeur>].png/.html + mesures
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/51-';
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
// ---------------------------------------------------------------- Lot 25 : Planning, types et rôles du staff (DECISIONS 04/12)
const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const K = { scrim: ['Scrim', T.gold], team_review: ['Review d’équipe', T.blue], tournament: ['Officiel', T.red], warmup_draft: ['Warmup / draft', '#B79CF0'], coaching: ['Coaching 1:1', T.win], interview: ['Entretien 1:1', '#5FD0C4'], meeting: ['Réunion', T.side], soloq_block: ['Créneau SoloQ', T.low], flex: ['Flex', T.grave], rest: ['Repos', '#6d6252'], other: ['Autre', T.low] };
const MAIN = ['scrim', 'team_review', 'tournament', 'warmup_draft'], CHIPS = ['coaching', 'interview', 'meeting', 'soloq_block', 'flex', 'rest', 'other'];
const tm = (m, ap) => { const h = Math.floor(m / 60) % 24, mm = String(m % 60).padStart(2, '0'); if (!ap) return `${String(h).padStart(2, '0')}:${mm}`; const h12 = h % 12 || 12; return `${h12}:${mm} ${h < 12 ? 'AM' : 'PM'}`; };
const th = (h, ap) => (ap ? `${h % 12 || 12} ${h % 24 < 12 ? 'AM' : 'PM'}` : `${String(h % 24).padStart(2, '0')}:00`);
const TAG = { ref: ['Manager référent', T.goldB], head: ['Head coach', T.blue], asst: ['Assistant coach', T.win], analyst: ['Analyste', T.low] };
const stag = (k) => `<span class="stag" style="color:${TAG[k][1]};border-color:${TAG[k][1]}88">${TAG[k][0]}</span>`;
const av = (n, c = T.bronze) => `<span class="av" style="border-color:${c}">${n.slice(0, 2).toUpperCase()}</span>`;

// semaine du lun. 30/11, aujourd'hui ven. 04/12
const DAYS = [['Lun.', 30, '4/5'], ['Mar.', 1, '5/5'], ['Mer.', 2, '3/5'], ['Jeu.', 3, '5/5'], ['Ven.', 4, '4/5'], ['Sam.', 5, '2/5'], ['Dim.', 6, '1/5']];
const H0 = 14, H1 = 24;
const SHORT = { scrim: 'Scrim', team_review: 'Review', tournament: 'Officiel', warmup_draft: 'Draft', coaching: '1:1', interview: 'Entretien', meeting: 'Réunion', soloq_block: 'SoloQ', flex: 'Flex', rest: 'Repos', other: 'Autre' };
const EV = [
  [0, 19 * 60, 21 * 60, 'scrim', 'Scrim · BO3', 'vs KCB Academy'],
  [1, 18 * 60, 19 * 60, 'team_review', 'Review VOD', 'Scrim de lundi'],
  [1, 20 * 60, 23 * 60, 'scrim', 'Scrim · BO5', 'vs Vitality.Bee'],
  [1, 16 * 60 + 30, 17 * 60 + 30, 'coaching', 'Coaching 1:1', 'Kael · Kaito'],
  [2, 19 * 60 + 30, 21 * 60 + 30, 'warmup_draft', 'Warmup / draft', 'Pool mid'],
  [3, 19 * 60, 22 * 60, 'tournament', 'Officiel · Div 2', 'Journée 5'],
  [4, 18 * 60, 18 * 60 + 30, 'interview', 'Entretien 1:1', 'Mira · Lumi'],
  [4, 20 * 60, 22 * 60, 'scrim', 'Scrim · BO3', 'vs Solary.A'],
  [5, 15 * 60, 17 * 60, 'soloq_block', 'Créneau SoloQ', 'libre'],
  [6, 14 * 60, 24 * 60, 'rest', 'Repos', ''],
];
const evb = (d, s, e, k, t, sub, ap, cls = '') => `<div class="ev ${cls}${e - s <= 45 ? ' short' : ''}" style="top:${((s / 60 - H0) / (H1 - H0)) * 100}%;height:${((e - s) / 60 / (H1 - H0)) * 100}%;--c:${K[k][1]}" title="${t} · ${tm(s, ap)} – ${tm(e, ap)}${sub ? ' · ' + sub : ''}"><b data-s="${SHORT[k]}" data-i="●">${t}</b><span data-s="${tm(s, ap)}">${e - s <= 45 ? tm(s, ap) : tm(s, ap) + ' – ' + tm(e, ap)}</span>${sub ? `<span class="w2">${sub}</span>` : ''}</div>`;
const GRID = ({ ap = false, ghosts = [], extra = '' } = {}) => `<div class="pg"><div class="pgh"><span></span>${DAYS.map(([d, n, f], i) => `<span class="dh${i === 4 ? ' today' : ''}"><b>${d} ${n}</b><small>${f} dispo</small></span>`).join('')}</div>
<div class="pgb"><div class="hc">${Array.from({ length: H1 - H0 }, (_, i) => `<span>${th(H0 + i, ap)}</span>`).join('')}</div>${DAYS.map((_, i) => `<div class="dc${i === 4 ? ' today' : ''}">${EV.filter((x) => x[0] === i).map((x) => evb(x[0], x[1], x[2], x[3], x[4], x[5], ap, ghosts.some((g) => g[0] === i && g[1] < x[2] && g[2] > x[1]) ? 'lh' : '')).join('')}${ghosts.filter((g) => g[0] === i).map((g) => `<div class="ev ghost${g[6] ? ' sel' : ''}${EV.some((x) => x[0] === i && g[1] < x[2] && g[2] > x[1]) ? ' rh' : ''}" style="top:${((g[1] / 60 - H0) / (H1 - H0)) * 100}%;height:${((g[2] - g[1]) / 60 / (H1 - H0)) * 100}%;--c:${K[g[3]][1]}" title="${g[4]} · ${tm(g[1], ap)} – ${tm(g[2], ap)} · ${g[5]}"><b data-s="Demande" data-i="?">${g[4]}</b><span>${tm(g[1], ap)} – ${tm(g[2], ap)}</span><span class="w2">${g[5]}</span></div>`).join('')}</div>`).join('')}${extra}</div></div>`;

const MG = (on, extraR = '') => `<div class="ph"><h1>Management</h1><span class="sub">SLAY</span><span class="r">${extraR}</span></div>${tabs(['Vue d’ensemble', 'Planning', 'Bien-être', 'Tâches', 'Essais', 'Groupes'], on)}`;
const WEEKBAR = (right) => `<div class="bar"><span class="btn q s">‹</span><b class="wk2">30 nov. → 6 déc.</b><span class="btn q s">›</span><span class="btn q s">Aujourd’hui</span><span class="note w">· 3 scrims, 1 officiel cette semaine</span><span class="r">${right}</span></div>`;
const STAFF_BTNS = (req = 0) => `<span class="btn q">Mes dispos</span><span class="btn q w">Reprendre la semaine dernière</span>${req ? `<span class="btn">Demandes <span class="cnt">${req}</span></span>` : ''}<span class="btn p">+ Nouvel événement</span>`;

// ---------------------------------------------------------------- formulaire d'événement
const field = (l, v, w = '', cls = '') => `<label class="fl2 ${cls}"><span>${l}</span><span class="inp" style="${w ? 'width:' + w : ''}">${v}<i>▾</i></span></label>`;
const tile = (k, on) => `<span class="tile2${on ? ' on' : ''}" style="--c:${K[k][1]}"><i></i>${K[k][0]}</span>`;
const kchip = (k, on, nw) => `<span class="kch${on ? ' on' : ''}" style="--c:${K[k][1]}">${K[k][0]}${nw ? '<em>nouveau</em>' : ''}</span>`;
const TYPES = (on) => `<div class="sl">Type d’activité</div><div class="tiles">${MAIN.map((k) => tile(k, k === on)).join('')}</div><div class="kchips">${CHIPS.map((k) => kchip(k, k === on, k === 'interview')).join('')}</div>`;
const WHEN = (s, e, ap, day = 'Mercredi 2 déc.', hint = 'Libre pour les 5 titulaires de 17:00 à 23:00') => `<div class="sl">Quand</div><div class="row3">${field('Jour', day, '', 'grow2')}${field('Début', tm(s, ap))}${field('Fin', tm(e, ap))}</div><p class="ok sm">${hint}</p>`;
const person = (role, name, tags, pre, empty) => `<div class="pslot${empty ? ' empty' : ''}"><span class="pr">${role}</span>${empty ? `<span class="inp grow">Choisir…<i>▾</i></span>` : `${av(name, pre ? T.gold : T.bronze)}<b>${name}</b>${tags}${pre ? '<span class="note">présélectionné</span>' : ''}${role === 'Toi' ? '' : '<span class="x">✕</span>'}`}</div>`;
const DLG = ({ kicker, title, left, right, foot, w, banner = '' }) => `<div class="scrim2"></div><div class="dlg" style="${w ? '--dw:' + w : ''}"><div class="dhd"><div><span class="kick">${kicker}</span><h2>${title}</h2></div><span class="x">✕</span></div>${banner}<div class="dcols"><div class="dcol">${left}</div><div class="dcol">${right}</div></div><div class="dft">${foot}</div></div>`;

const ROSTER5 = [['Top', 'Kaito', 1], ['Jungle', 'Rook', 1], ['Mid', 'Nyra', 1], ['ADC', 'Vexa', 1], ['Support', 'Lumi', 0]];
const F_SCRIM = DLG({ kicker: 'Planification rapide // lundi 30 nov.', title: 'Nouveau créneau à 19:00',
  left: WHEN(19 * 60, 21 * 60, false, 'Lundi 30 nov.', 'Libre pour 4 titulaires sur 5 de 19:00 à 23:00') + TYPES('scrim'),
  right: `<div class="sl">Format <span class="note">· à part du type, il règle la durée proposée</span></div>${seg(['BO1', 'BO3', 'BO5'], 1)}
<div class="sl">Équipe adverse</div><div class="row3"><span class="inp grow">KCB Academy<i>▾</i></span><span class="note">dernier scrim le 23/11</span></div>
<div class="sl">Notre roster</div><div class="r5">${ROSTER5.map(([r, n, ok]) => `<span class="rs"><small>${r}</small><b>${n}</b><span class="${ok ? 'ok' : 'ko'}">${ok ? 'dispo' : 'indispo'}</span></span>`).join('')}</div>
<div class="sl">Intitulé</div><span class="inp">Scrim BO3 vs KCB Academy</span><div class="sl">Notes</div><span class="inp ta">Focus early drakes.</span>`,
  foot: `<span class="note">Le scrim s’ajoute au Scouting et au Draft Sim.</span><span class="r"><span class="btn q">Annuler</span><span class="btn p">Créer le scrim</span></span>` });

const PICK = `<div class="menu pick"><div class="mh">JOUEURS · 2 personnes au plus</div>${[['Kaito', 'Top', 'dispo 17:00–23:00', 1], ['Rook', 'Jungle', 'dispo 16:00–23:00', 1], ['Nyra', 'Mid', 'indispo mercredi', 0], ['Vexa', 'ADC', 'dispo 18:00–23:00', 0], ['Lumi', 'Support', 'rien d’indiqué', 0]].map(([n, r, d, ok], i) => `<div class="mi${i === 1 ? ' on' : ''}">${av(n)}<b>${n}</b><span class="note">${r}</span><small class="${ok ? 'ok' : d.startsWith('indispo') ? 'ko' : ''}">${d}</small></div>`).join('')}<div class="mf note">Le head coach est présélectionné ; ✕ pour mettre un autre coach.</div></div>`;
const PLIST = `<div class="plist"><span class="pr">Avec</span><div>${[['Kaito', 'Top', 'dispo 17:00–23:00', 1], ['Rook', 'Jungle', 'dispo 16:00–23:00', 1], ['Nyra', 'Mid', 'indispo mercredi', 0], ['Vexa', 'ADC', 'dispo 18:00–23:00', 1], ['Lumi', 'Support', 'rien d’indiqué', 0]].map(([n, r, d, ok], i) => `<span class="pli${i === 1 ? ' on' : ''}"><span class="rad${i === 1 ? ' on' : ''}"></span>${av(n)}<b>${n}</b><span class="note">${r}</span><small class="${ok ? 'ok' : d.startsWith('indispo') ? 'ko' : 'note'}">${d}</small></span>`).join('')}</div></div>`;
const F_COACH = DLG({ kicker: 'Planification rapide // mercredi 2 déc.', title: 'Nouveau créneau à 17:00',
  left: WHEN(17 * 60, 18 * 60, false, 'Mercredi 2 déc.', 'Kael et Rook sont libres de 17:00 à 19:00') + TYPES('coaching'),
  right: `<div class="sl">Avec qui <span class="note">· 2 personnes au plus</span></div>
${person('Coach', 'Kael', stag('head'), 1)}${PLIST}
<div class="sl">Intitulé</div><span class="inp">Coaching 1:1 · Kael × Rook</span><div class="sl">Notes</div><span class="inp ta">Pathing early game, revoir la game 2.</span>`,
  foot: `<span class="note">Seuls Kael et Rook voient l’événement.</span><span class="r"><span class="btn q">Annuler</span><span class="btn p">Valider le créneau</span></span>` });

const F_INTERVIEW = DLG({ kicker: 'Planification rapide // vendredi 4 déc.', title: 'Nouveau créneau à 18:00',
  left: WHEN(18 * 60, 18 * 60 + 30, false, 'Vendredi 4 déc.', 'Libre pour Lumi de 17:00 à 23:00') + TYPES('interview'),
  right: `<div class="sl">Avec qui <span class="note">· 2 personnes au plus</span></div>
${person('Manager', 'Mira', stag('ref'), 1)}${person('Avec', 'Lumi', '<span class="note">Support</span>', 0)}
<div class="concl sm"><b>Entretien 1:1</b> : un point individuel avec le manager référent (contrat, organisation, moral). Pas de session d’équipe, pas de stats.</div>
<div class="sl">Intitulé</div><span class="inp">Entretien 1:1 · Mira × Lumi</span><div class="sl">Notes <span class="note">· visibles d’eux deux seulement</span></div><span class="inp ta">Point de mi-saison.</span>`,
  foot: `<span class="note">Durée courte proposée : 30 min.</span><span class="r"><span class="btn q">Annuler</span><span class="btn p">Valider le créneau</span></span>` });

// ---------------------------------------------------------------- format d'heure
const TLIST = (ap) => `<div class="menu tl">${[18 * 60 + 45, 19 * 60, 19 * 60 + 15, 19 * 60 + 30].map((m, i) => `<div class="mi${i === 1 ? ' on' : ''}">${tm(m, ap)}</div>`).join('')}</div>`;
const SET_ROWS = [['Thème', 'Or · sombre', 'swatch'], ['Couleur du texte du menu', 'automatique'], ['Couleur du texte du contenu', 'automatique'], ['Taille du texte', '100 %'], ['Animations', 'normales'], ['Format d’heure', '', 'hour']];
const SETTINGS = `<div class="ph"><h1>Paramètres</h1><span class="sub">réglés sur cet appareil</span></div>${tabs(['Général', 'Apparence', 'Notifications', 'Enregistrement', 'Compte'], 1)}
<div class="g fill"><div class="s7 col">${card('Apparence', `<div class="dlw tall">${SET_ROWS.map(([l, v, x]) => x === 'hour' ? `<div class="row hourrow"><span><b>Format d’heure</b><span class="note">Planning, fiches de session, rappels et exports .ics</span></span><span class="r2">${seg(['0-23 h · 19:30', 'AM/PM · 7:30 PM'], 1)}</span></div>` : `<div class="row"><span>${l}</span><span class="r2 note">${v}${x === 'swatch' ? ' <i class="sw"></i>' : ''} ›</span></div>`).join('')}</div><p class="note" style="margin-top:8px">Par défaut, le format suit la langue de l’app : 0-23 h en français, AM/PM en anglais.</p>`, '', 'grow')}</div>
<div class="s5 col">${card('Aperçu <small>AM/PM</small>', `<div class="sl">Champs Début et Fin</div><div class="row3 tlw">${field('Début', '7:00 PM')}${field('Fin', '9:00 PM')}<span class="note">par pas de 15 min : 6:45 PM, 7:00 PM, 7:15 PM…</span></div>
<div class="sl">Grille du Planning</div><div class="mini">${[[14, ''], [15, ''], [16, ''], [17, ''], [18, ''], [19, 'Scrim · BO3 · 7:00 PM – 9:00 PM'], [20, ''], [21, ''], [22, '']].map(([h, e]) => `<div class="mr"><span>${th(h, true)}</span><span class="ml">${e ? `<i style="--c:${T.gold}">${e}</i>` : ''}</span></div>`).join('')}</div>`, '', 'grow')}</div></div>`;

// ---------------------------------------------------------------- tags de staff
const MEMBERS = [['Mira', 'Manager', ['ref'], 'Mira#EUW'], ['Kael', 'Coach', ['head'], 'Kael#COACH'], ['Joss', 'Coach', ['asst'], 'Joss#2310'], ['Tara', 'Analyste', ['analyst'], 'Tara#EUW'], ['Kaito', 'Joueur', [], 'Kaito#TOP'], ['Rook', 'Joueur', [], 'Rook#JGL'], ['Nyra', 'Joueur', [], 'Nyra#MID'], ['Vexa', 'Joueur', [], 'Vexa#ADC'], ['Lumi', 'Joueur', [], 'Lumi#SUP']];
const TAGMENU = `<div class="menu tagm"><div class="mh">TAG DE STAFF DE JOSS</div>
<div class="mi col2"><span class="rad"></span><span><b>Manager référent</b><small>Un par groupe : aujourd’hui Mira. Présélectionné pour les entretiens 1:1 ; peut modifier la page Coaching.</small></span></div>
<div class="mi col2"><span class="rad"></span><span><b>Head coach</b><small>Peut tout modifier dans Management. Présélectionné pour les coachings 1:1.</small></span></div>
<div class="mi col2 on"><span class="rad on"></span><span><b>Assistant coach</b><small>Voit Management ; ne modifie que Tâches et Essais.</small></span></div>
<div class="mi col2"><span class="rad"></span><span><b>Aucun tag</b><small>Ses droits restent ceux de son rôle.</small></span></div></div>`;
const RIGHTS = [['Créer un événement', 1, 1, 0, 0, 0], ['Confirmer une demande', 1, 1, 0, 0, 0], ['Modifier la page Coaching', 1, 1, 0, 0, 0], ['Tout modifier dans Management', 0, 1, 0, 0, 0], ['Modifier Tâches et Essais', 1, 1, 1, 0, 0], ['Voir Management', 1, 1, 1, 1, 0], ['Demander un événement', 1, 1, 1, 1, 1]];
const GROUPS = MG(5) + `<div class="concl sm">Kael était <b>coach</b> : il devient <b>head coach</b>. Chaque groupe a un seul <b>manager référent</b> ; le donner à un autre membre le retire à Mira.</div>
<div class="g fill xg"><div class="s8 col">${card('Membres <small>9 · SLAY</small>', `<div class="mrow mh2"><span>Membre</span><span>Rôle</span><span>Tag de staff</span><span class="w">Riot ID</span><span></span></div><div class="dlw tall">${MEMBERS.map(([n, r, tg, id], i) => `<div class="row mrow"><span class="mb">${av(n)}<b>${n}</b></span><span><span class="inp sm2">${r}<i>▾</i></span></span><span>${i === 2 ? `<span class="tgw">${tg.map(stag).join('')}<span class="inp sm2 open">Changer<i>▾</i></span>${TAGMENU}</span>` : tg.length ? tg.map(stag).join('') : i < 4 ? '' : '<span class="note">—</span>'}${i < 2 || i === 3 ? '<span class="inp sm2 w">Changer<i>▾</i></span>' : ''}</span><span class="note w">${id}</span><span class="note">⋯</span></div>`).join('')}</div>`, '', 'grow mem')}</div>
<div class="s4 col">${card('Qui peut quoi', `<div class="dlw tall rl2">${[['ref', 'Crée les événements et confirme les demandes. Modifie la page Coaching. Présélectionné pour les entretiens 1:1. Un seul par groupe.'], ['head', 'Tout ce que fait le manager référent, et tout Management. Présélectionné pour les coachings 1:1.'], ['asst', 'Voit Management. Modifie seulement Tâches et Essais. Demande les événements.'], ['analyst', 'Voit Management. Demande les événements.'], ['', 'Voit le Planning, demande les événements, gère ses dispos.']].map(([k, d]) => `<div class="row"><span class="tg1">${k ? stag(k) : '<span class="stag" style="color:' + T.text + ';border-color:' + T.line + '">Joueur</span>'}</span><span class="dsc">${d}</span></div>`).join('')}</div>`, '', 'grow')}</div></div>`;

const LOAD = (c) => `https://ddragon.leagueoflegends.com/cdn/img/champion/loading/${c}_0.jpg`;
const PC = [['Kaito', 'Top', 'Renekton'], ['Rook', 'Jungle', 'Viego'], ['Nyra', 'Mid', 'Syndra'], ['Vexa', 'ADC', 'Jinx'], ['Lumi', 'Support', 'Lulu']];
const SPACE = `<div class="ph"><h1>Espace d’équipe</h1><span class="sub">SLAY · 5 titulaires</span><span class="r"><span class="btn q">Apparence des cartes</span><span class="btn">Inviter un joueur</span></span></div>${tabs(['Roster', 'Stats collectives', 'Disponibilités'], 0)}
<div class="staffband"><span class="lab">Staff</span>${[['Mira', 'ref'], ['Kael', 'head'], ['Joss', 'asst'], ['Tara', 'analyst']].map(([n, k]) => `<span class="sm3">${av(n, TAG[k][1])}<b>${n}</b>${stag(k)}</span>`).join('')}<span class="r note">Les tags se donnent dans Management › Groupes.</span></div>
<div class="lob2">${PC.map(([n, r, c]) => `<div class="pc2"><div class="pcard2"><img src="${LOAD(c)}"><img class="lis" src="../cadres-v3/defaut/asiatique.svg"><span class="role2">${r}</span><span class="name2">${n}</span></div><div class="foot2"><b>${c}</b><span class="vd">${[...'VVDVD'].map((x) => `<i class="${x === 'V' ? 'v' : 'd'}">${x}</i>`).join('')}</span></div></div>`).join('')}</div>`;

// ---------------------------------------------------------------- demandes
const REQ = [
  ['Rook', 'coaching', 'Mer. 2 déc. · 17:00 – 18:00', 'Revoir mon pathing de la game 2 avec Kael.', 'Kael dispo · aucun conflit', 'ok', 1],
  ['Nyra', 'warmup_draft', 'Sam. 5 déc. · 15:00 – 17:00', 'Draft sur le nouveau patch avant l’officiel.', 'chevauche le Créneau SoloQ', 'ko', 0],
  ['Lumi', 'meeting', 'Dim. 6 déc. · 18:00 – 19:00', 'Réunion sur le planning des fêtes.', 'jour de Repos · 1/5 dispo', 'ko', 0],
];
const reqCard = ([n, k, when, why, chk, tone, sel]) => `<div class="rq${sel ? ' sel' : ''}"><div class="rqh">${av(n)}<b>${n}</b><span class="kch on" style="--c:${K[k][1]}">${K[k][0]}</span></div><div class="rqw">${when}</div><p class="note">« ${why} »</p><p class="${tone} sm">${chk}</p><div class="rqb"><span class="btn p s">Confirmer</span><span class="btn s">Modifier</span><span class="btn q s">Refuser</span></div></div>`;
const STAFF_REQ = MG(1) + WEEKBAR(STAFF_BTNS(3)) + `<div class="g fill x9"><div class="s9 col">${GRID({ ghosts: [[2, 17 * 60, 18 * 60, 'coaching', 'Demande · Coaching 1:1', 'Rook · à confirmer', 1], [5, 15 * 60, 17 * 60, 'warmup_draft', 'Demande · Warmup', 'Nyra · à confirmer'], [6, 18 * 60, 19 * 60, 'meeting', 'Demande · Réunion', 'Lumi · à confirmer']] })}</div>
<div class="s3 col">${card('Demandes <small>3 · les plus anciennes d’abord</small>', `<div class="rql">${REQ.map(reqCard).join('')}</div><p class="note" style="margin-top:6px">Dans la grille, en pointillés jusqu’à ta réponse. Modifier ouvre le formulaire déjà rempli.</p>`, '', 'grow')}</div></div>`;

const PLAYER_GRID = MG(1).replace('<h1>Management</h1><span class="sub">SLAY</span>', '<h1>Management</h1><span class="sub">SLAY · vue joueur</span>') + WEEKBAR(`<span class="btn q">Mes dispos</span><span class="btn p">Demander un événement</span>`) + `<div class="g fill"><div class="s12 col">${GRID({ ghosts: [[2, 17 * 60, 18 * 60, 'coaching', 'Ta demande · Coaching 1:1', 'en attente du staff', 1]] })}</div></div>`;
const F_REQ = DLG({ kicker: 'Demande au staff', title: 'Demander un événement',
  left: WHEN(17 * 60, 18 * 60, false, 'Mercredi 2 déc.', 'Kael est dispo sur ce créneau') + TYPES('coaching'),
  right: `<div class="sl">Avec qui <span class="note">· 2 personnes au plus</span></div>${person('Toi', 'Rook', '<span class="note">Jungle</span>', 0)}${person('Coach', 'Kael', stag('head'), 1)}
<div class="sl">Pourquoi <span class="note">· aide le staff à placer ta demande</span></div><span class="inp ta">Revoir mon pathing de la game 2 avec Kael.</span>
<div class="concl sm">Le staff confirme ta demande tel quel, la déplace ou la refuse. Tu es prévenu dans les deux cas. En attendant, elle apparaît en pointillés dans ta grille.</div>`,
  foot: `<span class="note">Tu n’as pas le droit de créer un événement dans ce groupe.</span><span class="r"><span class="btn q">Annuler</span><span class="btn p">Envoyer la demande</span></span>` });
const F_PLACE = DLG({ kicker: 'Demande de Rook // envoyée hier 22:14', title: 'Placer la demande',
  banner: `<div class="ban2">Rook voulait <b>mer. 2 déc. · 17:00 – 18:00</b>. Change le jour ou l’heure si besoin : il verra le créneau retenu.</div>`,
  left: WHEN(17 * 60 + 30, 18 * 60 + 30, false, 'Mercredi 2 déc.', 'Kael et Rook sont libres de 17:00 à 19:00') + TYPES('coaching'),
  right: `<div class="sl">Avec qui <span class="note">· 2 personnes au plus</span></div>${person('Coach', 'Kael', stag('head'), 1)}${person('Avec', 'Rook', '<span class="note">Jungle</span>', 0)}
<div class="sl">Intitulé</div><span class="inp">Coaching 1:1 · Kael × Rook</span><div class="sl">Sa raison</div><span class="inp ta">Revoir mon pathing de la game 2 avec Kael.</span>`,
  foot: `<span class="note">Décalé de 30 min : Rook est prévenu du nouvel horaire.</span><span class="r"><span class="btn q">Refuser</span><span class="btn p">Confirmer et prévenir Rook</span></span>` });

// ---------------------------------------------------------------- Mes dispos
const DROWS = [['lun. 30', 'usual'], ['mar. 1', 'available', '19:00', '23:00'], ['mer. 2', 'usual'], ['jeu. 3', 'available', '18:00', '23:30'], ['ven. 4', 'usual'], ['sam. 5', 'unavailable', 'examen'], ['dim. 6', 'usual']];
const modeSeg = (m) => seg(['Habituel', 'Dispo', 'Indispo'], ['usual', 'available', 'unavailable'].indexOf(m));
const DISPO_WEEK = `<div class="scrim2"></div><div class="dlg dsp"><div class="dhd"><div><span class="kick">Semaine du 30 nov.</span><h2>Mes dispos</h2></div><span class="x">✕</span></div>
${seg(['Cette semaine', 'Mes habitudes'], 0)}
<div class="warn2"><span>Tu n’as pas encore de dispos habituelles : les jours en « Habituel » ne disent rien au staff.</span><span class="btn p s">Définir mes habitudes</span></div>
<div class="drows">${DROWS.map(([d, m, a, b]) => `<div class="drow"><b class="dd2">${d}</b>${modeSeg(m)}<span class="dv">${m === 'usual' ? `<span class="ko">rien de défini</span> <span class="link">Définir ›</span>` : m === 'available' ? `<span class="inp sm2">${a}<i>▾</i></span> → <span class="inp sm2">${b}<i>▾</i></span>` : `<span class="inp sm2 grow">Note : ${a}</span>`}</span></div>`).join('')}</div>
<div class="dft"><span class="note">Entrée enregistre · Échap ferme sans enregistrer</span><span class="r"><span class="btn q">Annuler</span><span class="btn p">Enregistrer mes dispos</span></span></div></div>`;
const HROWS = [['Lundi', [['19:00', '23:00']]], ['Mardi', [['19:00', '23:00']]], ['Mercredi', [['17:00', '19:00'], ['20:30', '23:30']]], ['Jeudi', [['19:00', '23:00']]], ['Vendredi', [['18:00', '23:59']]], ['Samedi', [['14:00', '18:00']]], ['Dimanche', []]];
const DISPO_HAB = `<div class="scrim2"></div><div class="dlg dsp"><div class="dhd"><div><span class="kick">Toutes les semaines</span><h2>Mes dispos</h2></div><span class="x">✕</span></div>
${seg(['Cette semaine', 'Mes habitudes'], 1)}
<p class="note">Tes créneaux de chaque semaine. Un jour en « Habituel » les reprend. Ce sont les mêmes que dans Management › Mon espace.</p>
<div class="drows">${HROWS.map(([d, sl]) => `<div class="drow"><b class="dd2 lg">${d}</b><span class="dv">${sl.length ? sl.map(([a, b]) => `<span class="slot2"><span class="inp sm2">${a}<i>▾</i></span> → <span class="inp sm2">${b}<i>▾</i></span><span class="x">✕</span></span>`).join('') : '<span class="note">pas dispo</span>'}<span class="link">+ créneau</span></span></div>`).join('')}</div>
<div class="bar"><span class="link">Copier lundi sur les jours de semaine</span><span class="r note">6 jours · 27 h par semaine</span></div>
<div class="dft"><span class="note">S’applique dès cette semaine aux jours en « Habituel ».</span><span class="r"><span class="btn q">Retour à cette semaine</span><span class="btn p">Enregistrer mes habitudes</span></span></div></div>`;

const css25 = `
.wk2{font:800 16px "Big Shoulders Display";color:${T.hi};letter-spacing:.03em}.cnt{display:inline-block;min-width:17px;padding:0 5px;border-radius:9px;background:${T.grave};color:#1a1006;font-size:11px;text-align:center;margin-left:4px}
.pg{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel};overflow:hidden}
.pgh{display:grid;grid-template-columns:56px repeat(7,minmax(0,1fr));border-bottom:1px solid ${T.bronze}88}.dh{padding:6px 8px;display:flex;flex-direction:column;border-left:1px solid ${T.line}}.dh b{color:${T.hi};font-size:13px}.dh small{color:${T.low};font-size:11px}.dh.today b{color:${T.goldB}}
.pgb{flex:1;min-height:0;display:grid;grid-template-columns:56px repeat(7,minmax(0,1fr));position:relative}
.hc{display:flex;flex-direction:column}.hc span{flex:1;font-size:11px;color:${T.low};padding:2px 6px;text-align:right;border-top:1px solid ${T.line}55;white-space:nowrap}
.dc{position:relative;border-left:1px solid ${T.line};background:repeating-linear-gradient(180deg,${T.line}55 0 1px,transparent 1px calc(100% / ${H1 - H0}))}.dc.today{background-color:${T.gold}0A}
.ev{position:absolute;left:3px;right:3px;border-radius:5px;background:color-mix(in srgb,var(--c) 18%,#1a130b);box-shadow:inset 3px 0 0 var(--c);padding:3px 6px 3px 8px;display:flex;flex-direction:column;overflow:hidden;font-size:11.5px;line-height:1.25}.ev b{color:${T.hi};font-size:12px;white-space:nowrap;overflow:hidden}.ev b.ico{overflow:visible}.evi{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:50%;font-style:normal;font-size:10px;color:var(--c)}.ghost .evi{border:1.5px dashed var(--c);font-weight:700;color:${T.hi}}.ev.short b{white-space:nowrap}.ev span{color:${T.text};white-space:nowrap;overflow:hidden}.ev .w2{color:${T.low}}
.ev.lh{right:50%}.ev.rh{left:50%}.ev.lh>span,.ev.rh>span{display:none}.ev.lh b,.ev.rh b{font-size:11px}.ev.short{flex-direction:row;gap:6px;align-items:center;padding-top:0;padding-bottom:0}.ev.short .w2{display:none}.ev.ghost{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--c) 14%,transparent) 0 6px,transparent 6px 12px);border:1.5px dashed var(--c);box-shadow:none}.ev.ghost.sel{outline:2px solid ${T.goldB};outline-offset:1px}
.scrim2{position:fixed;inset:0;background:#0d0a06b8;z-index:40}
.dlg{position:fixed;z-index:41;left:50%;top:50%;transform:translate(-50%,-50%);width:var(--dw,800px);max-height:calc(100vh - 24px);background:#1a130b;border:1px solid ${T.bronze};border-radius:10px;box-shadow:0 24px 60px #000d;padding:16px 20px;display:flex;flex-direction:column;gap:10px}
.dhd{display:flex;align-items:flex-start;border-bottom:1px solid ${T.line};padding-bottom:8px}.dhd .x{margin-left:auto;color:${T.low}}.kick{font:600 10.5px ui-monospace,Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:${T.gold}}.dlg h2{font:800 24px/1.05 "Big Shoulders Display";text-transform:uppercase;color:${T.hi};margin-top:2px}
.dcols{display:grid;grid-template-columns:1fr 1fr;gap:20px}.dcol{display:flex;flex-direction:column;gap:6px;min-width:0}
.sl{font-size:11.5px;font-weight:600;color:${T.low};margin-top:4px}.sl .note{font-weight:400}
.row3{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}.fl2{display:flex;flex-direction:column;gap:3px;font-size:11px;color:${T.low}}.fl2.grow2{flex:1}
.inp{display:flex;align-items:center;gap:6px;border:1px solid ${T.line};border-radius:6px;padding:5px 9px;background:#120d07;color:${T.hi};font-size:12.5px;white-space:nowrap}.inp i{margin-left:auto;font-style:normal;color:${T.low};padding-left:8px}.inp.grow{flex:1}.inp.ta{min-height:40px;align-items:flex-start;white-space:normal;color:${T.text}}.inp.sm2{padding:2px 7px;font-size:12px;display:inline-flex}.inp.open{border-color:${T.gold}}
.sm{font-size:12px}.ok.sm{color:${T.win}}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:6px}.tile2{display:flex;align-items:center;gap:8px;border:1px solid ${T.line};border-radius:7px;padding:8px 10px;font-weight:600;color:${T.hi};font-size:13px}.tile2 i{width:10px;height:10px;border-radius:3px;background:var(--c)}.tile2.on{border-color:var(--c);background:color-mix(in srgb,var(--c) 16%,transparent)}
.kchips{display:flex;flex-wrap:wrap;gap:5px}.kch{display:inline-flex;align-items:center;gap:5px;font-size:12px;padding:3px 9px;border:1px solid ${T.line};border-radius:6px;color:${T.text};white-space:nowrap}.kch.on{border-color:var(--c);color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent);font-weight:600}.kch em{font-style:normal;font-size:10px;color:${T.grave};border:1px solid ${T.grave}88;border-radius:8px;padding:0 5px}
.r5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}.rs{border:1px solid ${T.line};border-radius:6px;padding:4px 6px;display:flex;flex-direction:column;font-size:11px;line-height:1.25}.rs small{color:${T.low}}.rs b{color:${T.hi};font-size:12.5px}.ko{color:${T.grave}}
.pslot{display:flex;align-items:center;gap:8px;border:1px solid ${T.line};border-radius:7px;padding:5px 8px;font-size:12.5px}.pslot b{color:${T.hi}}.pslot .pr{width:58px;font-size:11px;color:${T.low};flex:none}.pslot .x{margin-left:auto;color:${T.low}}.pslot.empty{border-color:${T.gold}99}
.av{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;border:1px solid;font:700 9.5px "Sofia Sans";color:${T.hi};background:#120d07;flex:none}
.stag{display:inline-block;font-size:10.5px;font-weight:600;border:1px solid;border-radius:10px;padding:0 7px;white-space:nowrap;line-height:17px}
.plist{display:flex;gap:8px;border:1px solid ${T.line};border-radius:7px;padding:6px 8px}.plist .pr{width:58px;font-size:11px;color:${T.low};flex:none;padding-top:5px}.plist>div{flex:1;display:flex;flex-direction:column;gap:2px}.pli{display:flex;align-items:center;gap:7px;padding:2px 6px;border-radius:5px;font-size:12.5px}.pli b{color:${T.hi}}.pli small{margin-left:auto;font-size:11px}.pli small.ok{color:${T.win}}.pli small.ko{color:${T.grave}}.pli.on{background:${T.gold}1F}.pli .av{width:20px;height:20px;font-size:8.5px}.menu.pick{left:66px;right:0;min-width:0;top:calc(100% + 4px)}.menu .mi b{color:${T.hi}}.menu .mi small{font-size:11px}.menu .mi small.ok{color:${T.win}}.menu .mi small.ko{color:${T.grave}}
.dft{display:flex;align-items:center;gap:10px;border-top:1px solid ${T.line};padding-top:10px}.dft .r{margin-left:auto;display:flex;gap:8px}
.concl.sm{font-size:12px;padding:8px 10px}
.ban2{border:1px solid ${T.gold}88;background:${T.gold}14;border-radius:7px;padding:7px 10px;font-size:12.5px}.ban2 b{color:${T.hi}}
.dlw.tall>.row{max-height:64px}.dlw>.row.hourrow{background:${T.gold}12;box-shadow:inset 2px 0 0 ${T.gold};padding:0 8px!important}.hourrow>span:first-child{display:flex;flex-direction:column;white-space:normal!important}.r2{margin-left:auto;display:flex;align-items:center;gap:6px}.sw{display:inline-block;width:12px;height:12px;border-radius:3px;background:${T.gold};vertical-align:middle}
.tlw{position:relative}.menu.tl{top:calc(100% + 4px);left:0;min-width:110px}
.mini{flex:1 1 auto;display:flex;flex-direction:column;border:1px solid ${T.line};border-radius:6px;min-height:0}.mr{flex:1;display:flex;align-items:center;border-top:1px solid ${T.line}55;font-size:11px;color:${T.low}}.mr:first-child{border:0}.mr>span:first-child{width:52px;text-align:right;padding-right:8px}.ml{flex:1;padding-right:8px}.ml i{display:block;font-style:normal;font-size:11.5px;color:${T.hi};background:color-mix(in srgb,var(--c) 18%,#1a130b);box-shadow:inset 3px 0 0 var(--c);border-radius:4px;padding:3px 8px}
.mrow{display:grid!important;grid-template-columns:150px 120px minmax(0,1fr) 120px 20px;align-items:center;gap:8px}.mh2{font-size:11.5px;color:${T.low};font-weight:600;border-bottom:1px solid ${T.bronze}88;padding-bottom:4px}.mrow>span:nth-child(3){display:flex;gap:6px;align-items:center}.rl2>.row{align-items:center}.tg1{width:120px;flex:none}.dsc{flex:1;min-width:0;white-space:normal!important;font-size:12.5px;line-height:1.35}.mb{display:flex;align-items:center;gap:8px}.tgw{position:relative;display:inline-flex;gap:6px;align-items:center}
.menu.tagm{top:calc(100% + 4px);left:0;width:330px;white-space:normal}.mi.col2{align-items:flex-start}.mi.col2>span:last-child{display:flex;flex-direction:column;gap:1px}.mi.col2 small{margin-left:0!important;color:${T.low};line-height:1.3}.rad{width:12px;height:12px;border-radius:50%;border:1px solid ${T.low};flex:none;margin-top:3px}.rad.on{border:4px solid ${T.gold}}
.rt th,.rt td{text-align:center;padding:4px 4px}.rt th:first-child,.rt td:first-child{text-align:left;white-space:normal}.rt .stag{font-size:9.5px;padding:0 4px}
.staffband{display:flex;align-items:center;gap:14px;border:1px solid ${T.bronze}77;border-radius:8px;background:${T.panel};padding:8px 14px;flex-wrap:wrap}.staffband .lab{font:800 12px "Big Shoulders Display";letter-spacing:.08em;text-transform:uppercase;color:${T.hi}}.sm3{display:inline-flex;align-items:center;gap:7px}.sm3 b{color:${T.hi};font-size:13px}.staffband .r{margin-left:auto}
.lob2{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}.pc2{display:flex;flex-direction:column;align-items:center;gap:8px;min-height:0}.pcard2{position:relative;flex:1 1 auto;min-height:0;aspect-ratio:1/1.75;max-width:100%;border-radius:8px;overflow:hidden;container-type:inline-size;box-shadow:0 10px 30px #0008}.pcard2 img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 15%}.pcard2 .lis{object-fit:fill}.role2{position:absolute;top:9cqw;left:0;right:0;text-align:center;font:800 9cqw "Big Shoulders Display";color:#E4C285;letter-spacing:.1em;text-transform:uppercase;-webkit-text-stroke:.06em #14091d;paint-order:stroke fill}.name2{position:absolute;right:7cqw;bottom:8cqw;writing-mode:vertical-rl;font:800 15cqw/.86 "Big Shoulders Display";text-transform:uppercase;color:#F3DCA4;-webkit-text-stroke:.09em #14091d;paint-order:stroke fill}
.foot2{display:flex;align-items:center;gap:8px;font-size:12.5px;flex:none}.foot2 b{color:${T.hi}}.vd{display:inline-flex;gap:3px}.vd i{font:700 10px/14px "Sofia Sans";font-style:normal;width:15px;height:15px;text-align:center;border-radius:3px;border:1px solid}.vd .v{color:${T.win};border-color:${T.win}99}.vd .d{color:${T.red};border-color:${T.red}99}
.rql{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:8px}.rq{flex:1 1 0;max-height:190px;border:1px solid ${T.line};border-radius:7px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;justify-content:center}.rq.sel{border-color:${T.goldB};background:${T.gold}10}.rqh{display:flex;align-items:center;gap:7px}.rqh b{color:${T.hi}}.rqh .kch{margin-left:auto;font-size:11px;padding:1px 6px}.rqw{color:${T.hi};font-size:12.5px;font-weight:600}.rqb{display:flex;gap:6px;margin-top:2px}.rq p{line-height:1.3}
.dsp{--dw:620px}.warn2{display:flex;align-items:center;gap:10px;border:1px solid ${T.grave}aa;background:${T.grave}14;border-radius:7px;padding:8px 10px;font-size:12.5px}.warn2 .btn{margin-left:auto;flex:none}
.drows{display:flex;flex-direction:column;gap:6px}.drow{display:flex;align-items:center;gap:12px;border:1px solid ${T.line};border-radius:7px;padding:6px 10px;min-height:42px}.dd2{width:64px;font:700 12px ui-monospace,Consolas,monospace;text-transform:uppercase;color:${T.hi};flex:none}.dd2.lg{width:84px}.dv{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;flex:1}.slot2{display:inline-flex;align-items:center;gap:5px}.slot2 .x{color:${T.low};font-size:11px}
@media (max-width:1200px){.rl2>.row{flex-direction:column;align-items:flex-start!important;justify-content:center;gap:3px}.tg1{width:auto}.dsc{font-size:11.5px}.x9>.s9{grid-column:span 8}.x9>.s3{grid-column:span 4}.mrow{grid-template-columns:120px 100px minmax(0,1fr) 16px}.dlg{--dw:720px;padding:12px 16px;gap:7px}.dcols{gap:14px}.dlg h2{font-size:20px}.tile2{padding:6px 8px;font-size:12px}.kch{font-size:11.5px;padding:2px 7px}.ev .w2{display:none}.ev{font-size:10.5px;padding:2px 4px 2px 6px}.ev b{font-size:11px}.dh{padding:4px 6px}.pgh,.pgb{grid-template-columns:44px repeat(7,minmax(0,1fr))}.rq{padding:6px 8px}.rqb .btn{padding:2px 6px}.dsp{--dw:600px}.menu.tagm{width:248px;left:auto;right:0}.rl2>.row{max-height:none!important;flex:1 1 auto!important}.xg>.s8{grid-column:span 7}.xg>.s4{grid-column:span 5}.pslot .note{display:none}.lob2{gap:10px}.staffband{gap:10px;padding:6px 10px}.staffband .r{display:none}}
@media (min-width:1600px){.dlg{--dw:880px;padding:20px 24px;gap:12px}.dsp{--dw:680px}.ev{font-size:12.5px}.ev b{font-size:13px}.drow{min-height:50px}.inp.ta{min-height:54px}}`;

const NONE = '__';
const FIT = `<script>for (const b of document.querySelectorAll('.ev b')) { const over = () => b.scrollWidth > b.clientWidth + 1; if (over()) b.textContent = b.dataset.s; if (over()) { b.innerHTML = '<i class="evi">' + b.dataset.i + '</i>'; b.classList.add('ico'); } } for (const sp of document.querySelectorAll('.ev>span')) { if (!sp.offsetParent) continue; if (sp.scrollWidth > sp.clientWidth + 1 && sp.dataset.s) sp.textContent = sp.dataset.s; if (sp.scrollWidth > sp.clientWidth + 1) sp.style.display = 'none'; }</script>`;
const page25 = (W, navOn, body) => page(W, navOn, body).replace('</style>', css25 + '</style>').replace('<script src="45-fit.js">', FIT + '<script src="45-fit.js">');
const P = (body) => ['Management', body];
const FRAMES = [
  ['planning-1-scrim', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID()}</div></div>` + F_SCRIM)],
  ['planning-2-coaching', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID()}</div></div>` + F_COACH)],
  ['planning-3-entretien', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID()}</div></div>` + F_INTERVIEW)],
  ['planning-4-format-heure', [NONE, SETTINGS]],
  ['planning-5-grille-ampm', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID({ ap: true })}</div></div>`)],
  ['planning-6-tags-groupes', P(GROUPS)],
  ['planning-8-demande-joueur', P(PLAYER_GRID + F_REQ)],
  ['planning-9-demandes-staff', P(STAFF_REQ)],
  ['planning-10-placer-demande', P(STAFF_REQ + F_PLACE)],
  ['planning-11-dispos-vide', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID()}</div></div>` + DISPO_WEEK)],
  ['planning-12-dispos-habitudes', P(MG(1) + WEEKBAR(STAFF_BTNS()) + `<div class="g fill"><div class="s12 col">${GRID()}</div></div>` + DISPO_HAB)],
];

const b = await chromium.launch({ channel: 'msedge' });
const rep = [];
for (const [id, [nav, body]] of FRAMES) for (const W of [1440, 1024, 1920]) {
  if (ONLY && !ONLY.test(id)) continue;
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page25(W, nav, body));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(200);
  const m = await p.evaluate(() => {
    const main = document.querySelector('main'), els = [...main.querySelectorAll(':scope>*')].filter((c) => c.offsetParent && !c.matches('.scrim2,.dlg'));
    const bottom = Math.max(...els.map((c) => c.getBoundingClientRect().bottom));
    const over = Math.max(0, main.scrollHeight - main.clientHeight, ...[...main.querySelectorAll('.card')].filter((c) => c.offsetParent).map((c) => c.scrollHeight - c.clientHeight));
    const wide = Math.max(0, ...[...document.querySelectorAll('.card,.bar,.dlg,.dcol,.drow,.rq,.staffband,.pslot')].filter((c) => c.offsetParent).map((c) => c.scrollWidth - c.clientWidth));
    const dlg = document.querySelector('.dlg'); let dOver = 0; if (dlg) { const r = dlg.getBoundingClientRect(); dOver = Math.max(0, dlg.scrollHeight - dlg.clientHeight, r.bottom - innerHeight, -r.top); }
    const menus = [...document.querySelectorAll('.menu')].map((x) => x.getBoundingClientRect()).map((r) => Math.max(0, r.bottom - innerHeight, r.right - innerWidth)); const mOut = Math.max(0, ...menus);
    const clip = [...document.querySelectorAll('.ev b,.ev>span,.dlg b,.dlg .note,.rq *')].filter((e) => e.offsetParent && e.scrollWidth > e.clientWidth + 1 ).length;
    return { gap: Math.round(innerHeight - bottom), over, wide, dOver: Math.round(dOver), mOut: Math.round(mOut), clip };
  });
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`${id} @${W}×${H}: vide en bas ${m.gap} px · ${m.over > 1 ? 'DÉBORDE ' + m.over : 'sans scroll'}${m.wide > 1 ? ' · LARGEUR +' + m.wide : ''}${m.dOver ? ' · FENÊTRE HORS ' + m.dOver : ''}${m.mOut ? ' · MENU HORS ' + m.mOut : ''}${m.clip ? ' · texte coupé ×' + m.clip : ''}`);
}
await b.close(); console.log(rep.join('\n'));
