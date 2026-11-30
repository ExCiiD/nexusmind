// v2/37 · Lot 12 : les joueurs sans compte Ascend (essais et invités) partout.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const T = require('D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/themes-v3/themes-v3.json').or.tokens;
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/37-invites-partout';

const tag = (k) => `<span class="tag ${k === 'Essai' ? 'essai' : 'inv'}">${k}</span>`;
const noacc = `<span class="noacc">sans compte</span>`;
const ava = (ini, guest) => `<span class="ava${guest ? ' g' : ''}">${ini}</span>`;
const chk = (on) => `<span class="cb${on ? ' on' : ''}">${on ? '✓' : ''}</span>`;
const dot = (c) => `<i class="dot" style="background:${c}"></i>`;

// ---------------------------------------------------------------- 1. Riot ID field on an old trial sheet
const sheetHead = (field, below = '') => `<div class="pane sheet"><div class="sh"><h2>Nox</h2><p>En essai · Top · du 20 nov. au 4 déc. · fiche créée avec un nom seul</p></div>
<div class="lab">Riot ID</div>${field}${below}</div>`;
const riot = [
  ['Vide', sheetHead(`<div class="row"><div class="inp ph">Pseudo#TAG ou lien op.gg</div><select class="sel"><option>EUW</option></select><button class="b dis">Relier</button></div>`,
    `<p class="help">Sans Riot ID, la fiche n’a ni parties ni stats. Relie le compte de Nox pour retrouver ses parties avec l’équipe et sa SoloQ.</p><div class="emptytab"><span class="on">Équipe</span><span>SoloQ</span><p>Aucune partie : relie d’abord un Riot ID.</p></div>`)],
  ['Vérification', sheetHead(`<div class="row"><div class="inp">Nox#7712</div><select class="sel"><option>EUW</option></select><button class="b dis"><i class="spin"></i>Vérification…</button></div>`,
    `<p class="help">On demande le compte à Riot. Tu peux fermer la fiche, la vérification continue.</p>`)],
  ['Vérifié', sheetHead(`<div class="row"><div class="inp ok">Nox#7712 <span class="okt">✓ Compte trouvé</span></div><select class="sel"><option>EUW</option></select><button class="b ghost">Modifier</button></div>`,
    `<p class="help ok2">EUW · niveau 214 · Emerald II en SoloQ. Rattrapage des parties : 4 trouvées avec l’équipe, recherche en cours.</p><div class="emptytab"><span class="on">Équipe</span><span>SoloQ</span><p style="color:${T.text}">4 V 0 D · 4 parties · 3 flex, 1 scrim</p></div>`)],
  ['Introuvable', sheetHead(`<div class="row"><div class="inp bad">Nox#771</div><select class="sel"><option>EUW</option></select><button class="b">Réessayer</button></div>`,
    `<p class="help bad2">Introuvable sur EUW. Vérifie le tag (après le #) et la région ; un lien op.gg marche aussi.</p>`)],
];

// ---------------------------------------------------------------- 2. Planning: who is concerned + our roster
const people = [
  ['Titulaires', [['KA', 'Kaito', 'Top', T.win, 'Dispo'], ['VE', 'Vexa', 'Jungle', T.win, 'Dispo'], ['NY', 'Nyra', 'Mid', T.grave, 'Indispo'], ['RO', 'Rook', 'ADC', T.win, 'Dispo'], ['LU', 'Lumi', 'Support', T.win, 'Dispo']]],
  ['Subs', [['OR', 'Orion', 'Jungle', T.textLow, 'Pas répondu']]],
  ['Essais et invités', [['TA', 'Talon#7781', 'ADC', null, null, 'Essai'], ['SA', 'Saphir#EUW', 'Mid', null, null, 'Essai'], ['MI', 'Mira#EUW', 'Support', null, null, 'Invité']]],
];
const picker = `<div class="pane modal"><h3>Nouvel événement</h3>
<div class="lab">Type</div><div class="chips"><span>Entraînement</span><span class="on">Scrim</span><span>Officiel</span><span>Réunion</span></div>
<div class="lab">Personnes concernées</div><div class="chips"><span>Toute l’équipe</span><span class="on">Tous les joueurs</span><span>Tout le staff</span><span>Personnalisé</span></div>
<div class="plist">${people.map(([g, ps]) => `<div class="pg">${g}${g.startsWith('Essais') ? ` <em>· inclus d’office dans « Tous les joueurs »</em>` : ''}</div>${ps.map(([i, n, r, c, s, k]) => `<div class="pr">${chk(true)}${ava(i, !!k)}<span class="pn"><b>${n}</b>${k ? tag(k) : ''}<small>${r}${k ? ' · ' : ''}${k ? noacc : ''}</small></span>${k ? `<span class="na">ni dispo ni réponse</span>` : `<span class="st">${dot(c)}${s}</span>`}</div>`).join('')}`).join('')}</div>
<p class="help">Sans compte, Talon, Saphir et Mira ne voient pas l’événement : préviens-les toi-même. Décoche-les si tu ne les veux pas.</p></div>`;

const slots = [['Top', 'KA', 'Kaito', 'Dispo', T.win], ['Jungle', 'VE', 'Vexa', 'Dispo', T.win], ['Mid', 'NY', 'Nyra', 'Indispo', T.grave], ['ADC', 'TA', 'Talon#7781', null, null, 'Essai'], ['Support', 'LU', 'Lumi', 'Dispo', T.win]];
const roster = `<div class="pane modal"><h3>Notre roster et nos rôles</h3><p class="sub2">Titulaires pré-remplis · 3 / 4 dispo · Talon : sans compte, dispo à confirmer toi-même</p>
<div class="slots">${slots.map(([r, i, n, s, c, k]) => `<div class="slot${k ? ' gs' : ''}"><span class="role">${r}</span><span class="who">${ava(i, !!k)}<span><b>${n}</b>${k ? tag(k) : ''}</span></span><span class="sst">${k ? `${noacc}` : `${dot(c)}${s}`}</span><span class="chg">▾</span></div>`).join('')}</div>
<div class="dd"><div class="ddh">Poste ADC</div>
<div class="ddo">${ava('RO')}<b>Rook</b><span class="sst">${dot(T.win)}Dispo</span></div>
<div class="ddo on">${ava('TA', true)}<b>Talon#7781</b>${tag('Essai')}<span class="sst">${noacc}</span></div>
<div class="ddo">${ava('NY')}<b>Nyra</b><small>Mid</small><span class="sst">${dot(T.grave)}Indispo</span></div></div>
<p class="help">Les essais et invités du rôle sont proposés sous les titulaires. Ils n’ont pas de disponibilité : la case ne compte ni dans « dispo » ni dans « indispo ».</p></div>`;

// ---------------------------------------------------------------- 3. Team stats rows
const srows = [['Kaito', 'Top', 41, '63 %', '2,9', '54 %', '7,8'], ['Vexa', 'Jungle', 42, '62 %', '4,1', '71 %', '5,9'], ['Nyra', 'Mid', 40, '65 %', '3,6', '66 %', '8,4'], ['Rook', 'ADC', 38, '58 %', '3,2', '63 %', '8,9'], ['Lumi', 'Support', 42, '62 %', '4,8', '74 %', '1,4'], ['Talon#7781', 'ADC', 6, '67 %', '5,2', '68 %', '7,9', 'Essai'], ['Saphir#EUW', 'Mid', 3, '33 %', '2,9', '61 %', '7,2', 'Essai'], ['Mira#EUW', 'Support', 9, '56 %', '3,9', '70 %', '1,1', 'Invité']];
const stats = `<div class="pane wide"><table class="st"><thead><tr><th>Joueur</th><th>Lane</th><th class="n">Parties</th><th class="n">Winrate</th><th class="n">KDA</th><th class="n">KP</th><th class="n">CS/min</th></tr></thead><tbody>
${srows.map(([n, l, g, wr, kda, kp, cs, k], i) => `<tr class="${k ? 'gr' : ''}${i === 5 ? ' first' : ''}"><td><b>${n}</b>${k ? tag(k) : ''}</td><td>${l}</td><td class="n">${g}</td><td class="n">${wr}</td><td class="n">${kda}</td><td class="n">${kp}</td><td class="n">${cs}</td></tr>`).join('')}
<tr class="tot"><td>Équipe</td><td></td><td class="n">42</td><td class="n">62 %</td><td class="n">3,7</td><td class="n">—</td><td class="n">6,5</td></tr></tbody></table>
<p class="help">Les essais et invités cochés dans « Joueurs affichés » ont leur ligne, sous les membres, avec l’étiquette. Peu de parties : le chiffre reste tel quel, la colonne Parties le dit.</p></div>`;

// ---------------------------------------------------------------- 4. Collective session: game card + attendance
const gc = [['Jinx', 'Talon#7781', '9/2/7', 241, '24,1 k', 'Essai'], ['Gnar', 'Kaito', '3/4/8', 198, '16,2 k'], ['Viego', 'Vexa', '6/3/10', 172, '14,8 k'], ['Ahri', 'Nyra', '7/1/9', 226, '21,0 k'], ['Nautilus', 'Lumi', '1/3/17', 38, '6,4 k']];
const V = '16.23.1', ICON = (id) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${id}.png`;
const card = `<div class="pane"><div class="gch"><span class="res">V</span><b>Partie 2 · 31:12</b><small>Flex · côté bleu</small></div>
<table class="st gt"><thead><tr><th>Champion</th><th>Joueur</th><th class="n">K/D/A</th><th class="n">CS</th><th class="n">Dégâts</th></tr></thead><tbody>
${gc.map(([c, n, k, cs, d, t]) => `<tr${t ? ' class="gr"' : ''}><td><img src="${ICON(c)}">${c}</td><td><b>${n}</b>${t ? tag(t) : ''}</td><td class="n">${k}</td><td class="n">${cs}</td><td class="n">${d}</td></tr>`).join('')}</tbody></table>
<p class="help">Talon est reconnu par son puuid : sa ligne est reliée à sa fiche d’essai (clic sur son nom) et la partie compte dans ses stats d’essai.</p></div>`;
const att = [['KA', 'Kaito', 'Présent', T.win, 'a répondu'], ['VE', 'Vexa', 'Présent', T.win, 'a répondu'], ['NY', 'Nyra', 'Absent', T.grave, 'a répondu'], ['LU', 'Lumi', 'Pas répondu', T.textLow, '']];
const attendance = `<div class="pane"><h3 style="margin-top:0">Personnes et présence <small>3 / 7 présents</small></h3>
${att.map(([i, n, s, c, w]) => `<div class="ar">${ava(i)}<span class="pn"><b>${n}</b><small>${w}</small></span><span class="st2">${dot(c)}${s}</span></div>`).join('')}
<div class="ar g">${ava('TA', true)}<span class="pn"><b>Talon#7781</b>${tag('Essai')}<small>${noacc} · marqué par ExCiiD à 21:40</small></span><span class="seg"><span class="on">Présent</span><span>Absent</span></span></div>
<div class="ar g">${ava('MI', true)}<span class="pn"><b>Mira#EUW</b>${tag('Invité')}<small>${noacc} · à marquer par le staff</small></span><span class="seg"><span>Présent</span><span>Absent</span></span></div>
<p class="help">Un joueur sans compte ne peut pas répondre : le staff le marque. Présent d’office s’il a joué une partie de la session (Talon, partie 2).</p></div>`;

const css = `*{box-sizing:border-box}body{margin:0;background:${T.ground};color:${T.text};font:14px "Segoe UI",system-ui,sans-serif;width:1440px}
.wrap{padding:48px 56px}h1{font:700 40px/1.1 Bahnschrift;color:${T.textHi};margin:0 0 8px}h2{font:700 24px Bahnschrift;color:${T.textHi};margin:0}
.sec{margin-top:44px}.sec>h2{font-size:22px}.sec>p{color:${T.textLow};font-size:13px;margin:4px 0 16px;max-width:1150px;line-height:1.45}.intro{color:${T.textLow};font-size:14px;max-width:1150px;line-height:1.5;margin:0}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:24px}.cap{font:600 12px "Segoe UI";color:${T.textLow};margin-bottom:6px;text-transform:uppercase;letter-spacing:.06em}
.pane{background:${T.ground};border:1px solid ${T.rule};border-radius:8px;padding:20px 22px}.pane.modal{background:${T.surface}}
.sh p{color:${T.textLow};font-size:13px;margin:4px 0 14px}.lab{font-size:12px;color:${T.textLow};margin:14px 0 6px}
.row{display:flex;gap:8px}.inp{flex:1;border:1px solid ${T.field};border-radius:6px;padding:9px 12px;color:${T.textHi};display:flex;align-items:center;gap:10px}.inp.ph{color:${T.textLow}}.inp.ok{border-color:${T.win}}.inp.bad{border-color:${T.fatale}}
.okt{margin-left:auto;color:${T.win};font-size:12px;font-weight:600}.sel{background:none;border:1px solid ${T.field};border-radius:6px;color:${T.text};padding:0 10px;font:inherit}
.b{font:inherit;font-weight:600;background:${T.accent};color:#000;border:0;border-radius:6px;padding:0 16px;display:flex;align-items:center;gap:8px}.b.dis{background:${T.raised};color:${T.textLow}}.b.ghost{background:none;border:1px solid ${T.ruleStrong};color:${T.text}}
.spin{width:12px;height:12px;border-radius:6px;border:2px solid ${T.textLow};border-top-color:transparent;display:inline-block}
.help{font-size:12px;color:${T.textLow};line-height:1.5;margin:10px 0 0}.ok2{color:${T.text}}.bad2{color:${T.fatale}}
.emptytab{margin-top:14px;border-top:1px solid ${T.rule};padding-top:10px;font-size:13px}.emptytab span{margin-right:18px;color:${T.textLow}}.emptytab span.on{color:${T.textHi};font-weight:600}.emptytab p{color:${T.textLow};margin:10px 0 0;font-size:12px}
.tag{display:inline-block;font-size:11px;font-weight:600;border-radius:4px;padding:0 6px;margin-left:8px;line-height:18px;vertical-align:1px}.tag.essai{color:${T.accent};border:1px solid ${T.accent}}.tag.inv{color:${T.textLow};border:1px solid ${T.ruleStrong}}
.noacc{color:${T.textLow}}
.ava{width:30px;height:30px;border-radius:15px;display:grid;place-items:center;font:700 11px Bahnschrift;color:${T.textHi};background:${T.raised};border:1px solid ${T.rule};flex:none}.ava.g{border-style:dashed;border-color:${T.ruleStrong};background:none}
h3{font:700 18px Bahnschrift;color:${T.textHi};margin:0 0 4px}h3 small{font:400 12px "Segoe UI";color:${T.textLow};margin-left:8px}
.chips{display:flex;gap:6px;flex-wrap:wrap}.chips span{font-size:12px;border:1px solid ${T.rule};border-radius:14px;padding:4px 12px}.chips .on{border-color:${T.accent};color:${T.accent}}
.plist{margin-top:10px;border-top:1px solid ${T.rule}}.pg{font-size:11px;font-weight:600;color:${T.textLow};margin:12px 0 4px}.pg em{font-weight:400;font-style:normal}
.pr{display:flex;align-items:center;gap:10px;padding:5px 0}.cb{width:16px;height:16px;border-radius:3px;border:1px solid ${T.field};display:grid;place-items:center;font-size:11px;color:#000}.cb.on{background:${T.accent};border-color:${T.accent}}
.pn{flex:1;min-width:0}.pn b{color:${T.textHi};font-size:13px;font-weight:600}.pn small{display:block;font-size:11px;color:${T.textLow}}
.st{font-size:12px;display:flex;align-items:center;gap:6px}.na{font-size:11px;color:${T.textLow}}.dot{display:inline-block;width:7px;height:7px;border-radius:4px;margin-right:6px}
.sub2{font-size:12px;color:${T.textLow};margin:0 0 12px}.slots{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.slot{border:1px solid ${T.rule};border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;position:relative;background:${T.raised}}.slot.gs{border-color:${T.accent}}
.role{font:700 11px Bahnschrift;color:${T.textLow};text-transform:uppercase;letter-spacing:.06em}.who{display:flex;gap:8px;align-items:center}.who b{color:${T.textHi};font-size:12px;display:block}.who .tag{margin:2px 0 0}.sst{font-size:11px;display:flex;align-items:center}.chg{position:absolute;right:8px;top:6px;color:${T.textLow};font-size:11px}
.dd{width:300px;margin:8px 0 0 calc(60% + 2px);background:${T.raised};border:1px solid ${T.ruleStrong};border-radius:8px;padding:6px;box-shadow:0 10px 24px rgba(0,0,0,.5)}.ddh{font-size:11px;color:${T.textLow};padding:4px 8px}.ddo{display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:6px;font-size:13px}.ddo b{color:${T.textHi};font-weight:600}.ddo .tag{margin-left:0}.ddo small{color:${T.textLow}}.ddo .sst{margin-left:auto}.ddo.on{background:${T.sidebarActive}}
table.st{width:100%;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;display:table}.st th{text-align:left;font-size:12px;color:${T.textLow};font-weight:400;padding:8px 10px;border-bottom:1px solid ${T.ruleStrong}}.st td{padding:9px 10px;border-bottom:1px solid ${T.rule}}.st b{color:${T.textHi};font-weight:600}.st .n{text-align:right}
.st tr.first td{border-top:1px solid ${T.ruleStrong}}.st tr.gr td{color:${T.text}}.st tr.tot td{color:${T.textLow};font-weight:600;border-bottom:0}.st tr.tot td.n{color:${T.textHi}}
.gt td:first-child{display:flex;align-items:center;gap:8px;color:${T.textHi}}.gt img{width:24px;height:24px;border-radius:4px}
.gch{display:flex;align-items:center;gap:10px;margin-bottom:8px}.gch b{color:${T.textHi}}.gch small{color:${T.textLow};font-size:12px}.res{width:20px;height:20px;border:1px solid ${T.win};color:${T.win};border-radius:4px;display:grid;place-items:center;font-size:11px}
.ar{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid ${T.rule}}.ar.g{background:none}.st2{font-size:12px;display:flex;align-items:center}
.seg{display:flex;border:1px solid ${T.ruleStrong};border-radius:6px;overflow:hidden;font-size:12px}.seg span{padding:4px 12px}.seg span+span{border-left:1px solid ${T.ruleStrong}}.seg .on{background:${T.win};color:#000;font-weight:600}
.legend{display:flex;gap:28px;margin-top:20px;font-size:13px;align-items:center;flex-wrap:wrap}.legend span{display:flex;align-items:center;gap:8px}`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div class="wrap">
<h1>Lot 12 · Les joueurs sans compte, partout</h1>
<p class="intro">Joueurs en essai et invités du roster qui n’ont pas de compte Ascend. Même repère dans tous les écrans : une étiquette (« Essai » pour une fiche d’essai en cours, « Invité » pour un invité du roster), un avatar en pointillés et la mention « sans compte ». Ils n’ont ni disponibilité ni réponse : c’est le staff qui décide pour eux.</p>
<div class="legend"><span>${ava('TA', true)}<b style="color:${T.textHi}">Talon#7781</b>${tag('Essai')}</span><span>${ava('MI', true)}<b style="color:${T.textHi}">Mira#EUW</b>${tag('Invité')}</span><span>${noacc}</span></div>

<div class="sec"><h2>1 · Essais : relier une ancienne fiche à un Riot ID</h2><p>Une fiche créée avec un nom seul n’a aucune donnée. Le champ « Riot ID » apparaît en tête de fiche tant qu’il est vide, puis reste modifiable. Il crée l’invité et relie la fiche ; la résolution du compte et le rattrapage des parties suivent seuls.</p>
<div class="grid2">${riot.map(([c, h]) => `<div><div class="cap">${c}</div>${h}</div>`).join('')}</div></div>

<div class="sec"><h2>2 · Planning : création d’un événement</h2><p>Les essais et invités apparaissent dans « Personnes concernées », dans leur propre groupe, cochés d’office avec « Tous les joueurs ». Dans « Notre roster » d’un Scrim ou d’un Officiel, ils sont proposés pour leur rôle.</p>
<div class="grid2">${picker}${roster}</div></div>

<div class="sec"><h2>3 · Stats d’équipe : la ligne d’un essai ou d’un invité</h2><p>Les lignes viennent après les membres, séparées par un filet, avec leur étiquette. Le total « Équipe » ne change pas.</p>${stats}</div>

<div class="sec"><h2>4 · Fiche de session collective</h2><p>Dans la carte de partie, l’essai est reconnu et étiqueté. Dans « Personnes et présence », sa ligne a un sélecteur que le staff remplit.</p><div class="grid2">${card}${attendance}</div></div>
</div></body></html>`;
writeFileSync(OUT + '.html', html);
const b = await chromium.launch({ channel: 'msedge' }); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
await pg.goto('file:///' + OUT + '.html'); await pg.waitForLoadState('networkidle'); await pg.waitForTimeout(200);
await pg.screenshot({ path: OUT + '.png', fullPage: true }); await b.close(); console.log('ok');
