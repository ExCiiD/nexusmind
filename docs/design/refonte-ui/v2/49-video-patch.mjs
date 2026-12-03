// v2/49 · Lot 23 : « Garder en vidéo avant la mise à jour » (DECISIONS 03/12, docs/prod/RAPPORT_VERSION_BACK_03-12.md § alternative).
// Quand un patch arrive, Ascend relit dans le client LoL les .rofl du patch qui finit et les enregistre en vidéo.
// node 49-video-patch.mjs [regex] → v2/49-<vue>[-<largeur>].png/.html + mesures
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/49-';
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

// ---------------------------------------------------------------- Lot 23 : styles en plus
const css23 = `.cp{width:24px;height:24px;border-radius:5px;border:1px solid ${T.line};display:block;flex:none}
.src{font-size:11.5px;padding:1px 8px;border-radius:10px;border:1px solid ${T.line};white-space:nowrap;color:${T.low}}.src.c{color:${T.side};border-color:${T.side}66}.src.e{color:${T.goldB};border-color:${T.gold}66}.src.t{color:${T.win};border-color:${T.win}66}
.ban{display:flex;align-items:center;gap:16px;border:1px solid ${T.gold};background:linear-gradient(90deg,${T.gold}1F,${T.panel} 60%);border-radius:10px;padding:12px 16px}.ban .ic{font-size:22px;color:${T.goldB}}.ban b.t{color:${T.hi};font-size:15px}
.pg{height:8px;border-radius:4px;background:${T.line};position:relative;overflow:hidden}.pg span{position:absolute;left:0;top:0;bottom:0;border-radius:4px;background:linear-gradient(90deg,${T.gold},${T.goldB})}
.warn{border:1px solid ${T.grave}77;background:${T.grave}12;border-radius:8px;padding:9px 12px;color:${T.text}}
.prev{flex:1 1 auto;min-height:120px;border-radius:8px;border:1px solid ${T.line};position:relative;overflow:hidden;background:#000 center/cover}
.rec{position:absolute;top:10px;left:10px;font:700 11.5px "Sofia Sans";color:#fff;background:#c0392bcc;padding:2px 8px;border-radius:4px}
.kv{display:flex;flex-direction:column;gap:2px}.kv .l{font-size:12px;color:${T.low}}
.stt{font-size:12px;white-space:nowrap}.dlw.tall>.row{max-height:64px}.dlw.tallx>.row{max-height:170px;min-height:64px}.tall2{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}.tall2>.row{flex:1 1 0;max-height:74px;min-height:28px;padding-top:0!important;padding-bottom:0!important}.tall2>.row:last-child{border-bottom:0}`;
const page23 = (W, body) => page(W, 'Enregistrements', body).replace('</style>', css23 + '</style>');
const V = '16.23.1', CH = (id) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${id}.png`, SPL = (id, n = 0) => `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${id}_${n}.jpg`;
const cp = (id) => `<img class="cp" src="${CH(id)}" alt="${id}">`;
const SRC = { c: ['Replays du client', 'c'], e: ['Replays extérieurs', 'e'], t: ['Session d’équipe', 't'] };
const src = (k) => `<span class="src ${SRC[k][1]}">${SRC[k][0]}</span>`;
const PH = (title, sub, right = '') => `<div class="ph"><h1>${title}</h1><span class="sub">${sub}</span><div class="r">${right}</div></div>`;
// [champion, titre, source, date, durée, état] (état : '' à garder, 'v' déjà en vidéo)
const RP = [
  ['Jinx', 'Classée · Jinx', 'c', '02/12', '31:20', ''], ['Ahri', 'Scrim vs Karmine Academy · G1', 't', '02/12', '28:20', ''], ['Ahri', 'Scrim vs Karmine Academy · G2', 't', '02/12', '31:05', 'v'],
  ['Orianna', 'Scrim vs Karmine Academy · G3', 't', '02/12', '34:40', ''], ['KSante', 'Nexus Cup · finale · G1', 'e', '02/12', '31:20', ''], ['Gnar', 'Nexus Cup · finale · G2', 'e', '02/12', '38:05', ''],
  ['KSante', 'Nexus Cup · finale · G3', 'e', '02/12', '27:42', ''], ['Jax', 'Nexus Cup · finale · G4', 'e', '02/12', '33:10', ''], ['Kaisa', 'Classée · Kai’Sa', 'c', '01/12', '26:48', ''],
  ['Ezreal', 'Flex · Ezreal', 'c', '30/11', '29:12', 'v'], ['Syndra', 'Flex · Soirée flex à 5 · G1', 't', '30/11', '30:31', ''], ['Taliyah', 'Flex · Soirée flex à 5 · G2', 't', '30/11', '24:55', ''],
  ['Varus', 'Classée · Varus', 'c', '29/11', '33:02', ''], ['Xayah', 'Classée · Xayah', 'c', '28/11', '22:16', ''],
];
const tgl = (on) => `<span style="width:28px;height:15px;border-radius:8px;background:${on ? T.gold : T.line};display:inline-block;flex:none"></span>`;
const cb = (on, dis) => `<span class="cb${on ? ' on' : ''}" style="${dis ? 'opacity:.4' : ''}"></span>`;

// ---------------------------------------------------------------- 1. bannière (page Enregistrements)
const RECS = [['02/12', 'Jinx', 'Classée', 'V', '31:20', 'review faite'], ['02/12', 'Ahri', 'Scrim vs Karmine · G1', 'V', '28:20', 'à revoir'], ['01/12', 'Kaisa', 'Classée', 'D', '26:48', 'à revoir'], ['30/11', 'Ezreal', 'Flex', 'V', '29:12', 'review faite'], ['30/11', 'Syndra', 'Flex à 5 · G1', 'D', '30:31', 'à revoir'], ['29/11', 'Varus', 'Classée', 'V', '33:02', '—'], ['28/11', 'Xayah', 'Classée', 'D', '22:16', '—'], ['27/11', 'Jinx', 'Classée', 'V', '35:40', 'review faite'], ['26/11', 'Ahri', 'Scrim vs Solary · G1', 'V', '27:10', 'review faite'], ['25/11', 'Kaisa', 'Classée', 'V', '30:02', '—'], ['24/11', 'Orianna', 'Scrim vs Nova · G2', 'D', '36:44', 'à revoir'], ['23/11', 'Jinx', 'Flex', 'V', '28:15', '—'], ['22/11', 'Ezreal', 'Classée', 'D', '31:31', '—'], ['21/11', 'Varus', 'Tournoi · Nexus Cup', 'V', '29:59', 'review faite'], ['20/11', 'Jinx', 'Classée', 'V', '25:12', '—'], ['19/11', 'Xayah', 'Classée', 'D', '32:20', '—'], ['18/11', 'Jinx', 'Classée', 'V', '27:41', '—'], ['17/11', 'Ezreal', 'Flex', 'V', '30:12', 'review faite'], ['16/11', 'Kaisa', 'Classée', 'D', '24:40', '—'], ['14/11', 'Orianna', 'Scrim vs MCES · G1', 'V', '33:10', 'review faite'], ['13/11', 'Varus', 'Classée', 'V', '28:28', '—'], ['12/11', 'Jinx', 'Flex à 5 · G3', 'D', '35:02', 'à revoir'], ['11/11', 'Xayah', 'Classée', 'V', '26:19', '—'], ['10/11', 'Ahri', 'Scrim vs BDS Academy · G2', 'V', '29:47', 'review faite']];
const recRow = ([d, c, t, r, du, rv]) => `<div class="row" style="gap:10px"><span class="d" style="width:40px">${d}</span>${cp(c)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${t}</b></span><span class="res ${r === 'V' ? 'v' : 'd'}">${r}</span><span class="note" style="width:44px">${du}</span><span class="note w" style="width:84px;text-align:right">${rv}</span></div>`;
const BANNER = `<div class="ban"><span class="ic">⏺</span><div style="flex:1;min-width:0"><b class="t">Le patch 16.24 arrive : 12 replays du 16.23 ne seront plus lisibles. Les garder en vidéo ?</b><p class="note" style="margin-top:2px">Ascend les relit dans le client LoL et les enregistre, comme une partie. Une vidéo reste lisible après chaque patch.<span class="w"> Le client installera le 16.24 à son prochain lancement.</span></p></div><span class="btn p">Choisir les replays</span><span class="btn q">Plus tard</span><span class="note w" style="text-decoration:underline">Pas pour ce patch</span></div>`;
const S1 = `${PH('Enregistrements', 'Tes parties enregistrées et tes replays')}
${tabs(['Vidéos', 'Replays (.rofl)'], 0)}${BANNER}
<div class="band" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div><span class="l">16.23 · patch actuel</span><div class="mid" style="color:${T.goldB}">12 replays</div><span class="s">5 du client · 4 extérieurs · 3 sessions</span></div><div><span class="l">16.22</span><div class="mid">9 vidéos</div><span class="s">tous gardés le 19/11</span></div><div><span class="l">16.21</span><div class="mid">6 vidéos</div><span class="s">3 replays supprimés</span></div><div style="display:flex;flex-direction:column;justify-content:center;gap:6px"><span class="l" style="display:flex;align-items:center;gap:8px">Prévenir avant chaque patch ${tgl(1)}</span><span class="s">un replay se relit seulement sur son patch</span></div></div>
<div class="g fill"><div class="s12 col">${card('Vidéos récentes <small>la plus récente en haut</small>', fitList(RECS.map(recRow), '+N vidéos plus anciennes'), '', 'grow')}</div></div>`;

// ---------------------------------------------------------------- 2. liste des replays concernés
const rpRow = ([c, t, s, d, du, st]) => `<div class="row" style="gap:10px;padding:6px 6px;${st ? 'opacity:.55' : ''}">${cb(!st, st)}${cp(c)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${t}</b></span>${src(s)}<span class="note w" style="width:40px">${d}</span><span class="note" style="width:44px;text-align:right">${du}</span><span class="stt" style="width:96px;text-align:right;${st ? 'color:' + T.win : 'color:' + T.low}">${st ? '✓ déjà en vidéo' : 'à garder'}</span></div>`;
const S2 = `${PH('Garder en vidéo', 'Patch 16.23 · avant l’arrivée du 16.24', `<span class="btn q s">‹ Enregistrements</span>`)}
<div class="bar">${seg(['Toutes les sources · 14', 'Replays du client · 5', 'Replays extérieurs · 4', 'Sessions d’équipe · 5'], 0)}<span class="r"><span class="lab">Tout cocher</span><span class="cb on"></span></span></div>
<div class="g fill"><div class="s8 col">${card('Replays du 16.23 <small>12 à garder · 2 déjà en vidéo</small>', `<div class="tall2">${RP.map(rpRow).join('')}</div>`, '', 'grow')}</div>
<div class="s4 col">${card('Enregistrement', `<div class="dlw tall">${[['Replays cochés', '12'], ['· Replays du client', '5 · 2 h 22'], ['· Replays extérieurs', '4 · 2 h 10'], ['· Sessions d’équipe', '3 · 1 h 30'], ['Temps estimé', '6 h 02'], ['Espace disque', '≈ 11 Go'], ['Qualité', '1080p · 60 i/s'], ['Fin estimée', 'ce soir vers 02:10']].map(([l, v]) => `<div class="row"><span class="note" style="flex:1">${l}</span><b>${v}</b></div>`).join('')}</div>
<p class="note" style="margin:8px 0">Chaque replay se lit en temps réel, du début à la fin. Le client LoL reste occupé pendant ce temps : pas de partie possible.</p>
<div class="rowp" style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><span class="cb on"></span><span style="flex:1">Mettre en pause si je lance une partie</span></div>
<div class="rowp" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><span class="cb"></span><span style="flex:1">Mettre le PC en veille à la fin</span></div>
<span class="btn p" style="justify-content:center;text-align:center">⏺ Lancer l’enregistrement (12)</span>`, '', 'grow')}</div></div>`;

// ---------------------------------------------------------------- 3. file en cours
const QS = [['Jinx', 'Classée · Jinx', 'c', 'ok', '31:20'], ['Ahri', 'Scrim vs Karmine Academy · G1', 't', 'ok', '28:20'], ['Orianna', 'Scrim vs Karmine Academy · G3', 't', 'run', '34:40'], ['KSante', 'Nexus Cup · finale · G1', 'e', '', '31:20'], ['Gnar', 'Nexus Cup · finale · G2', 'e', '', '38:05'], ['KSante', 'Nexus Cup · finale · G3', 'e', '', '27:42'], ['Jax', 'Nexus Cup · finale · G4', 'e', '', '33:10'], ['Kaisa', 'Classée · Kai’Sa', 'c', '', '26:48'], ['Syndra', 'Flex · Soirée flex à 5 · G1', 't', '', '30:31'], ['Taliyah', 'Flex · Soirée flex à 5 · G2', 't', '', '24:55'], ['Varus', 'Classée · Varus', 'c', '', '33:02'], ['Xayah', 'Classée · Xayah', 'c', '', '22:16']];
const qRow = ([c, t, s, st, du], i) => `<div class="row" style="gap:10px;padding:6px 6px;${st === 'run' ? `background:${T.gold}1A;box-shadow:inset 2px 0 0 ${T.gold}` : ''}"><span class="note" style="width:20px">${i + 1}</span>${cp(c)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${t}</b></span><span class="w">${src(s)}</span><span class="note" style="width:44px;text-align:right">${du}</span><span class="stt" style="width:86px;text-align:right;color:${st === 'ok' ? T.win : st === 'run' ? T.goldB : T.low}">${st === 'ok' ? '✓ gardée' : st === 'run' ? '⏺ en cours' : 'en attente'}</span></div>`;
const S3 = `${PH('Garder en vidéo', 'Patch 16.23 · 3 sur 12', `<span class="btn q">⏸ Pause</span><span class="btn q">Annuler la file</span>`)}
<div class="warn"><b style="color:${T.grave}">Ne joue pas pendant l’enregistrement.</b> Le client LoL lit le replay en plein écran ; Ascend met la file en pause si tu lances une partie ou si tu fermes le replay.</div>
<div class="g fill"><div class="s7 col"><section class="card grow"><header><h3>Scrim vs Karmine Academy · G3 <small>Session d’équipe · 02/12 · Orianna</small></h3><span class="r">${src('t')}</span></header>
<div class="prev" style="background-image:linear-gradient(180deg,#0006,#000a),url(${SPL('Orianna', 0)})"><span class="rec">● REC</span><span class="note" style="position:absolute;left:12px;bottom:10px;color:${T.hi}">Lecture dans le client LoL · aperçu</span></div>
<div style="display:flex;align-items:baseline;gap:10px;margin-top:10px"><span class="mid">12:40</span><span class="note">sur 34:40</span><span class="note" style="margin-left:auto">ce replay : encore 22 min</span></div><div class="pg" style="margin-top:6px"><span style="width:37%"></span></div>
<div class="g" style="grid-template-columns:repeat(3,minmax(0,1fr));margin-top:12px">${[['File', '3 sur 12'], ['Reste au total', '5 h 19'], ['Fin estimée', 'vers 02:10']].map(([l, v]) => `<div class="kv"><span class="l">${l}</span><b style="color:${T.hi};font-size:16px">${v}</b></div>`).join('')}</div></section></div>
<div class="s5 col">${card('File <small>dans l’ordre</small>', `<div class="tall2">${QS.map(qRow).join('')}</div>`, '', 'grow')}</div></div>`;

// ---------------------------------------------------------------- 4. fin
const DONE = [['Jinx', 'Classée · Jinx', 'c', 'Historique › partie du 02/12'], ['Ahri', 'Scrim vs Karmine Academy · G1', 't', 'Fiche de session Scrim 02/12 · G1'], ['Orianna', 'Scrim vs Karmine Academy · G3', 't', 'Fiche de session Scrim 02/12 · G3'], ['KSante', 'Nexus Cup · finale · G1', 'e', 'Série Nexus Cup · finale · G1'], ['Gnar', 'Nexus Cup · finale · G2', 'e', 'Série Nexus Cup · finale · G2'], ['KSante', 'Nexus Cup · finale · G3', 'e', 'Série Nexus Cup · finale · G3'], ['Jax', 'Nexus Cup · finale · G4', 'e', 'Série Nexus Cup · finale · G4'], ['Kaisa', 'Classée · Kai’Sa', 'c', 'Historique › partie du 01/12'], ['Syndra', 'Flex · Soirée flex à 5 · G1', 't', 'Fiche de session Flex 30/11 · G1'], ['Varus', 'Classée · Varus', 'c', 'Historique › partie du 29/11'], ['Xayah', 'Classée · Xayah', 'c', 'Historique › partie du 28/11']];
const dRow = ([c, t, s, l]) => `<div class="row" style="gap:10px;padding:6px 6px"><b class="ok" style="width:14px">✓</b>${cp(c)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${t}</b><span class="note"> · <span class="w">rattachée à </span>${l}</span></span><span class="w">${src(s)}</span><span class="btn s">▶ Ouvrir</span></div>`;
const FAIL = `<div class="row" style="gap:10px;padding:6px 8px;background:${T.grave}14;box-shadow:inset 2px 0 0 ${T.grave}"><b style="width:14px;color:${T.grave}">!</b>${cp('Taliyah')}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>Flex · Soirée flex à 5 · G2</b><span class="note"> · le client a fermé le replay à 18:20<span class="w"> ; le 16.24 n’est pas encore installé</span></span></span><span class="w">${src('t')}</span><span class="btn p s">Réessayer</span><span class="btn q s">Ignorer</span></div>`;
const S4 = `${PH('Garder en vidéo', 'Patch 16.23 · terminé cette nuit à 02:04')}
<div class="band" style="grid-template-columns:repeat(4,minmax(0,1fr))"><div><span class="l">Vidéos gardées</span><div class="mid">11 sur 12</div><span class="s">rattachées à leur partie</span></div><div><span class="l">Échec</span><div class="mid" style="color:${T.grave}">1</div><span class="s">Flex à 5 · G2 : replay arrêté par le client</span></div><div><span class="l">Durée</span><div class="mid">5 h 37</div><span class="s">de lecture</span></div><div><span class="l">Espace utilisé</span><div class="mid">10,2 Go</div><span class="s">dossier Enregistrements</span></div></div>
<div class="bar"><span class="lab">Les .rofl du 16.23</span><span class="note w">ne se reliront plus après la mise à jour ; leurs stats restent dans Ascend</span><span class="r">${seg(['Les garder dans leur dossier', 'Les supprimer (≈ 1,1 Go)'], 0)}</span></div>
<div class="g fill"><div class="s12 col">${card('Vidéos gardées <small>chacune est rattachée à sa partie · 1 à refaire</small>', `<div class="tall2">${FAIL}${DONE.map(dRow).join('')}</div>`, '', 'grow')}</div></div>`;

// ---------------------------------------------------------------- 5. trop tard
const LATE = RP.filter((r) => !r[5]).map(([c, t, s, d, du]) => `<div class="row" style="gap:10px;padding:6px 6px;opacity:.6">${cp(c)}<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${t}</b></span><span class="w">${src(s)}</span><span class="note" style="width:44px;text-align:right">${du}</span><span class="stt" style="width:150px;text-align:right;color:${T.low}">plus lisible · stats gardées</span></div>`);
const S5 = `${PH('Enregistrements', 'Tes parties enregistrées et tes replays')}
${tabs(['Vidéos', 'Replays (.rofl)'], 1)}
<div class="ban" style="border-color:${T.grave}99;background:linear-gradient(90deg,${T.grave}1A,${T.panel} 60%)"><span class="ic" style="color:${T.grave}">⚠</span><div style="flex:1;min-width:0"><b class="t">Trop tard pour ces 12 replays : le client est déjà en 16.24.</b><p class="note" style="margin-top:2px">Le client LoL ne relit que le patch installé. Les vidéos ne peuvent plus être faites ; les stats de fin de partie de ces replays restent dans Ascend.</p></div><span class="btn q">Garder les .rofl</span><span class="btn q">Supprimer les .rofl</span></div>
<div class="bar"><span class="lab">La prochaine fois</span>${[['Prévenir avant chaque patch', 1], ['Lancer tout seul la nuit avant le patch', 0], ['Seulement mes sessions d’équipe', 0]].map(([l, on]) => `<span style="display:inline-flex;align-items:center;gap:8px;margin-left:10px">${tgl(on)}<span class="note" style="color:${on ? T.hi : T.low}">${l}</span></span>`).join('')}<span class="r note w">Laisse Ascend ouvert le jour du patch : il le voit arriver avant l’installation.</span></div>
<div class="g fill"><div class="s12 col">${card('Replays du 16.23 <small>12 · plus lisibles dans le client</small>', `<div class="tall2">${LATE.join('')}</div>`, '', 'grow')}</div></div>`;

const FRAMES = [['video-1-banniere', S1], ['video-2-liste', S2], ['video-3-file', S3], ['video-4-fin', S4], ['video-5-trop-tard', S5]];
const ONLY = process.argv[2] ? new RegExp(process.argv[2]) : null;
const b = await chromium.launch({ channel: 'msedge' });
const rep = [];
for (const [id, body] of FRAMES) for (const W of [1440, 1024, 1920]) {
  if (ONLY && !ONLY.test(id)) continue;
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page23(W, body));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html');
  await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1'); await p.waitForTimeout(150);
  const m = await p.evaluate(() => {
    const main = document.querySelector('main'), cards = [...main.querySelectorAll('.card,.band,.ban,.warn')].filter((c) => c.offsetParent);
    const bottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom));
    let inner = 0; for (const L of main.querySelectorAll('.fit')) { if (!L.offsetParent) continue; const vis = [...L.children].filter((c) => c.offsetParent); const last = vis.length ? Math.max(...vis.map((c) => c.getBoundingClientRect().bottom)) : L.getBoundingClientRect().top; inner = Math.max(inner, Math.round(L.getBoundingClientRect().bottom - last)); }
    const over = Math.max(0, main.scrollHeight - main.clientHeight, ...[...main.querySelectorAll('.card')].filter((c) => c.offsetParent).map((c) => c.scrollHeight - c.clientHeight));
    const wide = Math.max(0, ...[...main.querySelectorAll('.card,.ban,.bar')].filter((c) => c.offsetParent).map((c) => c.scrollWidth - c.clientWidth));
    return { gap: Math.round(innerHeight - bottom), inner, over, wide };
  });
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`${id} @${W}×${H}: vide en bas ${m.gap} px · vide max dans une liste ${m.inner} px · ${m.over > 1 ? 'DÉBORDE ' + m.over : 'sans scroll'}${m.wide > 1 ? ' · LARGEUR +' + m.wide : ''}`);
}
await b.close(); console.log(rep.join('\n'));
