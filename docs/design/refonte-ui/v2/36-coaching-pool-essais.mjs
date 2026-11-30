// v2/36 · Coaching › Champion Pool : le pool des joueurs en essai, un emplacement par rôle.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const T = require('D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/themes-v3/themes-v3.json').or.tokens;
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/36-coaching-pool-essais';
const V = '16.23.1';
const ICON = (id) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${id}.png`;
const TC = { main: '#E0B054', comfort: '#6FA0D8', new: '#5BC8AF', flex: '#B99AE0', learning: '#8A8072' };

const side = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby', 'Sessions d’équipe', 'Management', 'Coaching', 'Essais']]];
const shell = (main) => `<div class="app"><aside><div class="logo"><b>A</b>&nbsp; Ascend</div>${side.map(([g, its]) => `<div class="g">${g}</div>${its.map((i) => `<div class="it${i === 'Coaching' ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside><main>
<div class="ph"><h1>Coaching</h1><div class="rec"><i></i>Enregistreur prêt</div></div>
<div class="tabs"><span>Joueurs</span><span class="on">Champion Pool</span><span>VOD</span><span>Draft</span><span>Rapports</span></div>${main}</main></div>`;

// ---------------------------------------------------------------- pieces
const ava = (ini, c = T.raised) => `<span class="ava" style="background:${c}">${ini}</span>`;
const roster = [['Brann', 'Top', '2 main · 4 comfort'], ['Vey', 'Jungle', '3 main · 2 comfort'], ['Kaelis', 'Mid', '2 main · 5 comfort · 1 new'], ['Oskr', 'ADC', '3 main · 3 comfort'], ['Mila', 'Support', '2 main · 3 comfort']];
const rosterRow = (on) => `<div class="grp"><span class="gl">Roster</span><div class="rrow">${roster.map(([n, r, c]) => `<div class="rc${n === on ? ' on' : ''}">${ava(n.slice(0, 2).toUpperCase())}<span><b>${n}</b><small>${r} · ${c}</small></span></div>`).join('')}</div></div>`;

// slot: { role, kind: 'one'|'many'|'none'|'invited', name, sub, counts, others }
function slot(s, on) {
  if (s.kind === 'none') return `<div class="slot empty"><span class="role">${s.role}</span><div class="ph2">Aucun joueur en essai</div><a>Ajouter un candidat ›</a></div>`;
  return `<button class="slot${on ? ' on' : ''}"><span class="role">${s.role}${s.others ? `<em>${s.others + 1} en essai</em>` : ''}</span>
  <span class="who">${ava(s.name.slice(0, 2).toUpperCase(), on ? T.sidebarActive : T.raised)}<span><b>${s.name}</b><small>${s.sub}</small></span></span>
  <span class="cnt">${s.counts}</span><span class="chg">${s.others ? 'Changer ▾' : 'Choisir ▾'}</span></button>`;
}
const SLOTS = [
  { role: 'Top', kind: 'invited', name: 'Brisk#EUW', sub: 'Invité · pas encore joué', counts: 'Pool SoloQ · 2 main · 3 comfort' },
  { role: 'Jungle', kind: 'none' },
  { role: 'Mid', kind: 'many', name: 'Saphir#EUW', sub: 'En essai · 3 parties', counts: '1 main · 3 comfort · 2 new', others: 1 },
  { role: 'ADC', kind: 'one', name: 'Talon#7781', sub: 'En essai · 6 parties', counts: '2 main · 3 comfort · 1 new' },
  { role: 'Support', kind: 'none' },
];
const trialRow = (on) => `<div class="grp"><span class="gl">Joueurs en essai <i>· clique un rôle pour changer la personne à voir</i></span><div class="srow">${SLOTS.map((s) => slot(s, s.role === on)).join('')}</div></div>`;

// champion tile like ChampionPoolBoard
const tile = ([id, name, g, wr, kda, extra], tier) => `<div class="tile"><img src="${ICON(id)}" style="border-color:${TC[tier]}"><span class="tb"><b>${name}</b>${extra ? `<em style="border-color:${extra[1]};color:${extra[1]}">${extra[0]}</em>` : ''}<small>${g} parties · ${wr} % · ${kda} KDA</small><span class="wr"><i style="width:${wr}%;background:${wr >= 55 ? T.win : wr >= 48 ? T.textLow : T.grave}"></i></span></span></div>`;
const POOL = {
  main: [['Jinx', 'Jinx', 18, 61, '4,1', ['équipe 3', T.accent]], ['Kaisa', 'Kai’Sa', 12, 58, '3,6', ['équipe 2', T.accent]]],
  comfort: [['Ezreal', 'Ezreal', 7, 57, '3,2', ['équipe 1', T.accent]], ['Xayah', 'Xayah', 5, 60, '3,9'], ['Caitlyn', 'Caitlyn', 4, 50, '2,7']],
  new: [['Smolder', 'Smolder', 3, 67, '4,4']],
};
const lane = (tier, list) => `<div class="lane"><div class="lh"><span style="background:${TC[tier]}"></span>${tier}<small>${list.length}</small></div><div class="tiles">${list.map((c) => tile(c, tier)).join('')}</div></div>`;
const dist = `<div class="card dist"><div class="dh"><span>Répartition des parties</span><span>Top 3 : 76 %</span></div><div class="bar">${[[18, 'main'], [12, 'main'], [7, 'comfort'], [5, 'comfort'], [4, 'comfort'], [3, 'new']].map(([g, t]) => `<i style="flex-grow:${g};background:${TC[t]}"></i>`).join('')}</div><div class="leg"><span><i style="background:${TC.main}"></i>main 61 %</span><span><i style="background:${TC.comfort}"></i>comfort 33 %</span><span><i style="background:${TC.new}"></i>new 6 %</span></div></div>`;
const head = (cmp) => `<div class="bh"><div><h2>Talon#7781 <span class="badge">En essai · ADC</span></h2><p>60 derniers jours : 43 parties SoloQ + 6 avec l’équipe (4 flex, 2 scrims) · « équipe n » = parties jouées avec vous</p></div>
<div class="acts"><button class="tog${cmp ? ' on' : ''}"><i></i>Comparer avec Oskr <small>(ADC titulaire)</small></button><a>Fiche d’essai ›</a></div></div>`;
const board = `${head(false)}${dist}${lane('main', POOL.main)}${lane('comfort', POOL.comfort)}${lane('new', POOL.new)}<div class="lane fold"><div class="lh"><span style="background:${TC.learning}"></span>learning<small>2 · replié</small></div></div>`;

// compare view
const CMP = [['Jinx', 'Jinx', [18, 61], [22, 55], 'both'], ['Kaisa', 'Kai’Sa', [12, 58], [9, 52], 'both'], ['Ezreal', 'Ezreal', [7, 57], [14, 50], 'both'], ['Xayah', 'Xayah', [5, 60], null, 'new'], ['Smolder', 'Smolder', [3, 67], null, 'new'], ['Caitlyn', 'Caitlyn', [4, 50], null, 'new'], ['Varus', 'Varus', null, [16, 59], 'inc'], ['Ashe', 'Ashe', null, [8, 63], 'inc']];
const cell = (v) => (v ? `<b>${v[0]}</b> parties · <span style="color:${v[1] >= 55 ? T.win : v[1] >= 48 ? T.text : T.grave}">${v[1]} %</span>` : `<span class="dim">—</span>`);
const cmpView = `${head(true)}<div class="cmpsum"><div><b>3</b><span>en commun</span><small>Jinx, Kai’Sa, Ezreal</small></div><div class="plus"><b>+3</b><span>qu’il apporte</span><small>Xayah, Smolder, Caitlyn</small></div><div><b>2</b><span>qu’Oskr joue seul</span><small>Varus, Ashe</small></div></div>
<table class="cmp"><thead><tr><th>Champion</th><th>Talon (essai)</th><th>Oskr (titulaire)</th><th></th></tr></thead><tbody>${CMP.map(([id, n, a, b, k]) => `<tr><td><img src="${ICON(id)}">${n}</td><td>${cell(a)}</td><td>${cell(b)}</td><td>${k === 'new' ? `<span class="tag plus">apporte</span>` : k === 'inc' ? `<span class="tag">Oskr seul</span>` : ''}</td></tr>`).join('')}</tbody></table>
<p class="note">Pour le draft : avec Talon, l’équipe garde Jinx, Kai’Sa et Ezreal, gagne Xayah et Smolder, perd Varus et Ashe.</p>`;

// picker over the Mid slot
const picker = `<div class="pick"><div class="pt">Mid · qui voir ?</div>
<div class="po on">${ava('SA', T.sidebarActive)}<span><b>Saphir#EUW</b><small>En essai depuis le 22 nov. · 3 parties avec l’équipe</small></span><i>✓</i></div>
<div class="po">${ava('KI')}<span><b>Kirin#EUW</b><small>Invité le 28 nov. · pas encore joué : pool SoloQ seulement</small></span></div>
<div class="sep"></div><div class="po lite">Le titulaire, Kaelis, est dans Roster</div></div>`;

const css = `*{box-sizing:border-box}body{margin:0;background:${T.ground};color:${T.text};font:14px "Segoe UI",system-ui,sans-serif;width:1440px}
.app{display:flex}aside{width:232px;background:${T.sidebar};border-right:1px solid ${T.rule};padding:20px 8px;flex:none}
.logo{font:700 20px Bahnschrift;color:${T.textHi};margin:0 12px 24px}.logo b{color:${T.accent}}.g{font-size:12px;color:${T.textLow};margin:18px 12px 6px}.it{padding:6px 12px;border-radius:6px}.it.on{background:${T.sidebarActive};color:${T.sidebarActiveText};font-weight:600}
main{flex:1;padding:28px 32px 40px;min-width:0}.ph{display:flex;align-items:center}h1{font:700 30px Bahnschrift;color:${T.textHi};margin:0}.rec{margin-left:auto;font-size:13px}.rec i{display:inline-block;width:8px;height:8px;border-radius:4px;background:${T.win};margin-right:6px}
.tabs{display:flex;gap:28px;border-bottom:1px solid ${T.rule};margin-top:18px}.tabs span{padding:10px 0}.tabs .on{color:${T.textHi};font-weight:600;box-shadow:inset 0 -2px 0 ${T.accent}}
.grp{margin-top:20px}.gl{display:block;font-size:12px;color:${T.textLow};margin-bottom:8px;font-weight:600}.gl i{font-weight:400;font-style:normal}
.rrow{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}.rc{display:flex;gap:10px;align-items:center;padding:8px 10px;border:1px solid ${T.rule};border-radius:8px}.rc b{display:block;color:${T.textHi};font-size:13px}.rc small{font-size:11px;color:${T.textLow}}
.ava{width:34px;height:34px;border-radius:17px;display:grid;place-items:center;font:700 12px Bahnschrift;color:${T.textHi};flex:none;border:1px solid ${T.rule}}
.srow{display:grid;grid-template-columns:repeat(5,1fr);gap:10px}
.slot{font:inherit;text-align:left;background:${T.surface};border:1px solid ${T.rule};border-radius:8px;padding:10px 12px;color:${T.text};display:flex;flex-direction:column;gap:8px;min-height:118px;position:relative}
.slot.on{border-color:${T.accent};box-shadow:inset 0 0 0 1px ${T.accent};background:${T.raised}}
.slot.empty{background:none;border:1px dashed ${T.ruleStrong};justify-content:space-between}.ph2{color:${T.textLow};font-size:13px}.slot a,.acts a{color:${T.accent};font-size:12px}
.role{font:700 12px Bahnschrift;letter-spacing:.06em;text-transform:uppercase;color:${T.textLow};display:flex;justify-content:space-between}.role em{font:600 11px "Segoe UI";letter-spacing:0;text-transform:none;color:${T.secondary};font-style:normal}
.who{display:flex;gap:10px;align-items:center}.who b{display:block;color:${T.textHi};font-size:14px}.who small{font-size:11px;color:${T.textLow}}.cnt{font-size:11px;color:${T.text}}.chg{position:absolute;right:12px;bottom:10px;font-size:11px;color:${T.accent}}
.bh{display:flex;align-items:flex-end;gap:16px;margin-top:26px}.bh h2{font:700 26px Bahnschrift;color:${T.textHi};margin:0;display:flex;align-items:center;gap:12px}.bh p{margin:6px 0 0;font-size:12px;color:${T.textLow}}
.badge{font:600 11px "Segoe UI";color:${T.secondary};border:1px solid ${T.ruleStrong};border-radius:10px;padding:2px 8px}
.acts{margin-left:auto;display:flex;gap:18px;align-items:center}.tog{font:inherit;font-size:12px;background:none;border:1px solid ${T.rule};color:${T.text};border-radius:16px;padding:6px 12px;display:flex;gap:8px;align-items:center}.tog i{width:26px;height:14px;border-radius:7px;background:${T.rule};position:relative}.tog i::after{content:"";position:absolute;left:2px;top:2px;width:10px;height:10px;border-radius:5px;background:${T.textLow}}
.tog.on{border-color:${T.accent};color:${T.textHi}}.tog.on i{background:${T.accent}}.tog.on i::after{left:14px;background:#000}.tog small{color:${T.textLow}}
.card{background:${T.surface};border:1px solid ${T.rule};border-radius:8px;padding:12px 14px;margin-top:14px}.dh{display:flex;justify-content:space-between;font-size:11px;color:${T.textLow};margin-bottom:8px}.bar{display:flex;gap:2px;height:10px;border-radius:3px;overflow:hidden}.bar i{flex-basis:0}.leg{display:flex;gap:16px;margin-top:8px;font-size:11px}.leg i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px}
.lane{margin-top:16px}.lh{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:${T.textHi}}.lh span{width:8px;height:8px;border-radius:4px}.lh small{font-weight:400;color:${T.textLow};text-transform:none}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:8px}.tile{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid ${T.rule};border-radius:8px;background:${T.raised}}
.tile img{width:48px;height:48px;border-radius:6px;border:2px solid}.tb{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}.tb b{color:${T.textHi};font-size:14px}.tb small{font-size:11px;color:${T.text};font-variant-numeric:tabular-nums}.tb em{position:absolute}
.tb em{position:static;align-self:flex-start;font:600 10px Consolas,monospace;font-style:normal;border:1px solid;border-radius:4px;padding:0 5px;margin-top:-1px}
.wr{height:4px;background:${T.rule};border-radius:2px;overflow:hidden}.wr i{display:block;height:100%}
.fold{opacity:.8}
.cmpsum{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}.cmpsum div{border:1px solid ${T.rule};border-radius:8px;padding:12px 14px;display:grid;grid-template-columns:auto 1fr;column-gap:10px}.cmpsum b{font:700 30px Bahnschrift;color:${T.textHi};grid-row:span 2}.cmpsum span{color:${T.textHi};font-size:13px;align-self:end}.cmpsum small{color:${T.textLow};font-size:12px}.cmpsum .plus b{color:${T.win}}
table.cmp{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;font-variant-numeric:tabular-nums}.cmp th{text-align:left;font-size:11px;font-weight:600;color:${T.textLow};padding:6px 8px;border-bottom:1px solid ${T.rule}}.cmp td{padding:6px 8px;border-bottom:1px solid ${T.rule}}.cmp td:first-child{display:flex;align-items:center;gap:10px;color:${T.textHi};font-weight:600}.cmp img{width:28px;height:28px;border-radius:4px}.cmp b{color:${T.textHi}}.dim{color:${T.field}}
.tag{font-size:11px;border:1px solid ${T.ruleStrong};border-radius:10px;padding:1px 8px;color:${T.textLow}}.tag.plus{color:${T.win};border-color:${T.win}}.note{font-size:12px;color:${T.textLow};margin:12px 0 0}
.pick{position:absolute;width:330px;background:${T.raised};border:1px solid ${T.ruleStrong};border-radius:8px;padding:8px;box-shadow:0 12px 30px rgba(0,0,0,.5);z-index:3}.pt{font-size:11px;color:${T.textLow};padding:4px 8px 8px}
.po{display:flex;gap:10px;align-items:center;padding:8px;border-radius:6px}.po.on{background:${T.sidebarActive}}.po b{display:block;color:${T.textHi};font-size:13px}.po small{font-size:11px;color:${T.textLow}}.po i{margin-left:auto;color:${T.accent};font-style:normal}.po.lite{font-size:12px;color:${T.textLow}}.sep{height:1px;background:${T.rule};margin:4px 0}
.board{padding:44px 56px;border-top:1px solid ${T.rule}}.board h3{font:700 22px Bahnschrift;color:${T.textHi};margin:0 0 4px}.board>p{color:${T.textLow};font-size:13px;margin:0 0 4px;max-width:1100px;line-height:1.5}.frame{border:1px solid ${T.rule};border-radius:8px;padding:0 24px 24px;margin-top:16px;position:relative}
.split{display:grid;grid-template-columns:1fr 1fr;gap:24px}`;

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
const html = page(`${shell(`${rosterRow(null)}${trialRow('ADC')}${board}`)}
<div class="board"><h3>Changer la personne à voir</h3><p>Chaque emplacement ouvre la liste des joueurs à l’essai sur ce rôle. Le choix reste mémorisé par rôle. Plusieurs candidats : le plus récent en essai est montré d’abord, « 2 en essai » le signale. Aucun candidat : l’emplacement en pointillés renvoie vers Essais.</p>
<div class="frame" style="padding-bottom:230px">${trialRow('Mid').replace('<div class="grp">', '<div class="grp" style="margin-top:20px">')}<div style="position:absolute;left:${24 + 2 * (1280 + 0) / 5}px;top:170px">${picker}</div></div></div>
<div class="board"><h3>Proposition : comparer avec le titulaire (désactivé par défaut)</h3><p>Le bloc reste séparé du pool de l’équipe : on regarde un candidat pour lui-même. L’interrupteur « Comparer avec Oskr » ajoute ce que le draft gagne et perd avec lui : champions en commun, champions qu’il apporte, champions que seul le titulaire joue. Utile pour un remplacement ; inutile pour un sub, d’où l’option.</p>
<div class="frame">${cmpView}</div></div>`);
writeFileSync(OUT + '.html', html);
const b = await chromium.launch({ channel: 'msedge' }); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
await pg.goto('file:///' + OUT.replace(/\\/g, '/') + '.html'); await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(300);
await pg.screenshot({ path: OUT + '.png', fullPage: true }); await b.close(); console.log('ok');
