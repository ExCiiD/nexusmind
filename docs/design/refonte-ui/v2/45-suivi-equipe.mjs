// v2/45 · Lot 19 : Coaching › Suivi équipe (vue coach, vue joueur, états vides, mobile). Règles du Lot 16 / audit layout.
// Rév. 2 (Chief 03/12) : chaque sous-onglet remplit la hauteur de la fenêtre. Les colonnes s'étirent jusqu'en bas ; les listes
// montrent ce qui tient (+N pour le reste) et les courbes KPI prennent la hauteur restante (45-fit.js). Aucun scroll.
// node 45-suivi-equipe.mjs → v2/45-<vue>-<onglet>[-<largeur>].png/.html + mesures (vide en bas, vide dans les listes, scroll)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/45-';
const T = { ground: '#0D0A06', panel: 'rgba(28,20,12,.94)', bronze: '#6B5330', line: '#3D2F1F', text: '#D9CDB8', low: '#A8987D', hi: '#F5E3BE', gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', grave: '#F0A860', blue: '#81BCEF' };

// ---------------------------------------------------------------- kit
const card = (title, body, extra = '', cls = '') => `<section class="card ${cls}">${title ? `<header><h3>${title}</h3>${extra}</header>` : ''}${body}</section>`;
const table = (head, rows, narrow = []) => { const k = (i) => (narrow.includes(i) ? 'w' : ''); return `<table class="t"><thead><tr>${head.map((h, i) => `<th class="${k(i)}">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${k(i)}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`; };
const tabs = (list, on) => `<nav class="tabs">${list.map((t, i) => `<a class="${i === on ? 'on' : ''}">${t}</a>`).join('')}</nav>`;
const chip = (t, on, c) => `<span class="chip${on ? ' on' : ''}"${c ? ` style="color:${c};border-color:${c}"` : ''}>${t}</span>`;
const st = (s) => ({ 'En cours': chip('En cours', 0, T.blue), 'À démarrer': chip('À démarrer'), 'Atteint': chip('Atteint', 0, T.win), 'Sans nouvelle': chip('Sans nouvelle · 16 j', 0, T.grave) })[s];
const fitList = (items, more, cls = '') => `<div class="fit ${cls}">${items.map((i) => `<div class="fi">${i}</div>`).join('')}<div class="more" data-t="${more}" style="display:none"></div></div>`;
const kc = (k, cls = '') => `<div class="kc ${cls}" data-k='${JSON.stringify(k).replace(/'/g, '&#39;')}'></div>`;
const fmt = (k, v) => (k.pre || '') + String(v).replace('.', ',') + (k.u || '');
const kpiBlock = (k, cls = '') => `<div class="kcw ${cls}"><div class="row" style="border:0;padding:2px 0"><b>${k.n}</b><span style="margin-left:auto;color:${k.warn ? T.grave : T.goldB}">${fmt(k, k.p.at(-1))}</span></div>${kc(k)}</div>`;
const NAV = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby d’équipe', 'Management', 'Coaching', 'Stats collectives', 'Sessions d’équipe', 'Essais']]];
const css = (W) => `*{box-sizing:border-box;margin:0}body{background:${T.ground};color:${T.text};font:13.5px/1.4 "Sofia Sans",system-ui;-webkit-font-smoothing:antialiased;width:${W}px;overflow:hidden}body.ex{overflow:visible}
.app{display:flex;height:100vh}body.ex .app{height:auto}aside{width:216px;flex:none;padding:16px 10px;border-right:1px solid ${T.line};background:rgba(13,10,6,.92)}
.logo{font:800 20px "Big Shoulders Display";color:${T.hi};letter-spacing:.04em;margin:0 10px 12px}.logo b{color:${T.gold}}.ng{font-size:11.5px;color:${T.low};margin:10px 12px 2px}.nv{padding:5px 12px;border-radius:6px}.nv.on{background:linear-gradient(90deg,${T.gold}26,transparent);color:${T.hi};font-weight:600;box-shadow:inset 2px 0 0 ${T.gold}}
main{flex:1;min-width:0;padding:16px 24px;display:flex;flex-direction:column;gap:12px;max-width:1280px;height:100vh}body.ex main{height:auto}main>*{flex:none}
.ph{display:flex;align-items:center;gap:14px;min-height:40px}.ph h1{font:800 26px/1 "Big Shoulders Display";letter-spacing:.02em;text-transform:uppercase;color:${T.hi}}.ph .sub{color:${T.low};font-size:13px}.ph .r{margin-left:auto;display:flex;gap:8px;align-items:center}
.tabs{display:flex;gap:4px;border-bottom:1px solid ${T.line};flex-wrap:wrap}.tabs a{padding:7px 12px;border-bottom:2px solid transparent;white-space:nowrap}.tabs a.on{color:${T.hi};font-weight:600;border-color:${T.gold}}
.chip{display:inline-block;font-size:12px;padding:2px 9px;border:1px solid ${T.line};border-radius:12px;white-space:nowrap}.chip.on{border-color:${T.gold};color:${T.goldB}}
.btn{display:inline-block;font:600 12.5px "Sofia Sans";padding:5px 11px;border-radius:6px;border:1px solid ${T.gold}99;color:${T.goldB};white-space:nowrap}.btn.p{background:linear-gradient(180deg,${T.goldB},${T.gold});color:#1a1006;border:0}.btn.q{border-color:${T.line};color:${T.low}}
.g{display:grid;gap:12px;grid-template-columns:repeat(12,minmax(0,1fr));align-items:start}.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s7{grid-column:span 7}.s8{grid-column:span 8}.s12{grid-column:span 12}
main>.fill{flex:1 1 auto;min-height:0}.g.fill{grid-template-rows:minmax(0,1fr);align-items:stretch}.g.fill.r2{grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
.col{display:flex;flex-direction:column;gap:12px;min-height:0}.col>*{flex:none}.col>.grow,.grow{flex:1 1 auto;min-height:0}@media (max-width:1200px){.col>.grow-n{flex:1 1 auto;min-height:0}}
.card{background:${T.panel};border:1px solid ${T.bronze}77;border-radius:8px;padding:12px 14px;min-width:0;display:flex;flex-direction:column}.card>*{flex:none}
.card>.fit,.card>.kcw,.kcs>.kcw{flex:1 1 auto;min-height:0}.kcs{display:flex;flex-direction:column;gap:10px;flex:1 1 auto;min-height:0}
.fit{overflow:hidden;display:flex;flex-direction:column}.fit>*{flex:none}.more{color:${T.low};font-size:12px;padding-top:7px}
.kcw{display:flex;flex-direction:column;min-height:0}.kcw>.kc{flex:1 1 auto;height:80px;min-height:56px}
.card header{display:flex;align-items:baseline;gap:10px;margin-bottom:8px;flex-wrap:wrap}.card h3{font:800 13.5px "Big Shoulders Display";letter-spacing:.06em;text-transform:uppercase;color:${T.hi}}.card header .r{margin-left:auto;display:flex;gap:6px}.card header small{color:${T.low};font-size:12px}
.note{color:${T.low};font-size:12px;margin-top:6px}
table.t{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.t th{font-size:11.5px;font-weight:600;color:${T.low};padding:4px 8px;border-bottom:1px solid ${T.bronze}88;text-align:left}.t td{padding:5px 8px;border-bottom:1px solid ${T.line};height:32px}.t b{color:${T.hi}}
.row{display:flex;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid ${T.line}}.fi:last-of-type .row{border-bottom:0}.row b{color:${T.hi}}.row .d{color:${T.low};font-size:12px;width:44px;flex:none}
.warn{border:1px solid ${T.grave};border-radius:6px;padding:8px 10px}.warn b{color:${T.grave}}
.field{border:1px solid ${T.line};border-radius:6px;padding:6px 10px;color:${T.low}}
.stars{color:${T.goldB};letter-spacing:2px}.big{font:800 26px/1 "Big Shoulders Display";color:${T.hi}}
.ghost{opacity:.38}.ex-tag{font-size:11px;color:${T.low};border:1px dashed ${T.low};border-radius:10px;padding:1px 8px}
.read{display:flex;flex-direction:column;gap:2px;margin-top:6px;font-size:12px;color:${T.low}}.read b{color:${T.text};font-weight:600}
@media (max-width:1200px){.w{display:none}body:not(.staff) .assid{display:none}.kcw>.kc{min-height:40px}}
.ro{display:none!important}body.staff .ro{display:flex!important}body.staff .btn:not(.nav),body.staff .field,body.staff .edit,body.staff .co{display:none!important}body.staff .col>.grow-s{flex:1 1 auto;min-height:0}`;
const page = (W, navOn, body, { side = true, ex = false, staff = false } = {}) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800&display=swap" rel="stylesheet"><style>${css(W)}</style></head><body class="${ex ? 'ex' : ''}${staff ? ' staff' : ''}"><div class="app">${side ? `<aside><div class="logo"><b>A</b> ASCEND</div>${NAV.map(([g, its]) => `<div class="ng">${g}</div>${its.map((i) => `<div class="nv${i === navOn ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside>` : ''}<main>${body}</main></div><script src="45-fit.js"></script></body></html>`;

// ---------------------------------------------------------------- data
const POINTS = [
  ['Vision avant le drake (ward à −90 s)', 'En cours', '10/12', 'Objectifs avec vision devant', '48 % → 61 %', T.win, 'il y a 2 j'],
  ['Trades niveau 2 en bot', 'Sans nouvelle', '05/12', 'Écart de CS @10 (bot)', '+0,4 → +0,4', T.grave, 'il y a 16 j'],
  ['Resets synchronisés après un objectif', 'À démarrer', '15/12', '—', '', T.low, 'il y a 4 j'],
  ['Appel Baron : qui décide, en 3 mots', 'Atteint', '01/12', 'Barons pris avec vision', '33 % → 67 %', T.win, 'il y a 1 j'],
];
const KPIS = [
  { n: 'Objectifs avec vision devant', p: [44, 48, 52, 55, 58, 61], t: 65, s: 2, b: 'up', u: ' %', src: 'Stats collectives · fiches', read: ['<b>+9 pts</b> depuis le point posé (3 sem.)', 'Cible dans <b>~2 sem.</b> au rythme actuel'] },
  { n: 'Morts avant 14 min (équipe)', p: [2.9, 2.6, 2.4, 2.3, 2.0, 1.9], t: 1.5, s: 1, b: 'down', src: 'fiches de session', read: ['<b>−0,7</b> depuis le point posé (4 sem.)', 'Cible dans <b>~4 sem.</b> au rythme actuel'] },
  { n: 'Écart d’or à 15:00 (équipe)', p: [180, 310, 260, 420, 480, 540], t: 600, s: 3, b: 'up', pre: '+', src: 'Stats collectives', read: ['<b>+120</b> depuis le point posé (2 sem.)', 'Cible dans <b>~1 sem.</b> au rythme actuel'] },
  { n: 'Écart de CS @10 (bot)', p: [0.2, 0.5, 0.4, 0.4, 0.4, 0.4], t: 3, s: 1, b: 'up', pre: '+', warn: true, src: 'fiches de session', read: ['<b>Aucun progrès</b> depuis le point posé (4 sem.)', 'Point « Trades niveau 2 » sans nouvelle depuis 16 j'] },
];
const NOTES = [
  ['03/12', 'Scrims : on garde le même draft 2 séances de suite pour mesurer vraiment.', 'Vision avant le drake'],
  ['01/12', 'Excellent appel Baron hier, on le refait à l’identique.', 'Appel Baron'],
  ['29/11', 'Bot : on joue le niveau 2 seulement si notre wave arrive en premier.', 'Trades niveau 2'],
  ['28/11', 'Rappel : pas de soloQ après 23 h la veille d’un officiel.', ''],
  ['26/11', 'Après le drake, reset tous ensemble : pas de farm solo dans la jungle adverse.', 'Resets synchronisés'],
  ['24/11', 'Bravo pour la remontée contre KC : le mental a tenu jusqu’au bout.', ''],
  ['22/11', 'Les pinks restent trop longtemps dans l’inventaire : on les pose.', 'Vision avant le drake'],
  ['20/11', 'Nouveau créneau de scrim le jeudi à 20 h.', ''],
  ['18/11', 'Draft : Jarvan IV et Orianna en priorité cette semaine.', ''],
  ['15/11', 'On note chaque scrim dans la fiche de session, même les défaites.', ''],
  ['12/11', 'Objectif du mois : moins de 2 morts avant 14 min en moyenne.', ''],
  ['10/11', 'Support : on annonce le flash adverse dans le chat, toujours.', ''],
  ['08/11', 'Scrim annulée jeudi : on la remplace par une revue VOD.', ''],
  ['06/11', 'Les fiches de session se remplissent dans l’heure qui suit.', ''],
  ['04/11', 'Mid et jungle : on se parle avant chaque reset, même pour rien dire.', 'Resets synchronisés'],
  ['02/11', 'Premier officiel du split samedi : on dort avant 1 h.', ''],
  ['30/10', 'On garde 2 champions de confort par rôle pour les officiels.', ''],
  ['28/10', 'Bravo pour la série de 5 scrims gagnées.', ''],
  ['25/10', 'Rappel : la vision commence 90 s avant l’objectif, pas 30.', 'Vision avant le drake'],
  ['23/10', 'Nouvelle règle : un seul shotcaller par phase de jeu.', ''],
  ['20/10', 'Bienvenue à Nyra dans l’équipe.', ''],
  ['18/10', 'On teste les drafts lane swap cette semaine.', ''],
  ['15/10', 'Objectifs du split posés en réunion.', ''],
];
const noteRow = ([d, t, l], btn = true) => `<div class="row"><span class="d">${d}</span><span style="flex:1">${t}</span>${l ? '<span class="w">' + chip('Point : ' + l) + '</span>' : ''}${btn ? '<span class="btn q">…</span>' : ''}</div>`;
const RES = [
  ['▶', 'VOD LEC : setup de vision avant le Baron', 'youtube.com · 12 min', 'Point : Vision'],
  ['▶', 'Wave management : slow push et crash', 'youtube.com · 18 min', ''],
  ['↗', 'Timers de jungle (article)', 'site web', 'Note du 01/12'],
  ['▶', 'Trades niveau 2 : qui gagne la course aux XP', 'youtube.com · 9 min', 'Point : Trades'],
  ['▶', 'Pro view : rotations mid après la 1re tour', 'youtube.com · 22 min', ''],
  ['↗', 'Fiche : les 5 appels avant un objectif neutre', 'docs partagés', 'Point : Appel Baron'],
  ['▶', 'Reset synchronisé : exemples LCK', 'youtube.com · 14 min', 'Point : Resets'],
  ['↗', 'Calendrier des officiels Div 2', 'site web', ''],
  ['▶', 'Communication en teamfight : 3 mots maximum', 'youtube.com · 11 min', ''],
  ['▶', 'Back timing après une tour', 'youtube.com · 7 min', ''],
  ['↗', 'Tier list des drafts de la semaine', 'site web', ''],
  ['▶', 'Jungle tracking : lire le premier clear adverse', 'youtube.com · 16 min', ''],
  ['▶', 'Teamfight au drake : placement des carries', 'youtube.com · 13 min', 'Point : Vision'],
  ['↗', 'Guide des power spikes par champion', 'site web', ''],
  ['▶', 'Analyse LCK : contrôle de la rivière', 'youtube.com · 20 min', ''],
  ['▶', 'Mental : rester calme après une première mort', 'youtube.com · 10 min', ''],
  ['↗', 'Fiche : les timers à annoncer en vocal', 'docs partagés', 'Note du 10/11'],
  ['▶', 'Split push à 4-1 : quand et comment', 'youtube.com · 17 min', ''],
  ['▶', 'Lane swap moderne : exemples LEC', 'youtube.com · 15 min', ''],
];
const resRow = ([i, t, s, l]) => `<div class="row"><span style="width:18px;color:${T.goldB}">${i}</span><span style="flex:1"><b>${t}</b><br><span class="note" style="margin:0">${s}</span></span>${l ? '<span class="w">' + chip(l) + '</span>' : ''}</div>`;
const AGENDA = [['VOD', 'Scrim 30/11 G2 · 18:20, Baron perdu sans vision', '10 min'], ['Point', 'Vision avant le drake (ward à −90 s)', '5 min'], ['Point', 'Trades niveau 2 en bot · sans nouvelle depuis 16 j', '5 min'], ['Ressource', 'VOD LEC : setup de vision avant le Baron', 'à voir avant']];
const agRow = ([k, t, d], i, drag) => `<div class="row">${drag ? `<span class="note" style="margin:0;width:14px">${i + 1}</span>` : ''}<span class="chip" style="width:84px;text-align:center">${k}</span><span style="flex:1">${t}</span><span class="note" style="margin:0">${d}</span>${drag ? '<span class="btn q">⋮⋮</span>' : ''}</div>`;
const SESSIONS = [['Mar. 03/12', 'Scrim vs Karmine Academy', 'prêt · visible', 1], ['Jeu. 05/12', 'Entraînement · macro', 'brouillon', 0], ['Sam. 07/12', 'Officiel · Div 2', 'vide', 0], ['Lun. 09/12', 'Scrim vs Vitality.Bee', 'vide', 0], ['Mer. 11/12', 'Entraînement · draft', 'vide', 0], ['Ven. 13/12', 'Scrim vs BDS Academy', 'vide', 0], ['Sam. 14/12', 'Officiel · Div 2', 'vide', 0], ['Mar. 17/12', 'Scrim vs GameWard', 'vide', 0], ['Jeu. 19/12', 'Entraînement · teamfight', 'vide', 0], ['Sam. 21/12', 'Officiel · Div 2', 'vide', 0], ['Lun. 23/12', 'Scrim vs Solary Academy', 'vide', 0], ['Mer. 25/12', 'Repos', 'vide', 0], ['Ven. 27/12', 'Entraînement · macro', 'vide', 0], ['Sam. 28/12', 'Officiel · Div 2', 'vide', 0], ['Lun. 30/12', 'Scrim vs MCES', 'vide', 0], ['Jeu. 02/01', 'Entraînement · draft', 'vide', 0], ['Sam. 04/01', 'Officiel · Div 2', 'vide', 0], ['Mar. 07/01', 'Scrim vs Team BDS', 'vide', 0]];
const SUGGEST = [
  ['VOD', 'Scrim 30/11 G1 · 24:05, teamfight au drake perdu à 4', 'enregistrement du 30/11'],
  ['Point', 'Resets synchronisés après un objectif', 'à démarrer · échéance 15/12'],
  ['VOD', 'Officiel 23/11 · 14:40, Herald pris sans vision', 'enregistrement du 23/11'],
  ['Ressource', 'Wave management : slow push et crash', 'youtube.com · 18 min'],
  ['Note', 'Bot : niveau 2 seulement si notre wave arrive en premier', 'note du 29/11'],
  ['VOD', 'Scrim 28/11 G2 · 08:10, gank bot raté', 'enregistrement du 28/11'],
  ['Point', 'Appel Baron : qui décide, en 3 mots', 'atteint · à consolider'],
  ['Ressource', 'Timers de jungle (article)', 'site web'],
  ['VOD', 'Scrim 26/11 G3 · 31:20, Baron volé', 'enregistrement du 26/11'],
  ['Ressource', 'Pro view : rotations mid après la 1re tour', 'youtube.com · 22 min'],
  ['VOD', 'Officiel 16/11 · 19:55, soul point défendu', 'enregistrement du 16/11'],
  ['Ressource', 'Back timing après une tour', 'youtube.com · 7 min'],
  ['VOD', 'Scrim 25/11 G1 · 11:30, invade niveau 1 raté', 'enregistrement du 25/11'],
  ['Note', 'Après le drake, reset tous ensemble', 'note du 26/11'],
  ['VOD', 'Officiel 09/11 · 27:45, Baron 4 contre 5', 'enregistrement du 09/11'],
  ['Ressource', 'Jungle tracking : lire le premier clear adverse', 'youtube.com · 16 min'],
  ['VOD', 'Scrim 21/11 G2 · 05:50, trade niveau 2 réussi', 'enregistrement du 21/11'],
  ['Point', 'Vision avant le drake (ward à −90 s)', 'en cours · échéance 10/12'],
];
const FEEDBACK = [
  ['02/12', 'Bonne discipline de vision au drake : continue comme ça.'], ['29/11', 'Tu reviens trop tard après la 2e wave : revois la VOD à 18:20.'], ['26/11', 'Objectif « trades » atteint, bravo.'],
  ['22/11', 'Ton premier appel au reset a débloqué la partie : refais-le.'], ['19/11', 'Pense à acheter ta pink à chaque retour en base.'], ['15/11', 'Champion pool : garde Ahri et Orianna, laisse Zoe pour l’instant.'],
  ['12/11', 'Ton tempo en début de partie est meilleur qu’en octobre.'], ['08/11', 'Pas de soloQ avant un officiel : bien respecté.'], ['05/11', 'Plan de développement posé : vision, waves, trades.'], ['01/11', 'Premier 1:1 : objectifs du split discutés.'],
  ['29/10', 'Ta lecture des waves s’améliore, garde le slow push.'], ['26/10', 'Évite de te battre sans info sur le jungler adverse.'], ['22/10', 'Bonne communication en vocal pendant l’officiel.'],
  ['19/10', 'Travaille ton timing de back après la 1re tour.'], ['16/10', 'Bienvenue dans l’équipe : on fixe ton premier 1:1.'], ['13/10', 'Essai validé : ton pool mid convient au style de l’équipe.'], ['10/10', 'Bonne lecture des timers en scrim d’essai.'], ['08/10', 'Essai : attention aux morts solo avant 10 min.'], ['06/10', 'Premier scrim d’essai : bonne communication.'], ['04/10', 'Entretien : objectifs et disponibilités notés.'], ['02/10', 'Candidature reçue : essai prévu la semaine prochaine.'],
];

// ---------------------------------------------------------------- coach tabs
const head = (on) => `<div class="ph"><h1>Coaching</h1><div class="r"><span class="chip ro" style="color:${T.blue};border-color:${T.blue}">Lecture seule · seul le coach modifie</span>${chip('Groupe : Ascend Esport')}</div></div>${tabs(['Champion Pool', 'Draft Sim', 'Scouting', 'Joueurs', 'Suivi équipe', 'Review VOD', 'Rapport hebdo'], 4)}${tabs(['Cette semaine', 'Points et KPI', 'Notes et ressources', 'Ordres du jour'], on)}`;
const pointsTable = (rows, narrow = []) => table(['Point à travailler', 'Statut', 'Échéance', 'KPI lié', 'Évolution', 'Dernière nouvelle'], rows.map(([p, s, d, k, e, c, n]) => [`<b>${p}</b>`, st(s), d, k, e ? `<span style="color:${c}">${e}</span>` : '<span class="note" style="margin:0">—</span>', n]), narrow);
const agendaCard = (cls, player) => card('Prochaine séance · ordre du jour <small>Mar. 03/12 · 19:00 · Scrim vs Karmine Academy</small>', fitList(AGENDA.map((a) => agRow(a)), '+N autres éléments') + `<p class="note w">${player ? 'Préparé par ton coach.' : 'Visible par les joueurs depuis hier · ouvert par 4 joueurs sur 5, pas encore par Nyra.'}</p>`, player ? '' : '<div class="r"><span class="btn">Modifier</span></div>', cls);
const notesCard = (title, cls, more) => card(title, fitList(NOTES.map((n) => noteRow(n, false)), more), '', cls);

const C1 = `<div class="g fill"><div class="s7 col">
${card('Points à travailler <small>visibles des joueurs dans « Conseils du coach »</small>', pointsTable(POINTS.slice(0, 3), [3, 5]) + `<div class="warn" style="margin-top:8px"><b>Sans nouvelle depuis 16 jours : « Trades niveau 2 en bot ».</b> Son KPI n’a pas bougé (Écart de CS @10 : +0,4 depuis 3 semaines, cible +3). <span class="btn" style="margin-left:6px">Ajouter une note</span> <span class="btn q">Repousser l’échéance</span></div>`, '<div class="r"><span class="btn p">+ Point</span></div>')}
${agendaCard('grow-n')}
${notesCard('Notes récentes <small>pour l’équipe</small>', 'grow w', '+N notes plus anciennes · Notes et ressources ›')}</div>
<div class="s5 col">${card('Suivi hebdo <small>semaine du 25/11</small>', `<div class="row ro"><span>Avis du coach</span><span class="stars" style="margin-left:auto">★★★★☆</span></div><p class="note ro" style="margin:0 0 4px">« Semaine solide, les scrims du jeudi sont à revoir. »</p><div class="row co"><span>Ton avis sur la semaine</span><span class="stars" style="margin-left:auto">★★★★☆</span></div><div class="field">Un mot pour l’équipe (facultatif)…</div><div class="co" style="display:flex;gap:8px;margin-top:8px"><span class="btn p">Enregistrer</span><span class="btn q">Pas cette semaine</span></div>
<div class="row" style="margin-top:6px"><span>Avis des joueurs</span><b class="big" style="margin-left:auto">3,8</b><span class="note" style="margin:0">/ 5 · 4 réponses sur 5</span></div>
<div style="display:flex;gap:6px;flex-wrap:wrap">${['« bonne synergie bot »', '« fatigué »', '« les scrims tiltent »', '« confiant »'].map((m) => chip(m)).join('')}</div>`)}
${card('KPI suivis <small>en tête des Stats collectives et des fiches</small>', `<div class="kcs">${kpiBlock(KPIS[0])}${kpiBlock(KPIS[1], 'w')}</div>`, '<div class="r"><span class="btn q nav">Tout voir ›</span></div>', 'grow')}</div></div>`;

const C2 = `${card('Points à travailler <small>4 · 1 sans nouvelle</small>', pointsTable(POINTS, [5]), `<div class="r">${chip('Tous', 1)}${chip('En cours')}${chip('Atteints')}<span class="btn p">+ Point</span></div>`)}
<div class="g fill">${KPIS.map((k) => `<div class="s3 col">${card(k.n, `<div class="row" style="border:0;padding:0 0 4px"><span class="big" style="${k.warn ? `color:${T.grave}` : ''}">${fmt(k, k.p.at(-1))}</span><span class="note" style="margin:0 0 0 auto">${k.src}</span></div><div class="kcw">${kc(k)}</div><div class="read">${k.read.map((r) => `<span>${r}</span>`).join('')}</div>`, '', 'grow')}</div>`).join('')}</div>
${card('', `<div class="row" style="border:0;padding:0"><span>Ajouter un KPI suivi</span><span class="field" style="flex:1">Chercher parmi les KPI des Stats collectives et des fiches de session…</span><span class="btn p">Suivre</span></div><p class="note">Un KPI suivi a une cible (facultative) ; il passe en tête des Stats collectives et des fiches de session, avec un repère « suivi par le coach ».</p>`, '', 'edit')}`;

const C3 = `<div class="g fill"><div class="s7 col">${card('Notes pour l’équipe <small>24 notes</small>', fitList(NOTES.map((n) => noteRow(n)), '+N notes plus anciennes · Tout afficher') + '<div class="field" style="margin-top:8px">Écrire une note pour l’équipe… (rattacher à un point en option)</div>', '', 'grow')}</div>
<div class="s5 col">${card('Ressources <small>liens YouTube et autres</small>', fitList(RES.map(resRow), '+N ressources · Tout afficher') + `<div style="display:flex;gap:8px;margin-top:8px"><span class="field" style="flex:1">Coller un lien…</span><span class="btn p">Ajouter</span></div>`, '', 'grow')}</div></div>`;

const PLAYERS = [['Kael', 'Top', 1, 1, '3/3', '6/6'], ['Rook', 'Jungle', 1, 0, '3/3', '6/6'], ['ExCiiD', 'Mid', 1, 1, '2/3', '5/6'], ['Nyra', 'ADC', 0, 0, '1/3', '4/6'], ['Sol', 'Support', 1, 1, '3/3', '6/6']];
const okc = (v) => (v ? `<span style="color:${T.win}">✓ oui</span>` : `<span style="color:${T.grave}">pas encore</span>`);
const ASSID = card('Assiduité · séance du 03/12 <small>visible du coach et du staff</small>', table(['Joueur', 'Ordre du jour ouvert', 'Ressource à voir avant', 'Fiches de session (sem.)', 'Présence (6 dern. séances)'], PLAYERS.map(([n, r, a, v, f, p]) => [`<b>${n}</b> <span class="note" style="margin:0">${r}</span>`, okc(a), okc(v), f, p]), [2, 4]) + `<div class="kcw ro" style="flex-direction:column;margin-top:8px"><div class="row" style="border:0;padding:2px 0"><b>Ordre du jour ouvert avant la séance (équipe)</b><span style="margin-left:auto;color:${T.goldB}">80 %</span></div>${kc({ p: [60, 80, 60, 80, 100, 80], t: 100, s: null, b: 'up', u: ' %' })}</div>`, '', 'grow-s assid');
const C4 = `<div class="g fill"><div class="s4 col">${card('Séances du Planning', fitList(SESSIONS.map(([d, t, s, on]) => `<div class="row" style="${on ? `box-shadow:inset 2px 0 0 ${T.gold};padding-left:8px` : ''}"><span style="flex:1"><b>${d}</b><br><span class="note" style="margin:0">${t}</span></span>${chip(s, on)}</div>`), '+N séances plus tard · Planning ›'), '', 'grow')}</div>
<div class="s8 col">${card('Ordre du jour · Mar. 03/12, Scrim vs Karmine Academy <small>les joueurs le voient avant la séance</small>', `${AGENDA.map((a, i) => agRow(a, i, true)).join('')}
<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><span class="btn">+ Texte</span><span style="margin-left:auto" class="chip on">Visible par les joueurs ✓</span></div>`, '<div class="r"><span class="note" style="margin:0">20 min prévues</span></div>')}
${ASSID}
${card('À ajouter <small>moments VOD récents, points ouverts, ressources et notes</small>', fitList(SUGGEST.map(([k, t, s]) => `<div class="row"><span class="chip" style="width:84px;text-align:center">${k}</span><span style="flex:1">${t}<br><span class="note" style="margin:0">${s}</span></span><span class="btn">+ Ajouter</span></div>`), '+N autres · Chercher…'), `<div class="r">${chip('Tout', 1)}${chip('VOD')}${chip('Points')}${chip('Ressources')}</div>`, 'grow edit')}</div></div>`;

// ---------------------------------------------------------------- player views
const PH = (on) => `<div class="ph"><h1>Coaching</h1><span class="sub">Ce que ton staff prépare pour toi et l’équipe</span></div>${tabs(['Mon plan de développement', 'Équipe', 'Ressources'], on)}`;
const P1 = `${PH(1)}<div class="g fill"><div class="s7 col">${agendaCard('', true)}
${card('Points à travailler par l’équipe', POINTS.filter((p) => p[1] !== 'Atteint').map(([p, s, d, k, e, c]) => `<div class="row"><b style="flex:1">${p}</b>${st(s === 'Sans nouvelle' ? 'En cours' : s)}<span class="note" style="margin:0;width:90px">échéance ${d}</span>${e ? `<span style="color:${c};width:110px;text-align:right">${e}</span>` : '<span style="width:110px"></span>'}</div>`).join(''))}
${notesCard('Notes du coach', 'grow', '+N notes plus anciennes')}</div>
<div class="s5 col">${card('Ton avis sur la semaine <small>facultatif, anonyme pour l’équipe</small>', `<div class="row" style="border:0"><span>Comment s’est passée ta semaine ?</span><span class="stars" style="margin-left:auto">☆☆☆☆☆</span></div><div class="field">Un mot (facultatif)…</div><div style="display:flex;gap:8px;margin-top:8px"><span class="btn p">Envoyer</span><span class="btn q">Pas cette semaine</span></div>`)}
${card('KPI suivis par le coach', `<div class="kcs">${kpiBlock(KPIS[0])}${kpiBlock(KPIS[1], 'w')}</div>`, '', 'grow')}</div></div>`;
const MYKPI = { n: 'Wards posés avant un objectif (toi)', p: [38, 42, 47, 51, 55, 58], t: 60, s: 1, b: 'up', u: ' %' };
const P2 = `${PH(0)}<div class="g fill"><div class="s8 col">${card('Plan de développement <small>Split S1 · tempo mid · 21/11 → 21/12 · par ton coach</small>', table(['Axe', 'Consigne', 'État'], [['<b>Gestion des waves</b>', 'Slow push avant chaque back : crash, puis reset', chip('Actif', 0, T.blue)], ['<b>Contrôle de la vision</b>', 'Une pink et un sweep 1 min avant chaque objectif neutre', chip('Actif', 0, T.blue)], ['<b>Trades</b>', 'Trade quand le sort clé adverse est en cooldown', chip('Terminé', 0, T.win)]]))}
${card('Tes objectifs <small>assignés par ton coach</small>', table(['Objectif', 'Consigne', 'Échéance', 'État'], [['<b>Contrôle de la vision</b>', 'Ward avant chaque objectif', '06/12', chip('En cours', 0, T.blue)], ['<b>Personnalisé</b>', '« Parle en premier au reset, même pour dire que tu ne sais pas »', '10/12', chip('En cours', 0, T.blue)]]))}
${card('Ta progression · Contrôle de la vision <small>tes fiches de session</small>', kpiBlock(MYKPI) + '<div class="read"><span><b>+16 pts</b> depuis que l’axe est posé · cible dans <b>~1 sem.</b></span></div>', '', 'grow')}</div>
<div class="s4 col">${card('Prochain 1:1', `<span class="big">Lun. 08/12</span><p class="note">Après le débrief VOD.</p><div class="field" style="margin-top:8px">Ce dont tu veux parler…</div>`)}
${card('Retours de ton coach', fitList(FEEDBACK.map(([d, t]) => `<div class="row" style="align-items:flex-start"><span class="d">${d}</span><span style="flex:1">${t}</span></div>`), '+N retours plus anciens'), '', 'grow')}</div></div>`;
const DASH = card('Conseils du coach <small>Coaching › Équipe</small>', `${POINTS.slice(0, 2).map(([p, s, d]) => `<div class="row"><b style="flex:1">${p}</b><span class="note" style="margin:0">avant le ${d}</span></div>`).join('')}<div class="row"><span style="flex:1">Ordre du jour de la séance de ce soir (4 éléments)</span><span class="btn">Voir ›</span></div>`);

// ---------------------------------------------------------------- empty states (ghost previews fill the space) + custom objective
const GHOST_P = ['Vision avant les objectifs', 'Resets synchronisés', 'Appels Baron', 'Trades niveau 2', 'Wave prête avant le drake', 'Communication en teamfight', 'Back timing après une tour', 'Jungle tracking à 3:15', 'Rotations mid après la 1re tour', 'Pinks posées à chaque retour'];
const GHOST_A = [['VOD', 'Un moment précis d’une partie enregistrée', '10 min'], ['Point', 'Un point à travailler de l’équipe', '5 min'], ['Ressource', 'Une vidéo à regarder avant la séance', 'à voir avant'], ['Texte', 'Échauffement : 2 parties de soloQ en duo', '30 min'], ['VOD', 'Le teamfight du drake de la dernière scrim', '8 min'], ['Point', 'Resets synchronisés', '5 min'], ['Texte', 'Débrief : chacun dit une chose à garder', '5 min'], ['Ressource', 'Pro view : rotations mid', 'à voir avant']];
const E1 = `${head(0)}<div class="g fill r2">
<div class="s6 col">${card('Points à travailler', `<p>Aucun point pour l’instant.</p><p class="note">Un point est un axe pour toute l’équipe, avec une échéance et un KPI pour voir s’il avance. Les joueurs le voient dans « Conseils du coach ».</p><div style="margin:8px 0 6px;display:flex;gap:8px;flex-wrap:wrap">${GHOST_P.slice(0, 3).map((x) => chip('+ ' + x)).join('')}<span class="btn p">+ Point</span></div>` + fitList(GHOST_P.map((x, i) => `<div class="row ghost"><b style="flex:1">${x}</b>${chip(i % 3 ? 'En cours' : 'À démarrer')}<span class="note" style="margin:0">échéance ${10 + i}/12</span></div>`), ''), '<div class="r"><span class="ex-tag">exemple</span></div>', 'grow')}</div>
<div class="s6 col">${card('Suivi hebdo', `<p>Pas encore d’avis cette semaine.</p><p class="note">Le lundi, chaque joueur peut noter sa semaine (1 à 5 et un mot). Toi aussi, si tu veux. La courbe suit la moyenne.</p><div class="kcw ghost">${kc({ p: [3.2, 3.5, 3.1, 3.8, 3.6, 3.9], t: null, s: null, b: 'up', ghost: true })}</div>`, '<div class="r"><span class="ex-tag">exemple</span></div>', 'grow')}</div>
<div class="s6 col">${card('Prochaine séance', `<p>Aucune séance d’équipe planifiée.</p><p class="note">Planifie-en une dans Management › Planning, puis prépare son ordre du jour ici : VOD, points, ressources.</p><div style="margin:8px 0 6px"><span class="btn">Ouvrir le Planning</span></div>` + fitList(GHOST_A.map((a) => `<div class="ghost">${agRow(a)}</div>`), ''), '<div class="r"><span class="ex-tag">exemple</span></div>', 'grow')}</div>
<div class="s6 col">${card('KPI suivis', `<p>Aucun KPI suivi.</p><p class="note">Choisis 2 à 4 KPI des Stats collectives ou des fiches de session : ils passent en tête de ces pages avec leur courbe, leur cible et le repère « point posé ».</p><div style="margin:8px 0 6px"><span class="btn">Choisir des KPI</span></div><div class="kcw ghost">${kc({ p: [44, 48, 52, 55, 58, 61], t: 65, s: 2, b: 'up', u: ' %', ghost: true })}</div>`, '<div class="r"><span class="ex-tag">exemple</span></div>', 'grow')}</div></div>`;
const J1 = `<div class="ph"><h1>Coaching</h1></div>${tabs(['Champion Pool', 'Draft Sim', 'Scouting', 'Joueurs', 'Suivi équipe', 'Review VOD', 'Rapport hebdo'], 3)}
${card('Objectifs assignés · Nyra', table(['Objectif', 'Consigne', 'Échéance', 'État'], [['Contrôle de la vision', 'Ward avant chaque objectif', '06/12', 'En cours']]) + `<div style="display:grid;grid-template-columns:240px 140px 1fr auto;gap:8px;align-items:center;margin-top:10px"><span class="chip on">Objectif : personnalisé ▾</span><span class="chip">Échéance 10/12</span><span class="field" style="color:${T.hi}">Parle en premier au reset, même pour dire que tu ne sais pas</span><span class="btn p">Assigner à Nyra</span></div><p class="note">Le menu propose les fondamentaux, puis « Personnalisé : texte libre » en dernier. Un objectif personnalisé n’a pas de mesure automatique : le coach le juge à la main (atteint, en cours).</p>`)}`;

// ---------------------------------------------------------------- mobile (player, web)
const M1 = `<div class="ph" style="min-height:0"><h1 style="font-size:22px">Coaching</h1></div>${tabs(['Mon plan', 'Équipe', 'Ressources'], 1)}
${card('Prochaine séance <small>ce soir 19:00</small>', [['VOD', 'Scrim 30/11 G2 · Baron perdu'], ['Point', 'Vision avant le drake'], ['Ressource', 'Setup de vision avant le Baron']].map(([k, t]) => `<div class="row"><span class="chip" style="width:76px;text-align:center">${k}</span><span>${t}</span></div>`).join(''))}
${card('Points de l’équipe', POINTS.slice(0, 3).map(([p, s, d]) => `<div class="row"><b style="flex:1">${p}</b><span class="note" style="margin:0">${d}</span></div>`).join(''))}
${card('Ta semaine', `<div class="row" style="border:0"><span class="stars" style="font-size:22px">☆☆☆☆☆</span><span class="btn p" style="margin-left:auto">Envoyer</span></div>`)}
${card('KPI suivi par le coach', `<div class="kcw" style="height:150px">${kc(KPIS[0])}</div>`)}
${card('Notes du coach', NOTES.slice(0, 3).map(([d, t]) => `<div class="row" style="align-items:flex-start"><span class="d">${d}</span><span style="flex:1">${t}</span></div>`).join(''))}`;

const FRAMES = [
  ['coach-1-semaine', 'Coaching', head(0) + C1, [1440, 1024, 1920]], ['coach-2-points-kpi', 'Coaching', head(1) + C2, [1440, 1024, 1920]], ['coach-3-notes-ressources', 'Coaching', head(2) + C3, [1440, 1024, 1920]], ['coach-4-ordres-du-jour', 'Coaching', head(3) + C4, [1440, 1024, 1920]],
  ['coach-vide', 'Coaching', E1, [1440, 1024, 1920]],
  ['staff-1-semaine', 'Coaching', head(0) + C1, [1440, 1024, 1920], { staff: true }], ['staff-2-points-kpi', 'Coaching', head(1) + C2, [1440, 1024, 1920], { staff: true }], ['staff-3-notes-ressources', 'Coaching', head(2) + C3, [1440, 1024, 1920], { staff: true }], ['staff-4-ordres-du-jour', 'Coaching', head(3) + C4, [1440, 1024, 1920], { staff: true }],
  ['joueur-1-equipe', 'Coaching', P1, [1440, 1024, 1920]], ['joueur-2-plan', 'Coaching', P2, [1440, 1024, 1920]],
];
const EXCERPTS = [['coach-joueurs-objectif-perso', 'Coaching', J1, 'main'], ['joueur-dashboard-conseils', 'Tableau de bord', DASH, '.card']];
const b = await chromium.launch({ channel: 'msedge' });
const rep = [];
const ready = async (p) => { await p.waitForLoadState('networkidle'); await p.waitForFunction(() => document.body.dataset.ready === '1'); await p.waitForTimeout(150); };
for (const [id, nav, body, widths, opts] of FRAMES) for (const W of widths) {
  const H = W === 1024 ? 768 : W === 1920 ? 1080 : 900;
  const f = `${OUT}${id}${W === 1440 ? '' : '-' + W}`;
  writeFileSync(f + '.html', page(W, nav, body, opts));
  const p = await b.newPage({ viewport: { width: W, height: H } }); await p.goto('file:///' + f + '.html'); await ready(p);
  const m = await p.evaluate(() => {
    const main = document.querySelector('main'), cards = [...main.querySelectorAll('.card')].filter((c) => c.offsetParent);
    const bottom = Math.max(...cards.map((c) => c.getBoundingClientRect().bottom));
    let inner = 0; for (const L of main.querySelectorAll('.fit')) { if (!L.offsetParent) continue; const vis = [...L.children].filter((c) => c.offsetParent); const last = vis.length ? Math.max(...vis.map((c) => c.getBoundingClientRect().bottom)) : L.getBoundingClientRect().top; inner = Math.max(inner, Math.round(L.getBoundingClientRect().bottom - last)); }
    const over = Math.max(0, main.scrollHeight - main.clientHeight, ...[...main.querySelectorAll('.card')].filter((c) => c.offsetParent).map((c) => c.scrollHeight - c.clientHeight));
    const cols = [...main.querySelectorAll('.fill > .col')].map((c) => Math.round(c.getBoundingClientRect().bottom));
    return { gap: Math.round(innerHeight - bottom), inner, over, cols };
  });
  await p.screenshot({ path: f + '.png' }); await p.close();
  rep.push(`${id} @${W}×${H}: vide en bas ${m.gap} px · vide max dans une liste ${m.inner} px · ${m.over > 1 ? 'DÉBORDE ' + m.over : 'sans scroll'} · bas des colonnes ${[...new Set(m.cols)].join('/')}`);
}
for (const [id, nav, body, sel] of EXCERPTS) {
  const f = `${OUT}${id}`; writeFileSync(f + '.html', page(1440, nav, body, { ex: true }));
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.goto('file:///' + f + '.html'); await ready(p);
  if (sel === '.card') await p.addStyleTag({ content: 'main{max-width:640px}' });
  await p.locator(sel).first().screenshot({ path: f + '.png' }); await p.close(); rep.push(`${id}: extrait (${sel})`);
}
{ const f = `${OUT}joueur-mobile`; writeFileSync(f + '.html', page(390, 'Coaching', M1, { side: false, ex: true }).replace('main{flex:1;min-width:0;padding:16px 24px;', 'main{flex:1;min-width:0;padding:14px 14px 20px;').replace('max-width:1280px', 'max-width:none')); const p = await b.newPage({ viewport: { width: 390, height: 844 } }); await p.goto('file:///' + f + '.html'); await ready(p); const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.screenshot({ path: f + '.png', fullPage: true }); await p.close(); rep.push(`joueur-mobile @390: page de ${h} px (scroll mobile normal)`); }
await b.close(); console.log(rep.join('\n'));
