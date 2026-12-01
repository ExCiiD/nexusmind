// v2/42 · Lot 16 : Statistiques (Analyse), mise en page propre en Cendre et or. Every piece of data kept.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/42-statistiques-r2';
const T = { ground: '#0D0A06', panel: 'rgba(28,20,12,.92)', raised: '#2A1D11', bronze: '#6B5330', line: '#3D2F1F', text: '#D9CDB8', low: '#A8987D', hi: '#F5E3BE', gold: '#D4A24C', goldB: '#F0C873', win: '#7FCB8E', fatale: '#F08A7E', grave: '#F0A860' };
const V = '16.23.1', ICON = (c) => `https://ddragon.leagueoflegends.com/cdn/${V}/img/champion/${c}.png`;
const fr = (n, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u2009');
const sign = (n, d = 0, u = '') => (n > 0 ? '+' : n < 0 ? '−' : '') + fr(Math.abs(n), d) + u;
const up = (good) => `<em style="color:${good ? T.win : T.grave}">`;

// ---------------------------------------------------------------- 1. ta semaine
const week = `<section id="semaine" class="sec"><h2>Ta semaine</h2>
<div class="g12">
 <div class="c8 card verdict">
  <div class="vtop"><b>12 parties · 7 victoires (58 %) · 5 revues</b><span>La semaine d’avant : 44 %. <em style="color:${T.win}">+14 pts</em></span></div>
  <div class="focus"><span class="tag">Focus</span><p>« Mort avant un objectif » est ton erreur principale : 6 de tes 15 dernières parties. Fais-en ton objectif.</p><small>Basé sur 15 parties, confirmé par 2 autres signaux.</small><button>Objectif suggéré : Contrôle de la vision</button></div>
  <ul class="ins">
   <li><i style="background:${T.grave}"></i><div><b>Les morts précoces reviennent</b> : 5 parties sur 15 avec au moins 2 morts avant 10:00. Ne trade que lorsque ton sort clé est disponible.<small>15 parties · 1 autre signal</small></div><button>Objectif : Tempo</button></li>
   <li><i style="background:${T.win}"></i><div><b>Ton farm progresse</b> : 6,4 CS/min récemment contre 5,9 avant.<small>Comparé à ta moyenne sur 40 parties</small></div></li>
   <li><i style="background:${T.low}"></i><div><b>4 parties attendent une revue.</b> Même 5 minutes valent mieux que rien.<small>Sur tes 10 dernières parties</small></div><button>Faire les revues</button></li>
  </ul>
 </div>
 <div class="c4 col">
  <div class="card"><h3>Priorité de la semaine</h3><p class="big">Pas de ward avant l’objectif</p><p class="low">12 fois en 7 jours, surtout en début de partie.</p></div>
  <div class="card"><h3>Règle de l’équipe</h3><p class="big">Pink dans la fosse à −1:00</p></div>
  <div class="card"><h3>Progrès sur ton objectif</h3><p class="prog">Mort sans vision <b>1,1 → <em style="color:${T.win}">0,7</em></b> <small>par partie, 20 parties</small></p><p class="low">Série : 3 semaines avec 3 revues ou plus.</p></div>
  <div class="card"><h3>Tendances détectées <small>6 dernières sessions</small></h3>
   <p class="pat"><i style="background:${T.fatale}"></i>6,2 morts par partie sur 20 parties : travaille la régulation des morts (objectif Tempo).</p>
   <p class="pat"><i style="background:${T.grave}"></i>Taux de revue 58 % : 9 complètes, 5 partielles (une partielle compte pour moitié).</p></div>
 </div>
</div></section>`;

// ---------------------------------------------------------------- 2. ce qui te fait gagner
const IND = [['Winrate', '55 %', null, '—', '50,6 % → 55 %', 5, ' pts'], ['KDA', '3,4', [.35, .55, .62], '2,8', '2,9 → 3,4', .5], ['CS/min', '7,6', [.4, .62, .7], '6,9', '7,1 → 7,6', .5], ['Écart de gold à 15:00', '+210 g', [.3, .6, .58], '0 g', '+170 → +210 g', 40, ' g'], ['Vision par minute', '0,9', [.1, .45, .12], '0,9', '1,3 → 0,9', -.4], ['Morts avant 15:00', '1,8', [.3, .6, .55], '2,0', '1,8 → 1,8', .2], ['Score de la partie', '6,3', [.35, .6, .52], '6,0', '6,0 → 6,3', .3]];
const band = (r) => r ? `<svg width="150" height="14"><line x1="0" x2="150" y1="7" y2="7" stroke="${T.line}"/><rect x="${r[0] * 150}" y="3" width="${(r[1] - r[0]) * 150}" height="8" rx="2" fill="${T.raised}" stroke="${T.bronze}"/><line x1="${r[2] * 150}" x2="${r[2] * 150}" y1="0" y2="14" stroke="${T.hi}" stroke-width="2"/></svg>` : '<span class="low">—</span>';
const pts = [-2600, -1800, -1400, -900, -600, -300, -150, 120, 260, 400, 520, 700, 820, 950, 1100, 1300, 1500, 1700, 1900, 2300, 2600, -500];
const res = [0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0];
const X = (g) => 30 + (g + 3000) / 6000 * 440;
const scatter = `<svg width="500" height="150" viewBox="0 0 500 150">
 <rect x="${X(0)}" y="18" width="${X(3000) - X(0)}" height="104" fill="${T.win}" opacity=".06"/>
 <line x1="${X(0)}" x2="${X(0)}" y1="12" y2="126" stroke="${T.low}" stroke-dasharray="3 3"/>
 <text x="${X(0)}" y="142" fill="${T.low}" font-size="11" text-anchor="middle">0 g</text><text x="${X(-3000)}" y="142" fill="${T.low}" font-size="11">−3 000 g</text><text x="${X(3000)}" y="142" fill="${T.low}" font-size="11" text-anchor="end">+3 000 g</text>
 <text x="0" y="48" fill="${T.win}" font-size="12" font-weight="700">V</text><text x="0" y="100" fill="${T.fatale}" font-size="12" font-weight="700">D</text>
 ${pts.map((g, i) => `<circle cx="${X(g)}" cy="${res[i] ? 44 + (i % 3) * 4 : 96 + (i % 3) * 4}" r="5" fill="${res[i] ? T.win : T.fatale}" fill-opacity=".85" stroke="${T.ground}" stroke-width="1.5"/>`).join('')}
 <text x="${X(1500)}" y="24" fill="${T.hi}" font-size="12" text-anchor="middle">devant : 78 % de victoires</text><text x="${X(-1500)}" y="24" fill="${T.low}" font-size="12" text-anchor="middle">derrière : 31 %</text>
</svg>`;
const meter = (rows) => rows.map(([l, n, wr]) => `<div class="mt"><span>${l}<small>${n}</small></span><span class="bar"><i style="width:${wr}%;background:${wr >= 55 ? T.win : wr >= 48 ? T.low : T.grave}"></i></span><b>${wr} %</b></div>`).join('');
const win = `<section id="gagner" class="sec"><div class="sh"><h2>Ce qui te fait gagner</h2>
 <div class="filters"><span class="chip on">ExCiiD (principal)</span><span class="chip">Smurf</span><span class="chip">Tous les comptes</span><span class="sep"></span><span class="seg"><b>Solo/Duo + Flex</b><span>Solo/Duo</span><span>Flex</span></span><span class="chip">Patch : tous ▾</span><span class="chip">Jungle uniquement</span></div></div>
<div class="g12">
 <div class="c5 card hero"><p class="low">Ce qui te fait gagner · 20 parties de la saison</p><p class="head">Devant à 15:00, tu gagnes <b>78 %</b> du temps ; derrière, <b class="bad">31 %</b>.</p><p class="low">Chaque point est une partie (n = 22) ; à droite du trait, tu étais devant en or à 15:00.</p></div>
 <div class="c7 card center">${scatter}</div>
 <div class="c12 card"><table class="t"><thead><tr><th>Indicateur</th><th class="n">Toi</th><th>Ta plage habituelle (p25-p75, trait = maintenant)</th><th class="n">Joueurs de ton niveau</th><th class="n">Tendance</th></tr></thead><tbody>
 ${IND.map(([l, v, r, ref, tr, d, u = '']) => `<tr><td>${l}</td><td class="n"><b>${v}</b></td><td>${band(r)}</td><td class="n">${ref}</td><td class="n">${tr} ${up(l.startsWith('Vision') ? false : d >= 0)}${d >= 0 ? '▲' : '▼'} ${sign(d, Math.abs(d) < 1 ? 2 : 0, u)}</em></td></tr>`).join('')}
 </tbody></table><p class="note">Colonne « Joueurs de ton niveau » : médiane des joueurs de ton niveau à ton rôle (winrate et score n’en ont pas).</p></div>
 <div class="c4 card"><h3>Ce qui compte pour toi</h3>
  ${[['Morts', 88, 'moins → plus de victoires'], ['Vision par minute', 62, 'plus → plus de victoires'], ['Participation aux kills', 40, 'plus → plus de victoires']].map(([l, w, s]) => `<div class="imp"><span>${l}<small>${s}</small></span><span class="bar"><i style="width:${w}%;background:${T.gold}"></i></span></div>`).join('')}
  <p class="note">Régression sur tes 40 dernières parties : une corrélation, pas une garantie. Levier principal : Tempo.</p></div>
 <div class="c4 card"><h3>Toi au meilleur vs au pire</h3><table class="t sm"><thead><tr><th></th><th class="n">10 meilleures</th><th class="n">10 pires</th></tr></thead><tbody>
  ${[['Morts', '3', '7'], ['Vision par minute', '1,3', '0,9'], ['Participation aux kills', '68,4', '49,2'], ['CS par minute', '6,6', '5,5']].map(([l, a, b]) => `<tr><td>${l}</td><td class="n" style="color:${T.win}">${a}</td><td class="n" style="color:${T.fatale}">${b}</td></tr>`).join('')}
 </tbody></table><p class="note">Selon l’indice de performance. Une tendance, pas une règle absolue.</p></div>
 <div class="c4 card alone"><h3>Selon la durée</h3>${meter([['Moins de 25 min', 'n = 8', 67], ['25 à 32 min', 'n = 9', 56], ['Plus de 32 min', 'n = 5', 40]])}
  <h3 class="mt2">Après les défaites</h3>${meter([['Après une victoire', 'n = 20', 60], ['Après une défaite', 'n = 17', 53]])}<p class="note">Après 2 défaites de suite, ton winrate tombe à 29 % (n = 7). Plus longue série : 6 défaites.</p>
  <h3 class="mt2">Selon l’heure</h3>${meter([['Matin (6h-12h)', 'n = 12', 67], ['Après-midi (12h-18h)', 'n = 14', 57], ['Soirée (18h-0h)', 'n = 12', 58], ['Nuit (0h-6h)', 'n = 12', 33]])}</div>
</div></section>`;

// ---------------------------------------------------------------- 3. profil
const AX = [['KDA', 62, 58], ['CS/min', 45, 48], ['Gold/min', 45, 42], ['Dégâts/min', 66, 60], ['KP', 75, 70], ['First blood', 34, 30], ['CS@15', 79, 74], ['XP@15', 81, 76], ['Gold@15', 20, 28]];
const R = 120, cx = 170, cy = 160, n = AX.length, pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
const poly = (k) => AX.map((a, i) => pt(i, a[k]).map((x) => x.toFixed(1)).join(',')).join(' ');
const ring = (v) => AX.map((_, i) => pt(i, v).map((x) => x.toFixed(1)).join(',')).join(' ');
const [wx, wy] = pt(8, 20), [lx, ly] = pt(4, 75), [ox2, oy2] = pt(6, 74);
const radar = `<svg width="340" height="330" viewBox="0 0 340 330">
 ${[100, 66, 33].map((v) => `<polygon points="${ring(v)}" fill="none" stroke="${T.line}"/>`).join('')}${AX.map((_, i) => { const [x, y] = pt(i, 100); return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${T.line}"/>`; }).join('')}
 <polygon points="${poly(2)}" fill="none" stroke="${T.low}" stroke-width="1.3" stroke-dasharray="4 3"/>
 <polygon points="${poly(1)}" fill="${T.gold}" fill-opacity=".22" stroke="${T.goldB}" stroke-width="1.8"/>
 ${AX.map(([l], i) => { const [x, y] = pt(i, 124); return `<text x="${x}" y="${y + 4}" text-anchor="middle" fill="${i === 8 ? T.grave : T.low}" font-size="11.5" font-weight="${i === 8 ? 700 : 400}">${l}</text>`; }).join('')}
 <circle cx="${wx}" cy="${wy}" r="4.5" fill="${T.grave}"/>
</svg>`;
const ENG = [['Or d’écart à 10:00', '+320 g', '0 g', '71'], ['XP d’écart à 10:00', '+48', '+10', '62'], ['CS d’écart à 10:00', '+1,8', '+0,5', '58'], ['Premier retour à la base', '6:52', '6:28', '—'], ['Or dépensé au premier retour', '940 g', '1 010 g', '42'], ['Wards avant un objectif', '1,4', '1,1', '66'], ['Objectifs avec vision devant', '52 %', '48 %', '55']];
const profile = `<section id="profil" class="sec"><h2>Ton profil de joueur</h2><div class="g12">
 <div class="c5 card center col"><div class="rh"><h3>Empreinte</h3><span class="low">score 56 / 100 · percentiles parmi les joueurs de ton niveau</span></div>${radar}<p class="lg"><i class="sw"></i>15 dernières parties <i class="sw d"></i>40 dernières</p><p class="weak">Ton point le plus faible : <b>Gold@15</b> (20). Il recule : 28 sur tes 40 dernières.</p><p class="low">Survole un axe pour sa valeur. <a>Voir le détail ›</a></p></div>
 <div class="c7 card"><h3>Chiffres du moteur <small>17 dernières parties, Mid, comparées à ton niveau · 3 sans timeline</small></h3><table class="t"><thead><tr><th>Mesure</th><th class="n">Toi</th><th class="n">Ton niveau</th><th>Ta place</th></tr></thead><tbody>
 ${ENG.map(([l, a, b, p]) => `<tr><td>${l}</td><td class="n"><b>${a}</b></td><td class="n">${b}</td><td>${p === '—' ? '<span class="low">—</span>' : `<span class="bar w"><i style="width:${p}%;background:${+p >= 60 ? T.win : +p >= 45 ? T.low : T.grave}"></i></span> <span class="pl">${p} / 100</span>`}</td></tr>`).join('')}
 </tbody></table><p class="note">Devant en vision avant un objectif, ton équipe le prend 67 % du temps ; derrière, 33 %. 58 retours à la base, dont 9 avec moins de 500 g dépensés ; 2,1 par partie avant 14:00. La vision compte les wards de toute la carte dans les 90 s avant l’objectif.</p></div>
</div></section>`;

// ---------------------------------------------------------------- 4. champions
const POOL = [['Lillia', 24, 58, 3.9, 7.8, 6.2, 'en hausse'], ['Viego', 18, 50, 3.1, 7.4, 6.2, 'en baisse'], ['Ahri', 12, 50, 3.61, 6.3, 4.7, '—'], ['Kaisa', 9, 67, 3.43, 6.3, 4.4, '—'], ['Sylas', 8, 50, 3.28, 6.3, 5.0, '—'], ['Kindred', 8, 38, 2.84, 6.1, 5.4, '—'], ['Jinx', 7, 43, 2.94, 6.4, 4.6, '—'], ['Ezreal', 3, 100, 8.71, 6.7, 2.3, '—'], ['Xayah', 3, 67, 3.73, 6.5, 5.0, '—']];
const champs = `<section id="champions" class="sec"><h2>Champions, rôles et duos</h2><div class="g12">
 <div class="c7 card"><h3>Ton pool <small>toutes les parties classées de la saison (86) · tendance = 10 dernières vs 10 d’avant</small></h3><table class="t"><thead><tr><th>Champion</th><th class="n">Parties</th><th>Victoires</th><th class="n">KDA</th><th class="n">CS/min</th><th class="n">Morts</th><th class="n">Tendance</th></tr></thead><tbody>
 ${POOL.map(([c, g, w, k, cs, d, tr]) => `<tr class="${g < 3 ? 'dim' : ''}"><td class="ch"><img src="${ICON(c)}">${c === 'Kaisa' ? 'Kai’Sa' : c}</td><td class="n">${g}</td><td><span class="bar w"><i style="width:${w}%;background:${w >= 55 ? T.win : w >= 48 ? T.low : T.grave}"></i></span> ${w} %</td><td class="n">${fr(k, 2)}</td><td class="n">${fr(cs, 1)}</td><td class="n">${fr(d, 1)}</td><td class="n" style="color:${tr === 'en hausse' ? T.win : tr === 'en baisse' ? T.grave : T.low}">${tr}</td></tr>`).join('')}
 </tbody></table><p class="note">Moins de 3 parties : grisé, à prendre avec des pincettes.</p></div>
 <div class="c5 col">
  <div class="card"><h3>Par rôle</h3><table class="t sm"><thead><tr><th>Rôle</th><th class="n">Part</th><th class="n">Parties</th><th>Victoires</th><th class="n">KDA</th><th class="n">Or à 15:00</th></tr></thead><tbody>
   ${[['Mid', 74, 64, 56, '3,20', '+210 g'], ['Jungle', 19, 16, 44, '2,80', '−90 g'], ['ADC', 7, 6, 50, '3,00', '—']].map(([r, p, g, w, k, o]) => `<tr><td>${r}</td><td class="n">${p} %</td><td class="n">${g}</td><td><span class="bar s"><i style="width:${w}%;background:${w >= 55 ? T.win : w >= 48 ? T.low : T.grave}"></i></span> ${w} %</td><td class="n">${k}</td><td class="n">${o}</td></tr>`).join('')}</tbody></table></div>
  <div class="card"><h3>Avec qui tu gagnes <small>parties classées avec un joueur de ton équipe</small></h3><table class="t sm"><thead><tr><th>Avec</th><th class="n">Parties</th><th>Victoires</th><th class="n">Écart</th></tr></thead><tbody>
   <tr><td>u1</td><td class="n">14</td><td>64 %</td><td class="n" style="color:${T.win}">+9 pts</td></tr><tr><td>u2</td><td class="n">6</td><td>33 %</td><td class="n" style="color:${T.grave}">−22 pts</td></tr><tr><td>u1 + u2</td><td class="n">9</td><td>67 %</td><td class="n" style="color:${T.win}">+12 pts</td></tr></tbody></table></div>
 </div></div></section>`;

// ---------------------------------------------------------------- 5. habitudes
const col = (l, v, n) => `<div class="vb"><b>${v}</b><span class="vbar"><i style="height:${v}%;background:${v >= 55 ? T.win : v >= 48 ? T.low : T.grave}${n < 3 ? ';opacity:.4' : ''}"></i><em></em></span><span>${l}</span><small>${n}</small></div>`;
const habits = `<section id="habitudes" class="sec"><h2>Tes habitudes de jeu</h2><div class="g12">
 <div class="c5 card"><h3>Quand tu joues le mieux <small>tu gagnes le plus le soir : 60 % sur 58 parties</small></h3><div class="vbs">${col('Aprèm', 45, 22)}${col('Soir', 60, 58)}${col('Nuit', 33, 6)}<span class="gap"></span>${[['lun.', 56, 9], ['mar.', 50, 12], ['mer.', 62, 8], ['jeu.', 43, 14], ['ven.', 60, 15], ['sam.', 55, 18], ['dim.', 40, 10]].map(([l, v, n]) => col(l, v, n)).join('')}</div><p class="note">Le trait fin marque 50 %. Le nombre sous la barre est le nombre de parties.</p></div>
 <div class="c4 card"><h3>Longueur de séance <small>ton niveau baisse à partir de la 4e partie</small></h3><div class="vbs">${[['1re', 61, 31], ['2e', 59, 27], ['3e', 50, 16], ['4e', 38, 8], ['5e et +', 25, 4]].map(([l, v, n]) => col(l, v, n)).join('')}</div><p class="note">31 séances, 2,8 parties en moyenne. Une séance se coupe après 1 h sans jouer.</p></div>
 <div class="c3 card"><h3>Objectifs tenus <small>jugés en revue</small></h3>${[['Sem. du 9 nov.', 3, 6], ['Sem. du 16 nov.', 4, 5], ['Sem. du 23 nov.', 5, 7]].map(([l, a, b]) => `<div class="ob"><span>${l}</span><span class="bar"><i style="width:${a / b * 100}%;background:${T.gold}"></i></span><b>${a}/${b}</b></div>`).join('')}<p class="note">Barre pleine : tenus. Fond : en partie.</p></div>
</div></section>`;

// ---------------------------------------------------------------- 6. détails
const kpi = [['Winrate', '55 %', '+6,6'], ['KDA', '6,8/4,1/7,4', '+0,42'], ['CS/min', '6,4', '+0,77'], ['Or/min', '420', '+50,4'], ['Dégâts/min', '760', '+91,2'], ['KP', '58 %', '+6,96'], ['Vision/min', '1', '+0,23']];
const FAM = [['Laning phase (à 15:00)', [['Or', '5 200'], ['XP', '6 900'], ['CS', '112'], ['Écart d’or', '+80'], ['Écart d’XP', '+200'], ['Écart de CS', '+4'], ['Premier sang', '32 %'], ['XP/min, dégâts, dégâts/min, écart de dégâts, plaques', '—']]], ['Économie', [['XP', '12 000'], ['XP/min', '420'], ['Or/min', '420'], ['CS/min', '6,4'], ['Part de l’or de l’équipe', '21 %'], ['Avance de CS max', '30']]], ['Combat', [['Participation aux kills', '58 %'], ['Dégâts/min', '760'], ['Part des dégâts de l’équipe', '24 %'], ['Kills en solo', '1,4'], ['Dégâts subis', '22 000'], ['Dégâts totaux', '—']]], ['Objectifs et macro', [['Dégâts aux monstres épiques', '9 000'], ['Part des dégâts épiques', '40 %'], ['Dégâts aux structures', '3 000'], ['Plaques détruites', '1,2'], ['Inhibiteurs', '0,4'], ['Objectifs volés', '0,1'], ['Première tourelle', '30 %']]], ['Vision', [['Score de vision/min', '1'], ['Pinks achetées', '3'], ['Balises posées', '12'], ['Balises détruites', '3']]], ['Comportement', [['Skillshots esquivés', '30'], ['Kills près d’une tourelle ennemie', '1'], ['Kills en infériorité', '0,5'], ['Éliminations en jungle ennemie', '2']]]];
const TL = [['Solo kills', '48'], ['First blood', '67 %'], ['Plus gros multikill', '2'], ['Double kills', '24'], ['Triple kills', '0'], ['Quadra kills', '0'], ['Penta kills', '0'], ['Killing sprees', '24'], ['Temps mort', '56:48 (7 %)'], ['Dégâts aux objectifs', '9,8k'], ['Dégâts aux tours', '3,1k'], ['Dégâts mitigés', '14,2k'], ['Objectifs volés', '0'], ['Vision/min', '0,82']];
const OBJ = [['Dragon', '48 (67 %)', '24', '0', '24'], ['Elder', '0', '0', '0', '0'], ['Grubs', '72 (75 %)', '24', '24', '24'], ['Herald', '24 (100 %)', '0', '0', '0'], ['Baron', '24 (100 %)', '0', '0', '0'], ['Tower', '95 (57 %)', '72', '72 · présence non jugée', '']];
const details = `<section id="details" class="sec"><div class="sh"><h2>Moyennes de tes 20 dernières parties</h2><span class="low">11 nov. → 1er déc. · 84 parties au total · ${['KDA moyen 3,47', 'CS/min 6,1', 'vision 31,0', 'objectifs réussis 72 %', '0 session'].join(' · ')}</span></div>
<div class="kpis">${kpi.map(([l, v, d]) => `<div><span>${l}</span><b>${v}</b><em style="color:${T.win}">▲ ${d}</em></div>`).join('')}<div class="hl"><span>Plus forte progression</span><b>Dégâts/min</b><em style="color:${T.win}">+91,2</em></div><div class="hl warn"><span>À surveiller</span><b>Kills en solo</b><em style="color:${T.grave}">+0,2</em></div></div>
<div class="g12">${FAM.map(([t, rows]) => `<div class="c4 card fam"><h3>${t}</h3>${rows.map(([l, v]) => `<div class="kv"><span>${l}</span><b class="${v === '—' ? 'low' : ''}">${v}</b></div>`).join('')}</div>`).join('')}
 <div class="c6 card"><h3>Chiffres de match <small>24 dernières parties avec timeline · compteurs additionnés, moyennes, plus gros multikill = maximum</small></h3><div class="tl">${TL.map(([l, v]) => `<div class="kv"><span>${l}</span><b>${v}</b></div>`).join('')}</div></div>
 <div class="c6 card"><h3>Participation aux objectifs <small>24 parties avec timeline</small></h3><table class="t sm"><thead><tr><th>Objectif</th><th class="n">Pris par nous, avec toi</th><th class="n">sans toi</th><th class="n">Pris par eux, tu étais là</th><th class="n">absent</th></tr></thead><tbody>${OBJ.map((r) => `<tr><td>${r[0]}</td>${r.slice(1).map((v) => `<td class="n">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
</div></section>`;

const NAV = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby d’équipe', 'Management', 'Coaching', 'Stats collectives', 'Sessions d’équipe', 'Essais']]];
const css = `*{box-sizing:border-box;margin:0}body{background:${T.ground};color:${T.text};font:14px/1.45 "Sofia Sans",system-ui;-webkit-font-smoothing:antialiased}
.app{display:flex;min-height:100vh}aside{width:228px;flex:none;padding:20px 12px;background:rgba(13,10,6,.9);border-right:1px solid ${T.line};align-self:stretch}
.logo{font:800 22px "Big Shoulders Display";color:${T.hi};letter-spacing:.04em;margin:0 12px 18px}.logo b{color:${T.gold}}.ng{font-size:12px;color:${T.low};margin:14px 14px 4px}.nv{padding:7px 14px;border-radius:6px;font-size:14.5px}.nv.on{background:linear-gradient(90deg,${T.gold}26,transparent);color:${T.hi};font-weight:600;box-shadow:inset 2px 0 0 ${T.gold}}
main{flex:1;min-width:0;padding:28px 40px 60px;max-width:1260px;margin:0 auto}
h1{font:800 34px/1 "Big Shoulders Display";letter-spacing:.02em;text-transform:uppercase;color:${T.hi}}.sub{color:${T.low};margin-top:6px}
.tabs{display:flex;gap:28px;border-bottom:1px solid ${T.line};margin-top:16px}.tabs span{padding:9px 0}.tabs .on{color:${T.hi};font-weight:600;box-shadow:inset 0 -2px 0 ${T.gold}}
.toc{position:sticky;top:0;z-index:5;display:flex;gap:6px;padding:12px 0;background:${T.ground};border-bottom:1px solid ${T.line}}.toc a{font-size:13px;padding:4px 12px;border:1px solid ${T.line};border-radius:14px;color:${T.text}}.toc a.on{border-color:${T.gold};color:${T.goldB}}
.sec{margin-top:34px}.sec h2{font:800 22px "Big Shoulders Display";letter-spacing:.04em;text-transform:uppercase;color:${T.hi};margin-bottom:12px}.sh{display:flex;align-items:baseline;gap:16px;flex-wrap:wrap;margin-bottom:12px}.sh h2{margin:0}
.g12{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px}.c3{grid-column:span 3}.c4{grid-column:span 4}.c5{grid-column:span 5}.c6{grid-column:span 6}.c7{grid-column:span 7}.c8{grid-column:span 8}.c12{grid-column:span 12}
.col{display:flex;flex-direction:column;gap:16px}.center{align-items:center;justify-content:center;display:flex}.card.center.col{display:flex}
.card{background:${T.panel};border:1px solid ${T.bronze}77;border-radius:10px;padding:16px 18px;min-width:0}
h3{font:800 15px "Big Shoulders Display";letter-spacing:.05em;text-transform:uppercase;color:${T.hi};margin-bottom:8px}h3 small{font:400 12px "Sofia Sans";letter-spacing:0;text-transform:none;color:${T.low};margin-left:8px}.mt2{margin-top:14px}
.low{color:${T.low};font-size:13px}.note{color:${T.low};font-size:12px;margin-top:10px}.big{font:700 18px/1.25 "Sofia Sans";color:${T.hi}}
.verdict .vtop{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.vtop b{font:800 24px "Big Shoulders Display";color:${T.hi};letter-spacing:.02em}.vtop em{font-style:normal;font-weight:700}
.focus{margin-top:14px;border:1px solid ${T.gold}88;border-radius:8px;padding:12px 14px;background:${T.gold}0d;display:grid;gap:6px}.focus p{font-size:16px;color:${T.hi}}.focus small{color:${T.low};font-size:12px}.tag{justify-self:start;font-size:11px;font-weight:700;color:${T.goldB};border:1px solid ${T.gold};border-radius:4px;padding:0 7px}
button{justify-self:start;font:600 12.5px "Sofia Sans";color:${T.goldB};background:none;border:1px solid ${T.gold}99;border-radius:6px;padding:4px 10px;white-space:nowrap}
.ins{list-style:none;padding:0;margin-top:12px}.ins li{display:grid;grid-template-columns:10px 1fr auto;gap:12px;align-items:start;padding:10px 0;border-top:1px solid ${T.line}}.ins i{width:8px;height:8px;border-radius:4px;margin-top:6px}.ins b{color:${T.hi}}.ins small{display:block;color:${T.low};font-size:12px}
.prog b{font:800 26px "Big Shoulders Display";color:${T.hi}}.prog em{font-style:normal}.prog small{color:${T.low};font-size:12px}
.pat{display:grid;grid-template-columns:10px 1fr;gap:10px;font-size:13px;margin-top:6px}.pat i{width:8px;height:8px;border-radius:4px;margin-top:6px}
.filters{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.chip{font-size:12.5px;padding:4px 11px;border:1px solid ${T.line};border-radius:14px}.chip.on{border-color:${T.gold};color:${T.goldB}}.sep{width:1px;height:20px;background:${T.line};margin:0 4px}.seg{display:flex;border:1px solid ${T.line};border-radius:6px;overflow:hidden;font-size:12.5px}.seg>*{padding:4px 11px}.seg b{background:${T.raised};color:${T.hi}}
.hero{display:flex;flex-direction:column;justify-content:center;gap:10px}.head{font:800 30px/1.15 "Big Shoulders Display";color:${T.hi};letter-spacing:.01em}.head b{color:${T.win}}.head .bad{color:${T.fatale}}
table.t{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}.t th{text-align:left;font-size:12px;font-weight:600;color:${T.low};padding:6px 8px;border-bottom:1px solid ${T.bronze}88}.t td{padding:7px 8px;border-bottom:1px solid ${T.line}}.t td b{color:${T.hi}}.t .n{text-align:right}.t em{font-style:normal;font-weight:600}.t.sm td,.t.sm th{padding:5px 6px;font-size:13px}.t svg{vertical-align:middle}
.t tr.dim td{color:${T.low}}.ch{display:flex;align-items:center;gap:9px;color:${T.hi}}.ch img{width:24px;height:24px;border-radius:4px}
.bar{display:inline-block;width:100%;height:6px;background:${T.raised};border-radius:3px;overflow:hidden;vertical-align:middle}.bar i{display:block;height:100%;border-radius:3px}.bar.w{width:90px}.bar.s{width:60px}.pl{color:${T.low};font-size:12px}
.imp{display:grid;grid-template-columns:1fr 46%;gap:10px;align-items:center;margin:8px 0}.imp span small{display:block;color:${T.low};font-size:11.5px}
.mt{display:grid;grid-template-columns:1fr 40% 44px;gap:10px;align-items:center;margin:7px 0;font-size:13px}.mt small{color:${T.low};font-size:11.5px;margin-left:6px}.mt b{text-align:right;color:${T.hi}}
.rh{text-align:center}.lg{display:flex;align-items:center;gap:8px;font-size:12.5px;color:${T.low};margin:-6px 0 8px}.lg .sw{width:18px;height:10px;border-radius:2px;background:${T.gold}55;border:1.5px solid ${T.goldB}}.lg .sw.d{background:none;border:1.5px dashed ${T.low};margin-left:10px}.weak{font-size:14px}.weak b{color:${T.grave}}
.vbs{display:flex;align-items:flex-end;gap:8px;height:168px;margin-top:6px}.vb{flex:1;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:12px;min-width:0}.vb b{color:${T.hi};font-size:12.5px}.vb small{color:${T.low};font-size:11px}
.vbar{position:relative;width:100%;height:88px;background:${T.raised};border-radius:3px;display:flex;align-items:flex-end;overflow:hidden}.vbar i{width:100%;display:block}.vbar em{position:absolute;left:0;right:0;bottom:50%;border-top:1px solid ${T.hi}66}.gap{width:14px}
.ob{display:grid;grid-template-columns:1fr 38% 32px;gap:8px;align-items:center;margin:9px 0;font-size:13px}.ob b{text-align:right;color:${T.hi}}
.kpis{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:1px;background:${T.line};border:1px solid ${T.line};border-radius:10px;overflow:hidden;margin-bottom:16px}.kpis>div{background:${T.panel};padding:12px 12px;display:flex;flex-direction:column}.kpis span{font-size:12px;color:${T.low}}.kpis b{font:800 22px "Big Shoulders Display";color:${T.hi}}.kpis em{font-style:normal;font-size:12px;font-weight:600}.kpis .hl b{font-size:18px}
.fam .kv,.tl .kv{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-bottom:1px solid ${T.line};font-size:13px}.kv b{color:${T.hi};font-variant-numeric:tabular-nums;white-space:nowrap}.kv b.low{color:${T.low}}.tl{display:grid;grid-template-columns:1fr 1fr;column-gap:24px}
.ba{padding:40px 56px;border-top:1px solid ${T.line}}.ba h2{font:800 22px "Big Shoulders Display";text-transform:uppercase;color:${T.hi};margin-bottom:10px}.ba table{border-collapse:collapse;width:100%;font-size:13.5px}.ba td,.ba th{padding:7px 10px;border-bottom:1px solid ${T.line};text-align:left;vertical-align:top}.ba th{color:${T.low};font-weight:600}
@media (max-width:1180px){.c3,.c4{grid-column:span 6}.c4.col{grid-column:span 12;display:grid;grid-template-columns:1fr 1fr}.c4.alone{grid-column:span 12}.c5,.c7,.c8{grid-column:span 12}.kpis{grid-template-columns:repeat(5,minmax(0,1fr))}}`;

// ---------------------------------------------------------------- révision 2 : un onglet par écran, sans défilement à 1440 × 900
const inner = (sec) => sec.replace(/^<section[^>]*>/, '').replace(/<\/section>$/, '').replace(/^<h2>[^<]*<\/h2>/, '').replace(/^<div class="sh"><h2>[^<]*<\/h2>/, '<div class="sh">');
const cut = (str, marker) => { const i = str.indexOf(marker); if (i < 0) throw new Error('marker ' + marker.slice(0, 40)); return [str.slice(0, i), str.slice(i)]; };
const W = inner(win);
const [winTop, levers] = cut(W, '<div class="c4 card"><h3>Ce qui compte pour toi');
const H = inner(habits).replace('<div class="g12">', '').replace(/<\/div>$/, '');
const D = inner(details);
const [detTop, detMatch] = cut(D, '<div class="c6 card"><h3>Chiffres de match');
const TABS = [
  ['Ta semaine', inner(week)],
  ['Ce qui te fait gagner', winTop + '</div>'],
  ['Tes leviers', '<div class="g12">' + levers.replace(/<\/div>$/, '') + '</div>'],
  ['Profil', inner(profile)],
  ['Champions', inner(champs)],
  ['Habitudes et matchs', '<div class="g12">' + H + detMatch.replace(/<\/div>$/, '') + '</div>'],
  ['Moyennes', detTop + '</div>'],
];
const css2 = `main{padding:18px 32px 24px}.head1{display:flex;align-items:flex-end;gap:28px}.head1 h1{font-size:28px}.head1 .tabs{margin:0;border:0}
.toc{margin-top:10px}.toc a{font-size:13.5px;padding:5px 13px}.pane{padding-top:16px}
.card{padding:12px 15px}.g12{gap:14px}.col{gap:14px}h3{margin-bottom:6px}.note{margin-top:6px}
.t td{padding:5px 8px}.t.sm td,.t.sm th{padding:4px 6px}.focus{margin-top:10px;padding:10px 12px}.ins li{padding:8px 0}
.fam .kv,.tl .kv{padding:3px 0}.kpis{margin-bottom:14px}.kpis>div{padding:9px 12px}.vbs{height:150px}.vbar{height:78px}.mt{margin:5px 0}
.sh{margin-bottom:10px}.head{font-size:28px}
.fold{position:absolute;left:0;right:0;top:900px;border-top:2px dashed #ff5a5a;z-index:50}.fold span{position:absolute;right:12px;top:-22px;font:600 12px "Sofia Sans";color:#ff8a8a;background:#000a;padding:1px 6px;border-radius:4px}
body{position:relative}
@media (max-width:1180px){.p3 .c4{grid-column:span 4}.p3 .c5{grid-column:span 5}.p3 .c3{grid-column:span 3}.p4 .c5,.p4 .c7{grid-column:span 6}.p7 .c4{grid-column:span 4}.p6 .c5{grid-column:span 5}.p6 .c4{grid-column:span 4}.p6 .c3{grid-column:span 3}.p6 .vbs{gap:4px}.p6 .vb{font-size:10.5px}.p2 .c5,.p2 .c7{grid-column:span 6}.p5 .c7{grid-column:span 7}.p5 .c5{grid-column:span 5}
 .p3 .vbs{gap:4px}.p3 .vb{font-size:10.5px}.p4 svg{max-width:100%;height:auto}.fam .kv{font-size:12px}.t td,.t th{font-size:12.5px}}`;
const page = (k) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Statistiques · ${TABS[k][0]}</title><link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700&family=Big+Shoulders+Display:wght@700;800&display=swap" rel="stylesheet"><style>${css}${css2}</style></head><body>
<div class="app"><aside><div class="logo"><b>A</b> ASCEND</div>${NAV.map(([g, its]) => `<div class="ng">${g}</div>${its.map((i) => `<div class="nv${i === 'Statistiques' ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside>
<main><div class="head1"><h1>Statistiques</h1><div class="tabs"><span class="on">Analyse</span><span>Progression</span><span>Succès</span></div></div>
<nav class="toc">${TABS.map(([n], i) => `<a class="${i === k ? 'on' : ''}">${n}</a>`).join('')}</nav>
<div class="pane p${k + 1}">${TABS[k][1]}</div></main></div><div class="fold"><span>bas de l’écran 1440 × 900</span></div></body></html>`;
const b = await chromium.launch({ channel: 'msedge' });
const report = [];
for (let k = 0; k < TABS.length; k++) {
  const file = `${OUT}-${k + 1}.html`; writeFileSync(file, page(k));
  for (const w of [1440, 1024]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 } }); await p.goto('file:///' + file); await p.waitForLoadState('networkidle'); await p.waitForTimeout(250);
    const h = await p.evaluate(() => Math.ceil(document.querySelector('.pane').getBoundingClientRect().bottom + 24));
    if (w === 1440) await p.screenshot({ path: `${OUT}-${k + 1}.png`, fullPage: true });
    report.push(`${k + 1} ${TABS[k][0]} @${w}: ${h} px (${h <= 900 ? 'sans scroll' : '+' + (h - 900) + ' px'})`);
    await p.close();
  }
}
await b.close(); console.log(report.join('\n'));
