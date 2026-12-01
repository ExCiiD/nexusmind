// v2/39 · Lot 14 (rev. 2) : les identités sont des mélanges v1 × v2, pas du neuf.
// v1 (avant 06300d5) : capitales condensées Big Shoulders, pseudo en or, fond texturé en volutes, panneaux bruns bordés
// de bronze, boutons or avec icône, nav avec icônes, niveau / XP / série, empreinte radar dorée, barre de forme.
// v2 : Sofia Sans en texte, casse de phrase, hiérarchie et espace, glyphes de gravité, thèmes, 5 blocs essentiels.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const sharp = require('sharp');
const DIR = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/';
const V = '16.23.1';
const SPLASH = 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ahri_0.jpg';
const ICON = (c) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${c}.png`;
const EMBLEM = 'https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem/emblem-emerald.png';
const SWIRL = '../../../../src/assets/ascend-bg-swirl-1.jpg';
const FONTS = '<link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@600;700;800;900&display=swap" rel="stylesheet">';

// lucide-style icons (stroke), 18 px
const I = {
  dash: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>', plan: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  sess: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/>', rev: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  ana: '<path d="M3 3v18h18M7 15l4-4 3 3 5-6"/>', lobby: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>', coll: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5M16 4a3 3 0 0 1 0 6M21 20c0-2.5-1.5-4-4-4.6"/>',
  coach: '<path d="M2 9 12 4l10 5-10 5zM6 11v5c3 2 9 2 12 0v-5"/>', trial: '<path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>',
  rec: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>', hist: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>', lab: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>', mgmt: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4"/>', tsess: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8M12 18v3"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>', spark: '<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>',
  play: '<path d="m7 4 13 8-13 8z" fill="currentColor"/>', flame: '<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3 0-5 1-8z"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>', quote: '<path d="M7 7h4v6c0 2-1 4-4 4M15 7h4v6c0 2-1 4-4 4"/>',
};
const ic = (k, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;

const MOMENTS = [['14:40', '??', 'fatale', 'Mort sans vision avant le dragon', '−1 450 g'], ['22:05', '?', 'grave', 'Baron lancé sans ward au pit', '−900 g'], ['9:12', '!', 'bon', 'Roam bot : first blood et plates', '+620 g']];
const NAV = [['Entraînement', [['dash', 'Tableau de bord', 1], ['plan', 'Mon plan', 0, '2 obj.'], ['sess', 'Session', 0, '●'], ['rec', 'Enregistrements', 0, 'Auto']]], ['Analyse', [['rev', 'Revue', 0, '2'], ['hist', 'Historique'], ['ana', 'Statistiques'], ['lab', 'Labo d’erreurs']]], ['Équipe', [['lobby', 'Lobby d’équipe'], ['mgmt', 'Management'], ['coach', 'Coaching'], ['coll', 'Stats collectives'], ['tsess', 'Sessions d’équipe'], ['trial', 'Essais']]]];
const AX = [['KDA', 62], ['CS/min', 45], ['Gold/min', 45], ['Dégâts/min', 66], ['KP', 75], ['First blood', 34], ['CS@15', 79], ['XP@15', 81], ['Gold@15', 20]];

const T = { ground: '#0D0A06', panel: 'rgba(28,20,12,.9)', raised: '#2A1D11', bronze: '#6B5330', line: '#3D2F1F', text: '#D9CDB8', low: '#A8987D', hi: '#F5E3BE', gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', fatale: '#F08A7E', grave: '#F0A860' };

function page(id) {
  const sev = (s) => ({ fatale: T.fatale, grave: T.grave, bon: T.win })[s];
  const B = id === 'b';
  const nav = NAV.map(([g, its]) => `<div class="ng">${g}</div>${its.map(([k, n, on, b]) => `<a class="nv${on ? ' on' : ''}">${ic(k)}<span>${n}</span>${b ? `<em${b === '●' ? ' class="dot"' : ''}>${b === '●' ? '' : b}</em>` : ''}</a>`).join('')}`).join('');
  const side = `<aside><div class="logo"><span class="lm">A</span>ASCEND</div><nav class="navc">${nav}</nav><div class="sys"><a class="nv">${ic('gear')}<span>Paramètres</span></a><a class="nv">${ic('help')}<span>Aide</span></a></div><div class="sfoot"><div class="lvl"><span>Niveau 10</span><span>225 / 351 XP</span></div><div class="xp"><i></i></div><div class="streak">${ic('flame', 15)} 4 jours de série</div><div class="me"><span class="av"></span><b>ExCiiD</b><small>Emerald II · mid</small></div></div></aside>`;

  const moments = MOMENTS.map(([t, g, s, l, c], i) => `<li style="--i:${i}"><span class="mt">${t}</span><span class="gl" style="color:${sev(s)}">${g}</span><span class="ml">${l}</span><span class="mc" style="color:${s === 'bon' ? T.win : T.text}">${c}</span><button class="clip">${ic('play', 11)} Clip</button></li>`).join('');
  const hero = `<section class="hero panel"><div class="splash" style="background-image:url(${SPLASH})"></div><div class="hcont">
    <div class="res">${B ? `<span class="bug"><b>D</b><i>26:44</i></span>` : `<span class="rw">Défaite</span>`}<span class="rmeta"><img src="${ICON('Ahri')}"> Ahri · mid · il y a 12 min</span><span class="streakb">${ic('flame', 14)} Série MVP · 3 sem.</span></div>
    <h2 class="ttl">Dernière partie</h2>
    <div class="kda"><b>6</b><i>/</i><b class="dd">5</b><i>/</i><b>8</b><span class="kd">KDA 2,8<br>7,1 CS/min</span></div>
    <p class="take">Le dragon de 14:40 t’a coûté la partie : tu es mort seul, sans vision, juste avant. C’est le moment à revoir.</p>
    <ul class="mom">${moments}</ul>
    <div class="hact"><button class="pri">${ic('play', 14)} Revoir la partie</button><a>Toutes tes parties ›</a></div></div></section>`;

  const rank = `<section class="blk panel rank"><div class="bh"><h3>Rang SoloQ</h3><a>Analyse ›</a></div>
  <div class="rk"><img class="emb" src="${EMBLEM}"><div><b class="tier">Émeraude II</b><div class="lp"><b>64</b> LP <em>+22 aujourd’hui</em></div></div></div>
  <div class="lpbar"><i style="width:64%"></i></div><div class="lpl"><span>36 LP avant Émeraude I</span><span class="form">${['V', 'V', 'D', 'V', 'D', 'V', 'V', 'D', 'V', 'V'].map((r) => `<i class="${r === 'V' ? 'w' : 'l'}"></i>`).join('')}</span></div></section>`;

  // radar: one shape, no list; the weakest axis named; value on hover (one shown)
  const R = 76, cx = 150, cy = 112, n = AX.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
  const ring = (v) => AX.map((_, i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
  const shape = AX.map(([, v], i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
  const weak = 8, [wx, wy] = pt(weak, AX[weak][1]);
  const radar = `<section class="blk panel foot"><div class="bh"><h3>Empreinte</h3><a>Détail ›</a></div>
  <div class="rad"><svg width="300" height="214" viewBox="0 0 300 214">
    ${[100, 66, 33].map((v) => `<polygon points="${ring(v)}" fill="none" stroke="${T.line}"/>`).join('')}
    ${AX.map((_, i) => { const [x, y] = pt(i, 100); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${T.line}"/>`; }).join('')}
    <polygon points="${shape}" fill="${T.gold}" fill-opacity=".22" stroke="${T.goldB}" stroke-width="1.6" style="filter:drop-shadow(0 0 6px ${T.gold}66)"/>
    ${AX.map(([l], i) => { const [x, y] = pt(i, 122); return `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" fill="${i === weak ? T.grave : T.low}" font-size="10.5" font-weight="${i === weak ? 700 : 400}">${l}</text>`; }).join('')}
    <circle cx="${wx}" cy="${wy}" r="4" fill="${T.grave}"/>
    <g transform="translate(${wx - 6} ${wy - 40})"><rect width="118" height="26" rx="4" fill="${T.raised}" stroke="${T.bronze}"/><text x="9" y="17" fill="${T.hi}" font-size="11.5">Gold@15 : 20<tspan fill="${T.low}"> / 100</tspan></text></g>
  </svg></div>
  <p class="weak">Ton point le plus faible : <b>Gold@15</b>. Survole un axe pour sa valeur.</p></section>`;

  const goal = `<section class="blk panel goal"><div class="bh"><h3>${ic('target', 16)} Ton objectif</h3><a>Mon plan ›</a></div>
  <p class="gt">Aucune mort sans vision après 15:00</p>
  <div class="steps">${[1, 1, 0, 1, null].map((s) => `<span class="${s === 1 ? 'ok' : s === 0 ? 'ko' : 'todo'}">${s === 1 ? '✓' : s === 0 ? '✕' : ''}</span>`).join('')}<b>3 / 5</b></div>
  <button class="sec2">${ic('play', 12)} Continuer la session</button></section>`;
  const next = `<section class="blk panel next"><div class="bh"><h3>${ic('cal', 16)} Prochain scrim</h3><a>Planning ›</a></div>
  <div class="nx"><div class="when"><b>Mar.</b><span>13:37</span></div><div><b class="vs">vs Karmine Academy</b><small>4 joueurs sur 5 dispo</small></div></div>
  <div class="rsvp"><button class="yes">Je serai là</button><button>Je ne peux pas</button></div></section>`;
  const assistant = `<section class="blk panel tip asst"><div class="bh"><h3>${ic('spark', 16)} Bilan de la semaine</h3><a>Analyse ›</a></div>
  <p class="bil"><b>12 parties</b>, 7 victoires (58 %), 5 revues. La semaine d’avant : 44 %.</p>
  <div class="evo"><span class="eh">Plus grandes évolutions</span>${[['Winrate', '50,6 %', '57,2 %', '+6,6 pts'], ['Kill participation', '53,4 %', '60,3 %', '+7,0 pts'], ['Vision / min', '1,75', '1,98', '+0,23']].map(([l, a, b, d]) => `<div class="er"><span>${l}</span><s>${a}</s><span class="ar">→</span><b>${b}</b><em>▲ ${d}</em></div>`).join('')}</div>
  <p class="focus">${ic('target', 14)} Focus : « Mort avant un objectif », 6 parties sur 15. <a>En faire mon objectif ›</a></p></section>`;
  const tip = `<section class="blk panel tip"><div class="bh"><h3>${ic('quote', 16)} Conseil du coach</h3><span class="who">ExCiiD</span></div>
  <p class="tq">Pose une ward 60 s avant chaque objectif et attends ton jungler : tu meurs 2 fois sur 3 en arrivant seul.</p>
  <button class="sec2">En faire mon objectif</button></section>`;

  const header = `<header class="top"><div><h1>Bon retour, <span>ExCiiD</span></h1><p>Session de ce soir : 4 parties · 60 % de victoires sur tes 10 dernières.</p></div><div class="rec"><i></i>Enregistreur prêt</div></header>`;
  const links = `<footer class="deep"><a>Toutes tes stats → Analyse</a><a>Stats de l’équipe → Stats collectives</a><a>Erreurs qui reviennent → Labo d’erreurs</a></footer>`;

  const css = `*{box-sizing:border-box;margin:0}body{background:${T.ground};color:${T.text};font:15px/1.45 "Sofia Sans",system-ui;width:1440px;-webkit-font-smoothing:antialiased}
button{font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:7px}a{color:inherit;text-decoration:none}
.app{display:flex;height:900px;overflow:hidden;position:relative;isolation:isolate}
.app::before{content:"";position:absolute;inset:0;z-index:-1;background:url(${SWIRL}) center/cover;filter:brightness(.42) saturate(.8)}
.app::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,${T.ground}ee 0,${T.ground}99 40%,${T.ground}cc 100%)}
aside{width:228px;flex:none;padding:20px 12px 14px;display:flex;flex-direction:column;gap:1px;background:rgba(13,10,6,.78);border-right:1px solid ${T.line}}
.logo{display:flex;align-items:center;gap:10px;font:800 22px "Big Shoulders Display";color:${T.hi};letter-spacing:.04em;margin:0 12px 14px}.lm{font:900 26px "Big Shoulders Display";color:${T.gold}}
.navc{margin:auto 0;display:flex;flex-direction:column;gap:3px}.ng{font-size:12px;color:${T.low};margin:12px 14px 4px}.ng:first-child{margin-top:0}.sys{border-top:1px solid ${T.line};padding-top:8px;display:flex;flex-direction:column;gap:2px}
.nv{display:flex;align-items:center;gap:12px;padding:7px 14px;border-radius:6px;color:${T.text};font-size:14.5px}.nv svg{color:${T.low};flex:none}.nv span{flex:1}.nv em{font-style:normal;font-size:11.5px;color:${T.low};border:1px solid ${T.line};border-radius:4px;padding:0 5px}.nv em.dot{width:7px;height:7px;border-radius:4px;background:${T.win};border:0;padding:0}
.nv.on{background:linear-gradient(90deg,${T.gold}26,transparent);color:${T.hi};font-weight:600;box-shadow:inset 2px 0 0 ${T.gold}}.nv.on svg{color:${T.gold}}
.sfoot{padding:10px 12px 0;border-top:1px solid ${T.line};display:flex;flex-direction:column;gap:6px}.lvl{display:flex;justify-content:space-between;font-size:12.5px;color:${T.low}}.lvl span:first-child{color:${T.hi};font-weight:600}
.xp{height:5px;border-radius:3px;background:${T.raised}}.xp i{display:block;width:64%;height:100%;border-radius:3px;background:linear-gradient(90deg,${T.gold},${T.goldB})}
.streak{display:flex;align-items:center;gap:6px;font-size:13px;color:${T.goldB}}.me{display:grid;grid-template-columns:30px 1fr;column-gap:10px;margin-top:4px}.av{grid-row:span 2;width:30px;height:30px;border-radius:15px;background:linear-gradient(135deg,#4a3d58,#2a1d11);box-shadow:0 0 0 2px ${T.win}}.me b{color:${T.hi};font-size:13.5px}.me small{font-size:11.5px;color:${T.low}}
main{flex:1;min-width:0;padding:24px 32px 18px;display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);grid-template-rows:auto minmax(0,.74fr) minmax(0,1.26fr) auto auto;gap:14px 18px}
.top{grid-column:1/3;display:flex;align-items:flex-end}.top h1{font:800 34px/1 "Big Shoulders Display";letter-spacing:.02em;text-transform:uppercase;color:${T.hi}}.top h1 span{color:${T.gold}}.top p{color:${T.low};font-size:14px;margin-top:6px}.rec{margin-left:auto;font-size:13px;color:${T.low}}.rec i{display:inline-block;width:8px;height:8px;border-radius:4px;background:${T.win};margin-right:7px}
.panel{background:${T.panel};border:1px solid ${T.bronze}88;border-radius:10px;box-shadow:inset 0 1px 0 ${T.goldB}14}
.hero{grid-column:1;grid-row:2/4;position:relative;overflow:hidden}.splash{position:absolute;inset:0;background-size:cover;background-position:72% 18%;-webkit-mask:linear-gradient(90deg,transparent 22%,#000 72%);mask:linear-gradient(90deg,transparent 22%,#000 72%);filter:saturate(.85) brightness(.6) sepia(.15);animation:push 14s ease-out both}
.hcont{position:relative;height:100%;padding:22px 26px;display:flex;flex-direction:column;gap:9px;background:linear-gradient(90deg,rgba(28,20,12,.96) 40%,transparent 80%)}
.res{display:flex;align-items:center;gap:12px}.rmeta{display:flex;align-items:center;gap:8px;font-size:14px}.rmeta img{width:26px;height:26px;border-radius:50%;box-shadow:0 0 0 1.5px ${T.bronze}}
.streakb{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:${T.goldB};border:1px solid ${T.gold}66;border-radius:20px;padding:3px 10px;background:${T.gold}14}
.rw{font:700 13.5px "Sofia Sans";color:${T.fatale};border:1px solid ${T.fatale};border-radius:4px;padding:2px 10px}
.ttl{font:800 15px "Big Shoulders Display";letter-spacing:.06em;text-transform:uppercase;color:${T.low}}
.kda{display:flex;align-items:baseline;gap:5px;font-family:"Big Shoulders Display";color:${T.hi};font-variant-numeric:tabular-nums}.kda b{font-size:68px;line-height:.85;font-weight:800}.kda i{font-style:normal;font-size:40px;color:${T.low}}.kda .dd{color:${T.fatale}}.kd{font:500 13.5px "Sofia Sans";color:${T.low};margin-left:14px;line-height:1.35}
.take{max-width:470px;font-size:15.5px;color:${T.hi}}
.mom{list-style:none;padding:2px 12px;margin:auto 0 0 -12px;max-width:580px;background:rgba(13,10,6,.72);border-radius:6px}.mom li{display:grid;grid-template-columns:44px 26px 1fr auto auto;align-items:center;gap:10px;padding:8px 0;border-top:1px solid ${T.line};animation:in .4s cubic-bezier(.2,.7,.2,1) both;animation-delay:calc(.35s + var(--i)*.07s)}.mom li:first-child{border-top:0}
.mt{font-variant-numeric:tabular-nums;color:${T.low};font-size:14px}.gl{font:800 17px "Big Shoulders Display"}.ml{color:${T.hi};font-size:14.5px}.mc{font-variant-numeric:tabular-nums;font-size:14px}
.clip{background:${T.gold}14;border:1px solid ${T.gold}77;color:${T.goldB};border-radius:5px;padding:3px 9px;font-size:12.5px;font-weight:600}
.hact{display:flex;align-items:center;gap:18px}.pri{background:linear-gradient(180deg,${T.goldB},${T.gold});color:#1a1006;border:0;border-radius:6px;padding:9px 18px;font-weight:700;font-size:14px;box-shadow:0 0 0 1px #8a6a2c,0 4px 14px ${T.gold}33}.hact a,.bh a,.bh .who{color:${T.low};font-size:13px}
.blk{padding:14px 18px;display:flex;flex-direction:column;gap:9px;min-height:0}.bh{display:flex;align-items:center}.bh h3{display:flex;align-items:center;gap:8px;font:800 16px "Big Shoulders Display";letter-spacing:.05em;text-transform:uppercase;color:${T.hi}}.bh h3 svg{color:${T.gold}}.bh a,.bh .who{margin-left:auto}
.rank{grid-column:2;grid-row:2}.rk{display:flex;align-items:center;gap:12px}.emb{width:58px;height:58px;object-fit:cover;transform:scale(2.1)}.tier{font:800 24px "Big Shoulders Display";color:${T.hi};letter-spacing:.02em}.lp{font-size:14px;color:${T.low}}.lp b{font:800 18px "Big Shoulders Display";color:${T.hi}}.lp em{font-style:normal;font-weight:600;color:${T.win};margin-left:6px}
.lpbar{height:6px;border-radius:3px;background:${T.raised}}.lpbar i{display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,${T.gold},${T.goldB});box-shadow:0 0 8px ${T.gold}66;animation:grow .9s .3s cubic-bezier(.2,.7,.2,1) both;transform-origin:left}
.lpl{display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:${T.low}}.form{display:flex;gap:3px}.form i{width:9px;height:14px;border-radius:2px}.form .w{background:${T.win}}.form .l{background:${T.fatale}}
.foot{grid-column:2;grid-row:3}.rad{display:flex;justify-content:center;margin:-8px 0 -10px}.weak{font-size:13.5px;color:${T.low}}.weak b{color:${T.grave}}
.trio{grid-column:1/3;grid-row:4;display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,.9fr) minmax(0,1.3fr);gap:18px}
.bil{font-size:14px;color:${T.text}}.bil b{color:${T.hi}}.evo{display:flex;flex-direction:column;gap:3px}.eh{font-size:12px;color:${T.low};margin-bottom:1px}.er{display:grid;grid-template-columns:1fr auto auto auto 82px;gap:8px;align-items:baseline;font-size:13.5px;font-variant-numeric:tabular-nums}.er span:first-child{color:${T.text}}.er s{color:${T.low};text-decoration-color:${T.low}88}.er .ar{color:${T.low}}.er b{color:${T.hi}}.er em{font-style:normal;font-weight:600;color:${T.win};text-align:right}
.focus{display:flex;align-items:center;gap:6px;font-size:13px;color:${T.low};margin-top:auto}.focus svg{color:${T.gold};flex:none}.focus a{color:${T.goldB};margin-left:auto;white-space:nowrap}
.gt{font:700 16.5px/1.3 "Sofia Sans";color:${T.hi}}.steps{display:flex;gap:6px;align-items:center}.steps span{width:28px;height:28px;border-radius:6px;display:grid;place-items:center;font-size:13px;font-weight:700}.steps .ok{background:${T.win};color:${T.ground}}.steps .ko{border:1px solid ${T.fatale};color:${T.fatale}}.steps .todo{border:1px dashed ${T.bronze}}.steps b{margin-left:8px;font:800 18px "Big Shoulders Display";color:${T.hi}}
.sec2{align-self:flex-start;background:none;border:1px solid ${T.gold};color:${T.goldB};border-radius:6px;padding:6px 13px;font-weight:600;font-size:13.5px;margin-top:auto}
.nx{display:flex;gap:12px;align-items:center}.when{display:flex;flex-direction:column;align-items:center;padding:4px 12px;border:1px solid ${T.bronze};border-radius:6px;background:${T.raised}}.when b{font:700 12px "Sofia Sans";color:${T.low}}.when span{font:800 22px "Big Shoulders Display";color:${T.hi}}.vs{font:800 19px "Big Shoulders Display";color:${T.hi};display:block;letter-spacing:.02em}.nx small{font-size:13px;color:${T.low}}
.rsvp{display:flex;gap:8px;margin-top:auto}.rsvp button{background:none;border:1px solid ${T.line};color:${T.text};border-radius:6px;padding:6px 12px;font-size:13.5px}.rsvp .yes{border-color:${T.win};color:${T.win};font-weight:600}
.tq{font-size:14.5px;color:${T.hi}}
.deep{grid-column:1/3;grid-row:5;display:flex;gap:28px;font-size:13.5px;color:${T.low}}
@keyframes push{from{transform:scale(1.08)}to{transform:scale(1)}}@keyframes in{from{opacity:0;transform:translateX(-10px)}}@keyframes grow{from{transform:scaleX(0)}}`;

  // B × v1: broadcast cuts and score bug, softened, on the same v1 gold and texture
  const cssB = `.panel{border-radius:0;clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,0 100%)}
.hero{clip-path:polygon(0 0,100% 0,100% calc(100% - 24px),calc(100% - 24px) 100%,0 100%)}.hero::before{content:"";position:absolute;left:0;top:0;bottom:0;width:5px;background:${T.fatale};z-index:3}
.bug{display:flex;font:800 20px "Big Shoulders Display";clip-path:polygon(0 0,100% 0,calc(100% - 11px) 100%,0 100%)}.bug b{background:${T.fatale};color:#160604;padding:3px 13px}.bug i{font-style:normal;background:${T.hi};color:${T.ground};padding:3px 20px 3px 11px}
.ttl{font-size:30px;color:${T.hi};letter-spacing:.03em;animation:wipe .45s cubic-bezier(.7,0,.2,1) both}.ttl::after{content:" · défaite";color:${T.fatale}}
.mom li{border-top:0;background:linear-gradient(90deg,${T.raised},transparent);margin:3px 0;padding:6px 10px;clip-path:polygon(0 0,100% 0,calc(100% - 9px) 100%,0 100%)}.mom{background:none;padding:0;margin-left:0}
.pri,.sec2,.clip,.rsvp button,.steps span,.when{border-radius:0}.pri{clip-path:polygon(0 0,100% 0,calc(100% - 10px) 100%,0 100%);padding-right:26px}
.lpbar,.lpbar i,.xp,.xp i{border-radius:0}.lpbar{height:8px}
@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}`;
  const title = id === 'a' ? 'A × v1 · Cendre et or' : 'B × v1 · Broadcast doré';
  const heroB = B ? hero.replace('<h2 class="ttl">Dernière partie</h2>', '<h2 class="ttl">Dernière partie</h2>') : hero;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Tableau de bord · ${title}</title>${FONTS}<style>${css}${B ? cssB : ''}</style></head><body><div class="app">${side}<main>${header}${heroB}${rank}${radar}<div class="trio">${goal}${next}${assistant}</div>${links}</main></div></body></html>`;
}

const b = await chromium.launch({ channel: 'msedge' });
const files = { a: '39-dashboard-a-cendre-or', b: '39-dashboard-b-broadcast' };
for (const id of ['a', 'b']) {
  const f = DIR + files[id]; writeFileSync(f + '.html', page(id));
  const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await pg.goto('file:///' + f + '.html'); await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(1800);
  await pg.screenshot({ path: f + '.png' }); await pg.close();
}
// v1 / v2 / blend side by side, same screen
const S = 'C:/Users/ariso/AppData/Local/Temp/claude/d69cb8d6dfcc73a2/51f5e676-0f51-4606-85aa-a2f567004204/scratchpad/dash/';
const W = 700, H = 438;
const v1 = await sharp(S + 'v1/riot-1.png').resize(W, H, { fit: 'contain', background: '#0D0A06' }).png().toBuffer();
const v2 = await sharp(S + 'now.png').extract({ left: 0, top: 0, width: 1440, height: 900 }).resize(W, H).png().toBuffer();
const bl = await sharp(DIR + files.a + '.png').resize(W, H).png().toBuffer();
const lab = (t, s) => Buffer.from(`<svg width="${W}" height="70" xmlns="http://www.w3.org/2000/svg"><text x="0" y="30" fill="#F5E3BE" font-family="Bahnschrift, Segoe UI" font-size="24" font-weight="700">${t}</text><text x="0" y="56" fill="#A8987D" font-family="Segoe UI" font-size="14">${s}</text></svg>`);
const G = 28, PW = W * 3 + G * 4, PH = 70 + H + G * 3;
await sharp({ create: { width: PW, height: PH, channels: 4, background: '#0D0A06' } }).composite([
  { input: lab('v1 (26/11)', 'Âme : capitales condensées, or, volutes, icônes, XP — mais 12 blocs, chiffres partout'), left: G, top: G },
  { input: v1, left: G, top: G + 70 },
  { input: lab('v2 (aujourd’hui)', 'Lisible, hiérarchisé, thèmes — mais générique, « corporate »'), left: G * 2 + W, top: G },
  { input: v2, left: G * 2 + W, top: G + 70 },
  { input: lab('Mélange A × v1', 'L’âme de v1 sur la lisibilité de v2 : 6 blocs, tout à l’écran'), left: G * 3 + W * 2, top: G },
  { input: bl, left: G * 3 + W * 2, top: G + 70 },
]).png().toFile(DIR + '39-dashboard-v1-v2-melange.png');
await b.close(); console.log('ok');
