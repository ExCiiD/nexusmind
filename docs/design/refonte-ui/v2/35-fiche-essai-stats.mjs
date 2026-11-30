// v2/35 · Fiche essai, onglet Équipe : les stats d'un joueur à l'essai sur ses parties avec l'équipe.
import { createRequire } from 'node:module';
const require = createRequire('D:/DEV/NexusMind/NexusMind/package.json');
const { chromium } = require('playwright');
const T = require('D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/themes-v3/themes-v3.json').or.tokens;
const OUT = 'D:/DEV/NexusMind/NexusMind/docs/design/refonte-ui/v2/35-fiche-essai-stats.png';
const fr = (n, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/\u202f/g, '\u2009');

// value, reference (ADC de l'équipe sur la même période), decimals, unit, lowerIsBetter
const FAM = [
  ['Bilan', [['Parties', 6, null, 0], ['WR', 67, 54, 0, ' %'], ['KDA', 5.2, 4.1, 1], ['Morts / partie', 2.7, 3.4, 1, '', true]]],
  ['Combat', [['Dmg / min', 812, 724, 0], ['Dmg', 24300, 22100, 0], ['Tank / min', 473, 455, 0], ['% Tank', 12, 13, 0, ' %']]],
  ['Économie', [['CS / min', 7.9, 8.4, 1], ['Gold / min', 431, 442, 0], ['XP / min', 498, 506, 0], ['CS', 236, 251, 0]]],
  ['Impact', [['KP', 68, 62, 0, ' %'], ['% Dmg', 31, 28, 0, ' %'], ['% Gold', 26, 25, 0, ' %'], ['Eff.', 1.19, 1.12, 2]]],
  ['Vision', [['VS / min', 0.94, 0.82, 2], ['Wards posées', 11, 10, 0], ['Wards détruites', 4, 3.1, 0], ['Pinks', 2.3, 2.6, 1]]],
];

// Comparison: reference tick in the middle, the gap drawn as a bar out to ±30 %.
function cmp(v, r, low, pts) {
  if (r == null) return '<span></span><span></span>';
  let d = pts ? (v - r) / 100 : (v - r) / r; const good = low ? d < 0 : d > 0; const W = 92, mid = W / 2;
  const x = Math.max(-1, Math.min(1, d / (pts ? 0.1 : 0.3))) * mid; const col = Math.abs(d) < (pts ? 0.01 : 0.03) ? T.textLow : good ? T.win : T.grave;
  const bar = `<svg width="${W}" height="12" viewBox="0 0 ${W} 12"><line x1="0" y1="6" x2="${W}" y2="6" stroke="${T.rule}"/><rect x="${Math.min(mid, mid + x)}" y="3" width="${Math.max(1.5, Math.abs(x))}" height="6" fill="${col}"/><line x1="${mid}" y1="0" x2="${mid}" y2="12" stroke="${T.textLow}" stroke-width="1.5"/></svg>`;
  const pct = Math.round(d * 100);
  return `${bar}<span style="color:${col}">${Math.abs(d) < (pts ? 0.01 : 0.03) ? '≈' : (pct > 0 ? '+' : '−') + Math.abs(pct) + (pts ? ' pts' : ' %')}</span>`;
}
const row = ([lab, v, r, dec, unit = '', low]) => `<div class="sr"><span class="sl">${lab}</span><b>${fr(v, dec)}${unit}</b><span class="ref">${r == null ? '' : fr(r, dec) + unit}</span>${cmp(v, r, low, unit === ' %')}</div>`;
const fam = ([n, rows]) => `<section class="fam"><h4>${n}</h4>${rows.map(row).join('')}</section>`;

// Dmg/min per game with W/L marks and the reference line.
function spark() {
  const g = [[612, 'D', 'Flex'], [890, 'V', 'Scrim'], [740, 'V', 'Flex'], [655, 'D', 'Flex'], [960, 'V', 'Flex'], [1015, 'V', 'Scrim']];
  const W = 270, H = 64, lo = 500, hi = 1100, X = (i) => 10 + i * (W - 20) / (g.length - 1), Y = (v) => H - 8 - (v - lo) / (hi - lo) * (H - 16);
  const ref = Y(724);
  return `<svg width="${W}" height="${H + 14}" viewBox="0 0 ${W} ${H + 14}"><line x1="0" x2="${W}" y1="${ref}" y2="${ref}" stroke="${T.textLow}" stroke-dasharray="2 3"/><text x="${W}" y="${ref - 4}" text-anchor="end" fill="${T.textLow}" font-size="10">réf. 724</text>
<polyline points="${g.map(([v], i) => `${X(i)},${Y(v)}`).join(' ')}" fill="none" stroke="${T.text}" stroke-width="1.5"/>
${g.map(([v, r], i) => `<circle cx="${X(i)}" cy="${Y(v)}" r="3.5" fill="${r === 'V' ? T.win : T.fatale}"/><text x="${X(i)}" y="${H + 12}" text-anchor="middle" fill="${T.textLow}" font-size="10">${i + 1}</text>`).join('')}</svg>`;
}

// %Gold → %Dmg: above the diagonal, the player gives back more damage than the gold he takes.
function eff() {
  const S = 200, P = 26, lo = 10, hi = 36, X = (v) => P + (v - lo) / (hi - lo) * (S - P - 8), Y = (v) => S - P - (v - lo) / (hi - lo) * (S - P - 8);
  const team = [['Top', 22, 21], ['Jgl', 19, 16], ['Mid', 27, 29], ['ADC tit.', 25, 28], ['Sup', 8, 7]];
  return `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
<path d="M${X(lo)} ${Y(lo)}L${X(hi)} ${Y(hi)}" stroke="${T.ruleStrong}" stroke-dasharray="3 3"/>
<line x1="${P}" y1="${S - P}" x2="${S - 8}" y2="${S - P}" stroke="${T.rule}"/><line x1="${P}" y1="8" x2="${P}" y2="${S - P}" stroke="${T.rule}"/>
<text x="${S - 8}" y="${S - 10}" text-anchor="end" fill="${T.textLow}" font-size="10">% Gold →</text><text x="${P + 4}" y="12" fill="${T.textLow}" font-size="10">% Dmg ↑</text>
${[15, 25].map((v) => `<text x="${X(v)}" y="${S - P + 12}" text-anchor="middle" fill="${T.textLow}" font-size="9">${v}</text><text x="${P - 4}" y="${Y(v) + 3}" text-anchor="end" fill="${T.textLow}" font-size="9">${v}</text>`).join('')}
${team.filter((t) => t[1] >= lo).map(([n, g, d]) => `<circle cx="${X(g)}" cy="${Y(d)}" r="3" fill="${T.textLow}"/><text x="${X(g) + 6}" y="${Y(d) + (n === 'ADC tit.' ? 12 : n === 'Mid' ? -2 : 3)}" fill="${T.textLow}" font-size="10">${n}</text>`).join('')}
<circle cx="${X(26)}" cy="${Y(31)}" r="5.5" fill="${T.accent}"/><text x="${X(26) - 8}" y="${Y(31) - 8}" text-anchor="end" fill="${T.accent}" font-size="11" font-weight="700">Talon</text>
<text x="${X(30)}" y="${Y(33.5)}" fill="${T.textLow}" font-size="9" transform="rotate(-45 ${X(30)} ${Y(33.5)})">gold = dégâts</text></svg>`;
}

const kpi = (lab, v, sub, d) => `<div class="kpi"><span>${lab}</span><b>${v}</b><i>${sub}${d ? ` · <em style="color:${d[0] === '+' ? T.win : T.grave}">${d}</em>` : ''}</i></div>`;
const side = [['Entraînement', ['Tableau de bord', 'Mon plan', 'Session', 'Enregistrements']], ['Analyse', ['Revue', 'Historique', 'Statistiques', 'Labo d’erreurs']], ['Équipe', ['Lobby', 'Sessions d’équipe', 'Management', 'Coaching', 'Essais']]];
const cand = [['En essai · 2', [['Talon#7781', 'ADC · du 18 nov. au 2 déc.', '6 parties · 67 %', 1], ['Saphir#EUW', 'Mid · du 22 nov. au 6 déc.', '3 parties · 33 %']]], ['Invité · 1', [['Brisk#EUW', 'Top · invité le 27 nov.', 'Pas encore joué']]], ['Retenu · 1', [['Orion', 'Jungle · retenu le 12 nov. · sub', '9 parties · 56 %']]]];

const head = (name, sub, games) => `<h2>${name}</h2><p class="sub">${sub}</p>
<div class="tabs"><span class="on">Équipe</span><span>SoloQ</span><span class="r">${games}</span></div>`;

const full = `
${head('Talon#7781', 'En essai · ADC · du 18 nov. au 2 déc. · compte Riot trouvé', 'Flex, scrims et tournois sur la période · réf. : l’ADC titulaire, 18 parties')}
<div class="kpis">
${kpi('WR', '67 %', '4 V · 2 D', '+13 pts')}${kpi('KDA', '5,2', '6,8 / 2,7 / 7,2', '+27 %')}${kpi('KP', '68 %', 'réf. 62 %', '+6 pts')}${kpi('Dmg / min', '812', 'réf. 724', '+12 %')}${kpi('VS / min', '0,94', 'réf. 0,82', '+15 %')}
</div>
<div class="duo">
<div><h4>Dmg / min, partie par partie</h4><div class="chips"><b>Dmg/min</b><span>KDA</span><span>CS/min</span><span>VS/min</span></div>${spark()}</div>
<div><h4>Sources</h4><div class="src"><i style="flex:4;background:${T.text}"></i><i style="flex:2;background:${T.secondary};opacity:.55"></i></div>
<div class="srcl"><span><b>4</b> flex · 75 %</span><span><b>2</b> scrims · 50 %</span><span><b>0</b> tournoi</span></div>
<p class="note">Aucun tournoi encore : le niveau sous pression reste à voir.</p></div>
</div>
<div class="grid">${FAM.slice(0, 4).map(fam).join('')}</div>
<div class="duo b">${fam(FAM[4])}<section class="fam"><h4>Gold rendu en dégâts</h4><div style="display:flex;gap:12px;align-items:center"><div style="flex:none">${eff()}</div><p class="note" style="margin:0">Talon prend 26 % du gold et rend 31 % des dégâts : au-dessus de la diagonale, il rend plus que ce qu’il coûte. L’ADC titulaire : 25 % → 28 %.</p></div></section></div>
<p class="legend"><svg width="40" height="10"><line x1="0" y1="5" x2="40" y2="5" stroke="${T.rule}"/><rect x="20" y="2" width="12" height="6" fill="${T.win}"/><line x1="20" y1="0" x2="20" y2="10" stroke="${T.textLow}" stroke-width="1.5"/></svg> écart avec l’ADC titulaire sur la même période (le trait = sa valeur ; échelle ± 30 %, ou ± 10 points pour les pourcentages). Vert : mieux, orange : moins bien, gris : à peu près égal.</p>
<div class="foot"><span>6 parties · Voir les parties ›</span><span>Évaluations du staff · 3,7 / 5 ›</span></div>`;

const few = `
${head('Saphir#EUW', 'En essai · Mid · du 22 nov. au 6 déc.', 'Flex, scrims et tournois sur la période')}
<div class="kpis dim">${kpi('WR', '33 %', '1 V · 2 D')}${kpi('KDA', '2,9', '4,0 / 3,3 / 5,7')}${kpi('KP', '61 %', '')}${kpi('Dmg / min', '688', '')}${kpi('VS / min', '0,61', '')}</div>
<div class="empty"><b>3 parties : à confirmer.</b> Sur si peu de parties, une seule mauvaise partie fait tout le chiffre. Les écarts avec l’équipe et les courbes s’affichent à partir de 5 parties : encore 2.</div>
<div class="src" style="margin-top:14px"><i style="flex:2;background:${T.text}"></i><i style="flex:1;background:${T.secondary};opacity:.55"></i></div>
<div class="srcl"><span><b>2</b> flex</span><span><b>1</b> scrim</span><span><b>0</b> tournoi</span></div>`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:${T.ground};color:${T.text};font:14px "Segoe UI",system-ui,sans-serif;width:1440px}
.app{display:flex;min-height:1210px}
aside{width:232px;background:${T.sidebar};border-right:1px solid ${T.rule};padding:20px 8px}
.logo{font:700 20px Bahnschrift;color:${T.textHi};margin:0 12px 24px}.logo b{color:${T.accent}}
.g{font-size:12px;color:${T.textLow};margin:18px 12px 6px}.it{padding:6px 12px;border-radius:6px;color:${T.text}}.it.on{background:${T.sidebarActive};color:${T.sidebarActiveText};font-weight:600}
.list{width:400px;padding:32px 32px 32px 32px;border-right:1px solid ${T.rule}}
h1{font:700 30px Bahnschrift;color:${T.textHi};margin:0}
.lg{font-size:12px;color:${T.textLow};margin:26px 0 6px}.c{padding:10px 12px;border-bottom:1px solid ${T.rule};display:flex;justify-content:space-between}.c.on{background:${T.raised};box-shadow:inset 3px 0 0 ${T.accent};border-radius:6px}
.c b{color:${T.textHi};font-weight:600}.c small{display:block;color:${T.textLow};font-size:12px;margin-top:3px}.c em{font-style:normal;color:${T.text};font-size:13px;align-self:center}
main{flex:1;padding:32px}
h2{font:700 26px Bahnschrift;color:${T.textHi};margin:0}.sub{color:${T.textLow};font-size:13px;margin:6px 0 18px}
.tabs{display:flex;gap:24px;border-bottom:1px solid ${T.rule};font-size:14px}.tabs span{padding:8px 0}.tabs .on{color:${T.textHi};font-weight:600;box-shadow:inset 0 -2px 0 ${T.accent}}.tabs .r{margin-left:auto;font-size:12px;color:${T.textLow};align-self:center}
.kpis{display:flex;margin:20px 0 8px;border-bottom:1px solid ${T.rule};padding-bottom:16px}.kpi{flex:1;display:flex;flex-direction:column;gap:2px}.kpi+.kpi{padding-left:16px;border-left:1px solid ${T.rule}}
.kpi span{font-size:12px;color:${T.textLow}}.kpi b{font:700 32px/1.1 Bahnschrift;font-stretch:condensed;color:${T.textHi};font-variant-numeric:tabular-nums}.kpi i{font-style:normal;font-size:12px;color:${T.textLow};font-variant-numeric:tabular-nums}.kpi em{font-style:normal;font-weight:600}
.dim .kpi b{color:${T.textLow}}
h4{margin:0 0 8px;font-size:12px;font-weight:600;color:${T.textLow};text-transform:none;letter-spacing:.02em}
.duo{display:grid;grid-template-columns:1fr 1fr;gap:28px;padding:16px 0;border-bottom:1px solid ${T.rule}}.duo.b{border:0;padding-top:4px}
.chips{display:flex;gap:6px;margin-bottom:6px;font-size:11px}.chips>*{padding:2px 8px;border:1px solid ${T.rule};border-radius:10px;color:${T.textLow}}.chips b{border-color:${T.accent};color:${T.accent};font-weight:600}
.src{display:flex;height:10px;border-radius:3px;overflow:hidden;gap:2px}.srcl{display:flex;gap:18px;font-size:12px;color:${T.textLow};margin-top:8px}.srcl b{color:${T.textHi}}
.note{font-size:12px;color:${T.textLow};line-height:1.45;margin-top:12px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 28px;padding-top:16px}
.fam{padding-bottom:12px}.sr{display:grid;grid-template-columns:minmax(100px,1fr) 58px 44px 92px 52px;align-items:center;gap:6px;padding:5px 0;border-bottom:1px solid ${T.rule};font-variant-numeric:tabular-nums}
.sl{color:${T.text};font-size:13px;white-space:nowrap}.sr b{color:${T.textHi};text-align:right;font-weight:600}.ref{color:${T.textLow};font-size:12px;text-align:right}.sr>span:last-child{font-size:12px;text-align:right;font-weight:600}
.legend{font-size:11px;color:${T.textLow};display:flex;gap:8px;align-items:center;margin:4px 0 0}
.foot{display:flex;justify-content:space-between;margin-top:18px;padding-top:14px;border-top:1px solid ${T.rule};color:${T.accent};font-size:13px}
.empty{border:1px dashed ${T.ruleStrong};border-radius:8px;padding:14px 16px;color:${T.text};font-size:13px;line-height:1.5;margin-top:12px}.empty b{color:${T.grave}}
.board{padding:40px 56px 56px;border-top:1px solid ${T.rule}}.board h3{font:700 22px Bahnschrift;color:${T.textHi};margin:0 0 4px}.board>p{color:${T.textLow};font-size:13px;margin:0 0 20px}
.panel{width:672px;padding:32px;background:${T.ground};border:1px solid ${T.rule};border-radius:8px}
</style></head><body>
<div class="app"><aside><div class="logo"><b>A</b>&nbsp; Ascend</div>${side.map(([g, its]) => `<div class="g">${g}</div>${its.map((i) => `<div class="it${i === 'Essais' ? ' on' : ''}">${i}</div>`).join('')}`).join('')}</aside>
<div class="list"><h1>Essais</h1>${cand.map(([g, cs]) => `<div class="lg">${g}</div>${cs.map(([n, s, r, on]) => `<div class="c${on ? ' on' : ''}"><div><b>${n}</b><small>${s}</small></div><em>${r}</em></div>`).join('')}`).join('')}</div>
<main>${full}</main></div>
<div class="board"><h3>Moins de 5 parties</h3><p>Les chiffres restent visibles mais en retrait ; pas d’écart ni de courbe tant que l’échantillon ne dit rien.</p><div class="panel">${few}</div></div>
</body></html>`;
const b = await chromium.launch({ channel: 'msedge' }); const pg = await b.newPage({ viewport: { width: 1440, height: 900 } });
await pg.setContent(html); await pg.waitForTimeout(200); await pg.screenshot({ path: OUT, fullPage: true }); await b.close(); console.log('ok');
